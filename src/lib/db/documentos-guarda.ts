import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { hojeSP, lerEmLotes, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { documentosAutorizados } from "@/lib/db/documentos-acesso"
import type { Impedimento } from "@/lib/documentos-guarda"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Prazo de guarda e descarte dos arquivos fora de uso (Ferramentas ›
 * Documentos). Só documento comum: o controlado nunca perde o texto. O que pode
 * sair vem de fa_documentos_guarda e é conferido de novo, com o documento
 * travado, em fa_documento_descartar. O termo vem antes de apagar o arquivo:
 * se o armazenamento falhar, o item fica pendente e é tentado outra vez.
 */

export type ArquivoGuardado = {
  documentoId: string
  versaoId: string
  titulo: string
  versao: string | null
  categorias: string
  prazoMeses: number | null
  permanente: boolean
  fimEm: string | null
  venceEm: string | null
  impedimento: Impedimento | null
}

type Contexto = { client: SupabaseClient; emp: string }

export async function arquivosGuardados(usuarioId: string, ctx?: Contexto): Promise<ArquivoGuardado[]> {
  const { client, emp } = ctx ?? { client: await createAdminClient(), emp: await tenantAtual() }
  const linhas = await lerEmLotes<Record<string, unknown>>((de, ate) =>
    client.rpc("fa_documentos_guarda", { p_emp: emp }).order("vence_em", { nullsFirst: false }).order("versao_id").range(de, ate)
  )
  const autorizados = linhas.some((l) => l.restrito === true) ? await documentosAutorizados(usuarioId, { client, emp }) : new Set<string>()
  return linhas.map((l) => ({
    documentoId: String(l.documento_id),
    versaoId: String(l.versao_id),
    titulo: String(l.titulo),
    versao: texto(l.versao),
    categorias: String(l.categorias ?? ""),
    prazoMeses: typeof l.prazo_meses === "number" ? l.prazo_meses : null,
    permanente: l.permanente === true,
    fimEm: texto(l.fim_em),
    venceEm: texto(l.vence_em),
    impedimento:
      (texto(l.impedimento) as Impedimento | null) ?? (l.restrito === true && !autorizados.has(String(l.documento_id)) ? "restrito" : null),
  }))
}

export const podeDescartar = (a: ArquivoGuardado, hoje: string) => a.impedimento === null && a.venceEm !== null && a.venceEm <= hoje

/** Quantos arquivos com o prazo vencido esperam a decisão desta pessoa. */
export async function contarGuardaVencida(client: SupabaseClient, emp: string, usuarioId: string): Promise<number> {
  const hoje = hojeSP()
  return (await arquivosGuardados(usuarioId, { client, emp })).filter((a) => podeDescartar(a, hoje)).length
}

export async function descartar(versoes: string[], motivo: string, usuarioId: string): Promise<{ termoId?: string; erro?: string }> {
  const hoje = hojeSP()
  const liberados = new Set((await arquivosGuardados(usuarioId)).filter((a) => podeDescartar(a, hoje)).map((a) => a.versaoId))
  if (versoes.some((v) => !liberados.has(v))) return { erro: "A lista mudou: algum arquivo já não pode ser descartado. Atualize a página e confira de novo." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin.rpc("fa_documento_descartar", { p_emp: emp, p_usuario: usuarioId, p_versoes: versoes, p_motivo: motivo })
  if (error) return { erro: mensagemErro(error) }
  const termoId = String(data)
  await apagarArquivosAutorizados(admin, emp, termoId).catch((e) => console.error("documentos: arquivos do descarte", e))
  return { termoId }
}

/** Apaga do armazenamento o que já foi autorizado e confirma item a item. Pode repetir sem risco. */
export async function apagarArquivosAutorizados(client: SupabaseClient, emp: string, termoId?: string): Promise<{ apagados: number; faltam: number }> {
  let q = client.from("fa_documentos_descarte_itens").select("id, arquivo_url").eq("emp_proprietaria_id", emp).is("apagado_em", null)
  if (termoId) q = q.eq("descarte_id", termoId)
  const { data, error } = await q.order("id").limit(200)
  if (error) throw error
  const bucket = client.storage.from("documentos")
  let apagados = 0
  const pendentes = data ?? []
  for (let i = 0; i < pendentes.length; i += 10) {
    const feitos = await Promise.all(
      pendentes.slice(i, i + 10).map(async (item) => {
        const caminho = String(item.arquivo_url)
        const { error: erroApagar } = await bucket.remove([caminho])
        if (erroApagar) {
          console.error("documentos: arquivo não apagado", erroApagar)
          return false
        }
        // O armazenamento não acusa o que não apagou: confere que o arquivo saiu mesmo.
        const corte = caminho.lastIndexOf("/")
        const nome = caminho.slice(corte + 1)
        const { data: achados, error: erroListar } = await bucket.list(corte < 0 ? "" : caminho.slice(0, corte), { search: nome, limit: 100 })
        if (erroListar || (achados ?? []).some((a) => a.name === nome)) return false
        const { error: erroConfirmar } = await client.rpc("fa_documento_descarte_confirmar", { p_emp: emp, p_item: item.id })
        if (erroConfirmar) console.error("documentos: descarte não confirmado", erroConfirmar)
        return !erroConfirmar
      })
    )
    apagados += feitos.filter(Boolean).length
  }
  return { apagados, faltam: pendentes.length - apagados }
}

export async function tentarApagarDeNovo(termoId: string): Promise<{ erro?: string }> {
  try {
    const { faltam } = await apagarArquivosAutorizados(await createAdminClient(), await tenantAtual(), termoId)
    return faltam > 0 ? { erro: "Ainda há arquivo que não foi apagado. O sistema tenta de novo todo dia." } : {}
  } catch (e) {
    return { erro: mensagemErro(e) }
  }
}

// ── Termos ───────────────────────────────────────────────────────────────────

export type TermoResumo = { id: string; numero: number; em: string; por: string | null; motivo: string; arquivos: number; faltam: number }

export async function listarTermos(): Promise<TermoResumo[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("fa_documentos_descartes")
    .select("id, numero, created_at, autorizado_por, motivo")
    .eq("emp_proprietaria_id", emp)
    .order("numero", { ascending: false })
    .limit(100)
  if (error) throw error
  const termos = data ?? []
  if (termos.length === 0) return []
  const [nomes, itens] = await Promise.all([
    nomesDosUsuarios(termos.map((t) => String(t.autorizado_por ?? ""))),
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("fa_documentos_descarte_itens")
        .select("id, descarte_id, apagado_em")
        .eq("emp_proprietaria_id", emp)
        .in("descarte_id", termos.map((t) => t.id))
        .order("id")
        .range(de, ate)
    ),
  ])
  return termos.map((t) => {
    const dele = itens.filter((i) => i.descarte_id === t.id)
    return {
      id: String(t.id),
      numero: Number(t.numero),
      em: String(t.created_at),
      por: nomes.get(String(t.autorizado_por ?? "")) ?? null,
      motivo: String(t.motivo),
      arquivos: dele.length,
      faltam: dele.filter((i) => !i.apagado_em).length,
    }
  })
}

export type ItemDoTermo = {
  id: string
  documentoId: string
  titulo: string
  versao: string | null
  categorias: string
  prazoMeses: number
  fimEm: string
  venceuEm: string
  apagadoEm: string | null
}

export async function obterTermo(id: string): Promise<(Omit<TermoResumo, "arquivos" | "faltam"> & { itens: ItemDoTermo[] }) | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [{ data: t, error }, { data: itens, error: erroItens }] = await Promise.all([
    admin.from("fa_documentos_descartes").select("id, numero, created_at, autorizado_por, motivo").eq("id", id).eq("emp_proprietaria_id", emp).maybeSingle(),
    admin
      .from("fa_documentos_descarte_itens")
      .select("id, documento_id, titulo, versao, categorias, prazo_meses, fim_em, venceu_em, apagado_em")
      .eq("descarte_id", id)
      .eq("emp_proprietaria_id", emp)
      .order("titulo")
      .order("fim_em"),
  ])
  if (error ?? erroItens) throw error ?? erroItens
  if (!t) return null
  const nomes = await nomesDosUsuarios([String(t.autorizado_por ?? "")])
  return {
    id: String(t.id),
    numero: Number(t.numero),
    em: String(t.created_at),
    por: nomes.get(String(t.autorizado_por ?? "")) ?? null,
    motivo: String(t.motivo),
    itens: (itens ?? []).map((i) => ({
      id: String(i.id),
      documentoId: String(i.documento_id),
      titulo: String(i.titulo),
      versao: texto(i.versao),
      categorias: String(i.categorias),
      prazoMeses: Number(i.prazo_meses),
      fimEm: String(i.fim_em),
      venceuEm: String(i.venceu_em),
      apagadoEm: texto(i.apagado_em),
    })),
  }
}

// ── Suspensão (processo em andamento) ────────────────────────────────────────

/** Usa o bloqueio por processo da LGPD, que também aparece em Institucional › LGPD. */
export async function suspenderDescarte(documentoId: string, motivo: string, usuarioId: string): Promise<{ erro?: string }> {
  if (!motivo) return { erro: "Informe o motivo." }
  if (await descarteSuspenso(documentoId)) return { erro: "O descarte deste documento já está suspenso." }
  const admin = await createAdminClient()
  const { error } = await admin.from("lgpd_bloqueios_litigio").insert({
    emp_proprietaria_id: await tenantAtual(),
    tabela: "fa_documentos",
    registro_id: documentoId,
    motivo,
    criado_por: usuarioId,
  })
  return error ? { erro: `Não foi possível salvar: ${mensagemErro(error)}` } : {}
}

export async function liberarDescarte(documentoId: string, usuarioId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("lgpd_bloqueios_litigio")
    .update({ encerrado_em: new Date().toISOString(), encerrado_por: usuarioId })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("tabela", "fa_documentos")
    .eq("registro_id", documentoId)
    .is("encerrado_em", null)
  return error ? { erro: `Não foi possível salvar: ${mensagemErro(error)}` } : {}
}

export async function descarteSuspenso(documentoId: string): Promise<{ motivo: string; em: string } | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("lgpd_bloqueios_litigio")
    .select("motivo, created_at")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("tabela", "fa_documentos")
    .eq("registro_id", documentoId)
    .is("encerrado_em", null)
    .order("created_at")
    .limit(1)
  if (error) throw error
  return data?.[0] ? { motivo: String(data[0].motivo), em: String(data[0].created_at) } : null
}
