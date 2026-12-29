import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { hojeSP, lerEmLotes, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { departamentosDaPessoa, departamentosDasVersoes, documentosAutorizados } from "@/lib/db/documentos-acesso"
import { pessoasQueDecidem } from "@/lib/db/documentos-regras"
import { leituraAtrasada } from "@/lib/documentos-leitura"
import { exigeCiencia, lerRegras, type RegrasDocumentos } from "@/lib/documentos-regras"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * CIÊNCIA DE LEITURA dos documentos controlados: quem confirmou ter lido a
 * revisão em vigor. Pede quem está marcado no documento ou no tipo (regras), a
 * quem trabalha nos departamentos abrangidos ou a todos, sempre entre quem pode
 * consultar o documento em Meu perfil. Revisão que só trocou o código vale-se
 * da leitura anterior (fa_documentos_versao.leitura_versao_id).
 */

type Linha = Record<string, unknown>
type Contexto = { client: SupabaseClient; emp: string }
export type Exigido = {
  documentoId: string
  versaoId: string
  titulo: string
  codigo: string | null
  tipo: string | null
  revisao: number
  restrito: boolean
  visivel: boolean
  /** null = todos os departamentos. */
  departamentos: string[] | null
  /** Revisões cuja leitura vale para a que está em vigor. */
  leituras: string[]
  /** Dias para ler, pelas regras em vigor (null = sem prazo). */
  prazoDias: number | null
  /** Número de cada revisão em `leituras`. */
  numeros: Record<string, number>
}

/** Documentos em vigor que pedem a confirmação. */
async function exigidos({ client, emp }: Contexto, documentoId?: string): Promise<Exigido[]> {
  const config = await client.from("fa_documentos_config").select("regras").eq("emp_proprietaria_id", emp).eq("situacao", "vigente").maybeSingle()
  if (config.error) throw config.error
  if (!config.data) return []
  const regras: RegrasDocumentos = lerRegras(config.data.regras)
  const docs = (
    await lerEmLotes<Linha>((de, ate) => {
      let q = client
        .from("fa_documentos")
        .select("id, documento, codigo, tipo, norteador, restrito, visivel_perfil, exige_ciencia")
        .eq("emp_proprietaria_id", emp)
        .eq("controlado", true)
        .eq("situacao", "ativo")
      if (documentoId) q = q.eq("id", documentoId)
      return q.order("id").range(de, ate)
    })
  ).filter((d) => exigeCiencia(regras, { tipo: texto(d.tipo), marcado: d.exige_ciencia === true }))
  if (docs.length === 0) return []
  const versoes = await lerEmLotesPorIds<Linha>(docs.map((d) => String(d.id)), (f, de, ate) =>
    client
      .from("fa_documentos_versao")
      .select("id, documento_id, revisao, situacao, leitura_versao_id")
      .in("documento_id", f)
      .in("situacao", ["vigente", "substituida"])
      .order("id")
      .range(de, ate)
  )
  const vigentes = new Map(versoes.filter((v) => v.situacao === "vigente").map((v) => [String(v.documento_id), v]))
  const deptos = regras.ciencia.quem === "todos" ? null : await departamentosDasVersoes(client, [...vigentes.values()].map((v) => String(v.id)))
  const grupo = (v: Linha) => texto(v.leitura_versao_id) ?? String(v.id)
  return docs.flatMap((d): Exigido[] => {
    const v = vigentes.get(String(d.id))
    if (!v) return []
    return [
      {
        documentoId: String(d.id),
        versaoId: String(v.id),
        titulo: texto(d.documento) ?? "(sem título)",
        codigo: texto(d.codigo),
        tipo: texto(d.tipo),
        revisao: Number(v.revisao ?? 0),
        restrito: d.restrito === true,
        visivel: d.visivel_perfil === true,
        departamentos: deptos && d.norteador !== true ? (deptos.get(String(v.id)) ?? []) : null,
        leituras: versoes.filter((x) => x.documento_id === d.id && grupo(x) === grupo(v)).map((x) => String(x.id)),
        prazoDias: regras.ciencia.prazoDias,
        numeros: Object.fromEntries(versoes.filter((x) => x.documento_id === d.id).map((x) => [String(x.id), Number(x.revisao ?? 0)])),
      },
    ]
  })
}

export type LeituraPendente = { versaoId: string; /** Revisões cuja leitura (e cujo prazo) vale para esta. */ leituras: string[]; titulo: string; codigo: string | null; tipo: string | null; revisao: number }

/** O que a pessoa ainda precisa ler e confirmar. */
export async function leiturasPendentes(usuarioId: string, ctx?: Contexto): Promise<LeituraPendente[]> {
  const c = ctx ?? { client: await createAdminClient(), emp: await tenantAtual() }
  const lista = await exigidos(c)
  if (lista.length === 0) return []
  const { data: u } = await c.client.from("usuarios").select("conta_funcao").eq("id", usuarioId).maybeSingle()
  if (!u || u.conta_funcao === true) return []
  const [meus, autorizados, lidas] = await Promise.all([
    departamentosDaPessoa(usuarioId, c),
    lista.some((d) => d.restrito || !d.visivel) ? documentosAutorizados(usuarioId, c) : new Set<string>(),
    lerEmLotes<Linha>((de, ate) =>
      c.client.from("fa_documentos_ciencias").select("id, versao_id").eq("emp_proprietaria_id", c.emp).eq("usuario_id", usuarioId).order("id").range(de, ate)
    ),
  ])
  const ja = new Set(lidas.map((l) => String(l.versao_id)))
  return lista
    .filter((d) => autorizados.has(d.documentoId) || (d.visivel && !d.restrito))
    .filter((d) => !d.departamentos || d.departamentos.some((x) => meus.includes(x)))
    .filter((d) => !d.leituras.some((v) => ja.has(v)))
    .map(({ versaoId, leituras, titulo, codigo, tipo, revisao }) => ({ versaoId, leituras, titulo, codigo, tipo, revisao }))
    .sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"))
}

/** A pessoa confirma que leu este texto. Quem chama confere antes se ela pode abri-lo. */
export async function confirmarLeitura(versaoId: string, hash: string, usuarioId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.rpc("fa_documento_ciencia", { p_emp: await tenantAtual(), p_versao: versaoId, p_usuario: usuarioId, p_hash: hash })
  return error ? { erro: mensagemErro(error) } : {}
}

type Pessoa = { id: string; nome: string }

/** Quem deve ler o documento, hoje. */
async function esperadosDo(c: Contexto, d: Exigido, pessoas: Pessoa[]): Promise<Pessoa[]> {
  const [noDepto, acessos] = await Promise.all([
    pessoasDosDepartamentos(c, d.departamentos),
    d.restrito || !d.visivel ? autorizadosDoDocumento(c, d.documentoId) : null,
  ])
  return pessoas.filter((p) => (!noDepto || noDepto.has(p.id)) && (!acessos || acessos.has(p.id)))
}

function leiturasDe(c: Contexto, versaoIds: string[]): Promise<Linha[]> {
  return lerEmLotesPorIds<Linha>(versaoIds, (f, de, ate) =>
    c.client
      .from("fa_documentos_ciencias")
      .select("id, usuario_id, versao_id, hash_conteudo, created_at")
      .in("versao_id", f)
      .order("created_at")
      .order("id")
      .range(de, ate)
  )
}

/** Quem falta ler, documento a documento: a fonte dos avisos, da cobrança e do lembrete. */
export async function leiturasEmFalta(documentoId?: string): Promise<{ doc: Exigido; pessoas: Pessoa[] }[]> {
  const c = { client: await createAdminClient(), emp: await tenantAtual() }
  const docs = await exigidos(c, documentoId)
  if (docs.length === 0) return []
  const [pessoas, lidas] = await Promise.all([pessoasQueDecidem(), leiturasDe(c, docs.flatMap((d) => d.leituras))])
  const leu = new Set(lidas.map((l) => `${l.versao_id}:${l.usuario_id}`))
  const saida: { doc: Exigido; pessoas: Pessoa[] }[] = []
  for (let i = 0; i < docs.length; i += 5) {
    saida.push(
      ...(await Promise.all(
        docs.slice(i, i + 5).map(async (doc) => ({
          doc,
          pessoas: (await esperadosDo(c, doc, pessoas)).filter((p) => !doc.leituras.some((v) => leu.has(`${v}:${p.id}`))),
        }))
      ))
    )
  }
  return saida.filter((x) => x.pessoas.length > 0)
}

export type QuadroDeLeitura = {
  versaoId: string
  titulo: string
  codigo: string | null
  tipo: string | null
  revisao: number
  leram: { nome: string; em: string; revisao: number }[]
  faltam: { nome: string; avisadoEm: string | null; prazo: string | null; atrasada: boolean; cobradoEm: string | null }[]
  /** Identificação do texto lido, por revisão. */
  textos: { revisao: number; hash: string }[]
  /** Ninguém fora da área consegue abrir: falta mostrar em Meu perfil. */
  oculto: boolean
}

/** Quem leu e quem falta, na revisão em vigor (null = o documento não pede). */
export async function quadroDeLeitura(documentoId: string): Promise<QuadroDeLeitura | null> {
  const c = { client: await createAdminClient(), emp: await tenantAtual() }
  const [d] = await exigidos(c, documentoId)
  if (!d) return null
  const [lidas, esperados, avisos] = await Promise.all([
    leiturasDe(c, d.leituras),
    pessoasQueDecidem().then((p) => esperadosDo(c, d, p)),
    lerEmLotesPorIds<Linha>(d.leituras, (f, de, ate) =>
      c.client.from("fa_documentos_leitura_avisos").select("id, usuario_id, tipo, prazo, created_at").in("leitura_id", f).order("created_at").order("id").range(de, ate)
    ),
  ])
  const quando = new Map<string, Linha>()
  for (const l of lidas) if (!quando.has(String(l.usuario_id ?? l.id))) quando.set(String(l.usuario_id ?? l.id), l)
  // Direto do cadastro: quem leu e depois deixou a entidade continua com o nome.
  const nomes = await nomesDosUsuarios([...quando.keys()])
  const hoje = hojeSP()
  const pedidos = new Map(avisos.filter((a) => a.tipo === "pedido").map((a) => [String(a.usuario_id), a]))
  const cobrancas = new Map(avisos.filter((a) => a.tipo === "cobranca").map((a) => [String(a.usuario_id), String(a.created_at)]))
  const textos = new Map(lidas.map((l) => [String(l.hash_conteudo), d.numeros[String(l.versao_id)] ?? d.revisao]))
  return {
    versaoId: d.versaoId,
    titulo: d.titulo,
    codigo: d.codigo,
    tipo: d.tipo,
    revisao: d.revisao,
    leram: [...quando]
      .map(([id, l]) => ({ nome: nomes.get(id) ?? "Conta excluída", em: String(l.created_at), revisao: d.numeros[String(l.versao_id)] ?? d.revisao }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    faltam: esperados
      .filter((p) => !quando.has(p.id))
      .map((p) => {
        const pedido = pedidos.get(p.id)
        const prazo = texto(pedido?.prazo)
        return {
          nome: p.nome,
          avisadoEm: pedido ? String(pedido.created_at) : null,
          prazo,
          atrasada: leituraAtrasada(prazo, hoje),
          cobradoEm: cobrancas.get(p.id) ?? null,
        }
      }),
    textos: [...textos].map(([hash, revisao]) => ({ hash, revisao })),
    oculto: !d.visivel && !d.restrito,
  }
}

async function pessoasDosDepartamentos({ client, emp }: Contexto, departamentos: string[] | null): Promise<Set<string> | null> {
  if (!departamentos) return null
  if (departamentos.length === 0) return new Set()
  const [integ, coord] = await Promise.all([
    lerEmLotes<Linha>((de, ate) =>
      client.from("empresa_departamentos_integrantes").select("usuario_id, departamento_id").in("departamento_id", departamentos).order("departamento_id").order("usuario_id").range(de, ate)
    ),
    client.from("empresa_departamentos").select("coordenador_id").eq("emp_proprietaria_id", emp).in("id", departamentos),
  ])
  if (coord.error) throw coord.error
  return new Set([...integ.map((i) => String(i.usuario_id)), ...(coord.data ?? []).flatMap((d) => (d.coordenador_id ? [String(d.coordenador_id)] : []))])
}

/** Mesma regra de documentosAutorizados (documentos-acesso.ts), vista do documento. */
async function autorizadosDoDocumento(c: Contexto, documentoId: string): Promise<Set<string>> {
  const [acessos, doc, versoes] = await Promise.all([
    c.client.from("fa_documentos_acessos").select("usuario_id, departamento_id").eq("emp_proprietaria_id", c.emp).eq("documento_id", documentoId),
    c.client.from("fa_documentos").select("criado_por").eq("id", documentoId).eq("emp_proprietaria_id", c.emp).maybeSingle(),
    c.client.from("fa_documentos_versao").select("elaborado_por").eq("documento_id", documentoId),
  ])
  if (acessos.error ?? doc.error ?? versoes.error) throw acessos.error ?? doc.error ?? versoes.error
  const deptos = (acessos.data ?? []).flatMap((a) => (a.departamento_id ? [String(a.departamento_id)] : []))
  const doDepto = await pessoasDosDepartamentos(c, deptos)
  return new Set([
    ...(doDepto ?? []),
    ...[...(acessos.data ?? []).map((a) => a.usuario_id), doc.data?.criado_por, ...(versoes.data ?? []).map((v) => v.elaborado_por)].filter(Boolean).map(String),
  ])
}
