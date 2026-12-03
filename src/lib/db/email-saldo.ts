import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { avisarEntregaParada, avisarSaldoEmail } from "@/lib/db/email-avisos"
import { contaEnvioDaEntidade } from "@/lib/db/email-conta"
import { hojeBrasilia } from "@/lib/acessos-revisao-agenda"
import { entregaParada, janelaDoVigia, periodoDoAviso, textoEntregaParada } from "@/lib/email-entrega"
import { fraseSaldo, saldoDoPlano, situacaoSaldo, textoAvisoSaldo, type PlanoBrevo, type SaldoEmail, type SituacaoSaldo } from "@/lib/email-saldo"
import { createServiceClient } from "@/lib/supabase/admin"

/**
 * SALDO DO BREVO (Gestão › E-mail, 03/12/2026). O Brevo sem créditos aceita
 * o e-mail e não entrega, sem erro nenhum do nosso lado (lib/email-saldo.ts
 * explica). Aqui: a consulta do saldo (GET /v3/account), a conferência de
 * hora em hora do agendador (/api/gestao/email/saldo/tick) e a linha da tela.
 *
 * Conta da plataforma: o saldo é um só e o ritmo é o de todas as entidades que
 * mandam por ela; quem é avisada é a Gestão de cada entidade que mandou e-mail
 * pela plataforma nos últimos 7 dias. Conta própria (Brevo): o saldo e o ritmo
 * são da entidade. O Resend não informa saldo pela API: fica de fora.
 */

const DIAS_DO_RITMO = 7

export async function consultarSaldoBrevo(chave: string): Promise<{ saldo: SaldoEmail | null; erro: string | null }> {
  try {
    const r = await fetch("https://api.brevo.com/v3/account", { headers: { "api-key": chave, Accept: "application/json" }, cache: "no-store" })
    if (!r.ok) return { saldo: null, erro: `HTTP ${r.status}` }
    const corpo = (await r.json()) as { plan?: PlanoBrevo[] }
    return { saldo: saldoDoPlano(corpo.plan), erro: null }
  } catch (e) {
    console.error("saldo do Brevo:", e)
    return { saldo: null, erro: "falha de rede ao consultar o Brevo" }
  }
}

function chavePlataformaBrevo(): string | null {
  if (process.env.EMAIL_PROVEDOR === "resend") return null
  return process.env.BREVO_API_KEY || null
}

/** Conta pela qual a entidade manda hoje: a própria (Brevo) ou a da plataforma. */
async function contaDaEntidade(emp: string): Promise<{ plataforma: boolean; chave: string | null }> {
  const c = await contaEnvioDaEntidade(emp)
  if (c.credencial && c.remetenteEmail) return { plataforma: false, chave: c.credencial.provedor === "brevo" ? c.credencial.chave : null }
  return { plataforma: true, chave: chavePlataformaBrevo() }
}

async function enviadosNoRitmo(svc: SupabaseClient, emp: string): Promise<number> {
  const desde = new Date(Date.now() - DIAS_DO_RITMO * 24 * 3600_000).toISOString()
  const { count } = await svc
    .from("email_envios")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", emp)
    .eq("situacao", "enviado")
    .gte("criado_em", desde)
  return count ?? 0
}

export type ResultadoSaldoTick = { conta: string; creditos?: number; dias?: number | null; nivel?: string | null; avisadas: number; erro?: string }

/** Agendador (a cada 15 minutos): confere o saldo de cada conta Brevo em uso e avisa a Gestão. */
export async function conferirSaldosEmail(svc: SupabaseClient, unico?: string | null): Promise<ResultadoSaldoTick[]> {
  let q = svc.from("tenants").select("empresa_id")
  if (unico) q = q.eq("empresa_id", unico)
  const { data } = await q
  const emps = [...new Set((data ?? []).map((t) => String(t.empresa_id)))]

  const plataforma: { emp: string; enviados: number }[] = []
  const proprias: { emp: string; chave: string; enviados: number }[] = []
  for (const emp of emps) {
    const enviados = await enviadosNoRitmo(svc, emp)
    if (enviados === 0) continue
    const conta = await contaDaEntidade(emp)
    if (!conta.chave) continue
    if (conta.plataforma) plataforma.push({ emp, enviados })
    else proprias.push({ emp, chave: conta.chave, enviados })
  }

  const hoje = hojeBrasilia()
  const resultados: ResultadoSaldoTick[] = []
  const conferir = async (rotulo: string, chave: string, emps: string[], enviados: number, ehPlataforma: boolean) => {
    const { saldo, erro } = await consultarSaldoBrevo(chave)
    if (erro || !saldo) {
      resultados.push({ conta: rotulo, avisadas: 0, erro: erro ?? "conta sem limite de envio" })
      return
    }
    const media = enviados / DIAS_DO_RITMO
    const sit = situacaoSaldo(saldo, media, hoje)
    let avisadas = 0
    if (sit.nivel) {
      const texto = textoAvisoSaldo(sit.nivel, saldo, sit, media, ehPlataforma)
      for (const emp of emps) {
        try {
          if (await avisarSaldoEmail(emp, sit.nivel, texto)) avisadas++
        } catch (e) {
          console.error("aviso do saldo do e-mail:", e)
        }
      }
    }
    resultados.push({ conta: rotulo, creditos: saldo.creditos, dias: sit.dias, nivel: sit.nivel, avisadas })
  }

  const chavePlat = chavePlataformaBrevo()
  if (chavePlat && plataforma.length) {
    // O ritmo da conta da plataforma é o de todas as entidades que mandam por ela.
    await conferir("plataforma", chavePlat, plataforma.map((p) => p.emp), plataforma.reduce((s, p) => s + p.enviados, 0), true)
  }
  for (const p of proprias) await conferir(p.emp, p.chave, [p.emp], p.enviados, false)
  return resultados
}

/** Saldo da conta em uso, para a tela da Gestão › E-mail (guardado por 10 minutos). */
export type SaldoNaTela = { plataforma: boolean; saldo: SaldoEmail; situacao: SituacaoSaldo; frase: string }

const memo = new Map<string, { valor: SaldoNaTela | null; ate: number }>()

export async function saldoDaContaDeEnvio(emp: string): Promise<SaldoNaTela | null> {
  const m = memo.get(emp)
  if (m && m.ate > Date.now()) return m.valor
  let valor: SaldoNaTela | null = null
  try {
    const conta = await contaDaEntidade(emp)
    if (conta.chave) {
      const { saldo } = await consultarSaldoBrevo(conta.chave)
      if (saldo) {
        const svc = createServiceClient()
        let enviados = 0
        if (conta.plataforma) {
          const desde = new Date(Date.now() - DIAS_DO_RITMO * 24 * 3600_000).toISOString()
          const { count } = await svc.from("email_envios").select("id", { count: "exact", head: true }).eq("situacao", "enviado").gte("criado_em", desde)
          enviados = count ?? 0
        } else {
          enviados = await enviadosNoRitmo(svc, emp)
        }
        const situacao = situacaoSaldo(saldo, enviados / DIAS_DO_RITMO, hojeBrasilia())
        valor = { plataforma: conta.plataforma, saldo, situacao, frase: fraseSaldo(saldo, situacao) }
      }
    }
  } catch (e) {
    console.error("saldo do e-mail:", e)
  }
  memo.set(emp, { valor, ate: Date.now() + 10 * 60_000 })
  return valor
}

// ── Vigia de entrega ────────────────────────────────────────────────────────

export type ResultadoVigia = { tenant: string; total: number; comRetorno: number; parada: boolean; avisou: boolean; erro?: string }

/**
 * Para cada entidade que mandou pelo Brevo na janela madura (lib/email-entrega.ts):
 * quantos e-mails aceitos tiveram retorno (entregue, adiado ou rejeitado). Só
 * conta onde o retorno existe: a conta da plataforma (webhook ligado) e a
 * conta própria do Brevo com o token do webhook gerado. O Resend não tem
 * retorno no sistema: fica de fora.
 */
export async function vigiarEntregas(svc: SupabaseClient, unico?: string | null): Promise<ResultadoVigia[]> {
  const { de, ate } = janelaDoVigia()
  let q = svc.from("tenants").select("empresa_id")
  if (unico) q = q.eq("empresa_id", unico)
  const { data } = await q
  const emps = [...new Set((data ?? []).map((t) => String(t.empresa_id)))]
  const resultados: ResultadoVigia[] = []
  for (const emp of emps) {
    try {
      const base = () =>
        svc
          .from("email_envios")
          .select("id", { count: "exact", head: true })
          .eq("emp_proprietaria_id", emp)
          .eq("provedor", "brevo")
          .eq("situacao", "enviado")
          .gte("criado_em", de)
          .lt("criado_em", ate)
      const { count: total } = await base()
      if (!total) continue
      const conta = await contaEnvioDaEntidade(emp)
      const plataforma = !(conta.credencial && conta.remetenteEmail)
      if (!plataforma) {
        const { data: cfg } = await svc.from("email_config").select("webhook_token_final").eq("emp_proprietaria_id", emp).maybeSingle()
        if (!cfg?.webhook_token_final) continue
      }
      const { count } = await base().or("entregue_em.not.is.null,adiado_em.not.is.null,rejeitado_em.not.is.null")
      const comRetorno = count ?? 0
      const parada = entregaParada(total, comRetorno)
      const avisou = parada ? await avisarEntregaParada(emp, periodoDoAviso(), textoEntregaParada(total, comRetorno, de, ate, plataforma)) : false
      resultados.push({ tenant: emp, total, comRetorno, parada, avisou })
    } catch (e) {
      console.error("vigia de entrega do e-mail:", e)
      resultados.push({ tenant: emp, total: 0, comRetorno: 0, parada: false, avisou: false, erro: "falha na conferência" })
    }
  }
  return resultados
}
