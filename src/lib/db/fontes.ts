import "server-only"
import { chaveNome } from "@/lib/casamento"
import { cpfConfiavel, grafiasDoCpf, validarCpf } from "@/lib/cpf"
import { esquemaAusente, lerEmLotes, lerEmLotesPorIds } from "@/lib/db/comum"
import { tenantAtual } from "@/lib/tenant"

import { normalizarMatricula, matriculasEmUso, matriculasLivres } from "@/lib/db/filiacao-matricula"
import { createAdminClient } from "@/lib/supabase/admin"
import { carimbosAoCriar } from "@/lib/filiacao"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Fontes pagadoras = empresas que pagam os filiados (empregadores ou fundos
 * de pensão). Não existe flag própria no schema migrado do Bubble
 * (`empresa.tipo` veio 100% null), então o conjunto é a UNIÃO de:
 *  - empresas referenciadas em `filiacao_vinculos.fonte_pagadora_id` (39 no
 *    snapshot migrado — inclui os fundos Petros e INSS);
 *  - empresas criadas por aqui, marcadas com `tipo = 'Fonte pagadora'`.
 */
export const TIPO_FONTE_PAGADORA = "Fonte pagadora"

/** Leitura em lotes de 1.000 — mora em db/comum.ts; o nome antigo segue exportado aqui. */
export const lerLotes = lerEmLotes

export type EstatisticasFontes = {
  /** Fontes com pelo menos um filiado ativo (pessoa com condição 'Ativo'). */
  fontesComFiliados: number
  /** Top 10 — filiados ativos (pessoas) por fonte, com nome resolvido. */
  porFonte: { id: string; fonte: string; total: number }[]
  /** Filiados ativos por fonte (todas), para a lista de fontes. */
  ativosPorFonteId: Map<string, number>
  /** Toda empresa já referenciada como fonte pagadora em vínculos. */
  fontesReferenciadas: string[]
  /** fonte → registros de filiação com a fonte no HISTÓRICO de vínculos. */
  registrosPorFonte: Map<string, Set<string>>
  /** Snapshot dos registros (p/ listagem por fonte em memória, sem join). */
  registros: RegistroSnapshot[]
}

/** Campos da linha da listagem + sexo (filtros em memória). */
export type RegistroSnapshot = {
  id: string
  nome_completo: string | null
  cpf: string | null
  matricula_sindical: string | null
  filiacao_lotacao: string | null
  filiacao_condicao: string | null
  filiacao_excluida: boolean | null
  sexo: string | null
  created_at: string | null
}

/**
 * Agregação por PESSOA (CPF): filiado ativo = algum registro do CPF com
 * `filiacao_condicao = 'Ativo'`; a fonte vem dos vínculos de filiação em
 * aberto. PostgREST do projeto não permite agregações — leitura em lotes
 * com cache em memória por 10 minutos.
 */
// Um processo atende várias entidades (multi-tenant por subdomínio): o cache
// é por tenant, senão uma entidade recebia por 10 min as fontes da outra.
const cacheFontes = new Map<string, { expira: number; dados: EstatisticasFontes }>()

// Proteção contra a avalanche de 04/12/2026: com o cache vencido, cada pedido
// simultâneo fazia a SUA leitura de todos os filiados e vínculos (~44 páginas);
// com o banco lento, as leituras estouravam o tempo limite, nada era guardado e
// o pedido seguinte recomeçava — uma leitura completa por segundo, o banco
// saturado e o sistema inteiro lento. Agora: (1) pedidos simultâneos esperam a
// MESMA leitura; (2) se ela falha, devolve-se o último resultado bom e só se
// tenta de novo depois de PAUSA_APOS_FALHA_MS (sem resultado bom, o erro é
// repetido sem ir ao banco durante a pausa).
const PAUSA_APOS_FALHA_MS = 2 * 60_000
const leiturasEmAndamento = new Map<string, Promise<EstatisticasFontes>>()
const ultimoBom = new Map<string, EstatisticasFontes>()
const falhaRecente = new Map<string, { ate: number; erro: unknown }>()

export async function estatisticasFontes(): Promise<EstatisticasFontes> {
  const empId = await tenantAtual()
  const guardado = cacheFontes.get(empId)
  if (guardado && guardado.expira > Date.now()) return guardado.dados

  const reserva = ultimoBom.get(empId)
  const falha = falhaRecente.get(empId)
  if (falha && falha.ate > Date.now()) {
    if (reserva) return reserva
    throw falha.erro
  }

  const emAndamento = leiturasEmAndamento.get(empId)
  if (emAndamento) return emAndamento

  const leitura = calcularEstatisticasFontes(empId)
    .then(
      (dados) => {
        cacheFontes.set(empId, { expira: Date.now() + 10 * 60_000, dados })
        ultimoBom.set(empId, dados)
        falhaRecente.delete(empId)
        return dados
      },
      (erro: unknown) => {
        falhaRecente.set(empId, { ate: Date.now() + PAUSA_APOS_FALHA_MS, erro })
        console.error("[fontes] leitura das estatísticas falhou; nova tentativa em 2 min", erro)
        if (reserva) return reserva
        throw erro
      }
    )
    .finally(() => leiturasEmAndamento.delete(empId))
  leiturasEmAndamento.set(empId, leitura)
  return leitura
}

async function calcularEstatisticasFontes(empId: string): Promise<EstatisticasFontes> {
  const admin = await createAdminClient()

  // .order("id") garante paginação estável (sem ele, linhas repetem/somem)
  const [filiacoes, vinculos] = await Promise.all([
    lerLotes<RegistroSnapshot>((de, ate) =>
      admin
        .from("filiacoes")
        .select(
          "id, nome_completo, cpf, matricula_sindical, filiacao_lotacao, filiacao_condicao, filiacao_excluida, sexo, created_at"
        )
        .eq("emp_proprietaria_id", empId)
        .order("id", { ascending: true })
        .range(de, ate)
    ),
    lerLotes<{
      filiado_id: string
      fonte_pagadora_id: string
      data_desfiliacao: string | null
      filiacao_data_saida: string | null
    }>((de, ate) =>
      admin
        .from("filiacao_vinculos")
        .select("filiado_id, fonte_pagadora_id, data_desfiliacao, filiacao_data_saida")
        .eq("emp_proprietaria_id", empId)
        .not("fonte_pagadora_id", "is", null)
        .not("filiado_id", "is", null)
        .order("id", { ascending: true })
        .range(de, ate)
    ),
  ])

  const cpfPorRegistro = new Map(filiacoes.map((f) => [f.id, f.cpf]))
  const pessoa = (filiadoId: string) =>
    cpfPorRegistro.get(filiadoId) ?? `registro:${filiadoId}`

  const pessoasAtivas = new Set<string>()
  for (const f of filiacoes) {
    if (f.filiacao_condicao === "Ativo") pessoasAtivas.add(f.cpf ?? `registro:${f.id}`)
  }

  const fontesReferenciadas = new Set<string>()
  const ativosPorFonte = new Map<string, Set<string>>()
  const registrosPorFonte = new Map<string, Set<string>>()
  for (const v of vinculos) {
    fontesReferenciadas.add(v.fonte_pagadora_id)
    if (!registrosPorFonte.has(v.fonte_pagadora_id)) {
      registrosPorFonte.set(v.fonte_pagadora_id, new Set())
    }
    registrosPorFonte.get(v.fonte_pagadora_id)!.add(v.filiado_id)
    const aberto = !v.data_desfiliacao && !v.filiacao_data_saida
    const p = pessoa(v.filiado_id)
    if (!aberto || !pessoasAtivas.has(p)) continue
    if (!ativosPorFonte.has(v.fonte_pagadora_id)) {
      ativosPorFonte.set(v.fonte_pagadora_id, new Set())
    }
    ativosPorFonte.get(v.fonte_pagadora_id)!.add(p)
  }

  const ativosPorFonteId = new Map(
    [...ativosPorFonte.entries()].map(([id, pessoas]) => [id, pessoas.size])
  )

  const top = [...ativosPorFonteId.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)

  const nomes = await nomesDeEmpresas(top.map(([id]) => id))

  const dados: EstatisticasFontes = {
    fontesComFiliados: ativosPorFonteId.size,
    porFonte: top.map(([id, total]) => ({
      id,
      fonte: nomes.get(id) ?? "(sem nome)",
      total,
    })),
    ativosPorFonteId,
    fontesReferenciadas: [...fontesReferenciadas],
    registrosPorFonte,
    registros: filiacoes,
  }
  return dados
}

/**
 * Invalida o cache após criar/editar fontes. Com o tenant, descarta só o
 * dele; sem (fora de requisição), descarta todos.
 */
export function invalidarCacheFontes(tenantId?: string) {
  if (tenantId) {
    cacheFontes.delete(tenantId)
    cacheContagem.delete(tenantId)
  } else {
    cacheFontes.clear()
    cacheContagem.clear()
  }
}

export type ContagemFontes = {
  /** Filiados ativos (pessoas) por fonte; só fontes com pelo menos um. */
  ativosPorFonteId: Map<string, number>
  /** Toda empresa já referenciada como fonte pagadora em vínculos. */
  fontesReferenciadas: string[]
}

const cacheContagem = new Map<string, { expira: number; dados: ContagemFontes }>()
const contagensEmAndamento = new Map<string, Promise<ContagemFontes>>()

/**
 * Ativos por fonte contados no banco (função filiacao_ativos_por_fonte, mesma
 * regra de estatisticasFontes, conferida em 04/12/2026: 48 fontes e 10.173
 * ativos idênticos). Para quem só precisa da contagem — a lista de fontes, que
 * entra nas pendências do painel, lia ~44 páginas de filiações e vínculos a
 * cada cache vencido e saturou o banco. Uma leitura por vez por entidade;
 * guardada 10 minutos.
 */
export async function contagemAtivosPorFonte(): Promise<ContagemFontes> {
  const empId = await tenantAtual()
  const guardado = cacheContagem.get(empId)
  if (guardado && guardado.expira > Date.now()) return guardado.dados

  const emAndamento = contagensEmAndamento.get(empId)
  if (emAndamento) return emAndamento

  const leitura = (async () => {
    const admin = await createAdminClient()
    const { data, error } = await admin.rpc("filiacao_ativos_por_fonte", { p_emp: empId })
    if (error) throw Object.assign(new Error(mensagemErro(error)), { code: error.code })
    const linhas = (data ?? []) as { fonte_id: string; ativos: number }[]
    const dados: ContagemFontes = {
      ativosPorFonteId: new Map(linhas.filter((l) => l.ativos > 0).map((l) => [l.fonte_id, l.ativos])),
      fontesReferenciadas: linhas.map((l) => l.fonte_id),
    }
    cacheContagem.set(empId, { expira: Date.now() + 10 * 60_000, dados })
    return dados
  })().finally(() => contagensEmAndamento.delete(empId))
  contagensEmAndamento.set(empId, leitura)
  return leitura
}

export async function nomesDeEmpresas(
  ids: string[]
): Promise<Map<string, string>> {
  const nomes = new Map<string, string>()
  if (ids.length === 0) return nomes
  const admin = await createAdminClient()
  const { data } = await admin
    .from("empresa")
    .select("id, nome_fantasia, nome_razao")
    .in("id", ids)
  for (const e of data ?? []) {
    const nome = [e.nome_fantasia, e.nome_razao].find(
      (v): v is string => typeof v === "string" && v.trim() !== ""
    )
    if (nome) nomes.set(e.id, nome)
  }
  return nomes
}

export type FontePagadora = {
  id: string
  nome_fantasia: string | null
  nome_razao: string | null
  cnpj_cpf: string | null
  fundo_pensao: boolean | null
  /** Categoria criada pela entidade (null = a do sistema pela marca fundo_pensao). */
  fonte_categoria_id: string | null
  inativa: boolean | null
  inativa_data: string | null
  created_at: string | null
  filiadosAtivos: number
}

const COLUNAS_FONTE =
  "id, nome_fantasia, nome_razao, cnpj_cpf, fundo_pensao, fonte_categoria_id, inativa, inativa_data, created_at"
/** Antes de supabase/fonte-categorias.sql a coluna da categoria não existe. */
const COLUNAS_FONTE_SEM_CATEGORIA = COLUNAS_FONTE.replace(" fonte_categoria_id,", "")

type LinhaFonte = Omit<FontePagadora, "filiadosAtivos">

/** Roda a consulta com a coluna da categoria; sem ela, repete sem e devolve null nela. */
async function lerFontes(
  consulta: (colunas: string) => PromiseLike<{
    data: unknown[] | null
    error: { message: string; code?: string } | null
  }>
): Promise<{ data: LinhaFonte[]; error: { message: string } | null }> {
  const r = await consulta(COLUNAS_FONTE)
  if (!r.error || !esquemaAusente(r.error)) {
    return { data: (r.data ?? []) as LinhaFonte[], error: r.error }
  }
  const s = await consulta(COLUNAS_FONTE_SEM_CATEGORIA)
  return {
    data: ((s.data ?? []) as LinhaFonte[]).map((f) => ({ ...f, fonte_categoria_id: null })),
    error: s.error,
  }
}

/** Leitura completa como resultado { data, error } (o lerFontes testa o código do erro). */
function comoResultado(
  leitura: Promise<unknown[]>
): Promise<{ data: unknown[] | null; error: { message: string; code?: string } | null }> {
  return leitura.then(
    (data) => ({ data, error: null }),
    (e: { message?: string; code?: string }) => ({
      data: null,
      error: { message: mensagemErro(e), code: e?.code },
    })
  )
}

export async function listarFontesPagadoras(): Promise<FontePagadora[]> {
  const stats = await contagemAtivosPorFonte()
  const admin = await createAdminClient()

  const [referenciadas, marcadas] = await Promise.all([
    // Fontes referenciadas em fatias (a URL do .in() tem limite) e as duas
    // leituras paginadas: o PostgREST corta em 1.000 linhas.
    stats.fontesReferenciadas.length
      ? lerFontes((colunas) =>
          comoResultado(
            lerEmLotesPorIds(stats.fontesReferenciadas, (fatia, de, ate) =>
              admin.from("empresa").select(colunas).in("id", fatia).order("id").range(de, ate)
            )
          )
        )
      : Promise.resolve({ data: [] as LinhaFonte[], error: null }),
    lerFontes((colunas) =>
      comoResultado(
        lerEmLotes((de, ate) =>
          admin.from("empresa").select(colunas).eq("tipo", TIPO_FONTE_PAGADORA).order("id").range(de, ate)
        )
      )
    ),
  ])
  if (referenciadas.error) {
    throw new Error(`Falha ao listar fontes: ${mensagemErro(referenciadas.error)}`)
  }
  if (marcadas.error) {
    throw new Error(`Falha ao listar fontes: ${mensagemErro(marcadas.error)}`)
  }

  const vistas = new Set<string>()
  const fontes: FontePagadora[] = []
  for (const e of [...(referenciadas.data ?? []), ...(marcadas.data ?? [])]) {
    if (vistas.has(e.id)) continue
    vistas.add(e.id)
    fontes.push({ ...e, filiadosAtivos: stats.ativosPorFonteId.get(e.id) ?? 0 })
  }

  return fontes.sort(
    (a, b) =>
      b.filiadosAtivos - a.filiadosAtivos ||
      (a.nome_fantasia ?? a.nome_razao ?? "").localeCompare(
        b.nome_fantasia ?? b.nome_razao ?? "",
        "pt-BR"
      )
  )
}

// ── Página da fonte ────────────────────────────────────────────────────────

export type DetalheFonte = {
  filiadosAtivos: number
  vinculosAbertos: number
  vinculosTotal: number
  /** null = a contagem falhou nesta carga (timeout) — exibir "—". */
  contribuicoes: number | null
}

/**
 * Grandes indicadores da página da fonte. A contagem de contribuições varre
 * filiacao_recebe (609k linhas sem índice em fonte_pg_id) — cache 10 min.
 */
const cacheDetalhe = new Map<string, { expira: number; dados: DetalheFonte }>()

export async function estatisticasFonteDetalhe(
  id: string
): Promise<DetalheFonte> {
  const cacheado = cacheDetalhe.get(id)
  if (cacheado && cacheado.expira > Date.now()) return cacheado.dados

  const admin = await createAdminClient()
  const vinculos = () =>
    admin
      .from("filiacao_vinculos")
      .select("id", { count: "exact", head: true })
      .eq("fonte_pagadora_id", id)

  const [total, abertos, contribuicoes, stats] = await Promise.all([
    vinculos(),
    vinculos().is("data_desfiliacao", null).is("filiacao_data_saida", null),
    admin
      .from("filiacao_recebe")
      .select("id", { count: "exact", head: true })
      .eq("fonte_pg_id", id),
    contagemAtivosPorFonte(),
  ])
  if (total.error || abertos.error) {
    throw new Error(
      `Falha nos indicadores da fonte: ${(total.error ?? abertos.error)!.message}`
    )
  }

  const dados: DetalheFonte = {
    filiadosAtivos: stats.ativosPorFonteId.get(id) ?? 0,
    vinculosAbertos: abertos.count ?? 0,
    vinculosTotal: total.count ?? 0,
    // A varredura de 609k linhas pode estourar o statement timeout sob
    // carga — null vira "—" na tela e a falha não entra no cache.
    contribuicoes: contribuicoes.error ? null : (contribuicoes.count ?? 0),
  }
  if (dados.contribuicoes !== null) {
    cacheDetalhe.set(id, { expira: Date.now() + 10 * 60_000, dados })
  }
  return dados
}

// ── Importação em massa (CSV) ──────────────────────────────────────────────

/** Linha já validada/normalizada pela action (CPF com 11 dígitos etc). */
export type LinhaImportacao = {
  linha: number
  nome_completo: string
  cpf: string
  matricula_sindical: string | null
  sexo: string | null
  nascimento_data: string | null
  email_pessoal: string | null
  telefone_1: string | null
  cargo: string | null
  lotacao: string | null
  matricula_fonte: string | null
  data_admissao: string | null
  data_filiacao: string | null
  condicao: string | null
}

export type ResultadoImportacao = {
  totalLinhas: number
  criados: number
  vinculados: number
  ignorados: number
  erros: { linha: number; motivo: string }[]
  /**
   * CPF novo, mas o nome (e o nascimento, quando os dois têm) bate com outro
   * cadastro — possivelmente a mesma pessoa com o CPF errado ou sem CPF.
   * Não foram criados; com "criar mesmo assim", são (item 13 da revisão).
   */
  possiveisDuplicados: {
    linha: number
    nome: string
    cpf: string
    cadastros: { id: string; nome: string | null; cpf: string | null; matricula: string | null; condicao: string | null }[]
  }[]
  /** CPFs que casaram com um cadastro unido a outro: o vínculo foi para o que ficou. */
  pelaMesclagem: number
}

/**
 * Importa filiados vinculados à fonte:
 *  - CPF já cadastrado → reaproveita o registro (nada é sobrescrito) e cria
 *    o vínculo com a fonte, a menos que já exista vínculo EM ABERTO nela;
 *  - CPF novo → cria o registro de filiação (condição da planilha ou
 *    'Ativo') e o vínculo.
 */
export async function importarFiliadosDaFonte(
  fonteId: string,
  linhas: LinhaImportacao[],
  errosPrevios: { linha: number; motivo: string }[],
  opcoes: { criarPossiveisDuplicados?: boolean } = {}
): Promise<ResultadoImportacao> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const erros = [...errosPrevios]

  // CPF repetido dentro da própria planilha
  const vistos = new Map<string, number>()
  const validas: LinhaImportacao[] = []
  for (const l of linhas) {
    const primeira = vistos.get(l.cpf)
    if (primeira !== undefined) {
      erros.push({
        linha: l.linha,
        motivo: `CPF repetido na planilha (mesmo da linha ${primeira})`,
      })
      continue
    }
    vistos.set(l.cpf, l.linha)
    validas.push(l)
  }

  // Registros já existentes por CPF (revisão da Filiação, item 13): em
  // QUALQUER grafia do CPF (com máscara, sem o zero à esquerda), como o resto
  // do sistema; cadastro excluído não recebe vínculo — o unido a outro numa
  // mesclagem leva ao que ficou; havendo mais de um vivo, o Ativo, senão o
  // mais recente.
  type Achado = {
    id: string
    cpf: string | null
    filiacao_condicao: string | null
    filiacao_excluida: boolean | null
    mesclado_em_id: string | null
    created_at: string | null
  }
  const chaveCpf = (c: string | null | undefined) => cpfConfiavel(c ?? "") ?? (c ?? "").replace(/\D/g, "")
  const achadosPorCpf = new Map<string, Achado[]>()
  const grafias = [...new Set(validas.flatMap((l) => grafiasDoCpf(l.cpf)))]
  for (let de = 0; de < grafias.length; de += 300) {
    const { data, error } = await admin
      .from("filiacoes")
      .select("id, cpf, filiacao_condicao, filiacao_excluida, mesclado_em_id, created_at")
      .eq("emp_proprietaria_id", empId)
      .in("cpf", grafias.slice(de, de + 300))
    if (error) throw new Error(`Falha ao conferir CPFs: ${mensagemErro(error)}`)
    for (const f of (data ?? []) as Achado[]) {
      const k = chaveCpf(f.cpf)
      achadosPorCpf.set(k, [...(achadosPorCpf.get(k) ?? []), f])
    }
  }
  // Destino de mesclagem dos excluídos (um salto; a mesclagem aponta o que ficou).
  const destinos = [
    ...new Set(
      [...achadosPorCpf.values()].flat().filter((f) => f.filiacao_excluida && f.mesclado_em_id).map((f) => f.mesclado_em_id!)
    ),
  ]
  const vivoPorId = new Map<string, string>()
  for (let de = 0; de < destinos.length; de += 200) {
    const { data } = await admin
      .from("filiacoes")
      .select("id")
      .eq("emp_proprietaria_id", empId)
      .in("id", destinos.slice(de, de + 200))
      .not("filiacao_excluida", "is", true)
    for (const f of data ?? []) vivoPorId.set(String(f.id), String(f.id))
  }
  const existentesPorCpf = new Map<string, string>()
  let pelaMesclagem = 0
  for (const l of validas) {
    const achados = achadosPorCpf.get(chaveCpf(l.cpf)) ?? []
    const vivos = achados
      .filter((f) => !f.filiacao_excluida)
      .sort(
        (a, b) =>
          Number(b.filiacao_condicao === "Ativo") - Number(a.filiacao_condicao === "Ativo") ||
          String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""))
      )
    if (vivos[0]) {
      existentesPorCpf.set(l.cpf, vivos[0].id)
      continue
    }
    const destino = achados.map((f) => (f.mesclado_em_id ? vivoPorId.get(f.mesclado_em_id) : undefined)).find(Boolean)
    if (destino) {
      existentesPorCpf.set(l.cpf, destino)
      pelaMesclagem++
    }
  }

  // Dos existentes, quem já tem vínculo EM ABERTO nesta fonte
  const idsExistentes = [...existentesPorCpf.values()]
  const jaVinculados = new Set<string>()
  for (let de = 0; de < idsExistentes.length; de += 200) {
    const { data, error } = await admin
      .from("filiacao_vinculos")
      .select("filiado_id")
      .eq("fonte_pagadora_id", fonteId)
      .in("filiado_id", idsExistentes.slice(de, de + 200))
      .is("data_desfiliacao", null)
      .is("filiacao_data_saida", null)
    if (error) throw new Error(`Falha ao conferir vínculos: ${mensagemErro(error)}`)
    for (const v of data ?? []) jaVinculados.add(v.filiado_id)
  }

  // CPF novo cujo NOME bate com outro cadastro vivo — com o mesmo nascimento
  // (quando os dois têm) ou com um cadastro sem CPF válido: possivelmente a
  // mesma pessoa. Não cria; a tela lista para conferir (ou criar mesmo assim).
  const semCadastro = validas.filter((l) => !existentesPorCpf.has(l.cpf))
  const possiveisDuplicados: ResultadoImportacao["possiveisDuplicados"] = []
  const segurar = new Set<number>()
  if (semCadastro.length > 0 && !opcoes.criarPossiveisDuplicados) {
    type Vivo = { id: string; nome_completo: string | null; cpf: string | null; nascimento_data: string | null; matricula_sindical: string | null; filiacao_condicao: string | null }
    const todos = await lerEmLotes<Vivo>((de, ate) =>
      admin
        .from("filiacoes")
        .select("id, nome_completo, cpf, nascimento_data, matricula_sindical, filiacao_condicao")
        .eq("emp_proprietaria_id", empId)
        .not("filiacao_excluida", "is", true)
        .order("id")
        .range(de, ate)
    )
    const porNome = new Map<string, Vivo[]>()
    for (const f of todos) {
      const k = chaveNome(f.nome_completo)
      if (k.includes(" ")) porNome.set(k, [...(porNome.get(k) ?? []), f])
    }
    for (const l of semCadastro) {
      const candidatos = (porNome.get(chaveNome(l.nome_completo)) ?? []).filter((f) => {
        const cpfDele = (f.cpf ?? "").replace(/\D/g, "")
        if (!cpfDele || !validarCpf(cpfDele)) return true
        return Boolean(l.nascimento_data && f.nascimento_data && f.nascimento_data.slice(0, 10) === l.nascimento_data)
      })
      if (candidatos.length === 0) continue
      segurar.add(l.linha)
      possiveisDuplicados.push({
        linha: l.linha,
        nome: l.nome_completo,
        cpf: l.cpf,
        cadastros: candidatos.slice(0, 3).map((f) => ({
          id: f.id,
          nome: f.nome_completo,
          cpf: f.cpf,
          matricula: f.matricula_sindical,
          condicao: f.filiacao_condicao,
        })),
      })
    }
  }

  // Matrícula sindical dos registros novos: a da planilha, se ninguém usa;
  // em branco, a próxima livre. Repetida (no banco ou na planilha) é erro da linha.
  const novasBrutas = semCadastro.filter((l) => !segurar.has(l.linha))
  const usadas = novasBrutas.length ? await matriculasEmUso() : new Set<string>()
  // As menores livres, uma por cadastro novo (a numeração é sequencial).
  const livres = novasBrutas.length ? await matriculasLivres(novasBrutas.length + 50) : []
  const novas: LinhaImportacao[] = []
  for (const l of novasBrutas) {
    const informada = normalizarMatricula(l.matricula_sindical)
    if (informada && (usadas.has(informada) || informada.length > 7)) {
      erros.push({
        linha: l.linha,
        motivo: informada.length > 7
          ? `Matrícula sindical ${informada} tem dígitos demais`
          : `Matrícula sindical ${informada} já está em uso — deixe em branco para usar a próxima livre`,
      })
      continue
    }
    let matricula = informada
    if (!matricula) {
      while (livres.length && usadas.has(String(livres[0]))) livres.shift()
      matricula = String(livres.shift() ?? Math.max(0, ...[...usadas].map(Number).filter((n) => n < 10_000_000)) + 1)
    }
    usadas.add(matricula)
    novas.push({ ...l, matricula_sindical: matricula })
  }

  // Cria os registros novos (em lotes, retornando os ids)
  const idPorCpf = new Map(existentesPorCpf)
  for (let de = 0; de < novas.length; de += 300) {
    const lote = novas.slice(de, de + 300)
    const { data, error } = await admin
      .from("filiacoes")
      .insert(
        lote.map((l) => {
          const nasc = l.nascimento_data
          return {
            nome_completo: l.nome_completo,
            cpf: l.cpf,
            matricula_sindical: l.matricula_sindical,
            matricula_sindical_numero: l.matricula_sindical ? Number(l.matricula_sindical) : null,
            sexo: l.sexo,
            nascimento_data: nasc,
            nascimento_dia: nasc ? Number(nasc.slice(8, 10)) : null,
            nascimento_mes: nasc ? Number(nasc.slice(5, 7)) : null,
            email_pessoal: l.email_pessoal,
            telefone_1: l.telefone_1,
            filiacao_condicao: l.condicao ?? "Ativo",
            ...carimbosAoCriar(l.condicao ?? "Ativo", { dataFiliacao: l.data_filiacao }),
            emp_proprietaria_id: empId,
          }
        })
      )
      .select("id, cpf")
    if (error) throw new Error(`Falha ao criar filiados: ${mensagemErro(error)}`)
    for (const f of data ?? []) {
      if (f.cpf) idPorCpf.set(f.cpf, f.id)
    }
  }

  // Vínculos com a fonte (novos + existentes sem vínculo aberto nela)
  let vinculados = 0
  let ignorados = 0
  const paraVincular: LinhaImportacao[] = []
  for (const l of validas) {
    const existenteId = existentesPorCpf.get(l.cpf)
    // Linha segurada (possível duplicado) ou que falhou na matrícula: sem cadastro, sem vínculo.
    if (!existenteId && !idPorCpf.has(l.cpf)) continue
    if (existenteId && jaVinculados.has(existenteId)) {
      ignorados++
      continue
    }
    paraVincular.push(l)
    if (existenteId) vinculados++
  }
  for (let de = 0; de < paraVincular.length; de += 300) {
    const lote = paraVincular.slice(de, de + 300)
    const { error } = await admin.from("filiacao_vinculos").insert(
      lote.map((l) => ({
        filiado_id: idPorCpf.get(l.cpf)!,
        fonte_pagadora_id: fonteId,
        cargo: l.cargo,
        lotacao: l.lotacao,
        matricula: l.matricula_fonte,
        data_entrada_admissao: l.data_admissao,
        data_filiacao: l.data_filiacao,
        emp_proprietaria_id: empId,
      }))
    )
    if (error) throw new Error(`Falha ao criar vínculos: ${mensagemErro(error)}`)
  }

  invalidarCacheFontes()
  cacheDetalhe.delete(fonteId)

  return {
    totalLinhas: linhas.length + errosPrevios.length,
    criados: novas.length,
    vinculados,
    ignorados,
    erros: erros.sort((a, b) => a.linha - b.linha),
    possiveisDuplicados,
    pelaMesclagem,
  }
}

export async function buscarFontePagadora(
  id: string
): Promise<FontePagadora | null> {
  const admin = await createAdminClient()
  const { data: linhas } = await lerFontes((colunas) =>
    admin.from("empresa").select(colunas).eq("id", id).limit(1)
  )
  const data = linhas[0]
  if (!data) return null
  const stats = await contagemAtivosPorFonte()
  return { ...data, filiadosAtivos: stats.ativosPorFonteId.get(data.id) ?? 0 }
}
