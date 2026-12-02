/**
 * Viagens — passagens e hospedagens que o sindicato contrata e paga para
 * diretores, funcionários e convidados de eventos. Seguro para o client (sem
 * `server-only`): rótulos, tipos e a validação dos itens que o formulário
 * manda em JSON. Ver supabase/viagens.sql.
 */

export const SITUACOES_VIAGEM = [
  "solicitada",
  "em_atendimento",
  "atendida",
  "cancelada",
  "recusada",
] as const
export type SituacaoViagem = (typeof SITUACOES_VIAGEM)[number]

export const ROTULO_SITUACAO_VIAGEM: Record<SituacaoViagem, string> = {
  solicitada: "Solicitada",
  em_atendimento: "Em atendimento",
  atendida: "Atendida",
  cancelada: "Cancelada",
  recusada: "Recusada",
}

export type BeneficiarioViagem = "funcionario" | "diretor" | "convidado"

export const ROTULO_BENEFICIARIO: Record<BeneficiarioViagem, string> = {
  funcionario: "Funcionário(a)",
  diretor: "Diretor(a)",
  convidado: "Convidado(a)",
}

export type TipoItemViagem = "passagem" | "hospedagem"
export type ModalPassagem = "aerea" | "rodoviaria"
export type CriterioHorario = "ate" | "depois"
/** Quarto que quem viaja pede para a hospedagem. Só indicação: o atendimento monta os quartos. */
export type QuartoPedido = "individual" | "coletivo"

export const ROTULO_QUARTO: Record<QuartoPedido, string> = {
  individual: "Quarto individual",
  coletivo: "Quarto coletivo",
}

export const ROTULO_MODAL: Record<ModalPassagem, string> = {
  aerea: "Aérea",
  rodoviaria: "Rodoviária",
}

/** Filtro da lista da gestão; vem da URL (searchParams). */
export type FiltroViagens = {
  /** Busca: nome de quem viaja, nº, motivo, evento, cidade, trecho ou localizador. */
  pessoa?: string
  tipo?: TipoItemViagem
  /** Uma situação ou "abertas" (solicitada + em atendimento). */
  situacao?: SituacaoViagem | "abertas"
  quadro?: BeneficiarioViagem
  eventoId?: string
  fornecedorId?: string
  de?: string
  ate?: string
  /** Só as com pedido de alteração ou cancelamento ainda sem resposta. */
  alteracao?: boolean
  /** "viagem": a mais próxima primeiro; padrão: o pedido mais recente primeiro. */
  ordem?: "viagem"
  pagina?: number
}

/** Linhas por página na lista de Solicitações. */
export const VIAGENS_POR_PAGINA = 50

export function lerFiltroViagens(p: Record<string, string | undefined>): FiltroViagens {
  const data = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)
  const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined)
  return {
    pessoa: p.pessoa?.trim() || undefined,
    tipo: p.tipo === "passagem" || p.tipo === "hospedagem" ? p.tipo : undefined,
    situacao:
      p.situacao === "abertas" || SITUACOES_VIAGEM.includes(p.situacao as SituacaoViagem)
        ? (p.situacao as SituacaoViagem | "abertas")
        : undefined,
    quadro:
      p.quadro === "diretor" || p.quadro === "funcionario" || p.quadro === "convidado"
        ? p.quadro
        : undefined,
    eventoId: uuid(p.evento),
    fornecedorId: uuid(p.agencia),
    de: data(p.de),
    ate: data(p.ate),
    alteracao: p.alteracao === "1" || undefined,
    ordem: p.ordem === "viagem" ? "viagem" : undefined,
    pagina: p.pagina && /^\d{1,4}$/.test(p.pagina) && Number(p.pagina) > 1 ? Number(p.pagina) : undefined,
  }
}

/** O filtro de volta para a URL (mesmos nomes que lerFiltroViagens lê), sem a página. */
export function consultaDoFiltroViagens(f: FiltroViagens): URLSearchParams {
  const p = new URLSearchParams()
  if (f.pessoa) p.set("pessoa", f.pessoa)
  if (f.tipo) p.set("tipo", f.tipo)
  if (f.situacao) p.set("situacao", f.situacao)
  if (f.quadro) p.set("quadro", f.quadro)
  if (f.eventoId) p.set("evento", f.eventoId)
  if (f.fornecedorId) p.set("agencia", f.fornecedorId)
  if (f.de) p.set("de", f.de)
  if (f.ate) p.set("ate", f.ate)
  if (f.alteracao) p.set("alteracao", "1")
  if (f.ordem) p.set("ordem", f.ordem)
  return p
}

export type ItemPassagemEntrada = {
  /** Na edição do pedido: o item que já existe (sem id = item novo). */
  id?: string
  tipo: "passagem"
  modal: ModalPassagem
  origem: string
  destino: string
  data: string
  saidaCriterio: CriterioHorario | null
  saidaHora: string | null
  chegadaCriterio: CriterioHorario | null
  chegadaHora: string | null
  bagagemExtra: boolean
  bagagemDescricao: string | null
  necessidades: string | null
  observacoes: string | null
}

export type ItemHospedagemEntrada = {
  id?: string
  tipo: "hospedagem"
  cidade: string
  checkin: string
  checkout: string
  quartoPedido: QuartoPedido
  /** Só em quarto coletivo: com quem prefere dividir, em texto livre. */
  dividirCom: string | null
  necessidades: string | null
  observacoes: string | null
}

export type ItemViagemEntrada = ItemPassagemEntrada | ItemHospedagemEntrada

const DATA = /^\d{4}-\d{2}-\d{2}$/
const HORA = /^\d{2}:\d{2}$/

function txt(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : ""
  return s ? s : null
}

function criterio(v: unknown): CriterioHorario | null {
  return v === "ate" || v === "depois" ? v : null
}

/**
 * "Até 10:00" / "a partir de 14:30" — o horário desejado de um trecho.
 * Nulo quando a pessoa não restringiu.
 */
export function descreverHorario(
  criterioHorario: CriterioHorario | null,
  hora: string | null
): string | null {
  if (!hora) return null
  const hhmm = hora.slice(0, 5)
  return criterioHorario === "depois" ? `a partir de ${hhmm}` : `até ${hhmm}`
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Valida os itens que o formulário manda em JSON. Devolve a lista limpa ou a
 * primeira mensagem de erro, já dizendo QUAL item está incompleto.
 *
 * Na edição do pedido, `datasMantidas` tem "id|data" das datas que cada item
 * já tinha: uma viagem já começada ainda pode ser corrigida sem esbarrar em
 * "a data já passou" nas datas que ninguém mexeu.
 */
export function validarItensViagem(
  bruto: unknown,
  hoje: string,
  datasMantidas: ReadonlySet<string> = new Set()
): { itens: ItemViagemEntrada[] } | { erro: string } {
  if (!Array.isArray(bruto) || bruto.length === 0) {
    return { erro: "Acrescente pelo menos uma passagem ou hospedagem." }
  }
  if (bruto.length > 20) return { erro: "No máximo 20 itens por viagem." }

  const itens: ItemViagemEntrada[] = []
  for (const [i, cru] of bruto.entries()) {
    const o = (cru ?? {}) as Record<string, unknown>
    const n = i + 1
    const necessidades = txt(o.necessidades)
    const observacoes = txt(o.observacoes)
    const id = typeof o.id === "string" && UUID.test(o.id) ? o.id : undefined
    const passou = (d: string) => d < hoje && !(id && datasMantidas.has(`${id}|${d}`))

    if (o.tipo === "passagem") {
      const modal = o.modal === "aerea" || o.modal === "rodoviaria" ? o.modal : null
      const origem = txt(o.origem)
      const destino = txt(o.destino)
      const data = txt(o.data)
      if (!modal) return { erro: `Item ${n}: escolha passagem aérea ou rodoviária.` }
      if (!origem || !destino) return { erro: `Item ${n}: informe a origem e o destino.` }
      if (!data || !DATA.test(data)) return { erro: `Item ${n}: informe a data da viagem.` }
      if (passou(data)) return { erro: `Item ${n}: a data da viagem já passou.` }
      const saidaHora = txt(o.saidaHora)
      const chegadaHora = txt(o.chegadaHora)
      if ((saidaHora && !HORA.test(saidaHora)) || (chegadaHora && !HORA.test(chegadaHora))) {
        return { erro: `Item ${n}: horário inválido.` }
      }
      const bagagemExtra = o.bagagemExtra === true
      itens.push({
        ...(id ? { id } : {}),
        tipo: "passagem",
        modal,
        origem,
        destino,
        data,
        saidaCriterio: saidaHora ? (criterio(o.saidaCriterio) ?? "ate") : null,
        saidaHora,
        chegadaCriterio: chegadaHora ? (criterio(o.chegadaCriterio) ?? "ate") : null,
        chegadaHora,
        bagagemExtra,
        bagagemDescricao: bagagemExtra ? txt(o.bagagemDescricao) : null,
        necessidades,
        observacoes,
      })
    } else if (o.tipo === "hospedagem") {
      const cidade = txt(o.cidade)
      const checkin = txt(o.checkin)
      const checkout = txt(o.checkout)
      if (!cidade) return { erro: `Item ${n}: informe a cidade da hospedagem.` }
      if (!checkin || !DATA.test(checkin) || !checkout || !DATA.test(checkout)) {
        return { erro: `Item ${n}: informe as datas de check-in e check-out.` }
      }
      if (passou(checkin)) return { erro: `Item ${n}: o check-in já passou.` }
      if (checkout <= checkin) {
        return { erro: `Item ${n}: o check-out precisa ser depois do check-in.` }
      }
      const quartoPedido: QuartoPedido = o.quartoPedido === "coletivo" ? "coletivo" : "individual"
      const dividirCom = quartoPedido === "coletivo" ? txt(o.dividirCom) : null
      if (dividirCom && dividirCom.length > 200) {
        return { erro: `Item ${n}: "Prefere dividir com" passa de 200 caracteres.` }
      }
      itens.push({
        ...(id ? { id } : {}),
        tipo: "hospedagem",
        cidade,
        checkin,
        checkout,
        quartoPedido,
        dividirCom,
        necessidades,
        observacoes,
      })
    } else {
      return { erro: `Item ${n}: tipo desconhecido.` }
    }
  }
  return { itens }
}
