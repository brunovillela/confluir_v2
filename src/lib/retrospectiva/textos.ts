/**
 * Retrospectiva do ano — TEXTOS dos cards (separados dos componentes).
 *
 * Tom de celebração em tudo. Nenhum texto compara a pessoa com colegas:
 * só com ela mesma ou com o conjunto da entidade. Editar aqui não exige
 * recalcular: o resumo gravado guarda só chaves e números.
 */
import type { FonteId, MetricaId, Modulo, NumeroEntidadeId, PerfilId } from "./config"

export const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const

/** Rótulo de cada métrica, no singular e no plural ("1 ofício", "12 ofícios"). */
export const ROTULO_METRICA: Record<MetricaId, { um: string; varios: string }> = {
  trabalhadores_atendidos: { um: "trabalhador atendido", varios: "trabalhadores atendidos" },
  conversas_portal: { um: "resposta a um filiado pelo portal", varios: "respostas a filiados pelo portal" },
  fichas_avaliadas: { um: "ficha de filiação avaliada", varios: "fichas de filiação avaliadas" },
  cadastros_cuidados: { um: "cadastro cuidado", varios: "cadastros cuidados" },
  oficios: { um: "ofício que levou a voz da entidade", varios: "ofícios que levaram a voz da entidade" },
  saidas: { um: "saída pela entidade", varios: "saídas pela entidade" },
  diarias: { um: "viagem com diária", varios: "viagens com diária" },
  viagens: { um: "viagem a serviço", varios: "viagens a serviço" },
  compras: { um: "compra que fez a casa funcionar", varios: "compras que fizeram a casa funcionar" },
  pagamentos: { um: "pagamento que andou por você", varios: "pagamentos que andaram por você" },
  autorizacoes: { um: "autorização que destravou um processo", varios: "autorizações que destravaram processos" },
}

/** Card 2: rótulo dos números da entidade (sempre no conjunto). */
export const ROTULO_ENTIDADE: Partial<Record<NumeroEntidadeId, { um: string; varios: string }>> = {
  trabalhadores_atendidos: { um: "trabalhador atendido pela entidade", varios: "trabalhadores atendidos pela entidade" },
  votos: { um: "voto de trabalhador nas assembleias", varios: "votos de trabalhadores nas assembleias" },
  oficios: { um: "ofício emitido", varios: "ofícios emitidos" },
  saidas: { um: "saída com os veículos da entidade", varios: "saídas com os veículos da entidade" },
}

export const ROTULO_MODULO: Record<Modulo, string> = {
  filiacao: "Filiação",
  portal: "Atendimento pelo portal",
  oficios: "Ofícios",
  veiculos: "Veículos",
  viagens: "Viagens",
  compras: "Compras",
  financeiro: "Financeiro",
}

/** Card 4: como contar a primeira ação do ano. */
export const PRIMEIRA_ACAO: Record<FonteId, string> = {
  atendimentos: "um atendimento a um trabalhador",
  respostas_portal: "uma resposta a um filiado pelo portal",
  fichas_avaliadas: "a avaliação de uma ficha de filiação",
  cadastros: "o cuidado com um cadastro",
  oficios: "um ofício",
  saidas_veiculo: "uma saída pela entidade",
  diarias: "uma viagem a serviço",
  viagens: "uma viagem a serviço",
  compras: "uma compra para a casa",
  pagamentos: "um pagamento",
  autorizacoes: "uma autorização",
}

export const PERFIL_TEXTO: Record<PerfilId, { nome: string; frase: string }> = {
  linha_de_frente: {
    nome: "Linha de Frente",
    frase: "Quando um trabalhador precisou, foi você quem estava lá para ouvir e resolver.",
  },
  guardiao_da_memoria: {
    nome: "Guardião da Memória",
    frase: "Cada cadastro em dia é uma história preservada. A memória da categoria passou pelas suas mãos.",
  },
  voz_da_base: {
    nome: "Voz da Base",
    frase: "Suas palavras levaram as reivindicações da categoria aonde elas precisavam chegar.",
  },
  pe_na_estrada: {
    nome: "Pé na Estrada",
    frase: "O sindicato vai aonde o trabalhador está. E neste ano, muitas vezes, ele foi com você.",
  },
  engrenagem: {
    nome: "Engrenagem",
    frase: "Sem você, a luta não sai do lugar. Foi o seu trabalho que manteve a casa girando.",
  },
  curinga: {
    nome: "Curinga",
    frase: "Um pouco de tudo, sempre que precisou. Gente assim faz qualquer coletivo ser mais forte.",
  },
}

export const CARDS = {
  abertura: {
    titulo: (nome: string) => `Seu ano no sindicato, ${nome}`,
    texto: (ano: number): string => `${ano} foi um ano de luta, trabalho e conquistas. Vem relembrar com a gente.`,
  },
  casa: {
    rotulo: "Tempo de casa",
    anos: (n: number) => (n === 1 ? "ano de casa" : "anos de casa"),
    texto: (ano: number) => `Em ${ano}, mais um capítulo de uma história que a gente constrói junto. Obrigado por fazer parte dela.`,
    primeiroTitulo: (ano: number) => `${ano} foi o seu primeiro ano com a gente`,
    primeiroTexto: "Que bom ter você no time. Esta é só a primeira página.",
  },
  entidade: {
    titulo: (ano: number) => `Em ${ano}, a entidade fez acontecer`,
    rodape: "E cada um desses números tem um pedacinho do seu trabalho.",
  },
  traduzido: {
    titulo: "Seu ano, traduzido",
    rodape: "Por trás de cada número, um trabalhador que contou com a entidade.",
  },
  curiosidades: {
    titulo: "Curiosidades do seu ano",
    mes: (mes: string) => `Seu mês mais intenso foi ${mes}.`,
    primeira: (dia: string, acao: string) => `Sua primeira ação registrada no ano foi em ${dia}: ${acao}.`,
    modulo: (modulo: string) => `Onde você mais deixou sua marca: ${modulo}.`,
  },
  marco: {
    titulo: "Você estava lá",
    semana: (dia: string) => `Semana de ${dia}`,
    texto: "Na sua semana mais intensa do ano, a categoria vivia este momento. E você estava junto, fazendo acontecer.",
  },
  perfil: {
    titulo: (ano: number) => `Seu perfil de ${ano}`,
    compartilhar: "Compartilhar",
    rodape: "Todo perfil é motivo de orgulho. Obrigado por fazer parte deste ano.",
  },
} as const

/** "1 ofício" / "12 ofícios", com milhar em pt-BR. */
export function contagem(id: MetricaId, valor: number): string {
  const r = ROTULO_METRICA[id]
  return `${valor.toLocaleString("pt-BR")} ${valor === 1 ? r.um : r.varios}`
}

/** "AAAA-MM-DD" → "15 de março" (sem horário, sem fuso). */
export function diaPorExtenso(dia: string): string {
  const [, m, d] = dia.split("-").map(Number)
  return `${d} de ${MESES[(m ?? 1) - 1]}`
}
