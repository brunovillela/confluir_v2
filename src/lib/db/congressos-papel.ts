import "server-only"

import { randomBytes } from "node:crypto"

/**
 * Congressos — papel como reserva (Fase 12).
 *
 * Folhas em papel anexadas como prova (bucket privado 'congressos', link
 * assinado curto, nunca no link pessoal nem em página pública), a lista de
 * presença em papel lançada de uma vez (com desfazer o lote) e o que foi
 * lançado do papel sem a folha. Regras puras em src/lib/congressos/papel.ts.
 */

import {
  LIMITE_ANEXO,
  MIME_ANEXO,
  caminhoDoAnexo,
  entradaDaLista,
  faltasDoPapel,
  resumoDoLote,
  type FaltaDoPapel,
  type ResultadoLinhaLote,
  type TipoAnexo,
} from "@/lib/congressos/papel"
import { lerEmLotes } from "@/lib/db/comum"
import { listarPrograma, type Congresso } from "@/lib/db/congressos"
import { registrarPresenca } from "@/lib/db/congressos-dia"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { mensagemErro } from "@/lib/erro-amigavel"
import { deCampoDataHora } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

type Ctx = ContextoRelatoria
type Resp = { erro?: string; ok?: string }
const BUCKET = "congressos"
const agora = () => new Date().toISOString()

export type Anexo = {
  id: string
  tipo: TipoAnexo
  alvoId: string
  mocaoVersao: number | null
  descricao: string | null
  nomeArquivo: string | null
  tipoMime: string | null
  tamanho: number | null
  enviadoPor: string | null
  createdAt: string
  retiradoEm: string | null
  retiradoPor: string | null
  motivoRetirada: string | null
}

const COLUNA_ALVO: Record<TipoAnexo, string> = { presenca: "sessao_id", mocao: "mocao_id", urna: "urna_id", grupo: "grupo_id" }

function paraAnexo(r: Record<string, unknown>): Anexo {
  const tipo = r.tipo as TipoAnexo
  return {
    id: r.id as string,
    tipo,
    alvoId: r[COLUNA_ALVO[tipo]] as string,
    mocaoVersao: (r.mocao_versao as number | null) ?? null,
    descricao: (r.descricao as string | null) ?? null,
    nomeArquivo: (r.nome_arquivo as string | null) ?? null,
    tipoMime: (r.tipo_mime as string | null) ?? null,
    tamanho: (r.tamanho as number | null) ?? null,
    enviadoPor: (r.enviado_por as string | null) ?? null,
    createdAt: r.created_at as string,
    retiradoEm: (r.retirado_em as string | null) ?? null,
    retiradoPor: (r.retirado_por as string | null) ?? null,
    motivoRetirada: (r.motivo_retirada as string | null) ?? null,
  }
}

const CAMPOS = "id, tipo, sessao_id, mocao_id, mocao_versao, urna_id, grupo_id, descricao, nome_arquivo, tipo_mime, tamanho, enviado_por, created_at, retirado_em, retirado_por, motivo_retirada"

export async function listarAnexos(c: Congresso, tipo?: TipoAnexo, alvoId?: string): Promise<Anexo[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  let q = admin.from("congresso_anexos").select(CAMPOS).eq("emp_proprietaria_id", emp).eq("congresso_id", c.id)
  if (tipo) q = q.eq("tipo", tipo)
  if (tipo && alvoId) q = q.eq(COLUNA_ALVO[tipo], alvoId)
  const { data } = await q.order("created_at")
  return (data ?? []).map(paraAnexo)
}

/** O alvo existe neste congresso? Devolve a versão atual quando é moção. */
async function conferirAlvo(c: Congresso, emp: string, tipo: TipoAnexo, alvoId: string): Promise<{ ok: boolean; versao?: number }> {
  const admin = await createAdminClient()
  const tabela = { presenca: "congresso_sessoes", mocao: "congresso_mocoes", urna: "congresso_urnas", grupo: "congresso_grupos" }[tipo]
  const { data } = await admin
    .from(tabela)
    .select(tipo === "mocao" ? "id, versao" : "id")
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", c.id)
    .eq("id", alvoId)
    .maybeSingle()
  if (!data) return { ok: false }
  return { ok: true, versao: tipo === "mocao" ? Number((data as unknown as { versao: number }).versao) : undefined }
}

/** Anexa a foto ou o PDF da folha. Na moção, fica marcada a versão do texto. */
export async function anexar(ctx: Ctx, d: { tipo: TipoAnexo; alvoId: string; descricao: string | null; arquivo: File | null }): Promise<Resp & { anexoId?: string }> {
  const a = d.arquivo
  if (!a || !a.size) return { erro: "Escolha a foto ou o PDF da folha." }
  if (!MIME_ANEXO[a.type]) return { erro: "Envie um PDF ou uma foto (JPG, PNG ou WEBP)." }
  if (a.size > LIMITE_ANEXO) return { erro: "O arquivo deve ter no máximo 10 MB." }
  const alvo = await conferirAlvo(ctx.c, ctx.tenantId, d.tipo, d.alvoId)
  if (!alvo.ok) return { erro: "Não encontrei a que esta folha se refere." }
  const caminho = caminhoDoAnexo({ tenantId: ctx.tenantId, congressoId: ctx.c.id, tipo: d.tipo, mime: a.type, agora: new Date(), sufixo: randomBytes(6).toString("hex") })
  if (!caminho) return { erro: "Tipo de arquivo não aceito." }
  const admin = await createAdminClient()
  const { error: eUp } = await admin.storage.from(BUCKET).upload(caminho, a, { contentType: a.type })
  if (eUp) return { erro: mensagemErro(eUp) }
  const { data, error } = await admin
    .from("congresso_anexos")
    .insert({
      emp_proprietaria_id: ctx.tenantId,
      congresso_id: ctx.c.id,
      tipo: d.tipo,
      [COLUNA_ALVO[d.tipo]]: d.alvoId,
      mocao_versao: d.tipo === "mocao" ? alvo.versao : null,
      descricao: d.descricao?.trim().slice(0, 300) || null,
      caminho,
      nome_arquivo: a.name?.slice(0, 200) || null,
      tamanho: a.size,
      tipo_mime: a.type,
      enviado_por: ctx.autor.nome,
      enviado_por_id: ctx.autor.usuarioId,
    })
    .select("id")
    .single()
  if (error) {
    await admin.storage.from(BUCKET).remove([caminho])
    return { erro: mensagemErro(error) }
  }
  return { ok: d.tipo === "mocao" ? `Folha anexada (versão ${alvo.versao} do texto).` : "Folha anexada.", anexoId: data.id as string }
}

/** Retirar não apaga: a folha fica guardada, marcada com quem retirou e o motivo. */
export async function retirarAnexo(ctx: Ctx, id: string, motivo: string): Promise<Resp> {
  if (!motivo.trim()) return { erro: "Diga por que a folha está sendo retirada." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("congresso_anexos")
    .update({ retirado_em: agora(), retirado_por: ctx.autor.nome, motivo_retirada: motivo.trim().slice(0, 300) })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("id", id)
    .is("retirado_em", null)
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  if (!data?.length) return { erro: "A folha já tinha sido retirada." }
  return { ok: "Folha retirada. Ela continua guardada, com o motivo." }
}

/** Tipo e link assinado (2 minutos) de um anexo; a permissão é conferida na rota. */
export async function anexoParaAbrir(c: Congresso, id: string): Promise<{ tipo: TipoAnexo; url: string } | null> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const { data } = await admin.from("congresso_anexos").select("tipo, caminho").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).eq("id", id).maybeSingle()
  if (!data) return null
  const { data: s } = await admin.storage.from(BUCKET).createSignedUrl(data.caminho as string, 120)
  return s?.signedUrl ? { tipo: data.tipo as TipoAnexo, url: s.signedUrl } : null
}

// ── Lista de presença em papel ──────────────────────────────────────────────

export type LotePresenca = {
  id: string
  entradaEm: string
  lancadas: number
  jaPresentes: number
  recusadas: number
  anexoId: string | null
  lancadoPor: string | null
  createdAt: string
  desfeitoEm: string | null
  desfeitoPor: string | null
}

export async function lotesDaSessao(c: Congresso, sessaoId: string): Promise<LotePresenca[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_presenca_lotes")
    .select("id, entrada_em, lancadas, ja_presentes, recusadas, anexo_id, lancado_por, created_at, desfeito_em, desfeito_por")
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", c.id)
    .eq("sessao_id", sessaoId)
    .order("created_at", { ascending: false })
  return (data ?? []).map((r) => ({
    id: r.id as string,
    entradaEm: r.entrada_em as string,
    lancadas: r.lancadas as number,
    jaPresentes: r.ja_presentes as number,
    recusadas: r.recusadas as number,
    anexoId: (r.anexo_id as string | null) ?? null,
    lancadoPor: (r.lancado_por as string | null) ?? null,
    createdAt: r.created_at as string,
    desfeitoEm: (r.desfeito_em as string | null) ?? null,
    desfeitoPor: (r.desfeito_por as string | null) ?? null,
  }))
}

/**
 * Lança de uma vez quem assinou a lista em papel da sessão. Cada pessoa passa
 * pelas mesmas regras da porta (credenciado, presencial, já presente); a
 * presença fica com o meio "papel" (prova E) e com o lote, para desfazer.
 */
export async function lancarListaDePapel(
  ctx: Ctx,
  d: { sessaoId: string; participanteIds: string[]; entradaEm: string | null; anexoId: string | null }
): Promise<Resp & { recusadas?: { nome: string; motivo: string }[] }> {
  const ids = [...new Set(d.participanteIds.filter(Boolean))]
  if (!ids.length) return { erro: "Marque quem assinou a lista." }
  if (ids.length > 2000) return { erro: "Lista grande demais para um lote: divida em partes." }
  const { sessoes } = await listarPrograma(ctx.c.id)
  const sessao = sessoes.find((s) => s.id === d.sessaoId)
  if (!sessao) return { erro: "Sessão não encontrada." }
  // O campo vem sem fuso (datetime-local): é hora de São Paulo.
  const e = entradaDaLista({ informada: d.entradaEm ? deCampoDataHora(d.entradaEm) : null, inicioSessao: sessao.inicio, agora: new Date() })
  if ("erro" in e) return { erro: e.erro }
  const admin = await createAdminClient()
  if (d.anexoId) {
    const { data: an } = await admin.from("congresso_anexos").select("id").eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", ctx.c.id).eq("tipo", "presenca").eq("sessao_id", d.sessaoId).eq("id", d.anexoId).maybeSingle()
    if (!an) return { erro: "A lista anexada não é desta sessão." }
  }
  const { data: lote, error } = await admin
    .from("congresso_presenca_lotes")
    .insert({
      emp_proprietaria_id: ctx.tenantId,
      congresso_id: ctx.c.id,
      sessao_id: d.sessaoId,
      entrada_em: e.entrada,
      anexo_id: d.anexoId,
      lancado_por: ctx.autor.nome,
      lancado_por_id: ctx.autor.usuarioId,
    })
    .select("id")
    .single()
  if (error) return { erro: mensagemErro(error) }
  const resultados: ResultadoLinhaLote[] = []
  for (const id of ids) {
    const r = await registrarPresenca(ctx.c, d.sessaoId, id, { metodo: "papel", nivel: "E" }, ctx.autor.usuarioId ?? null, e.entrada, lote.id as string)
    resultados.push({ nome: r.nome, erro: r.erro, jaEstava: r.jaEstava })
  }
  const resumo = resumoDoLote(resultados)
  await admin
    .from("congresso_presenca_lotes")
    .update({ lancadas: resumo.lancadas, ja_presentes: resumo.jaPresentes, recusadas: resumo.recusadas.length })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", lote.id as string)
  return { ok: resumo.texto, recusadas: resumo.recusadas }
}

/** Apaga só as presenças que o lote criou (não as que já estavam). */
export async function desfazerLote(ctx: Ctx, loteId: string): Promise<Resp> {
  const admin = await createAdminClient()
  const { data: l } = await admin
    .from("congresso_presenca_lotes")
    .select("id, desfeito_em")
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("id", loteId)
    .maybeSingle()
  if (!l) return { erro: "Lote não encontrado." }
  if (l.desfeito_em) return { erro: "Este lote já tinha sido desfeito." }
  const { data: apagadas, error } = await admin.from("congresso_presencas").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("lote_id", loteId).select("id")
  if (error) return { erro: mensagemErro(error) }
  await admin.from("congresso_presenca_lotes").update({ desfeito_em: agora(), desfeito_por: ctx.autor.nome }).eq("emp_proprietaria_id", ctx.tenantId).eq("id", loteId)
  return { ok: `Lote desfeito: ${apagadas?.length ?? 0} presença(s) retirada(s).` }
}

// ── O que veio do papel sem a folha ─────────────────────────────────────────

export async function faltasDoPapelDo(c: Congresso): Promise<FaltaDoPapel[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [programa, anexos, presencas, mocoes, assinaturas, urnas] = await Promise.all([
    listarPrograma(c.id),
    admin.from("congresso_anexos").select("tipo, sessao_id, mocao_id, mocao_versao, urna_id").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).is("retirado_em", null),
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin.from("congresso_presencas").select("sessao_id").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).eq("metodo", "papel").order("id").range(de, ate)
    ),
    admin.from("congresso_mocoes").select("id, numero, versao").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id),
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("congresso_mocao_assinaturas")
        .select("mocao_id, versao")
        .eq("emp_proprietaria_id", emp)
        .eq("congresso_id", c.id)
        .eq("meio", "papel")
        .is("retirada_em", null)
        .order("id")
        .range(de, ate)
    ),
    admin.from("congresso_urnas").select("id, nome, apurada_em, eleicao:congresso_eleicoes(forma_voto)").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id),
  ])
  const an = anexos.data ?? []
  const conta = <T,>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length
  return faltasDoPapel({
    sessoes: programa.sessoes.map((s) => ({
      id: s.id,
      nome: s.titulo,
      presencasPapel: conta(presencas, (p) => p.sessao_id === s.id),
      anexos: conta(an, (a) => a.tipo === "presenca" && a.sessao_id === s.id),
    })),
    mocoes: (mocoes.data ?? []).map((m) => ({
      id: m.id as string,
      numero: m.numero as number,
      versao: m.versao as number,
      assinaturasPapel: conta(assinaturas, (a) => a.mocao_id === m.id && a.versao === m.versao),
      versoesComFolha: an.filter((a) => a.tipo === "mocao" && a.mocao_id === m.id).map((a) => a.mocao_versao as number),
    })),
    urnas: (urnas.data ?? []).map((u) => {
      // Eleição por crachá não tem boletim de urna: a urna dela (que sobrou de quando era por urna) não é cobrada.
      const e = (Array.isArray(u.eleicao) ? u.eleicao[0] : u.eleicao) as { forma_voto: string } | null
      return {
        id: u.id as string,
        nome: u.nome as string,
        apurada: !!u.apurada_em,
        anexos: conta(an, (a) => a.tipo === "urna" && a.urna_id === u.id),
        porUrna: e ? e.forma_voto !== "cracha" : undefined,
      }
    }),
  })
}

/** Tipo de um anexo (para conferir a permissão antes de retirar). */
export async function tipoDoAnexo(congressoId: string, id: string): Promise<TipoAnexo | null> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const { data } = await admin.from("congresso_anexos").select("tipo").eq("emp_proprietaria_id", emp).eq("congresso_id", congressoId).eq("id", id).maybeSingle()
  return (data?.tipo as TipoAnexo | undefined) ?? null
}

/** Urnas do congresso (com a eleição) e moções com assinatura em papel, para a página das folhas. */
export async function alvosDoPapel(c: Congresso): Promise<{
  urnas: { id: string; nome: string; eleicao: string; eleicaoId: string; apurada: boolean }[]
  mocoes: { id: string; numero: number; titulo: string; versao: number; assinaturasPapel: number }[]
}> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [urnas, mocoes, assinaturas] = await Promise.all([
    admin.from("congresso_urnas").select("id, nome, apurada_em, eleicao_id, eleicao:congresso_eleicoes(nome)").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("nome"),
    admin.from("congresso_mocoes").select("id, numero, titulo, versao").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("numero"),
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin.from("congresso_mocao_assinaturas").select("mocao_id, versao").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).eq("meio", "papel").is("retirada_em", null).order("id").range(de, ate)
    ),
  ])
  return {
    urnas: (urnas.data ?? []).map((u) => {
      const e = (Array.isArray(u.eleicao) ? u.eleicao[0] : u.eleicao) as { nome: string } | null
      return { id: u.id as string, nome: u.nome as string, eleicao: e?.nome ?? "Eleição", eleicaoId: u.eleicao_id as string, apurada: !!u.apurada_em }
    }),
    mocoes: (mocoes.data ?? [])
      .map((m) => ({
        id: m.id as string,
        numero: m.numero as number,
        titulo: m.titulo as string,
        versao: m.versao as number,
        assinaturasPapel: assinaturas.filter((a) => a.mocao_id === m.id && a.versao === m.versao).length,
      })),
  }
}
