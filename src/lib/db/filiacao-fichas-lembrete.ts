import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import type { ContextoEmail } from "@/lib/email"
import { enviarEmail } from "@/lib/email"
import { botaoEmail, escaparHtml, paragrafo, tituloEmail } from "@/lib/email-layout"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * FICHA DE FILIAÇÃO PARADA (revisão da Filiação, item 31), no tick diário das
 * pendências. Quem começou a ficha online e parou só era lembrado se a
 * secretaria ligasse ou reenviasse o link, um por um. Agora a própria pessoa
 * recebe um e-mail aos 3 e aos 7 dias parada — no máximo dois por parada (um
 * passo salvo ou um contato da secretaria renova a data e reabre a contagem).
 *
 * Só fichas paradas há até 30 dias: as abandonadas há mais tempo não recebem
 * e-mail do nada. Quem nunca abriu o link do e-mail (aguardando verificação)
 * fica de fora — o endereço pode estar errado.
 */

const MARCOS_DIAS = [3, 7] as const
const LIMITE_DIAS = 30
const EVENTO = "lembrete_pessoa"

type Linha = Record<string, unknown>
const t = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null)

export async function lembrarFichasParadas(
  client: SupabaseClient,
  tenantId: string,
  contexto: ContextoEmail
): Promise<{ lembretes: number; erros: string[] }> {
  const erros: string[] = []
  const agora = Date.now()
  const { data, error } = await client
    .from("filiacao_solicitacoes")
    .select("id, token, nome_completo, email, situacao, updated_at, link_expira_em")
    .eq("emp_proprietaria_id", tenantId)
    .in("situacao", ["em_preenchimento", "aguardando_assinatura"])
    .lt("updated_at", new Date(agora - MARCOS_DIAS[0] * 86_400_000).toISOString())
    .gt("updated_at", new Date(agora - LIMITE_DIAS * 86_400_000).toISOString())
    .not("email", "is", null)
  if (error) return { lembretes: 0, erros: [mensagemErro(error)] }
  const fichas = (data ?? []) as Linha[]
  if (!fichas.length) return { lembretes: 0, erros }

  const { data: evs } = await client
    .from("filiacao_solicitacao_eventos")
    .select("solicitacao_id, created_at")
    .in(
      "solicitacao_id",
      fichas.map((f) => String(f.id))
    )
    .eq("evento", EVENTO)
  const eventos = (evs ?? []) as Linha[]

  let lembretes = 0
  for (const f of fichas) {
    const parada = Date.parse(String(f.updated_at))
    const dias = Math.floor((agora - parada) / 86_400_000)
    // Lembretes desta parada (depois do último passo salvo ou contato).
    const feitos = eventos.filter((e) => e.solicitacao_id === f.id && Date.parse(String(e.created_at)) > parada).length
    const marco = MARCOS_DIAS[feitos]
    if (marco === undefined || dias < marco) continue

    const email = t(f.email)!
    const nome = t(f.nome_completo)
    const primeiroNome = nome?.split(/\s+/)[0] ?? null
    const ola = paragrafo(primeiroNome ? `Olá, ${escaparHtml(primeiroNome)}.` : "Olá.")
    const assinatura = f.situacao === "aguardando_assinatura"
    const linkVenceu = !assinatura && t(f.link_expira_em) !== null && Date.parse(String(f.link_expira_em)) < agora
    const linkFicha = `${contexto.origem}/ficha/${String(f.token)}`
    const html =
      tituloEmail(assinatura ? "Falta só assinar a sua ficha" : "Sua ficha de filiação está esperando") +
      ola +
      (assinatura
        ? paragrafo(
            `Você preencheu a ficha de filiação a ${escaparHtml(contexto.entidade)}, mas ela ainda não foi assinada. Baixe o PDF, assine no Assinador gov.br e envie o arquivo assinado pela mesma página.`
          ) + botaoEmail(linkFicha, "Assinar e enviar a ficha")
        : linkVenceu
          ? paragrafo(
              `Você começou a ficha de filiação a ${escaparHtml(contexto.entidade)} e parou no meio. O link anterior venceu, mas o que você preencheu está salvo: comece de novo pelo seu CPF e continue de onde parou.`
            ) + botaoEmail(`${contexto.origem}/filiar`, "Continuar pelo CPF")
          : paragrafo(
              `Você começou a ficha de filiação a ${escaparHtml(contexto.entidade)} e parou no meio. O que você preencheu está salvo: é só continuar de onde parou.`
            ) + botaoEmail(linkFicha, "Continuar minha filiação")) +
      paragrafo("Se tiver alguma dúvida, responda a este e-mail.")
    try {
      const ok = await enviarEmail({
        processo: "filiados.ficha_online_lembrete",
        email,
        nome,
        assunto: assinatura
          ? `Falta assinar a sua ficha de filiação — ${contexto.entidade}`
          : `Sua ficha de filiação está esperando — ${contexto.entidade}`,
        html,
        contexto,
      })
      if (!ok) {
        erros.push(`ficha ${String(f.id)}: e-mail não saiu`)
        continue
      }
      // Registrar o lembrete NÃO mexe em updated_at: a contagem da parada segue.
      await client.from("filiacao_solicitacao_eventos").insert({
        solicitacao_id: f.id,
        evento: EVENTO,
        detalhe: `dia ${marco}`,
        emp_proprietaria_id: tenantId,
      })
      lembretes++
    } catch (e) {
      erros.push(`ficha ${String(f.id)}: ${e instanceof Error ? mensagemErro(e) : String(e)}`)
    }
  }
  return { lembretes, erros }
}
