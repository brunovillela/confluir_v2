"use server"

import { tenantAtual } from "@/lib/tenant"
import { parseMoedaBR } from "@/lib/valores"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  avaliarReembolso,
  marcarReembolsoPago,
  salvarPrazoReembolso,
  tipoReembolsoEmUso,
} from "@/lib/db/reembolsos"
import { voltarNaLista } from "@/lib/lista-estado-servidor"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro, textoDoErro } from "@/lib/erro-amigavel"

async function exigirAcesso() {
  // Sem chave dedicada no Bubble para reembolsos de ACT — só a gestão.
  return requirePermissao("pessoal_gestao", ["pessoal_reembolsos"])
}

function revalidar(id?: string) {
  revalidatePath("/painel/pessoal/reembolsos")
  revalidatePath("/painel/pessoal/reembolsos/tipos")
  revalidatePath("/painel/perfil/reembolsos")
  if (id) revalidatePath(`/painel/pessoal/reembolsos/${id}`)
}

// 30/11/2026: "350.50" é R$ 350,50 e "1.250" é R$ 1.250 (antes, 35.050).
const lerValorBR = (bruto: string): number | null => parseMoedaBR(bruto)

export async function avaliarReembolsoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  const decisao = String(formData.get("decisao") ?? "")
  if (!id) return { erro: "Solicitação inválida." }
  if (!["aprovar", "reprovar"].includes(decisao)) {
    return { erro: "Decisão inválida." }
  }

  const mes = String(formData.get("pagamento_mes") ?? "").trim() || null
  const ano = String(formData.get("pagamento_ano") ?? "").trim() || null
  if (decisao === "aprovar") {
    if (!mes || !ano) return { erro: "Informe o mês e o ano do contracheque em que o reembolso será pago." }
    if (!/^\d{4}$/.test(ano)) return { erro: "Ano da referência inválido (ex.: 2026)." }
  }

  const { erro } = await avaliarReembolso(id, sessao.usuario.id as string, {
    aprovar: decisao === "aprovar",
    valor_aprovado: lerValorBR(String(formData.get("valor_aprovado") ?? "")),
    observacao: String(formData.get("observacao") ?? "").trim() || null,
    pagamento_mes: mes,
    pagamento_ano: ano,
  })
  if (erro) return { erro }

  revalidar(id)
  // Mantém o ?de= e o recorte da lista de origem: o voltar continua levando a ela.
  redirect(await voltarNaLista(`/painel/pessoal/reembolsos/${id}`, { salvo: "1" }))
}

export async function marcarPagoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Solicitação inválida." }

  const { erro } = await marcarReembolsoPago(id)
  if (erro) return { erro }

  revalidar(id)
  return { ok: "Reembolso marcado como pago — o funcionário foi avisado." }
}

// ── Tipos de reembolso (ACT) ───────────────────────────────────────────────

function lerCamposTipo(formData: FormData) {
  const nome = String(formData.get("nome") ?? "").trim()
  const descricao = String(formData.get("descricao") ?? "").trim() || null
  const limiteBruto = String(formData.get("valor_limite") ?? "").trim()
  if (!nome) return { erro: "Informe o nome do reembolso (como está no ACT)." }
  const valor_limite = limiteBruto ? lerValorBR(limiteBruto) : null
  if (limiteBruto && (valor_limite === null || valor_limite <= 0)) {
    return { erro: "Teto inválido (ex.: 500,00; em branco = sem teto)." }
  }
  // Porcentagem da despesa que o ACT paga (em branco = 100%), gravada 0–1.
  const pctBruto = String(formData.get("porcentagem") ?? "").trim().replace("%", "").replace(",", ".")
  const pct = pctBruto ? Number(pctBruto) : 100
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
    return { erro: "Porcentagem inválida — de 1 a 100 (ex.: 70; em branco = 100%)." }
  }
  return {
    nome,
    descricao,
    valor_limite,
    proporcao_reembolsavel: Math.round(pct * 100) / 10000,
    ativa: formData.get("ativa") === "on",
    teto_periodo: ["mes", "ano"].includes(String(formData.get("teto_periodo"))) ? String(formData.get("teto_periodo")) : "pedido",
  }
}

export async function criarTipoReembolso(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const dados = lerCamposTipo(formData)
  if ("erro" in dados) return dados

  const admin = await createAdminClient()
  const { error } = await admin.from("pessoal_reembolsos_act_tipos").insert({
    ...dados,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) {
    return {
      erro: /relation|schema|does not exist/i.test(textoDoErro(error))
        ? // Falta aplicar supabase/reembolsos-act.sql.
          "Os reembolsos do ACT ainda não estão ativados nesta instalação. Avise o suporte do Confluir."
        : `Não foi possível criar: ${mensagemErro(error)}`,
    }
  }

  revalidar()
  redirect("/painel/pessoal/reembolsos/tipos?salvo=1")
}

export async function atualizarTipoReembolso(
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
    .from("pessoal_reembolsos_act_tipos")
    .update(
      { ...dados, updated_at: new Date().toISOString() },
      { count: "exact" }
    )
    .eq("id", id)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Tipo não encontrado." }

  revalidar()
  // Volta na linha salva, não no topo da página.
  redirect(await voltarNaLista("/painel/pessoal/reembolsos/tipos", { salvo: "1", linha: id }, `registro-${id}`))
}

export async function excluirTipoReembolso(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Tipo inválido." }

  const emUso = await tipoReembolsoEmUso(id)
  if (emUso > 0) {
    return {
      erro: `Este tipo é usado por ${emUso} solicitaç${emUso === 1 ? "ão" : "ões"} — desative-o em vez de excluir.`,
    }
  }

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("pessoal_reembolsos_act_tipos")
    .delete({ count: "exact" })
    .eq("id", id)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Tipo não encontrado." }

  revalidar()
  return { ok: "Tipo excluído." }
}

/**
 * Prazo do pedido de reembolso (14/11/2026): até quantos dias depois da data
 * da despesa o funcionário pode pedir. Só a Gestão de Pessoal define.
 */
export async function salvarPrazoReembolsoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const bruto = String(formData.get("prazo_dias") ?? "").trim()
  const dias = bruto ? Number(bruto) : null
  const { erro } = await salvarPrazoReembolso(dias)
  if (erro) return { erro, campo: "prazo_dias" }
  revalidar()
  return { ok: dias ? `Prazo salvo: ${dias} dias depois da despesa.` : "Prazo removido: pedidos aceitos sem limite de tempo." }
}
