import "server-only"

import { randomBytes } from "node:crypto"

import { esquemaAusente, lerEmLotes, lerEmLotesPorIds } from "@/lib/db/comum"
import { listarDias, type Evento } from "@/lib/db/eventos"
import { formatarData } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Certificado de participação dos eventos (29/11/2026), no molde do dos
 * congressos: código público ("E" + 7) conferível em /verificar, nome e dias
 * de presença gravados na emissão, revogar sem apagar.
 *
 * Direito: o evento emite certificado (`eventos.certificado`), já terminou e a
 * pessoa teve presença registrada em pelo menos um dia — em qualquer situação
 * da inscrição, como a relação "só quem veio". Inscrição anonimizada não tem.
 */

const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

/** "E" + 7 caracteres sem ambiguidade (0/O, 1/I). "C" é congresso, "M" é moção. */
export function codigoCertificadoEvento(aleatorio: Uint8Array = randomBytes(8)): string {
  let s = "E"
  for (let i = 0; i < 7; i++) s += ALFABETO[aleatorio[i % aleatorio.length] % ALFABETO.length]
  return s
}

/** O evento já terminou (pelo término; sem ele, pelo início). */
export function eventoTerminou(evento: Pick<Evento, "inicio" | "termino">, agora = new Date()): boolean {
  const fim = evento.termino ?? evento.inicio
  return !!fim && new Date(fim).getTime() < agora.getTime()
}

/** "em 10/12/2026" ou "de 10/12 a 12/12/2026". */
export function periodoDoEvento(evento: Pick<Evento, "inicio" | "termino">): string | null {
  if (!evento.inicio) return null
  const ini = formatarData(evento.inicio)
  const fim = evento.termino ? formatarData(evento.termino) : ini
  return ini === fim ? `em ${ini}` : `de ${ini} a ${fim}`
}

export type LinhaCertificadoEvento = {
  inscricaoId: string
  nome: string
  convidado: boolean
  filiado: boolean
  filiacaoId: string | null
  diasPresente: number
  certificado: { id: string; codigo: string; emitidoEm: string; emitidoPor: string | null } | null
}

/** Quem teve presença no evento, com os dias e o certificado válido (se houver). */
export async function participantesComCertificado(
  eventoId: string,
  tenantId?: string
): Promise<{ linhas: LinhaCertificadoEvento[]; totalDias: number }> {
  const emp = tenantId ?? (await tenantAtual())
  const admin = await createAdminClient()
  const dias = await listarDias(eventoId)
  const idsDias = dias.map((d) => d.id)
  const presencas = idsDias.length
    ? await lerEmLotesPorIds<{ inscricao_id: string; dia_id: string }>(idsDias, (fatia, de, ate) =>
        admin
          .from("eventos_presencas")
          .select("inscricao_id, dia_id")
          .eq("emp_proprietaria_id", emp)
          .in("dia_id", fatia)
          .order("id")
          .range(de, ate)
      )
    : []
  const diasPorInscricao = new Map<string, Set<string>>()
  for (const p of presencas) {
    const s = diasPorInscricao.get(p.inscricao_id) ?? new Set<string>()
    s.add(p.dia_id)
    diasPorInscricao.set(p.inscricao_id, s)
  }
  const ids = [...diasPorInscricao.keys()]
  const [inscricoes, certs] = await Promise.all([
    ids.length
      ? lerEmLotesPorIds<{ id: string; nome: string | null; reservada_por: string | null; filiacao_id: string | null; anonimizada_em: string | null }>(
          ids,
          (fatia, de, ate) =>
            admin
              .from("eventos_inscricoes")
              .select("id, nome, reservada_por, filiacao_id, anonimizada_em")
              .eq("emp_proprietaria_id", emp)
              .in("id", fatia)
              .order("id")
              .range(de, ate)
        )
      : Promise.resolve([]),
    lerCertificadosValidos(eventoId, emp),
  ])
  const certPorInscricao = new Map(certs.map((c) => [c.inscricaoId, c]))
  const linhas = inscricoes
    .filter((i) => !i.anonimizada_em)
    .map((i) => {
      const c = certPorInscricao.get(i.id)
      return {
        inscricaoId: i.id,
        nome: (i.nome ?? "").trim() || "(sem nome)",
        convidado: !!i.reservada_por,
        filiado: !!i.filiacao_id,
        filiacaoId: i.filiacao_id,
        diasPresente: diasPorInscricao.get(i.id)?.size ?? 0,
        certificado: c ? { id: c.id, codigo: c.codigo, emitidoEm: c.emitidoEm, emitidoPor: c.emitidoPor } : null,
      }
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  return { linhas, totalDias: dias.length }
}

export type CertificadoEvento = {
  id: string
  inscricaoId: string
  codigo: string
  nome: string
  diasPresente: number
  totalDias: number
  emitidoEm: string
  emitidoPor: string | null
}

async function lerCertificadosValidos(eventoId: string, emp: string, inscricaoId?: string): Promise<CertificadoEvento[]> {
  const admin = await createAdminClient()
  let linhas: Record<string, unknown>[]
  try {
    linhas = await lerEmLotes((de, ate) => {
      let q = admin
        .from("eventos_certificados")
        .select("id, inscricao_id, codigo, nome, dias_presente, total_dias, emitido_em, emitido_por")
        .eq("emp_proprietaria_id", emp)
        .eq("evento_id", eventoId)
        .is("revogado_em", null)
      if (inscricaoId) q = q.eq("inscricao_id", inscricaoId)
      return q.order("id").range(de, ate)
    })
  } catch (e) {
    if (esquemaAusente(e as { code?: string })) return []
    throw e
  }
  return linhas
    .map((x) => ({
      id: x.id as string,
      inscricaoId: x.inscricao_id as string,
      codigo: x.codigo as string,
      nome: x.nome as string,
      diasPresente: Number(x.dias_presente ?? 1),
      totalDias: Number(x.total_dias ?? 1),
      emitidoEm: x.emitido_em as string,
      emitidoPor: (x.emitido_por as string | null) ?? null,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}

/** Certificados válidos do evento, em ordem alfabética (para o PDF de todos). */
export async function certificadosDoEvento(eventoId: string): Promise<CertificadoEvento[]> {
  return lerCertificadosValidos(eventoId, await tenantAtual())
}

async function inserir(
  evento: Pick<Evento, "id">,
  emp: string,
  linhas: LinhaCertificadoEvento[],
  totalDias: number,
  emitidoPor: string
): Promise<number> {
  if (linhas.length === 0) return 0
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("eventos_certificados")
    .insert(
      linhas.map((l) => ({
        emp_proprietaria_id: emp,
        evento_id: evento.id,
        inscricao_id: l.inscricaoId,
        codigo: codigoCertificadoEvento(),
        nome: l.nome,
        dias_presente: Math.max(1, l.diasPresente),
        total_dias: Math.max(1, totalDias),
        emitido_por: emitidoPor,
      }))
    )
    .select("id")
  if (error) throw new Error(error.code === "23505" ? "Outra pessoa emitiu certificados agora. Recarregue a página." : mensagemErro(error))
  return data?.length ?? 0
}

/** Emite o de quem teve presença e ainda não tem. */
export async function emitirCertificadosDoEvento(
  evento: Evento,
  emitidoPor: string
): Promise<{ erro?: string; emitidos: number }> {
  if (!evento.certificado) return { erro: "Este evento não emite certificado. Ligue a opção em Editar.", emitidos: 0 }
  if (!eventoTerminou(evento)) return { erro: "O certificado sai depois que o evento termina.", emitidos: 0 }
  const emp = await tenantAtual()
  const { linhas, totalDias } = await participantesComCertificado(evento.id, emp)
  try {
    const faltam = linhas.filter((l) => !l.certificado && l.diasPresente > 0)
    // Em lotes: um evento grande não vira um insert de milhares de linhas.
    let emitidos = 0
    for (let i = 0; i < faltam.length; i += 500) {
      emitidos += await inserir(evento, emp, faltam.slice(i, i + 500), totalDias, emitidoPor)
    }
    return { emitidos }
  } catch (e) {
    return { erro: mensagemErro(e), emitidos: 0 }
  }
}

export async function revogarCertificadoDoEvento(
  eventoId: string,
  certificadoId: string,
  motivo: string
): Promise<{ erro?: string }> {
  if (motivo.trim().length < 3) return { erro: "Informe o motivo." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("eventos_certificados")
    .update({ revogado_em: new Date().toISOString(), revogado_motivo: motivo.trim() })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("evento_id", eventoId)
    .eq("id", certificadoId)
    .is("revogado_em", null)
  return error ? { erro: mensagemErro(error) } : {}
}

/**
 * O certificado da própria pessoa, pela página da inscrição: devolve o emitido
 * ou, se ela tem direito, emite na hora.
 */
export async function certificadoDaInscricao(
  evento: Evento,
  inscricaoId: string,
  tenantId: string
): Promise<{ certificado?: CertificadoEvento; motivo?: string }> {
  const [atual] = await lerCertificadosValidos(evento.id, tenantId, inscricaoId)
  if (atual) return { certificado: atual }
  if (!evento.certificado) return { motivo: "Este evento não emite certificado." }
  if (!eventoTerminou(evento)) return { motivo: "O certificado sai depois que o evento termina." }
  const { linhas, totalDias } = await participantesComCertificado(evento.id, tenantId)
  const linha = linhas.find((l) => l.inscricaoId === inscricaoId)
  if (!linha || linha.diasPresente === 0) return { motivo: "Não há presença registrada nesta inscrição." }
  try {
    await inserir(evento, tenantId, [linha], totalDias, "Página da inscrição")
  } catch {
    // Outra aba emitiu ao mesmo tempo: basta ler de novo.
  }
  const [novo] = await lerCertificadosValidos(evento.id, tenantId, inscricaoId)
  return novo ? { certificado: novo } : { motivo: "Não foi possível emitir agora. Tente de novo." }
}

/** A inscrição tem (ou pode ter agora) certificado: mostra o botão na página dela. */
export async function inscricaoTemCertificado(evento: Evento, inscricaoId: string, tenantId: string): Promise<boolean> {
  const [atual] = await lerCertificadosValidos(evento.id, tenantId, inscricaoId)
  if (atual) return true
  if (!evento.certificado || !eventoTerminou(evento)) return false
  const admin = await createAdminClient()
  const { count } = await admin
    .from("eventos_presencas")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", tenantId)
    .eq("inscricao_id", inscricaoId)
  return (count ?? 0) > 0
}

export type VerificacaoCertificadoEvento = {
  codigo: string
  nome: string
  evento: string
  periodo: string | null
  diasPresente: number
  totalDias: number
  emitidoEm: string
  revogado: boolean
  motivo: string | null
}

export async function verificarCertificadoEvento(codigo: string): Promise<VerificacaoCertificadoEvento | null> {
  const c = codigo.trim().toUpperCase()
  if (!/^E[A-Z0-9]{7}$/.test(c)) return null
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("eventos_certificados")
    .select("codigo, nome, dias_presente, total_dias, emitido_em, revogado_em, revogado_motivo, evento:eventos(titulo, inicio, termino)")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("codigo", c)
    .maybeSingle()
  if (error || !data) return null
  const ev = (Array.isArray(data.evento) ? data.evento[0] : data.evento) as
    | { titulo: string | null; inicio: string | null; termino: string | null }
    | null
  return {
    codigo: data.codigo as string,
    nome: data.nome as string,
    evento: ev?.titulo ?? "Evento",
    periodo: ev ? periodoDoEvento(ev) : null,
    diasPresente: Number(data.dias_presente ?? 1),
    totalDias: Number(data.total_dias ?? 1),
    emitidoEm: data.emitido_em as string,
    revogado: !!data.revogado_em,
    motivo: (data.revogado_motivo as string | null) ?? null,
  }
}
