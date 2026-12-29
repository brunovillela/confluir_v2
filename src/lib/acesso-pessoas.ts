import "server-only"

import { createHash } from "node:crypto"

import type { AgenteAutenticado } from "@/lib/acesso-agente"
import { CONECTORES_QUE_CADASTRAM, ONLINE_ATE_MS, type Conector } from "@/lib/acesso-agente-constantes"
import {
  desejadosDoEvento,
  esperaDaTentativa,
  eventoNaJanela,
  lerConfigAcesso,
  levaFoto,
  periodoDePassagem,
  planejar,
  type ConfigAcesso,
  type Desejado,
  type EventoAcesso,
  type InscricaoAcesso,
  type LinhaAcesso,
} from "@/lib/acesso-pessoas-regras"
import { esquemaAusente, lerEmLotes, lerEmLotesPorIds, texto } from "@/lib/db/comum"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient, createServiceClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * EVENTOS × CATRACAS (29/12/2026): os confirmados do evento nas catracas das
 * recepções ligadas a ele. As regras estão em lib/acesso-pessoas-regras.ts.
 *
 * O agente da sede chama /api/acesso/agente/pessoas a cada minuto: a chamada
 * recalcula a diferença (reconciliar) e devolve um lote de cadastros e
 * remoções; ele executa e devolve o resultado na chamada seguinte. Resultado
 * perdido = a linha continua pendente e volta no próximo lote; por isso o
 * agente procura a pessoa pela matrícula antes de criar.
 */

const LOTE = 10
const COLUNAS_INSC = "id, evento_id, nome, situacao, rsvp_confirmado, anonimizada_em, token, foto_url, foto_capturada_em, termo_foto_id"

type Servico = ReturnType<typeof createServiceClient>

async function modoFotoDaEntidade(svc: Servico, emp: string): Promise<string> {
  const { data, error } = await svc.from("eventos_config").select("modo_foto").eq("emp_proprietaria_id", emp).maybeSingle()
  if (error) throw new Error(mensagemErro(error))
  return texto(data?.modo_foto) ?? "nenhuma"
}

async function termosFaciais(svc: Servico, emp: string): Promise<Set<string>> {
  const { data, error } = await svc.from("eventos_termos").select("id").eq("emp_proprietaria_id", emp).eq("tipo", "foto_biometrica")
  if (error) throw new Error(mensagemErro(error))
  return new Set((data ?? []).map((t) => String(t.id)))
}

function mapInscricao(i: Record<string, unknown>, faciais: Set<string>): InscricaoAcesso {
  return {
    id: String(i.id),
    eventoId: String(i.evento_id),
    nome: texto(i.nome),
    situacao: String(i.situacao ?? ""),
    rsvpConfirmado: typeof i.rsvp_confirmado === "boolean" ? i.rsvp_confirmado : null,
    anonimizada: !!i.anonimizada_em,
    token: texto(i.token),
    fotoUrl: texto(i.foto_url),
    fotoCapturadaEm: texto(i.foto_capturada_em),
    consentiuFacial: !!i.termo_foto_id && faciais.has(String(i.termo_foto_id)),
  }
}

function mapEvento(e: Record<string, unknown>): EventoAcesso {
  return { id: String(e.id), inicio: texto(e.inicio), termino: texto(e.termino), situacao: String(e.situacao ?? "") }
}

/** Recalcula quem deveria estar nas catracas desta recepção e grava a diferença. */
async function reconciliar(svc: Servico, a: AgenteAutenticado, modoFoto: string, faciais: Set<string>, agora: number): Promise<void> {
  const { data: ligados, error } = await svc.from("acesso_eventos").select("evento_id").eq("agente_id", a.id).eq("emp_proprietaria_id", a.emp)
  if (error) throw new Error(mensagemErro(error))
  const eventos = (
    await lerEmLotesPorIds<Record<string, unknown>>(
      (ligados ?? []).map((l) => String(l.evento_id)),
      (fatia, de, ate) => svc.from("eventos").select("id, inicio, termino, situacao").eq("emp_proprietaria_id", a.emp).in("id", fatia).order("id").range(de, ate)
    )
  )
    .map(mapEvento)
    .filter((e) => eventoNaJanela(e, a.config, agora))

  const inscricoes = (
    await lerEmLotesPorIds<Record<string, unknown>>(
      eventos.map((e) => e.id),
      (fatia, de, ate) => svc.from("eventos_inscricoes").select(COLUNAS_INSC).eq("emp_proprietaria_id", a.emp).eq("situacao", "confirmada").in("evento_id", fatia).order("id").range(de, ate)
    )
  ).map((i) => mapInscricao(i, faciais))

  // Só o hash vai para a fila: a assinatura leva nome e código do inscrito.
  const desejados = eventos
    .flatMap((e) => desejadosDoEvento(e, inscricoes, a.config, modoFoto, agora))
    .map((d) => ({ ...d, assinatura: createHash("sha256").update(d.assinatura).digest("hex") }))
  // Todas as linhas em vigor, mais as já removidas dos eventos de agora (quem
  // cancelou e voltou reaproveita a linha: uma por inscrição e recepção).
  const colunas = "id, inscricao_id, acao, situacao, assinatura"
  const [vigentes, removidas] = await Promise.all([
    lerEmLotes<Record<string, unknown>>((de, ate) => svc.from("acesso_pessoas").select(colunas).eq("agente_id", a.id).eq("acao", "cadastrar").order("id").range(de, ate)),
    lerEmLotesPorIds<Record<string, unknown>>(
      eventos.map((e) => e.id),
      (fatia, de, ate) => svc.from("acesso_pessoas").select(colunas).eq("agente_id", a.id).eq("acao", "remover").in("evento_id", fatia).order("id").range(de, ate)
    ),
  ])
  const linhas: LinhaAcesso[] = [...vigentes, ...removidas].map((l) => ({
    id: String(l.id),
    inscricaoId: texto(l.inscricao_id),
    acao: l.acao as LinhaAcesso["acao"],
    situacao: l.situacao as LinhaAcesso["situacao"],
    assinatura: texto(l.assinatura),
  }))
  const plano = planejar(desejados, linhas)
  const instante = new Date(agora).toISOString()
  const pendente = { situacao: "pendente", mensagem: null, tentativas: 0, proxima_tentativa_em: instante, feito_em: null, updated_at: instante }

  const conferir = (e: { message: string; code?: string } | null) => {
    if (e) throw new Error(mensagemErro(e))
  }
  for (let i = 0; i < plano.inserir.length; i += 500) {
    const lote = plano.inserir.slice(i, i + 500)
    const { error: e } = await svc.from("acesso_pessoas").upsert(
      lote.map((d: Desejado) => ({ emp_proprietaria_id: a.emp, agente_id: a.id, evento_id: d.eventoId, inscricao_id: d.inscricaoId, assinatura: d.assinatura, acao: "cadastrar", ...pendente })),
      { onConflict: "agente_id,inscricao_id", ignoreDuplicates: true }
    )
    conferir(e)
  }
  for (let i = 0; i < plano.recadastrar.length; i += 20) {
    const r = await Promise.all(
      plano.recadastrar.slice(i, i + 20).map(({ id, desejado }) => svc.from("acesso_pessoas").update({ acao: "cadastrar", assinatura: desejado.assinatura, evento_id: desejado.eventoId, ...pendente }).eq("id", id))
    )
    for (const { error: e } of r) conferir(e)
  }
  for (let i = 0; i < plano.remover.length; i += 200) {
    const { error: e } = await svc.from("acesso_pessoas").update({ acao: "remover", assinatura: null, ...pendente }).in("id", plano.remover.slice(i, i + 200))
    conferir(e)
  }
}

type ResultadoPessoa = { id: string; acao: "cadastrar" | "remover"; assinatura: string | null; ok: boolean; mensagem: string | null }

/** O que o agente devolveu, conferido campo a campo. */
export function lerResultados(v: unknown): ResultadoPessoa[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .filter((x) => typeof x.id === "string" && /^[0-9a-f-]{36}$/i.test(x.id) && (x.acao === "cadastrar" || x.acao === "remover"))
    .slice(0, 50)
    .map((x) => ({
      id: x.id as string,
      acao: x.acao as "cadastrar" | "remover",
      assinatura: typeof x.versao === "string" ? x.versao : null,
      ok: x.ok === true,
      mensagem: typeof x.mensagem === "string" && x.mensagem ? x.mensagem.slice(0, 300) : null,
    }))
}

async function gravarResultados(svc: Servico, a: AgenteAutenticado, resultados: ResultadoPessoa[], agora: number): Promise<void> {
  const instante = new Date(agora).toISOString()
  for (const r of resultados) {
    const { data: l } = await svc.from("acesso_pessoas").select("id, inscricao_id, tentativas, acao, assinatura").eq("id", r.id).eq("agente_id", a.id).maybeSingle()
    // O pedido mudou enquanto o agente trabalhava: vale o pedido novo.
    if (!l || l.acao !== r.acao || (r.acao === "cadastrar" && texto(l.assinatura) !== r.assinatura)) continue
    const tentativas = Number(l.tentativas ?? 0) + 1
    const { error } = await svc
      .from("acesso_pessoas")
      .update({
        situacao: r.ok ? "feito" : "erro",
        mensagem: r.mensagem,
        tentativas,
        feito_em: r.ok ? instante : null,
        proxima_tentativa_em: new Date(agora + esperaDaTentativa(tentativas)).toISOString(),
        updated_at: instante,
      })
      .eq("id", r.id)
      .eq("acao", r.acao)
    if (error) throw new Error(mensagemErro(error))
    const inscricaoId = texto(l.inscricao_id)
    // No simulado ninguém foi a catraca nenhuma: marcar "enviado" criaria uma
    // pendência de remoção falsa se a pessoa pedisse exclusão.
    if (!inscricaoId || a.conector === "simulado") continue
    if (r.acao === "cadastrar") {
      // Com erro fica "pendente", e não "erro": pode ter entrado em parte das
      // catracas, e a exclusão a pedido do titular olha enviado/pendente.
      await svc
        .from("eventos_inscricoes")
        .update(r.ok ? { acesso_situacao: "enviado", acesso_enviado_em: instante } : { acesso_situacao: "pendente" })
        .eq("id", inscricaoId)
        .eq("emp_proprietaria_id", a.emp)
        .is("anonimizada_em", null)
    } else if (r.ok) {
      const { data: outras } = await svc.from("acesso_pessoas").select("id").eq("inscricao_id", inscricaoId).or("acao.eq.cadastrar,situacao.neq.feito").limit(1)
      if (!outras?.length) await svc.from("eventos_inscricoes").update({ acesso_situacao: "removido", acesso_removido_em: instante }).eq("id", inscricaoId).eq("emp_proprietaria_id", a.emp)
    }
  }
}

export type PessoaParaAgente = {
  id: string
  acao: "cadastrar" | "remover"
  /** Matrícula no equipamento: é por ela que o agente acha a pessoa depois. */
  matricula: string
  versao: string | null
  nome?: string
  /** Segundos desde 1970 (UTC). O agente ajusta ao relógio do equipamento. */
  de?: number
  ate?: number
  foto?: boolean
  qr?: string | null
}

export async function trocarPessoas(a: AgenteAutenticado, resultados: ResultadoPessoa[]): Promise<{ pessoas: PessoaParaAgente[] }> {
  if (!CONECTORES_QUE_CADASTRAM.includes(a.conector)) return { pessoas: [] }
  const svc = createServiceClient()
  const agora = Date.now()
  if (resultados.length) await gravarResultados(svc, a, resultados, agora)
  const [modoFoto, faciais] = await Promise.all([modoFotoDaEntidade(svc, a.emp), termosFaciais(svc, a.emp)])
  // Entre os lotes de uma mesma rodada não recalcula: só depois do último.
  if (!resultados.length) await reconciliar(svc, a, modoFoto, faciais, agora)

  const { data: fila, error } = await svc
    .from("acesso_pessoas")
    .select("id, acao, registro, assinatura, inscricao_id, evento_id")
    .eq("agente_id", a.id)
    .neq("situacao", "feito")
    .lte("proxima_tentativa_em", new Date(agora).toISOString())
    .order("proxima_tentativa_em")
    .order("id")
    .limit(LOTE)
  if (error) throw new Error(mensagemErro(error))

  const cadastrar = (fila ?? []).filter((l) => l.acao === "cadastrar")
  const inscricoes = new Map<string, InscricaoAcesso>()
  const eventos = new Map<string, EventoAcesso>()
  if (cadastrar.length) {
    const [i, e] = await Promise.all([
      svc.from("eventos_inscricoes").select(COLUNAS_INSC).eq("emp_proprietaria_id", a.emp).in("id", cadastrar.map((l) => String(l.inscricao_id))),
      svc.from("eventos").select("id, inicio, termino, situacao").eq("emp_proprietaria_id", a.emp).in("id", [...new Set(cadastrar.map((l) => String(l.evento_id)))]),
    ])
    if (i.error || e.error) throw new Error(mensagemErro(i.error ?? e.error!))
    for (const x of i.data ?? []) inscricoes.set(String(x.id), mapInscricao(x, faciais))
    for (const x of e.data ?? []) eventos.set(String(x.id), mapEvento(x))
  }

  const pessoas: PessoaParaAgente[] = []
  for (const l of fila ?? []) {
    const base = { id: String(l.id), matricula: `CF${l.registro}`, versao: texto(l.assinatura) }
    if (l.acao === "remover") {
      pessoas.push({ ...base, acao: "remover" })
      continue
    }
    const i = inscricoes.get(String(l.inscricao_id))
    const e = eventos.get(String(l.evento_id))
    const p = e ? periodoDePassagem(e, a.config) : null
    // Mudou desde a última conta: a próxima reconciliação resolve.
    if (!i || !e || !p || i.anonimizada || i.situacao !== "confirmada" || !i.nome) continue
    pessoas.push({
      ...base,
      acao: "cadastrar",
      nome: i.nome.trim(),
      de: Math.floor(p.de / 1000),
      ate: Math.floor(p.ate / 1000),
      foto: levaFoto(i, a.config, modoFoto),
      qr: a.config.enviarQr ? i.token : null,
    })
  }
  return { pessoas }
}

/** A foto de uma pessoa da fila DESTA recepção; null se não há o que mandar. */
export async function fotoParaAgente(a: AgenteAutenticado, id: string): Promise<ArrayBuffer | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const svc = createServiceClient()
  const { data: l } = await svc.from("acesso_pessoas").select("inscricao_id").eq("id", id).eq("agente_id", a.id).eq("acao", "cadastrar").neq("situacao", "feito").maybeSingle()
  if (!l?.inscricao_id) return null
  const [{ data: i }, modoFoto, faciais] = await Promise.all([
    svc.from("eventos_inscricoes").select(COLUNAS_INSC).eq("id", l.inscricao_id).eq("emp_proprietaria_id", a.emp).maybeSingle(),
    modoFotoDaEntidade(svc, a.emp),
    termosFaciais(svc, a.emp),
  ])
  if (!i) return null
  const insc = mapInscricao(i, faciais)
  if (insc.anonimizada || !levaFoto(insc, a.config, modoFoto)) return null
  const { data } = await svc.storage.from("eventos").download(insc.fotoUrl!)
  return data ? data.arrayBuffer() : null
}

// ── Painel (página do evento) ────────────────────────────────────────────────

export type RecepcaoDoEvento = {
  agenteId: string
  nome: string
  sede: string | null
  conector: Conector
  cadastra: boolean
  online: boolean
  semGrupo: boolean
  ligada: boolean
  config: ConfigAcesso
  cadastrados: number
  aCadastrar: number
  aRemover: number
  problemas: { nome: string; mensagem: string; erro: boolean }[]
}

export async function recepcoesDoEvento(eventoId: string): Promise<{ disponivel: boolean; recepcoes: RecepcaoDoEvento[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [ag, li] = await Promise.all([
    admin.from("acesso_agentes").select("id, nome, conector, config, ultimo_contato_em, sede:empresa_sede(nome)").eq("emp_proprietaria_id", emp).is("revogado_em", null).order("nome"),
    admin.from("acesso_eventos").select("agente_id").eq("emp_proprietaria_id", emp).eq("evento_id", eventoId),
  ])
  const erro = ag.error ?? li.error
  if (erro) {
    if (esquemaAusente(erro)) return { disponivel: false, recepcoes: [] }
    throw new Error(mensagemErro(erro))
  }
  if (!ag.data?.length) return { disponivel: true, recepcoes: [] }
  const linhas = await lerEmLotes<Record<string, unknown>>((de, ate) =>
    admin.from("acesso_pessoas").select("id, agente_id, acao, situacao, mensagem, inscricao:eventos_inscricoes(nome)").eq("emp_proprietaria_id", emp).eq("evento_id", eventoId).order("id").range(de, ate)
  )
  const ligadas = new Set((li.data ?? []).map((l) => String(l.agente_id)))
  const agora = Date.now()
  return {
    disponivel: true,
    recepcoes: ag.data.map((a) => {
      const id = String(a.id)
      const minhas = linhas.filter((l) => l.agente_id === id)
      const conector = a.conector as Conector
      const config = lerConfigAcesso(a.config)
      const sede = a.sede as { nome?: unknown } | { nome?: unknown }[] | null
      const contato = texto(a.ultimo_contato_em)
      return {
        agenteId: id,
        nome: String(a.nome),
        sede: Array.isArray(sede) ? texto(sede[0]?.nome) : texto(sede?.nome),
        conector,
        cadastra: CONECTORES_QUE_CADASTRAM.includes(conector),
        online: !!contato && agora - new Date(contato).getTime() < ONLINE_ATE_MS,
        semGrupo: conector === "controlid_equipamento" && config.grupoId === null,
        ligada: ligadas.has(id),
        config,
        cadastrados: minhas.filter((l) => l.acao === "cadastrar" && l.situacao === "feito").length,
        aCadastrar: minhas.filter((l) => l.acao === "cadastrar" && l.situacao !== "feito").length,
        aRemover: minhas.filter((l) => l.acao === "remover" && l.situacao !== "feito").length,
        problemas: minhas
          .filter((l) => texto(l.mensagem) && !(l.acao === "remover" && l.situacao === "feito"))
          .map((l) => {
            const insc = l.inscricao as { nome?: unknown } | { nome?: unknown }[] | null
            return { nome: texto(Array.isArray(insc) ? insc[0]?.nome : insc?.nome) ?? "(dados apagados)", mensagem: String(l.mensagem), erro: l.situacao === "erro" }
          })
          .sort((x, y) => Number(y.erro) - Number(x.erro) || x.nome.localeCompare(y.nome, "pt-BR")),
      }
    }),
  }
}

export async function ligarRecepcoes(eventoId: string, agenteIds: string[], usuarioId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: ev } = await admin.from("eventos").select("id").eq("id", eventoId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!ev) return { erro: "Evento não encontrado." }
  const { data: ag, error: e1 } = await admin.from("acesso_agentes").select("id, conector").eq("emp_proprietaria_id", emp).is("revogado_em", null)
  if (e1) return { erro: mensagemErro(e1) }
  const validos = new Set((ag ?? []).filter((a) => CONECTORES_QUE_CADASTRAM.includes(a.conector as Conector)).map((a) => String(a.id)))
  const querem = [...new Set(agenteIds)].filter((id) => validos.has(id))
  const { data: atuais, error: e2 } = await admin.from("acesso_eventos").select("id, agente_id").eq("evento_id", eventoId).eq("emp_proprietaria_id", emp)
  if (e2) return { erro: mensagemErro(e2) }
  const tirar = (atuais ?? []).filter((l) => !querem.includes(String(l.agente_id))).map((l) => String(l.id))
  const por = querem.filter((id) => !(atuais ?? []).some((l) => String(l.agente_id) === id))
  if (por.length) {
    const { error } = await admin.from("acesso_eventos").insert(por.map((agente_id) => ({ emp_proprietaria_id: emp, evento_id: eventoId, agente_id, criado_por: usuarioId })))
    if (error) return { erro: mensagemErro(error) }
  }
  if (tirar.length) {
    const { error } = await admin.from("acesso_eventos").delete().in("id", tirar).eq("emp_proprietaria_id", emp)
    if (error) return { erro: mensagemErro(error) }
  }
  return {}
}

/** Adianta a próxima tentativa de quem deu erro (e reenvia quem entrou com aviso, ex.: foto recusada). */
export async function tentarDeNovo(eventoId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const agora = new Date().toISOString()
  const { error } = await admin
    .from("acesso_pessoas")
    .update({ situacao: "pendente", tentativas: 0, proxima_tentativa_em: agora, updated_at: agora })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("evento_id", eventoId)
    .not("mensagem", "is", null)
  return error ? { erro: mensagemErro(error) } : {}
}
