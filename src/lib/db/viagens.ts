import "server-only"

import { avisarQuemPode, depoisDaResposta } from "@/lib/db/avisos"
import { botoesPendencia } from "@/lib/telegram-pendencias-fluxo"
import { esquemaAusente, hojeSP, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { listarDepartamentos } from "@/lib/db/compras"
import { diretoresParaDiaria } from "@/lib/db/diarias-diretoria"
import { listarEventos } from "@/lib/db/eventos"
import { funcionariosParaSelecao } from "@/lib/db/pessoal"
import { projetosAbertosParaTransferencia, projetosDosEventos } from "@/lib/db/projetos"
import { formatarData } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { semAcento } from "@/lib/texto"
import {
  type BeneficiarioViagem,
  type CriterioHorario,
  type FiltroViagens,
  type ItemViagemEntrada,
  type ModalPassagem,
  type QuartoPedido,
  type SituacaoViagem,
  type TipoItemViagem,
  validarItensViagem,
} from "@/lib/viagens-constantes"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Viagens — passagens e hospedagens pedidas para diretor, funcionário ou
 * convidado. Uma solicitação é a viagem inteira; cada trecho ou estadia é um
 * item (`viagens_itens`). A gestão atende com agências e fatura pela estrutura
 * de Aquisição (fases 2 e 3). Leituras degradam com `disponivel: false` até
 * supabase/viagens.sql rodar.
 */

export type ItemViagem = {
  id: string
  tipo: TipoItemViagem
  ordem: number
  modal: ModalPassagem | null
  origem: string | null
  destino: string | null
  dataViagem: string | null
  saidaCriterio: CriterioHorario | null
  saidaHora: string | null
  chegadaCriterio: CriterioHorario | null
  chegadaHora: string | null
  bagagemExtra: boolean
  bagagemDescricao: string | null
  cidade: string | null
  checkin: string | null
  checkout: string | null
  /** Hospedagem: quarto pedido (individual | coletivo) — só indicação. */
  quartoPedido: QuartoPedido
  /** Hospedagem em quarto coletivo: com quem a pessoa prefere dividir. */
  dividirCom: string | null
  necessidadesEspeciais: string | null
  observacoes: string | null
  fornecedorId: string | null
  /** Agência ou operadora que emitiu a reserva. */
  fornecedorNome: string | null
  localizador: string | null
  reservaDescricao: string | null
  valor: number | null
  /** Caminho do bilhete/voucher no bucket `compras`. */
  voucher: string | null
  /** A gestão já registrou a reserva deste item. */
  reservado: boolean
  /** Fatura da agência que cobrou o item (viagens-faturas.sql). */
  faturaId: string | null
  /** Horários reservados (passagem) e endereço do hotel (hospedagem). */
  reservaPartida: string | null
  reservaChegada: string | null
  /** Chegada em outro dia (ônibus ou voo noturno). */
  reservaChegadaData: string | null
  reservaEndereco: string | null
  /** Hospedagem: quarto dividido em que a pessoa está (viagens-quartos.ts). */
  quartoId: string | null
}

export type Viagem = {
  id: string
  numero: number | null
  beneficiarioTipo: BeneficiarioViagem
  beneficiarioUsuarioId: string | null
  /** Nome de quem viaja — do usuário ou do convidado. */
  beneficiarioNome: string
  convidadoCpf: string | null
  convidadoNascimento: string | null
  convidadoEmail: string | null
  convidadoTelefone: string | null
  solicitanteId: string | null
  solicitanteNome: string | null
  departamentoId: string | null
  departamentoNome: string | null
  eventoId: string | null
  eventoTitulo: string | null
  /** Evento de fora (congresso, audiência) — só o nome. */
  eventoExterno: string | null
  /** Projeto a que a viagem pertence (entra no gasto dele). */
  projetoId: string | null
  projetoTitulo: string | null
  motivo: string
  situacao: SituacaoViagem
  motivoSituacao: string | null
  atendidoPorNome: string | null
  atendidoEm: string | null
  createdAt: string
  itens: ItemViagem[]
  /** Primeira data da viagem (ida ou check-in) — ordena e resume a lista. */
  inicio: string | null
  /** Quando saiu o lembrete da véspera a quem viaja. */
  lembreteEm: string | null
}

const SELECT_VIAGEM =
  "id, numero, beneficiario_tipo, beneficiario_usuario_id, convidado_nome, convidado_cpf, convidado_nascimento, convidado_email, convidado_telefone, solicitante_id, departamento_id, evento_id, evento_externo, projeto_id, motivo, situacao, motivo_situacao, atendido_por, atendido_em, created_at, lembrete_em, empresa_departamentos(departamento), eventos(titulo), projeto(descricao_sumaria), viagens_itens(*, fornecedor:empresa!viagens_itens_fornecedor_id_fkey(nome_fantasia, nome_razao))"

function hora(v: unknown): string | null {
  const s = texto(v)
  return s ? s.slice(0, 5) : null
}

export function mapItem(i: Record<string, unknown>): ItemViagem {
  return {
    id: String(i.id),
    tipo: i.tipo as TipoItemViagem,
    ordem: Number(i.ordem ?? 0),
    modal: (i.modal as ModalPassagem | null) ?? null,
    origem: texto(i.origem),
    destino: texto(i.destino),
    dataViagem: texto(i.data_viagem),
    saidaCriterio: (i.saida_criterio as CriterioHorario | null) ?? null,
    saidaHora: hora(i.saida_hora),
    chegadaCriterio: (i.chegada_criterio as CriterioHorario | null) ?? null,
    chegadaHora: hora(i.chegada_hora),
    bagagemExtra: i.bagagem_extra === true,
    bagagemDescricao: texto(i.bagagem_descricao),
    cidade: texto(i.cidade),
    checkin: texto(i.checkin),
    checkout: texto(i.checkout),
    quartoPedido: i.quarto_pedido === "coletivo" ? "coletivo" : "individual",
    dividirCom: texto(i.dividir_com),
    necessidadesEspeciais: texto(i.necessidades_especiais),
    observacoes: texto(i.observacoes),
    fornecedorId: texto(i.fornecedor_id),
    fornecedorNome: nomeEmpresa(i.fornecedor),
    localizador: texto(i.localizador),
    reservaDescricao: texto(i.reserva_descricao),
    valor: i.valor === null || i.valor === undefined ? null : Number(i.valor),
    voucher: texto(i.voucher),
    reservado: !!(texto(i.localizador) || texto(i.reserva_descricao)),
    faturaId: texto(i.fatura_id),
    reservaPartida: hora(i.reserva_partida),
    reservaChegada: hora(i.reserva_chegada),
    reservaChegadaData: texto(i.reserva_chegada_data),
    reservaEndereco: texto(i.reserva_endereco),
    quartoId: texto(i.quarto_id),
  }
}

function nomeEmpresa(v: unknown): string | null {
  const e = v as { nome_fantasia?: unknown; nome_razao?: unknown } | null
  return e ? (texto(e.nome_fantasia) ?? texto(e.nome_razao)) : null
}

async function normalizar(linhas: Record<string, unknown>[]): Promise<Viagem[]> {
  const nomes = await nomesDosUsuarios(
    linhas
      .flatMap((l) => [
        texto(l.beneficiario_usuario_id),
        texto(l.solicitante_id),
        texto(l.atendido_por),
      ])
      .filter((v): v is string => !!v)
  )
  return linhas.map((l) => {
    const itens = ((l.viagens_itens ?? []) as Record<string, unknown>[])
      .map(mapItem)
      .sort((a, b) => a.ordem - b.ordem)
    const datas = itens
      .map((i) => (i.tipo === "passagem" ? i.dataViagem : i.checkin))
      .filter((d): d is string => !!d)
      .sort()
    const beneficiarioUsuarioId = texto(l.beneficiario_usuario_id)
    const solicitanteId = texto(l.solicitante_id)
    const depto = l.empresa_departamentos as { departamento?: string } | null
    const evento = l.eventos as { titulo?: string } | null
    return {
      id: String(l.id),
      numero: l.numero === null || l.numero === undefined ? null : Number(l.numero),
      beneficiarioTipo: l.beneficiario_tipo as BeneficiarioViagem,
      beneficiarioUsuarioId,
      beneficiarioNome:
        texto(l.convidado_nome) ??
        (beneficiarioUsuarioId ? nomes.get(beneficiarioUsuarioId) : null) ??
        "(sem nome)",
      convidadoCpf: texto(l.convidado_cpf),
      convidadoNascimento: texto(l.convidado_nascimento),
      convidadoEmail: texto(l.convidado_email),
      convidadoTelefone: texto(l.convidado_telefone),
      solicitanteId,
      solicitanteNome: solicitanteId ? (nomes.get(solicitanteId) ?? null) : null,
      departamentoId: texto(l.departamento_id),
      departamentoNome: texto(depto?.departamento),
      eventoId: texto(l.evento_id),
      eventoTitulo: texto(evento?.titulo),
      eventoExterno: texto(l.evento_externo),
      projetoId: texto(l.projeto_id),
      projetoTitulo: texto((l.projeto as { descricao_sumaria?: string } | null)?.descricao_sumaria),
      motivo: String(l.motivo ?? ""),
      situacao: l.situacao as SituacaoViagem,
      motivoSituacao: texto(l.motivo_situacao),
      atendidoPorNome: texto(l.atendido_por) ? (nomes.get(String(l.atendido_por)) ?? null) : null,
      atendidoEm: texto(l.atendido_em),
      createdAt: String(l.created_at),
      itens,
      inicio: datas[0] ?? null,
      lembreteEm: texto(l.lembrete_em),
    }
  })
}

// ── Leituras ────────────────────────────────────────────────────────────────

/**
 * Viagens em que a pessoa VIAJA. As que a gestão lançou por outros ficam de
 * fora — senão a lista de quem opera Viagens seria a de todo mundo.
 */
export async function minhasViagens(usuarioId: string): Promise<{
  disponivel: boolean
  viagens: Viagem[]
}> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("viagens_solicitacoes")
    .select(SELECT_VIAGEM)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("beneficiario_usuario_id", usuarioId)
    .order("created_at", { ascending: false })
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, viagens: [] }
    throw new Error(`Falha ao listar suas viagens: ${mensagemErro(error)}`)
  }
  return { disponivel: true, viagens: await normalizar((data ?? []) as Record<string, unknown>[]) }
}

/** Viagens que a pessoa pediu para outra pessoa viajar (inclusive convidado). */
export async function viagensPedidasParaTerceiros(usuarioId: string): Promise<Viagem[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("viagens_solicitacoes")
    .select(SELECT_VIAGEM)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("solicitante_id", usuarioId)
    .or(`beneficiario_usuario_id.is.null,beneficiario_usuario_id.neq.${usuarioId}`)
    .order("created_at", { ascending: false })
  if (error) {
    if (esquemaAusente(error)) return []
    throw new Error(`Falha ao listar as viagens pedidas: ${mensagemErro(error)}`)
  }
  return normalizar((data ?? []) as Record<string, unknown>[])
}

/**
 * Todas as viagens do tenant, mais recentes primeiro (gestão). Em páginas de
 * 1.000: sem `.range` o PostgREST corta em 1.000 linhas calado.
 */
export async function listarViagens(): Promise<{ disponivel: boolean; viagens: Viagem[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const linhas: Record<string, unknown>[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await admin
      .from("viagens_solicitacoes")
      .select(SELECT_VIAGEM)
      .eq("emp_proprietaria_id", emp)
      .order("created_at", { ascending: false })
      .range(de, de + 999)
    if (error) {
      if (esquemaAusente(error)) return { disponivel: false, viagens: [] }
      throw new Error(`Falha ao listar as viagens: ${mensagemErro(error)}`)
    }
    linhas.push(...((data ?? []) as Record<string, unknown>[]))
    if (!data || data.length < 1000) break
  }
  return { disponivel: true, viagens: await normalizar(linhas) }
}

/**
 * Filtro da lista da gestão. Tipo: a viagem tem ao menos um item daquele
 * tipo. Período: pela primeira data da viagem (ida ou check-in).
 */
export function filtrarViagens(
  viagens: Viagem[],
  filtro: FiltroViagens,
  /** Viagens com pedido de alteração/cancelamento sem resposta (filtro `alteracao`). */
  comAlteracao: ReadonlySet<string> = new Set()
): Viagem[] {
  const busca = filtro.pessoa ? semAcento(filtro.pessoa).trim() : ""
  // "12" ou "nº 12" acha a viagem pelo número; o resto, pelo texto.
  const numero = /^(n[º°o.]?\s*)?\d+$/.test(busca) ? Number(busca.replace(/\D/g, "")) : null
  const textoDaViagem = (v: Viagem) =>
    semAcento(
      [
        v.beneficiarioNome,
        v.motivo,
        v.eventoTitulo,
        v.eventoExterno,
        v.solicitanteNome,
        ...v.itens.flatMap((i) => [i.origem, i.destino, i.cidade, i.localizador, i.fornecedorNome]),
      ]
        .filter(Boolean)
        .join(" | ")
    )
  const filtradas = viagens.filter(
    (v) =>
      (!busca || v.numero === numero || textoDaViagem(v).includes(busca)) &&
      (!filtro.alteracao || comAlteracao.has(v.id)) &&
      (!filtro.tipo || v.itens.some((i) => i.tipo === filtro.tipo)) &&
      (!filtro.situacao ||
        (filtro.situacao === "abertas"
          ? v.situacao === "solicitada" || v.situacao === "em_atendimento"
          : v.situacao === filtro.situacao)) &&
      (!filtro.quadro || v.beneficiarioTipo === filtro.quadro) &&
      (!filtro.eventoId || v.eventoId === filtro.eventoId) &&
      (!filtro.fornecedorId || v.itens.some((i) => i.fornecedorId === filtro.fornecedorId)) &&
      (!filtro.de || (v.inicio !== null && v.inicio >= filtro.de)) &&
      (!filtro.ate || (v.inicio !== null && v.inicio <= filtro.ate))
  )
  if (filtro.ordem !== "viagem") return filtradas
  // Viagem mais próxima primeiro; as que já passaram (e as sem data) no fim.
  const hoje = hojeSP()
  const grupo = (v: Viagem) => (!v.inicio ? 2 : v.inicio >= hoje ? 0 : 1)
  return [...filtradas].sort((a, b) => {
    const g = grupo(a) - grupo(b)
    if (g !== 0) return g
    const [x, y] = [a.inicio ?? "", b.inicio ?? ""]
    // Por vir: a mais próxima primeiro. Passadas: a mais recente primeiro.
    return grupo(a) === 0 ? x.localeCompare(y) : y.localeCompare(x)
  })
}

export async function buscarViagem(id: string): Promise<Viagem | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("viagens_solicitacoes")
    .select(SELECT_VIAGEM)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao buscar a viagem: ${mensagemErro(error)}`)
  }
  if (!data) return null
  const [viagem] = await normalizar([data as Record<string, unknown>])
  return viagem ?? null
}

/** Departamentos, eventos que ainda não terminaram e projetos em andamento, para os selects do pedido. */
export async function opcoesDoFormViagem(): Promise<{
  departamentos: { id: string; nome: string }[]
  /** projetoId: o projeto do evento, que o pedido sugere. */
  eventos: { id: string; nome: string; projetoId: string | null }[]
  projetos: { id: string; nome: string }[]
}> {
  const [departamentos, { eventos }, projetos] = await Promise.all([
    listarDepartamentos(),
    listarEventos({ situacao: "publicado" }).catch(() => ({ eventos: [] })),
    projetosAbertosParaTransferencia().catch(() => []),
  ])
  const hoje = hojeSP()
  const futuros = eventos.filter((e) => (e.termino ?? e.inicio ?? hoje).slice(0, 10) >= hoje)
  const projetoDoEvento = await projetosDosEventos(futuros.map((e) => e.id)).catch(() => new Map<string, string>())
  return {
    departamentos,
    projetos: projetos.map((p) => ({ id: p.id, nome: p.titulo })),
    eventos: futuros.map((e) => ({
      id: e.id,
      nome: `${e.titulo ?? "(sem título)"}${e.inicio ? ` — ${formatarData(e.inicio)}` : ""}`,
      projetoId: projetoDoEvento.get(e.id) ?? null,
    })),
  }
}

/** Diretores e funcionários que podem ser escolhidos no pedido por outra pessoa. */
export async function pessoasParaViagem(): Promise<{
  diretores: { usuarioId: string; nome: string; departamentoId: string | null }[]
  funcionarios: { usuarioId: string; nome: string; departamentoId: string | null }[]
}> {
  const [diretores, funcionarios] = await Promise.all([
    diretoresParaDiaria().catch(() => []),
    funcionariosParaSelecao().catch(() => []),
  ])
  return {
    diretores: diretores.map((d) => ({
      usuarioId: d.usuarioId,
      nome: d.cargo ? `${d.nome} — ${d.cargo}` : d.nome,
      departamentoId: d.departamentoId,
    })),
    funcionarios: funcionarios.map((f) => ({
      usuarioId: f.usuarioId,
      nome: f.nome,
      departamentoId: null,
    })),
  }
}

// ── Escrita ─────────────────────────────────────────────────────────────────

/**
 * Lê do formulário quem vai viajar quando o pedido é por outra pessoa, e
 * confere que ela é mesmo do quadro escolhido.
 */
export async function lerBeneficiarioDoForm(formData: FormData): Promise<
  | {
      beneficiarioTipo: BeneficiarioViagem
      beneficiarioUsuarioId: string | null
      convidado?: NovaViagem["convidado"]
      departamentoDaPessoa: string | null
    }
  | { erro: string }
> {
  const tipo = String(formData.get("beneficiario_tipo") ?? "")
  if (tipo === "convidado") {
    const nome = String(formData.get("convidado_nome") ?? "").trim()
    const email = String(formData.get("convidado_email") ?? "").trim()
    if (!nome) return { erro: "Informe o nome do convidado." }
    if (!email || !email.includes("@")) {
      return { erro: "Informe o e-mail do convidado — é por ele que vai o aviso das reservas." }
    }
    const cpf = String(formData.get("convidado_cpf") ?? "").replace(/\D/g, "")
    if (cpf && cpf.length !== 11) return { erro: "O CPF do convidado deve ter 11 dígitos." }
    return {
      beneficiarioTipo: "convidado",
      beneficiarioUsuarioId: null,
      convidado: {
        nome,
        email,
        cpf: cpf || null,
        nascimento: String(formData.get("convidado_nascimento") ?? "").trim() || null,
        telefone: String(formData.get("convidado_telefone") ?? "").trim() || null,
      },
      departamentoDaPessoa: null,
    }
  }
  if (tipo !== "diretor" && tipo !== "funcionario") return { erro: "Escolha quem vai viajar." }

  const usuarioId = String(formData.get("beneficiario_usuario_id") ?? "").trim()
  if (!usuarioId) return { erro: "Escolha quem vai viajar." }
  if (tipo === "diretor") {
    const diretor = (await diretoresParaDiaria()).find((d) => d.usuarioId === usuarioId)
    if (!diretor) return { erro: "Esta pessoa não é diretor(a) em exercício." }
    return {
      beneficiarioTipo: "diretor",
      beneficiarioUsuarioId: usuarioId,
      departamentoDaPessoa: diretor.departamentoId,
    }
  }
  const funcionarios = await funcionariosParaSelecao()
  if (!funcionarios.some((f) => f.usuarioId === usuarioId)) {
    return { erro: "Esta pessoa não é funcionário(a) com vínculo em vigor." }
  }
  return { beneficiarioTipo: "funcionario", beneficiarioUsuarioId: usuarioId, departamentoDaPessoa: null }
}

export type NovaViagem = {
  beneficiarioTipo: BeneficiarioViagem
  beneficiarioUsuarioId: string | null
  convidado?: {
    nome: string
    cpf: string | null
    nascimento: string | null
    email: string | null
    telefone: string | null
  }
  solicitanteId: string
  departamentoId: string | null
  eventoId: string | null
  /** Evento de fora; vale quando eventoId é nulo. */
  eventoExterno?: string | null
  /** Projeto da viagem (opcional): as passagens e hospedagens entram no gasto dele. */
  projetoId?: string | null
  motivo: string
  itens: ItemViagemEntrada[]
}

function linhaDoItem(item: ItemViagemEntrada, ordem: number): Record<string, unknown> {
  const comum = {
    tipo: item.tipo,
    ordem,
    necessidades_especiais: item.necessidades,
    observacoes: item.observacoes,
    // Também na passagem: numa inserção em lote, a coluna ausente vira NULL (e é NOT NULL).
    quarto_pedido: item.tipo === "hospedagem" ? item.quartoPedido : "individual",
    dividir_com: item.tipo === "hospedagem" ? item.dividirCom : null,
  }
  if (item.tipo === "passagem") {
    return {
      ...comum,
      modal: item.modal,
      origem: item.origem,
      destino: item.destino,
      data_viagem: item.data,
      saida_criterio: item.saidaCriterio,
      saida_hora: item.saidaHora,
      chegada_criterio: item.chegadaCriterio,
      chegada_hora: item.chegadaHora,
      bagagem_extra: item.bagagemExtra,
      bagagem_descricao: item.bagagemDescricao,
    }
  }
  // Numa inserção em lote, o PostgREST põe NULL (e não o default) nas colunas
  // que só aparecem nas outras linhas — bagagem_extra é NOT NULL.
  return {
    ...comum,
    cidade: item.cidade,
    checkin: item.checkin,
    checkout: item.checkout,
    bagagem_extra: false,
  }
}

/** Lê os itens que o formulário manda em JSON (campo `itens`) e valida. */
export function lerItensDoForm(
  formData: FormData,
  datasMantidas?: ReadonlySet<string>
): { itens: ItemViagemEntrada[] } | { erro: string } {
  let bruto: unknown
  try {
    bruto = JSON.parse(String(formData.get("itens") ?? "[]"))
  } catch {
    return { erro: "Não foi possível ler os itens da viagem." }
  }
  return validarItensViagem(bruto, hojeSP(), datasMantidas)
}

/**
 * O departamento que banca precisa ser um da entidade (o formulário manda o
 * id; sem conferir, um id qualquer ia parar na conta da fatura).
 */
export async function conferirDepartamento(id: string | null): Promise<string | null> {
  if (!id) return null
  if (!/^[0-9a-f-]{36}$/i.test(id)) return "Departamento não encontrado — escolha outro."
  // Direto na tabela, e não pela lista do formulário: o departamento padrão
  // de um diretor pode ser um antigo, que a lista esconde.
  const admin = await createAdminClient()
  const { data } = await admin
    .from("empresa_departamentos")
    .select("id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .maybeSingle()
  return data ? null : "Departamento não encontrado — escolha outro."
}

/** "id|data" de cada data que os itens da viagem já têm (ver validarItensViagem). */
export function datasDosItens(v: Viagem): Set<string> {
  return new Set(
    v.itens.flatMap((i) =>
      [i.dataViagem, i.checkin].filter((d): d is string => !!d).map((d) => `${i.id}|${d.slice(0, 10)}`)
    )
  )
}

/** Quem pode editar o pedido: a gestão enquanto está aberto; quem viaja ou pediu, só antes de começarem a atender. */
export function podeEditarViagem(v: Viagem, quem: { usuarioId: string; gestao: boolean }): boolean {
  if (quem.gestao) return v.situacao === "solicitada" || v.situacao === "em_atendimento"
  return (
    v.situacao === "solicitada" &&
    (v.beneficiarioUsuarioId === quem.usuarioId || v.solicitanteId === quem.usuarioId)
  )
}

/**
 * Edita o pedido: motivo, departamento, evento e os itens (corrigir data,
 * trecho, acrescentar ou tirar item). Quem viaja não muda — para outra pessoa,
 * é outro pedido; projeto também não (troca de projeto é transferência, na
 * página do projeto). Item já faturado não muda; item com reserva registrada
 * pode ser corrigido, mas não sai do pedido (a reserva tem custo).
 */
export async function editarViagem(
  id: string,
  dados: {
    motivo: string
    departamentoId: string | null
    eventoId: string | null
    eventoExterno: string | null
    itens: ItemViagemEntrada[]
  },
  quem: { usuarioId: string; gestao: boolean }
): Promise<{ erro?: string }> {
  const viagem = await buscarViagem(id)
  if (!viagem) return { erro: "Viagem não encontrada." }
  if (!podeEditarViagem(viagem, quem)) {
    return {
      erro: quem.gestao
        ? "Esta viagem já foi atendida ou encerrada — não dá mais para editar o pedido."
        : "O atendimento já começou — peça a alteração à equipe de viagens.",
    }
  }
  if (!dados.motivo.trim()) return { erro: "Descreva o motivo da viagem." }
  if (dados.itens.length === 0) return { erro: "Acrescente pelo menos uma passagem ou hospedagem." }
  const erroDepto = await conferirDepartamento(dados.departamentoId)
  if (erroDepto) return { erro: erroDepto }

  const atuais = new Map(viagem.itens.map((i) => [i.id, i]))
  for (const novo of dados.itens) {
    if (novo.id && !atuais.has(novo.id)) return { erro: "Um dos itens não é desta viagem — recarregue a página." }
  }
  const mantidos = new Set(dados.itens.map((i) => i.id).filter(Boolean))
  const saem = viagem.itens.filter((i) => !mantidos.has(i.id))
  const presa = saem.find((i) => i.faturaId || i.reservado)
  if (presa) {
    return {
      erro: `O item ${presa.ordem + 1} já tem reserva${presa.faturaId ? " faturada" : " registrada"} e não sai do pedido. Para desistir dele, cancele a viagem.`,
    }
  }
  const faturadoMexido = dados.itens.find((i) => {
    const antes = i.id ? atuais.get(i.id) : undefined
    if (!antes?.faturaId) return false
    return JSON.stringify(linhaDoItem(i, 0)) !== JSON.stringify(linhaDoItem(entradaDoItem(antes), 0))
  })
  if (faturadoMexido) return { erro: "Um item já faturado não pode ser alterado — desfaça a fatura antes." }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: alterada, error } = await admin
    .from("viagens_solicitacoes")
    .update({
      motivo: dados.motivo.trim(),
      departamento_id: dados.departamentoId,
      evento_id: dados.eventoId,
      evento_externo: dados.eventoId ? null : dados.eventoExterno,
      updated_at: new Date().toISOString(),
    })
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .eq("situacao", viagem.situacao)
    .select("id")
  if (error) return { erro: `Não foi possível salvar o pedido: ${mensagemErro(error)}` }
  if (!alterada?.length) return { erro: "Outra pessoa acabou de mudar esta viagem — recarregue." }

  if (saem.length) {
    const { error: e } = await admin
      .from("viagens_itens")
      .delete()
      .in("id", saem.map((i) => i.id))
      .is("fatura_id", null)
    if (e) return { erro: `Não foi possível tirar os itens: ${mensagemErro(e)}` }
  }
  for (const [ordem, item] of dados.itens.entries()) {
    const linha = linhaDoItem(item, ordem)
    const { error: e } = item.id
      ? await admin.from("viagens_itens").update({ ...linha, updated_at: new Date().toISOString() }).eq("id", item.id)
      : await admin.from("viagens_itens").insert({ ...linha, emp_proprietaria_id: emp, solicitacao_id: id })
    if (e) return { erro: `Não foi possível salvar o item ${ordem + 1}: ${mensagemErro(e)}` }
  }
  return {}
}

/** O item gravado de volta no formato de entrada (compara o que mudou e preenche o formulário). */
export function entradaDoItem(i: ItemViagem): ItemViagemEntrada {
  const comum = { id: i.id, necessidades: i.necessidadesEspeciais, observacoes: i.observacoes }
  if (i.tipo === "passagem") {
    return {
      ...comum,
      tipo: "passagem",
      modal: i.modal ?? "aerea",
      origem: i.origem ?? "",
      destino: i.destino ?? "",
      data: i.dataViagem ?? "",
      saidaCriterio: i.saidaCriterio,
      saidaHora: i.saidaHora,
      chegadaCriterio: i.chegadaCriterio,
      chegadaHora: i.chegadaHora,
      bagagemExtra: i.bagagemExtra,
      bagagemDescricao: i.bagagemDescricao,
    }
  }
  return {
    ...comum,
    tipo: "hospedagem",
    cidade: i.cidade ?? "",
    checkin: i.checkin ?? "",
    checkout: i.checkout ?? "",
    quartoPedido: i.quartoPedido,
    dividirCom: i.dividirCom,
  }
}

/** Grava a viagem e os itens; se os itens falharem, desfaz a solicitação. */
/**
 * `avisar: false` deixa o aviso à equipe por conta de quem chama — o
 * encaminhamento em lote dos Congressos manda um só aviso para o lote todo.
 */
export async function criarViagem(nova: NovaViagem, opcoes: { avisar?: boolean } = {}): Promise<{ erro?: string; id?: string }> {
  if (nova.itens.length === 0) return { erro: "Acrescente pelo menos uma passagem ou hospedagem." }
  if (nova.beneficiarioTipo === "convidado" && !nova.convidado?.nome) {
    return { erro: "Informe o nome do convidado." }
  }
  if (nova.beneficiarioTipo !== "convidado" && !nova.beneficiarioUsuarioId) {
    return { erro: "Escolha quem vai viajar." }
  }
  const erroDepto = await conferirDepartamento(nova.departamentoId)
  if (erroDepto) return { erro: erroDepto }

  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const { data: criada, error } = await admin
    .from("viagens_solicitacoes")
    .insert({
      emp_proprietaria_id: emp,
      beneficiario_tipo: nova.beneficiarioTipo,
      beneficiario_usuario_id:
        nova.beneficiarioTipo === "convidado" ? null : nova.beneficiarioUsuarioId,
      convidado_nome: nova.convidado?.nome ?? null,
      convidado_cpf: nova.convidado?.cpf ?? null,
      convidado_nascimento: nova.convidado?.nascimento ?? null,
      convidado_email: nova.convidado?.email ?? null,
      convidado_telefone: nova.convidado?.telefone ?? null,
      solicitante_id: nova.solicitanteId,
      departamento_id: nova.departamentoId,
      evento_id: nova.eventoId,
      evento_externo: nova.eventoId ? null : (nova.eventoExterno ?? null),
      ...(nova.projetoId ? { projeto_id: nova.projetoId } : {}),
      motivo: nova.motivo,
    })
    .select("id")
    .single()
  if (error || !criada) {
    if (error && esquemaAusente(error)) {
      // Falta aplicar supabase/viagens.sql.
      return { erro: "O módulo Viagens ainda não está ativado nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Não foi possível registrar a viagem: ${mensagemErro(error)}` }
  }
  const id = String(criada.id)

  const { error: erroItens } = await admin.from("viagens_itens").insert(
    nova.itens.map((item, i) => ({
      ...linhaDoItem(item, i),
      emp_proprietaria_id: emp,
      solicitacao_id: id,
    }))
  )
  if (erroItens) {
    await admin.from("viagens_solicitacoes").delete().eq("id", id)
    return { erro: `Não foi possível registrar os itens: ${mensagemErro(erroItens)}` }
  }

  if (opcoes.avisar === false) return { id }

  // Onda 2 (U2): quem atende viagens fica sabendo do pedido na hora.
  const ids = [nova.solicitanteId, nova.beneficiarioUsuarioId].filter((v): v is string => Boolean(v))
  const nomes = await nomesDosUsuarios(ids)
  const viajante =
    nova.beneficiarioTipo === "convidado"
      ? (nova.convidado?.nome ?? "convidado")
      : (nomes.get(nova.beneficiarioUsuarioId ?? "") ?? "alguém da entidade")
  depoisDaResposta(() =>
    avisarQuemPode("viagens_gestao", [], {
      texto: `Novo pedido de viagem para ${viajante} (${nova.itens.length} item${nova.itens.length === 1 ? "" : "ns"}): ${nova.motivo}`.slice(0, 300),
      link: `/painel/institucional/viagens/${id}`,
      evento: "pendencia_viagens",
      fila: "viagens",
      assunto: "Pedido de viagem a atender",
      exceto: nova.solicitanteId,
      // Abrir o atendimento ou recusar pelo Telegram (lib/telegram-pendencias.ts).
      telegramBotoes: botoesPendencia("vi", id),
    })
  )
  return { id }
}

/**
 * Cancela a viagem enquanto ninguém começou a atender. Quem pode: quem viaja
 * ou quem pediu. Depois disso, o cancelamento é com a gestão (a reserva pode
 * já ter custo).
 */
export async function cancelarMinhaViagem(
  id: string,
  usuarioId: string
): Promise<{ erro?: string }> {
  const viagem = await buscarViagem(id)
  if (!viagem) return { erro: "Viagem não encontrada." }
  if (viagem.beneficiarioUsuarioId !== usuarioId && viagem.solicitanteId !== usuarioId) {
    return { erro: "Esta viagem não é sua." }
  }
  if (viagem.situacao !== "solicitada") {
    return { erro: "O atendimento já começou — peça o cancelamento à equipe de viagens." }
  }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("viagens_solicitacoes")
    .update({
      situacao: "cancelada",
      motivo_situacao: "Cancelada por quem pediu.",
      encerrado_em: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("situacao", "solicitada")
  if (error) return { erro: `Não foi possível cancelar: ${mensagemErro(error)}` }
  return {}
}

/** "Encontro de Formação" ou "Congresso da FUP (externo)" — o evento da viagem. */
export function nomeDoEvento(v: Pick<Viagem, "eventoTitulo" | "eventoExterno">): string | null {
  return v.eventoTitulo ?? (v.eventoExterno ? `${v.eventoExterno} (externo)` : null)
}

/**
 * Lê o evento do formulário: um id de Eventos, "__externo" + o nome digitado
 * em `evento_externo`, ou nada.
 */
export function lerEventoDoForm(formData: FormData): {
  eventoId: string | null
  eventoExterno: string | null
} {
  const valor = String(formData.get("evento_id") ?? "").trim()
  if (valor === "__externo") {
    return {
      eventoId: null,
      eventoExterno: String(formData.get("evento_externo") ?? "").trim() || null,
    }
  }
  return { eventoId: valor || null, eventoExterno: null }
}

// ── Configuração ────────────────────────────────────────────────────────────

export type ConfigViagens = {
  disponivel: boolean
  /** E-mails avisados a cada pedido novo. */
  emailsAviso: string[]
  /** Antecedência recomendada, em dias; nulo = sem alerta. */
  antecedenciaDias: number | null
  /** Texto no topo do formulário de pedido. */
  orientacoes: string | null
}

export async function obterConfigViagens(): Promise<ConfigViagens> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("viagens_config")
    .select("emails_aviso, antecedencia_dias, orientacoes")
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) {
      return { disponivel: false, emailsAviso: [], antecedenciaDias: null, orientacoes: null }
    }
    throw new Error(`Falha ao ler a configuração de viagens: ${mensagemErro(error)}`)
  }
  return {
    disponivel: true,
    emailsAviso: separarEmails(texto(data?.emails_aviso) ?? ""),
    antecedenciaDias:
      data?.antecedencia_dias === null || data?.antecedencia_dias === undefined
        ? null
        : Number(data.antecedencia_dias),
    orientacoes: texto(data?.orientacoes),
  }
}

/** "a@x.org; b@x.org, c@x.org" → lista limpa, sem repetição. */
export function separarEmails(bruto: string): string[] {
  return [
    ...new Set(
      bruto
        .split(/[;,\s]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    ),
  ]
}

export async function salvarConfigViagens(
  config: { emailsAviso: string[]; antecedenciaDias: number | null; orientacoes: string | null },
  usuarioId: string
): Promise<{ erro?: string }> {
  const invalido = config.emailsAviso.find((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))
  if (invalido) return { erro: `E-mail inválido: ${invalido}` }
  if (
    config.antecedenciaDias !== null &&
    (!Number.isInteger(config.antecedenciaDias) ||
      config.antecedenciaDias < 0 ||
      config.antecedenciaDias > 365)
  ) {
    return { erro: "A antecedência vai de 0 a 365 dias." }
  }
  const admin = await createAdminClient()
  const { error } = await admin.from("viagens_config").upsert(
    {
      emp_proprietaria_id: await tenantAtual(),
      emails_aviso: config.emailsAviso.join(", ") || null,
      antecedencia_dias: config.antecedenciaDias,
      orientacoes: config.orientacoes,
      updated_by: usuarioId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "emp_proprietaria_id" }
  )
  if (error) {
    if (esquemaAusente(error)) {
      // Falta aplicar supabase/viagens-config.sql.
      return { erro: "A configuração de viagens ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  }
  return {}
}

/**
 * Pedido em cima da hora: a primeira data da viagem cai antes de
 * `pedida em + antecedência`. Nulo quando não há regra ou data.
 */
export function pedidoEmCimaDaHora(v: Viagem, antecedenciaDias: number | null): boolean {
  if (antecedenciaDias === null || !v.inicio) return false
  const limite = new Date(v.createdAt)
  limite.setDate(limite.getDate() + antecedenciaDias)
  return v.inicio < limite.toISOString().slice(0, 10)
}

/**
 * Quem atende Viagens: a permissão dada direto à pessoa ou por um perfil.
 * Perfis que concedem tudo (administração) ficam de fora da lista — a tela
 * avisa que eles também entram.
 */
export async function equipeDeViagens(): Promise<{ id: string; nome: string; email: string | null }[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [diretas, porPerfil] = await Promise.all([
    admin.from("permissoes").select("usuario_id").eq("viagens_gestao", true),
    admin
      .from("perfil_permissoes")
      .select("perfil_id")
      .eq("chave", "viagens_gestao")
      .eq("emp_proprietaria_id", emp),
  ])
  const perfis = (porPerfil.data ?? []).map((p) => String(p.perfil_id))
  const { data: vinculos } = perfis.length
    ? await admin.from("usuario_perfis").select("usuario_id").in("perfil_id", perfis)
    : { data: [] }
  const ids = [
    ...new Set(
      [...(diretas.data ?? []), ...(vinculos ?? [])]
        .map((l) => texto((l as { usuario_id?: unknown }).usuario_id))
        .filter((v): v is string => !!v)
    ),
  ]
  if (ids.length === 0) return []
  const { data: usuarios } = await admin
    .from("usuarios")
    .select("id, nome_completo, nome_guerra, email, inativo, deletado")
    .eq("emp_proprietaria_id", emp)
    .in("id", ids)
  return ((usuarios ?? []) as Record<string, unknown>[])
    .filter((u) => u.inativo !== true && u.deletado !== true)
    .map((u) => ({
      id: String(u.id),
      nome: texto(u.nome_completo) ?? texto(u.nome_guerra) ?? "(sem nome)",
      email: texto(u.email),
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}

/** Lê o formulário de edição do pedido e grava (gestão e Minhas viagens). */
export async function editarPedidoDoForm(
  id: string,
  formData: FormData,
  quem: { usuarioId: string; gestao: boolean }
): Promise<{ erro?: string }> {
  const viagem = await buscarViagem(id)
  if (!viagem) return { erro: "Viagem não encontrada." }
  if (!podeEditarViagem(viagem, quem)) {
    return {
      erro: quem.gestao
        ? "Esta viagem já foi atendida ou encerrada — não dá mais para editar o pedido."
        : "O atendimento já começou — peça a alteração à equipe de viagens.",
    }
  }
  const lidos = lerItensDoForm(formData, datasDosItens(viagem))
  if ("erro" in lidos) return { erro: lidos.erro }
  const evento = lerEventoDoForm(formData)
  if (formData.get("evento_id") === "__externo" && !evento.eventoExterno) {
    return { erro: "Informe o nome do evento externo." }
  }
  return editarViagem(
    id,
    {
      motivo: String(formData.get("motivo") ?? ""),
      departamentoId: String(formData.get("departamento_id") ?? "").trim() || null,
      ...evento,
      itens: lidos.itens,
    },
    quem
  )
}

/**
 * O pedido gravado no formato do formulário de edição, e as opções de evento
 * com o evento atual (que pode já ter passado e não estar mais na lista).
 */
export function pedidoParaEdicao(
  v: Viagem,
  eventos: { id: string; nome: string; projetoId: string | null }[],
  departamentos: { id: string; nome: string }[]
): {
  departamentos: { id: string; nome: string }[]
  edicao: {
    viagemId: string
    motivo: string
    departamentoId: string | null
    eventoId: string | null
    eventoExterno: string | null
    itens: (ItemViagemEntrada & { travado: "reservado" | "faturado" | null })[]
  }
  eventos: { id: string; nome: string; projetoId: string | null }[]
} {
  return {
    edicao: {
      viagemId: v.id,
      motivo: v.motivo,
      departamentoId: v.departamentoId,
      eventoId: v.eventoId,
      eventoExterno: v.eventoExterno,
      itens: v.itens.map((i) => ({
        ...entradaDoItem(i),
        travado: i.faturaId ? "faturado" : i.reservado ? "reservado" : null,
      })),
    },
    // Departamento antigo (fora da lista do formulário) continua escolhido.
    departamentos:
      v.departamentoId && !departamentos.some((d) => d.id === v.departamentoId)
        ? [...departamentos, { id: v.departamentoId, nome: v.departamentoNome ?? "(departamento)" }]
        : departamentos,
    eventos:
      v.eventoId && !eventos.some((e) => e.id === v.eventoId)
        ? [{ id: v.eventoId, nome: v.eventoTitulo ?? "(evento)", projetoId: null }, ...eventos]
        : eventos,
  }
}
