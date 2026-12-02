import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { hojeSP } from "@/lib/db/comum"
import { contextoDoTenant } from "@/lib/db/comunicacao-mensagens"
import { enviarLoteAviso } from "@/lib/db/votacao-aviso"
import { enviarLoteAvisoContato } from "@/lib/db/votacao-aviso-contato"
import { janelasOnline } from "@/lib/db/votacao-sem-link"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * ENVIO AUTOMÁTICO DOS LINKS PESSOAIS (fase 2 do plano de 16/10/2026).
 *
 * Na rodada com o envio automático ligado, os links começam a sair sozinhos
 * N horas antes da abertura da votação pela internet — e continuam saindo a
 * quem entrar na lista depois, até a votação terminar. A falha do provedor
 * volta para a fila UMA vez, 1 h depois. Quem dispara é o tick de 15 em 15
 * minutos (/api/votacao/tick), fora de requisição: service client e tenant
 * explícitos. Colunas: supabase/votacao-aviso-fase2.sql.
 *
 * Motivo: na assembleia da SLB (14/10) o link chegou a todos e 79% votaram
 * sem código; na da Baker (07/10), só 20% tinham o link quando a votação abriu.
 */

/** Opções da tela: horas antes da abertura. */
export const OPCOES_AVISO_AUTO = [24, 48, 72] as const

/** Espera antes de tentar de novo um envio que o provedor recusou. */
const ESPERA_NOVA_TENTATIVA_MS = 3600_000

export type AvisoAutoDaRodada = {
  /** false = falta rodar supabase/votacao-aviso-fase2.sql. */
  disponivel: boolean
  horas: number | null
  /** Quando os links começam a sair (ms); null se a votação já abriu ou não há data. */
  comecaEm: number | null
  /** Já está na janela de envio (o tick manda a cada 15 min). */
  ativo: boolean
}

export async function avisoAutoDaRodada(rodadaId: string): Promise<AvisoAutoDaRodada> {
  const client = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await client
    .from("voto_rod_assembleias")
    .select("aviso_auto_horas")
    .eq("id", rodadaId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (error) return { disponivel: false, horas: null, comecaEm: null, ativo: false }
  const horas = typeof data?.aviso_auto_horas === "number" ? data.aviso_auto_horas : null
  if (horas === null) return { disponivel: true, horas: null, comecaEm: null, ativo: false }
  const [janela] = await janelasOnline({ client, emp }, { rodadaIds: [rodadaId] })
  if (!janela) return { disponivel: true, horas, comecaEm: null, ativo: false }
  const comecaEm = janela.abreEm === null ? null : janela.abreEm - horas * 3600_000
  return { disponivel: true, horas, comecaEm, ativo: janela.aberta || (comecaEm !== null && comecaEm <= Date.now()) }
}

/** Liga (horas antes da abertura) ou desliga (null) o envio automático da rodada. */
export async function configurarAvisoAuto(rodadaId: string, horas: number | null): Promise<{ erro?: string }> {
  if (horas !== null && !(OPCOES_AVISO_AUTO as readonly number[]).includes(horas)) {
    return { erro: "Escolha 24, 48 ou 72 horas antes da abertura." }
  }
  const client = await createAdminClient()
  const { error } = await client
    .from("voto_rod_assembleias")
    .update({ aviso_auto_horas: horas })
    .eq("id", rodadaId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") {
      // Falta aplicar supabase/votacao-aviso-fase2.sql.
      return { erro: "O aviso automático da votação ainda não está ativado nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  }
  return {}
}

export type ResultadoAvisoAuto = {
  rodadas: number
  enviados: number
  /** Avisados pelo contato escolhido no link geral (e-mail pessoal/Telegram). */
  contatos: number
  novasTentativas: number
  /** Rodadas que pararam no limite de tempo (seguem no próximo tick). */
  interrompidas: number
  erros: string[]
}

/** Devolve à fila, uma vez, as falhas com mais de 1 h. */
async function reenfileirarFalhas(client: SupabaseClient, emp: string, rodadaId: string): Promise<number> {
  const { data, error } = await client
    .from("voto_assembleias_aptos")
    .update({ aviso_email_em: null, aviso_email_para: null, aviso_email_erro: null, aviso_tentativas: 1 })
    .eq("emp_proprietaria_id", emp)
    .eq("rod_assembleia_id", rodadaId)
    .eq("aviso_email_erro", "falha")
    .eq("aviso_tentativas", 0)
    .lt("aviso_email_em", new Date(Date.now() - ESPERA_NOVA_TENTATIVA_MS).toISOString())
    .is("hora_voto", null)
    .select("id")
  if (error) throw new Error(`falhas: ${mensagemErro(error)}`)
  return data?.length ?? 0
}

/**
 * Rodadas (fora do envio automático) que já tiveram o primeiro envio e têm
 * apto com contato do link geral ainda não avisado por ele — quem se cadastrou
 * depois do envio recebe o link no próximo tick. Rodada que nunca enviou fica
 * de fora: o contato sai junto do primeiro envio, quando o sindicato o fizer.
 */
async function rodadasComContatoPendente(client: SupabaseClient, emp: string, rodadaIds: string[]): Promise<string[]> {
  const comPendente: string[] = []
  for (const rodadaId of rodadaIds) {
    const base = () =>
      client
        .from("voto_assembleias_aptos")
        .select("id", { count: "exact", head: true })
        .eq("emp_proprietaria_id", emp)
        .eq("rod_assembleia_id", rodadaId)
    const pendentes = await base()
      .is("aviso_contato_em", null)
      .is("hora_voto", null)
      .is("presenca_em", null)
      .or("email_contato.not.is.null,telegram_chat_id.not.is.null")
    // Sem a coluna (migração não aplicada): nada a fazer.
    if (pendentes.error || !pendentes.count) continue
    const enviou = await base().not("aviso_primeiro_em", "is", null)
    if (!enviou.error && enviou.count) comPendente.push(rodadaId)
  }
  return comPendente
}

/**
 * Tick: para cada rodada com envio automático ligado e já na janela, devolve
 * as falhas antigas à fila e envia aos pendentes em lotes, até `limite` (ms).
 */
export async function rodarAvisosAutomaticos(opcoes: {
  /** Service client (só o tick o cria): sem tenant na requisição, cada leitura filtra à mão. */
  client: SupabaseClient
  limite: number
  tenant?: string | null
}): Promise<ResultadoAvisoAuto> {
  const r: ResultadoAvisoAuto = { rodadas: 0, enviados: 0, contatos: 0, novasTentativas: 0, interrompidas: 0, erros: [] }
  const client = opcoes.client
  // Todas as rodadas vivas: as de envio automático e, para o aviso ao contato
  // escolhido no link geral, as que já tiveram o primeiro envio (fase 1, 21/10).
  let q = client
    .from("voto_rod_assembleias")
    .select("emp_proprietaria_id")
    .not("apuracao_encerrada", "is", true)
    .or(`termino.gte.${hojeSP()},termino.is.null`)
  if (opcoes.tenant) q = q.eq("emp_proprietaria_id", opcoes.tenant)
  const { data, error } = await q
  if (error) {
    r.erros.push(`rodadas: ${mensagemErro(error)}`)
    return r
  }
  const tenants = [...new Set((data ?? []).map((x) => String(x.emp_proprietaria_id)))]

  for (const emp of tenants) {
    const janelas = await janelasOnline({ client, emp })
    const agora = Date.now()
    const naJanela = janelas.filter(
      (j) => j.avisoAutoHoras !== null && (j.aberta || (j.abreEm !== null && j.abreEm - j.avisoAutoHoras * 3600_000 <= agora))
    )
    const contatosPendentes = await rodadasComContatoPendente(
      client,
      emp,
      janelas.filter((j) => !naJanela.includes(j)).map((j) => j.rodadaId)
    )
    if (naJanela.length === 0 && contatosPendentes.length === 0) continue
    const contexto = await contextoDoTenant(emp, client)
    for (const rodadaId of contatosPendentes) {
      if (Date.now() > opcoes.limite) {
        r.interrompidas++
        break
      }
      const nome = janelas.find((j) => j.rodadaId === rodadaId)?.rodadaNome ?? rodadaId
      try {
        for (;;) {
          if (Date.now() > opcoes.limite) {
            r.interrompidas++
            break
          }
          const lote = await enviarLoteAvisoContato(rodadaId, 60, { client, tenantId: emp, contexto })
          if (lote.erro || !lote.resultado) {
            r.erros.push(`${nome} (contato): ${lote.erro ?? "falha no envio"}`)
            break
          }
          r.contatos += lote.resultado.enviados
          if (lote.resultado.restantes === 0 || lote.resultado.processados === 0) break
        }
      } catch (e) {
        r.erros.push(`${nome} (contato): ${e instanceof Error ? mensagemErro(e) : String(e)}`)
      }
    }
    for (const j of naJanela) {
      if (Date.now() > opcoes.limite) {
        r.interrompidas++
        continue
      }
      r.rodadas++
      try {
        r.novasTentativas += await reenfileirarFalhas(client, emp, j.rodadaId)
        for (;;) {
          if (Date.now() > opcoes.limite) {
            r.interrompidas++
            break
          }
          const lote = await enviarLoteAviso(j.rodadaId, 60, { client, tenantId: emp, contexto })
          if (lote.erro || !lote.resultado) {
            r.erros.push(`${j.rodadaNome ?? j.rodadaId}: ${lote.erro ?? "falha no envio"}`)
            break
          }
          r.enviados += lote.resultado.enviados
          r.contatos += lote.resultado.contatos ?? 0
          if (lote.resultado.restantes === 0 || lote.resultado.processados === 0) break
        }
      } catch (e) {
        r.erros.push(`${j.rodadaNome ?? j.rodadaId}: ${e instanceof Error ? mensagemErro(e) : String(e)}`)
      }
    }
  }
  return r
}
