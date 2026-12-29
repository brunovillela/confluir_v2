/**
 * Encaminhamentos a escritórios de advocacia: listas fechadas e o texto da
 * autorização. Sem imports de servidor: formulários, PDF e testes usam daqui.
 */

export const TIPOS_PESSOA = [
  { valor: "filiado", rotulo: "Filiado" },
  { valor: "dependente", rotulo: "Dependente de filiado" },
  { valor: "nao_filiado", rotulo: "Não filiado" },
] as const
export type TipoPessoa = (typeof TIPOS_PESSOA)[number]["valor"]

export function tipoPessoaValido(v: string): v is TipoPessoa {
  return TIPOS_PESSOA.some((t) => t.valor === v)
}
export const rotuloTipoPessoa = (v: TipoPessoa) => TIPOS_PESSOA.find((t) => t.valor === v)?.rotulo ?? v

export type SituacaoEncaminhamento = "aberto" | "encaminhado" | "em_atendimento" | "concluido" | "cancelado"

export const DESFECHOS = [
  { valor: "exito", rotulo: "Resultado favorável" },
  { valor: "acordo", rotulo: "Acordo" },
  { valor: "orientado", rotulo: "Orientação dada, sem ação" },
  { valor: "desfavoravel", rotulo: "Resultado desfavorável" },
  { valor: "sem_viabilidade", rotulo: "O escritório não viu direito a buscar" },
  { valor: "desistiu", rotulo: "A pessoa desistiu" },
  { valor: "outro", rotulo: "Outro" },
] as const
export type Desfecho = (typeof DESFECHOS)[number]["valor"]

export function desfechoValido(v: string): v is Desfecho {
  return DESFECHOS.some((d) => d.valor === v)
}
export const rotuloDesfecho = (v: string | null) => DESFECHOS.find((d) => d.valor === v)?.rotulo ?? null

/** Filtro da lista; os quatro primeiros são filas de trabalho. */
export const FILTROS_ENCAMINHAMENTO = [
  { valor: "sem_autorizacao", rotulo: "Falta autorização" },
  { valor: "a_enviar", rotulo: "Prontos para enviar" },
  { valor: "sem_retorno", rotulo: "Retorno a cobrar" },
  { valor: "encaminhado", rotulo: "Encaminhados" },
  { valor: "em_atendimento", rotulo: "Em atendimento" },
  { valor: "concluido", rotulo: "Concluídos" },
  { valor: "cancelado", rotulo: "Cancelados" },
] as const

export function filtroEncaminhamentoValido(v: string): boolean {
  return FILTROS_ENCAMINHAMENTO.some((f) => f.valor === v)
}

/** Dias até lembrar a equipe de cobrar o escritório, quando ninguém escolhe outra data. */
export const DIAS_COBRAR_RETORNO = 15
/** Validade do link de autorização e quantas vezes se pode errar o CPF nele. */
export const DIAS_LINK_AUTORIZACAO = 7
export const MAX_TENTATIVAS_CPF = 5

type SituacaoDe = {
  situacao: SituacaoEncaminhamento
  autorizado_em: string | null
  cobrar_retorno_em: string | null
}

export type SituacaoExibida = { rotulo: string; tom: "secondary" | "warning" | "outline" | "destructive" }

/** A situação como a equipe a lê: o que falta fazer vem antes do nome da etapa. */
export function situacaoExibida(e: SituacaoDe, hoje: string): SituacaoExibida {
  if (e.situacao === "aberto") {
    return e.autorizado_em ? { rotulo: "Pronto para enviar", tom: "warning" } : { rotulo: "Falta autorização", tom: "warning" }
  }
  if (e.situacao === "concluido") return { rotulo: "Concluído", tom: "outline" }
  if (e.situacao === "cancelado") return { rotulo: "Cancelado", tom: "outline" }
  if (e.cobrar_retorno_em && e.cobrar_retorno_em <= hoje) return { rotulo: "Cobrar retorno", tom: "destructive" }
  return { rotulo: e.situacao === "encaminhado" ? "Encaminhado" : "Em atendimento", tom: "secondary" }
}

export type DadosAutorizacao = {
  entidade: string
  pessoa: string
  tipo: TipoPessoa
  /** Só do dependente: o filiado titular e o parentesco, que também vão na carta. */
  titular: string | null
  parentesco: string | null
  escritorio: string
  empregador: string | null
  area: string | null
  assunto: string
  relato: string | null
}

/**
 * O texto que a pessoa autoriza: a quem, quais dados e para quê. Traz por
 * inteiro o assunto e o relato, porque é isso que vai na carta. Se qualquer
 * coisa daqui mudar depois, o texto deixa de bater com o autorizado e o
 * sistema pede nova autorização.
 */
export function textoAutorizacao(d: DadosAutorizacao): string {
  const vinculo =
    d.tipo === "filiado"
      ? `, a informação de que sou filiado(a) a ${d.entidade}`
      : d.tipo === "dependente"
        ? `, a informação de que sou dependente (${d.parentesco ?? "parentesco não informado"}) de ${d.titular ?? "pessoa filiada"}, que é filiado(a) a ${d.entidade}`
        : ""
  return [
    `Eu, ${d.pessoa}, autorizo ${d.entidade} a encaminhar meu caso ao escritório de advocacia ${d.escritorio} e a passar a ele os dados abaixo, só para que o escritório me atenda neste assunto.`,
    `Dados: meu nome, CPF, telefone e e-mail${vinculo}${d.empregador ? `, o empregador envolvido (${d.empregador})` : ""}, ${d.relato ? "o assunto e o relato" : "e o assunto"}.`,
    `Assunto: ${d.assunto}${d.area ? ` (${d.area})` : ""}`,
    ...(d.relato ? [`Relato: ${d.relato}`] : []),
    `O encaminhamento não me obriga a contratar o escritório. Posso retirar esta autorização a qualquer momento, falando com ${d.entidade}; o que já tiver sido enviado ao escritório continua com ele.`,
  ].join("\n\n")
}

/** Nome para exibir antes de a pessoa confirmar o CPF: só o primeiro. */
export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? ""
}
