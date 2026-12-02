import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { avisar, type Destinatario } from "@/lib/db/avisos"
import { esquemaAusente, hojeSP, texto } from "@/lib/db/comum"
import type { ContextoEmail } from "@/lib/email"
import { marcoDoLembreteAssinatura } from "@/lib/oficios-constantes"
import { mensagemErro } from "@/lib/erro-amigavel"

const DIA_SP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })

function diasEntre(de: string, ate: string): number {
  const a = Date.UTC(+de.slice(0, 4), +de.slice(5, 7) - 1, +de.slice(8, 10))
  const b = Date.UTC(+ate.slice(0, 4), +ate.slice(5, 7) - 1, +ate.slice(8, 10))
  return Math.round((b - a) / 86_400_000)
}

function juntar(nomes: string[]): string {
  return nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`
}

/**
 * OFÍCIO PARADO EM ASSINATURA (23/11/2026), no tick diário das pendências.
 * Ofícios ficavam semanas em "Aguardando assinatura" sem ninguém lembrar
 * (16 na entidade, alguns desde setembro). Quem enviou recebe o lembrete
 * aos 3, 7 e 14 dias de espera e, depois, a cada 14 dias — uma vez por marco
 * (chave em avisos_entregas), num aviso só por pessoa no dia — com os dois caminhos: reenviar o convite ou,
 * se o ofício foi assinado à mão ou pelo gov.br, finalizar com o PDF.
 * A espera conta do envio mais recente aos que ainda não assinaram.
 */
export async function lembrarOficiosParados(
  client: SupabaseClient,
  tenantId: string,
  contexto: ContextoEmail
): Promise<{ parados: number; avisos: number; erros: string[] }> {
  const erros: string[] = []
  const hoje = hojeSP()
  const { data: oficios, error } = await client
    .from("oficios")
    .select("id, numero, ano, enviado_por_id")
    .eq("emp_proprietaria_id", tenantId)
    .eq("situacao", "Aguardando assinatura")
    .not("enviado_por_id", "is", null)
    .limit(500)
  if (error) {
    if (!esquemaAusente(error)) erros.push(mensagemErro(error))
    return { parados: 0, avisos: 0, erros }
  }
  const lista = oficios ?? []
  if (!lista.length) return { parados: 0, avisos: 0, erros }

  const { data: envelopes } = await client
    .from("documento_assinaturas")
    .select("oficio_id, nome, enviado_em")
    .eq("emp_proprietaria_id", tenantId)
    .in("oficio_id", lista.map((o) => String(o.id)))
    .eq("situacao", "pendente")
  const pendentes = new Map<string, { nomes: string[]; enviadoEm: string }>()
  for (const e of envelopes ?? []) {
    const id = String(e.oficio_id)
    const enviado = texto(e.enviado_em)
    if (!enviado) continue
    const atual = pendentes.get(id) ?? { nomes: [], enviadoEm: enviado }
    if (texto(e.nome)) atual.nomes.push(String(e.nome))
    if (enviado > atual.enviadoEm) atual.enviadoEm = enviado
    pendentes.set(id, atual)
  }

  const remetentes = [...new Set(lista.map((o) => String(o.enviado_por_id)))]
  const { data: us } = await client
    .from("usuarios")
    .select("id, nome_completo, nome_guerra, email")
    .in("id", remetentes)
    .eq("emp_proprietaria_id", tenantId)
    .not("inativo", "is", true)
    .not("deletado", "is", true)
  const pessoa = new Map<string, Destinatario>(
    (us ?? []).map((u) => [
      String(u.id),
      { id: String(u.id), nome: texto(u.nome_completo) ?? texto(u.nome_guerra), email: texto(u.email), permissoes: {} },
    ])
  )

  // Um aviso só por pessoa no dia, com todos os ofícios que chegaram a um
  // marco novo (no primeiro dia, 16 parados viravam 16 avisos de uma vez).
  // O marco de cada ofício segue registrado em avisos_entregas, para não
  // voltar no dia seguinte.
  type Item = { id: string; numero: string; quem: string; dias: number }
  const porRemetente = new Map<string, Item[]>()
  let parados = 0
  for (const o of lista) {
    const p = pendentes.get(String(o.id))
    if (!p) continue
    const enviadoDia = DIA_SP.format(new Date(p.enviadoEm))
    const dias = diasEntre(enviadoDia, hoje)
    const marco = marcoDoLembreteAssinatura(dias)
    if (marco == null) continue
    parados++
    const remetenteId = String(o.enviado_por_id)
    if (!pessoa.has(remetenteId)) continue
    const { error: falha } = await client.from("avisos_entregas").insert({
      emp_proprietaria_id: tenantId,
      usuario_id: remetenteId,
      evento: "oficio_assinatura_parada",
      chave: `oficio:${o.id}:parado:${enviadoDia}:${marco}`,
    })
    if (falha?.code === "23505") continue
    if (falha && !esquemaAusente(falha)) {
      erros.push(`${o.id}: ${mensagemErro(falha)}`)
      continue
    }
    const itens = porRemetente.get(remetenteId) ?? []
    itens.push({
      id: String(o.id),
      numero: o.numero != null ? `${o.numero}/${o.ano}` : "sem número",
      quem: p.nomes.length ? juntar(p.nomes) : "quem assina",
      dias,
    })
    porRemetente.set(remetenteId, itens)
  }

  const amb = { client, tenantId, contexto }
  const caminhos = "Reenvie o convite ou, se foi assinado à mão ou pelo gov.br, finalize o ofício com o PDF assinado."
  let avisos = 0
  for (const [remetenteId, itens] of porRemetente) {
    const remetente = pessoa.get(remetenteId)
    if (!remetente) continue
    itens.sort((a, b) => b.dias - a.dias)
    const um = itens.length === 1 ? itens[0] : null
    const listados = itens
      .slice(0, 10)
      .map((i) => `Ofício ${i.numero} (${i.quem}, há ${i.dias} dias)`)
      .join("; ")
    const resto = itens.length > 10 ? ` e mais ${itens.length - 10}` : ""
    try {
      avisos += await avisar(
        [remetente],
        {
          texto: um
            ? `O Ofício ${um.numero} espera a assinatura de ${um.quem} há ${um.dias} dias. ${caminhos}`
            : `${itens.length} ofícios seus esperam assinatura: ${listados}${resto}. ${caminhos}`,
          link: um
            ? `/painel/ferramentas/oficios/${um.id}`
            : `/painel/ferramentas/oficios?situacao=${encodeURIComponent("Aguardando assinatura")}`,
          evento: "oficio_assinatura_parada",
          assunto: um ? `Ofício ${um.numero} esperando assinatura` : `${itens.length} ofícios esperando assinatura`,
          chaveEntrega: `oficios-parados:${hoje}`,
        },
        amb
      )
    } catch (e) {
      erros.push(`${remetenteId}: ${e instanceof Error ? mensagemErro(e) : String(e)}`)
    }
  }
  return { parados, avisos, erros }
}
