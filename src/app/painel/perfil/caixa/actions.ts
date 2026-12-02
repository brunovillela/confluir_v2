"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { registroDaDiferenca } from "@/lib/caixa-diferenca"
import { saldoDaConta } from "@/lib/db/caixa"
import { bloqueioPrestacao, reconhecimentosEmAberto, recusarAporteCaixa } from "@/lib/db/caixa-reconhecimento"
import { buscarOrdensParaVincular, vincularOrdemAoCaixa, type OrdemVinculavel } from "@/lib/db/caixa-vincular"
import { createAdminClient } from "@/lib/supabase/admin"
import { parseMoedaBR, parseValorBR } from "@/lib/valores"
import { mensagemErro } from "@/lib/erro-amigavel"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Conta ativa do usuário logado — toda action daqui exige titularidade. */
async function contaDoResponsavel(usuarioId: string) {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("caixa_contas")
    .select("id, situacao, ativa")
    .eq("responsavel_usuario_id", usuarioId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("ativa", true)
    .limit(1)
    .maybeSingle()
  return data
}

function revalidar(contaId: string): never {
  revalidatePath("/painel/perfil/caixa")
  revalidatePath("/painel/financeiro/caixas")
  revalidatePath(`/painel/financeiro/caixas/${contaId}`)
  revalidatePath("/painel")
  redirect("/painel/perfil/caixa?salvo=1")
}

/** Confirma o recebimento do aporte — a verba é liberada e a conta ABRE. */
export async function confirmarAporte(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()

  const movId = String(formData.get("movimentacao_id") ?? "")
  if (!UUID.test(movId)) return { erro: "Aporte inválido." }

  const conta = await contaDoResponsavel(sessao.usuario.id)
  if (!conta) return { erro: "Você não tem uma conta de caixa ativa." }

  const agora = new Date().toISOString()
  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("caixa_movimentacoes")
    .update(
      { situacao: "confirmada", confirmada_em: agora },
      { count: "exact" }
    )
    .eq("id", movId)
    .eq("conta_id", conta.id)
    .eq("tipo", "aporte")
    .eq("situacao", "pendente")
  if (error) return { erro: `Não foi possível confirmar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Aporte não encontrado ou já confirmado." }

  if (conta.situacao !== "aberta") {
    await admin
      .from("caixa_contas")
      .update({ situacao: "aberta", updated_at: agora })
      .eq("id", conta.id)
  }

  revalidar(conta.id)
}

/** Recusa o aporte (com motivo) — fica fora do saldo e quem lançou é avisado. */
export async function recusarAporte(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()

  const movId = String(formData.get("movimentacao_id") ?? "")
  if (!UUID.test(movId)) return { erro: "Aporte inválido." }
  const motivo = String(formData.get("motivo") ?? "").trim()
  if (motivo.length < 5) return { erro: "Diga por que você recusa o aporte." }

  const conta = await contaDoResponsavel(sessao.usuario.id)
  if (!conta) return { erro: "Você não tem uma conta de caixa ativa." }

  const { erro } = await recusarAporteCaixa(movId, conta.id, sessao.usuario.id, motivo)
  if (erro) return { erro }

  revalidar(conta.id)
}

/** Busca ordens para vincular ao caixa (beneficiário ou código). */
export async function buscarOrdensCaixa(termo: string): Promise<{ ordens: OrdemVinculavel[]; erro?: string }> {
  const sessao = await requireSessaoPainel()
  const conta = await contaDoResponsavel(sessao.usuario.id)
  if (!conta) return { ordens: [], erro: "Você não tem uma conta de caixa ativa." }
  return { ordens: await buscarOrdensParaVincular(termo) }
}

/**
 * Vincula uma ordem de pagamento ao caixa (substitui o "Registrar compra"
 * avulso): a ordem passa a Dinheiro com este caixa e a despesa entra no
 * extrato ligada a ela.
 */
export async function vincularOrdemCaixa(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const ordemId = String(formData.get("ordem_id") ?? "")
  if (!UUID.test(ordemId)) return { erro: "Escolha a ordem de pagamento." }
  const conta = await contaDoResponsavel(sessao.usuario.id)
  if (!conta) return { erro: "Você não tem uma conta de caixa ativa." }
  const { erro } = await vincularOrdemAoCaixa(sessao.usuario.id, ordemId, formData.get("nao_duplicada") === "1")
  if (erro) return { erro }
  revalidatePath("/painel/financeiro/ordens")
  revalidatePath(`/painel/financeiro/ordens/${ordemId}`)
  revalidar(conta.id)
}

/** Pede a prestação de contas — a conta trava até a decisão do financeiro. */
export async function prestarContas(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()

  const conta = await contaDoResponsavel(sessao.usuario.id)
  if (!conta) return { erro: "Você não tem uma conta de caixa ativa." }
  if (conta.situacao !== "aberta") {
    return { erro: "A conta precisa estar aberta para prestar contas." }
  }
  // Despesa ainda não reconhecida (ou não transferida) deixa o saldo errado.
  const bloqueio = bloqueioPrestacao(await reconhecimentosEmAberto(conta.id))
  if (bloqueio) return { erro: bloqueio }

  const observacao = String(formData.get("observacao") ?? "").trim() || null
  // parseMoedaBR: "2.450" é R$ 2.450,00 (o outro leria R$ 2,45).
  const saldoDeclarado = parseMoedaBR(
    String(formData.get("saldo_declarado") ?? "")
  )
  if (saldoDeclarado === null || saldoDeclarado < 0) {
    return {
      erro: "Conte e informe o dinheiro em mãos (0,00 se não sobrou nada).",
      campo: "saldo_declarado",
    }
  }
  const saldo = await saldoDaConta(conta.id).catch(() => null)
  if (saldo === null) {
    return { erro: "Não foi possível calcular o saldo da conta. Tente de novo." }
  }
  const diferenca = registroDaDiferenca(saldoDeclarado, saldo)
  if (diferenca && !observacao) {
    return {
      erro: `${diferenca}. Confira a contagem e explique em Observações. Se houve perda ou extravio, use Relatar problema.`,
      campo: "observacao",
    }
  }

  const agora = new Date().toISOString()
  const admin = await createAdminClient()
  const { error } = await admin.from("caixa_prestacoes").insert({
    conta_id: conta.id,
    observacao,
    saldo_declarado: saldoDeclarado,
    aberta_por_usuario_id: sessao.usuario.id,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) return { erro: `Não foi possível abrir a prestação: ${mensagemErro(error)}` }

  await admin
    .from("caixa_contas")
    .update({ situacao: "prestacao_pendente", updated_at: agora })
    .eq("id", conta.id)

  revalidar(conta.id)
}

/**
 * Desfaz o envio da prestação enquanto o gestor ainda não decidiu: a
 * prestação fica "desfeita" no histórico e a conta volta a abrir.
 */
export async function desfazerPrestacao(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()

  const prestacaoId = String(formData.get("prestacao_id") ?? "")
  if (!UUID.test(prestacaoId)) return { erro: "Prestação inválida." }

  const conta = await contaDoResponsavel(sessao.usuario.id)
  if (!conta) return { erro: "Você não tem uma conta de caixa ativa." }

  const agora = new Date().toISOString()
  const admin = await createAdminClient()
  // O filtro em "aguardando" garante que o gestor não decidiu no meio-tempo.
  const { error, count } = await admin
    .from("caixa_prestacoes")
    .update(
      {
        situacao: "desfeita",
        decidida_por_usuario_id: sessao.usuario.id,
        decidida_em: agora,
      },
      { count: "exact" }
    )
    .eq("id", prestacaoId)
    .eq("conta_id", conta.id)
    .eq("situacao", "aguardando")
  if (error) return { erro: `Não foi possível desfazer: ${mensagemErro(error)}` }
  if (count === 0) {
    return { erro: "A prestação já foi avaliada pelo gestor e não pode mais ser desfeita." }
  }

  await admin
    .from("caixa_contas")
    .update({ situacao: "aberta", updated_at: agora })
    .eq("id", conta.id)
    .eq("situacao", "prestacao_pendente")

  revalidar(conta.id)
}

/** Relata perda/problema com o dinheiro — abre ocorrência para investigação. */
export async function relatarPerda(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()

  const conta = await contaDoResponsavel(sessao.usuario.id)
  if (!conta) return { erro: "Você não tem uma conta de caixa ativa." }

  const descricao = String(formData.get("descricao") ?? "").trim()
  if (!descricao) return { erro: "Descreva o que aconteceu." }
  const valor = parseValorBR(String(formData.get("valor") ?? ""))

  const admin = await createAdminClient()
  const { error } = await admin.from("caixa_ocorrencias").insert({
    conta_id: conta.id,
    descricao,
    valor,
    relatada_por_usuario_id: sessao.usuario.id,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) return { erro: `Não foi possível relatar: ${mensagemErro(error)}` }

  revalidar(conta.id)
}
