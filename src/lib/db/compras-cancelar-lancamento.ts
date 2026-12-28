import "server-only"

import { texto } from "@/lib/db/comum"
import { travaDoMesFechado } from "@/lib/db/meses-fechados"
import { cancelarOrdem, registrarEvento } from "@/lib/db/ordens-ciclo"
import { mensagemErro } from "@/lib/erro-amigavel"
import { formatarMoeda } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * CANCELAR LANÇAMENTO (10/12/2026). Compra lançada por engano (em
 * duplicidade, no valor errado, relançada depois): cancela a compra, as ordens
 * dela e — paga em dinheiro pelo caixa — o débito do caixa, num passo só.
 *
 * Antes não havia caminho: a ordem paga não se cancela, e quem lançou usava
 * "Compra cancelada pelo vendedor", que manda a devolução para o banco e deixa
 * o caixa debitado (compra 2026.1207.1644.1106, R$ 485 no caixa da Simone).
 *
 * Desde 28/12/2026 vale também para a compra do setor de Aquisição já comprada
 * (as não compradas têm o "Cancelar processo"). Fica de fora a que veio do
 * sistema antigo: lá a ordem que a pagou pode não estar ligada a ela.
 *
 * Trava quando o dinheiro saiu de fato e precisa voltar por outro caminho:
 * ordem paga pelo banco, pelo cartão ou em pagamento (Processando); mês
 * fechado para a contabilidade; caixa com prestação de contas já aprovada
 * depois do débito; e compra já registrada como cancelada pelo vendedor.
 */

const ENCERRADAS = ["Cancelada", "Estornado"]

type Ordem = {
  id: string
  codigo: string | null
  situacao: string | null
  caixa_conta_id: string | null
  data_pagamento: string | null
  valor_pago: number | null
  valor_inicial_cobranca: number | null
}

type Mov = { id: string; conta_id: string; valor: number; ordem_pagamento_id: string; created_at: string }

/** O que impede cancelar o lançamento (null = pode), e o que vai acontecer. */
export async function analisarCancelamentoLancamento(processoId: string): Promise<{
  bloqueio: string | null
  ordens: Ordem[]
  movs: Mov[]
  avisos: string[]
}> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const vazio = (bloqueio: string) => ({ bloqueio, ordens: [], movs: [], avisos: [] })

  const { data: proc } = await admin
    .from("compras_solicitacoes")
    .select("id, aquisicao_direta, comprado, cancelado, bubble_id")
    .eq("id", processoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!proc) return vazio("Processo não encontrado.")
  if (proc.cancelado) return vazio("A compra já está cancelada.")
  if (!proc.comprado) return vazio("A compra ainda não foi registrada como comprada: use Cancelar processo.")
  if (proc.aquisicao_direta !== true && (proc.aquisicao_direta !== false || proc.bubble_id)) {
    return vazio("A compra veio do sistema antigo: a ordem que a pagou pode não estar ligada a ela. Fale com o Financeiro.")
  }

  const { data: forns } = await admin.from("compras_fornecimentos").select("id, cancelamento_desfecho").eq("processo_id", processoId)
  if ((forns ?? []).some((f) => f.cancelamento_desfecho)) {
    return vazio("A compra está registrada como cancelada pelo vendedor: desfaça esse registro antes de cancelar o lançamento.")
  }

  const { data: ords } = await admin
    .from("ordens_pagamento")
    .select("id, codigo, situacao, caixa_conta_id, data_pagamento, valor_pago, valor_inicial_cobranca")
    .eq("emp_proprietaria_id", emp)
    .eq("processo_compra_id", processoId)
  const ordens = ((ords ?? []) as Ordem[]).filter((o) => !ENCERRADAS.includes(String(o.situacao)))

  const emPagamento = ordens.find((o) => o.situacao === "Processando")
  if (emPagamento) {
    return vazio(`A ordem ${emPagamento.codigo ?? ""} está em pagamento no banco: peça ao Financeiro para tirá-la do pagamento antes.`)
  }
  const pagas = ordens.filter((o) => o.situacao === "Paga")
  const ids = pagas.map((o) => o.id)
  const { data: ms } = ids.length
    ? await admin
        .from("caixa_movimentacoes")
        .select("id, conta_id, valor, ordem_pagamento_id, created_at")
        .eq("emp_proprietaria_id", emp)
        .in("ordem_pagamento_id", ids)
        .eq("situacao", "confirmada")
        .neq("tipo", "devolucao")
    : { data: [] }
  const movs = ((ms ?? []) as Mov[]).map((m) => ({ ...m, valor: Number(m.valor) }))
  const doCaixa = new Set(movs.map((m) => String(m.ordem_pagamento_id)))
  const foraDoCaixa = pagas.find((o) => !o.caixa_conta_id || !doCaixa.has(o.id))
  if (foraDoCaixa) {
    return vazio(
      `A ordem ${foraDoCaixa.codigo ?? ""} já foi paga pelo banco ou pelo cartão: o dinheiro saiu de fato. Se o vendedor devolveu, use "Compra cancelada pelo vendedor"; se não, fale com o Financeiro.`
    )
  }

  const travaMes = await travaDoMesFechado(pagas.map((o) => o.data_pagamento), "cancelar o lançamento")
  if (travaMes) return vazio(travaMes)

  const avisos: string[] = []
  const contaIds = [...new Set(movs.map((m) => m.conta_id))]
  if (contaIds.length) {
    const [{ data: contas }, { data: prest }] = await Promise.all([
      admin.from("caixa_contas").select("id, nome").in("id", contaIds),
      admin.from("caixa_prestacoes").select("conta_id, situacao, decidida_em, created_at").in("conta_id", contaIds).in("situacao", ["aprovada", "aguardando"]),
    ])
    const nome = new Map((contas ?? []).map((c) => [String(c.id), String(c.nome)]))
    for (const m of movs) {
      const aprovadaDepois = (prest ?? []).find(
        (p) => p.conta_id === m.conta_id && p.situacao === "aprovada" && String(p.decidida_em ?? p.created_at) > m.created_at
      )
      if (aprovadaDepois) {
        return vazio(
          `O débito já entrou numa prestação de contas aprovada do caixa "${nome.get(m.conta_id) ?? "caixa"}": o Financeiro corrige pelo caixa (aporte ou acerto).`
        )
      }
    }
    for (const id of contaIds) {
      const aguardando = (prest ?? []).some((p) => p.conta_id === id && p.situacao === "aguardando")
      const total = movs.filter((m) => m.conta_id === id).reduce((s, m) => s + m.valor, 0)
      avisos.push(
        `${formatarMoeda(total)} voltam ao saldo do caixa "${nome.get(id) ?? "caixa"}".` +
          (aguardando ? " A prestação de contas dele está aguardando o Financeiro: o responsável desfaz o envio e presta contas de novo." : "")
      )
    }
  }
  return { bloqueio: null, ordens, movs, avisos }
}

export async function cancelarLancamentoCompra(
  processoId: string,
  usuarioId: string,
  motivo: string
): Promise<{ erro?: string; avisos?: string[] }> {
  const motivoLimpo = motivo.replace(/\s+/g, " ").trim()
  if (motivoLimpo.length < 10) return { erro: "Explique o engano (pelo menos 10 caracteres)." }
  const a = await analisarCancelamentoLancamento(processoId)
  if (a.bloqueio) return { erro: a.bloqueio }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const texto_ = `Lançamento feito por engano, cancelado: ${motivoLimpo}`.slice(0, 1000)
  const agora = new Date().toISOString()

  // Ordens pagas pelo caixa: desfaz o pagamento e cancela o débito.
  for (const o of a.ordens.filter((x) => x.situacao === "Paga")) {
    const { error } = await admin
      .from("ordens_pagamento")
      .update({ situacao: "Cancelada", cancelamento_motivo: texto_, cancelado_em: agora, cancelado_por_id: usuarioId, data_pagamento: null, valor_pago: null })
      .eq("id", o.id)
      .eq("emp_proprietaria_id", emp)
      .eq("situacao", "Paga")
    if (error) return { erro: `Não foi possível cancelar a ordem ${o.codigo ?? ""}: ${mensagemErro(error)}` }
    const movsDela = a.movs.filter((m) => m.ordem_pagamento_id === o.id).map((m) => m.id)
    await admin.from("caixa_movimentacoes").update({ situacao: "cancelada" }).in("id", movsDela).eq("situacao", "confirmada")
    await registrarEvento(o.id, "cancelada", usuarioId, texto_, {
      situacao_anterior: "Paga",
      debito_do_caixa: "cancelado",
      antes: { data_pagamento: o.data_pagamento, valor_pago: o.valor_pago },
    })
    await (await import("@/lib/db/compras-cancelamento"))
      .desfazerUsosDaOrdem(o.id, texto_)
      .catch((e) => console.error("desfazerUsosDaOrdem:", e instanceof Error ? e.message : e))
  }
  // Não pagas: o cancelamento normal (débito do caixa e crédito abatido voltam).
  for (const o of a.ordens.filter((x) => x.situacao !== "Paga")) {
    const r = await cancelarOrdem(o.id, usuarioId, texto_)
    if (r.erro) return { erro: `Ordem ${o.codigo ?? ""}: ${r.erro}` }
  }

  const { error } = await admin
    .from("compras_solicitacoes")
    .update({ cancelado: true, cancelado_quando: agora, cancelado_por_id: usuarioId, cancelado_motivo: texto_, em_cotacao: false, updated_at: agora })
    .eq("id", processoId)
    .eq("emp_proprietaria_id", emp)
  if (error) return { erro: `As ordens foram canceladas, mas a compra não: ${mensagemErro(error)}` }
  return { avisos: a.avisos.length ? a.avisos : undefined }
}

/** Compra feita pelo setor de Aquisição (não é aquisição direta). */
export async function compraDoSetor(processoId: string): Promise<boolean> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("compras_solicitacoes")
    .select("aquisicao_direta")
    .eq("id", processoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return data?.aquisicao_direta !== true
}

/** Texto curto para a tela: o que o cancelamento vai fazer com as ordens. */
export function resumoDasOrdens(ordens: { codigo: string | null; situacao: string | null }[]): string {
  if (!ordens.length) return "A compra não tem ordem de pagamento em aberto."
  return ordens.map((o) => `${texto(o.codigo) ?? "ordem"} (${o.situacao})`).join(", ")
}
