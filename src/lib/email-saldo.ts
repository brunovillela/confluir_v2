/**
 * SALDO DE CRÉDITOS DO BREVO (Gestão › E-mail, 03/12/2026) — a parte pura.
 * Quando os créditos acabam, o Brevo aceita o e-mail pela API (responde com
 * sucesso) e não entrega: nada falha do nosso lado, e o aviso de "falhas
 * seguidas" não dispara. Foi o que aconteceu em 03/12/2026, das 10h às 14h.
 * Por isso o agendador consulta o saldo a cada 15 minutos
 * (lib/db/email-saldo.ts) e avisa a Gestão antes de acabar e quando acaba.
 * Sem `server-only`: testada em tests/unidade/gestao-email-saldo.spec.ts.
 */

/** Item de `plan` em GET /v3/account do Brevo. */
export type PlanoBrevo = { type?: string; credits?: number; creditsType?: string; startDate?: string; endDate?: string }

export type SaldoEmail = {
  /** Total de envios que ainda cabem (avulsos + assinatura). */
  creditos: number
  /** Créditos avulsos (pay as you go): não vencem. */
  avulsos: number
  /** Créditos da assinatura no período atual. */
  assinatura: number
  /** Quando a assinatura renova (AAAA-MM-DD), se houver. */
  renovaEm: string | null
}

/** Abaixo de tantos dias de envio no ritmo atual, a Gestão é avisada. */
export const DIAS_SALDO_BAIXO = 5

/**
 * Lê o saldo do plano. Null quando a conta não tem limite de envio (plano
 * sem `creditsType: "sendLimit"`): nada a vigiar.
 */
export function saldoDoPlano(plano: PlanoBrevo[] | null | undefined): SaldoEmail | null {
  const limitados = (plano ?? []).filter((p) => p.creditsType === "sendLimit")
  if (limitados.length === 0) return null
  let avulsos = 0
  let assinatura = 0
  let renovaEm: string | null = null
  for (const p of limitados) {
    const c = Math.max(0, Number(p.credits ?? 0) || 0)
    if (p.type === "payAsYouGo") avulsos += c
    else {
      assinatura += c
      if (p.endDate) renovaEm = p.endDate.slice(0, 10)
    }
  }
  return { creditos: avulsos + assinatura, avulsos, assinatura, renovaEm }
}

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

export type SituacaoSaldo = {
  nivel: "zerado" | "baixo" | null
  /** Dias de envio que o saldo cobre no ritmo atual; null sem envios recentes. */
  dias: number | null
  /** Dia (AAAA-MM-DD) em que o saldo acaba no ritmo atual. */
  acabaEm: string | null
}

/**
 * Zerado: nenhum crédito. Baixo: o saldo cobre até DIAS_SALDO_BAIXO dias no
 * ritmo dos últimos 7 dias e acaba antes de a assinatura renovar (se renova
 * antes, os créditos voltam e não há o que avisar).
 */
export function situacaoSaldo(s: SaldoEmail, mediaDiaria: number, hoje: string): SituacaoSaldo {
  if (s.creditos <= 0) return { nivel: "zerado", dias: 0, acabaEm: hoje }
  if (!(mediaDiaria > 0)) return { nivel: null, dias: null, acabaEm: null }
  const dias = Math.floor(s.creditos / mediaDiaria)
  const acabaEm = somarDias(hoje, dias)
  const renovaAntes = s.renovaEm !== null && s.renovaEm <= acabaEm
  return { nivel: dias <= DIAS_SALDO_BAIXO && !renovaAntes ? "baixo" : null, dias, acabaEm }
}

const inteiro = (n: number) => n.toLocaleString("pt-BR")
const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Uma linha para a tela: "4.986 créditos, uns 12 dias no ritmo atual (até 15/12)". */
export function fraseSaldo(s: SaldoEmail, sit: SituacaoSaldo): string {
  if (s.creditos <= 0) return "sem créditos: o Brevo aceita os e-mails, mas não os entrega"
  const base = `${inteiro(s.creditos)} ${s.creditos === 1 ? "crédito" : "créditos"}`
  if (sit.dias === null || !sit.acabaEm) return base
  const quando = sit.dias === 0 ? "acabam hoje no ritmo atual" : `uns ${sit.dias} ${sit.dias === 1 ? "dia" : "dias"} no ritmo atual (até ${dataBR(sit.acabaEm)})`
  return `${base}, ${quando}`
}

/** Texto do aviso à Gestão. `plataforma`: a conta compartilhada do Confluir, não a da entidade. */
export function textoAvisoSaldo(nivel: "zerado" | "baixo", s: SaldoEmail, sit: SituacaoSaldo, mediaDiaria: number, plataforma: boolean): string {
  const conta = plataforma ? "A conta de e-mail da plataforma (Brevo)" : "A conta de e-mail da entidade no Brevo"
  const onde = plataforma ? "Os créditos precisam ser recarregados no Brevo da plataforma." : "Recarregue os créditos no painel do Brevo."
  if (nivel === "zerado") {
    return `${conta} ficou sem créditos. Desde agora o Brevo aceita os e-mails, mas não os entrega (códigos de acesso, avisos, votação), e o sistema não tem como perceber cada um. ${onde} Os e-mails que não saíram não são reenviados sozinhos.`
  }
  const renova = s.renovaEm ? ` A assinatura só renova em ${dataBR(s.renovaEm)}.` : ""
  // Menos de um dia de saldo: "uns 0 dias" (aviso de 08/12/2026) não diz nada.
  const duracao = !sit.dias ? "menos de um dia" : `uns ${sit.dias} ${sit.dias === 1 ? "dia" : "dias"}`
  return `${conta} tem ${inteiro(s.creditos)} ${s.creditos === 1 ? "crédito" : "créditos"}, o suficiente para ${duracao} no ritmo atual (${inteiro(Math.round(mediaDiaria))} e-mails por dia).${renova} Quando acabam, o Brevo aceita os e-mails e não os entrega. ${onde}`
}
