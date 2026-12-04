/**
 * Congressos — verificação de poderes e mesa diretora (Fase 9): regras puras.
 *
 * A comissão de verificação de poderes julga impugnações de credenciais,
 * recursos de quem ficou de fora e pedidos de exceção. Cada decisão pode ter
 * efeito no participante (descredenciar, credenciar, confirmar a inscrição,
 * trocar o papel); o efeito guarda o estado anterior, para a plenária poder
 * reformar a decisão. A mesa diretora é indicada, referendada ou eleita, para
 * o congresso inteiro ou para cada sessão.
 */

export type TipoCaso = "impugnacao" | "recurso" | "excecao"
export type PedidoCaso = "descredenciar" | "credenciar" | "confirmar" | "trocar_papel" | "outro"
export type SituacaoCaso = "aberto" | "deferido" | "indeferido" | "retirado"
export type PlenariaCaso = "pendente" | "mantida" | "reformada"
export type QuemJulga = "comissao" | "mesa" | "nao_ha"

/** Quem julga, para as mensagens ("Vai para o julgamento d{a mesa}"). */
export function quemJulgaTexto(q: QuemJulga): "a mesa" | "a comissão" {
  return q === "mesa" ? "a mesa" : "a comissão"
}

export const ROTULO_TIPO_CASO: Record<TipoCaso, string> = {
  impugnacao: "Impugnação",
  recurso: "Recurso",
  excecao: "Pedido de exceção",
}

export const ROTULO_PEDIDO: Record<PedidoCaso, string> = {
  descredenciar: "Tirar a credencial",
  credenciar: "Credenciar",
  confirmar: "Confirmar a inscrição",
  trocar_papel: "Trocar o papel",
  outro: "Outro (sem efeito automático)",
}

export const ROTULO_SITUACAO_CASO: Record<SituacaoCaso, string> = {
  aberto: "Aguardando julgamento",
  deferido: "Deferido",
  indeferido: "Indeferido",
  retirado: "Retirado",
}

export const ROTULO_PLENARIA: Record<PlenariaCaso, string> = {
  pendente: "Recurso à plenária pendente",
  mantida: "Plenária manteve a decisão",
  reformada: "Plenária reformou a decisão",
}

/** Pedidos que cada tipo de caso admite. */
export const PEDIDOS_DO_TIPO: Record<TipoCaso, PedidoCaso[]> = {
  impugnacao: ["descredenciar", "trocar_papel", "outro"],
  recurso: ["confirmar", "credenciar", "trocar_papel", "outro"],
  excecao: ["confirmar", "credenciar", "trocar_papel", "outro"],
}

export type EstadoPessoa = { situacao: string; credenciado: boolean; papelId: string | null }

/** O pedido mais provável, pelo tipo e pela situação da pessoa. */
export function pedidoPadrao(tipo: TipoCaso, p: EstadoPessoa): PedidoCaso {
  if (tipo === "impugnacao") return "descredenciar"
  if (p.situacao !== "confirmado") return "confirmar"
  if (!p.credenciado) return "credenciar"
  return "outro"
}

/** Pode abrir o caso? Devolve o motivo quando não pode. */
export function podeAbrirCaso(d: {
  quemJulga: QuemJulga
  tipo: TipoCaso
  pedido: PedidoCaso
  pessoa: EstadoPessoa
  prazo: string | null
  parecerLidoEm: string | null
  agora: Date
  papelPedidoId?: string | null
  motivo: string
}): string | null {
  if (d.quemJulga === "nao_ha") return "O regimento deste congresso não prevê impugnação nem recurso de credenciamento."
  if (!PEDIDOS_DO_TIPO[d.tipo].includes(d.pedido)) return `${ROTULO_TIPO_CASO[d.tipo]} não admite o pedido "${ROTULO_PEDIDO[d.pedido]}".`
  if (d.prazo) {
    if (d.agora.getTime() > new Date(d.prazo).getTime()) return "O prazo para impugnar e recorrer terminou."
  } else if (d.parecerLidoEm) {
    return "O parecer da comissão já foi lido na plenária: o prazo para impugnar e recorrer terminou."
  }
  if (d.motivo.trim().length < 10) return "Escreva o motivo: o que aconteceu e o que se pede."
  if (d.tipo === "impugnacao" && d.pessoa.situacao !== "confirmado" && d.pessoa.situacao !== "inscrito") {
    return "Só se impugna a credencial ou a inscrição de quem está inscrito ou confirmado."
  }
  if (d.pedido === "descredenciar" && !d.pessoa.credenciado && d.pessoa.situacao !== "confirmado") {
    return "Esta pessoa não está credenciada nem confirmada: não há o que tirar."
  }
  if (d.pedido === "trocar_papel" && !d.papelPedidoId) return "Escolha o papel pedido."
  if (d.pedido === "trocar_papel" && d.papelPedidoId === d.pessoa.papelId) return "A pessoa já tem esse papel."
  if (d.pedido === "credenciar" && d.pessoa.credenciado) return "Esta pessoa já está credenciada."
  if (d.pedido === "confirmar" && d.pessoa.situacao === "confirmado") return "A inscrição já está confirmada."
  return null
}

export type Mudanca = { situacao?: string; credenciado?: boolean; papelId?: string | null }
export type Efeito = { antes: EstadoPessoa; mudanca: Mudanca; descricao: string }

/**
 * O que deferir o pedido muda na pessoa. Credenciar não é automático: o
 * deferimento libera a mesa (que confere o documento e entrega o crachá).
 * "Outro" não muda nada; a comissão registra e a secretaria cumpre.
 */
export function efeitoDoDeferimento(pedido: PedidoCaso, p: EstadoPessoa, papelPedido: { id: string; nome: string } | null): Efeito | null {
  const antes = { ...p }
  switch (pedido) {
    case "descredenciar":
      return { antes, mudanca: { situacao: "recusado", credenciado: false }, descricao: "Inscrição recusada e credencial retirada (o crachá deixa de valer)." }
    case "confirmar":
      return p.situacao === "confirmado" ? null : { antes, mudanca: { situacao: "confirmado" }, descricao: "Inscrição confirmada por decisão da comissão." }
    case "credenciar":
      return {
        antes,
        mudanca: p.situacao === "confirmado" ? {} : { situacao: "confirmado" },
        descricao: "Liberada para credenciar na mesa, mesmo fora do prazo.",
      }
    case "trocar_papel":
      return papelPedido ? { antes, mudanca: { papelId: papelPedido.id }, descricao: `Papel trocado para ${papelPedido.nome}.` } : null
    default:
      return null
  }
}

/** O efeito foi a liberação (credenciar ou confirmar a inscrição) de quem não estava credenciado. */
export function efeitoLibera(e: Efeito): boolean {
  return e.mudanca.credenciado === undefined && e.mudanca.papelId === undefined && !e.antes.credenciado
}

/** O efeito tirou a credencial de quem estava credenciado. */
export function efeitoTirouCredencial(e: Efeito): boolean {
  return e.mudanca.credenciado === false && e.antes.credenciado
}

/**
 * Desfazer o efeito (a plenária reformou a decisão, ou a comissão a desfez
 * por engano). Volta o que a decisão mudou. A credencial retirada não volta
 * sozinha: a pessoa passa de novo pela mesa, que emite outro crachá, e o caso
 * a libera do prazo. Já a liberação desfeita derruba a credencial que a mesa
 * tenha dado com base nela; para isso, informe `atual` (a pessoa agora).
 */
export function reverterEfeito(e: Efeito, atual?: { credenciado: boolean }): Mudanca {
  const m: Mudanca = {}
  if (e.mudanca.situacao !== undefined) m.situacao = e.antes.situacao
  if (e.mudanca.papelId !== undefined) m.papelId = e.antes.papelId
  if (atual?.credenciado && efeitoLibera(e)) m.credenciado = false
  return m
}

type CasoLibera = { numero: number; pedido: PedidoCaso; situacao: SituacaoCaso; plenaria: PlenariaCaso | null }

/**
 * O caso que libera o credenciamento fora do prazo: a comissão (ou a plenária) decidiu que a pessoa entra.
 * Vale o pedido de credenciar/confirmar deferido e não reformado, o indeferido que a plenária reformou,
 * e o descredenciamento que a plenária desfez (a credencial antiga caiu; a pessoa credencia de novo).
 * `desfeitas`: casos cuja decisão tirou a credencial e depois foi desfeita pela comissão (engano). A
 * pessoa também credencia de novo, mesmo que o caso volte a ser julgado e acabe indeferido.
 */
export function casoQueLibera(casos: CasoLibera[], desfeitas: number[] = []): number | null {
  const entra = (x: CasoLibera) =>
    x.pedido === "credenciar" || x.pedido === "confirmar"
      ? (x.situacao === "deferido" && x.plenaria !== "reformada") || (x.situacao === "indeferido" && x.plenaria === "reformada")
      : x.pedido === "descredenciar" && x.situacao === "deferido" && x.plenaria === "reformada"
  return casos.find(entra)?.numero ?? desfeitas[0] ?? null
}

/**
 * Avisos para a mesa de credenciamento sobre uma pessoa: cada caso em análise
 * e, se houver, o caso que a libera do prazo (a mesma regra de `casoQueLibera`).
 */
export function avisosDosCasos(casos: (CasoLibera & { tipo: TipoCaso })[], desfeitas: number[] = []): string[] {
  const avisos = casos.filter((x) => x.situacao === "aberto").map((x) => `${ROTULO_TIPO_CASO[x.tipo]} em análise na comissão (caso ${x.numero}).`)
  const pelaDecisao = casoQueLibera(casos)
  if (pelaDecisao !== null) avisos.push(`Liberada pela comissão de verificação de poderes (caso ${pelaDecisao}): credencia mesmo fora do prazo.`)
  else if (desfeitas.length) avisos.push(`A decisão que tirou a credencial foi desfeita (caso ${desfeitas[0]}): credencie de novo, mesmo fora do prazo.`)
  return avisos
}

/** Quem tem impugnação aberta e, pela regra, está com o voto suspenso. */
export function votoSuspenso(casos: { participanteId: string; tipo: TipoCaso; situacao: SituacaoCaso; numero: number }[], regra: "mantem" | "suspende"): Map<string, string> {
  const m = new Map<string, string>()
  if (regra !== "suspende") return m
  for (const c of casos) {
    if (c.tipo === "impugnacao" && c.situacao === "aberto") m.set(c.participanteId, `Credencial impugnada (caso ${c.numero}): o voto fica suspenso até a comissão julgar.`)
  }
  return m
}

/** Recurso à plenária cabe quando a regra permite e a decisão já saiu. */
export function cabeRecursoPlenaria(regraPermite: boolean, c: { situacao: SituacaoCaso; plenaria: PlenariaCaso | null }): boolean {
  return regraPermite && (c.situacao === "deferido" || c.situacao === "indeferido") && c.plenaria === null
}

/** Resultado da plenária pela contagem: mais votos a favor de manter, mantém. */
export function resultadoDoRecurso(manter: number, reformar: number): PlenariaCaso | null {
  if (manter === reformar) return null
  return manter > reformar ? "mantida" : "reformada"
}

// ── Mesa diretora ───────────────────────────────────────────────────────────

export type FormaMesa = "indicada" | "eleita" | "referendada" | "aclamada"
export type SituacaoMesa = "proposta" | "instalada" | "rejeitada"

export const ROTULO_FORMA_MESA: Record<FormaMesa, string> = {
  indicada: "Indicada",
  eleita: "Eleita pela plenária",
  referendada: "Referendada pela plenária",
  aclamada: "Aclamada pela plenária",
}

/** Funções da mesa, da configuração ("Coordenação, Secretaria, Relatoria"). */
export function cargosDaMesa(texto: string | null | undefined): string[] {
  const vistos = new Set<string>()
  return (texto ?? "")
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter((x) => x && !vistos.has(x.toLowerCase()) && vistos.add(x.toLowerCase()))
}

export type MembroMesa = { id: string; participanteId: string | null; nome: string; cargo: string; saiuEm: string | null }

/** Avisos da composição: função sem ninguém, pessoa repetida. Não impedem instalar. */
export function conferirMesa(membros: MembroMesa[], cargos: string[]): string[] {
  const ativos = membros.filter((m) => !m.saiuEm)
  const avisos: string[] = []
  if (!ativos.length) return ["A mesa ainda não tem ninguém."]
  const ocupados = new Set(ativos.map((m) => m.cargo.toLowerCase()))
  const vazios = cargos.filter((c) => !ocupados.has(c.toLowerCase()))
  if (vazios.length) avisos.push(`Sem ninguém em: ${vazios.join(", ")}.`)
  const chave = (m: MembroMesa) => m.participanteId ?? m.nome.trim().toLowerCase()
  const vistos = new Map<string, number>()
  for (const m of ativos) vistos.set(chave(m), (vistos.get(chave(m)) ?? 0) + 1)
  const repetidos = ativos.filter((m) => (vistos.get(chave(m)) ?? 0) > 1).map((m) => m.nome)
  if (repetidos.length) avisos.push(`Em mais de uma função: ${[...new Set(repetidos)].join(", ")}.`)
  return avisos
}

/**
 * Como a mesa se instala. Indicada: na hora. Referendada ou eleita: com a
 * contagem (mais votos a favor que contra) ou por aclamação.
 */
export function decidirMesa(
  regra: "indicada" | "referendada" | "eleita",
  d: { aclamada: boolean; favor: number | null; contra: number | null }
): { erro?: string; situacao?: SituacaoMesa; forma?: FormaMesa } {
  if (regra === "indicada") return { situacao: "instalada", forma: "indicada" }
  if (d.aclamada) return { situacao: "instalada", forma: "aclamada" }
  if (d.favor === null || d.contra === null) return { erro: "Lance a contagem (a favor e contra) ou marque a aclamação." }
  if (d.favor < 0 || d.contra < 0) return { erro: "A contagem não pode ser negativa." }
  if (d.favor === d.contra) return { erro: "Empate: o regimento decide (repetir a votação ou outra composição)." }
  return { situacao: d.favor > d.contra ? "instalada" : "rejeitada", forma: regra === "eleita" ? "eleita" : "referendada" }
}

/** A mesa que vale numa sessão: a da própria sessão, senão a do congresso. */
export function mesaDaSessao<T extends { sessaoId: string | null; situacao: SituacaoMesa }>(mesas: T[], sessaoId: string | null): T | null {
  const vigentes = mesas.filter((m) => m.situacao === "instalada")
  return (sessaoId ? vigentes.find((m) => m.sessaoId === sessaoId) : undefined) ?? vigentes.find((m) => m.sessaoId === null) ?? null
}
