"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  avaliarSolicitacaoDiaria,
  buscarSolicitacaoDiaria,
  tipoDiariaEmUso,
} from "@/lib/db/diarias"
import { categoriaDiariaValida } from "@/lib/diarias-constantes"
import { voltarNaLista } from "@/lib/lista-estado-servidor"
import { createAdminClient } from "@/lib/supabase/admin"
import { avisoIndisponivel } from "@/lib/mensagens-sistema"
import { mensagemErro } from "@/lib/erro-amigavel"

async function exigirAcesso() {
  // Chave dedicada do Bubble libera a avaliação sem a gestão completa.
  return requirePermissao("pessoal_gestao", ["pessoal_diarias"])
}

function revalidar(id?: string) {
  revalidatePath("/painel/pessoal/diarias")
  revalidatePath("/painel/pessoal/diarias/tipos")
  revalidatePath("/painel/perfil/diarias")
  revalidatePath("/painel/institucional/diretoria/diarias")
  if (id) {
    revalidatePath(`/painel/pessoal/diarias/${id}`)
    revalidatePath(`/painel/institucional/diretoria/diarias/${id}`)
  }
}

export async function avaliarDiaria(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const id0 = String(formData.get("id") ?? "")
  // Quem avalia depende do quadro: diária de diretor é da Diretoria, com
  // permissão própria — o RH não aprova a diretoria e vice-versa.
  const alvo = id0 ? await buscarSolicitacaoDiaria(id0) : null
  const daDiretoria = alvo?.beneficiarioTipo === "diretor"
  const sessao = daDiretoria
    ? await requirePermissao("diretoria_diarias", ["configuracoes"])
    : await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  const decisao = String(formData.get("decisao") ?? "")
  const observacao = String(formData.get("observacao") ?? "").trim() || null
  if (!id) return { erro: "Solicitação inválida." }
  if (!["aprovar", "reprovar"].includes(decisao)) {
    return { erro: "Decisão inválida." }
  }
  if (decisao === "reprovar" && !observacao) {
    return { erro: "Informe o motivo da reprovação." }
  }
  // Desconto de infrações pendentes do infrator (ligado por padrão; o gestor
  // pode desmarcar para pagar a diária cheia e deixar a multa pendente).
  const aplicarDescontos = formData.get("aplicar_descontos") !== "nao"

  const { erro } = await avaliarSolicitacaoDiaria(
    id,
    sessao.usuario.id as string,
    decisao === "aprovar",
    observacao,
    aplicarDescontos
  )
  if (erro) return { erro }

  revalidar(id)
  redirect(
    daDiretoria
      ? await voltarNaLista(`/painel/institucional/diretoria/diarias/${id}`, { salvo: "1" })
      : // Mantém o ?de= e o recorte da lista de origem: o voltar continua levando a ela.
        await voltarNaLista(`/painel/pessoal/diarias/${id}`, { salvo: "1" })
  )
}

// ── Tipos de diária ────────────────────────────────────────────────────────

function lerCamposTipo(formData: FormData) {
  const nome = String(formData.get("nome") ?? "").trim()
  const valorBruto = String(formData.get("valor_reembolso") ?? "")
    .trim()
    .replace(/\./g, "")
    .replace(",", ".")
  if (!nome) return { erro: "Informe o nome do tipo de diária." }
  const valor_reembolso = Number(valorBruto)
  if (!valorBruto || Number.isNaN(valor_reembolso) || valor_reembolso <= 0) {
    return { erro: "Informe o valor da diária (ex.: 350,00)." }
  }
  // `diaria` (categoria) é enum NOT NULL — sempre gravamos um valor válido.
  const diaria = categoriaDiariaValida(String(formData.get("categoria") ?? ""))
  const quadroBruto = String(formData.get("quadro") ?? "funcionario")
  const quadro = ["funcionario", "diretor", "ambos"].includes(quadroBruto)
    ? quadroBruto
    : "funcionario"
  const descricao = String(formData.get("descricao") ?? "").trim() || null
  return { nome, diaria, valor_reembolso, descricao, quadro, ativa: formData.get("ativa") === "on" }
}

function erroTipo(mensagem: string): EstadoForm {
  if (/quadro/i.test(mensagem)) {
    // Falta aplicar supabase/diarias-diretoria.sql.
    return {
      erro: "O campo “Vale para” ainda não está ativado nesta instalação. Avise o suporte do Confluir.",
    }
  }
  if (/descricao/i.test(mensagem)) {
    // Falta aplicar supabase/historicos-oficios-diarias.sql.
    return {
      erro: avisoIndisponivel("A descrição do tipo de diária"),
    }
  }
  if (/nome|ativa|column|schema/i.test(mensagem)) {
    // Falta aplicar supabase/diarias.sql.
    return {
      erro: "Os tipos de diária ainda não estão ativados nesta instalação. Avise o suporte do Confluir.",
    }
  }
  return { erro: mensagem }
}

export async function criarTipoDiaria(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const dados = lerCamposTipo(formData)
  if ("erro" in dados) return dados

  const admin = await createAdminClient()
  const { error } = await admin.from("financeiro_diarias").insert({
    ...dados,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) return erroTipo(`Não foi possível criar: ${mensagemErro(error)}`)

  revalidar()
  redirect("/painel/pessoal/diarias/tipos?salvo=1")
}

export async function atualizarTipoDiaria(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Tipo inválido." }

  const dados = lerCamposTipo(formData)
  if ("erro" in dados) return dados

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("financeiro_diarias")
    .update(dados, { count: "exact" })
    .eq("id", id)
  if (error) return erroTipo(`Não foi possível salvar: ${mensagemErro(error)}`)
  if (count === 0) return { erro: "Tipo não encontrado." }

  revalidar()
  // Volta na linha salva, não no topo da página.
  redirect(await voltarNaLista("/painel/pessoal/diarias/tipos", { salvo: "1", linha: id }, `registro-${id}`))
}

export async function excluirTipoDiaria(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Tipo inválido." }

  const emUso = await tipoDiariaEmUso(id)
  if (emUso > 0) {
    return {
      erro: `Este tipo é usado por ${emUso} solicitaç${emUso === 1 ? "ão" : "ões"} — desative-o em vez de excluir.`,
    }
  }

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("financeiro_diarias")
    .delete({ count: "exact" })
    .eq("id", id)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Tipo não encontrado." }

  revalidar()
  return { ok: "Tipo excluído." }
}


/**
 * Projeto da diária já lançada (26/11). A diária de funcionário é do Pessoal;
 * a de diretor, da Diretoria — cada uma com a permissão da sua porta.
 */
export async function definirProjetoDiariaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const id = String(formData.get("diaria_id") ?? "")
  const { buscarSolicitacaoDiaria } = await import("@/lib/db/diarias")
  const diaria = await buscarSolicitacaoDiaria(id)
  if (!diaria) return { erro: "Diária não encontrada." }
  if (diaria.beneficiarioTipo === "diretor") await requirePermissao("diretoria_diarias", ["configuracoes"])
  else await requirePermissao("pessoal_gestao", ["pessoal_diarias"])
  const { definirProjetoDaDiaria } = await import("@/lib/db/projetos")
  const projetoAntes = diaria.projeto_id
  const projetoId = String(formData.get("projeto_id") ?? "").trim() || null
  const r = await definirProjetoDaDiaria(id, projetoId)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/painel/pessoal/diarias/${id}`)
  revalidatePath(`/painel/institucional/diretoria/diarias/${id}`)
  for (const pid of [projetoAntes, projetoId]) if (pid) revalidatePath(`/painel/ferramentas/projetos/${pid}`)
  return { ok: r.ok }
}
