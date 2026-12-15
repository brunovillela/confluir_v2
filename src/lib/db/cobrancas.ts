import "server-only"

import { createHash } from "node:crypto"

import type { SupabaseClient } from "@supabase/supabase-js"

import { motivoSemAvisoDaCobranca, type MotivoSemAvisoDaCobranca } from "@/lib/cobrancas-aviso"
import { cpfConfiavel } from "@/lib/cpf"
import { esquemaAusente, hojeSP, lerEmLotes, texto } from "@/lib/db/comum"
import { invalidarCacheInadimplencia } from "@/lib/db/filiacao-inadimplencia"
import { avisarFiliado, type ResultadoAviso } from "@/lib/db/portal-avisos"
import { lerConfigPortal } from "@/lib/db/portal-partes"
import { invalidarCacheProntuarios } from "@/lib/db/prontuario"
import { emitirEvento } from "@/lib/db/webhooks"
import { type ContextoEmail } from "@/lib/email"
import { formatarMoeda } from "@/lib/formato"
import { gerarBrCodePix, txidValido } from "@/lib/pix-brcode"
import { createAdminClient } from "@/lib/supabase/admin"
import { invalidarCacheRemessa } from "@/lib/db/receitas"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * COBRANÇA DA CONTRIBUIÇÃO (onda 5, A3). Para quem paga por Pix
 * (`filiacoes.forma_recebimento = 'pix'`), uma cobrança por competência com
 * BR Code estático (chave da conta bancária da entidade + txid próprio). O
 * filiado vê o QR e o copia e cola no portal; a baixa vem da conciliação
 * (txid ou valor no extrato) ou da mão da equipe, e gera a linha em
 * `filiacao_recebe` numa remessa "Associativa" da competência — a mesma
 * tabela que a arrecadação e a inadimplência leem.
 *
 * Adaptador: `provedor` = 'pix-estatico' hoje; API do banco ou PSP entram
 * gravando `provedor_ref` e o QR dinâmico no mesmo registro.
 * Tabelas em supabase/filiacao-cobrancas.sql; sem elas, `disponivel: false`.
 */

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"]

export type ConfigCobranca = {
  disponivel: boolean
  valorMensal: number | null
  diaVencimento: number
  gerarAutomatico: boolean
  mensagem: string | null
}

export type Cobranca = {
  id: string
  filiacaoId: string
  cpf: string | null
  nome?: string | null
  competencia: string
  ordem: number
  valor: number
  forma: "pix" | "boleto"
  vencimento: string
  txid: string
  brcode: string | null
  situacao: "aberta" | "paga" | "cancelada"
  pagoEm: string | null
  valorPago: number | null
  lancamentoId: string | null
  /**
   * Quando o e-mail "cobrança disponível" saiu (só o sino não carimba — ver
   * gerarCobrancas). Cobranças geradas antes de 11/10/2026 podem ter o
   * carimbo só pelo sino (regra antiga).
   */
  avisadaEm: string | null
  criadaEm: string
  /** Aberta e vencida. */
  vencida: boolean
}

type Ambiente = { client?: SupabaseClient; tenantId?: string; contexto?: ContextoEmail }

async function ambiente(a: Ambiente) {
  return { client: a.client ?? (await createAdminClient()), tenantId: a.tenantId ?? (await tenantAtual()), contexto: a.contexto }
}

function montar(c: Record<string, unknown>, hoje: string): Cobranca {
  const situacao = (c.situacao as Cobranca["situacao"]) ?? "aberta"
  const vencimento = String(c.vencimento).slice(0, 10)
  return {
    id: String(c.id),
    filiacaoId: String(c.filiacao_id),
    cpf: texto(c.cpf),
    competencia: String(c.competencia),
    ordem: Number(c.ordem),
    valor: Number(c.valor),
    forma: (c.forma as Cobranca["forma"]) ?? "pix",
    vencimento,
    txid: String(c.txid),
    brcode: texto(c.brcode),
    situacao,
    pagoEm: texto(c.pago_em)?.slice(0, 10) ?? null,
    valorPago: c.valor_pago === null || c.valor_pago === undefined ? null : Number(c.valor_pago),
    lancamentoId: texto(c.lancamento_id),
    avisadaEm: texto(c.avisada_em),
    criadaEm: String(c.created_at),
    vencida: situacao === "aberta" && vencimento < hoje,
  }
}

export function competenciaAtual(): string {
  return hojeSP().slice(0, 7)
}

export function rotuloCompetencia(c: string): string {
  return `${c.slice(5, 7)}/${c.slice(0, 4)}`
}

// ── Configuração ─────────────────────────────────────────────────────────────

export async function obterConfigCobranca(amb: Ambiente = {}): Promise<ConfigCobranca> {
  const { client, tenantId } = await ambiente(amb)
  const { data, error } = await client.from("filiacao_cobranca_config").select("*").eq("emp_proprietaria_id", tenantId).maybeSingle()
  if (error) return { disponivel: !esquemaAusente(error), valorMensal: null, diaVencimento: 10, gerarAutomatico: true, mensagem: null }
  return {
    disponivel: true,
    valorMensal: data?.valor_mensal === null || data?.valor_mensal === undefined ? null : Number(data.valor_mensal),
    diaVencimento: Number(data?.dia_vencimento ?? 10),
    gerarAutomatico: data?.gerar_automatico !== false,
    mensagem: texto(data?.mensagem),
  }
}

export async function salvarConfigCobranca(c: { valorMensal: number | null; diaVencimento: number; gerarAutomatico: boolean; mensagem: string | null }): Promise<{ erro?: string }> {
  if (c.valorMensal !== null && c.valorMensal <= 0) return { erro: "O valor mensal precisa ser maior que zero." }
  if (c.diaVencimento < 1 || c.diaVencimento > 28) return { erro: "O dia de vencimento vai de 1 a 28." }
  const admin = await createAdminClient()
  const { error } = await admin.from("filiacao_cobranca_config").upsert(
    { emp_proprietaria_id: await tenantAtual(), valor_mensal: c.valorMensal, dia_vencimento: c.diaVencimento, gerar_automatico: c.gerarAutomatico, mensagem: c.mensagem, updated_at: new Date().toISOString() },
    { onConflict: "emp_proprietaria_id" }
  )
  // SQL: supabase/filiacao-cobrancas.sql.
  if (error) return { erro: esquemaAusente(error) ? "A cobrança Pix ainda não está ativada nesta instalação. Avise o suporte do Confluir." : mensagemErro(error) }
  return {}
}

/** Chave Pix, nome e cidade do recebedor: da conta bancária ativa com chave e do cadastro da entidade. */
export async function recebedorPix(amb: Ambiente = {}): Promise<{ chave: string; nome: string; cidade: string } | { erro: string }> {
  const { client, tenantId } = await ambiente(amb)
  const { data: contas } = await client.from("financeiro_contas_bancarias").select("pix_chave, titular_nome").eq("emp_proprietaria_id", tenantId).eq("ativa", true).not("pix_chave", "is", null).order("created_at").limit(1)
  const chave = texto(contas?.[0]?.pix_chave)
  if (!chave) return { erro: "Nenhuma conta bancária ativa tem chave Pix cadastrada (Financeiro → Remessas → Contas bancárias)." }
  const { data: emp } = await client.from("empresa").select("nome_fantasia, nome_razao").eq("id", tenantId).maybeSingle()
  const nome = texto(contas?.[0]?.titular_nome) ?? texto(emp?.nome_fantasia) ?? texto(emp?.nome_razao) ?? "Entidade"
  let cidade = "BRASIL"
  try {
    const { data: sede } = await client.from("empresa_sede").select("cidade").eq("emp_proprietaria_id", tenantId).order("nome").limit(1)
    cidade = texto(sede?.[0]?.cidade) ?? cidade
  } catch {
    // sem coluna/sem sede: fica "BRASIL"
  }
  return { chave, nome, cidade }
}

// ── Geração ──────────────────────────────────────────────────────────────────

function txidDe(tenantId: string, filiacaoId: string, competencia: string): string {
  const h = createHash("sha256").update(`${tenantId}|${filiacaoId}|${competencia}`).digest("hex").slice(0, 10).toUpperCase()
  return txidValido(`CF${competencia.replace("-", "")}${h}`)
}

/**
 * Gera as cobranças da competência para todo filiado ATIVO com
 * forma_recebimento = pix que ainda não tem a dela. Idempotente.
 *
 * Aviso de cada cobrança nova: sempre no sino; por e-mail conforme a
 * preferência e o cadastro. `avisadas` (e o carimbo `avisada_em`) conta só
 * quem recebeu o E-MAIL — o provedor aceitou o envio. `soNoSino` conta quem
 * ficou só com o sino (sem e-mail no cadastro, e-mail de contribuição
 * desligado ou envio recusado): quantos a secretaria talvez precise procurar,
 * e o painel não pode tratá-los como avisados.
 *
 * `semAviso` conta as geradas sem e-mail nem sino (CPF inválido ou aviso
 * descartado), e `motivoSemAviso` diz o que a Área do associado fez com o
 * aviso: Contribuição desabilitada (descartado) ou portal fora do ar (só o
 * sino). `portalForaDoAr`: o portal inteiro também fora do ar, que muda o
 * remédio quando a Contribuição está desabilitada (suspendê-la não basta).
 * Os três também saem no JSON da geração automática.
 */
export async function gerarCobrancas(competencia: string, amb: Ambiente = {}): Promise<{ geradas: number; semValor: number; jaExistiam: number; avisadas: number; soNoSino: number; semAviso: number; motivoSemAviso: MotivoSemAvisoDaCobranca | null; portalForaDoAr: boolean; erro?: string }> {
  const { client, tenantId, contexto } = await ambiente(amb)
  const vazio = { geradas: 0, semValor: 0, jaExistiam: 0, avisadas: 0, soNoSino: 0, semAviso: 0, motivoSemAviso: null as MotivoSemAvisoDaCobranca | null, portalForaDoAr: false }
  if (!/^\d{4}-\d{2}$/.test(competencia)) return { ...vazio, erro: "Competência inválida (AAAA-MM)." }
  const config = await obterConfigCobranca({ client, tenantId })
  // SQL: supabase/filiacao-cobrancas.sql.
  if (!config.disponivel) return { ...vazio, erro: "A cobrança Pix ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
  const recebedor = await recebedorPix({ client, tenantId })
  if ("erro" in recebedor) return { ...vazio, erro: recebedor.erro }

  // PostgREST corta em 1.000 linhas: filiados e cobranças já existentes são
  // lidos em lotes (senão quem passa do milésimo fica sem cobrança, e as já
  // geradas além do milésimo voltam a ser inseridas — a chave única barra,
  // mas viram erro no log e somem de jaExistiam).
  type Pessoa = { id: string; cpf: string | null; nome_completo: string | null; email_pessoal: string | null; email_corporativo: string | null; contribuicao_valor: number | null }
  let lista: Pessoa[]
  try {
    lista = await lerEmLotes<Pessoa>((de, ate) =>
      client
        .from("filiacoes")
        .select("id, cpf, nome_completo, email_pessoal, email_corporativo, contribuicao_valor")
        .eq("emp_proprietaria_id", tenantId)
        .eq("filiacao_condicao", "Ativo")
        .eq("forma_recebimento", "pix")
        .not("filiacao_excluida", "is", true)
        .is("mesclado_em", null)
        .order("id")
        .range(de, ate)
    )
  } catch (e) {
    const error = e as { code?: string; message: string }
    // SQL: supabase/filiacao-cobrancas.sql (coluna contribuicao_valor).
    return { ...vazio, erro: error.code === "42703" ? "A cobrança Pix ainda não está ativada nesta instalação. Avise o suporte do Confluir." : mensagemErro(error) }
  }
  if (lista.length === 0) return vazio

  let existentes: { filiacao_id: string }[]
  try {
    existentes = await lerEmLotes<{ filiacao_id: string }>((de, ate) =>
      client.from("filiacao_cobrancas").select("id, filiacao_id").eq("emp_proprietaria_id", tenantId).eq("competencia", competencia).order("id").range(de, ate)
    )
  } catch (e) {
    return { ...vazio, erro: `Não foi possível ler as cobranças já geradas: ${mensagemErro(e)}` }
  }
  const jaTem = new Set(existentes.map((e) => String(e.filiacao_id)))
  const [ano, mes] = competencia.split("-").map(Number)
  const vencimento = `${competencia}-${String(config.diaVencimento).padStart(2, "0")}`
  const ordem = ano * 100 + mes
  // O que a Área do associado faz com o aviso, lido uma vez com o MESMO client
  // e tenant da volta, como o avisarFiliado lê (na geração automática, o
  // tenant da requisição é o errado, A19). Só informa: a geração segue, como
  // manda o catálogo. Leitura que falha: sem motivo (na dúvida, a parte vale).
  const partes = await lerConfigPortal({ client, tenantId }).catch(() => null)
  const motivoSemAviso = motivoSemAvisoDaCobranca(
    partes ? { contribuicao: partes.partes.contribuicao.estado, portal: partes.partes.portal.estado } : null
  )
  const portalForaDoAr = partes?.partes.portal.estado === "desabilitada"
  let geradas = 0
  let semValor = 0
  let avisadas = 0
  let soNoSino = 0
  for (const p of lista) {
    const id = String(p.id)
    if (jaTem.has(id)) continue
    const valor = p.contribuicao_valor === null || p.contribuicao_valor === undefined ? config.valorMensal : Number(p.contribuicao_valor)
    if (!valor || valor <= 0) {
      semValor++
      continue
    }
    const txid = txidDe(tenantId, id, competencia)
    const brcode = gerarBrCodePix({ chave: recebedor.chave, nome: recebedor.nome, cidade: recebedor.cidade, valor, txid, descricao: `Contribuicao ${rotuloCompetencia(competencia)}` })
    const { error: e } = await client.from("filiacao_cobrancas").insert({
      emp_proprietaria_id: tenantId,
      filiacao_id: id,
      cpf: cpfConfiavel(texto(p.cpf)),
      competencia,
      ordem,
      valor,
      forma: "pix",
      vencimento,
      txid,
      brcode,
      situacao: "aberta",
    })
    if (e) {
      console.error("cobrança:", e.message)
      continue
    }
    geradas++
    const cpf = cpfConfiavel(texto(p.cpf))
    if (cpf) {
      // E-mail do próprio registro (pessoal antes do corporativo, como no
      // portal); sem ele, avisarFiliado procura nos outros registros do CPF
      // com o client/tenant desta volta — nunca o tenant da requisição.
      const aviso = await avisarFiliado(
        {
          cpf,
          nome: texto(p.nome_completo),
          email: texto(p.email_pessoal) ?? texto(p.email_corporativo),
          evento: "contribuicao",
          assunto: `Contribuição de ${rotuloCompetencia(competencia)}: Pix de ${formatarMoeda(valor)}`,
          texto: `Sua contribuição de ${rotuloCompetencia(competencia)} (${formatarMoeda(valor)}) está disponível para pagamento por Pix até ${vencimento.split("-").reverse().join("/")}. Abra Contribuição no portal para ver o QR Code.`,
          link: "/portal/contribuicao",
        },
        // A mesma leitura de cima vale para todos: o aviso não relê a configuração.
        { client, tenantId, contexto, partes }
      )
      if (aviso === "email") {
        avisadas++
        await client
          .from("filiacao_cobrancas")
          .update({ avisada_em: new Date().toISOString() })
          .eq("emp_proprietaria_id", tenantId)
          .eq("filiacao_id", id)
          .eq("competencia", competencia)
      } else if (aviso === "sino") {
        soNoSino++
      }
    }
  }
  return { geradas, semValor, jaExistiam: jaTem.size, avisadas, soNoSino, semAviso: geradas - avisadas - soNoSino, motivoSemAviso, portalForaDoAr }
}

// ── Leitura ──────────────────────────────────────────────────────────────────

export async function listarCobrancas(filtro: { competencia?: string; situacao?: string } = {}): Promise<{ disponivel: boolean; cobrancas: Cobranca[]; competencias: string[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const hoje = hojeSP()
  // PostgREST corta em 1.000 linhas: a lista (que, sem competência escolhida,
  // junta todos os meses) e as competências do seletor (uma linha por
  // cobrança) são lidas em lotes; a lista é montada de novo a cada lote.
  const comps = lerEmLotes<{ competencia: string }>((de, ate) =>
    admin.from("filiacao_cobrancas").select("competencia").eq("emp_proprietaria_id", emp).order("competencia", { ascending: false }).order("id").range(de, ate)
  )
  // Se a lista falhar antes, o erro daqui não pode ficar sem tratamento.
  comps.catch(() => undefined)
  type Linha = Record<string, unknown> & { filiacao?: unknown }
  let data: Linha[]
  try {
    data = await lerEmLotes<Linha>((de, ate) => {
      let q = admin.from("filiacao_cobrancas").select("*, filiacao:filiacao_id (nome_completo)").eq("emp_proprietaria_id", emp)
      if (filtro.competencia) q = q.eq("competencia", filtro.competencia)
      if (filtro.situacao === "vencidas") q = q.eq("situacao", "aberta").lt("vencimento", hoje)
      else if (filtro.situacao && filtro.situacao !== "todas") q = q.eq("situacao", filtro.situacao)
      return q.order("competencia", { ascending: false }).order("vencimento").order("id").range(de, ate)
    })
  } catch (e) {
    if (esquemaAusente(e as { code?: string })) return { disponivel: false, cobrancas: [], competencias: [] }
    throw new Error(`Falha ao listar as cobranças: ${mensagemErro(e)}`)
  }
  const competencias = await comps
  return {
    disponivel: true,
    cobrancas: data.map((c) => {
      const f = (Array.isArray(c.filiacao) ? c.filiacao[0] : c.filiacao) as { nome_completo?: string | null } | null
      return { ...montar(c, hoje), nome: f?.nome_completo ?? null }
    }),
    competencias: [...new Set(competencias.map((c) => String(c.competencia)))],
  }
}

export async function cobrancasDoFiliado(filiacaoIds: string[]): Promise<{ disponivel: boolean; cobrancas: Cobranca[] }> {
  if (filiacaoIds.length === 0) return { disponivel: true, cobrancas: [] }
  const admin = await createAdminClient()
  const { data, error } = await admin.from("filiacao_cobrancas").select("*").eq("emp_proprietaria_id", await tenantAtual()).in("filiacao_id", filiacaoIds).order("competencia", { ascending: false }).limit(36)
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, cobrancas: [] }
    throw new Error(`Falha ao ler as cobranças: ${mensagemErro(error)}`)
  }
  const hoje = hojeSP()
  return { disponivel: true, cobrancas: (data ?? []).map((c) => montar(c as Record<string, unknown>, hoje)) }
}

export type IndicadoresCobranca = { abertas: number; vencidas: number; valorAberto: number; pagas30d: number; valorPago30d: number }

export async function indicadoresCobranca(): Promise<IndicadoresCobranca> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const hoje = hojeSP()
  const d = new Date(`${hoje}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 30)
  const ha30 = d.toISOString().slice(0, 10)
  // PostgREST corta em 1.000 linhas: abertas e pagas lidas em lotes — as
  // quantidades e as somas saem da mesma leitura, completa.
  type Aberta = { valor: number | null; vencimento: string | null }
  type Paga = { valor_pago: number | null; valor: number | null }
  const [a, p] = await Promise.all([
    lerEmLotes<Aberta>((de, ate) => admin.from("filiacao_cobrancas").select("id, valor, vencimento").eq("emp_proprietaria_id", emp).eq("situacao", "aberta").order("id").range(de, ate)),
    lerEmLotes<Paga>((de, ate) =>
      admin.from("filiacao_cobrancas").select("id, valor_pago, valor").eq("emp_proprietaria_id", emp).eq("situacao", "paga").gte("pago_em", ha30).order("id").range(de, ate)
    ),
  ])
  return {
    abertas: a.length,
    vencidas: a.filter((x) => String(x.vencimento) < hoje).length,
    valorAberto: a.reduce((s, x) => s + Number(x.valor ?? 0), 0),
    pagas30d: p.length,
    valorPago30d: p.reduce((s, x) => s + Number(x.valor_pago ?? x.valor ?? 0), 0),
  }
}

// ── Baixa ────────────────────────────────────────────────────────────────────

async function remessaDaCompetencia(client: SupabaseClient, tenantId: string, competencia: string): Promise<string | null> {
  const [ano, mes] = competencia.split("-").map(Number)
  const ordem = ano * 100 + mes
  const { data } = await client.from("filiacao_recebe_remessa").select("id").eq("emp_proprietaria_id", tenantId).eq("tipo", "Associativa").eq("ordem", ordem).is("emp_contratante_id", null).limit(1)
  if (data?.length) return String(data[0].id)
  const { data: criada, error } = await client
    .from("filiacao_recebe_remessa")
    .insert({ emp_proprietaria_id: tenantId, ano: String(ano), mes: MESES[mes - 1], tipo: "Associativa", aberto: true, ordem })
    .select("id")
    .single()
  if (error || !criada) return null
  return String(criada.id)
}

/**
 * Dá baixa: cobrança paga + linha em `filiacao_recebe` (forma pix) na
 * remessa Associativa da competência. Idempotente para a mesma cobrança.
 * `aviso` diz como o "Contribuição recebida" chegou ao filiado ("email",
 * só "sino" ou `false`) — ausente quando a cobrança já estava paga.
 * `motivoSemAviso`, quando o e-mail não saiu: o que a Área do associado fez
 * com o aviso (como em gerarCobrancas).
 */
export async function baixarCobranca(p: {
  cobrancaId: string
  dataPagamento: string
  valorPago: number
  bancoLancamentoId?: string | null
  usuarioId?: string | null
}, amb: Ambiente = {}): Promise<{ erro?: string; lancamentoId?: string; aviso?: ResultadoAviso; motivoSemAviso?: MotivoSemAvisoDaCobranca | null }> {
  const { client, tenantId, contexto } = await ambiente(amb)
  const { data: c } = await client.from("filiacao_cobrancas").select("*").eq("id", p.cobrancaId).eq("emp_proprietaria_id", tenantId).maybeSingle()
  if (!c) return { erro: "Cobrança não encontrada." }
  if (c.situacao === "paga") return { lancamentoId: texto(c.lancamento_id) ?? undefined }
  if (c.situacao === "cancelada") return { erro: "Cobrança cancelada." }
  const remessaId = await remessaDaCompetencia(client, tenantId, String(c.competencia))
  if (!remessaId) return { erro: "Não foi possível localizar ou criar a remessa da competência." }
  const { data: filiado } = await client
    .from("filiacoes")
    .select("cpf, matricula_sindical, nome_completo, email_pessoal, email_corporativo")
    .eq("id", String(c.filiacao_id))
    .eq("emp_proprietaria_id", tenantId)
    .maybeSingle()
  // Baixa e recebimento juntos, numa transação, com a cobrança travada: dois
  // cliques ou uma falha no meio não geram mais dois lançamentos (30/11/2026).
  const { data: baixa, error } = await client.rpc("filiacao_cobranca_baixar", {
    p_emp: tenantId,
    p_cobranca: p.cobrancaId,
    p_remessa: remessaId,
    p_data: p.dataPagamento,
    p_valor: p.valorPago,
    p_banco_lancamento: p.bancoLancamentoId ?? null,
    p_cpf: cpfConfiavel(texto(filiado?.cpf)) ?? texto(c.cpf),
    p_matricula: texto(filiado?.matricula_sindical),
  })
  if (error) return { erro: `Não foi possível dar baixa: ${mensagemErro(error)}` }
  const r = (baixa ?? {}) as { erro?: string; lancamento_id?: string | null; ja_paga?: boolean }
  if (r.erro) return { erro: r.erro }
  // Outra baixa chegou antes: devolve o lançamento dela, sem avisar de novo.
  if (r.ja_paga) return { lancamentoId: r.lancamento_id ?? undefined }
  const lanc = { id: String(r.lancamento_id) }
  invalidarCacheRemessa(remessaId)
  invalidarCacheInadimplencia()
  const cpf = cpfConfiavel(texto(filiado?.cpf)) ?? cpfConfiavel(texto(c.cpf))
  let aviso: ResultadoAviso = false
  if (cpf) {
    aviso = await avisarFiliado(
      {
        cpf,
        nome: texto(filiado?.nome_completo),
        email: texto(filiado?.email_pessoal) ?? texto(filiado?.email_corporativo),
        evento: "contribuicao",
        assunto: `Contribuição de ${rotuloCompetencia(String(c.competencia))} recebida`,
        texto: `Recebemos sua contribuição de ${rotuloCompetencia(String(c.competencia))} (${formatarMoeda(p.valorPago)}). Obrigado!`,
        link: "/portal/contribuicao",
      },
      { client, tenantId, contexto }
    )
  }
  // Sem e-mail: o motivo, lido com o mesmo client e tenant do aviso. A
  // conciliação também chama esta função e lê só o erro.
  let motivoSemAviso: MotivoSemAvisoDaCobranca | null = null
  if (cpf && aviso !== "email") {
    const partes = await lerConfigPortal({ client, tenantId }).catch(() => null)
    motivoSemAviso = motivoSemAvisoDaCobranca(
      partes ? { contribuicao: partes.partes.contribuicao.estado, portal: partes.partes.portal.estado } : null
    )
  }
  void emitirEvento("cobranca.paga", { cobrancaId: p.cobrancaId, filiacaoId: String(c.filiacao_id), cpf, competencia: String(c.competencia), valor: p.valorPago, pagoEm: p.dataPagamento, lancamentoId: String(lanc.id) }, { client, tenantId })
  return { lancamentoId: String(lanc.id), aviso, motivoSemAviso }
}

/**
 * Desfaz a baixa feita à mão (02/12/2026): o recebimento sai da remessa, a
 * cobrança volta a aberta e o filiado, que tinha sido avisado do recebimento,
 * é avisado da correção. Baixa que veio do extrato se desfaz na Conciliação,
 * que solta o crédito junto.
 */
export async function desfazerBaixaCobranca(p: {
  cobrancaId: string
  motivo: string
  usuarioId: string
}): Promise<{ erro?: string }> {
  const { client, tenantId } = await ambiente({})
  const { data: c } = await client
    .from("filiacao_cobrancas")
    .select("id, filiacao_id, cpf, competencia, situacao, valor_pago, pago_em, lancamento_id, banco_lancamento_id")
    .eq("id", p.cobrancaId)
    .eq("emp_proprietaria_id", tenantId)
    .maybeSingle()
  if (!c) return { erro: "Cobrança não encontrada." }
  if (c.situacao !== "paga") return { erro: "Esta cobrança não está paga." }
  const { count, error: erroExtrato } = await client
    .from("banco_lancamentos")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", tenantId)
    .eq("cobranca_id", p.cobrancaId)
  if (erroExtrato) return { erro: `Não foi possível conferir o extrato: ${mensagemErro(erroExtrato)}` }
  if (c.banco_lancamento_id || (count ?? 0) > 0) {
    return { erro: "Esta baixa está ligada a um crédito do extrato. Desfaça em Financeiro → Conciliação bancária." }
  }

  // Só se a baixa for a mesma que se leu: dois cliques não se atropelam.
  const recebido = texto(c.lancamento_id)
  let reabrir = client
    .from("filiacao_cobrancas")
    .update({ situacao: "aberta", pago_em: null, valor_pago: null, lancamento_id: null, updated_at: new Date().toISOString() })
    .eq("id", p.cobrancaId)
    .eq("emp_proprietaria_id", tenantId)
    .eq("situacao", "paga")
    .is("banco_lancamento_id", null)
  reabrir = recebido ? reabrir.eq("lancamento_id", recebido) : reabrir.is("lancamento_id", null)
  const { data: reabertas, error } = await reabrir.select("id")
  if (error) return { erro: `Não foi possível desfazer a baixa: ${mensagemErro(error)}` }
  if (!reabertas?.length) return { erro: "A cobrança mudou enquanto a tela estava aberta. Recarregue e confira." }

  if (recebido) {
    const { data: apagados, error: erroRecebe } = await client
      .from("filiacao_recebe")
      .delete()
      .eq("id", recebido)
      .eq("emp_proprietaria_id", tenantId)
      .select("remessa_id")
    if (erroRecebe) {
      // O recebimento ficou: a cobrança volta a paga, ou o valor contaria de novo na próxima baixa.
      await client
        .from("filiacao_cobrancas")
        .update({ situacao: "paga", pago_em: c.pago_em, valor_pago: c.valor_pago, lancamento_id: recebido })
        .eq("id", p.cobrancaId)
        .eq("emp_proprietaria_id", tenantId)
      return { erro: `Não foi possível desfazer a baixa: ${mensagemErro(erroRecebe)}` }
    }
    const remessaId = texto(apagados?.[0]?.remessa_id)
    if (remessaId) invalidarCacheRemessa(remessaId)
  }
  invalidarCacheInadimplencia()

  const competencia = rotuloCompetencia(String(c.competencia))
  const valor = formatarMoeda(Number(c.valor_pago ?? 0))
  const agora = new Date().toISOString()
  const { error: erroProntuario } = await client.from("filiacao_prontuario").insert({
    filiacao_id: String(c.filiacao_id),
    data: agora,
    tipo: "Contribuição",
    descricao: `Baixa da cobrança Pix de ${competencia} (${valor}) desfeita. Motivo: ${p.motivo}`,
    diretor_funcionario_id: p.usuarioId,
    emp_proprietaria_id: tenantId,
    created_at: agora,
    modified_at: agora,
  })
  if (erroProntuario) console.error("desfazerBaixaCobranca, prontuário:", erroProntuario.message)
  invalidarCacheProntuarios()

  const { data: filiado } = await client
    .from("filiacoes")
    .select("cpf, nome_completo, email_pessoal, email_corporativo")
    .eq("id", String(c.filiacao_id))
    .eq("emp_proprietaria_id", tenantId)
    .maybeSingle()
  const cpf = cpfConfiavel(texto(filiado?.cpf)) ?? cpfConfiavel(texto(c.cpf))
  if (cpf) {
    await avisarFiliado({
      cpf,
      nome: texto(filiado?.nome_completo),
      email: texto(filiado?.email_pessoal) ?? texto(filiado?.email_corporativo),
      evento: "contribuicao",
      assunto: `Contribuição de ${competencia}: correção`,
      texto: `O recebimento da sua contribuição de ${competencia} (${valor}) foi registrado por engano e corrigido. A cobrança voltou a ficar em aberto no portal. Se você já pagou, fale com a entidade.`,
      link: "/portal/contribuicao",
    })
  }
  return {}
}

export async function cancelarCobranca(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("filiacao_cobrancas").update({ situacao: "cancelada", updated_at: new Date().toISOString() }).eq("id", id).eq("emp_proprietaria_id", await tenantAtual()).eq("situacao", "aberta")
  return error ? { erro: mensagemErro(error) } : {}
}

/** Cobranças abertas que casam com um crédito do extrato: pelo txid no histórico/documento, ou pelo valor perto do vencimento. */
export async function cobrancasCandidatas(creditos: { id: string; valor: number; data: string; descricao: string | null; documento: string | null }[]): Promise<Map<string, { porTxid: boolean; cobrancas: Cobranca[] }>> {
  const saida = new Map<string, { porTxid: boolean; cobrancas: Cobranca[] }>()
  if (creditos.length === 0) return saida
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // PostgREST corta em 1.000 linhas: todas as abertas, lidas em lotes.
  const data = await lerEmLotes<Record<string, unknown> & { filiacao?: unknown }>((de, ate) =>
    admin.from("filiacao_cobrancas").select("*, filiacao:filiacao_id (nome_completo)").eq("emp_proprietaria_id", emp).eq("situacao", "aberta").order("id").range(de, ate)
  ).catch(() => [] as (Record<string, unknown> & { filiacao?: unknown })[])
  if (!data.length) return saida
  const hoje = hojeSP()
  const abertas = data.map((c) => {
    const f = (Array.isArray(c.filiacao) ? c.filiacao[0] : c.filiacao) as { nome_completo?: string | null } | null
    return { ...montar(c as Record<string, unknown>, hoje), nome: f?.nome_completo ?? null }
  })
  for (const l of creditos) {
    const textoL = `${l.descricao ?? ""} ${l.documento ?? ""}`.toUpperCase()
    const porTxid = abertas.filter((c) => textoL.includes(c.txid.toUpperCase()))
    if (porTxid.length) {
      saida.set(l.id, { porTxid: true, cobrancas: porTxid.slice(0, 3) })
      continue
    }
    const d = new Date(`${l.data}T12:00:00Z`)
    const janela = (dias: number) => {
      const x = new Date(d)
      x.setUTCDate(x.getUTCDate() + dias)
      return x.toISOString().slice(0, 10)
    }
    const porValor = abertas.filter((c) => Math.abs(c.valor - l.valor) < 0.005 && c.vencimento >= janela(-40) && c.vencimento <= janela(10))
    if (porValor.length) saida.set(l.id, { porTxid: false, cobrancas: porValor.slice(0, 6) })
  }
  return saida
}
