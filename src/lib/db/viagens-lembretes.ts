import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { avisar } from "@/lib/db/avisos"
import { esquemaAusente, hojeSP, lerEmLotes, texto } from "@/lib/db/comum"
import { mapItem } from "@/lib/db/viagens"
import { blocoItem } from "@/lib/db/viagens-atendimento"
import { enviarEmail, type ContextoEmail } from "@/lib/email"
import { botaoEmail, escaparHtml, paragrafo, textoSuave, tituloEmail } from "@/lib/email-layout"
import { formatarData } from "@/lib/formato"
import { calendarioDaViagem, inicioDaViagem, precisaLembrete } from "@/lib/viagens-agenda"
import type { SituacaoViagem } from "@/lib/viagens-constantes"

/**
 * Rotina diária (api/viagens/lembrete/tick, 01/12/2026): viagem reservada
 * que começa hoje ou amanhã lembra quem viaja, com localizador, horários,
 * hotel, o bilhete e o .ics. Um lembrete por viagem (`lembrete_em`).
 * Quem tem conta recebe pelos canais que escolheu em Meu perfil → Avisos
 * (evento "viagens"); convidado, pelo e-mail do pedido.
 */
export async function lembrarViagensProximas(
  tenantId: string,
  client: SupabaseClient,
  contexto: ContextoEmail
): Promise<{ viagens: number; avisos: number }> {
  const hoje = hojeSP()
  // Lê tudo antes de marcar: marcar no meio tiraria linhas do filtro e os
  // lotes seguintes pulariam viagens. Viagem passada que nunca teve lembrete
  // continua no filtro, por isso não dá para parar nos primeiros 1.000.
  let linhas: Record<string, unknown>[]
  try {
    linhas = await lerEmLotes((de, ate) =>
      client
        .from("viagens_solicitacoes")
        .select(
          "id, numero, motivo, situacao, lembrete_em, beneficiario_tipo, beneficiario_usuario_id, convidado_nome, convidado_email, viagens_itens(*, fornecedor:empresa!viagens_itens_fornecedor_id_fkey(nome_fantasia, nome_razao))"
        )
        .eq("emp_proprietaria_id", tenantId)
        .eq("situacao", "atendida")
        .is("lembrete_em", null)
        .order("id")
        .range(de, ate)
    )
  } catch (e) {
    const erro = e as { message?: string; code?: string }
    if (!esquemaAusente(erro) && erro.code !== "42703") console.error("lembrarViagensProximas:", erro.message)
    return { viagens: 0, avisos: 0 }
  }

  let viagens = 0
  let avisos = 0
  for (const l of linhas) {
    const itens = ((l.viagens_itens ?? []) as Record<string, unknown>[]).map(mapItem).sort((a, b) => a.ordem - b.ordem)
    const v = {
      numero: l.numero === null || l.numero === undefined ? null : Number(l.numero),
      motivo: String(l.motivo ?? ""),
      situacao: l.situacao as SituacaoViagem,
      lembreteEm: texto(l.lembrete_em),
      itens,
    }
    if (!precisaLembrete(v, hoje)) continue

    // Marca antes de avisar: se o envio falhar no meio, não repete amanhã em dobro.
    const { data: marcada } = await client
      .from("viagens_solicitacoes")
      .update({ lembrete_em: new Date().toISOString() })
      .eq("id", String(l.id))
      .is("lembrete_em", null)
      .select("id")
    if (!marcada?.length) continue
    viagens++

    const inicio = inicioDaViagem(v)!
    const quando = inicio === hoje ? "hoje" : `amanhã (${formatarData(inicio)})`
    const vouchers = await Promise.all(
      itens.map(async (i) =>
        i.voucher
          ? ((await client.storage.from("compras").createSignedUrl(i.voucher, 7 * 24 * 3600)).data?.signedUrl ?? null)
          : null
      )
    )
    const link = `/painel/perfil/viagens/${String(l.id)}`
    const html = (nome: string | null, comLink: boolean) =>
      [
        tituloEmail("Sua viagem é " + (inicio === hoje ? "hoje" : "amanhã")),
        paragrafo(`Olá${nome ? `, ${escaparHtml(nome.split(" ")[0])}` : ""}!`),
        paragrafo(
          `A viagem nº ${v.numero ?? "—"} — <em>${escaparHtml(v.motivo)}</em> — começa ${quando}. Os dados da reserva:`
        ),
        ...itens.map((item, i) => blocoItem(item, i, vouchers[i] ?? null)),
        comLink ? botaoEmail(`${contexto.origem}${link}`, "Ver a viagem no Confluir") : "",
        // Só o e-mail do convidado leva o anexo; quem tem conta usa Pôr na agenda.
        textoSuave(`Leve um documento com foto. ${comLink ? "" : "O arquivo anexo põe a viagem na sua agenda. "}Boa viagem!`),
      ].join("\n")
    const anexo = {
      nome: `viagem-${v.numero ?? "confluir"}.ics`,
      base64: Buffer.from(calendarioDaViagem(v), "utf-8").toString("base64"),
    }
    const assunto = `Lembrete: viagem nº ${v.numero ?? ""} ${inicio === hoje ? "hoje" : "amanhã"} — {ENTIDADE}`

    const usuarioId = texto(l.beneficiario_usuario_id)
    if (usuarioId) {
      const { data: u } = await client
        .from("usuarios")
        .select("id, email, nome_completo, nome_guerra")
        .eq("id", usuarioId)
        .maybeSingle()
      if (u) {
        const nome = texto(u.nome_guerra) ?? texto(u.nome_completo)
        avisos += await avisar(
          [{ id: usuarioId, nome, email: texto(u.email), permissoes: {} }],
          {
            texto: `Lembrete: sua viagem nº ${v.numero ?? "—"} começa ${quando}. Localizador e horários no Confluir.`,
            link,
            evento: "viagens",
            assunto,
            html: html(nome, true),
            chaveEntrega: `lembrete-viagem:${String(l.id)}`,
          },
          { client, tenantId, contexto }
        )
      }
    } else {
      const email = texto(l.convidado_email)
      if (email) {
        const ok = await enviarEmail({
          processo: "viagens.atendimento",
          email,
          nome: texto(l.convidado_nome),
          assunto,
          html: html(texto(l.convidado_nome), false),
          contexto,
          anexos: [anexo],
        }).catch(() => false)
        if (ok) avisos++
      }
    }
  }
  return { viagens, avisos }
}
