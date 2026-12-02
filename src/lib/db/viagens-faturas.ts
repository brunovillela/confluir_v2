import "server-only"

import { esquemaAusente, texto } from "@/lib/db/comum"
import { criarCompraDireta, subirPdfCompras } from "@/lib/db/compras"
import type { DetalhePagamento } from "@/lib/db/compras-pagamento"
import {
  contaDoGasto,
  listarContasDiaria,
  listarTiposDespesaDiaria,
  tiposDeViagem,
} from "@/lib/db/diarias-config"
import { rateioDaOrdem, type LinhaRateio } from "@/lib/db/ordens-rateio"
import { listarViagens, nomeDoEvento } from "@/lib/db/viagens"
import { resumoDosQuartos } from "@/lib/db/viagens-quartos"
import { descricaoDaFatura } from "@/lib/viagens-relatorio"
import { formatarData } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import type { BeneficiarioViagem, ModalPassagem, TipoItemViagem } from "@/lib/viagens-constantes"
import { mensagemErro } from "@/lib/erro-amigavel"
import { conferirQuartosDaFatura, type DivisaoQuarto, type QuartoFaturado } from "@/lib/viagens-quartos"
import type { Apontamento } from "@/lib/auditoria-confirmacao"
import type { Confirmacao } from "@/lib/db/ordens-verificacao"
import { marcarSubstituida, ordemSegueCancelada, SITUACAO_CANCELADA } from "@/lib/db/ordens-ciclo"

/**
 * Faturas das agências. Uma fatura cobre vários itens (bilhetes, diárias de
 * hotel) de várias viagens; vira UMA aquisição direta no módulo Aquisição, com a
 * ordem "Em autorização" (passa pela alçada) e o rateio por centro de custo.
 *
 * A conta de cada item vem do de-para das diárias — quadro de quem viaja ×
 * departamento que banca × tipo de gasto (Passagem/Hospedagem) — e pode ser
 * trocada na hora de faturar. A taxa da agência é rateada na proporção dos
 * itens. Ver supabase/viagens-faturas.sql.
 */

export type ItemFaturavel = {
  itemId: string
  viagemId: string
  viagemNumero: number | null
  /** Para que é a viagem: o evento ou, sem ele, o motivo (vai na descrição da compra). */
  finalidade: string | null
  beneficiarioNome: string
  beneficiarioTipo: BeneficiarioViagem
  departamentoId: string | null
  departamentoNome: string | null
  tipo: TipoItemViagem
  modal: ModalPassagem | null
  /** "Rio → Brasília · 05/10/2026" ou "Brasília · 05/10 a 07/10/2026". */
  descricao: string
  fornecedorId: string | null
  /** Agência ou hotel da reserva (para avisos da leitura da fatura). */
  fornecedorNome: string | null
  localizador: string | null
  valor: number | null
  contaSugerida: string | null
  /** Quarto dividido: entra inteiro numa fatura só. */
  quartoId: string | null
  /** Dados do item para a leitura da fatura pela IA (casar linha × item). */
  origem: string | null
  destino: string | null
  dataViagem: string | null
  cidade: string | null
  checkin: string | null
  checkout: string | null
}

function descreverItem(i: {
  tipo: TipoItemViagem
  origem: string | null
  destino: string | null
  dataViagem: string | null
  cidade: string | null
  checkin: string | null
  checkout: string | null
}): string {
  if (i.tipo === "passagem") {
    return `${i.origem} → ${i.destino}${i.dataViagem ? ` · ${formatarData(i.dataViagem)}` : ""}`
  }
  return `${i.cidade}${i.checkin && i.checkout ? ` · ${formatarData(i.checkin)} a ${formatarData(i.checkout)}` : ""}`
}

/**
 * Itens reservados que ainda não entraram em fatura. Viagem cancelada entra
 * (a reserva pode ter custo); recusada não tem reserva.
 */
export async function itensFaturaveis(): Promise<{
  disponivel: boolean
  itens: ItemFaturavel[]
}> {
  const [{ disponivel, viagens }, { contas }, { tipos }] = await Promise.all([
    listarViagens(),
    listarContasDiaria().catch(() => ({ contas: [] })),
    listarTiposDespesaDiaria().catch(() => ({ tipos: [] })),
  ])
  const deViagem = tiposDeViagem(tipos)
  const itens: ItemFaturavel[] = []
  for (const v of viagens) {
    if (v.situacao === "recusada") continue
    for (const i of v.itens) {
      if (!i.reservado || i.faturaId) continue
      const tipoId = i.tipo === "passagem" ? deViagem.passagem : deViagem.hospedagem
      itens.push({
        itemId: i.id,
        viagemId: v.id,
        viagemNumero: v.numero,
        finalidade: nomeDoEvento(v) ?? (v.motivo || null),
        beneficiarioNome: v.beneficiarioNome,
        beneficiarioTipo: v.beneficiarioTipo,
        departamentoId: v.departamentoId,
        departamentoNome: v.departamentoNome,
        tipo: i.tipo,
        modal: i.modal,
        descricao: descreverItem(i),
        fornecedorId: i.fornecedorId,
        fornecedorNome: i.fornecedorNome,
        localizador: i.localizador,
        valor: i.valor,
        contaSugerida: tipoId
          ? contaDoGasto(contas, v.beneficiarioTipo, v.departamentoId, tipoId)
          : null,
        quartoId: i.quartoId,
        origem: i.origem,
        destino: i.destino,
        dataViagem: i.dataViagem,
        cidade: i.cidade,
        checkin: i.checkin,
        checkout: i.checkout,
      })
    }
  }
  return { disponivel, itens }
}

/** Os quartos dos itens a faturar, com o total e a divisão registrados. */
export async function quartosFaturaveis(
  itens: ItemFaturavel[]
): Promise<{ id: string; valorTotal: number | null; divisao: DivisaoQuarto }[]> {
  const ids = [...new Set(itens.map((i) => i.quartoId).filter((v): v is string => !!v))]
  const resumo = await resumoDosQuartos(ids)
  return ids.map((id) => ({ id, ...(resumo.get(id) ?? { valorTotal: null, divisao: "igual" as const }) }))
}

// ── Registrar ───────────────────────────────────────────────────────────────

export type NovaFatura = {
  fornecedorId: string
  /** Pix/TED/QR Code: para onde pagar (lerDetalhePagamento). */
  detalhe?: DetalhePagamento
  numero: string
  emissao: string
  vencimento: string | null
  formaPagamento: string | null
  departamentoId: string | null
  taxas: number
  observacao: string | null
  arquivo: File
  linhas: { itemId: string; valor: number; centroCustoId: string }[]
  /** Quartos divididos marcados: o total cobrado e como foi dividido. */
  quartos: QuartoFaturado[]
  /** Alertas da auditoria da ordem que quem lança confirmou (e por quê). */
  confirmacao?: Confirmacao
}

const centavos = (v: number) => Math.round(v * 100)

/**
 * Taxa rateada na proporção dos itens, em centavos; a sobra do arredondamento
 * vai para o maior item, para a soma bater exato.
 */
function distribuirTaxa(valores: number[], taxa: number): number[] {
  const base = valores.map(centavos)
  const total = base.reduce((s, v) => s + v, 0)
  const taxaC = centavos(taxa)
  if (taxaC === 0 || total === 0) return base.map(() => 0)
  const partes = base.map((v) => Math.floor((v * taxaC) / total))
  const sobra = taxaC - partes.reduce((s, v) => s + v, 0)
  const maior = base.indexOf(Math.max(...base))
  partes[maior] += sobra
  return partes
}

export async function registrarFatura(
  nova: NovaFatura,
  usuarioId: string
): Promise<{ erro?: string; id?: string; apontamentos?: Apontamento[] }> {
  if (!nova.fornecedorId) return { erro: "Escolha a agência." }
  if (!nova.numero.trim()) return { erro: "Informe o número da fatura." }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nova.emissao)) return { erro: "Informe a data de emissão." }
  if (nova.linhas.length === 0) return { erro: "Marque os itens que a fatura cobre." }
  if (!Number.isFinite(nova.taxas) || nova.taxas < 0) return { erro: "Taxa inválida." }
  for (const l of nova.linhas) {
    if (!Number.isFinite(l.valor) || l.valor < 0) return { erro: "Todo item marcado precisa de valor maior que zero." }
    if (!l.centroCustoId) {
      return { erro: "Todo item marcado precisa de conta — defina no de-para ou escolha na linha." }
    }
  }

  const { itens } = await itensFaturaveis()
  const porId = new Map(itens.map((i) => [i.itemId, i]))
  const fora = nova.linhas.filter((l) => !porId.has(l.itemId))
  if (fora.length) {
    return { erro: "Algum item marcado já foi faturado ou deixou de estar reservado — recarregue." }
  }
  // No quarto dividido à mão, a parte de alguém pode ser zero.
  if (nova.linhas.some((l) => l.valor === 0 && !porId.get(l.itemId)!.quartoId)) {
    return { erro: "Todo item marcado precisa de valor maior que zero." }
  }
  const erroQuarto = conferirQuartosDaFatura(itens, nova.linhas, nova.quartos)
  if (erroQuarto) return { erro: erroQuarto }
  // Item reservado com OUTRA agência não entra na fatura desta (01/12/2026).
  const deOutra = nova.linhas
    .map((l) => porId.get(l.itemId)!)
    .filter((i) => i.fornecedorId && i.fornecedorId !== nova.fornecedorId)
  if (deOutra.length) {
    const nums = [...new Set(deOutra.map((i) => i.viagemNumero ?? "—"))].join(", ")
    return {
      erro: `${deOutra.length === 1 ? "Um item marcado foi reservado" : "Itens marcados foram reservados"} com outro fornecedor (viagem nº ${nums}). Troque o fornecedor na reserva do item ou lance na fatura dele.`,
    }
  }

  // Departamento da compra: o informado ou o que mais pesa nos itens.
  const pesoDepto = new Map<string, number>()
  for (const l of nova.linhas) {
    const d = porId.get(l.itemId)!.departamentoId
    if (d) pesoDepto.set(d, (pesoDepto.get(d) ?? 0) + l.valor)
  }
  const departamentoId =
    nova.departamentoId ?? [...pesoDepto].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  if (!departamentoId) {
    return { erro: "Escolha o departamento da compra — nenhum item tem departamento." }
  }

  // Valores em centavos: itens + parte da taxa de cada um.
  const taxaPorLinha = distribuirTaxa(
    nova.linhas.map((l) => l.valor),
    nova.taxas
  )
  const valorItensC = nova.linhas.reduce((s, l) => s + centavos(l.valor), 0)
  const totalC = valorItensC + centavos(nova.taxas)

  const grupos = new Map<string, { valorC: number; itens: ItemFaturavel[]; deptos: Set<string> }>()
  nova.linhas.forEach((l, i) => {
    const item = porId.get(l.itemId)!
    const g = grupos.get(l.centroCustoId) ?? { valorC: 0, itens: [], deptos: new Set<string>() }
    g.valorC += centavos(l.valor) + taxaPorLinha[i]
    g.itens.push(item)
    if (item.departamentoId) g.deptos.add(item.departamentoId)
    grupos.set(l.centroCustoId, g)
  })
  const ordenados = [...grupos].filter(([, g]) => g.valorC > 0).sort((a, b) => b[1].valorC - a[1].valorC)
  const contaPrincipal = ordenados[0][0]

  const { caminho, erro: erroArquivo } = await subirPdfCompras("viagens/faturas", nova.arquivo)
  if (erroArquivo || !caminho) return { erro: erroArquivo ?? "Falha ao subir a fatura." }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const apagarArquivo = () => admin.storage.from("compras").remove([caminho])

  // 1. A fatura.
  const { data: fatura, error: erroFatura } = await admin
    .from("viagens_faturas")
    .insert({
      emp_proprietaria_id: emp,
      fornecedor_id: nova.fornecedorId,
      numero: nova.numero.trim(),
      emissao: nova.emissao,
      vencimento: nova.vencimento,
      forma_pagamento: nova.formaPagamento,
      departamento_id: departamentoId,
      valor_itens: valorItensC / 100,
      valor_taxas: centavos(nova.taxas) / 100,
      valor_total: totalC / 100,
      arquivo: caminho,
      observacao: nova.observacao,
      criado_por: usuarioId,
    })
    .select("id")
    .single()
  if (erroFatura || !fatura) {
    await apagarArquivo()
    if (erroFatura?.code === "23505") return { erro: "Esta fatura desta agência já foi lançada." }
    if (erroFatura && esquemaAusente(erroFatura)) {
      // Falta aplicar supabase/viagens-faturas.sql.
      return { erro: "As faturas de viagens ainda não estão ativadas nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Não foi possível registrar a fatura: ${mensagemErro(erroFatura)}` }
  }
  const faturaId = String(fatura.id)

  const desfazerItensEFatura = async () => {
    // O valor volta ao da reserva: nada fica gravado.
    for (const l of nova.linhas) {
      await admin
        .from("viagens_itens")
        .update({ fatura_id: null, centro_custo_id: null, valor: porId.get(l.itemId)!.valor })
        .eq("id", l.itemId)
        .eq("fatura_id", faturaId)
    }
    await admin.from("viagens_faturas").delete().eq("id", faturaId)
    await apagarArquivo()
  }

  // 2. Os itens: presos à fatura só se ainda estiverem livres (corrida).
  for (const l of nova.linhas) {
    const { quartoId } = porId.get(l.itemId)!
    const vinculo = admin
      .from("viagens_itens")
      .update({
        fatura_id: faturaId,
        valor: l.valor,
        centro_custo_id: l.centroCustoId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", l.itemId)
      .is("fatura_id", null)
    // Mudou de quarto entre a conferência e agora: não vale mais.
    const { data, error } = await (quartoId ? vinculo.eq("quarto_id", quartoId) : vinculo.is("quarto_id", null)).select("id")
    if (error || !data?.length) {
      await desfazerItensEFatura()
      return {
        erro: error
          ? `Não foi possível vincular os itens: ${mensagemErro(error)}`
          : "Outra pessoa faturou ou mudou um destes itens agora — recarregue.",
      }
    }
  }

  // 3. A aquisição direta: processo + fornecimento + ordem "Em autorização".
  const viagensNums = [...new Set(nova.linhas.map((l) => porId.get(l.itemId)!.viagemNumero))]
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b)
  const { id: processoId, ordemId, erro: erroCompra, apontamentos } = await criarCompraDireta({
    // Quantidade e finalidade: é o que a auditoria das ordens exige da descrição.
    produto: descricaoDaFatura(nova.numero, nova.linhas.map((l) => porId.get(l.itemId)!)),
    e_produto: false,
    observacao: [
      `Viagens nº ${viagensNums.join(", ")}.`,
      nova.taxas > 0 ? `Inclui taxa da agência de R$ ${nova.taxas.toFixed(2).replace(".", ",")}.` : null,
      nova.observacao,
    ]
      .filter(Boolean)
      .join(" "),
    departamento_id: departamentoId,
    centro_custo_id: contaPrincipal,
    projeto_id: null,
    data_limite: null,
    local_entrega: null,
    solicitante_id: usuarioId,
    fornecedor_id: nova.fornecedorId,
    valor: totalC / 100,
    forma_pagamento: nova.formaPagamento,
    ...(nova.detalhe ? { detalhe: nova.detalhe } : {}),
    data_compra: nova.emissao,
    vencimento: nova.vencimento,
    comprador_id: usuarioId,
    nota_fiscal_url: caminho,
    // Serviço: não passa por "Recebimentos pendentes".
    ja_recebido: true,
    recebedor_id: usuarioId,
    ...(nova.confirmacao ? { confirmacao: nova.confirmacao } : {}),
  })
  if (apontamentos?.length) {
    // A auditoria da ordem apontou algo: nada fica gravado e a tela pergunta
    // (ajustar ou registrar mesmo assim, com a justificativa).
    await desfazerItensEFatura()
    return { apontamentos }
  }
  if (erroCompra || !processoId || !ordemId) {
    await desfazerItensEFatura()
    return { erro: erroCompra ?? "Não foi possível gerar a compra." }
  }

  // Daqui em diante, qualquer falha desfaz TUDO: ordem pela metade (sem rateio
  // ou sem o vínculo com a fatura) seria paga e ficaria órfã ao refaturar.
  // Ordem: o fornecimento aponta para a ordem e a ordem para o processo (o
  // rateio cai junto com a ordem, em cascata).
  const desfazerTudo = async () => {
    await admin.from("compras_fornecimentos").delete().eq("processo_id", processoId)
    await admin.from("ordens_pagamento").delete().eq("id", ordemId)
    await admin.from("compras_solicitacoes").delete().eq("id", processoId)
    await desfazerItensEFatura()
  }

  // 4. Rateio: só quando há mais de uma conta (uma só já é a conta da ordem).
  if (ordenados.length > 1) {
    const { error: erroRateio } = await admin.from("ordens_pagamento_rateio").insert(
      ordenados.map(([centro, g], i) => ({
        ordem_id: ordemId,
        centro_custo_despesa_id: centro,
        departamento_id: g.deptos.size === 1 ? [...g.deptos][0] : departamentoId,
        descricao: `Viagens nº ${[...new Set(g.itens.map((x) => x.viagemNumero))].join(", ")} — ${g.itens.length} ${g.itens.length === 1 ? "item" : "itens"}`,
        valor: g.valorC / 100,
        ordem: i,
        emp_proprietaria_id: emp,
      }))
    )
    if (erroRateio) {
      console.error("Falha ao gravar o rateio da fatura:", erroRateio.message)
      await desfazerTudo()
      return { erro: `Não foi possível dividir a fatura entre as contas: ${mensagemErro(erroRateio)}. Nada foi gravado.` }
    }
  }

  const { error: erroVinculo } = await admin
    .from("viagens_faturas")
    .update({ processo_compra_id: processoId, ordem_pagamento_id: ordemId })
    .eq("id", faturaId)
  if (erroVinculo) {
    await desfazerTudo()
    return { erro: `Não foi possível concluir o lançamento: ${mensagemErro(erroVinculo)}. Nada foi gravado.` }
  }

  // O quarto fica com o total e a divisão cobrados (as partes já estão nos itens).
  for (const q of nova.quartos) {
    const { error } = await admin
      .from("viagens_quartos")
      .update({ valor_total: q.total, divisao: q.divisao, updated_at: new Date().toISOString() })
      .eq("emp_proprietaria_id", emp)
      .eq("id", q.quartoId)
    if (error) console.error("registrarFatura: total do quarto:", error.message)
  }

  return { id: faturaId }
}

// ── Leitura ─────────────────────────────────────────────────────────────────

export type Fatura = {
  id: string
  numero: string
  fornecedorId: string
  fornecedorNome: string | null
  emissao: string
  vencimento: string | null
  formaPagamento: string | null
  departamentoNome: string | null
  valorItens: number
  valorTaxas: number
  valorTotal: number
  arquivo: string
  observacao: string | null
  processoId: string | null
  processoCodigo: string | null
  ordemId: string | null
  ordemCodigo: string | null
  ordemSituacao: string | null
  createdAt: string
}

const SELECT_FATURA =
  "id, numero, fornecedor_id, emissao, vencimento, forma_pagamento, valor_itens, valor_taxas, valor_total, arquivo, observacao, processo_compra_id, ordem_pagamento_id, created_at, fornecedor:empresa!viagens_faturas_fornecedor_id_fkey(nome_fantasia, nome_razao), empresa_departamentos(departamento), compras_solicitacoes(codigo), ordens_pagamento(codigo, situacao)"

function mapFatura(f: Record<string, unknown>): Fatura {
  const forn = f.fornecedor as { nome_fantasia?: unknown; nome_razao?: unknown } | null
  const depto = f.empresa_departamentos as { departamento?: unknown } | null
  const processo = f.compras_solicitacoes as { codigo?: unknown } | null
  const ordem = f.ordens_pagamento as { codigo?: unknown; situacao?: unknown } | null
  return {
    id: String(f.id),
    numero: String(f.numero ?? ""),
    fornecedorId: String(f.fornecedor_id),
    fornecedorNome: forn ? (texto(forn.nome_fantasia) ?? texto(forn.nome_razao)) : null,
    emissao: String(f.emissao),
    vencimento: texto(f.vencimento),
    formaPagamento: texto(f.forma_pagamento),
    departamentoNome: texto(depto?.departamento),
    valorItens: Number(f.valor_itens ?? 0),
    valorTaxas: Number(f.valor_taxas ?? 0),
    valorTotal: Number(f.valor_total ?? 0),
    arquivo: String(f.arquivo ?? ""),
    observacao: texto(f.observacao),
    processoId: texto(f.processo_compra_id),
    processoCodigo: texto(processo?.codigo),
    ordemId: texto(f.ordem_pagamento_id),
    ordemCodigo: texto(ordem?.codigo),
    ordemSituacao: texto(ordem?.situacao),
    createdAt: String(f.created_at),
  }
}

export async function listarFaturas(): Promise<{ disponivel: boolean; faturas: Fatura[] }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("viagens_faturas")
    .select(SELECT_FATURA)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("emissao", { ascending: false })
    .order("created_at", { ascending: false })
    .range(0, 999)
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, faturas: [] }
    throw new Error(`Falha ao listar as faturas: ${mensagemErro(error)}`)
  }
  return { disponivel: true, faturas: (data ?? []).map((f) => mapFatura(f as Record<string, unknown>)) }
}

export type ItemDaFatura = {
  itemId: string
  viagemId: string
  viagemNumero: number | null
  beneficiarioNome: string
  tipo: TipoItemViagem
  modal: ModalPassagem | null
  descricao: string
  localizador: string | null
  valor: number | null
  centroCustoNome: string | null
  quartoId: string | null
}

export async function buscarFatura(id: string): Promise<{
  fatura: Fatura
  itens: ItemDaFatura[]
  rateio: LinhaRateio[]
} | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("viagens_faturas")
    .select(SELECT_FATURA)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao buscar a fatura: ${mensagemErro(error)}`)
  }
  if (!data) return null
  const fatura = mapFatura(data as Record<string, unknown>)

  const { viagens } = await listarViagens()
  const doItem = viagens.flatMap((v) =>
    v.itens.filter((i) => i.faturaId === id).map((i) => ({ v, i }))
  )
  const { data: brutos } = await admin
    .from("viagens_itens")
    .select("id, centros_de_custo(nome_da_conta)")
    .eq("fatura_id", id)
  const conta = new Map(
    ((brutos ?? []) as Record<string, unknown>[]).map((b) => [
      String(b.id),
      texto((b.centros_de_custo as { nome_da_conta?: unknown } | null)?.nome_da_conta),
    ])
  )
  const itens = doItem.map(({ v, i }) => ({
    itemId: i.id,
    viagemId: v.id,
    viagemNumero: v.numero,
    beneficiarioNome: v.beneficiarioNome,
    tipo: i.tipo,
    modal: i.modal,
    descricao: descreverItem(i),
    localizador: i.localizador,
    valor: i.valor,
    centroCustoNome: conta.get(i.id) ?? null,
    quartoId: i.quartoId,
  }))
  // Quem divide o quarto aparece junto, no fim.
  itens.sort((a, b) => (a.quartoId ?? "").localeCompare(b.quartoId ?? ""))
  const rateio = fatura.ordemId ? await rateioDaOrdem(fatura.ordemId) : []
  return { fatura, itens, rateio }
}

/**
 * Desfaz a fatura e devolve os itens para "a faturar":
 * - ordem "Em autorização" (lançou errado): apaga ordem, fornecimento e processo;
 * - ordem cancelada pelo financeiro (01/12/2026): ordem e processo ficam como
 *   histórico (com o PDF), e só a fatura sai, para a agência poder ser faturada
 *   de novo — antes os itens ficavam presos para sempre. A ordem antiga leva o
 *   evento "substituida" e não reabre mais (ordens-ciclo.ts, bloqueioDaSubstituida).
 * Apagar a ordem é condicional à situação: se alguém autorizou no meio do
 * caminho, nada é apagado.
 */
export async function desfazerFatura(id: string, usuarioId: string): Promise<{ erro?: string }> {
  const achada = await buscarFatura(id)
  if (!achada) return { erro: "Fatura não encontrada." }
  const { fatura } = achada
  const cancelada = fatura.ordemSituacao === SITUACAO_CANCELADA
  if (fatura.ordemSituacao && fatura.ordemSituacao !== "Em autorização" && !cancelada) {
    return {
      erro: `A ordem já está "${fatura.ordemSituacao}". Para refazer a fatura, peça ao financeiro para cancelar a ordem.`,
    }
  }
  const admin = await createAdminClient()
  if (fatura.ordemId && !cancelada) {
    // O fornecimento aponta para a ordem: solta o vínculo, apaga a ordem só se
    // continua em autorização e, se não deu, devolve o vínculo.
    const ordemId = fatura.ordemId
    const religar = async () => {
      if (fatura.processoId) {
        await admin
          .from("compras_fornecimentos")
          .update({ ordem_pagamento_id: ordemId })
          .eq("processo_id", fatura.processoId)
          .is("ordem_pagamento_id", null)
      }
    }
    if (fatura.processoId) {
      const { error: erroSoltar } = await admin
        .from("compras_fornecimentos")
        .update({ ordem_pagamento_id: null })
        .eq("processo_id", fatura.processoId)
        .eq("ordem_pagamento_id", ordemId)
      if (erroSoltar) return { erro: `Não foi possível desfazer: ${mensagemErro(erroSoltar)}` }
    }
    const { data: apagada, error } = await admin
      .from("ordens_pagamento")
      .delete()
      .eq("id", ordemId)
      .eq("situacao", "Em autorização")
      .select("id")
    if (error || !apagada?.length) {
      await religar()
      return {
        erro: error
          ? `Não foi possível apagar a ordem: ${mensagemErro(error)}`
          : "A ordem acabou de mudar de situação. Recarregue a página.",
      }
    }
    if (fatura.processoId) {
      await admin.from("compras_fornecimentos").delete().eq("processo_id", fatura.processoId)
      await admin.from("compras_solicitacoes").delete().eq("id", fatura.processoId)
    }
  }
  if (!fatura.ordemId && fatura.processoId) {
    // Desfeita que parou no meio (ou em andamento noutra aba): só segue se
    // nenhuma ordem da compra está valendo.
    const { data: vivas, error: erroVivas } = await admin
      .from("ordens_pagamento")
      .select("id")
      .eq("processo_compra_id", fatura.processoId)
      .neq("situacao", SITUACAO_CANCELADA)
      .not("excluido", "is", true)
      .limit(1)
    if (erroVivas) return { erro: `Não foi possível desfazer: ${mensagemErro(erroVivas)}` }
    if (vivas?.length) {
      return { erro: "A compra desta fatura tem ordem de pagamento valendo. Peça ao financeiro para cancelar a ordem." }
    }
  }
  if (fatura.ordemId && cancelada) {
    const ordemId = fatura.ordemId
    const marca = await marcarSubstituida(
      ordemId,
      usuarioId,
      `Fatura de viagens ${fatura.numero} desfeita: os itens voltaram para "a faturar".`,
      { viagens_fatura_id: id }
    )
    if (marca.erro) return { erro: `Não foi possível desfazer: ${marca.erro}` }
    const { data: solta, error: erroSolta } = await admin
      .from("viagens_faturas")
      .update({ ordem_pagamento_id: null })
      .eq("id", id)
      .eq("ordem_pagamento_id", ordemId)
      .select("id")
    if (erroSolta) return { erro: `Não foi possível desfazer: ${mensagemErro(erroSolta)}` }
    if (!solta?.length) return { erro: "Outra pessoa acabou de mexer nesta fatura. Recarregue a página." }
    // Reaberta no meio: confere depois de gravar (quem reabre também confere) e
    // devolve o vínculo.
    const trava = await ordemSegueCancelada(ordemId, "A ordem desta fatura não está mais cancelada. Recarregue a página.")
    if (trava) {
      const { error: erroVolta } = await admin
        .from("viagens_faturas")
        .update({ ordem_pagamento_id: ordemId })
        .eq("id", id)
        .is("ordem_pagamento_id", null)
      if (erroVolta) {
        console.error("desfazerFatura: vínculo não voltou à ordem", id, erroVolta)
        return { erro: `${trava} A fatura perdeu o vínculo com a ordem ${fatura.ordemCodigo ?? ""}: avise o suporte do Confluir.` }
      }
      return { erro: trava }
    }
  }
  const { error: erroItens } = await admin
    .from("viagens_itens")
    .update({ fatura_id: null, centro_custo_id: null })
    .eq("fatura_id", id)
  if (erroItens) return { erro: `Não foi possível liberar os itens: ${mensagemErro(erroItens)}` }
  const { error } = await admin.from("viagens_faturas").delete().eq("id", id)
  if (error) return { erro: `Não foi possível apagar a fatura: ${mensagemErro(error)}` }
  // Com a ordem cancelada, o PDF continua sendo a nota dela no histórico. Sem
  // ordem e com compra: cancelada que parou no meio e foi desfeita de novo.
  if (!cancelada && (fatura.ordemId || !fatura.processoId)) await admin.storage.from("compras").remove([fatura.arquivo])
  return {}
}
