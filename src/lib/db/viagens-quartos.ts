import "server-only"

import { subirComprovanteCompras } from "@/lib/db/compras"
import { esquemaAusente, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { buscarViagem, type ItemViagem, type Viagem } from "@/lib/db/viagens"
import { avisarRemarcacao } from "@/lib/db/viagens-atendimento"
import { mensagemErro } from "@/lib/erro-amigavel"
import { AVISO_INDISPONIVEL } from "@/lib/mensagens-sistema"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import type { QuartoPedido, SituacaoViagem } from "@/lib/viagens-constantes"
import {
  dividirCentavos,
  estadiasSeCruzam,
  noitesDe,
  pesoDaSugestao,
  type DivisaoQuarto,
} from "@/lib/viagens-quartos"

/**
 * Quartos divididos (Fase 2 do docs/plano-viagens-quartos.md): o atendimento
 * junta hospedagens de viagens diferentes num quarto, com uma reserva só. A
 * reserva e a parte de cada um são copiadas para a hospedagem da pessoa, e o
 * resto do módulo continua lendo o item. Livre até alguém entrar em fatura.
 * Sem a migração aplicada, as leituras vêm vazias e a tela fica como era.
 */

export type OcupanteQuarto = {
  itemId: string
  viagemId: string
  viagemNumero: number | null
  situacao: SituacaoViagem
  nome: string
  cidade: string
  checkin: string
  checkout: string
  quartoPedido: QuartoPedido
  dividirCom: string | null
  quartoId: string | null
  reservado: boolean
  faturado: boolean
  valor: number | null
}

export type Quarto = {
  id: string
  fornecedorId: string | null
  localizador: string | null
  reservaDescricao: string | null
  reservaEndereco: string | null
  voucher: string | null
  valorTotal: number | null
  divisao: DivisaoQuarto
  reservado: boolean
  ocupantes: OcupanteQuarto[]
}

const COLUNAS_OCUPANTE =
  "id, quarto_id, cidade, checkin, checkout, quarto_pedido, dividir_com, valor, fatura_id, localizador, reserva_descricao, viagem:viagens_solicitacoes!inner(id, numero, situacao, beneficiario_usuario_id, convidado_nome)"

type Linha = Record<string, unknown>

async function mapOcupantes(linhas: Linha[]): Promise<OcupanteQuarto[]> {
  const nomes = await nomesDosUsuarios(
    linhas
      .map((l) => texto((l.viagem as Linha).beneficiario_usuario_id))
      .filter((v): v is string => !!v)
  )
  return linhas.map((l) => {
    const v = l.viagem as Linha
    const usuario = texto(v.beneficiario_usuario_id)
    return {
      itemId: String(l.id),
      viagemId: String(v.id),
      viagemNumero: v.numero === null || v.numero === undefined ? null : Number(v.numero),
      situacao: v.situacao as SituacaoViagem,
      nome: texto(v.convidado_nome) ?? (usuario ? nomes.get(usuario) : null) ?? "(sem nome)",
      cidade: texto(l.cidade) ?? "",
      checkin: String(l.checkin ?? "").slice(0, 10),
      checkout: String(l.checkout ?? "").slice(0, 10),
      quartoPedido: l.quarto_pedido === "coletivo" ? "coletivo" : "individual",
      dividirCom: texto(l.dividir_com),
      quartoId: texto(l.quarto_id),
      reservado: !!(texto(l.localizador) || texto(l.reserva_descricao)),
      faturado: !!texto(l.fatura_id),
      valor: l.valor === null || l.valor === undefined ? null : Number(l.valor),
    }
  })
}

const encerrada = (s: SituacaoViagem) => s === "cancelada" || s === "recusada"
/** Quem cancelou antes da reserva não ocupa o quarto; depois dela, mantém a parte. */
const ocupa = (o: OcupanteQuarto) => !encerrada(o.situacao) || o.reservado

/** Todas as hospedagens dos quartos (inclusive as que já não ocupam). */
async function hospedagensDosQuartos(ids: string[]): Promise<OcupanteQuarto[]> {
  if (ids.length === 0) return []
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const linhas = await lerEmLotesPorIds<Linha>(ids, (fatia, de, ate) =>
    admin
      .from("viagens_itens")
      .select(COLUNAS_OCUPANTE)
      .eq("emp_proprietaria_id", emp)
      .in("quarto_id", fatia)
      .order("checkin")
      .order("id")
      .range(de, ate)
  )
  return mapOcupantes(linhas)
}

async function lerQuartos(ids: string[]): Promise<{ quartos: Map<string, Quarto>; todos: OcupanteQuarto[] }> {
  const unicos = [...new Set(ids)]
  if (unicos.length === 0) return { quartos: new Map(), todos: [] }
  const admin = await createAdminClient()
  const [{ data, error }, todos] = await Promise.all([
    admin
      .from("viagens_quartos")
      .select("id, fornecedor_id, localizador, reserva_descricao, reserva_endereco, voucher, valor_total, divisao")
      .eq("emp_proprietaria_id", await tenantAtual())
      .in("id", unicos),
    hospedagensDosQuartos(unicos),
  ])
  if (error) throw Object.assign(new Error(mensagemErro(error)), { code: error.code })
  const quartos = new Map(
    ((data ?? []) as Linha[]).map((q) => [
      String(q.id),
      {
        id: String(q.id),
        fornecedorId: texto(q.fornecedor_id),
        localizador: texto(q.localizador),
        reservaDescricao: texto(q.reserva_descricao),
        reservaEndereco: texto(q.reserva_endereco),
        voucher: texto(q.voucher),
        valorTotal: q.valor_total === null || q.valor_total === undefined ? null : Number(q.valor_total),
        divisao: (q.divisao === "noites" || q.divisao === "manual" ? q.divisao : "igual") as DivisaoQuarto,
        reservado: !!(texto(q.localizador) || texto(q.reserva_descricao)),
        ocupantes: todos.filter((o) => o.quartoId === String(q.id) && ocupa(o)),
      },
    ])
  )
  return { quartos, todos }
}

export type PainelQuartos = {
  disponivel: boolean
  /** Por hospedagem da viagem: o quarto em que está e quem pode entrar nele. */
  porItem: Map<string, { eu: OcupanteQuarto; quarto: Quarto | null; candidatos: OcupanteQuarto[] }>
}

/**
 * Quartos e sugestões de uma viagem, para o atendimento. Sugestão é qualquer
 * hospedagem de outra viagem, ainda não faturada, com ao menos uma noite em
 * comum; mesma cidade, preferência e quem pediu coletivo vêm primeiro.
 */
export async function quartosDaViagem(viagem: Viagem): Promise<PainelQuartos> {
  const vazio: PainelQuartos = { disponivel: false, porItem: new Map() }
  const hospedagens = viagem.itens.filter((i) => i.tipo === "hospedagem" && i.checkin && i.checkout)
  if (hospedagens.length === 0) return vazio
  const admin = await createAdminClient()
  try {
    const de = hospedagens.map((i) => i.checkin!).sort()[0]
    const ate = hospedagens.map((i) => i.checkout!).sort().at(-1)!
    const { data, error } = await admin
      .from("viagens_itens")
      .select(COLUNAS_OCUPANTE)
      .eq("emp_proprietaria_id", await tenantAtual())
      .eq("tipo", "hospedagem")
      .lt("checkin", ate)
      .gt("checkout", de)
      .order("checkin")
      .order("id")
      .limit(1000)
    if (error) throw Object.assign(new Error(mensagemErro(error)), { code: error.code })
    const perto = await mapOcupantes((data ?? []) as Linha[])
    const { quartos } = await lerQuartos(
      perto.filter((o) => o.viagemId === viagem.id && o.quartoId).map((o) => o.quartoId!)
    )
    const porItem: PainelQuartos["porItem"] = new Map()
    for (const i of hospedagens) {
      const eu = perto.find((o) => o.itemId === i.id)
      if (!eu) continue
      const quarto = eu.quartoId ? (quartos.get(eu.quartoId) ?? null) : null
      const dentro = new Set(quarto?.ocupantes.map((o) => o.itemId) ?? [])
      const candidatos = perto
        .filter(
          (o) =>
            o.viagemId !== viagem.id &&
            !dentro.has(o.itemId) &&
            !o.faturado &&
            !encerrada(o.situacao) &&
            estadiasSeCruzam(eu, o)
        )
        .sort((a, b) => pesoDaSugestao(eu, b) - pesoDaSugestao(eu, a) || a.nome.localeCompare(b.nome, "pt-BR"))
      porItem.set(i.id, { eu, quarto, candidatos })
    }
    return { disponivel: true, porItem }
  } catch (e) {
    if (!esquemaAusente(e as { code?: string })) console.error("quartosDaViagem:", e)
    return vazio
  }
}

/** Valor total e divisão de cada quarto (a fatura parte deles). */
export async function resumoDosQuartos(
  ids: string[]
): Promise<Map<string, { valorTotal: number | null; divisao: DivisaoQuarto }>> {
  if (ids.length === 0) return new Map()
  const { quartos } = await lerQuartos(ids)
  return new Map([...quartos].map(([id, q]) => [id, { valorTotal: q.valorTotal, divisao: q.divisao }]))
}

/** Com quem cada hospedagem divide o quarto (só depois de reservado), por id do item. */
export async function colegasDeQuarto(itens: ItemViagem[]): Promise<Map<string, string[]>> {
  const comQuarto = itens.filter((i) => i.quartoId && i.reservado)
  if (comQuarto.length === 0) return new Map()
  try {
    const todos = (await hospedagensDosQuartos(comQuarto.map((i) => i.quartoId!))).filter(
      (o) => !encerrada(o.situacao)
    )
    return new Map(
      comQuarto.map((i) => [
        i.id,
        todos.filter((o) => o.quartoId === i.quartoId && o.itemId !== i.id).map((o) => o.nome),
      ])
    )
  } catch (e) {
    console.error("colegasDeQuarto:", e)
    return new Map()
  }
}

// ── Escrita ─────────────────────────────────────────────────────────────────

export type GravacaoQuarto = {
  quartoId: string | null
  /** Hospedagens que ficam no quarto. */
  itens: string[]
  divisao: DivisaoQuarto
  /** Divisão à mão: parte de cada hospedagem, em reais. */
  partes: Record<string, number>
  fornecedorId: string | null
  localizador: string | null
  reservaDescricao: string | null
  reservaEndereco: string | null
  valorTotal: number | null
  voucher: File | null
  removerVoucher: boolean
  avisar: boolean
}

const centavos = (v: number) => Math.round(v * 100)

type Solto = { id: string; de: string | null; limpar: boolean; valor?: number | null }

/** O quarto no formato da função do banco, com a parte de cada ocupante. */
function linhaDoQuarto(
  q: Omit<Quarto, "id" | "ocupantes" | "reservado">,
  id: string | null,
  ocupantes: OcupanteQuarto[],
  partes?: Record<string, number>
) {
  const reservado = !!(q.localizador || q.reservaDescricao)
  let valores: (number | null)[] = ocupantes.map(() => null)
  if (reservado && q.valorTotal !== null) {
    valores = (
      q.divisao === "manual" && partes
        ? ocupantes.map((o) => centavos(partes[o.itemId] ?? 0))
        : dividirCentavos(
            centavos(q.valorTotal),
            ocupantes.map((o) => (q.divisao === "noites" ? noitesDe(o.checkin, o.checkout) : 1))
          )
    ).map((c) => c / 100)
  }
  return {
    id,
    reservado,
    cidade: ocupantes[0]?.cidade ?? null,
    checkin: ocupantes.map((o) => o.checkin).sort()[0] ?? null,
    checkout: ocupantes.map((o) => o.checkout).sort().at(-1) ?? null,
    fornecedor_id: q.fornecedorId,
    localizador: q.localizador,
    reserva_descricao: q.reservaDescricao,
    reserva_endereco: q.reservaEndereco,
    voucher: q.voucher,
    valor_total: q.valorTotal,
    divisao: q.divisao,
    itens: ocupantes.map((o, i) => ({ id: o.itemId, de: o.quartoId, valor: valores[i] })),
  }
}

async function gravar(
  quartos: ReturnType<typeof linhaDoQuarto>[],
  soltos: Solto[],
  usuarioId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.rpc("viagens_quartos_gravar", {
    p_emp: await tenantAtual(),
    p_usuario: usuarioId,
    p_quartos: quartos,
    p_soltos: soltos,
  })
  if (error) {
    if (esquemaAusente(error) || error.code === "PGRST202") return { erro: AVISO_INDISPONIVEL }
    return { erro: `Não foi possível gravar o quarto: ${mensagemErro(error)}` }
  }
  return {}
}

/**
 * Monta ou altera um quarto: quem fica, a reserva e a divisão do valor. Quem
 * veio de outro quarto é movido (o valor de lá se redivide entre os que
 * ficaram; sobrando um só, o quarto de lá vira a hospedagem individual dele,
 * com o valor inteiro). Quem saiu de um quarto reservado volta a "Falta
 * reservar". Devolve as viagens tocadas e quantos e-mails saíram.
 */
export async function gravarQuarto(
  g: GravacaoQuarto,
  usuarioId: string
): Promise<{ erro?: string; viagens?: string[]; soltos?: string[]; avisados?: number }> {
  const ids = [...new Set(g.itens)]
  if (ids.length < 2) {
    return {
      erro: g.quartoId
        ? "Um quarto dividido precisa de pelo menos duas pessoas. Para separar todos, use Desfazer quarto."
        : "Marque pelo menos mais uma pessoa para dividir o quarto.",
    }
  }
  if (g.valorTotal !== null && (!Number.isFinite(g.valorTotal) || g.valorTotal < 0)) {
    return { erro: "Valor inválido." }
  }
  const reservar = !!(g.localizador || g.reservaDescricao)
  if (!reservar && (g.valorTotal !== null || g.fornecedorId || g.reservaEndereco || g.voucher?.size)) {
    return { erro: "Informe o número da reserva ou descreva a reserva." }
  }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let escolhidos: OcupanteQuarto[]
  let lidos: Awaited<ReturnType<typeof lerQuartos>>
  try {
    const { data, error } = await admin
      .from("viagens_itens")
      .select(COLUNAS_OCUPANTE)
      .eq("emp_proprietaria_id", emp)
      .eq("tipo", "hospedagem")
      .in("id", ids)
    if (error) throw Object.assign(new Error(mensagemErro(error)), { code: error.code })
    const mapa = new Map((await mapOcupantes((data ?? []) as Linha[])).map((o) => [o.itemId, o]))
    escolhidos = ids.flatMap((id) => mapa.get(id) ?? [])
    lidos = await lerQuartos(
      [g.quartoId, ...escolhidos.map((o) => o.quartoId)].filter((v): v is string => !!v)
    )
  } catch (e) {
    if (esquemaAusente(e as { code?: string })) return { erro: AVISO_INDISPONIVEL }
    throw e
  }
  if (escolhidos.length !== ids.length) {
    return { erro: "Uma das hospedagens não existe mais — recarregue a página." }
  }
  const { quartos, todos } = lidos
  const atual = g.quartoId ? quartos.get(g.quartoId) : null
  if (g.quartoId && !atual) return { erro: "Este quarto não existe mais — recarregue a página." }
  if (atual?.reservado && !reservar) {
    return { erro: "Informe o número da reserva ou descreva a reserva. Para desistir dela, use Desfazer quarto." }
  }
  const envolvidos = [...escolhidos, ...todos]
  if (envolvidos.some((o) => o.faturado)) {
    return { erro: "Alguém deste quarto já está numa fatura — desfaça a fatura para mudar o quarto." }
  }
  const parada = escolhidos.find((o) => encerrada(o.situacao) && o.quartoId !== g.quartoId)
  if (parada) return { erro: `A viagem de ${parada.nome} foi encerrada — não entra no quarto.` }
  if (new Set(escolhidos.map((o) => o.viagemId)).size !== escolhidos.length) {
    return { erro: "Duas hospedagens da mesma viagem não dividem um quarto." }
  }
  for (const [n, o] of escolhidos.entries()) {
    if (!escolhidos.some((x, m) => m !== n && estadiasSeCruzam(o, x))) {
      return { erro: `As datas de ${o.nome} não coincidem com as de ninguém do quarto.` }
    }
  }
  if (reservar && g.divisao === "manual") {
    if (g.valorTotal === null) return { erro: "Informe o valor total para dividir à mão." }
    const partes = escolhidos.map((o) => g.partes[o.itemId])
    if (partes.some((p) => !Number.isFinite(p) || p < 0)) return { erro: "Informe a parte de cada pessoa." }
    const soma = partes.reduce((s, p) => s + centavos(p), 0)
    if (soma !== centavos(g.valorTotal)) {
      const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",")
      return { erro: `As partes somam R$ ${reais(soma)}, e o total é R$ ${reais(centavos(g.valorTotal))}.` }
    }
  }

  let voucher = g.removerVoucher ? null : (atual?.voucher ?? null)
  if (reservar && g.voucher && g.voucher.size > 0) {
    const { caminho, erro } = await subirComprovanteCompras(`viagens/quartos/${g.quartoId ?? ids[0]}`, g.voucher)
    if (erro) return { erro: erro.replace("A nota deve ser", "O voucher deve ser") }
    voucher = caminho ?? null
  }

  const novo = {
    fornecedorId: g.fornecedorId,
    localizador: g.localizador,
    reservaDescricao: g.reservaDescricao,
    reservaEndereco: g.reservaEndereco,
    voucher,
    valorTotal: g.valorTotal,
    divisao: g.divisao,
  }
  const linhas = [linhaDoQuarto(novo, g.quartoId, escolhidos, g.partes)]
  // Quem sai de um quarto reservado para um sem reserva não leva a de lá. A
  // função do banco só limpa quem fica sem quarto: a passagem por um quarto
  // provisório em branco apaga a reserva, e ela mesma exclui o que fica vazio.
  const semReserva = reservar
    ? []
    : escolhidos.filter(
        (o) => o.reservado && o.quartoId && o.quartoId !== g.quartoId && quartos.get(o.quartoId)?.reservado
      )
  if (semReserva.length) {
    const emBranco = { ...novo, voucher: null, valorTotal: null, divisao: "igual" as const }
    linhas.unshift({ ...linhaDoQuarto(emBranco, null, semReserva), reservado: true })
  }
  const ficam = new Set(ids)
  const soltos: Solto[] = todos
    .filter((o) => g.quartoId && o.quartoId === g.quartoId && !ficam.has(o.itemId))
    .map((o) => ({ id: o.itemId, de: o.quartoId, limpar: !!atual?.reservado && o.reservado }))

  // Quartos de onde alguém saiu: redivide, ou desmancha se sobrou um.
  for (const origem of quartos.values()) {
    if (origem.id === g.quartoId) continue
    const restam = origem.ocupantes.filter((o) => !ficam.has(o.itemId))
    const foraDeUso = todos.filter((o) => o.quartoId === origem.id && !ocupa(o))
    soltos.push(...foraDeUso.map((o) => ({ id: o.itemId, de: o.quartoId, limpar: false })))
    if (restam.length >= 2) {
      const divisao = origem.divisao === "manual" ? "igual" : origem.divisao
      linhas.push(linhaDoQuarto({ ...origem, divisao }, origem.id, restam))
    } else {
      soltos.push(
        ...restam.map((o) => ({
          id: o.itemId,
          de: o.quartoId,
          limpar: false,
          valor: origem.reservado ? origem.valorTotal : null,
        }))
      )
    }
  }

  const { erro } = await gravar(linhas, soltos, usuarioId)
  if (erro) return { erro }

  const viagens = [...new Set(envolvidos.map((o) => o.viagemId))]
  let avisados: number | undefined
  if (reservar) {
    // Primeira reserva de uma viagem "solicitada": passa a "em atendimento".
    const solicitadas = escolhidos.filter((o) => o.situacao === "solicitada").map((o) => o.viagemId)
    if (solicitadas.length) {
      const { error } = await admin
        .from("viagens_solicitacoes")
        .update({ situacao: "em_atendimento", atendido_por: usuarioId, updated_at: new Date().toISOString() })
        .in("id", solicitadas)
        .eq("emp_proprietaria_id", emp)
        .eq("situacao", "solicitada")
      if (error) console.error("gravarQuarto: situação:", error.message)
    }
    const mudou =
      !atual ||
      (["fornecedorId", "localizador", "reservaDescricao", "reservaEndereco", "voucher"] as const).some(
        (c) => atual[c] !== novo[c]
      )
    const antes = new Set(atual?.ocupantes.map((o) => o.itemId) ?? [])
    const trocouGente = escolhidos.some((o) => !antes.has(o.itemId)) || soltos.some((s) => antes.has(s.id))
    if (g.avisar && (mudou || trocouGente)) {
      avisados = 0
      for (const o of escolhidos.filter((x) => x.situacao === "atendida")) {
        const v = await buscarViagem(o.viagemId)
        const item = v?.itens.find((i) => i.id === o.itemId)
        if (v && item) avisados += await avisarRemarcacao(v, item)
      }
    }
  }
  const nomes = todos
    .filter((o) => semReserva.some((s) => s.itemId === o.itemId) || soltos.some((s) => s.id === o.itemId && s.limpar))
    .map((o) => o.nome)
  return { viagens, soltos: nomes, avisados }
}

/** Separa todos: cada um volta a um quarto só dele e, se havia reserva, a "Falta reservar". */
export async function desfazerQuarto(
  quartoId: string,
  usuarioId: string
): Promise<{ erro?: string; viagens?: string[] }> {
  const { quartos, todos } = await lerQuartos([quartoId])
  const quarto = quartos.get(quartoId)
  if (!quarto) return { erro: "Este quarto não existe mais — recarregue a página." }
  if (todos.some((o) => o.faturado)) {
    return { erro: "Alguém deste quarto já está numa fatura — desfaça a fatura para mudar o quarto." }
  }
  const { erro } = await gravar(
    [],
    todos.map((o) => ({ id: o.itemId, de: o.quartoId, limpar: quarto.reservado && o.reservado })),
    usuarioId
  )
  if (erro) return { erro }
  return { viagens: [...new Set(todos.map((o) => o.viagemId))] }
}
