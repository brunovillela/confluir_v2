"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { depoisDaResposta } from "@/lib/db/avisos"
import { avisarMudancasDeCondicao } from "@/lib/db/filiacao-condicao-avisos"
import { corrigirIdentidade } from "@/lib/db/filiacao-identidade"
import { anotarNoProntuario } from "@/lib/db/prontuario"
import { descreverMudancas } from "@/app/portal/cadastro/mudancas"
import { DATA_AO_ENTRAR, FILIACAO_CONDICOES, type FiliacaoCondicao, formaRecebimento, processoDaCondicao } from "@/lib/filiacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/** Campos do cadastro editáveis pela tela. CPF e matrícula ficam de fora — são identidade. */
const CAMPOS_TEXTO = [
  "nome_completo",
  "nome_social",
  "email_pessoal",
  "email_corporativo",
  "telefone_1",
  "telefone_2",
  "endereco_cep",
  "endereco_logradouro",
  "endereco_numero",
  "endereco_complemento",
  "endereco_bairro",
  "endereco_cidade",
  "endereco_estado",
] as const

// `recebe_mensagens` saiu da tela: nada a lia. A mala direta segue
// `comunicados_optout_em` (Parar de enviar / Voltar a enviar, na ficha).
const CAMPOS_BOOLEAN = [
  "telefone_1_whatsapp",
  "telefone_2_whatsapp",
] as const

export async function atualizarCadastroFiliado(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  // Edição de cadastro exige o perfil de gestão da filiação.
  const sessao = await requirePermissao("filiacao_gestao")

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Registro inválido." }

  const dados: Record<string, unknown> = {}

  for (const campo of CAMPOS_TEXTO) {
    const valor = String(formData.get(campo) ?? "").trim()
    dados[campo] = valor === "" ? null : valor
  }

  // Telefones e CEP chegam mascarados da tela — guarda só os dígitos.
  for (const campo of ["telefone_1", "telefone_2", "endereco_cep"] as const) {
    if (typeof dados[campo] === "string") {
      const digitos = (dados[campo] as string).replace(/\D/g, "")
      dados[campo] = digitos === "" ? null : digitos
    }
  }
  for (const campo of CAMPOS_BOOLEAN) {
    dados[campo] = formData.get(campo) === "on"
  }

  const sexo = String(formData.get("sexo") ?? "")
  dados.sexo = ["Masculino", "Feminino", "Outro"].includes(sexo) ? sexo : null

  const condicao = String(formData.get("filiacao_condicao") ?? "")
  dados.filiacao_condicao = (FILIACAO_CONDICOES as readonly string[]).includes(
    condicao
  )
    ? condicao
    : null

  dados.forma_recebimento = formaRecebimento(String(formData.get("forma_recebimento") ?? ""))

  const nascimento = String(formData.get("nascimento_data") ?? "")
  dados.nascimento_data = /^\d{4}-\d{2}-\d{2}$/.test(nascimento)
    ? nascimento
    : null

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  for (const campo of ["email_pessoal", "email_corporativo"] as const) {
    if (dados[campo] && !emailRegex.test(String(dados[campo]))) {
      return { erro: `Email inválido em "${campo.replace("_", " ")}".` }
    }
  }
  if (!dados.nome_completo) {
    return { erro: "O nome completo é obrigatório." }
  }

  const admin = await createAdminClient()
  const empId = await tenantAtual()

  // Troca de condição (revisão da Filiação, item 14): carimba quando mudou e a
  // data da etapa (só se ainda vazia: uma correção não apaga quando a pessoa
  // ficou ativa de verdade, que conta para a carência), registra no
  // prontuário e, se marcado, avisa o filiado como o Avançar etapa.
  const { data: atualBruto } = await admin
    .from("filiacoes")
    .select(
      [
        "filiacao_condicao, ficha_assinada_em, filiacao_coletiva_em, filiacao_informada_fonte_em, ativo_em, desfiliacao_informada_fonte_em, inativo_em",
        "sexo, forma_recebimento, nascimento_data",
        ...CAMPOS_TEXTO,
        ...CAMPOS_BOOLEAN,
      ].join(", ")
    )
    .eq("id", id)
    .eq("emp_proprietaria_id", empId)
    .maybeSingle()
  // A lista de colunas é montada: o cliente não infere o tipo da linha.
  const atual = atualBruto as unknown as Record<string, unknown> | null
  if (!atual) return { erro: "Registro não encontrado." }
  const anterior = (atual.filiacao_condicao as string | null) ?? null
  const nova = (dados.filiacao_condicao as string | null) ?? null
  const mudouCondicao = anterior !== nova
  if (mudouCondicao) {
    const agora = new Date().toISOString()
    dados.condicao_desde = agora
    const colData = nova ? DATA_AO_ENTRAR[nova as FiliacaoCondicao] : undefined
    if (colData && !(atual as Record<string, unknown>)[colData]) dados[colData] = agora
  }

  const gravar = (d: Record<string, unknown>) =>
    admin.from("filiacoes").update(d, { count: "exact" }).eq("id", id).eq("emp_proprietaria_id", empId)

  let { error, count } = await gravar(dados)
  // Coluna ainda não criada: salva o resto e avisa qual SQL falta rodar.
  let semFormaRecebimento = false
  if (error && /forma_recebimento/.test(error.message)) {
    const resto = { ...dados }
    delete resto.forma_recebimento
    ;({ error, count } = await gravar(resto))
    semFormaRecebimento = !error
  }

  if (error) {
    return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  }
  if (count === 0) {
    return { erro: "Registro não encontrado." }
  }

  // O resto do que a equipe mudou também vai ao prontuário, "campo: de → para",
  // como já acontece quando o próprio filiado altera pelo portal. A condição
  // tem a nota dela, logo abaixo.
  const salvos = { ...dados }
  if (semFormaRecebimento) delete salvos.forma_recebimento
  const mudancas = descreverMudancas(atual, salvos)
  if (mudancas.length > 0) {
    await anotarNoProntuario({
      filiacaoId: id,
      tipo: "Atualização cadastral",
      descricao: `Cadastro alterado em Editar cadastro (painel): ${mudancas.join("; ")}.`,
      usuarioId: sessao.usuario.id as string,
    })
    revalidatePath(`/painel/filiados/${id}/prontuario`)
  }

  if (mudouCondicao) {
    const motivo = String(formData.get("motivo_condicao") ?? "").trim().slice(0, 300)
    await anotarNoProntuario({
      filiacaoId: id,
      tipo: nova && processoDaCondicao(nova as FiliacaoCondicao) === "desfiliacao" ? "Desfiliação" : "Filiação",
      descricao: `Condição alterada em Editar cadastro: ${anterior ?? "sem condição"} → ${nova ?? "sem condição"}.${
        motivo ? ` Motivo: ${motivo}` : " Sem motivo informado."
      }`,
      usuarioId: sessao.usuario.id as string,
    })
    if (nova && formData.get("avisar_filiado") === "on") {
      depoisDaResposta(() => avisarMudancasDeCondicao([{ id, anterior, nova }]))
    }
    invalidarCachesDaFiliacao()
    revalidatePath("/painel/filiados/acompanhamento")
    revalidatePath(`/painel/filiados/${id}/prontuario`)
  }

  invalidarCachesDaFiliacao()
  revalidatePath(`/painel/filiados/${id}`)
  revalidatePath("/painel/filiados/lista")
  if (semFormaRecebimento) {
    return {
      // Falta aplicar supabase/filiacao-forma-recebimento.sql.
      erro: "O cadastro foi salvo, mas a forma de recebimento não: ela ainda não está ativada nesta instalação. Avise o suporte do Confluir.",
    }
  }
  redirect(`/painel/filiados/${id}?salvo=1`)
}

/**
 * Corrige CPF e matrícula sindical — identidade, por isso fora do formulário
 * comum: confere repetição, registra antes e depois no prontuário.
 */
export async function corrigirIdentidadeAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")
  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Registro inválido." }

  const { erro } = await corrigirIdentidade(
    id,
    {
      cpf: String(formData.get("cpf") ?? ""),
      matricula: String(formData.get("matricula_sindical") ?? ""),
    },
    sessao.usuario.id as string
  )
  if (erro) return { erro }
  invalidarCachesDaFiliacao()
  revalidatePath(`/painel/filiados/${id}`)
  revalidatePath(`/painel/filiados/${id}/editar`)
  revalidatePath("/painel/filiados/lista")
  return { ok: "CPF e matrícula atualizados — a mudança ficou registrada no prontuário." }
}
