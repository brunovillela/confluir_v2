/**
 * Congressos — logística e custos (Fase 13): regras puras.
 *
 * O que cada participante precisa (hospedagem, transporte, alimentação), a
 * situação do atendimento (lida da viagem gerada no módulo Viagens, nunca
 * copiada), os itens do pedido de viagem, o orçamento × realizado e o rateio
 * das despesas entre as entidades — em centavos, com a soma sempre igual ao
 * total.
 *
 * Sem "server-only": testado em tests/unidade/congressos.spec.ts.
 */

import type { ItemViagemEntrada, ModalPassagem, QuartoPedido } from "@/lib/viagens-constantes"

// ── Necessidades ────────────────────────────────────────────────────────────

export type QuartoLogistica = "individual" | "coletivo" | "tanto_faz"
export type ModalLogistica = ModalPassagem | "tanto_faz"

export const ROTULO_QUARTO_LOGISTICA: Record<QuartoLogistica, string> = {
  individual: "Individual",
  coletivo: "Coletivo",
  tanto_faz: "Tanto faz",
}

export const ROTULO_MODAL_LOGISTICA: Record<ModalLogistica, string> = {
  aerea: "Avião",
  rodoviaria: "Ônibus",
  tanto_faz: "Tanto faz",
}

export type EntradaLogistica = {
  naoPrecisa: boolean
  hospedagem: boolean
  chegada: string | null
  saida: string | null
  quarto: QuartoLogistica | null
  dividirCom: string | null
  transporte: boolean
  cidadeOrigem: string | null
  modal: ModalLogistica | null
  alimentacao: string | null
  observacoes: string | null
}

const DATA = /^\d{4}-\d{2}-\d{2}$/
const DIA = 86400000

function limpo(v: string | null | undefined, max = 300): string | null {
  const s = (v ?? "").trim().replace(/\s+/g, " ")
  return s ? s.slice(0, max) : null
}

/**
 * Confere e limpa o que a pessoa (ou a comissão) informou. As datas da
 * hospedagem ficam a no máximo 3 dias do congresso (erro de digitação);
 * sem as datas, vale o período do congresso.
 */
export function validarLogistica(
  e: EntradaLogistica,
  periodo: { inicio: string | null; fim: string | null }
): { valor: EntradaLogistica } | { erro: string } {
  if (e.naoPrecisa) {
    return {
      valor: {
        naoPrecisa: true, hospedagem: false, chegada: null, saida: null, quarto: null, dividirCom: null,
        transporte: false, cidadeOrigem: null, modal: null, alimentacao: limpo(e.alimentacao), observacoes: limpo(e.observacoes, 1000),
      },
    }
  }
  if (!e.hospedagem && !e.transporte && !limpo(e.alimentacao)) return { erro: "Marque o que precisa ou \"Não preciso de hospedagem nem de transporte\"." }
  // As datas valem para a hospedagem e para a ida e a volta: quem só pede passagem também chega e sai.
  const comDatas = e.hospedagem || e.transporte
  const chegada = comDatas ? (e.chegada?.trim() || periodo.inicio?.slice(0, 10) || null) : null
  const saida = comDatas ? (e.saida?.trim() || periodo.fim?.slice(0, 10) || null) : null
  if (comDatas) {
    if (!chegada || !saida) return { erro: "Informe as datas de chegada e de saída." }
    if (!DATA.test(chegada) || !DATA.test(saida)) return { erro: "Data inválida." }
    if (saida < chegada) return { erro: "A saída não pode ser antes da chegada." }
    const ini = periodo.inicio ? Date.parse(periodo.inicio.slice(0, 10)) : null
    const fim = periodo.fim ? Date.parse(periodo.fim.slice(0, 10)) : null
    if (ini != null && Date.parse(chegada) < ini - 3 * DIA) return { erro: "A chegada está a mais de 3 dias do início do congresso: confira a data." }
    if (fim != null && Date.parse(saida) > fim + 3 * DIA) return { erro: "A saída está a mais de 3 dias do fim do congresso: confira a data." }
  }
  const cidadeOrigem = e.transporte ? limpo(e.cidadeOrigem, 120) : null
  if (e.transporte && !cidadeOrigem) return { erro: "Informe a cidade de onde sai." }
  return {
    valor: {
      naoPrecisa: false,
      hospedagem: e.hospedagem,
      chegada,
      saida,
      quarto: e.hospedagem ? (e.quarto ?? "tanto_faz") : null,
      dividirCom: e.hospedagem && e.quarto !== "individual" ? limpo(e.dividirCom, 200) : null,
      transporte: e.transporte,
      cidadeOrigem,
      modal: e.transporte ? (e.modal ?? "tanto_faz") : null,
      alimentacao: limpo(e.alimentacao),
      observacoes: limpo(e.observacoes, 1000),
    },
  }
}

// ── Situação (derivada da viagem) ───────────────────────────────────────────

export type SituacaoLogistica = "sem_resposta" | "nao_precisa" | "a_encaminhar" | "encaminhando" | "encaminhado" | "em_atendimento" | "atendido" | "devolvido"

export const ROTULO_SITUACAO_LOGISTICA: Record<SituacaoLogistica, string> = {
  sem_resposta: "Não informou",
  nao_precisa: "Não precisa",
  a_encaminhar: "A encaminhar",
  encaminhando: "Sendo encaminhado",
  encaminhado: "Na Viagens",
  em_atendimento: "Em atendimento",
  atendido: "Atendido",
  devolvido: "Cancelado ou recusado na Viagens",
}

/**
 * A situação vem da viagem (solicitada, em atendimento, atendida, cancelada,
 * recusada) — nunca de uma cópia, que envelheceria quando a Viagens muda.
 * Só hospedagem e transporte vão à Viagens; quem só informou alimentação
 * não tem o que encaminhar. Pedido vivo na Viagens vem antes de tudo: mesmo
 * que a pessoa diga depois que não precisa, a reserva continua lá até a
 * equipe cancelar. Linha reservada para encaminhar e ainda sem viagem fica
 * "sendo encaminhada" por alguns minutos (um segundo clique não duplica);
 * passado isso, a reserva caiu no meio e volta a "a encaminhar".
 */
export const RESERVA_ENCAMINHAMENTO_MS = 5 * 60 * 1000

export function situacaoDaLogistica(
  l: { naoPrecisa: boolean; hospedagem: boolean; transporte: boolean; viagemId: string | null; encaminhadoEm?: string | null } | null,
  situacaoViagem: string | null,
  agora: number = Date.now()
): SituacaoLogistica {
  if (!l) return "sem_resposta"
  const viva = l.viagemId ? situacaoViagem : null
  if (viva === "solicitada") return "encaminhado"
  if (viva === "em_atendimento") return "em_atendimento"
  if (viva === "atendida") return "atendido"
  if (l.naoPrecisa || (!l.hospedagem && !l.transporte)) return "nao_precisa"
  if (!l.viagemId && l.encaminhadoEm && agora - Date.parse(l.encaminhadoEm) < RESERVA_ENCAMINHAMENTO_MS) return "encaminhando"
  if (viva) return "devolvido"
  return "a_encaminhar"
}

/** Tamanho máximo de um lote: cada pessoa cria uma viagem; lote grande estoura o tempo da requisição e deixa linhas reservadas. */
export const LOTE_ENCAMINHAMENTO = 60

/** Pode (re)encaminhar: precisa de algo e não há viagem viva. */
export function podeEncaminhar(s: SituacaoLogistica): boolean {
  return s === "a_encaminhar" || s === "devolvido"
}

/** A pessoa ainda pode mudar o que informou? Só até a Viagens começar o atendimento (e não no meio do encaminhamento). */
export function podeAlterar(s: SituacaoLogistica): boolean {
  return s !== "em_atendimento" && s !== "atendido" && s !== "encaminhando"
}

// ── Itens do pedido de viagem ───────────────────────────────────────────────

/**
 * Passagem de ida e de volta e a hospedagem, no formato do módulo Viagens.
 * Sem as datas da pessoa, valem as do congresso. Modal "tanto faz" vai como
 * aérea com a observação (a equipe decide).
 */
export function itensDaViagem(
  l: EntradaLogistica,
  congresso: { cidade: string; inicio: string | null; fim: string | null }
): { itens: ItemViagemEntrada[] } | { erro: string } {
  const itens: ItemViagemEntrada[] = []
  const ida = l.chegada ?? congresso.inicio?.slice(0, 10) ?? null
  const volta = l.saida ?? congresso.fim?.slice(0, 10) ?? null
  const necessidades = l.observacoes
  if (l.transporte) {
    if (!l.cidadeOrigem) return { erro: "Falta a cidade de origem." }
    if (!ida || !volta) return { erro: "O congresso não tem datas: informe a chegada e a saída." }
    const modal: ModalPassagem = l.modal === "rodoviaria" ? "rodoviaria" : "aerea"
    const obs = l.modal === "tanto_faz" ? "Meio de transporte: tanto faz (avião ou ônibus)." : null
    const trecho = (origem: string, destino: string, data: string): ItemViagemEntrada => ({
      tipo: "passagem", modal, origem, destino, data,
      saidaCriterio: null, saidaHora: null, chegadaCriterio: null, chegadaHora: null,
      bagagemExtra: false, bagagemDescricao: null, necessidades, observacoes: obs,
    })
    itens.push(trecho(l.cidadeOrigem, congresso.cidade, ida), trecho(congresso.cidade, l.cidadeOrigem, volta))
  }
  if (l.hospedagem) {
    if (!l.chegada || !l.saida) return { erro: "Faltam as datas da hospedagem." }
    const quartoPedido: QuartoPedido = l.quarto === "individual" ? "individual" : "coletivo"
    itens.push({
      tipo: "hospedagem", cidade: congresso.cidade, checkin: l.chegada, checkout: l.saida, quartoPedido,
      dividirCom: quartoPedido === "coletivo" ? l.dividirCom : null,
      necessidades,
      observacoes: l.quarto === "tanto_faz" ? "Quarto: tanto faz (individual ou coletivo)." : null,
    })
  }
  if (itens.length === 0) return { erro: "Não há hospedagem nem transporte a pedir." }
  return { itens }
}

// ── Orçamento ───────────────────────────────────────────────────────────────

export type CategoriaOrcamento = "hospedagem" | "transporte" | "alimentacao" | "local" | "material" | "outros"
export const CATEGORIAS_ORCAMENTO: CategoriaOrcamento[] = ["hospedagem", "transporte", "alimentacao", "local", "material", "outros"]
export const ROTULO_CATEGORIA: Record<CategoriaOrcamento, string> = {
  hospedagem: "Hospedagem",
  transporte: "Transporte",
  alimentacao: "Alimentação",
  local: "Local e estrutura",
  material: "Material e comunicação",
  outros: "Outros",
}

export type LinhaOrcamento = { categoria: CategoriaOrcamento; previsto: number; ratear: boolean }

/**
 * Previsto por categoria × realizado. O realizado só tem o que dá para
 * atribuir com honestidade: passagens (transporte) e hospedagens das
 * viagens do congresso; o resto do que o projeto gastou fica em "outros".
 */
export function resumoDoOrcamento(
  linhas: LinhaOrcamento[],
  realizado: { hospedagem: number; transporte: number; outros: number } | null
): { categoria: CategoriaOrcamento; previsto: number; realizado: number | null }[] {
  return CATEGORIAS_ORCAMENTO.map((categoria) => {
    const previsto = centavos(linhas.filter((l) => l.categoria === categoria).reduce((a, l) => a + l.previsto, 0))
    let r: number | null = null
    if (realizado) r = categoria === "hospedagem" ? realizado.hospedagem : categoria === "transporte" ? realizado.transporte : categoria === "outros" ? realizado.outros : null
    return { categoria, previsto, realizado: r }
  }).filter((x) => x.previsto > 0 || (x.realizado ?? 0) > 0)
}

export function totalARatear(linhas: LinhaOrcamento[]): number {
  return centavos(linhas.filter((l) => l.ratear).reduce((a, l) => a + l.previsto, 0))
}

function centavos(v: number): number {
  return Math.round(v * 100) / 100
}

// ── Rateio ──────────────────────────────────────────────────────────────────

export type BaseRateio = "inscritos" | "credenciados" | "partes_iguais"
export const ROTULO_BASE_RATEIO: Record<BaseRateio, string> = {
  inscritos: "delegados confirmados",
  credenciados: "credenciados",
  partes_iguais: "partes iguais",
}

/**
 * Situação do pagamento da parte de uma entidade no rateio: a tela e o PDF
 * usam a mesma regra. Pago em parte = valor pago informado e menor que a parte.
 */
export function situacaoPagamentoRateio(e: { valor: number; pagoEm: string | null; pagoValor: number | null }): "pendente" | "pago" | "pago_parte" {
  if (!e.pagoEm) return "pendente"
  return e.pagoValor != null && e.pagoValor + 0.005 < e.valor ? "pago_parte" : "pago"
}

/**
 * O que cada entidade já pagou no fechamento anterior (o reaberto), para o
 * novo fechamento não começar zerado. "Pago" sem valor quer dizer a parte
 * inteira de então: vira o valor daquela parte, porque a nova pode ser outra.
 * Chave: a unidade (base/entidade).
 */
export function pagamentosAnteriores(
  anteriores: { unidadeId: string | null; valor: number; pagoEm: string | null; pagoValor: number | null; pagoObs: string | null }[]
): Map<string, { pagoEm: string; pagoValor: number; pagoObs: string }> {
  const m = new Map<string, { pagoEm: string; pagoValor: number; pagoObs: string }>()
  for (const a of anteriores) {
    if (!a.unidadeId || !a.pagoEm) continue
    const obs = a.pagoObs?.trim() ?? ""
    const marca = "pago antes da reabertura do rateio"
    m.set(a.unidadeId, {
      pagoEm: a.pagoEm,
      pagoValor: a.pagoValor ?? a.valor,
      pagoObs: (obs.includes(marca) ? obs : `${obs ? `${obs} · ` : ""}${marca}`).slice(0, 300),
    })
  }
  return m
}

export const ROTULO_PAGAMENTO_RATEIO: Record<ReturnType<typeof situacaoPagamentoRateio>, string> = {
  pendente: "Pendente",
  pago: "Pago",
  pago_parte: "Pago em parte",
}

/**
 * Divide o total entre as entidades pelo peso de cada uma, em centavos, pelo
 * método dos maiores restos: a soma é sempre exatamente o total. Entidade
 * com peso 0 não paga. Partes iguais = peso 1 para quem tem alguém na base.
 */
export function dividirRateio<T extends { id: string; peso: number }>(total: number, partes: T[]): { id: string; valor: number }[] | { erro: string } {
  const totalC = Math.round(total * 100)
  if (totalC < 0) return { erro: "O total não pode ser negativo." }
  const validas = partes.filter((p) => p.peso > 0)
  const soma = validas.reduce((a, p) => a + p.peso, 0)
  if (soma <= 0) return { erro: "Nenhuma entidade tem alguém na base do rateio." }
  const base = validas.map((p, i) => {
    const exato = (totalC * p.peso) / soma
    return { id: p.id, i, c: Math.floor(exato), resto: exato - Math.floor(exato) }
  })
  let falta = totalC - base.reduce((a, b) => a + b.c, 0)
  for (const b of [...base].sort((x, y) => y.resto - x.resto || x.i - y.i)) {
    if (falta <= 0) break
    b.c += 1
    falta -= 1
  }
  const porId = new Map(base.map((b) => [b.id, b.c]))
  return partes.map((p) => ({ id: p.id, valor: (porId.get(p.id) ?? 0) / 100 }))
}

/** Peso de cada entidade conforme a base escolhida na configuração. */
export function pesosDoRateio(base: BaseRateio, entidades: { id: string; inscritos: number; credenciados: number }[]): { id: string; peso: number }[] {
  return entidades.map((e) => {
    const n = base === "credenciados" ? e.credenciados : e.inscritos
    return { id: e.id, peso: base === "partes_iguais" ? (e.inscritos > 0 || e.credenciados > 0 ? 1 : 0) : n }
  })
}
