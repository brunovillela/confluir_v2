import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { cpfConfiavel, grafiasDoCpf } from "@/lib/cpf"
import { esquemaAusente, hojeSP, lerEmLotes, lerEmLotesPorIds } from "@/lib/db/comum"
import { CONDICAO_ATIVO, filiadosAtivos } from "@/lib/db/filiacao-ativos"
import { lerRegrasInadimplencia } from "@/lib/db/filiacao-direitos"
import type { RegraInadimplencia } from "@/lib/filiacao-direitos-constantes"
import { lerMotivoSemDesconto } from "@/lib/sem-desconto"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Quem está inadimplente, segundo as regras configuradas.
 *
 * O relatório APONTA — não muda a condição de ninguém. Quem decide é uma
 * pessoa, com a lista na frente e o efeito suspensivo à mão.
 *
 * Casa por CPF, e não por `filiado_id`: a mesma pessoa tem um registro de
 * filiação por vínculo, e o pagamento pode estar pendurado em qualquer um
 * deles. Casar por id daria falso inadimplente.
 *
 * O que NÃO é falta da pessoa (30/11/2026) — a mesma régua no painel e no
 * portal, aplicada aqui uma vez só:
 *  - competência sem nenhum lançamento: a remessa do mês nasce vazia no dia 1
 *    e só ganha linhas quando as relações chegam; contá-la punha todo mundo em
 *    falta. A janela da regra pula essas competências;
 *  - competência igual ou anterior ao início da filiação (o recém-filiado não
 *    estava nas relações de antes de se filiar) — `corteDoInicio`;
 *  - competência em que a EMPRESA do vínculo da pessoa não mandou relação:
 *    a falta é da empresa, não dela. Fica apontada à parte
 *    (`empresaSemRelacao`) e não conta para a regra.
 * Linha na relação conta como presente mesmo com valor zero: a empresa listar
 * a pessoa sem desconto costuma ter motivo (afastamento, licença).
 */

const VALIDADE_CACHE_MS = 10 * 60 * 1000

export type Inadimplente = {
  cpf: string
  /** Cadastro de onde vem o nome mostrado (o primeiro ativo, por id, com nome): o link da tela. */
  cadastroId: string | null
  nome: string | null
  matricula: string | null
  tipo: string
  faltas: number
  /** As remessas não pagas, da mais recente para trás. */
  remessasEmFalta: string[]
  ultimoPagamento: string | null
  suspenso: boolean
  /** Empresas (fontes) dos vínculos em aberto da pessoa. */
  empresas: { id: string; nome: string }[]
  /** Competências em que a empresa da pessoa não mandou relação (não contam como falta). */
  empresaSemRelacao: string[]
}

export type EmpresaSemRelacao = {
  empresaId: string
  nome: string
  /** Competências da janela sem relação da empresa. */
  meses: string[]
  /** Filiados ativos com vínculo nela, afetados nesses meses. */
  pessoas: number
}

/**
 * Filiado na relação da empresa SEM desconto (valor zero) nos meses mais
 * recentes. Não é falta — mas pede acompanhamento (afastamento, licença,
 * desconto suspenso por engano).
 */
export type SemDesconto = {
  cpf: string
  cadastroId: string | null
  nome: string | null
  matricula: string | null
  tipo: string
  /** Meses seguidos, do mais recente para trás, na relação com valor zero. */
  meses: string[]
  /** Último mês da janela com desconto; null = nenhum na janela. */
  ultimoComValor: string | null
  empresas: { id: string; nome: string }[]
  /** Acompanhamento registrado e em vigor (efeito suspensivo com o prefixo). */
  acompanhamento: { id: string; motivo: string; ate: string | null } | null
}

export type RelatorioInadimplencia = {
  /** Nenhuma regra ligada: a tela precisa dizer isso em vez de "ninguém". */
  configurado: boolean
  /** Todos os filiados ativos, tenham CPF ou não. */
  ativos: number
  /**
   * Ativos SEM CPF no cadastro. A remessa identifica quem pagou pelo CPF —
   * quem não tem fica fora da apuração, para sempre, sem aparecer em lista
   * nenhuma. É defeito de cadastro, e a tela precisa dizê-lo.
   */
  semCpf: number
  porTipo: {
    tipo: string
    quantidade: number
    exigirConsecutivas: boolean
    janelaRemessas: number
    remessasNaJanela: string[]
    /** Competências recentes puladas por não terem nenhum lançamento ainda. */
    competenciasVazias: string[]
    inadimplentes: number
  }[]
  lista: Inadimplente[]
  suspensos: number
  /** Empresas que não mandaram a relação em competências da janela. */
  empresasSemRelacao: EmpresaSemRelacao[]
  /** Na relação sem desconto nos meses mais recentes (aviso à parte). */
  semDesconto: SemDesconto[]
  geradoEm: string
}

/**
 * Um relatório por entidade: o mesmo processo atende vários subdomínios, e
 * um cache só devolvia a lista de uma entidade para quem abrisse a tela na
 * outra.
 */
const cache = new Map<string, { dados: RelatorioInadimplencia; expira: number }>()

/**
 * Com o tenant, descarta só o relatório dele. Sem (ticks e baixas que rodam
 * fora de uma requisição e não sabem dizer de quem é a mudança), descarta
 * todos — recalcular sai mais barato que mostrar dado velho.
 */
export function invalidarCacheInadimplencia(tenantId?: string) {
  if (tenantId) cache.delete(tenantId)
  else cache.clear()
}

async function lerLotes<T>(
  consulta: (
    de: number,
    ate: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const LOTE = 1000
  const linhas: T[] = []
  for (let de = 0; ; de += LOTE) {
    const { data, error } = await consulta(de, de + LOTE - 1)
    if (error) throw new Error(`Falha na apuração: ${mensagemErro(error)}`)
    linhas.push(...(data ?? []))
    if (!data || data.length < LOTE) break
  }
  return linhas
}

/** Rótulo humano de uma competência: "Associativa 05/2026". */
function rotuloRemessa(tipo: string, ordem: number): string {
  const texto = String(ordem)
  return `${tipo} ${texto.slice(4)}/${texto.slice(0, 4)}`
}

/** AAAAMM de um carimbo (timestamptz) no fuso de São Paulo. */
function ordemDoCarimbo(valor: unknown): number | null {
  if (typeof valor !== "string" || !valor) return null
  const t = Date.parse(valor)
  if (Number.isNaN(t)) return null
  const dia = new Date(t).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
  return Number(dia.slice(0, 4)) * 100 + Number(dia.slice(5, 7))
}

/** A competência anterior (AAAAMM). */
function ordemAnterior(ordem: number): number {
  return ordem % 100 === 1 ? (Math.floor(ordem / 100) - 1) * 100 + 12 : ordem - 1
}

type RemessaVencida = { id: string; tipo: string | null; ordem: number }

/**
 * As remessas vencidas, da mais recente para trás. A competência corrente e
 * as futuras ficam FORA: o desconto do mês só chega depois da folha, e a
 * baixa de um Pix cria a remessa da competência adiantada (cobrancas.ts).
 */
async function remessasVencidas(admin: SupabaseClient, emp: string): Promise<RemessaVencida[]> {
  const hoje = hojeSP()
  const ordemHoje = Number(hoje.slice(0, 4)) * 100 + Number(hoje.slice(5, 7))
  const linhas = await lerLotes<{ id: string; tipo: string | null; ordem: number }>((de, ate) =>
    admin
      .from("filiacao_recebe_remessa")
      .select("id, tipo, ordem")
      .eq("emp_proprietaria_id", emp)
      .not("ordem", "is", null)
      .lt("ordem", ordemHoje)
      .order("ordem", { ascending: false })
      .order("id", { ascending: true })
      .range(de, ate)
  )
  return linhas.map((r) => ({ id: String(r.id), tipo: r.tipo ?? null, ordem: Number(r.ordem) }))
}

/** Uma competência da janela: as remessas do tipo naquele mês (a da fonte e a do Pix). */
type Competencia = { ordem: number; remessaIds: string[] }
type Janela = { regra: RegraInadimplencia; competencias: Competencia[]; vazias: number[] }

/**
 * As competências que cada regra olha, da mais recente para trás: as
 * `janelaRemessas` mais recentes que JÁ TÊM lançamento. Competência vazia
 * (a remessa do mês criada antes de as relações chegarem) é pulada e
 * informada. Relatório e apuração por CPF usam esta MESMA janela.
 */
async function janelasDasRegras(
  admin: SupabaseClient,
  emp: string,
  regras: RegraInadimplencia[],
  remessas: RemessaVencida[]
): Promise<Janela[]> {
  const temLancamento = new Map<string, Promise<boolean>>()
  const checar = (ids: string[]) => {
    const chave = ids.join(",")
    let p = temLancamento.get(chave)
    if (!p) {
      p = Promise.resolve(admin.from("filiacao_recebe").select("id").in("remessa_id", ids).limit(1)).then(({ data, error }) => {
        if (error) throw new Error(`Falha na apuração: ${mensagemErro(error)}`)
        return (data?.length ?? 0) > 0
      })
      temLancamento.set(chave, p)
    }
    return p
  }
  return Promise.all(
    regras.map(async (regra) => {
      const porOrdem = new Map<number, string[]>()
      for (const r of remessas) {
        if (r.tipo !== regra.tipo) continue
        porOrdem.set(r.ordem, [...(porOrdem.get(r.ordem) ?? []), r.id])
      }
      const competencias: Competencia[] = []
      const vazias: number[] = []
      for (const [ordem, ids] of porOrdem) {
        if (competencias.length >= regra.janelaRemessas) break
        if (await checar(ids)) competencias.push({ ordem, remessaIds: ids })
        // Só as vazias MAIS RECENTES que as contadas interessam (o mês recém-criado).
        else if (competencias.length === 0) vazias.push(ordem)
      }
      return { regra, competencias, vazias }
    })
  )
}

/** Como a competência fica para a pessoa. */
type Estado = "pago" | "falta" | "empresa" | "antes"

/** A pessoa como a apuração a vê. */
type Pessoa = {
  /** Fontes dos vínculos em aberto; vazio = paga direto (Pix, boleto) ou sem vínculo. */
  fontes: Set<string>
  /** Competência até a qual (inclusive) nada é falta, por tipo; null = sem corte. */
  corte: (tipo: string) => number | null
}

function estadoDe(
  pessoa: Pessoa,
  tipo: string,
  comp: Competencia,
  pagou: boolean,
  fontesComRelacao: Set<string>
): Estado {
  if (pagou) return "pago"
  const corte = pessoa.corte(tipo)
  if (corte !== null && comp.ordem <= corte) return "antes"
  if (pessoa.fontes.size > 0 && ![...pessoa.fontes].some((f) => fontesComRelacao.has(f))) return "empresa"
  return "falta"
}

type Apuracao = {
  faltas: number
  remessas: string[]
  ultimoPagamento: string | null
  empresaSemRelacao: string[]
}

/**
 * A regra aplicada às competências de UMA pessoa (da mais recente para
 * trás). Null = não entra na lista. Na regra de faltas SEGUIDAS, um mês sem
 * relação da empresa não conta nem quebra a sequência (não se sabe se a
 * pessoa pagaria); um mês pago ou anterior à filiação quebra.
 */
function aplicarRegra(regra: RegraInadimplencia, comps: Competencia[], estados: Estado[]): Apuracao | null {
  const total = estados.filter((e) => e === "falta").length
  let atinge: boolean
  if (regra.exigirConsecutivas) {
    let seguidas = 0
    for (const e of estados) {
      if (e === "pago" || e === "antes") break
      if (e === "falta") seguidas++
    }
    atinge = seguidas >= regra.quantidade
  } else {
    atinge = total >= regra.quantidade
  }
  if (!atinge) return null
  const rotulos = (alvo: Estado) =>
    comps.filter((_, i) => estados[i] === alvo).map((c) => rotuloRemessa(regra.tipo, c.ordem))
  const remessasEmFalta = rotulos("falta")
  const idxPago = estados.findIndex((e) => e === "pago")
  return {
    faltas: regra.exigirConsecutivas ? remessasEmFalta.length : total,
    remessas: remessasEmFalta,
    ultimoPagamento: idxPago >= 0 ? rotuloRemessa(regra.tipo, comps[idxPago].ordem) : null,
    empresaSemRelacao: rotulos("empresa"),
  }
}

/** Suspensões vigentes por CPF; `null` no alvo = todos os tipos de remessa. */
function suspensoesVigentes(
  linhas: { cpf: unknown; alvo: unknown; vigencia_ate: unknown }[]
): Map<string, Set<string | null>> {
  const hoje = hojeSP()
  const porCpf = new Map<string, Set<string | null>>()
  for (const s of linhas) {
    if (s.vigencia_ate && (s.vigencia_ate as string) < hoje) continue
    const cpf = s.cpf as string
    const alvos = porCpf.get(cpf) ?? new Set()
    alvos.add((s.alvo as string | null) ?? null)
    porCpf.set(cpf, alvos)
  }
  return porCpf
}

function ordenarLista(lista: Inadimplente[]) {
  lista.sort(
    (a, b) =>
      b.faltas - a.faltas || (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR")
  )
}

/** Cadastro ativo com o que a apuração precisa: marco do início e forma. */
type CadastroAtivo = { id: string; cpf: string; marco: number | null; pix: boolean }

/**
 * Corte do início da filiação de uma pessoa, por tipo: o marco mais antigo
 * entre os cadastros ativos dela (o mais recente entre "informada à fonte" e
 * "ativada", por cadastro). Cadastro ativo sem marco (legado) = sem corte.
 * O marco é recarimbado a cada volta para "Ativo": se a pessoa pagou o tipo
 * nos 12 meses antes do marco, o corte recua para o mês anterior ao primeiro
 * desses pagamentos (a mesma régua do portal, 11/10/2026).
 */
function fabricaDeCorte(
  cadastros: CadastroAtivo[],
  pagamentos: { tipo: string; ordem: number }[]
): (tipo: string) => number | null {
  if (cadastros.length === 0 || cadastros.some((c) => c.marco === null)) return () => null
  const inicio = Math.min(...cadastros.map((c) => c.marco as number))
  const memo = new Map<string, number>()
  return (tipo) => {
    const guardado = memo.get(tipo)
    if (guardado !== undefined) return guardado
    const recentes = pagamentos.filter((p) => p.tipo === tipo && p.ordem >= inicio - 100).map((p) => p.ordem)
    const corte = recentes.length ? Math.min(inicio, ordemAnterior(Math.min(...recentes))) : inicio
    memo.set(tipo, corte)
    return corte
  }
}

/** Fontes dos vínculos em aberto, por id de cadastro. */
async function fontesAbertasDe(admin: SupabaseClient, emp: string, ids: string[]): Promise<Map<string, Set<string>>> {
  const linhas = await lerEmLotesPorIds<{ filiado_id: string; fonte_pagadora_id: string | null }>(ids, (fatia, de, ate) =>
    admin
      .from("filiacao_vinculos")
      .select("filiado_id, fonte_pagadora_id")
      .eq("emp_proprietaria_id", emp)
      .in("filiado_id", fatia)
      .is("data_desfiliacao", null)
      .is("filiacao_data_saida", null)
      .order("id")
      .range(de, ate)
  )
  const porId = new Map<string, Set<string>>()
  for (const v of linhas) {
    if (!v.fonte_pagadora_id) continue
    const s = porId.get(v.filiado_id) ?? new Set<string>()
    s.add(v.fonte_pagadora_id)
    porId.set(v.filiado_id, s)
  }
  return porId
}

/** Nomes das empresas (fontes). */
async function nomesEmpresas(admin: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  const nomes = new Map<string, string>()
  const linhas = await lerEmLotesPorIds<{ id: string; nome_fantasia: string | null; nome_razao: string | null }>(ids, (fatia, de, ate) =>
    admin.from("empresa").select("id, nome_fantasia, nome_razao").in("id", fatia).order("id").range(de, ate)
  ).catch(() => [])
  for (const e of linhas) nomes.set(String(e.id), e.nome_fantasia || e.nome_razao || "(empresa sem nome)")
  return nomes
}

/** Pagamentos (tipo e competência) de uma lista de cadastros, para o corte do início. */
async function pagamentosDosCadastros(
  admin: SupabaseClient,
  ids: string[],
  remessaPorId: Map<string, RemessaVencida>
): Promise<Map<string, { tipo: string; ordem: number }[]>> {
  const porId = new Map<string, { tipo: string; ordem: number }[]>()
  if (ids.length === 0) return porId
  const linhas = await lerEmLotesPorIds<{ filiado_id: string; remessa_id: string | null; valor: number | null }>(ids, (fatia, de, ate) =>
    admin
      .from("filiacao_recebe")
      .select("filiado_id, remessa_id, valor")
      .in("filiado_id", fatia)
      .order("filiado_id")
      .order("id")
      .range(de, ate)
  )
  for (const l of linhas) {
    const r = l.remessa_id ? remessaPorId.get(String(l.remessa_id)) : undefined
    if (!r?.tipo) continue
    porId.set(l.filiado_id, [...(porId.get(l.filiado_id) ?? []), { tipo: r.tipo, ordem: r.ordem }])
  }
  return porId
}

function marcoDe(c: { ativo_em: unknown; filiacao_informada_fonte_em: unknown }): number | null {
  const marcos = [ordemDoCarimbo(c.ativo_em), ordemDoCarimbo(c.filiacao_informada_fonte_em)].filter(
    (o): o is number => o !== null
  )
  return marcos.length ? Math.max(...marcos) : null
}

export async function relatorioInadimplencia(): Promise<RelatorioInadimplencia> {
  const emp = await tenantAtual()
  const guardado = cache.get(emp)
  if (guardado && guardado.expira > Date.now()) return guardado.dados

  const admin = await createAdminClient()

  const regras = (await lerRegrasInadimplencia()).filter((r) => r.ativo)

  // ── Quem são os ativos (a régua mora em filiacao-ativos.ts) ───────────────
  const ativos = await filiadosAtivos()
  const cpfsAtivos = new Set<string>()
  for (const f of ativos.values()) if (f.cpf) cpfsAtivos.add(f.cpf)

  const semCpf = ativos.size - cpfsAtivos.size
  const vazio: RelatorioInadimplencia = {
    configurado: regras.length > 0,
    // Mesmo sem regra a tela mostra o universo: dizer "0 filiados ativos"
    // seria informação falsa em vez de ausência de configuração.
    ativos: ativos.size,
    semCpf,
    porTipo: [],
    lista: [],
    suspensos: 0,
    empresasSemRelacao: [],
    semDesconto: [],
    geradoEm: new Date().toISOString(),
  }
  if (regras.length === 0) {
    cache.set(emp, { dados: vazio, expira: Date.now() + VALIDADE_CACHE_MS })
    return vazio
  }

  const remessas = await remessasVencidas(admin, emp)
  const remessaPorId = new Map(remessas.map((r) => [r.id, r]))
  const janelas = await janelasDasRegras(admin, emp, regras, remessas)

  // O CPF não vem nas linhas de recebimento do tenant real (a coluna está
  // nula nas 609.967) — quem identifica a pessoa ali é o `filiado_id`. Este
  // mapa cobre TODOS os cadastros, não só os ativos: uma linha de remessa
  // pode ser de quem já saiu, e ignorá-la mudaria a conta de faltas.
  const cpfPorId = new Map<string, string>()
  const idsPorCpf = new Map<string, string[]>()
  for (const f of await lerLotes<{ id: string; cpf: string }>((de, ate) =>
    admin
      .from("filiacoes")
      .select("id, cpf")
      .eq("emp_proprietaria_id", emp)
      .not("cpf", "is", null)
      .order("id", { ascending: true })
      .range(de, ate)
  )) {
    cpfPorId.set(String(f.id), f.cpf)
    idsPorCpf.set(f.cpf, [...(idsPorCpf.get(f.cpf) ?? []), String(f.id)])
  }

  // Marco do início e forma dos cadastros ativos (a mesma régua de ativo).
  const cadastrosPorCpf = new Map<string, CadastroAtivo[]>()
  for (const c of await lerLotes<{
    id: string
    cpf: string | null
    ativo_em: string | null
    filiacao_informada_fonte_em: string | null
    forma_recebimento: string | null
  }>((de, ate) =>
    admin
      .from("filiacoes")
      .select("id, cpf, ativo_em, filiacao_informada_fonte_em, forma_recebimento")
      .eq("emp_proprietaria_id", emp)
      .eq("filiacao_condicao", CONDICAO_ATIVO)
      .not("filiacao_excluida", "is", true)
      .is("anonimizada_em", null)
      .not("cpf", "is", null)
      .order("id", { ascending: true })
      .range(de, ate)
  )) {
    if (!c.cpf) continue
    const lista = cadastrosPorCpf.get(c.cpf) ?? []
    lista.push({ id: String(c.id), cpf: c.cpf, marco: marcoDe(c), pix: c.forma_recebimento === "pix" })
    cadastrosPorCpf.set(c.cpf, lista)
  }

  // Fontes dos vínculos em aberto de quem está ativo.
  const idsAtivos = [...cadastrosPorCpf.values()].flat().map((c) => c.id)
  const fontesPorId = await fontesAbertasDe(admin, emp, idsAtivos)

  // Só quem começou dentro da janela precisa do histórico para o corte.
  const maisAntiga = Math.min(
    ...janelas.flatMap((j) => j.competencias.map((c) => c.ordem)),
    Number.POSITIVE_INFINITY
  )
  const recentes = [...cadastrosPorCpf.entries()].filter(([, cads]) =>
    cads.every((c) => c.marco !== null) && Math.min(...cads.map((c) => c.marco as number)) >= maisAntiga
  )
  const pagamentosPorId = await pagamentosDosCadastros(
    admin,
    recentes.flatMap(([cpf]) => idsPorCpf.get(cpf) ?? []),
    remessaPorId
  )

  const pessoas = new Map<string, Pessoa>()
  for (const cpf of cpfsAtivos) {
    const cads = cadastrosPorCpf.get(cpf) ?? []
    // Quem paga por Pix não depende da relação da empresa.
    const fontes = new Set<string>()
    if (!cads.some((c) => c.pix)) for (const c of cads) for (const f of fontesPorId.get(c.id) ?? []) fontes.add(f)
    const pagamentos = (idsPorCpf.get(cpf) ?? []).flatMap((id) => pagamentosPorId.get(id) ?? [])
    pessoas.set(cpf, { fontes, corte: fabricaDeCorte(cads, pagamentos) })
  }

  // ── Quem pagou cada competência e que empresas mandaram relação ───────────
  type Lida = { pagantes: Set<string>; comValor: Set<string>; fontes: Set<string> }
  const leituraCompetencia = new Map<string, Promise<Lida>>()
  const lerCompetencia = (tipo: string, comp: Competencia) => {
    const chave = `${tipo}|${comp.ordem}`
    let p = leituraCompetencia.get(chave)
    if (!p) {
      p = (async () => {
        const pagantes = new Set<string>()
        const comValor = new Set<string>()
        const fontes = new Set<string>()
        for (const remessaId of comp.remessaIds) {
          const linhas = await lerLotes<{ cpf: string | null; filiado_id: string | null; fonte_pg_id: string | null; valor: number | null }>(
            (de, ate) =>
              admin
                .from("filiacao_recebe")
                .select("cpf, filiado_id, fonte_pg_id, valor")
                .eq("remessa_id", remessaId)
                // remessa_id antes de id: alinha com o índice de cobertura.
                .order("remessa_id", { ascending: true })
                .order("id", { ascending: true })
                .range(de, ate)
          )
          for (const l of linhas) {
            if (l.fonte_pg_id) fontes.add(l.fonte_pg_id)
            // O vínculo pelo id do cadastro é o que o sistema mantém; o CPF
            // gravado na linha é informativo e pode estar desatualizado.
            const cpf = (l.filiado_id ? (cpfPorId.get(l.filiado_id) ?? null) : null) ?? l.cpf ?? null
            if (!cpf) continue
            pagantes.add(cpf)
            if (l.valor === null || Number(l.valor) > 0) comValor.add(cpf)
          }
        }
        return { pagantes, comValor, fontes }
      })()
      leituraCompetencia.set(chave, p)
    }
    return p
  }

  const porTipo: RelatorioInadimplencia["porTipo"] = []
  const faltasPorCpf = new Map<string, ({ tipo: string } & Apuracao)[]>()
  // Empresa → competências sem relação e pessoas afetadas.
  const semRelacao = new Map<string, { meses: Set<string>; pessoas: Set<string> }>()
  // Na relação sem desconto, do mais recente para trás (um por pessoa e tipo).
  const zerados: { cpf: string; tipo: string; meses: string[]; ultimoComValor: string | null }[] = []

  for (const { regra, competencias, vazias } of janelas) {
    const base = {
      tipo: regra.tipo,
      quantidade: regra.quantidade,
      exigirConsecutivas: regra.exigirConsecutivas,
      janelaRemessas: regra.janelaRemessas,
      competenciasVazias: vazias.map((o) => rotuloRemessa(regra.tipo, o)),
    }
    if (competencias.length === 0) {
      porTipo.push({ ...base, remessasNaJanela: [], inadimplentes: 0 })
      continue
    }
    const lidas: Lida[] = []
    for (const c of competencias) lidas.push(await lerCompetencia(regra.tipo, c))

    let inadimplentes = 0
    for (const [cpf, pessoa] of pessoas) {
      const estados = competencias.map((c, i) => estadoDe(pessoa, regra.tipo, c, lidas[i].pagantes.has(cpf), lidas[i].fontes))
      // Empresas sem relação: anota quem foi afetado, esteja ou não na lista.
      estados.forEach((e, i) => {
        if (e !== "empresa") return
        for (const f of pessoa.fontes) {
          const s = semRelacao.get(f) ?? { meses: new Set<string>(), pessoas: new Set<string>() }
          s.meses.add(rotuloRemessa(regra.tipo, competencias[i].ordem))
          s.pessoas.add(cpf)
          semRelacao.set(f, s)
        }
      })
      // Sem desconto: meses seguidos, a partir do mais recente, em que está na
      // relação só com valor zero. Mês da empresa sem relação não quebra.
      const meses: string[] = []
      for (let i = 0; i < competencias.length; i++) {
        if (estados[i] === "empresa") continue
        if (!lidas[i].pagantes.has(cpf) || lidas[i].comValor.has(cpf)) break
        meses.push(rotuloRemessa(regra.tipo, competencias[i].ordem))
      }
      if (meses.length) {
        const iValor = competencias.findIndex((_, i) => lidas[i].comValor.has(cpf))
        zerados.push({
          cpf,
          tipo: regra.tipo,
          meses,
          ultimoComValor: iValor >= 0 ? rotuloRemessa(regra.tipo, competencias[iValor].ordem) : null,
        })
      }
      const apurado = aplicarRegra(regra, competencias, estados)
      if (!apurado) continue
      inadimplentes++
      faltasPorCpf.set(cpf, [...(faltasPorCpf.get(cpf) ?? []), { tipo: regra.tipo, ...apurado }])
    }

    porTipo.push({
      ...base,
      remessasNaJanela: competencias.map((c) => rotuloRemessa(regra.tipo, c.ordem)),
      inadimplentes,
    })
  }

  // ── Efeito suspensivo ─────────────────────────────────────────────────────
  const suspensoes = await lerEmLotes<{ id: string; cpf: string; alvo: string | null; vigencia_ate: string | null; motivo: string | null }>(
    (de, ate) =>
      admin
        .from("filiacao_suspensoes")
        .select("id, cpf, alvo, vigencia_ate, motivo")
        .eq("emp_proprietaria_id", emp)
        .eq("escopo", "inadimplencia")
        .is("revogada_em", null)
        .order("id")
        .range(de, ate)
  ).catch((e: { code?: string }) => {
    // Sem as suspensões, quem está suspenso apareceria como inadimplente.
    if (esquemaAusente(e)) return []
    throw e
  })
  const suspensosPorCpf = suspensoesVigentes(suspensoes)
  // Acompanhamento de "sem desconto" em vigor, por CPF.
  const hojeDia = hojeSP()
  const acompanhamentoPorCpf = new Map<string, { id: string; motivo: string; ate: string | null }>()
  for (const s of suspensoes) {
    const motivo = lerMotivoSemDesconto(s.motivo)
    if (motivo === null || (s.vigencia_ate && s.vigencia_ate < hojeDia)) continue
    acompanhamentoPorCpf.set(s.cpf, { id: String(s.id), motivo, ate: s.vigencia_ate })
  }
  const cpfsZerados = new Set(zerados.map((z) => z.cpf))

  // Nome e matrícula só de quem entra na lista.
  const nomePorCpf = new Map<string, { id: string; nome: string | null; matricula: string | null }>()
  for (const f of ativos.values()) {
    if (!f.cpf || (!faltasPorCpf.has(f.cpf) && !cpfsZerados.has(f.cpf))) continue
    if (!nomePorCpf.has(f.cpf) && f.nome) nomePorCpf.set(f.cpf, { id: f.id, nome: f.nome, matricula: f.matricula })
  }
  // Sem nome em nenhum cadastro ativo: o link ainda leva a um deles.
  const cadastroDoCpf = (cpf: string) => nomePorCpf.get(cpf)?.id ?? cadastrosPorCpf.get(cpf)?.[0]?.id ?? null

  const idsEmpresas = new Set<string>(semRelacao.keys())
  for (const cpf of faltasPorCpf.keys()) for (const f of pessoas.get(cpf)?.fontes ?? []) idsEmpresas.add(f)
  for (const cpf of cpfsZerados) for (const f of pessoas.get(cpf)?.fontes ?? []) idsEmpresas.add(f)
  const nomes = await nomesEmpresas(admin, [...idsEmpresas])
  const empresasDe = (cpf: string) =>
    [...(pessoas.get(cpf)?.fontes ?? [])]
      .map((id) => ({ id, nome: nomes.get(id) ?? "(empresa)" }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))

  const lista: Inadimplente[] = []
  for (const [cpf, entradas] of faltasPorCpf) {
    const alvos = suspensosPorCpf.get(cpf)
    for (const e of entradas) {
      lista.push({
        cpf,
        cadastroId: cadastroDoCpf(cpf),
        nome: nomePorCpf.get(cpf)?.nome ?? null,
        matricula: nomePorCpf.get(cpf)?.matricula ?? null,
        tipo: e.tipo,
        faltas: e.faltas,
        remessasEmFalta: e.remessas,
        ultimoPagamento: e.ultimoPagamento,
        suspenso: Boolean(alvos && (alvos.has(null) || alvos.has(e.tipo))),
        empresas: empresasDe(cpf),
        empresaSemRelacao: e.empresaSemRelacao,
      })
    }
  }
  ordenarLista(lista)

  const empresasSemRelacao: EmpresaSemRelacao[] = [...semRelacao.entries()]
    .map(([empresaId, s]) => ({
      empresaId,
      nome: nomes.get(empresaId) ?? "(empresa)",
      meses: [...s.meses],
      pessoas: s.pessoas.size,
    }))
    .sort((a, b) => b.pessoas - a.pessoas || a.nome.localeCompare(b.nome, "pt-BR"))

  const semDesconto: SemDesconto[] = zerados
    .map((z) => ({
      ...z,
      cadastroId: cadastroDoCpf(z.cpf),
      nome: nomePorCpf.get(z.cpf)?.nome ?? null,
      matricula: nomePorCpf.get(z.cpf)?.matricula ?? null,
      empresas: empresasDe(z.cpf),
      acompanhamento: acompanhamentoPorCpf.get(z.cpf) ?? null,
    }))
    .sort((a, b) => b.meses.length - a.meses.length || (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR"))

  const dados: RelatorioInadimplencia = {
    configurado: true,
    ativos: ativos.size,
    semCpf,
    porTipo,
    lista,
    suspensos: lista.filter((l) => l.suspenso).length,
    empresasSemRelacao,
    semDesconto,
    geradoEm: new Date().toISOString(),
  }
  cache.set(emp, { dados, expira: Date.now() + VALIDADE_CACHE_MS })
  return dados
}

// ── Uma pessoa só (portal) ───────────────────────────────────────────────────

export type InadimplenciaDoCpf = {
  /** Há regra ligada; sem ela ninguém está "em atraso" (e a tela diz isso). */
  configurado: boolean
  /** As regras ligadas — a tela diz quantas faltas cada uma tolera. */
  regras: RegraInadimplencia[]
  /** Um item por tipo de remessa em que a pessoa atinge a regra. Vazio = em dia. */
  itens: Inadimplente[]
}

/**
 * A apuração do relatório para UMA pessoa. "Minha contribuição" precisa de
 * um sim/não sobre um CPF; varrer a entidade inteira a cada abertura do
 * portal era caro.
 *
 * O veredito é o mesmo de `relatorioInadimplencia().lista` filtrada pelas
 * grafias do CPF: mesma régua de ativo, a mesma janela (`janelasDasRegras`),
 * o mesmo casamento linha → CPF, os mesmos cortes (início da filiação,
 * empresa sem relação), a mesma regra (`aplicarRegra`) e as mesmas
 * suspensões. Só lê os registros da pessoa.
 *
 * Erro de leitura LANÇA: quem chama não pode transformar "não deu para
 * apurar" em "em dia".
 */
export async function inadimplenciaDoCpf(
  cpfBruto: string,
  opcoes: { regras?: RegraInadimplencia[] } = {}
): Promise<InadimplenciaDoCpf> {
  const regras = (opcoes.regras ?? (await lerRegrasInadimplencia())).filter((r) => r.ativo)
  if (regras.length === 0) return { configurado: false, regras: [], itens: [] }

  const cpf = cpfConfiavel(cpfBruto)
  if (!cpf) throw new Error("CPF inválido para apurar a inadimplência.")
  const grafias = grafiasDoCpf(cpf)

  const admin = await createAdminClient()
  const emp = await tenantAtual()

  // TODOS os cadastros com o CPF, inclusive excluídos: o relatório credita a
  // linha ao CPF do cadastro do `filiado_id`, seja qual for a situação dele.
  const { data: cadastros, error: eCad } = await admin
    .from("filiacoes")
    .select(
      "id, cpf, nome_completo, matricula_sindical, filiacao_condicao, filiacao_excluida, anonimizada_em, ativo_em, filiacao_informada_fonte_em, forma_recebimento"
    )
    .eq("emp_proprietaria_id", emp)
    .in("cpf", grafias)
    .order("id", { ascending: true })
  if (eCad) throw new Error(`Falha ao ler o cadastro: ${eCad.message}`)

  const cpfDoCadastro = new Map<string, string>()
  const idsPorGrafia = new Map<string, string[]>()
  // Grafia → nome e matrícula, como o relatório: o primeiro ativo (por id) com nome.
  const ativos = new Map<string, { id: string; nome: string | null; matricula: string | null }>()
  const ativosPorGrafia = new Map<string, CadastroAtivo[]>()
  for (const c of cadastros ?? []) {
    const grafia = c.cpf as string
    cpfDoCadastro.set(String(c.id), grafia)
    idsPorGrafia.set(grafia, [...(idsPorGrafia.get(grafia) ?? []), String(c.id)])
    // A régua de filiacao-ativos.ts: condição Ativo, fora dos excluídos e dos anonimizados.
    const ativo =
      c.filiacao_condicao === CONDICAO_ATIVO && c.filiacao_excluida !== true && c.anonimizada_em === null
    if (!ativo) continue
    ativosPorGrafia.set(grafia, [
      ...(ativosPorGrafia.get(grafia) ?? []),
      { id: String(c.id), cpf: grafia, marco: marcoDe(c), pix: c.forma_recebimento === "pix" },
    ])
    const nome = (c.nome_completo as string | null) ?? null
    const atual = ativos.get(grafia)
    if (!atual) ativos.set(grafia, { id: String(c.id), nome: nome || null, matricula: nome ? ((c.matricula_sindical as string | null) ?? null) : null })
    else if (!atual.nome && nome) ativos.set(grafia, { id: String(c.id), nome, matricula: (c.matricula_sindical as string | null) ?? null })
  }
  // Quem não é ativo não entra no relatório.
  if (ativos.size === 0) return { configurado: true, regras, itens: [] }

  const remessas = await remessasVencidas(admin, emp)
  const remessaPorId = new Map(remessas.map((r) => [r.id, r]))
  const janelas = await janelasDasRegras(admin, emp, regras, remessas)
  const idsJanela = [...new Set(janelas.flatMap((j) => j.competencias.flatMap((c) => c.remessaIds)))]

  // As linhas que podem ser desta pessoa: as dos cadastros dela e as que
  // trazem o CPF dela. São poucas: SEM `order` (com ele o planejador
  // percorria a tabela inteira pela chave e estourava o tempo sob carga).
  type Linha = { id: string; remessa_id: string; cpf: string | null; filiado_id: string | null; valor: number | null }
  const TETO = 1000
  const poucas = async (consulta: PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>) => {
    const { data, error } = await consulta
    if (error) throw new Error(`Falha na apuração: ${mensagemErro(error)}`)
    if ((data?.length ?? 0) >= TETO) throw new Error("Falha na apuração: linhas demais para uma pessoa.")
    return (data ?? []) as Linha[]
  }
  const idsCadastros = [...cpfDoCadastro.keys()]
  const [porCadastro, porCpf] = idsJanela.length
    ? await Promise.all([
        poucas(
          admin
            .from("filiacao_recebe")
            .select("id, remessa_id, cpf, filiado_id, valor")
            .in("remessa_id", idsJanela)
            .in("filiado_id", idsCadastros)
            .limit(TETO)
        ),
        poucas(
          admin
            .from("filiacao_recebe")
            .select("id, remessa_id, cpf, filiado_id, valor")
            .in("remessa_id", idsJanela)
            .in("cpf", grafias)
            .limit(TETO)
        ),
      ])
    : [[], []]
  const linhas = new Map<string, Linha>()
  for (const l of [...porCadastro, ...porCpf]) linhas.set(String(l.id), l)

  // Linha com o CPF da pessoa mas `filiado_id` de outro cadastro: vale o CPF
  // daquele cadastro, se ele tiver um (mesmo mapa do relatório).
  const alheios = [
    ...new Set(
      [...linhas.values()]
        .map((l) => l.filiado_id)
        .filter((id): id is string => !!id && !cpfDoCadastro.has(id))
    ),
  ]
  const cpfAlheio = new Map<string, string>()
  if (alheios.length) {
    const { data, error } = await admin
      .from("filiacoes")
      .select("id, cpf")
      .eq("emp_proprietaria_id", emp)
      .not("cpf", "is", null)
      .in("id", alheios)
    if (error) throw new Error(`Falha ao ler cadastros: ${mensagemErro(error)}`)
    for (const f of data ?? []) cpfAlheio.set(String(f.id), f.cpf as string)
  }

  // Remessa → grafias que estão na relação (valor zero também: ver o cabeçalho).
  const pagantes = new Map<string, Set<string>>()
  for (const l of linhas.values()) {
    const doCadastro = l.filiado_id
      ? (cpfDoCadastro.get(l.filiado_id) ?? cpfAlheio.get(l.filiado_id))
      : undefined
    const cpfLinha = doCadastro !== undefined ? doCadastro : (l.cpf ?? null)
    if (!cpfLinha) continue
    const s = pagantes.get(String(l.remessa_id)) ?? new Set<string>()
    s.add(cpfLinha)
    pagantes.set(String(l.remessa_id), s)
  }

  // Empresas da pessoa e se mandaram relação em cada competência da janela.
  const idsAtivos = [...ativosPorGrafia.values()].flat().map((c) => c.id)
  const fontesPorId = await fontesAbertasDe(admin, emp, idsAtivos)
  const todasFontes = [...new Set([...fontesPorId.values()].flatMap((s) => [...s]))]
  const comRelacao = new Map<string, Set<string>>() // remessaId → fontes com relação
  await Promise.all(
    idsJanela.flatMap((remessaId) =>
      todasFontes.map(async (fonte) => {
        const { data, error } = await admin
          .from("filiacao_recebe")
          .select("id")
          .eq("remessa_id", remessaId)
          .eq("fonte_pg_id", fonte)
          .limit(1)
        if (error) throw new Error(`Falha na apuração: ${mensagemErro(error)}`)
        if (data?.length) {
          const s = comRelacao.get(remessaId) ?? new Set<string>()
          s.add(fonte)
          comRelacao.set(remessaId, s)
        }
      })
    )
  )

  const pagamentosPorId = await pagamentosDosCadastros(admin, idsCadastros, remessaPorId)
  const nomes = await nomesEmpresas(admin, todasFontes)

  const { data: suspensoes, error: eSus } = await admin
    .from("filiacao_suspensoes")
    .select("cpf, alvo, vigencia_ate")
    .eq("emp_proprietaria_id", emp)
    .eq("escopo", "inadimplencia")
    .is("revogada_em", null)
    .in("cpf", grafias)
  if (eSus) throw new Error(`Falha ao ler suspensões: ${eSus.message}`)
  const suspensosPorCpf = suspensoesVigentes(suspensoes ?? [])

  const itens: Inadimplente[] = []
  for (const [grafia, quem] of ativos) {
    const cads = ativosPorGrafia.get(grafia) ?? []
    const fontes = new Set<string>()
    if (!cads.some((c) => c.pix)) for (const c of cads) for (const f of fontesPorId.get(c.id) ?? []) fontes.add(f)
    const pagamentos = (idsPorGrafia.get(grafia) ?? []).flatMap((id) => pagamentosPorId.get(id) ?? [])
    const pessoa: Pessoa = { fontes, corte: fabricaDeCorte(cads, pagamentos) }
    const alvos = suspensosPorCpf.get(grafia)
    for (const { regra, competencias } of janelas) {
      // Sem competência na janela, o relatório não aponta ninguém neste tipo.
      if (competencias.length === 0) continue
      const estados = competencias.map((c) => {
        const pagou = c.remessaIds.some((id) => pagantes.get(id)?.has(grafia))
        const fontesComRelacao = new Set(c.remessaIds.flatMap((id) => [...(comRelacao.get(id) ?? [])]))
        return estadoDe(pessoa, regra.tipo, c, pagou, fontesComRelacao)
      })
      const apurado = aplicarRegra(regra, competencias, estados)
      if (!apurado) continue
      itens.push({
        cpf: grafia,
        cadastroId: quem.id,
        nome: quem.nome,
        matricula: quem.matricula,
        tipo: regra.tipo,
        faltas: apurado.faltas,
        remessasEmFalta: apurado.remessas,
        ultimoPagamento: apurado.ultimoPagamento,
        suspenso: Boolean(alvos && (alvos.has(null) || alvos.has(regra.tipo))),
        empresas: [...fontes].map((id) => ({ id, nome: nomes.get(id) ?? "(empresa)" })),
        empresaSemRelacao: apurado.empresaSemRelacao,
      })
    }
  }
  ordenarLista(itens)
  return { configurado: true, regras, itens }
}
