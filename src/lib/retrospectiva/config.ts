/**
 * Retrospectiva do ano — CONFIGURAÇÃO (arquivo único das regras).
 *
 * Tudo o que decide o que conta, como o perfil é escolhido e qual é o piso
 * mora aqui. Os textos (nomes, frases, rótulos) ficam em ./textos.ts; o
 * cálculo puro em ./calculo.ts; a leitura das fontes em lib/db/retrospectiva-fontes.ts.
 *
 * Regras de produto que este arquivo garante (ver tests/unidade/retrospectiva-*.spec.ts):
 *   • só DIA de cada ação, nunca o horário (nenhuma métrica usa hora);
 *   • nada sensível: sem contracheque, ASO, saúde, CAT nem oposição;
 *   • autoatendimento do próprio funcionário (férias, faltas, reembolsos,
 *     contracheque) não é fonte;
 *   • o perfil sai da PROPORÇÃO entre categorias, comparada com a da entidade —
 *     nunca do volume, e nunca comparando pessoas entre si.
 *
 * Edição 2026: só funcionários. A modelagem (público) já prevê diretores e
 * filiados em 2027.
 */

/** Quem a edição atende. 2026: só "funcionario". */
export type Publico = "funcionario" | "diretor" | "filiado"

/** Vínculos que formam o público "funcionario" (prestadores e diretores ficam fora). */
export const VINCULOS_DO_PUBLICO: Record<Publico, readonly string[]> = {
  funcionario: ["Funcionário(a)", "Jovem aprendiz", "Estagiário(a)"],
  diretor: ["Diretor(a)"],
  filiado: [],
}

export type Categoria = "atendimento" | "memoria" | "voz" | "estrada" | "engrenagem"

export type Modulo = "filiacao" | "portal" | "oficios" | "veiculos" | "viagens" | "compras" | "financeiro"

export type PerfilId = "linha_de_frente" | "guardiao_da_memoria" | "voz_da_base" | "pe_na_estrada" | "engrenagem" | "curinga"

/** Cada categoria de atividade leva a um perfil. O Curinga não tem categoria. */
export const PERFIL_DA_CATEGORIA: Record<Categoria, Exclude<PerfilId, "curinga">> = {
  atendimento: "linha_de_frente",
  memoria: "guardiao_da_memoria",
  voz: "voz_da_base",
  estrada: "pe_na_estrada",
  engrenagem: "engrenagem",
}

export const PERFIS: readonly PerfilId[] = [
  "linha_de_frente",
  "guardiao_da_memoria",
  "voz_da_base",
  "pe_na_estrada",
  "engrenagem",
  "curinga",
]

// ── Fontes ───────────────────────────────────────────────────────────────────

export type FonteId =
  | "atendimentos"
  | "respostas_portal"
  | "fichas_avaliadas"
  | "cadastros"
  | "oficios"
  | "saidas_veiculo"
  | "diarias"
  | "viagens"
  | "compras"
  | "pagamentos"
  | "autorizacoes"

/** Filtro simples sobre a tabela da fonte (vira .eq/.in/.not na leitura). */
export type Filtro =
  | { coluna: string; op: "in"; valores: readonly string[] }
  | { coluna: string; op: "nao_in"; valores: readonly string[] }
  | { coluna: string; op: "nulo" }
  | { coluna: string; op: "nao_verdadeiro" }

export type Fonte = {
  categoria: Categoria
  modulo: Modulo
  tabela: string
  /** Coluna com o id (usuarios.id) de quem fez. */
  autor: string
  /** Coluna com a data da ação. `date` é lida como está; `timestamptz` vira o dia em São Paulo. */
  data: { coluna: string; tipo: "date" | "timestamptz" }
  /** Coluna do filiado atendido, quando houver (para "trabalhadores atendidos"). */
  filiado?: string
  filtros?: readonly Filtro[]
  /** Conta para o piso de atividade? (diárias e viagens não: são da própria pessoa). */
  contaNoPiso: boolean
}

/**
 * As fontes de 2026 (inventário de 19/12/2026). Ficaram FORA, de propósito:
 * oposição (posição sindical, sensível), CAT e saúde, contracheque, ASO,
 * férias/faltas/reembolsos da própria pessoa, uso do painel (horário), IA e
 * e-mails, e os registros que só existem desde out/2026 e distorceriam a
 * proporção do ano (assinaturas, eventos das ordens, caixa).
 */
export const FONTES: Record<FonteId, Fonte> = {
  atendimentos: {
    categoria: "atendimento",
    modulo: "filiacao",
    tabela: "filiacao_prontuario",
    autor: "diretor_funcionario_id",
    data: { coluna: "data", tipo: "timestamptz" },
    filiado: "filiacao_id",
    filtros: [{ coluna: "tipo", op: "in", valores: ["Atendimento"] }],
    contaNoPiso: true,
  },
  respostas_portal: {
    categoria: "atendimento",
    modulo: "portal",
    tabela: "portal_atendimentos_mensagens",
    autor: "autor_usuario_id",
    data: { coluna: "created_at", tipo: "timestamptz" },
    filtros: [{ coluna: "autor", op: "in", valores: ["entidade"] }],
    contaNoPiso: true,
  },
  fichas_avaliadas: {
    categoria: "memoria",
    modulo: "filiacao",
    tabela: "filiacao_solicitacoes",
    autor: "avaliacao_avaliador_id",
    data: { coluna: "avaliacao_data", tipo: "date" },
    contaNoPiso: true,
  },
  cadastros: {
    categoria: "memoria",
    modulo: "filiacao",
    tabela: "filiacao_prontuario",
    autor: "diretor_funcionario_id",
    data: { coluna: "data", tipo: "timestamptz" },
    filiado: "filiacao_id",
    filtros: [{ coluna: "tipo", op: "in", valores: ["Atualização cadastral", "Filiação", "Desfiliação"] }],
    contaNoPiso: true,
  },
  oficios: {
    categoria: "voz",
    modulo: "oficios",
    tabela: "oficios",
    autor: "redator_id",
    data: { coluna: "data", tipo: "date" },
    filtros: [{ coluna: "situacao", op: "nao_in", valores: ["Cancelado", "Rascunho"] }],
    contaNoPiso: true,
  },
  saidas_veiculo: {
    categoria: "estrada",
    modulo: "veiculos",
    tabela: "veiculos_disponibilidade",
    autor: "condutor_id",
    data: { coluna: "data_retirada", tipo: "date" },
    contaNoPiso: true,
  },
  diarias: {
    categoria: "estrada",
    modulo: "viagens",
    tabela: "pessoal_diarias_remessas",
    autor: "beneficiario_id",
    data: { coluna: "inicio", tipo: "date" },
    contaNoPiso: false,
  },
  viagens: {
    categoria: "estrada",
    modulo: "viagens",
    tabela: "viagens_solicitacoes",
    autor: "beneficiario_usuario_id",
    data: { coluna: "created_at", tipo: "timestamptz" },
    filtros: [{ coluna: "situacao", op: "nao_in", valores: ["cancelada", "recusada"] }],
    contaNoPiso: false,
  },
  compras: {
    categoria: "engrenagem",
    modulo: "compras",
    tabela: "compras_solicitacoes",
    autor: "comprado_por_id",
    data: { coluna: "compra_data", tipo: "date" },
    filtros: [{ coluna: "cancelado", op: "nao_verdadeiro" }],
    contaNoPiso: true,
  },
  pagamentos: {
    categoria: "engrenagem",
    modulo: "financeiro",
    tabela: "ordens_pagamento",
    // Quem deu a baixa do pagamento. As ordens que vieram de compra ficam
    // fora: nelas o pagador é o próprio comprador (contaria duas vezes).
    autor: "pagador_id",
    data: { coluna: "data_pagamento", tipo: "date" },
    filtros: [
      { coluna: "processo_compra_id", op: "nulo" },
      { coluna: "situacao", op: "in", valores: ["Paga"] },
    ],
    contaNoPiso: true,
  },
  autorizacoes: {
    categoria: "engrenagem",
    modulo: "financeiro",
    tabela: "ordens_pagamento",
    autor: "autorizacao_autorizador_id",
    data: { coluna: "autorizacao_data", tipo: "date" },
    contaNoPiso: true,
  },
}

// ── Métricas ─────────────────────────────────────────────────────────────────

export type MetricaId =
  | "trabalhadores_atendidos"
  | "conversas_portal"
  | "fichas_avaliadas"
  | "cadastros_cuidados"
  | "oficios"
  | "saidas"
  | "diarias"
  | "viagens"
  | "compras"
  | "pagamentos"
  | "autorizacoes"

/** "contagem" soma ações; "filiados" conta filiados DISTINTOS da fonte. */
export type Metrica = { fontes: readonly FonteId[]; tipo: "contagem" | "filiados" }

export const METRICAS: Record<MetricaId, Metrica> = {
  trabalhadores_atendidos: { fontes: ["atendimentos"], tipo: "filiados" },
  conversas_portal: { fontes: ["respostas_portal"], tipo: "contagem" },
  fichas_avaliadas: { fontes: ["fichas_avaliadas"], tipo: "contagem" },
  cadastros_cuidados: { fontes: ["cadastros"], tipo: "contagem" },
  oficios: { fontes: ["oficios"], tipo: "contagem" },
  saidas: { fontes: ["saidas_veiculo"], tipo: "contagem" },
  diarias: { fontes: ["diarias"], tipo: "contagem" },
  viagens: { fontes: ["viagens"], tipo: "contagem" },
  compras: { fontes: ["compras"], tipo: "contagem" },
  pagamentos: { fontes: ["pagamentos"], tipo: "contagem" },
  autorizacoes: { fontes: ["autorizacoes"], tipo: "contagem" },
}

/**
 * Números do card 2 que não vêm de ações de pessoas: totais da entidade lidos
 * à parte, sem autor, que nunca entram na conta de ninguém.
 *   votos .. participações em votações do ano (assembleias, rodadas e as
 *            migradas do sistema anterior). Só o TOTAL: quem votou e o
 *            conteúdo do voto não são lidos (21/12/2026).
 */
export type NumeroAgregadoId = "votos"
export type NumeroEntidadeId = MetricaId | NumeroAgregadoId

/** Card 2 — "O ano da entidade": números de TODA a entidade (qualquer autor). */
export const NUMEROS_DA_ENTIDADE: readonly NumeroEntidadeId[] = ["trabalhadores_atendidos", "votos", "oficios", "saidas"]

/** Card 3 — "Seu ano traduzido": quantas métricas pessoais mostrar (as de maior valor). */
export const METRICAS_NO_CARD = 3

// ── Perfil e piso ────────────────────────────────────────────────────────────

export const REGRAS = {
  /**
   * Piso de atividade (regra revista em 19/12/2026): abaixo dele a pessoa vê
   * os próprios números e o perfil pela proporção, como todo mundo, mas sem
   * curiosidades e sem marco (com pouco registro, mês e semana mais intensos
   * não dizem nada). Contam só as fontes com `contaNoPiso`. Quem não tem
   * NENHUM registro no ano não recebe retrospectiva.
   */
  piso: { acoes: 30, meses: 3 },
  /**
   * Perfil: a categoria em que a PROPORÇÃO da pessoa mais supera a proporção
   * da entidade (o conjunto do público). Para valer, a categoria precisa ser
   * ao menos `participacaoMinima` das ações da pessoa e superar a da entidade
   * em `destaqueMinimo` vezes. Sem nenhuma assim, Curinga.
   */
  perfil: { participacaoMinima: 0.25, destaqueMinimo: 1.25 },
} as const

/** Versão do formato do resumo gravado (sobe quando o JSON muda). */
export const VERSAO_RESUMO = 2

/**
 * Até quando a faixa "Sua Retrospectiva chegou!" fica no painel (21/12/2026):
 * a Gestão define o último dia; sem definição, 31 de janeiro do ano seguinte.
 * Depois disso, e para quem já abriu a sua, a faixa sai — a retrospectiva
 * continua aberta pelo Meu perfil.
 */
export function avisoPainelAtePadrao(ano: number): string {
  return `${ano + 1}-01-31`
}

export function avisoPainelAte(ano: number, definido: string | null | undefined): string {
  return definido && /^\d{4}-\d{2}-\d{2}$/.test(definido) ? definido : avisoPainelAtePadrao(ano)
}

/** A faixa aparece? Só para quem tem retrospectiva, ainda não abriu e dentro do prazo. */
export function mostrarAvisoNoPainel(p: { tem: boolean; vistaEm: string | null; hoje: string; ate: string }): boolean {
  return p.tem && !p.vistaEm && p.hoje <= p.ate
}
