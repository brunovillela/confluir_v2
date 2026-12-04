import "server-only"

import { createHash } from "node:crypto"

import { esquemaAusente, lerEmLotes, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { funcionariosDaArea } from "@/lib/db/pessoal-area"
import { competenciaDaRemessa, saldosAnterioresPonto } from "@/lib/db/ponto-analise"
import { recalcularRegistroPelasMarcacoes } from "@/lib/db/ponto-recalculo-registro"
import { atualizarMarcacoes } from "@/lib/db/ponto-marcacoes-gravar"
import { COLUNAS_DESFAZER, estadoParaDesfazer, guardarDesfazer } from "@/lib/db/ponto-desfazer"
import { feriadosPorPessoa } from "@/lib/db/feriados"
import { isentosNaCompetencia } from "@/lib/db/ponto-isencoes"
import { afastamentosDoPeriodo } from "@/lib/db/uso-fora-expediente"
import { batidasARelegar, lerAfd, montarDias, repCurto } from "@/lib/ponto-afd"
import { comAfastamentos, ocorrenciaDoAfastamento } from "@/lib/ponto-afastamentos"
import { mesclarLeitura, type MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * AFD DO RELÓGIO DE PONTO (onda do AFD — 29/11/2026): importar, ligar o PIS
 * ao funcionário e aplicar nas marcações da remessa. A leitura do arquivo é
 * de lib/ponto-afd (pura, sem IA).
 *
 * O arquivo original fica na própria tabela (conteudo) e cada batida em pessoal_ponto_batidas,
 * imutável. Aplicar monta os dias do mês de cada pessoa (batidas, férias e
 * ausências cadastradas, feriados nacionais e os locais da sede) e mescla com as marcações do
 * registro sem perder o que foi ajustado à mão; depois, se pedido, recalcula
 * as horas.
 */

async function ctx() {
  return { admin: await createAdminClient(), emp: await tenantAtual() }
}

const ultimoDia = (comp: string) => {
  const [a, m] = comp.split("-").map(Number)
  return `${comp}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`
}

async function remessaDaEntidade(remessaId: string) {
  const { admin, emp } = await ctx()
  const { data } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, nome_remessa, mes_referencia_os, ano_referencia_os, finalizada, ordem")
    .eq("id", remessaId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!data) return null
  return { id: String(data.id), nome: texto(data.nome_remessa) ?? "(sem nome)", competencia: competenciaDaRemessa(data), finalizada: data.finalizada === true, ordem: data.ordem as number | null }
}

/** Identificador (PIS/CPF) → funcionário: os ligados à mão e, para CPF, o cadastro. */
async function mapaIdentificadores(): Promise<Map<string, string>> {
  const { admin, emp } = await ctx()
  const mapa = new Map<string, string>()
  const { data } = await admin.from("pessoal_ponto_identificadores").select("identificador, funcionario_id").eq("emp_proprietaria_id", emp)
  for (const l of data ?? []) mapa.set(String(l.identificador), String(l.funcionario_id))
  const funcs = await funcionariosDaArea()
  if (funcs.length) {
    const { data: us } = await admin.from("usuarios").select("id, cpf").in("id", funcs.map((f) => f.usuarioId))
    for (const u of us ?? []) {
      const c = String(u.cpf ?? "").replace(/\D/g, "")
      if (c.length === 11 && !mapa.has(c)) mapa.set(c, String(u.id))
    }
  }
  return mapa
}

/** O arquivo tem período que cruza o mês da remessa? */
async function arquivoCobreARemessa(arquivoId: string, competencia: string | null): Promise<boolean> {
  if (!competencia) return false
  const { admin, emp } = await ctx()
  const { data } = await admin
    .from("pessoal_ponto_afd_arquivos")
    .select("id")
    .eq("emp_proprietaria_id", emp)
    .eq("id", arquivoId)
    .lte("periodo_inicio", ultimoDia(competencia))
    .gte("periodo_fim", `${competencia}-01`)
    .maybeSingle()
  return Boolean(data)
}

// ── Importar ────────────────────────────────────────────────────────────────

export async function importarAfd(
  remessaId: string,
  arquivo: File,
  usuarioId: string
): Promise<{ erro?: string; ok?: string; avisos?: string[] }> {
  const remessa = await remessaDaEntidade(remessaId)
  if (!remessa) return { erro: "Remessa não encontrada." }
  if (remessa.finalizada) return { erro: "A remessa está finalizada: reabra para importar." }
  // O envio inteiro tem de caber no limite do servidor (4 MB): a tela avisa antes (Onda 4, 04/12/2026).
  if (arquivo.size > 3.5 * 1024 * 1024) return { erro: "O arquivo passa de 3,5 MB: gere o AFD só do período da remessa (um mês tem poucos KB)." }
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  // O AFD é ASCII/Latin-1 (a razão social pode ter acento).
  const conteudo = new TextDecoder("latin1").decode(bytes)
  const leitura = lerAfd(conteudo)
  if (!leitura.layout || (!leitura.batidas.length && !leitura.semIdentificador.length)) {
    return { erro: leitura.erros[0] ?? "Não reconheci o arquivo como AFD." }
  }
  const { admin, emp } = await ctx()
  const { data: ent } = await admin.from("empresa").select("cnpj_cpf").eq("id", emp).maybeSingle()
  const cnpjEntidade = String(ent?.cnpj_cpf ?? "").replace(/\D/g, "")
  if (leitura.cnpj && cnpjEntidade && leitura.cnpj !== cnpjEntidade) {
    return { erro: `O AFD é de outro empregador (CNPJ ${leitura.cnpj}), não desta entidade.` }
  }
  const hash = createHash("sha256").update(bytes).digest("hex")
  const { data: ja } = await admin.from("pessoal_ponto_afd_arquivos").select("id, created_at, remessa_id").eq("emp_proprietaria_id", emp).eq("hash", hash).maybeSingle()
  if (ja) {
    // Vários meses num arquivo (30/11/2026): o mesmo AFD serve a todas as
    // remessas cujo mês ele cobre — não precisa (nem pode) entrar de novo.
    const ok = await arquivoCobreARemessa(String(ja.id), remessa.competencia)
    const quando = new Date(String(ja.created_at)).toLocaleDateString("pt-BR")
    return ok
      ? { ok: `Este arquivo já foi importado em ${quando} e cobre o mês desta remessa: as batidas do mês já estão aqui.` }
      : { erro: `Este arquivo já foi importado em ${quando} e não cobre o mês desta remessa.` }
  }

  const { data: arq, error } = await admin
    .from("pessoal_ponto_afd_arquivos")
    .insert({
      emp_proprietaria_id: emp,
      nome_arquivo: arquivo.name.slice(0, 200),
      hash,
      layout: leitura.layout,
      cnpj: leitura.cnpj,
      rep: leitura.rep,
      periodo_inicio: leitura.periodoInicio,
      periodo_fim: leitura.periodoFim,
      gerado_em: leitura.geradoEm,
      total_batidas: leitura.batidas.length,
      sem_identificador: leitura.semIdentificador,
      // O original fica no banco (o bucket só aceita PDF e imagem): o hash confere.
      conteudo,
      remessa_id: remessaId,
      importado_por: usuarioId,
    })
    .select("id")
    .single()
  if (error || !arq) {
    return { erro: esquemaAusente(error) ? "A importação do AFD ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados)." : `Não foi possível gravar: ${mensagemErro(error)}` }
  }
  const mapa = await mapaIdentificadores()
  const linhas = leitura.batidas.map((b) => ({
    emp_proprietaria_id: emp,
    arquivo_id: arq.id,
    identificador: b.identificador,
    tipo_identificador: b.tipoIdentificador,
    funcionario_id: mapa.get(b.identificador) ?? null,
    data: b.data,
    hora: b.hora,
    nsr: b.nsr,
    rep: leitura.rep,
  }))
  for (let i = 0; i < linhas.length; i += 500) {
    const { error: e } = await admin.from("pessoal_ponto_batidas").insert(linhas.slice(i, i + 500))
    if (e) {
      await admin.from("pessoal_ponto_afd_arquivos").delete().eq("id", arq.id)
      return { erro: `Falha ao gravar as batidas: ${mensagemErro(e)}` }
    }
  }
  const pessoas = new Set(leitura.batidas.map((b) => b.identificador)).size
  const avisos = [...leitura.erros]
  if (leitura.semIdentificador.length) avisos.push(`${leitura.semIdentificador.length} batida(s) sem PIS/CPF ficaram à parte.`)
  return { ok: `${repCurto(leitura.rep)}: ${leitura.batidas.length} batidas de ${pessoas} pessoa(s), de ${leitura.periodoInicio?.split("-").reverse().join("/") ?? "?"} a ${leitura.periodoFim?.split("-").reverse().join("/") ?? "?"}.`, avisos }
}

// ── Situação da remessa ─────────────────────────────────────────────────────

export type ArquivoAfd = {
  id: string
  nome: string | null
  rep: string | null
  layout: string
  periodoInicio: string | null
  periodoFim: string | null
  geradoEm: string | null
  totalBatidas: number
  semIdentificador: { data: string; hora: string }[]
  importadoEm: string
  aplicadoEm: string | null
  /** Importado noutra remessa (arquivo de vários meses): o nome dela. */
  importadoNaRemessa: string | null
}

export type PessoaAfd = {
  funcionarioId: string
  nome: string
  batidas: number
  diasComBatida: number
  diasImpares: number
  /** Relógios em que bateu. */
  reps: string[]
  registro: "novo" | "atualiza"
  diasAjustados: number
  /** Isento de registro de ponto no mês inteiro (04/12/2026): não entra ao aplicar. */
  isento: boolean
}

export type DesconhecidoAfd = { identificador: string; tipo: string; batidas: number; primeiro: string; ultimo: string; reps: string[] }

/** Funcionário ativo no mês sem nenhuma batida nos arquivos (quem só pediu inclusão no Secullum, por exemplo). */
export type SemBatidaAfd = {
  funcionarioId: string
  nome: string
  /** Já tem registro nesta remessa (criado à mão ou por "Criar o espelho"). */
  temRegistro: boolean
  /** Isento em parte do mês. */
  isencaoParcial: boolean
}

export type SituacaoAfd = {
  disponivel: boolean
  remessa: { id: string; nome: string; competencia: string | null; finalizada: boolean } | null
  arquivos: ArquivoAfd[]
  pessoas: PessoaAfd[]
  /** Ativos no mês, não isentos no mês inteiro, sem batida nos arquivos (01/12/2026). */
  semBatidas: SemBatidaAfd[]
  desconhecidos: DesconhecidoAfd[]
  /** Batidas dos arquivos fora do mês da remessa (não entram). */
  foraDoMes: number
}

type BatidaLinha = { identificador: string; tipo_identificador: string; funcionario_id: string | null; data: string; hora: string; rep: string | null }

/** Batidas dos arquivos entre de e ate (o arquivo pode cobrir vários meses: lê só o trecho). */
async function batidasDoPeriodo(arquivoIds: string[], de: string, ate: string): Promise<BatidaLinha[]> {
  if (!arquivoIds.length) return []
  const { admin, emp } = await ctx()
  return lerEmLotes<BatidaLinha>((i, f) =>
    admin
      .from("pessoal_ponto_batidas")
      .select("id, identificador, tipo_identificador, funcionario_id, data, hora, rep")
      .eq("emp_proprietaria_id", emp)
      .in("arquivo_id", arquivoIds)
      .gte("data", de)
      .lte("data", ate)
      .order("id")
      .range(i, f)
  )
}

const somarUmDia = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

export async function situacaoAfdDaRemessa(remessaId: string): Promise<SituacaoAfd> {
  const remessa = await remessaDaEntidade(remessaId)
  const vazio: SituacaoAfd = { disponivel: true, remessa, arquivos: [], pessoas: [], semBatidas: [], desconhecidos: [], foraDoMes: 0 }
  if (!remessa) return vazio
  const { admin, emp } = await ctx()
  // Os importados nesta remessa e os de outra que cobrem o mês dela (arquivo de vários meses).
  const campos = "id, nome_arquivo, rep, layout, periodo_inicio, periodo_fim, gerado_em, total_batidas, sem_identificador, created_at, aplicado_em, remessa_id"
  const filtro = remessa.competencia
    ? `remessa_id.eq.${remessaId},and(periodo_inicio.lte.${ultimoDia(remessa.competencia)},periodo_fim.gte.${remessa.competencia}-01)`
    : `remessa_id.eq.${remessaId}`
  const { data, error } = await admin
    .from("pessoal_ponto_afd_arquivos")
    .select(campos)
    .eq("emp_proprietaria_id", emp)
    .or(filtro)
    .order("created_at")
  if (error) return { ...vazio, disponivel: !esquemaAusente(error) }
  const arquivos: ArquivoAfd[] = (data ?? []).map((a) => ({
    id: String(a.id),
    nome: texto(a.nome_arquivo),
    rep: texto(a.rep),
    layout: String(a.layout),
    periodoInicio: texto(a.periodo_inicio),
    periodoFim: texto(a.periodo_fim),
    geradoEm: texto(a.gerado_em),
    totalBatidas: Number(a.total_batidas ?? 0),
    semIdentificador: Array.isArray(a.sem_identificador) ? (a.sem_identificador as { data: string; hora: string }[]) : [],
    importadoEm: String(a.created_at),
    // aplicado_em é do arquivo: noutra remessa, o "aplicado" seria o de lá.
    aplicadoEm: String(a.remessa_id) === remessaId ? texto(a.aplicado_em) : null,
    importadoNaRemessa: String(a.remessa_id) === remessaId ? null : String(a.remessa_id ?? ""),
  }))
  const outras = [...new Set(arquivos.map((a) => a.importadoNaRemessa).filter((x): x is string => Boolean(x)))]
  if (outras.length) {
    const { data: rs } = await admin.from("pessoal_registro_ponto_remessas").select("id, nome_remessa").eq("emp_proprietaria_id", emp).in("id", outras)
    const nomeDe = new Map((rs ?? []).map((r) => [String(r.id), texto(r.nome_remessa) ?? "outra remessa"]))
    for (const a of arquivos) if (a.importadoNaRemessa) a.importadoNaRemessa = nomeDe.get(a.importadoNaRemessa) ?? "outra remessa"
  }
  if (!remessa.competencia || !arquivos.length) return { ...vazio, arquivos }
  const doMes = await batidasDoPeriodo(arquivos.map((a) => a.id), `${remessa.competencia}-01`, ultimoDia(remessa.competencia))
  const fora = Math.max(0, arquivos.reduce((n, a) => n + a.totalBatidas, 0) - doMes.length)

  const porPessoa = new Map<string, BatidaLinha[]>()
  const desconhecidos = new Map<string, DesconhecidoAfd>()
  for (const b of doMes) {
    if (b.funcionario_id) (porPessoa.get(b.funcionario_id) ?? porPessoa.set(b.funcionario_id, []).get(b.funcionario_id)!).push(b)
    else {
      const d = desconhecidos.get(b.identificador) ?? { identificador: b.identificador, tipo: b.tipo_identificador, batidas: 0, primeiro: b.data, ultimo: b.data, reps: [] }
      d.batidas++
      if (b.data < d.primeiro) d.primeiro = b.data
      if (b.data > d.ultimo) d.ultimo = b.data
      if (b.rep && !d.reps.includes(b.rep)) d.reps.push(b.rep)
      desconhecidos.set(b.identificador, d)
    }
  }
  const ids = [...porPessoa.keys()]
  const [nomes, { data: regs }, isencoes] = await Promise.all([
    nomesDosUsuarios(ids),
    ids.length
      ? admin.from("pessoal_registro_ponto").select("funcionario_id, marcacoes").eq("remessa_id", remessaId).in("funcionario_id", ids)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    isentosNaCompetencia(remessa.competencia),
  ])
  const regDe = new Map((regs ?? []).map((r) => [String(r.funcionario_id), r.marcacoes as MarcacoesEspelho | null]))
  const pessoas: PessoaAfd[] = ids.map((f) => {
    const bs = porPessoa.get(f)!
    const porDia = new Map<string, Set<string>>()
    for (const b of bs) (porDia.get(b.data) ?? porDia.set(b.data, new Set()).get(b.data)!).add(b.hora)
    const m = regDe.get(f)
    return {
      funcionarioId: f,
      nome: nomes.get(f) ?? "(sem nome)",
      // A mesma batida em dois relógios conta uma vez.
      batidas: [...porDia.values()].reduce((n, h) => n + h.size, 0),
      diasComBatida: porDia.size,
      diasImpares: [...porDia.values()].filter((h) => h.size % 2 === 1).length,
      reps: [...new Set(bs.map((b) => b.rep).filter((x): x is string => Boolean(x)))],
      registro: regDe.has(f) ? "atualiza" : "novo",
      diasAjustados: (m?.dias ?? []).filter((d) => d.ajustado).length,
      isento: isencoes.inteiro.has(f),
    }
  })
  pessoas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  return {
    disponivel: true,
    remessa,
    arquivos,
    pessoas,
    semBatidas: await semBatidasNoMes(remessaId, remessa.competencia, new Set(ids)),
    desconhecidos: [...desconhecidos.values()].sort((a, b) => b.batidas - a.batidas),
    foraDoMes: fora,
  }
}

/** Vínculo ativo em algum dia do mês (pela admissão e demissão, não pelo "ativo hoje"). */
const ativoNoMes = (f: { admissao: string | null; demissao: string | null }, competencia: string) =>
  (!f.admissao || f.admissao <= ultimoDia(competencia)) && (!f.demissao || f.demissao >= `${competencia}-01`)

async function semBatidasNoMes(remessaId: string, competencia: string, comBatida: Set<string>): Promise<SemBatidaAfd[]> {
  const { admin } = await ctx()
  const [funcs, isencoes] = await Promise.all([funcionariosDaArea(), isentosNaCompetencia(competencia)])
  const alvo = funcs.filter((f) => ativoNoMes(f, competencia) && !comBatida.has(f.usuarioId) && !isencoes.inteiro.has(f.usuarioId))
  if (!alvo.length) return []
  const { data: regs } = await admin
    .from("pessoal_registro_ponto")
    .select("funcionario_id")
    .eq("remessa_id", remessaId)
    .in("funcionario_id", alvo.map((f) => f.usuarioId))
  const com = new Set((regs ?? []).map((r) => String(r.funcionario_id)))
  return alvo
    .map((f) => ({ funcionarioId: f.usuarioId, nome: f.nome, temRegistro: com.has(f.usuarioId), isencaoParcial: isencoes.parcial.has(f.usuarioId) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}

/** O período aplicado: o mês da remessa, cortado ao que os arquivos cobrem. */
function periodoDosArquivos(competencia: string, arquivos: ArquivoAfd[]): { de: string; ate: string } {
  const inicioMes = `${competencia}-01`
  const fimMes = ultimoDia(competencia)
  const inicios = arquivos.map((a) => a.periodoInicio).filter((x): x is string => Boolean(x))
  const fins = arquivos.map((a) => a.periodoFim).filter((x): x is string => Boolean(x))
  return {
    de: inicios.length ? [inicioMes, inicios.sort()[0]].sort()[1] : inicioMes,
    ate: fins.length ? [fimMes, fins.sort().reverse()[0]].sort()[0] : fimMes,
  }
}

/**
 * ESPELHO SEM BATIDAS (01/12/2026): quem não bateu nenhuma vez no mês (no
 * Secullum, só "Solicitado pelo funcionário" — inclusão, que não vai ao AFD)
 * não ganhava espelho e não tinha onde justificar. Cria o registro com os dias
 * do mês: feriados, férias e ausências cadastradas; o dia de trabalho fica em
 * branco (falta) e a pessoa justifica informando os horários, com aprovação.
 */
export async function criarEspelhoSemBatidas(remessaId: string, funcionarioId: string): Promise<{ erro?: string; ok?: string }> {
  const s = await situacaoAfdDaRemessa(remessaId)
  const remessa = s.remessa ? await remessaDaEntidade(remessaId) : null
  if (!remessa) return { erro: "Remessa não encontrada." }
  if (remessa.finalizada) return { erro: "A remessa está finalizada: reabra para criar o espelho." }
  if (!remessa.competencia) return { erro: "A remessa não tem mês de referência." }
  if (!s.arquivos.length) return { erro: "Importe o AFD antes." }
  const p = s.semBatidas.find((x) => x.funcionarioId === funcionarioId)
  if (!p) return { erro: "Esta pessoa tem batida no mês (aplique o AFD) ou não está ativa nele." }
  if (p.temRegistro) return { erro: `${p.nome} já tem registro nesta remessa.` }
  const f = (await funcionariosDaArea()).find((x) => x.usuarioId === funcionarioId)
  // Antes da admissão e depois da demissão não há dia a justificar.
  const per = periodoDosArquivos(remessa.competencia, s.arquivos)
  const de = f?.admissao && f.admissao > per.de ? f.admissao : per.de
  const ate = f?.demissao && f.demissao < per.ate ? f.demissao : per.ate
  if (de > ate) return { erro: "O vínculo não cobre o período dos arquivos." }
  let afastamentos: Map<string, Map<string, string>>
  let feriados: Awaited<ReturnType<typeof feriadosPorPessoa>>
  let saldosAnt: Awaited<ReturnType<typeof saldosAnterioresPonto>>
  try {
    ;[afastamentos, feriados, saldosAnt] = await Promise.all([
      afastamentosDoPeriodo([funcionarioId], { de, ate }, { estrito: true }),
      feriadosPorPessoa([funcionarioId], de, ate),
      saldosAnterioresPonto(remessaId),
    ])
  } catch (e) {
    console.error("[ponto] espelho sem batidas: leitura", e)
    return { erro: "Não foi possível ler as ausências, os feriados ou o saldo anterior. Nada foi gravado: tente de novo." }
  }
  const afast = new Map([...(afastamentos.get(funcionarioId) ?? new Map<string, string>())].map(([d, m]) => [d, ocorrenciaDoAfastamento(m)]))
  const dias = comAfastamentos(
    { departamento: null, carga_diaria: null, dias: montarDias(new Map(), { de, ate }, afast, feriados.get(funcionarioId) ?? new Map()) },
    afast
  ).dias
  const marcacoes = mesclarLeitura({ departamento: null, carga_diaria: null, jornada: [], dias }, null)
  const { admin } = await ctx()
  const { error } = await admin
    .from("pessoal_registro_ponto")
    .insert({
      remessa_id: remessaId,
      funcionario_id: funcionarioId,
      ordem: remessa.ordem,
      liberado: false,
      marcacoes,
      marcacoes_lidas_em: new Date().toISOString(),
      // O banco do mês anterior continua (04/12/2026); sem horas no mês, o saldo é o mesmo.
      saldo_remessa_anterior_70: saldosAnt[funcionarioId]?.saldo70 ?? null,
      saldo_remessa_anterior_100: saldosAnt[funcionarioId]?.saldo100 ?? null,
      saldo_remanescente_70: saldosAnt[funcionarioId]?.saldo70 ?? null,
      saldo_remanescente_100: saldosAnt[funcionarioId]?.saldo100 ?? null,
    })
  if (error) return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
  const brancos = dias.filter((d) => !d.ocorrencia && !d.marcacoes.length).length
  return {
    ok: `Espelho de ${p.nome} criado (${de.split("-").reverse().join("/")} a ${ate.split("-").reverse().join("/")}), ainda não liberado: ${brancos} dia(s) sem ocorrência — os de trabalho a pessoa justifica informando os horários.`,
  }
}

// ── Ligar PIS → funcionário ─────────────────────────────────────────────────

export async function ligarIdentificador(
  identificador: string,
  tipo: string,
  funcionarioId: string,
  usuarioId: string
): Promise<{ erro?: string; mantidas?: number }> {
  const id = identificador.replace(/\D/g, "")
  if (id.length !== 11) return { erro: "Identificador inválido." }
  const funcs = await funcionariosDaArea()
  if (!funcs.some((f) => f.usuarioId === funcionarioId)) return { erro: "Escolha um funcionário." }
  const { admin, emp } = await ctx()
  const { error } = await admin.from("pessoal_ponto_identificadores").upsert(
    { emp_proprietaria_id: emp, identificador: id, tipo: tipo === "cpf" ? "cpf" : "pis", funcionario_id: funcionarioId, criado_por: usuarioId },
    { onConflict: "emp_proprietaria_id,identificador" }
  )
  if (error) return { erro: `Não foi possível ligar: ${mensagemErro(error)}` }
  // As batidas dos meses com remessa finalizada ficam com quem estavam
  // (04/12/2026, item 22 da varredura): o espelho fechado foi montado com elas.
  // Antes, religar o PIS passava todas para a outra pessoa.
  const { data: rems, error: e1 } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("nome_remessa, mes_referencia_os, ano_referencia_os")
    .eq("emp_proprietaria_id", emp)
    .eq("finalizada", true)
  if (e1) return { erro: `Ligado, mas as batidas não foram atualizadas: ${mensagemErro(e1)}` }
  const fechados = new Set((rems ?? []).map((r) => competenciaDaRemessa(r)).filter((c): c is string => Boolean(c)))
  const batidas: { id: string; data: string; funcionario_id: string | null }[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error: e } = await admin
      .from("pessoal_ponto_batidas")
      .select("id, data, funcionario_id")
      .eq("emp_proprietaria_id", emp)
      .eq("identificador", id)
      .order("id")
      .range(i, i + 999)
    if (e) return { erro: `Ligado, mas as batidas não foram atualizadas: ${mensagemErro(e)}` }
    batidas.push(...((data ?? []) as typeof batidas))
    if (!data || data.length < 1000) break
  }
  const { mudar, mantidas } = batidasARelegar(batidas, funcionarioId, fechados)
  for (let i = 0; i < mudar.length; i += 200) {
    const { error: e2 } = await admin.from("pessoal_ponto_batidas").update({ funcionario_id: funcionarioId }).in("id", mudar.slice(i, i + 200))
    if (e2) return { erro: `Ligado, mas as batidas não foram atualizadas: ${mensagemErro(e2)}` }
  }
  return { mantidas }
}

// ── Aplicar nas marcações ───────────────────────────────────────────────────

export async function aplicarAfdNaRemessa(
  remessaId: string,
  recalcular: boolean,
  usuarioId: string | null = null
): Promise<{ erro?: string; ok?: string; avisos?: string[] }> {
  const remessa = await remessaDaEntidade(remessaId)
  if (!remessa) return { erro: "Remessa não encontrada." }
  if (remessa.finalizada) return { erro: "A remessa está finalizada: reabra para aplicar." }
  if (!remessa.competencia) return { erro: "A remessa não tem mês de referência." }
  const situacao = await situacaoAfdDaRemessa(remessaId)
  if (!situacao.arquivos.length) return { erro: "Importe o AFD antes." }
  if (!situacao.pessoas.length) return { erro: "Nenhuma batida ligada a funcionário: ligue os PIS antes." }
  const { admin } = await ctx()
  const { de, ate } = periodoDosArquivos(remessa.competencia, situacao.arquivos)
  // Até o dia seguinte: o turno que vira o último dia do mês fecha com a batida de lá.
  const doMes = await batidasDoPeriodo(situacao.arquivos.map((a) => a.id), de, somarUmDia(ate))
  const ids = situacao.pessoas.map((p) => p.funcionarioId)
  // Ausências em modo estrito (04/12/2026): sem elas, atestado e férias virariam falta.
  // O saldo anterior vai no registro novo — sem ele o banco recomeçava do zero.
  let afastamentos: Map<string, Map<string, string>>
  let feriados: Awaited<ReturnType<typeof feriadosPorPessoa>>
  let saldosAnt: Awaited<ReturnType<typeof saldosAnterioresPonto>>
  let regs: Record<string, unknown>[] | null
  try {
    const [a, f, s, r] = await Promise.all([
      afastamentosDoPeriodo(ids, { de, ate }, { estrito: true }),
      feriadosPorPessoa(ids, de, ate),
      saldosAnterioresPonto(remessaId),
      // As colunas do desfazer (04/12/2026): o estado de antes fica guardado no registro.
      admin.from("pessoal_registro_ponto").select(`id, funcionario_id, ${COLUNAS_DESFAZER.join(", ")}`).eq("remessa_id", remessaId).in("funcionario_id", ids),
    ])
    if (r.error) throw r.error
    ;[afastamentos, feriados, saldosAnt, regs] = [a, f, s, r.data as unknown as Record<string, unknown>[] | null]
  } catch (e) {
    console.error("[ponto] aplicar AFD: leitura", e)
    return { erro: "Não foi possível ler as ausências, os feriados ou os saldos anteriores. Nada foi gravado: tente de novo." }
  }
  const regDe = new Map((regs ?? []).map((r) => [String(r.funcionario_id), r]))
  const avisos: string[] = []
  let criados = 0
  let atualizados = 0
  let recalculados = 0
  const agora = new Date().toISOString()
  const lote = crypto.randomUUID()
  // Os arquivos que esta aplicação marca como aplicados pela primeira vez: só eles
  // voltam a "não aplicado" se ela for desfeita.
  const primeiraVez = situacao.arquivos.filter((x) => !x.importadoNaRemessa && !x.aplicadoEm).map((x) => x.id)
  for (const p of situacao.pessoas) {
    // Isento no mês inteiro (04/12/2026): como na importação por PDF, não entra.
    if (p.isento) {
      avisos.push(`${p.nome}: isento de registro de ponto no mês.`)
      continue
    }
    const horas = new Map<string, string[]>()
    for (const b of doMes) if (b.funcionario_id === p.funcionarioId) (horas.get(b.data) ?? horas.set(b.data, []).get(b.data)!).push(b.hora)
    // Ausências cadastradas (atestado, falta justificada, férias…) no texto que a apuração entende (01/12/2026);
    // atestado e abono também no dia com batidas (meio período).
    const afast = new Map([...(afastamentos.get(p.funcionarioId) ?? new Map<string, string>())].map(([d, m]) => [d, ocorrenciaDoAfastamento(m)]))
    const dias = comAfastamentos(
      { departamento: null, carga_diaria: null, dias: montarDias(horas, { de, ate }, afast, feriados.get(p.funcionarioId) ?? new Map()) },
      afast
    ).dias
    const atual = regDe.get(p.funcionarioId)
    const mesclar = (anterior: MarcacoesEspelho | null) =>
      mesclarLeitura(
        { departamento: anterior?.departamento ?? null, carga_diaria: anterior?.carga_diaria ?? null, jornada: anterior?.jornada ?? [], dias },
        anterior
      )
    const marcacoes = mesclar((atual?.marcacoes ?? null) as MarcacoesEspelho | null)
    let registroId: string
    if (atual) {
      // Trava otimista (04/12/2026): mescla sobre o que estiver gravado agora; um
      // ajuste do gestor feito durante o "Aplicar" não se perde.
      const g = await atualizarMarcacoes(String(atual.id), mesclar, { marcacoes_erro: null, marcacoes_lidas_em: agora })
      if (g.erro) {
        avisos.push(`${p.nome}: ${g.erro}`)
        continue
      }
      registroId = String(atual.id)
      atualizados++
    } else {
      const { data: novo, error } = await admin
        .from("pessoal_registro_ponto")
        .insert({
          remessa_id: remessaId,
          funcionario_id: p.funcionarioId,
          ordem: remessa.ordem,
          liberado: false,
          marcacoes,
          marcacoes_lidas_em: agora,
          saldo_remessa_anterior_70: saldosAnt[p.funcionarioId]?.saldo70 ?? null,
          saldo_remessa_anterior_100: saldosAnt[p.funcionarioId]?.saldo100 ?? null,
          saldo_remanescente_70: saldosAnt[p.funcionarioId]?.saldo70 ?? null,
          saldo_remanescente_100: saldosAnt[p.funcionarioId]?.saldo100 ?? null,
        })
        .select("id")
        .single()
      if (error || !novo) {
        avisos.push(`${p.nome}: ${mensagemErro(error)}`)
        continue
      }
      registroId = String(novo.id)
      criados++
    }
    if (recalcular) {
      const r = await recalcularRegistroPelasMarcacoes(registroId, true, { origem: "afd", motivo: `AFD aplicado na remessa ${remessa.nome}` })
      if (r.erro) avisos.push(`${p.nome}: horas não recalculadas — ${r.erro}`)
      else recalculados++
    }
    await guardarDesfazer(registroId, { origem: "afd", lote, arquivos: primeiraVez, por: usuarioId, antes: estadoParaDesfazer(atual) })
  }
  // Só os importados nesta remessa: o de vários meses guarda o "aplicado" da remessa em que entrou.
  const daqui = situacao.arquivos.filter((a) => !a.importadoNaRemessa).map((a) => a.id)
  if (daqui.length) await admin.from("pessoal_ponto_afd_arquivos").update({ aplicado_em: agora }).in("id", daqui)
  const partes = [`${criados} registro(s) criado(s)`, `${atualizados} atualizado(s)`]
  if (recalcular) partes.push(`${recalculados} com as horas recalculadas`)
  return { ok: `Marcações de ${de.split("-").reverse().join("/")} a ${ate.split("-").reverse().join("/")} aplicadas: ${partes.join(", ")}.`, avisos }
}

// ── Excluir arquivo não aplicado ────────────────────────────────────────────

/**
 * EXCLUIR O AFD AINDA NÃO APLICADO (04/12/2026): o arquivo da remessa errada
 * (ou com o período errado) não tinha como sair, e o mesmo arquivo não entrava
 * de novo (o hash barrava). Só o importado nesta remessa e ainda não aplicado;
 * as batidas saem junto. Depois de aplicado, o caminho é desfazer a aplicação.
 */
export async function excluirArquivoAfd(remessaId: string, arquivoId: string): Promise<{ erro?: string; ok?: string }> {
  const remessa = await remessaDaEntidade(remessaId)
  if (!remessa) return { erro: "Remessa não encontrada." }
  if (remessa.finalizada) return { erro: "A remessa está finalizada: reabra para excluir o arquivo." }
  const { admin, emp } = await ctx()
  const { data: arq } = await admin
    .from("pessoal_ponto_afd_arquivos")
    .select("id, nome_arquivo, remessa_id, aplicado_em, periodo_inicio, periodo_fim")
    .eq("id", arquivoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!arq) return { erro: "Arquivo não encontrado." }
  if (String(arq.remessa_id) !== remessaId) return { erro: "Este arquivo foi importado em outra remessa: exclua por lá." }
  if (arq.aplicado_em) return { erro: "Este arquivo já foi aplicado nas marcações: desfaça a aplicação antes." }
  // Vários meses: pode ter sido aplicado na remessa de outro mês, que não marca o "aplicado" daqui.
  const comp = remessa.competencia
  const ini = texto(arq.periodo_inicio)
  const fim = texto(arq.periodo_fim)
  if (!comp || !ini || !fim || ini < `${comp}-01` || fim > ultimoDia(comp)) {
    return { erro: "Este arquivo cobre outros meses e pode estar aplicado em outra remessa: não dá para excluir daqui." }
  }
  const { error } = await admin.from("pessoal_ponto_afd_arquivos").delete().eq("id", arquivoId).eq("emp_proprietaria_id", emp)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  return { ok: `Arquivo ${texto(arq.nome_arquivo) ?? ""} excluído, com as batidas dele.`.replace("  ", " ") }
}
