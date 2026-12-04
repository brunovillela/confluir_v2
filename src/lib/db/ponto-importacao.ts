import "server-only"
import { saldoRemanescente } from "@/lib/ponto-saldo"

import { createHash } from "node:crypto"

import { esquemaAusente, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { competenciaDaRemessa, saldosAnterioresPonto } from "@/lib/db/ponto-analise"
import { regrasApuracaoPonto } from "@/lib/db/ponto-config"
import { horasDaLinha, registrarMudancaHoras } from "@/lib/db/ponto-horas-historico"
import { atualizarMarcacoes } from "@/lib/db/ponto-marcacoes-gravar"
import { COLUNAS_DESFAZER, estadoParaDesfazer, guardarDesfazer } from "@/lib/db/ponto-desfazer"
import { isentosNaCompetencia } from "@/lib/db/ponto-isencoes"
import { duasCasas } from "@/lib/horas"
import { lerCartaoPdf } from "@/lib/db/ponto-cartao-ia"
import { guardarPartes, separarPorFuncionario, textoDasPaginas } from "@/lib/db/pdf-por-funcionario"
import { apurarMes, type Apuracao, type LeituraCartao, type RegrasApuracao } from "@/lib/ponto-apuracao"
import { mesclarLeitura, type MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import { feriadosPorPessoa } from "@/lib/db/feriados"
import { afastamentosDoPeriodo } from "@/lib/db/uso-fora-expediente"
import { leituraComAfastamentos } from "@/lib/ponto-afastamentos"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * IMPORTAÇÃO DE RELATÓRIO DE PONTO (29/10/2026).
 *
 * Um PDF do relógio (global, parcial ou de um funcionário só) é dividido por
 * funcionário pelo TEXTO de cada página (CPF, ou o nome do cadastro), sem IA.
 * Depois a IA lê as batidas de cada um e o código apura as horas com as
 * regras da entidade (lib/ponto-apuracao). Nada vai para a remessa antes de o
 * gestor conferir e aplicar.
 */

export type SituacaoItem = "pendente" | "lido" | "erro" | "aplicado" | "descartado"

export type ItemImportacao = {
  id: string
  paginas: number[]
  nomeLido: string | null
  cpfLido: string | null
  funcionarioId: string | null
  funcionarioNome: string | null
  arquivo: string
  situacao: SituacaoItem
  leitura: LeituraCartao | null
  apuracao: Apuracao | null
  erro: string | null
  registroId: string | null
}

export type Importacao = {
  id: string
  remessaId: string
  /** PDF original (bucket pessoal). */
  arquivo: string
  nomeArquivo: string | null
  paginas: number
  periodoInicio: string | null
  periodoFim: string | null
  criadoEm: string
  criadoPor: string | null
  itens: ItemImportacao[]
}

const PERIODO = /(\d{2})\/(\d{2})\/(\d{4})\s*(?:até|a|-)\s*(\d{2})\/(\d{2})\/(\d{4})/i
const iso = (d: string, m: string, a: string) => `${a}-${m}-${d}`
const PASTA = (remessaId: string) => `ponto/${remessaId}/importacoes`

// ── 1. Receber e dividir ─────────────────────────────────────────────────────

export async function criarImportacao({
  remessaId,
  arquivo,
  usuarioId,
}: {
  remessaId: string
  arquivo: File
  usuarioId: string
}): Promise<{ id?: string; erro?: string; jaImportado?: boolean }> {
  if (arquivo.type !== "application/pdf" && !/\.pdf$/i.test(arquivo.name)) return { erro: "Envie o relatório em PDF." }
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  // O mesmo PDF na mesma remessa (04/12/2026): reabre a importação que já existe,
  // em vez de a IA ler tudo de novo. O hash vem antes: o pdf.js esvazia o buffer.
  const hash = createHash("sha256").update(bytes).digest("hex")
  {
    const admin = await createAdminClient()
    const { data: ja } = await admin
      .from("pessoal_ponto_importacoes")
      .select("id")
      .eq("emp_proprietaria_id", await tenantAtual())
      .eq("remessa_id", remessaId)
      .eq("hash", hash)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
    if (ja) return { id: String(ja.id), jaImportado: true }
  }
  const lidas = await textoDasPaginas(bytes)
  if ("erro" in lidas) return lidas
  const paginasTexto = lidas.paginas

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: remessa } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, finalizada")
    .eq("id", remessaId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!remessa) return { erro: "Remessa não encontrada." }
  if (remessa.finalizada === true) return { erro: "A remessa está finalizada — reabra para importar." }

  // Uma parte por funcionário (CPF, senão o nome do cadastro) — lib/db/pdf-por-funcionario.
  const partes = await separarPorFuncionario(paginasTexto)
  const periodo = PERIODO.exec(paginasTexto[0] ?? "")

  const id = crypto.randomUUID()
  const guardado = await guardarPartes(bytes, partes, PASTA(remessaId), id)
  if ("erro" in guardado) return guardado
  const itens = partes.map((p, i) => ({
    emp_proprietaria_id: emp,
    importacao_id: id,
    paginas: p.paginas,
    cpf_lido: p.cpf,
    nome_lido: p.nome,
    funcionario_id: p.funcionarioId,
    arquivo: guardado.caminhos[i],
  }))

  const { error } = await admin.from("pessoal_ponto_importacoes").insert({
    id,
    emp_proprietaria_id: emp,
    remessa_id: remessaId,
    arquivo: guardado.original,
    nome_arquivo: arquivo.name,
    hash,
    paginas: paginasTexto.length,
    periodo_inicio: periodo ? iso(periodo[1], periodo[2], periodo[3]) : null,
    periodo_fim: periodo ? iso(periodo[4], periodo[5], periodo[6]) : null,
    criado_por: usuarioId,
  })
  if (error) {
    return {
      erro: esquemaAusente(error)
        ? "A importação ainda não está configurada no banco (migração ponto_apuracao_importacao)."
        : `Não foi possível registrar a importação: ${mensagemErro(error)}`,
    }
  }
  const ins = await admin.from("pessoal_ponto_importacao_itens").insert(itens)
  if (ins.error) return { erro: `Não foi possível registrar os funcionários: ${mensagemErro(ins.error)}` }
  return { id }
}

// ── 2. Ler com a IA ──────────────────────────────────────────────────────────

/**
 * Apura a leitura de um espelho com o que o recálculo pelas marcações também
 * usa (04/12/2026, itens 11 e 19 da varredura): as ausências cadastradas da
 * pessoa (atestado, falta justificada, férias, emendas e abonos) e os feriados
 * dela (nacionais e os locais da sede). Antes, a importação apurava sem eles e
 * o mesmo mês dava um número pelo PDF e outro pelo recálculo. Sem funcionário
 * associado, só os feriados que valem para todos. Falha ao ler lança: quem
 * chama não grava.
 */
export async function apurarLeitura(leitura: LeituraCartao, funcionarioId: string | null, regras: RegrasApuracao): Promise<Apuracao> {
  return (await apurarLeituras([{ leitura, funcionarioId }], regras))[0]
}

/** Várias leituras de uma vez: uma leitura das ausências e dos feriados para todas as pessoas. */
async function apurarLeituras(itens: { leitura: LeituraCartao; funcionarioId: string | null }[], regras: RegrasApuracao): Promise<Apuracao[]> {
  const datas = itens.flatMap((i) => i.leitura.dias.map((d) => d.data)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
  if (!datas.length) return itens.map((i) => apurarMes(i.leitura, regras))
  const periodo = { de: datas[0], ate: datas[datas.length - 1] }
  const ids = [...new Set(itens.map((i) => i.funcionarioId).filter((f): f is string => Boolean(f)))]
  const [afast, feriados] = await Promise.all([
    ids.length ? afastamentosDoPeriodo(ids, periodo, { estrito: true }) : Promise.resolve(new Map<string, Map<string, string>>()),
    feriadosPorPessoa([...ids, ""], periodo.de, periodo.ate),
  ])
  return itens.map((i) => {
    const pessoa = i.funcionarioId ?? ""
    return apurarMes(leituraComAfastamentos(i.leitura, afast.get(pessoa)), regras, feriados.get(pessoa))
  })
}

async function lerItem(item: { id: string; arquivo: string; funcionario_id: string | null }, regras: RegrasApuracao): Promise<"lido" | "erro"> {
  const admin = await createAdminClient()
  const gravar = (campos: Record<string, unknown>) =>
    admin.from("pessoal_ponto_importacao_itens").update({ ...campos, lido_em: new Date().toISOString(), lendo_desde: null }).eq("id", item.id)
  const { data: blob } = await admin.storage.from("pessoal").download(item.arquivo)
  if (!blob) {
    await gravar({ situacao: "erro", erro: "Páginas não encontradas no armazenamento." })
    return "erro"
  }
  const { leitura, erro } = await lerCartaoPdf(new Uint8Array(await blob.arrayBuffer()))
  if (erro || !leitura) {
    await gravar({ situacao: "erro", erro: erro ?? "A IA não devolveu a leitura." })
    return "erro"
  }
  let apuracao: Apuracao
  try {
    apuracao = await apurarLeitura(leitura, item.funcionario_id, regras)
  } catch (e) {
    console.error("[ponto] importação: ausências/feriados", e)
    await gravar({ situacao: "erro", erro: "Não foi possível ler as ausências e os feriados da pessoa. Leia de novo.", leitura })
    return "erro"
  }
  await gravar({ situacao: "lido", erro: null, leitura, apuracao })
  return "lido"
}

/**
 * Lê UM lote de itens pendentes (até `paralelos`, em paralelo) e devolve
 * quantos faltam; a tela chama de novo até zerar (hooks/use-leitura-em-lotes).
 * Um lote só por chamada: vários estouravam o tempo da função (cada leitura
 * da IA leva até um minuto ou mais) e a leitura parava no meio.
 */
export async function lerItensPendentes(
  importacaoId: string,
  { paralelos = 4 }: { paralelos?: number } = {}
): Promise<{ lidos: number; erros: number; faltam: number }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const regras = await regrasApuracaoPonto({ estrito: true })
  // Reserva (04/12/2026): o item em leitura fica marcado e outra aba não o lê de
  // novo. Se a leitura cair no meio, a reserva vence em 10 minutos (cada leitura
  // leva até uns 2; a função, no máximo 5).
  const vencida = new Date(Date.now() - 10 * 60_000).toISOString()
  const livre = `lendo_desde.is.null,lendo_desde.lt.${vencida}`
  const { data } = await admin
    .from("pessoal_ponto_importacao_itens")
    .select("id, arquivo, funcionario_id")
    .eq("importacao_id", importacaoId)
    .eq("emp_proprietaria_id", emp)
    .eq("situacao", "pendente")
    .or(livre)
    .order("created_at")
    .limit(paralelos)
  const reservados: { id: string; arquivo: string; funcionario_id: string | null }[] = []
  for (const i of data ?? []) {
    const { data: ok } = await admin
      .from("pessoal_ponto_importacao_itens")
      .update({ lendo_desde: new Date().toISOString() })
      .eq("id", i.id)
      .eq("situacao", "pendente")
      .or(livre)
      .select("id")
    if (ok?.length) reservados.push({ id: String(i.id), arquivo: String(i.arquivo), funcionario_id: i.funcionario_id ? String(i.funcionario_id) : null })
  }
  const r = await Promise.all(
    reservados.map(async (i) => {
      try {
        return await lerItem(i, regras)
      } catch (e) {
        console.error("[ponto] leitura do item", e)
        await admin.from("pessoal_ponto_importacao_itens").update({ lendo_desde: null }).eq("id", i.id)
        return "erro" as const
      }
    })
  )
  const { count } = await admin
    .from("pessoal_ponto_importacao_itens")
    .select("id", { count: "exact", head: true })
    .eq("importacao_id", importacaoId)
    .eq("situacao", "pendente")
  return { lidos: r.filter((x) => x === "lido").length, erros: r.filter((x) => x === "erro").length, faltam: count ?? 0 }
}

/**
 * Reapura os itens lidos (depois de mudar as regras, cadastrar uma ausência ou
 * um feriado), sem ler de novo. Apura todos antes de gravar: falha ao ler as
 * ausências ou os feriados não deixa metade reapurada.
 */
export async function reapurarImportacao(importacaoId: string): Promise<void> {
  const admin = await createAdminClient()
  const regras = await regrasApuracaoPonto({ estrito: true })
  const { data } = await admin
    .from("pessoal_ponto_importacao_itens")
    .select("id, leitura, funcionario_id")
    .eq("importacao_id", importacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "lido")
  const lidos = (data ?? []).filter((i) => i.leitura)
  const novas = await apurarLeituras(
    lidos.map((i) => ({ leitura: i.leitura as LeituraCartao, funcionarioId: i.funcionario_id ? String(i.funcionario_id) : null })),
    regras
  )
  for (const [k, i] of lidos.entries()) await admin.from("pessoal_ponto_importacao_itens").update({ apuracao: novas[k] }).eq("id", i.id)
}

// ── 3. Conferir ──────────────────────────────────────────────────────────────

export async function obterImportacao(id: string): Promise<Importacao | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: imp, error } = await admin
    .from("pessoal_ponto_importacoes")
    .select("*")
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (error || !imp) return null
  const { data: its } = await admin
    .from("pessoal_ponto_importacao_itens")
    .select("*")
    .eq("importacao_id", id)
    .order("created_at")
    .order("id")
  const linhas = (its ?? []) as Record<string, unknown>[]
  const nomes = await nomesDosUsuarios(
    [...linhas.map((l) => texto(l.funcionario_id)), texto(imp.criado_por)].filter((v): v is string => Boolean(v))
  )
  const itens = linhas
    .map((l) => ({
      id: String(l.id),
      paginas: (l.paginas as number[]) ?? [],
      nomeLido: texto(l.nome_lido),
      cpfLido: texto(l.cpf_lido),
      funcionarioId: texto(l.funcionario_id),
      funcionarioNome: texto(l.funcionario_id) ? (nomes.get(String(l.funcionario_id)) ?? null) : null,
      arquivo: String(l.arquivo),
      situacao: l.situacao as SituacaoItem,
      leitura: (l.leitura as LeituraCartao | null) ?? null,
      apuracao: (l.apuracao as Apuracao | null) ?? null,
      erro: texto(l.erro),
      registroId: texto(l.registro_id),
    }))
    .sort((a, b) => (a.paginas[0] ?? 0) - (b.paginas[0] ?? 0))
  return {
    id: String(imp.id),
    remessaId: String(imp.remessa_id),
    arquivo: String(imp.arquivo),
    nomeArquivo: texto(imp.nome_arquivo),
    paginas: Number(imp.paginas ?? 0),
    periodoInicio: texto(imp.periodo_inicio),
    periodoFim: texto(imp.periodo_fim),
    criadoEm: String(imp.created_at),
    criadoPor: texto(imp.criado_por) ? (nomes.get(String(imp.criado_por)) ?? null) : null,
    itens,
  }
}

export async function importacoesDaRemessa(remessaId: string): Promise<{ id: string; nomeArquivo: string | null; criadoEm: string; paginas: number }[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_ponto_importacoes")
    .select("id, nome_arquivo, created_at, paginas")
    .eq("remessa_id", remessaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("created_at", { ascending: false })
  if (error) return []
  return (data ?? []).map((d) => ({ id: d.id, nomeArquivo: d.nome_arquivo, criadoEm: d.created_at, paginas: d.paginas }))
}

/** Por que um item lido não pode ir para a remessa (null = pode). */
export function bloqueioDoItem(
  item: Pick<ItemImportacao, "situacao" | "funcionarioId" | "apuracao">,
  regras: RegrasApuracao,
  isentos: Set<string>
): string | null {
  if (item.situacao === "aplicado") return "Já aplicado."
  if (item.situacao === "descartado") return "Descartado."
  if (item.situacao !== "lido" || !item.apuracao) return "Ainda não lido."
  if (!item.funcionarioId) return "Escolha o funcionário."
  if (isentos.has(item.funcionarioId)) return "Isento de registro de ponto no mês."
  if (item.apuracao.semBatidas && regras.mesSemBatidas === "alertar") return "Mês sem batidas: não é lançado (regra da entidade)."
  return null
}

export async function isentosDaRemessa(remessaId: string): Promise<Set<string>> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("nome_remessa, mes_referencia_os, ano_referencia_os")
    .eq("id", remessaId)
    .maybeSingle()
  const { inteiro } = await isentosNaCompetencia(data ? competenciaDaRemessa(data) : null)
  return new Set(inteiro.keys())
}

export async function associarFuncionario(itemId: string, funcionarioId: string | null): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  // As ausências e os feriados são da pessoa (04/12/2026): trocar o funcionário reapura o item lido.
  const { data: item } = await admin
    .from("pessoal_ponto_importacao_itens")
    .select("situacao, leitura")
    .eq("id", itemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  const campos: Record<string, unknown> = { funcionario_id: funcionarioId }
  if (item?.situacao === "lido" && item.leitura) {
    try {
      campos.apuracao = await apurarLeitura(item.leitura as LeituraCartao, funcionarioId, await regrasApuracaoPonto({ estrito: true }))
    } catch (e) {
      console.error("[ponto] importação: reapurar ao associar", e)
      return { erro: "Não foi possível ler as regras, as ausências ou os feriados da pessoa. Nada foi mudado: tente de novo." }
    }
  }
  const { error } = await admin
    .from("pessoal_ponto_importacao_itens")
    .update(campos)
    .eq("id", itemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .neq("situacao", "aplicado")
  return error ? { erro: mensagemErro(error) } : {}
}

export async function descartarItem(itemId: string, voltar = false): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_ponto_importacao_itens")
    .select("leitura")
    .eq("id", itemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  const situacao = voltar ? (data?.leitura ? "lido" : "pendente") : "descartado"
  const { error } = await admin
    .from("pessoal_ponto_importacao_itens")
    .update({ situacao })
    .eq("id", itemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .neq("situacao", "aplicado")
  return error ? { erro: mensagemErro(error) } : {}
}

// ── 4. Aplicar à remessa ─────────────────────────────────────────────────────

/**
 * Cria ou atualiza o registro de cada funcionário: horas realizadas das duas
 * faixas (apuradas), o espelho (as páginas dele) e as marcações. Saldo da
 * remessa anterior e horas pagas ficam como estão (ou vêm da remessa anterior,
 * num registro novo); o saldo remanescente é refeito.
 */
export async function aplicarItens(
  importacaoId: string,
  itemIds: string[],
  usuarioId: string
): Promise<{ aplicados: number; pulados: string[]; erro?: string; funcionarios?: { id: string; nome: string }[] }> {
  const imp = await obterImportacao(importacaoId)
  if (!imp) return { aplicados: 0, pulados: [], erro: "Importação não encontrada." }
  const admin = await createAdminClient()
  const { data: remessa } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, ordem, finalizada")
    .eq("id", imp.remessaId)
    .maybeSingle()
  if (!remessa) return { aplicados: 0, pulados: [], erro: "Remessa não encontrada." }
  if (remessa.finalizada === true) return { aplicados: 0, pulados: [], erro: "A remessa está finalizada — reabra para aplicar." }

  let lidos: [Awaited<ReturnType<typeof regrasApuracaoPonto>>, Awaited<ReturnType<typeof isentosDaRemessa>>, Awaited<ReturnType<typeof saldosAnterioresPonto>>]
  try {
    lidos = await Promise.all([
      regrasApuracaoPonto({ estrito: true }),
      isentosDaRemessa(imp.remessaId),
      saldosAnterioresPonto(imp.remessaId),
    ])
  } catch (e) {
    console.error("[ponto] importação: leitura das regras/saldos", e)
    return { aplicados: 0, pulados: [], erro: "Não foi possível ler as regras do ponto ou o saldo do mês anterior. Nada foi gravado: tente de novo." }
  }
  const [regras, isentos, saldosAnt] = lidos
  const { data: existentes } = await admin
    .from("pessoal_registro_ponto")
    // As colunas do desfazer (04/12/2026): o estado de antes fica guardado no registro.
    .select(`id, funcionario_id, ${COLUNAS_DESFAZER.join(", ")}`)
    .eq("remessa_id", imp.remessaId)
  const porFuncionario = new Map(((existentes ?? []) as unknown as Record<string, unknown>[]).map((r) => [String(r.funcionario_id), r]))

  let aplicados = 0
  const pulados: string[] = []
  // Quem foi aplicado: a tela pergunta se recalcula as remessas posteriores deles.
  const feitos: { id: string; nome: string }[] = []
  const usados = new Set<string>()
  const lote = crypto.randomUUID()
  for (const item of imp.itens.filter((i) => itemIds.includes(i.id))) {
    const nome = item.funcionarioNome ?? item.nomeLido ?? `páginas ${item.paginas.join(", ")}`
    const bloqueio = bloqueioDoItem(item, regras, isentos)
    if (bloqueio || !item.apuracao || !item.funcionarioId) {
      pulados.push(`${nome}: ${bloqueio ?? "sem apuração"}`)
      continue
    }
    if (usados.has(item.funcionarioId)) {
      pulados.push(`${nome}: aparece mais de uma vez na seleção.`)
      continue
    }
    usados.add(item.funcionarioId)
    const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
    const atual = porFuncionario.get(item.funcionarioId)
    // Vale o número que o gestor conferiu na tela (ausência ou feriado
    // cadastrado depois da leitura entra pelo "Reapurar").
    const apuracao = item.apuracao
    const real70 = duasCasas(apuracao.realizadasFaixa1Min / 60)
    const real100 = duasCasas(apuracao.realizadasFaixa2Min / 60)
    const ant70 = atual ? num(atual.saldo_remessa_anterior_70) : (saldosAnt[item.funcionarioId]?.saldo70 ?? null)
    const ant100 = atual ? num(atual.saldo_remessa_anterior_100) : (saldosAnt[item.funcionarioId]?.saldo100 ?? null)
    const pag70 = atual ? num(atual.horas_pagas_70) : null
    const pag100 = atual ? num(atual.horas_pagas_100) : null
    // Os dias ajustados à mão no registro que já existia continuam valendo.
    const lido: Parameters<typeof mesclarLeitura>[0] = {
      departamento: item.leitura?.departamento ?? null,
      carga_diaria: item.leitura?.jornada[1]?.length ? item.leitura.jornada[1].join(" ") : null,
      dias: item.leitura?.dias ?? [],
      // O quadro de horário inteiro: o recálculo pelas marcações usa.
      jornada: item.leitura?.jornada ?? [],
    }
    const marcacoes = mesclarLeitura(lido, (atual?.marcacoes ?? null) as MarcacoesEspelho | null)
    const campos = {
      horas_realizadas_70: real70,
      horas_realizadas_100: real100,
      saldo_remessa_anterior_70: ant70,
      saldo_remessa_anterior_100: ant100,
      saldo_remanescente_70: saldoRemanescente(ant70, real70, pag70),
      saldo_remanescente_100: saldoRemanescente(ant100, real100, pag100),
      arquivo: item.arquivo,
      marcacoes,
      marcacoes_erro: null,
      marcacoes_lidas_em: new Date().toISOString(),
      // Nada vai ao funcionário ao aplicar (nem o registro que já estava
      // liberado): o gestor confere e libera na remessa.
      liberado: false,
    }
    let registroId = atual ? String(atual.id) : null
    if (registroId) {
      // Trava otimista (04/12/2026): mescla sobre as marcações gravadas agora.
      const { marcacoes: _m, ...outros } = campos
      void _m
      const g = await atualizarMarcacoes(registroId, (m) => mesclarLeitura(lido, m), outros)
      if (g.erro) {
        pulados.push(`${nome}: ${g.erro}`)
        continue
      }
    } else {
      const { data: criado, error } = await admin
        .from("pessoal_registro_ponto")
        .insert({ ...campos, remessa_id: imp.remessaId, funcionario_id: item.funcionarioId, ordem: remessa.ordem })
        .select("id")
        .single()
      if (error || !criado) {
        pulados.push(`${nome}: ${mensagemErro(error)}`)
        continue
      }
      registroId = criado.id
    }
    await guardarDesfazer(String(registroId), { origem: "relatorio", lote, importacaoId, por: usuarioId, antes: estadoParaDesfazer(atual) })
    await registrarMudancaHoras({
      registroId: String(registroId),
      funcionarioId: item.funcionarioId,
      origem: "relatorio",
      motivo: `Relatório de ponto importado${imp.nomeArquivo ? ` (${imp.nomeArquivo})` : ""}`,
      antes: horasDaLinha(atual),
      depois: horasDaLinha(campos),
    })
    await admin
      .from("pessoal_ponto_importacao_itens")
      .update({ situacao: "aplicado", registro_id: registroId, aplicado_em: new Date().toISOString(), aplicado_por: usuarioId })
      .eq("id", item.id)
    aplicados++
    feitos.push({ id: item.funcionarioId, nome })
  }
  return { aplicados, pulados, funcionarios: feitos }
}
