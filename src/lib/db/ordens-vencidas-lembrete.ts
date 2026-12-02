import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"

import { alcadaDe, avisar, usuariosComPermissao } from "@/lib/db/avisos"
import { esquemaAusente, hojeSP } from "@/lib/db/comum"
import { SITUACAO_EM_AUTORIZACAO } from "@/lib/db/ordens-ciclo"
import type { ContextoEmail } from "@/lib/email"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { temExigenciaDaOrdem } from "@/lib/ordens-exigencia"
import { marcoDoLembrete } from "@/lib/ordens-vencidas"
import type { BotaoTelegram } from "@/lib/telegram"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * ORDEM VENCENDO SEM AUTORIZAÇÃO (30/11/2026). A ordem de custeio de 18/11
 * ficou parada em autorização depois do vencimento sem ninguém ser avisado: o
 * aviso de entrada na alçada sai uma vez só, e a caixa de entrada só ajuda
 * quem abre o painel. Agora o tick diário lembra os aprovadores no dia do
 * vencimento, 3 dias depois e, enquanto continuar parada, a cada 7 dias.
 *
 * Vai a quem pode aprovar aquela ordem: avaliador com alçada que cobre o valor
 * e, se for o caso, a permissão de custeio ou de contratos
 * (lib/ordens-exigencia.ts) — o mesmo recorte da tela de Avaliações. Uma
 * entrega por ordem e marco (avisos_entregas): dia sem tick não perde o
 * lembrete, e rodar de novo no dia não repete.
 */

type Linha = Record<string, unknown>

function diasDesde(vencimento: string, hoje: string): number {
  return Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${vencimento.slice(0, 10)}T12:00:00Z`)) / 86_400_000)
}

export async function lembrarOrdensVencidasEmAutorizacao(
  client: SupabaseClient,
  tenantId: string,
  contexto: ContextoEmail
): Promise<{ vencidas: number; avisos: number; erros: string[] }> {
  const erros: string[] = []
  const hoje = hojeSP()
  const { data, error } = await client
    .from("ordens_pagamento")
    .select("id, codigo, tipo, descricao, valor_inicial_cobranca, vencimento, custeio_id, contrato_id, processo_compra_id")
    .eq("emp_proprietaria_id", tenantId)
    .eq("situacao", SITUACAO_EM_AUTORIZACAO)
    .not("excluido", "is", true)
    .not("valor_inicial_cobranca", "is", null)
    .lte("vencimento", hoje)
    .order("vencimento", { ascending: true })
    .limit(500)
  if (error) {
    if (esquemaAusente(error)) return { vencidas: 0, avisos: 0, erros }
    return { vencidas: 0, avisos: 0, erros: [mensagemErro(error)] }
  }
  const ordens = (data ?? []) as Linha[]
  if (!ordens.length) return { vencidas: 0, avisos: 0, erros }

  const amb = { client, tenantId, contexto }
  const contratoIds = [...new Set(ordens.map((o) => o.contrato_id).filter(Boolean).map(String))]
  const apoio = new Set<string>()
  for (let i = 0; i < contratoIds.length; i += 100) {
    const { data: cs } = await client.from("contratos").select("id").eq("apoio_institucional", true).in("id", contratoIds.slice(i, i + 100))
    for (const c of (cs ?? []) as Linha[]) apoio.add(String(c.id))
  }
  const avaliadores = await usuariosComPermissao("aquisicoes_avaliacoes", [], amb)

  let avisos = 0
  for (const o of ordens) {
    const dias = diasDesde(String(o.vencimento), hoje)
    const marco = marcoDoLembrete(dias)
    if (marco === null) continue
    const valor = Number(o.valor_inicial_cobranca ?? 0)
    const quem = avaliadores.filter(
      (a) => alcadaDe(a.permissoes) >= valor && alcadaDe(a.permissoes) > 0 && temExigenciaDaOrdem(a.permissoes as Record<string, unknown>, o, apoio)
    )
    if (!quem.length) continue
    const codigo = String(o.codigo ?? "")
    const quando = dias === 0 ? "vence hoje" : `venceu em ${formatarData(String(o.vencimento))} (há ${dias} dia${dias === 1 ? "" : "s"})`
    const descricao = String(o.descricao ?? "").slice(0, 140)
    const botoes: BotaoTelegram[][] = [[{ texto: "✅ Aprovar", dado: `ord:a:${o.id}` }, { texto: "↩️ Devolver", dado: `ord:d:${o.id}` }]]
    try {
      avisos += await avisar(
        quem,
        {
          texto: `A ordem ${codigo} (${o.tipo ?? "Ordem"}, ${formatarMoeda(valor)}) ${quando} e ainda espera autorização${descricao ? `: ${descricao}` : "."}`,
          link: "/painel/aprovar",
          evento: "pendencia_aprovacao",
          assunto: dias === 0 ? `Ordem ${codigo} vence hoje sem autorização` : `Ordem ${codigo} vencida sem autorização`,
          telegramBotoes: botoes,
          chaveEntrega: `ordem-vencida:${o.id}:${marco}`,
        },
        amb
      )
    } catch (e) {
      erros.push(`${codigo}: ${e instanceof Error ? mensagemErro(e) : String(e)}`)
    }
  }
  return { vencidas: ordens.length, avisos, erros }
}
