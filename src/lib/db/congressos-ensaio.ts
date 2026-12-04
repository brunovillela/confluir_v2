import "server-only"

/**
 * Congressos — ensaio geral (Fase 14).
 *
 * Um congresso de treino copiado do real (configuração, papéis, bases,
 * eixos, grupos, sessões e regimento, com as datas andando para o dia do
 * ensaio), com participantes fictícios cujos links pessoais saem de uma
 * semente guardada no ensaio — assim as fichas com QR podem ser impressas de
 * novo. O banco garante que só ensaio se apaga, que ensaio não liga evento
 * nem vira etapa e que participante de ensaio não tem dado de gente de
 * verdade (migração 20261204124145). O que sairia do módulo (e-mail, ofício,
 * pauta, Viagens, Projetos) é recusado com `recusaNoEnsaio`.
 * Regras puras em src/lib/congressos/ensaio.ts.
 */

import { randomBytes, randomUUID } from "node:crypto"

import { EXERCICIOS, LIMITES_ENSAIO, gerarFicticios, nomeDoEnsaio, recusaNoEnsaio, periodoDoEnsaio, progressoDoEnsaio, type ChaveExercicio } from "@/lib/congressos/ensaio"
import { criarCongresso, listarPapeis, listarPrograma, listarUnidades, obterCongresso, type Congresso } from "@/lib/db/congressos"
import { hashToken, tokenDoFicticio } from "@/lib/db/congressos-inscricao"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

async function sementeDo(c: Congresso, tenantId: string): Promise<string | null> {
  if (!c.ensaio) return null
  const admin = await createAdminClient()
  const { data } = await admin.from("congressos").select("ensaio_semente").eq("emp_proprietaria_id", tenantId).eq("id", c.id).eq("ensaio", true).maybeSingle()
  const s = (data?.ensaio_semente as string | null) ?? null
  return s && s.length >= 32 ? s : null
}

// ── Criar ───────────────────────────────────────────────────────────────────

export type NovoEnsaio = { dia: string; dias: number; quantidade: number; autor: { id: string; nome: string } }

export async function criarEnsaio(origemId: string, d: NovoEnsaio): Promise<{ erro?: string; id?: string; ok?: string }> {
  const origem = await obterCongresso(origemId)
  if (!origem) return { erro: "Congresso não encontrado." }
  if (origem.ensaio) return { erro: "Ensaie a partir do congresso de verdade, não de outro ensaio." }
  const periodo = periodoDoEnsaio(d.dia, d.dias)
  if ("erro" in periodo) return { erro: periodo.erro }
  const semente = randomBytes(32).toString("base64url")
  // Confere a quantidade antes de criar qualquer coisa.
  const teste = gerarFicticios(semente, d.quantidade, { unidades: [], papeis: [{ id: "x", categoria: "delegado" }], grupos: [] })
  if ("erro" in teste) return { erro: teste.erro }

  const criado = await criarCongresso({
    nome: nomeDoEnsaio(origem.nome),
    edicao: origem.edicao,
    tema: origem.tema,
    modo: origem.modo,
    eventoId: null,
    partida: { tipo: "copia", congressoId: origem.id },
    autorId: d.autor.id,
    ensaio: { inicio: periodo.inicio, termino: periodo.termino, semente },
  })
  if (criado.erro || !criado.id) return { erro: criado.erro ?? "Não foi possível criar o ensaio." }
  const id = criado.id
  try {
    const { copiarProgramaERegimento } = await import("@/lib/db/congressos-preparacao")
    await copiarProgramaERegimento(id, origem, criado.deslocamento ?? null, d.autor.nome)
    const [unidades, papeis, programa] = await Promise.all([listarUnidades(id), listarPapeis(id), listarPrograma(id)])
    const pessoas = gerarFicticios(semente, d.quantidade, {
      unidades: unidades.map((u) => ({ id: u.id, limite: u.limite_delegados })),
      papeis: papeis.map((p) => ({ id: p.id, categoria: p.categoria })),
      grupos: programa.grupos.map((g) => ({ id: g.id })),
    })
    if ("erro" in pessoas) throw new Error(pessoas.erro)
    const emp = await tenantAtual()
    const admin = await createAdminClient()
    const agora = Date.now()
    const linhas = pessoas.map((p, i) => {
      const pid = randomUUID()
      return {
        id: pid,
        emp_proprietaria_id: emp,
        congresso_id: id,
        nome: p.nome,
        genero: p.genero,
        papel_id: p.papelId,
        unidade_id: p.unidadeId,
        grupo_id: p.grupoId,
        situacao: p.situacao,
        origem: "manual",
        // A ordem de inscrição decide quem fica na espera: um milissegundo por pessoa.
        inscrito_em: new Date(agora + i).toISOString(),
        observacao: "Participante fictício do ensaio.",
        token_hash: hashToken(tokenDoFicticio(semente, pid)),
        token_gerado_em: new Date(agora).toISOString(),
      }
    })
    for (let i = 0; i < linhas.length; i += 200) {
      const { error } = await admin.from("congresso_participantes").insert(linhas.slice(i, i + 200))
      if (error) throw new Error(mensagemErro(error))
    }
    return { id, ok: `Ensaio criado com ${linhas.length} participantes fictícios.` }
  } catch (e) {
    console.error("criar ensaio:", e)
    // Sem a metade de um ensaio: apaga o que foi criado.
    const c = await obterCongresso(id)
    if (c) await apagarEnsaio(c).catch((x) => console.error("desfazer ensaio:", x))
    return { erro: `Não foi possível montar o ensaio: ${mensagemErro(e)}` }
  }
}

// ── Ler ─────────────────────────────────────────────────────────────────────

export type EnsaioLinha = { id: string; nome: string; inicio: string | null; createdAt: string; participantes: number }

/** Ensaios de um congresso de verdade (o mais recente primeiro). */
export async function ensaiosDo(origemId: string): Promise<EnsaioLinha[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congressos")
    .select("id, nome, ensaio_inicio, created_at")
    .eq("emp_proprietaria_id", emp)
    .eq("ensaio", true)
    .eq("ensaio_de", origemId)
    .order("created_at", { ascending: false })
  const linhas = data ?? []
  const contagem = await Promise.all(
    linhas.map((c) =>
      admin.from("congresso_participantes").select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", emp).eq("congresso_id", c.id as string)
    )
  )
  return linhas.map((c, i) => ({
    id: c.id as string,
    nome: c.nome as string,
    inicio: (c.ensaio_inicio as string | null) ?? null,
    createdAt: c.created_at as string,
    participantes: contagem[i].count ?? 0,
  }))
}

/** Quanto de cada exercício já foi feito no ensaio, lido dos próprios dados. */
export async function progressoDo(c: Congresso) {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const conta = async (tabela: string, soCredenciados = false) => {
    let q = admin.from(tabela).select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", emp).eq("congresso_id", c.id)
    if (soCredenciados) q = q.not("credenciado_em", "is", null)
    const { count } = await q
    return count ?? 0
  }
  // Só confirmado credencia: é o teto da meta de credenciar e de presença.
  const confirmados = admin
    .from("congresso_participantes")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", c.id)
    .eq("situacao", "confirmado")
    .then(({ count, error }) => (error ? null : (count ?? 0)))
  const pares: [ChaveExercicio, Promise<number>][] = [
    ["credenciar", conta("congresso_participantes", true)],
    ["substituir", conta("congresso_substituicoes")],
    ["presenca", conta("congresso_presencas")],
    ["papel", conta("congresso_presenca_lotes")],
    ["relatoria", conta("congresso_propostas")],
    ["mocao", conta("congresso_mocao_assinaturas")],
    ["fala", conta("congresso_falas")],
    ["votacao_vivo", conta("congresso_votacoes_vivo")],
    ["contagem", conta("congresso_votacoes")],
    ["resolucao", conta("congresso_resolucoes")],
  ]
  const [valores, nConfirmados] = await Promise.all([Promise.all(pares.map(([, p]) => p.catch(() => 0))), Promise.resolve(confirmados).catch(() => null)])
  const contagens = Object.fromEntries(pares.map(([k], i) => [k, valores[i]])) as Record<ChaveExercicio, number>
  return progressoDoEnsaio(contagens, nConfirmados)
}

export { EXERCICIOS, recusaNoEnsaio }

export type FichaFicticia = { id: string; nome: string; papel: string | null; base: string | null; grupo: string | null; situacao: string; token: string }

/** As fichas dos participantes fictícios, com o link pessoal de cada um (só no ensaio). */
export async function fichasDoEnsaio(c: Congresso): Promise<{ erro?: string; fichas?: FichaFicticia[] }> {
  const emp = await tenantAtual()
  const semente = await sementeDo(c, emp)
  if (!semente) return { erro: "Só o ensaio tem fichas de participantes fictícios." }
  const admin = await createAdminClient()
  const [{ data: ps }, papeis, unidades, programa] = await Promise.all([
    admin
      .from("congresso_participantes")
      .select("id, nome, papel_id, unidade_id, grupo_id, situacao, inscrito_em")
      .eq("emp_proprietaria_id", emp)
      .eq("congresso_id", c.id)
      // Quem entrou à mão no ensaio só tem ficha depois de gerar o link (que é o mesmo da ficha).
      .not("token_hash", "is", null)
      .order("inscrito_em")
      .limit(1000),
    listarPapeis(c.id),
    listarUnidades(c.id),
    listarPrograma(c.id),
  ])
  const papel = new Map(papeis.map((p) => [p.id, p.nome]))
  const base = new Map(unidades.map((u) => [u.id, u.nome]))
  const grupo = new Map(programa.grupos.map((g) => [g.id, g.nome]))
  return {
    fichas: (ps ?? []).map((p) => ({
      id: p.id as string,
      nome: p.nome as string,
      papel: p.papel_id ? (papel.get(p.papel_id as string) ?? null) : null,
      base: p.unidade_id ? (base.get(p.unidade_id as string) ?? null) : null,
      grupo: p.grupo_id ? (grupo.get(p.grupo_id as string) ?? null) : null,
      situacao: p.situacao as string,
      token: tokenDoFicticio(semente, p.id as string),
    })),
  }
}

// ── Apagar e recomeçar ──────────────────────────────────────────────────────

/** Apaga o ensaio inteiro: as fotos e PDFs anexados e o congresso (o resto sai em cascata). Congresso de verdade, o banco recusa. */
export async function apagarEnsaio(c: Congresso): Promise<{ erro?: string; ok?: string }> {
  if (!c.ensaio) return { erro: "Só um ensaio pode ser apagado." }
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const { data: anexos } = await admin.from("congresso_anexos").select("caminho").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).limit(5000)
  const caminhos = (anexos ?? []).map((a) => a.caminho as string).filter(Boolean)
  // Primeiro a linha (o resto sai em cascata), depois os arquivos: se a exclusão falhar, o ensaio continua inteiro.
  const { data, error } = await admin.from("congressos").delete().eq("emp_proprietaria_id", emp).eq("id", c.id).eq("ensaio", true).select("id")
  if (error) return { erro: mensagemErro(error) }
  if (!data?.length) return { erro: "O ensaio não foi encontrado." }
  for (let i = 0; i < caminhos.length; i += 100) {
    const { error: eArq } = await admin.storage.from("congressos").remove(caminhos.slice(i, i + 100))
    if (eArq) console.error("apagar ensaio: anexos", eArq)
  }
  return { ok: "Ensaio apagado, com tudo o que foi feito nele." }
}

/**
 * Recomeça do zero: cria de novo do mesmo congresso, no mesmo dia e com o
 * mesmo número de pessoas, e só depois apaga o antigo. Nada no banco nem no
 * código impede dois ensaios do mesmo congresso (`ensaiosDo` lista vários),
 * então criar primeiro é seguro: se a criação falhar, o ensaio antigo fica
 * inteiro; se a exclusão do antigo falhar, o novo vale e o antigo continua na
 * lista do congresso, para apagar à mão.
 */
export async function recomecarEnsaio(c: Congresso, autor: { id: string; nome: string }): Promise<{ erro?: string; id?: string; ok?: string }> {
  if (!c.ensaio) return { erro: "Só um ensaio pode recomeçar." }
  if (!c.ensaioDe) return { erro: "O congresso de onde o ensaio veio não existe mais: apague este ensaio." }
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const { count } = await admin.from("congresso_participantes").select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", emp).eq("congresso_id", c.id)
  const inicio = c.inicio ? new Date(c.inicio) : new Date()
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(inicio)
  const dias = c.inicio && c.termino ? Math.max(1, Math.round((Date.parse(c.termino) - Date.parse(c.inicio)) / 86400000) + 1) : 1
  // Quem entrou à mão pode ter passado do máximo: o novo fica dentro dos limites.
  const quantidade = Math.min(LIMITES_ENSAIO.maximo, Math.max(count ?? 0, LIMITES_ENSAIO.minimo))
  const novo = await criarEnsaio(c.ensaioDe, { dia, dias, quantidade, autor })
  if (novo.erro || !novo.id) return { erro: novo.erro ?? "Não foi possível recomeçar o ensaio." }
  const apagado = await apagarEnsaio(c)
  if (apagado.erro) {
    console.error("recomeçar ensaio: apagar o antigo", apagado.erro)
    return { id: novo.id, ok: "Ensaio recomeçado do zero, mas o antigo não pôde ser apagado: apague-o na lista de ensaios do congresso." }
  }
  return { id: novo.id, ok: "Ensaio recomeçado do zero." }
}
