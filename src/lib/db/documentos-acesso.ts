import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import type { SessaoPainel } from "@/lib/auth"
import { hojeSP, lerEmLotes, lerEmLotesPorIds, texto } from "@/lib/db/comum"
import {
  podeAbrirVersao,
  resolverAprovador,
  resolverAssinante,
  SITUACOES_ABERTAS,
  type Aprovador,
  type RegrasAprovacao,
} from "@/lib/documentos-constantes"
import { gestaoConfirmaNumero, lerRegras } from "@/lib/documentos-regras"
import { podeAcessar } from "@/lib/permissoes"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Quem abre e quem aprova cada documento (Ferramentas › Documentos). A RLS
 * separa as entidades; o acesso restrito DENTRO da entidade é regra do sistema
 * e passa sempre por aqui: lista, página, arquivo, tarefa e vencimentos.
 * As funções recebem o cliente e a entidade para servir também às rotinas
 * diárias, que rodam sem requisição.
 */

type Linha = Record<string, unknown>

/** Coordenadores, cargo máximo, alternativo e substitutos da entidade. */
export async function regrasDeAprovacao(client: SupabaseClient, emp: string): Promise<RegrasAprovacao> {
  const [deptos, ajustes, substitutos, config] = await Promise.all([
    client.from("empresa_departamentos").select("id, coordenador_id").eq("emp_proprietaria_id", emp),
    client.from("fa_documentos_ajustes").select("aprovador_maximo_id, aprovador_alternativo_id").eq("emp_proprietaria_id", emp).maybeSingle(),
    client.from("fa_documentos_substitutos").select("titular_id, substituto_id, inicio, fim").eq("emp_proprietaria_id", emp).gte("fim", hojeSP()),
    client.from("fa_documentos_config").select("regras").eq("emp_proprietaria_id", emp).eq("situacao", "vigente").maybeSingle(),
  ])
  const erro = deptos.error ?? ajustes.error ?? substitutos.error ?? config.error
  if (erro) throw erro
  const coordenadores = new Map<string, string | null>((deptos.data ?? []).map((d) => [String(d.id), texto(d.coordenador_id)]))
  const maximoId = texto(ajustes.data?.aprovador_maximo_id)
  const alternativoId = texto(ajustes.data?.aprovador_alternativo_id)
  const subs = (substitutos.data ?? []).map((s) => ({
    titularId: String(s.titular_id),
    substitutoId: String(s.substituto_id),
    inicio: String(s.inicio),
    fim: String(s.fim),
  }))
  const pessoas = [
    ...new Set([...coordenadores.values(), maximoId, alternativoId, ...subs.map((s) => s.substitutoId)].filter((v): v is string => !!v)),
  ]
  const usuarios = await lerEmLotesPorIds<Linha>(pessoas, (fatia, de, ate) =>
    client.from("usuarios").select("id, inativo, deletado, conta_funcao").eq("emp_proprietaria_id", emp).in("id", fatia).order("id").range(de, ate)
  )
  const { aprova } = lerRegras(config.data?.regras)
  return {
    autorAprova: aprova.autor,
    umDepartamento: aprova.umDepartamento,
    coordenadores,
    maximoId,
    alternativoId,
    substitutos: subs,
    podeDecidir: new Set(usuarios.filter((u) => u.inativo !== true && u.deletado !== true && u.conta_funcao !== true).map((u) => String(u.id))),
  }
}

export type RevisaoParaAprovar = {
  versaoId: string
  documentoId: string
  situacao: string
  restrito: boolean
  norteador: boolean
  aprovador: Aprovador
  /** Quem assina em nome da entidade, se a revisão espera a assinatura. */
  assinante: ReturnType<typeof resolverAssinante>
  autores: string[]
}

/** A revisão espera uma ação desta pessoa (aprovar ou assinar)? */
export function esperaPor(r: RevisaoParaAprovar, usuarioId: string): boolean {
  if (r.situacao === "em_aprovacao") return r.aprovador.decisores.includes(usuarioId)
  return r.situacao === "aguardando_assinatura" && (r.assinante?.assinantes.includes(usuarioId) ?? false)
}

/** Autores de cada versão: todos que abriram, escreveram, mudaram a identificação ou enviaram. */
async function autoresDasVersoes(client: SupabaseClient, versoes: Linha[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, Set<string>>()
  for (const v of versoes) {
    mapa.set(String(v.id), new Set([texto(v.elaborado_por), texto(v.enviado_por)].filter((x): x is string => !!x)))
  }
  const linhas = await lerEmLotesPorIds<Linha>([...mapa.keys()], (fatia, de, ate) =>
    client
      .from("fa_documentos_autores")
      .select("id, versao_id, usuario_id")
      .in("versao_id", fatia)
      .not("usuario_id", "is", null)
      .order("id")
      .range(de, ate)
  )
  for (const l of linhas) mapa.get(String(l.versao_id))?.add(String(l.usuario_id))
  return new Map([...mapa].map(([k, v]) => [k, [...v]]))
}

/**
 * Aprovador das revisões abertas (rascunho e em aprovação) da entidade, ou de
 * um documento só. Quem aprova é calculado na hora: trocar o coordenador passa
 * a pendência ao novo.
 */
export async function revisoesAbertas(client: SupabaseClient, emp: string, documentoId?: string): Promise<RevisaoParaAprovar[]> {
  const versoes = await lerEmLotes<Linha>((de, ate) => {
    let q = client
      .from("fa_documentos_versao")
      .select("id, documento_id, situacao, elaborado_por, enviado_por")
      .eq("emp_proprietaria_id", emp)
      .in("situacao", SITUACOES_ABERTAS)
    if (documentoId) q = q.eq("documento_id", documentoId)
    return q.order("id").range(de, ate)
  })
  if (versoes.length === 0) return []
  const docIds = [...new Set(versoes.map((v) => String(v.documento_id)))]
  const [regras, docs, vigentes, autores] = await Promise.all([
    regrasDeAprovacao(client, emp),
    lerEmLotesPorIds<Linha>(docIds, (f, de, ate) =>
      client.from("fa_documentos").select("id, restrito, norteador").in("id", f).order("id").range(de, ate)
    ),
    lerEmLotesPorIds<Linha>(docIds, (f, de, ate) =>
      client.from("fa_documentos_versao").select("id, documento_id").eq("situacao", "vigente").in("documento_id", f).order("id").range(de, ate)
    ),
    autoresDasVersoes(client, versoes),
  ])
  const vigentePorDoc = new Map(vigentes.map((v) => [String(v.documento_id), String(v.id)]))
  const deptos = await departamentosDasVersoes(client, [...versoes.map((v) => String(v.id)), ...vigentePorDoc.values()])
  const restritos = new Set(docs.filter((d) => d.restrito === true).map((d) => String(d.id)))
  const norteadores = new Set(docs.filter((d) => d.norteador === true).map((d) => String(d.id)))
  const assinante = resolverAssinante(regras, hojeSP())
  return versoes.map((v) => {
    const versaoId = String(v.id)
    const docId = String(v.documento_id)
    const quem = autores.get(versaoId) ?? []
    return {
      versaoId,
      documentoId: docId,
      situacao: String(v.situacao),
      restrito: restritos.has(docId),
      norteador: norteadores.has(docId),
      autores: quem,
      assinante: v.situacao === "aguardando_assinatura" ? assinante : null,
      aprovador: resolverAprovador(
        {
          departamentos: deptos.get(versaoId) ?? [],
          departamentosVigentes: deptos.get(vigentePorDoc.get(docId) ?? "") ?? [],
          autores: quem,
          norteador: norteadores.has(docId),
        },
        regras,
        hojeSP()
      ),
    }
  })
}

export async function departamentosDasVersoes(client: SupabaseClient, versaoIds: string[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>()
  const linhas = await lerEmLotesPorIds<Linha>([...new Set(versaoIds)], (f, de, ate) =>
    client.from("fa_documentos_versao_departamentos").select("id, versao_id, departamento_id").in("versao_id", f).order("id").range(de, ate)
  )
  for (const l of linhas) {
    const k = String(l.versao_id)
    mapa.set(k, [...(mapa.get(k) ?? []), String(l.departamento_id)])
  }
  return mapa
}

/** Quantas revisões esperam a decisão da pessoa (Caixa de entrada). */
export async function contarParaAprovar(client: SupabaseClient, emp: string, usuarioId: string): Promise<number> {
  // Consulta barata primeiro: sem nada em aprovação, não monta as regras.
  const { count, error } = await client
    .from("fa_documentos_versao")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", emp)
    .in("situacao", ["em_aprovacao", "aguardando_assinatura"])
  if (error) throw error
  if (!count) return 0
  const abertas = await revisoesAbertas(client, emp)
  return abertas.filter((r) => esperaPor(r, usuarioId)).length
}

/**
 * Documentos com o rascunho parado à espera do número, quando a regra da
 * entidade deixa a confirmação com a gestão. A Caixa de entrada conta daqui e a
 * aba "Aguardando número" lista daqui.
 */
export async function documentosSemNumero(client: SupabaseClient, emp: string): Promise<Set<string>> {
  const { data: config, error } = await client
    .from("fa_documentos_config")
    .select("id, regras")
    .eq("emp_proprietaria_id", emp)
    .eq("situacao", "vigente")
    .maybeSingle()
  if (error) throw error
  const vigor = config ? { configId: String(config.id), regras: lerRegras(config.regras) } : null
  if (vigor?.regras.codigo.confirma !== "gestao") return new Set()
  const rascunhos = await lerEmLotes<Linha>((de, ate) =>
    client
      .from("fa_documentos_versao")
      .select("id, documento_id, config_id")
      .eq("emp_proprietaria_id", emp)
      .eq("situacao", "rascunho")
      .is("codigo", null)
      .order("id")
      .range(de, ate)
  )
  const docs = await lerEmLotesPorIds<Linha>([...new Set(rascunhos.map((v) => String(v.documento_id)))], (f, de, ate) =>
    client.from("fa_documentos").select("id, norteador").eq("controlado", true).eq("situacao", "ativo").in("id", f).order("id").range(de, ate)
  )
  const norteador = new Map(docs.map((d) => [String(d.id), d.norteador === true]))
  return new Set(
    rascunhos
      .filter((v) => {
        const n = norteador.get(String(v.documento_id))
        return n !== undefined && gestaoConfirmaNumero(vigor, { configId: texto(v.config_id), norteador: n })
      })
      .map((v) => String(v.documento_id))
  )
}

/**
 * Rascunhos que a mudança das regras criou ou devolveu e que esperam a
 * verificação de quem pode elaborar: a pessoa confere e envia. A Caixa de
 * entrada conta daqui e a aba "A verificar" lista daqui.
 */
export async function documentosAVerificar(client: SupabaseClient, emp: string, usuarioId: string): Promise<Set<string>> {
  const itens = await lerEmLotes<Linha>((de, ate) =>
    client
      .from("fa_documentos_cadeia_itens")
      .select("id, documento_id, versao_id, versao:fa_documentos_versao!fa_documentos_cadeia_itens_versao_fkey!inner(situacao), documento:fa_documentos!fa_documentos_cadeia_itens_documento_fkey!inner(restrito, situacao)")
      .eq("emp_proprietaria_id", emp)
      .eq("estado", "pronto")
      .eq("versao.situacao", "rascunho")
      .eq("documento.situacao", "ativo")
      .order("id")
      .range(de, ate)
  )
  if (itens.length === 0) return new Set()
  const um = (v: unknown) => (Array.isArray(v) ? v[0] : v) as Linha | null
  return quePossoElaborar(
    client,
    emp,
    usuarioId,
    itens.map((i) => ({ documentoId: String(i.documento_id), versaoId: String(i.versao_id), restrito: um(i.documento)?.restrito === true }))
  )
}

/** Dos documentos da lista, os que a pessoa abre e que a regra da entidade deixa ela elaborar. */
export async function quePossoElaborar(
  client: SupabaseClient,
  emp: string,
  usuarioId: string,
  itens: { documentoId: string; versaoId: string; restrito: boolean }[]
): Promise<Set<string>> {
  if (itens.length === 0) return new Set()
  const { data: config, error } = await client.from("fa_documentos_config").select("regras").eq("emp_proprietaria_id", emp).eq("situacao", "vigente").maybeSingle()
  if (error) throw error
  const porDepartamento = lerRegras(config?.regras).elabora === "departamento"
  const [autorizados, meus, deptos] = await Promise.all([
    itens.some((i) => i.restrito) ? documentosAutorizados(usuarioId, { client, emp }) : new Set<string>(),
    porDepartamento ? departamentosDaPessoa(usuarioId, { client, emp }) : Promise.resolve<string[]>([]),
    porDepartamento ? departamentosDasVersoes(client, itens.map((i) => i.versaoId)) : new Map<string, string[]>(),
  ])
  return new Set(
    itens
      .filter((i) => !i.restrito || autorizados.has(i.documentoId))
      .filter((i) => !porDepartamento || (deptos.get(i.versaoId) ?? []).some((d) => meus.includes(d)))
      .map((i) => i.documentoId)
  )
}

/** Documentos em que a revisão em cadeia parou e espera a gestão. */
export async function contarCadeiaParada(client: SupabaseClient, emp: string): Promise<number> {
  const { count, error } = await client
    .from("fa_documentos_cadeia_itens")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", emp)
    .eq("estado", "atencao")
  if (error) throw error
  return count ?? 0
}

/** Quem aprovaria uma revisão nova do documento hoje (para torná-lo obsoleto). */
export async function aprovadorDoVigente(client: SupabaseClient, emp: string, versaoId: string): Promise<Aprovador> {
  const [regras, deptos] = await Promise.all([regrasDeAprovacao(client, emp), departamentosDasVersoes(client, [versaoId])])
  return resolverAprovador({ departamentos: deptos.get(versaoId) ?? [], autores: [] }, regras, hojeSP())
}

// ── Quem abre ────────────────────────────────────────────────────────────────

type Contexto = { client: SupabaseClient; emp: string }
const daRequisicao = async (): Promise<Contexto> => ({ client: await createAdminClient(), emp: await tenantAtual() })

/** Departamentos em que a pessoa trabalha ou que coordena. */
export async function departamentosDaPessoa(usuarioId: string, ctx?: Contexto): Promise<string[]> {
  const { client: admin, emp } = ctx ?? (await daRequisicao())
  const [integ, coord] = await Promise.all([
    admin.from("empresa_departamentos_integrantes").select("departamento_id").eq("usuario_id", usuarioId),
    admin
      .from("empresa_departamentos")
      .select("id")
      .eq("emp_proprietaria_id", emp)
      .eq("coordenador_id", usuarioId),
  ])
  if (integ.error ?? coord.error) throw integ.error ?? coord.error
  return [...new Set([...(integ.data ?? []).map((i) => String(i.departamento_id)), ...(coord.data ?? []).map((d) => String(d.id))])]
}

/**
 * Documentos em que a pessoa está na lista de acesso (por nome ou por
 * departamento) ou que ela mesma criou ou elaborou.
 */
export async function documentosAutorizados(usuarioId: string, ctx?: Contexto): Promise<Set<string>> {
  const { client: admin, emp } = ctx ?? (await daRequisicao())
  const deptos = await departamentosDaPessoa(usuarioId, { client: admin, emp })
  const acessos = (coluna: "usuario_id" | "departamento_id", ids: string[]) =>
    ids.length === 0
      ? Promise.resolve([] as Linha[])
      : lerEmLotes<Linha>((de, ate) =>
          admin.from("fa_documentos_acessos").select("id, documento_id").eq("emp_proprietaria_id", emp).in(coluna, ids).order("id").range(de, ate)
        )
  const [pessoais, porDepto, criados, elaborados] = await Promise.all([
    acessos("usuario_id", [usuarioId]),
    acessos("departamento_id", deptos),
    lerEmLotes<Linha>((de, ate) =>
      admin.from("fa_documentos").select("id").eq("emp_proprietaria_id", emp).eq("criado_por", usuarioId).order("id").range(de, ate)
    ),
    lerEmLotes<Linha>((de, ate) =>
      admin
        .from("fa_documentos_versao")
        .select("id, documento_id")
        .eq("emp_proprietaria_id", emp)
        .eq("elaborado_por", usuarioId)
        .order("id")
        .range(de, ate)
    ),
  ])
  return new Set([
    ...pessoais.map((a) => String(a.documento_id)),
    ...porDepto.map((a) => String(a.documento_id)),
    ...criados.map((d) => String(d.id)),
    ...elaborados.map((v) => String(v.documento_id)),
  ])
}

export type VersaoAcessivel = {
  id: string
  documentoId: string
  controlado: boolean
  arquivo: string | null
  /** O arquivo saiu pelo descarte autorizado. */
  descartada: boolean
  situacao: string
}

/**
 * A versão, se a pessoa pode abri-la; null se não existe ou não pode. Sem
 * `versaoId`, a vigente do documento.
 */
export async function versaoParaAbrir(
  sessao: SessaoPainel,
  alvo: { versaoId: string } | { documentoId: string },
  opcoes: { /** Quem executa a tarefa lê o procedimento sem ter a área. */ comoTarefa?: boolean } = {}
): Promise<VersaoAcessivel | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const colunas = "id, documento_id, situacao, arquivo_url, descarte_id, elaborado_por, enviado_por"
  const base = admin.from("fa_documentos_versao").select(colunas).eq("emp_proprietaria_id", emp)
  const { data: v, error } = await (
    "versaoId" in alvo ? base.eq("id", alvo.versaoId) : base.eq("documento_id", alvo.documentoId).eq("situacao", "vigente")
  ).maybeSingle()
  if (error) throw error
  if (!v) return null
  const { data: d } = await admin
    .from("fa_documentos")
    .select("id, controlado, situacao, restrito, visivel_perfil")
    .eq("id", v.documento_id)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!d) return null
  const usuarioId = String(sessao.usuario.id)
  const temArea = podeAcessar(sessao.permissoes, "ferramentas_documentos", ["ferramentas_documentos_edicao", "ferramentas_documentos_gestao"])
  const doc = {
    restrito: d.restrito === true,
    situacao: String(d.situacao),
    visivelPerfil: d.visivel_perfil === true || opcoes.comoTarefa === true,
    situacaoVersao: String(v.situacao),
  }
  let pode = podeAbrirVersao(doc, { temArea, autorizado: false, envolvido: false })
  if (!pode) {
    const autorizado = (await documentosAutorizados(usuarioId)).has(String(d.id))
    pode = podeAbrirVersao(doc, { temArea, autorizado, envolvido: false })
  }
  // Quem aprova lê o que vai decidir e o que está em vigor.
  if (!pode && d.controlado === true)
    pode = await ehAprovador(admin, emp, String(d.id), { id: String(v.id), situacao: String(v.situacao) }, usuarioId)
  if (!pode) return null
  return {
    id: String(v.id),
    documentoId: String(d.id),
    controlado: d.controlado === true,
    arquivo: v.descarte_id ? null : texto(v.arquivo_url),
    descartada: Boolean(v.descarte_id),
    situacao: String(v.situacao),
  }
}

async function ehAprovador(
  client: SupabaseClient,
  emp: string,
  documentoId: string,
  versao: { id: string; situacao: string },
  usuarioId: string
): Promise<boolean> {
  if (!["vigente", "em_aprovacao", "aguardando_assinatura"].includes(versao.situacao)) return false
  const abertas = await revisoesAbertas(client, emp, documentoId)
  if (abertas.some((r) => esperaPor(r, usuarioId))) return true
  return versao.situacao === "vigente" && (await aprovadorDoVigente(client, emp, versao.id)).decisores.includes(usuarioId)
}

/** O que a pessoa alcança num documento da área (a permissão da área é conferida antes). */
export async function acessoAoDocumento(usuarioId: string, documentoId: string): Promise<{ existe: boolean; abre: boolean }> {
  if (!/^[0-9a-f-]{36}$/i.test(documentoId)) return { existe: false, abre: false }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from("fa_documentos")
    .select("id, restrito, controlado")
    .eq("id", documentoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!data) return { existe: false, abre: false }
  if (data.restrito !== true) return { existe: true, abre: true }
  if ((await documentosAutorizados(usuarioId)).has(documentoId)) return { existe: true, abre: true }
  if (data.controlado !== true) return { existe: true, abre: false }
  const abertas = await revisoesAbertas(admin, emp, documentoId)
  return { existe: true, abre: abertas.some((r) => esperaPor(r, usuarioId)) }
}

/** A versão é deste documento? (Os formulários mandam os dois identificadores.) */
export async function versaoDoDocumento(versaoId: string, documentoId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(versaoId)) return false
  const admin = await createAdminClient()
  const { data } = await admin
    .from("fa_documentos_versao")
    .select("id")
    .eq("id", versaoId)
    .eq("documento_id", documentoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return Boolean(data)
}
