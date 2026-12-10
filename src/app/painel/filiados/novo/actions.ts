"use server"

import { tenantAtual } from "@/lib/tenant"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  atribuirMatriculaSindical,
  conferirIdentidade,
  type CadastroParecido,
} from "@/lib/db/filiacao-identidade"
import { regrasFiliacao } from "@/lib/db/organizacao"
import { carimbosAoCriar, FILIACAO_CONDICOES, formaRecebimento } from "@/lib/filiacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"
import { anotarNoProntuario } from "@/lib/db/prontuario"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATA = /^\d{4}-\d{2}-\d{2}$/

export type EstadoNovaFiliacao = EstadoForm & {
  /** Mesmo nome e nascimento em outro cadastro: pede confirmação. */
  parecidos?: CadastroParecido[]
}

/** Registra uma nova filiação (cadastro + vínculo opcional com a fonte). */
export async function registrarFiliacao(
  _prev: EstadoNovaFiliacao,
  formData: FormData
): Promise<EstadoNovaFiliacao> {
  const sessao = await requirePermissao("filiacao_gestao")

  const texto = (campo: string) => {
    const v = String(formData.get(campo) ?? "").trim()
    return v === "" ? null : v
  }
  const data = (campo: string) => {
    const v = String(formData.get(campo) ?? "")
    return DATA.test(v) ? v : null
  }

  const nome = texto("nome_completo")
  if (!nome) return { erro: "O nome completo é obrigatório." }

  const nascimento = data("nascimento_data")
  // CPF e matrícula repetidos bloqueiam; mesmo nome + nascimento pede
  // confirmação — era assim que a refiliação virava um segundo cadastro.
  const identidade = await conferirIdentidade({
    cpf: String(formData.get("cpf") ?? ""),
    matricula: texto("matricula_sindical"),
    nome,
    nascimento,
    cpfObrigatorio: true,
  })
  if (identidade.erro) return { erro: identidade.erro }
  if (identidade.parecidos.length > 0 && formData.get("confirmar_outra_pessoa") !== "on") {
    return {
      erro: "Já existe cadastro com o mesmo nome e a mesma data de nascimento. Se for a mesma pessoa, abra o cadastro existente e adicione o vínculo por lá; se for outra pessoa, confirme abaixo.",
      parecidos: identidade.parecidos,
    }
  }
  const cpf = identidade.cpf

  // Regra da entidade: se a filiação depende de fonte, o cadastro já nasce com
  // vínculo. Conferido ANTES de criar, para não sobrar filiado sem fonte.
  if (
    !UUID.test(String(formData.get("fonte_pagadora_id") ?? "")) &&
    (await regrasFiliacao()).exigeFonte
  ) {
    return {
      erro: "Pela regra da entidade, a filiação depende de uma fonte pagadora — escolha a fonte do vínculo.",
    }
  }

  const admin = await createAdminClient()

  const sexoBruto = String(formData.get("sexo") ?? "")
  const condicaoBruta = String(formData.get("filiacao_condicao") ?? "")
  const telefone = texto("telefone_1")
  const email = texto("email_pessoal")
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { erro: "Email inválido." }
  }

  const condicao = (FILIACAO_CONDICOES as readonly string[]).includes(
    condicaoBruta
  )
    ? condicaoBruta
    : "Ativo"

  const forma = formaRecebimento(String(formData.get("forma_recebimento") ?? ""))
  const registro = {
    nome_completo: nome,
    cpf,
    matricula_sindical: identidade.matricula,
    matricula_sindical_numero: identidade.matricula ? Number(identidade.matricula) : null,
    sexo: ["Masculino", "Feminino", "Outro"].includes(sexoBruto)
      ? sexoBruto
      : null,
    nascimento_data: nascimento,
    nascimento_dia: nascimento ? Number(nascimento.slice(8, 10)) : null,
    nascimento_mes: nascimento ? Number(nascimento.slice(5, 7)) : null,
    email_pessoal: email,
    telefone_1: telefone ? telefone.replace(/\D/g, "") : null,
    filiacao_condicao: condicao,
    ...carimbosAoCriar(condicao, { dataFiliacao: data("data_filiacao") }),
    emp_proprietaria_id: await tenantAtual(),
    // Só vai quando escolhida: sem o SQL da coluna, o cadastro segue funcionando.
    ...(forma ? { forma_recebimento: forma } : {}),
  }
  const inserir = (r: Record<string, unknown>) =>
    admin.from("filiacoes").insert(r).select("id").single()
  let { data: criada, error } = await inserir(registro)
  if (error && forma && /forma_recebimento/.test(error.message)) {
    const resto: Record<string, unknown> = { ...registro }
    delete resto.forma_recebimento
    ;({ data: criada, error } = await inserir(resto))
  }
  if (error || !criada) {
    return { erro: `Não foi possível registrar: ${mensagemErro(error)}` }
  }

  // Sem matrícula informada, recebe a próxima livre (a numeração é da entidade).
  if (!identidade.matricula) await atribuirMatriculaSindical(String(criada.id))

  // Vínculo com a fonte pagadora (opcional)
  const fonte = String(formData.get("fonte_pagadora_id") ?? "")

  // A entrada no quadro fica no prontuário, como na ficha pública e na coletiva.
  const dataFiliacao = data("data_filiacao")
  let nomeFonte: string | null = null
  if (UUID.test(fonte)) {
    const { data: emp } = await admin
      .from("empresa")
      .select("empresa, nome_fantasia, nome_razao")
      .eq("id", fonte)
      .maybeSingle()
    nomeFonte = String(emp?.empresa || emp?.nome_fantasia || emp?.nome_razao || "fonte sem nome")
  }
  await anotarNoProntuario({
    filiacaoId: String(criada.id),
    tipo: "Filiação",
    descricao:
      [
        "Cadastro criado em Novo filiado (painel)",
        `condição: ${condicao}`,
        dataFiliacao ? `data de filiação: ${dataFiliacao.split("-").reverse().join("/")}` : "sem data de filiação",
        nomeFonte ? `fonte pagadora: ${nomeFonte}` : "sem vínculo com fonte pagadora",
      ].join("; ") + ".",
    usuarioId: sessao.usuario.id as string,
  })

  if (UUID.test(fonte)) {
    const { error: erroVinculo } = await admin.from("filiacao_vinculos").insert({
      filiado_id: criada.id,
      fonte_pagadora_id: fonte,
      cargo: texto("cargo"),
      lotacao: texto("lotacao"),
      matricula: texto("matricula_fonte"),
      data_entrada_admissao: data("data_entrada_admissao"),
      data_filiacao: data("data_filiacao"),
      emp_proprietaria_id: await tenantAtual(),
    })
    if (erroVinculo) {
      return {
        erro: `Cadastro criado, mas o vínculo falhou: ${mensagemErro(erroVinculo)}. Adicione o vínculo pelo perfil.`,
      }
    }
  }

  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados")
  revalidatePath("/painel/filiados/lista")
  redirect(`/painel/filiados/${criada.id}?salvo=1`)
}
