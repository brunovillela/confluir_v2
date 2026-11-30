/**
 * ROTEIRO DE ADMISSÃO E DE DESLIGAMENTO (30/11/2026). Módulo puro.
 *
 * Cada roteiro tem itens que o sistema confere sozinho (olhando os dados:
 * ASO, jornada, PIS no relógio, plano de saúde, banco de horas, carro,
 * patrimônio, acesso…) e itens feitos à mão (documentos, contabilidade,
 * crachá…), além dos próprios da entidade. Qualquer item pode ser marcado
 * como feito ou dispensado à mão, com observação — a marca vence a
 * conferência. O roteiro se conclui quando nada falta.
 */

export type TipoRoteiro = "admissao" | "desligamento"

/** ok = conferido; falta = pendente; na = não se aplica nesta entidade/pessoa. */
export type EstadoConferido = "ok" | "falta" | "na"

export type MarcaItem = { situacao: "feito" | "dispensado"; por: string | null; em: string; obs: string | null }

export type ItemRoteiro = {
  chave: string
  grupo: string
  titulo: string
  /** O que o sistema viu (ou a orientação, nos itens à mão). */
  detalhe: string | null
  /** auto: o sistema confere; manual: só a marca resolve. */
  modo: "auto" | "manual"
  conferido: EstadoConferido
  href: string | null
  /** Ação de um clique oferecida no item. */
  acao?: "cortar_acesso"
}

export type ItemComMarca = ItemRoteiro & { marca: MarcaItem | null; resolvido: boolean; estado: "ok" | "falta" | "na" | "feito" | "dispensado" }

export const ROTULO_TIPO: Record<TipoRoteiro, string> = { admissao: "Admissão", desligamento: "Desligamento" }

export const MOTIVOS_DESLIGAMENTO: { chave: string; rotulo: string }[] = [
  { chave: "sem_justa_causa", rotulo: "Dispensa sem justa causa" },
  { chave: "pedido_demissao", rotulo: "Pedido de demissão" },
  { chave: "justa_causa", rotulo: "Dispensa por justa causa" },
  { chave: "fim_experiencia", rotulo: "Fim do contrato de experiência" },
  { chave: "antecipacao_experiencia", rotulo: "Fim antecipado da experiência" },
  { chave: "fim_contrato", rotulo: "Fim do contrato por prazo determinado (estágio, aprendiz…)" },
  { chave: "acordo", rotulo: "Acordo entre as partes" },
  { chave: "aposentadoria", rotulo: "Aposentadoria" },
  { chave: "falecimento", rotulo: "Falecimento" },
  { chave: "outro", rotulo: "Outro" },
]

export const AVISOS_PREVIOS: { chave: string; rotulo: string }[] = [
  { chave: "trabalhado", rotulo: "Trabalhado" },
  { chave: "indenizado", rotulo: "Indenizado" },
  { chave: "dispensado", rotulo: "Dispensado" },
  { chave: "nao_se_aplica", rotulo: "Não se aplica" },
]

export const rotuloMotivo = (c: string | null) => MOTIVOS_DESLIGAMENTO.find((m) => m.chave === c)?.rotulo ?? null
export const rotuloAviso = (c: string | null) => AVISOS_PREVIOS.find((m) => m.chave === c)?.rotulo ?? null

/** Itens à mão da lista padrão (a entidade acrescenta os seus). */
export const MANUAIS_PADRAO: Record<TipoRoteiro, { chave: string; grupo: string; titulo: string; detalhe: string }[]> = {
  admissao: [
    {
      chave: "documentos",
      grupo: "Documentos",
      titulo: "Documentos pessoais entregues e conferidos",
      detalhe: "Documento com foto, CPF, CTPS digital, PIS/NIS, título de eleitor, comprovante de residência, certidões e os dos dependentes.",
    },
    { chave: "contrato_assinado", grupo: "Documentos", titulo: "Contrato de trabalho assinado", detalhe: "Com o de experiência, se houver, e as declarações (vale-transporte, dependentes para o IR)." },
    { chave: "contabilidade", grupo: "Folha e contabilidade", titulo: "Admissão passada ao escritório de contabilidade", detalhe: "O registro no eSocial é feito por eles; a admissão também sai no movimento da folha do mês." },
    { chave: "integracao", grupo: "Primeiro dia", titulo: "Recebido no primeiro dia", detalhe: "Apresentação à equipe, regras da casa, onde fica cada coisa." },
    { chave: "cracha_chaves", grupo: "Primeiro dia", titulo: "Crachá, chaves e equipamentos entregues", detalhe: "Anote na observação o que foi entregue." },
  ],
  desligamento: [
    { chave: "comunicado", grupo: "Documentos", titulo: "Desligamento comunicado por escrito", detalhe: "Aviso prévio ou carta de pedido de demissão, assinados." },
    { chave: "contabilidade", grupo: "Folha e contabilidade", titulo: "Rescisão passada ao escritório de contabilidade", detalhe: "Cálculo das verbas e o registro no eSocial; o desligamento também sai no movimento da folha do mês." },
    { chave: "pagamento", grupo: "Folha e contabilidade", titulo: "Verbas rescisórias pagas", detalhe: "Em até 10 dias depois do fim do contrato." },
    { chave: "guias", grupo: "Documentos", titulo: "Termo de rescisão e guias entregues", detalhe: "TRCT assinado, extrato do FGTS e as guias do seguro-desemprego, quando couber." },
    { chave: "devolucoes", grupo: "Devoluções", titulo: "Crachá, chaves e equipamentos devolvidos", detalhe: "Anote na observação o que foi devolvido." },
  ],
}

const DIA = 86_400_000
const somarDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10)

/**
 * Prazos do contrato de experiência: o 1º período termina no dia
 * (admissão + dias − 1); a prorrogação, contados os dias seguintes.
 */
export function prazosExperiencia(admissao: string | null, dias1: number | null, dias2: number | null): { fim1: string; fim2: string | null } | null {
  if (!admissao || !dias1) return null
  const fim1 = somarDias(admissao, dias1 - 1)
  return { fim1, fim2: dias2 ? somarDias(fim1, dias2) : null }
}

export type AvisoExperiencia = { fim: string; etapa: "primeiro" | "prorrogacao"; dias: number }

/**
 * O fim de experiência que pede decisão (prorrogar, efetivar ou desligar):
 * a partir de `antecedencia` dias antes, e continua depois do fim enquanto
 * não houver decisão (quem chama tira as etapas decididas). Passado o 1º
 * período sem decisão, a prorrogação (se houver) só aparece depois que o 1º
 * for decidido.
 */
export function avisoExperiencia(
  admissao: string | null,
  dias1: number | null,
  dias2: number | null,
  hoje: string,
  antecedencia = 10,
  decididas: Set<"primeiro" | "prorrogacao"> = new Set()
): AvisoExperiencia | null {
  const p = prazosExperiencia(admissao, dias1, dias2)
  if (!p) return null
  const etapas: [string, AvisoExperiencia["etapa"]][] = [[p.fim1, "primeiro"]]
  if (p.fim2) etapas.push([p.fim2, "prorrogacao"])
  for (const [fim, etapa] of etapas) {
    if (decididas.has(etapa)) continue
    const dias = Math.round((Date.parse(`${fim}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / DIA)
    return dias <= antecedencia ? { fim, etapa, dias } : null
  }
  return null
}

/** Chave estável de um item próprio da entidade (pelo texto). */
export function chaveItemEntidade(texto: string): string {
  const base = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 60)
  return `entidade:${base || "item"}`
}

/** Os itens à mão (padrão + da entidade) no formato do roteiro. */
export function itensManuais(tipo: TipoRoteiro, daEntidade: string[]): ItemRoteiro[] {
  const padrao = MANUAIS_PADRAO[tipo].map((m) => ({ ...m, modo: "manual" as const, conferido: "falta" as const, href: null }))
  const vistos = new Set<string>()
  const proprios: ItemRoteiro[] = []
  for (const t of daEntidade.map((x) => x.trim()).filter(Boolean)) {
    const chave = chaveItemEntidade(t)
    if (vistos.has(chave)) continue
    vistos.add(chave)
    proprios.push({ chave, grupo: "Da entidade", titulo: t, detalhe: null, modo: "manual", conferido: "falta", href: null })
  }
  return [...padrao, ...proprios]
}

/** Junta a conferência com as marcas: a marca vence. */
export function aplicarMarcas(itens: ItemRoteiro[], marcas: Record<string, MarcaItem | undefined>): ItemComMarca[] {
  return itens.map((i) => {
    const marca = marcas[i.chave] ?? null
    const estado = marca ? marca.situacao : i.conferido
    return { ...i, marca, estado, resolvido: estado !== "falta" }
  })
}

export function resumoRoteiro(itens: ItemComMarca[]): { total: number; resolvidos: number; faltam: number; podeConcluir: boolean } {
  const validos = itens.filter((i) => i.estado !== "na")
  const faltam = validos.filter((i) => !i.resolvido).length
  return { total: validos.length, resolvidos: validos.length - faltam, faltam, podeConcluir: faltam === 0 }
}

/** Lê o jsonb das marcas sem confiar no formato. */
export function lerMarcas(v: unknown): Record<string, MarcaItem> {
  const out: Record<string, MarcaItem> = {}
  if (!v || typeof v !== "object") return out
  for (const [k, m] of Object.entries(v as Record<string, unknown>)) {
    if (!m || typeof m !== "object") continue
    const x = m as Record<string, unknown>
    if (x.situacao !== "feito" && x.situacao !== "dispensado") continue
    out[k] = {
      situacao: x.situacao,
      por: typeof x.por === "string" ? x.por : null,
      em: typeof x.em === "string" ? x.em : "",
      obs: typeof x.obs === "string" && x.obs.trim() ? x.obs.trim() : null,
    }
  }
  return out
}
