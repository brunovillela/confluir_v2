/**
 * Caixa de entrada por responsável (docs/plano-caixa-entrada.md, 15/12/2026).
 *
 * A permissão diz quem PODE ver e agir; a Caixa precisa dizer quem DEVE agir.
 * Cada fonte de `pendenciasPara` (lib/db/pendencias.ts) é de um tipo:
 *   • pessoal — já é da pessoa (tarefa dela, assinatura dela, equipe que ela
 *     coordena…): não muda;
 *   • alçada  — autorização de ordem dentro da alçada: quem tem alçada decide;
 *   • fila    — fila de equipe, aberta a quem tem a permissão. Ela pertence a
 *     uma ÁREA, e a área (ou a fila, como exceção) pode ter responsáveis.
 *
 * Fila com responsáveis vai só para eles e para quem a acompanha; quem só tem
 * acesso a vê no bloco "Outras filas que você pode ver". Fila sem responsável
 * segue para todos com acesso, como antes, marcada "sem responsável".
 *
 * Puro (sem banco): usado pela Caixa, pelos avisos, pela página "Quem cuida de
 * quê" e pelos testes de unidade.
 */

export type TipoFonte = "pessoal" | "alcada" | "fila"

export type AreaCaixa = {
  id: string
  nome: string
  descricao: string
  /** Chaves das fontes (filas) da área, na ordem em que aparecem na página. */
  filas: readonly string[]
  /**
   * Quem tem acesso à área: qualquer uma destas permissões. É o MESMO portão
   * de cada fila em lib/db/pendencias.ts — área com filas de portões
   * diferentes deixaria uma fila com responsável que não a enxerga.
   */
  acesso: readonly string[]
}

export const AREAS_CAIXA: readonly AreaCaixa[] = [
  {
    id: "pessoal_ferias",
    nome: "Pessoal — férias",
    descricao: "Pedidos de férias a autorizar.",
    filas: ["ferias"],
    acesso: ["pessoal_gestao"],
  },
  {
    id: "pessoal_faltas",
    nome: "Pessoal — faltas justificadas",
    descricao: "Faltas justificadas a avaliar.",
    filas: ["faltas"],
    acesso: ["pessoal_gestao", "pessoal_faltas_justificadas"],
  },
  {
    id: "pessoal_reembolsos",
    nome: "Pessoal — reembolsos",
    descricao: "Reembolsos dos funcionários a avaliar.",
    filas: ["reembolsos_pessoal"],
    acesso: ["pessoal_gestao", "pessoal_reembolsos"],
  },
  {
    id: "pessoal_diarias",
    nome: "Pessoal — diárias dos funcionários",
    descricao: "Remessas de diárias a avaliar.",
    filas: ["diarias"],
    acesso: ["pessoal_gestao", "pessoal_diarias"],
  },
  {
    id: "pessoal_ponto",
    nome: "Pessoal — ponto",
    descricao: "Conferência das marcações, justificativas, contestações, jornadas e acertos do banco.",
    filas: [
      "ponto_conferir",
      "ponto_justificativas",
      "ponto_compensacoes",
      "ponto_contestacoes",
      "ponto_acerto_recorrente",
      "sem_jornada",
      "uso_fora_aviso",
    ],
    acesso: ["pessoal_gestao"],
  },
  {
    id: "pessoal_cadastro",
    nome: "Pessoal — admissões e plano de saúde",
    descricao: "Roteiros de admissão e desligamento, experiência e conferência do plano.",
    filas: ["pessoal_roteiros", "pessoal_experiencia", "plano_saude"],
    acesso: ["pessoal_gestao"],
  },
  {
    id: "folha_envio",
    nome: "Movimento da folha — envio",
    descricao: "Passou o dia 15: conferir e enviar a competência à contabilidade.",
    filas: ["folha_enviar"],
    acesso: ["pessoal_contabilidade_envio"],
  },
  {
    id: "folha_contabilidade",
    nome: "Movimento da folha — contabilidade",
    descricao: "Competência enviada, aguardando o recebimento da contabilidade.",
    filas: ["folha_receber"],
    acesso: ["pessoal_contabilidade"],
  },
  {
    id: "diretoria_diarias",
    nome: "Diretoria — diárias",
    descricao: "Remessas de diárias da diretoria.",
    filas: ["diarias_diretoria"],
    acesso: ["diretoria_diarias", "configuracoes"],
  },
  {
    id: "diretoria_deliberacoes",
    nome: "Diretoria — deliberações",
    descricao: "Deliberações das atas com o prazo vencido (até o nível de sigilo de cada um).",
    filas: ["deliberacoes_vencidas"],
    acesso: ["diretoria_reunioes"],
  },
  {
    id: "filiacao",
    nome: "Filiação",
    descricao: "Fichas, processos de filiação e desfiliação e pedidos do portal.",
    filas: [
      "filiacao_solicitacoes",
      "filiacao_solicitacoes_atrasadas",
      "filiacao_fichas_paradas",
      "filiacao_processos_parados",
      "filiacao_pedidos_portal",
      "homologacao_desfiliacao",
    ],
    acesso: ["filiacao_gestao"],
  },
  {
    id: "receitas",
    nome: "Receitas e descontos",
    descricao: "Relações de desconto, cobranças e inclusões e exclusões a comunicar.",
    filas: [
      "repasse_atrasado",
      "repasse_automatica_parada",
      "repasse_rh_lancar",
      "desconto_exclusao_nao_cumprida",
      "desconto_comunicar",
    ],
    acesso: ["filiacao_receitas", "filiacao_gestao"],
  },
  {
    id: "juridico",
    nome: "Jurídico",
    descricao: "Reembolsos do escritório a avaliar.",
    filas: ["reembolsos_juridico"],
    acesso: ["juridico_gestao", "juridico_geral"],
  },
  {
    id: "espacos",
    nome: "Cessão de espaços",
    descricao: "Pedidos de espaço em análise.",
    filas: ["espacos"],
    acesso: ["espacos", "espacos_gestao"],
  },
  {
    id: "viagens",
    nome: "Viagens",
    descricao: "Passagens e hospedagens a atender.",
    filas: ["viagens"],
    acesso: ["viagens_gestao"],
  },
  {
    id: "aquisicao_comprador",
    nome: "Aquisição — comprador",
    descricao: "Aquisições a cotar e comprar.",
    filas: ["compras_comprador"],
    acesso: ["aquisicoes_comprador"],
  },
  {
    id: "aquisicao_recebimentos",
    nome: "Aquisição — recebimentos",
    descricao: "Fornecimentos a receber.",
    filas: ["recebimentos"],
    acesso: ["aquisicoes_recebimentos", "aquisicoes_compras_edicao"],
  },
  {
    id: "aquisicao_creditos",
    nome: "Aquisição — créditos com fornecedor",
    descricao: "Créditos de compras canceladas perto de vencer.",
    filas: ["creditos_vencendo"],
    acesso: ["aquisicoes_compras_edicao", "aquisicoes_compra_direta", "aquisicoes_comprador"],
  },
  {
    id: "custeio_autorizacao",
    nome: "Custeio institucional — autorização",
    descricao: "Custeios submetidos aguardando autorização, com os vencidos e os parados à frente.",
    filas: ["custeios_vencidos_autorizacao", "custeios_parados_autorizacao", "custeios_autorizar"],
    acesso: ["custeio_institucional_autorizacao"],
  },
  {
    id: "financeiro",
    nome: "Financeiro — pagamentos",
    descricao: "Possível segundo pagamento e dados bancários a confirmar.",
    filas: ["ordens_segundo_pagamento", "dados_bancarios_alteracoes"],
    acesso: ["financeiro_pagamento"],
  },
  {
    id: "financeiro_tributos",
    nome: "Financeiro — tributos",
    descricao: "Guias de tributos a vencer.",
    filas: ["tributos_guias"],
    acesso: ["financeiro_tributos"],
  },
  {
    id: "votacoes",
    nome: "Votações",
    descricao: "Link pessoal de voto e entrega do e-mail aos aptos.",
    filas: ["votacao_sem_link", "votacao_link_nao_usado", "votacao_entrega_ruim"],
    acesso: ["assembleias"],
  },
  {
    id: "frota",
    nome: "Frota",
    descricao: "Revisões preventivas próximas ou vencidas.",
    filas: ["preventivas"],
    acesso: ["veiculos_gestao"],
  },
  {
    id: "documentos",
    nome: "Documentos",
    descricao: "Número a confirmar, revisão em cadeia que parou e arquivos com o prazo de guarda vencido.",
    filas: ["documentos_numero", "documentos_cadeia", "documentos_guarda"],
    acesso: ["ferramentas_documentos_gestao"],
  },
  {
    id: "documentos_revisao",
    nome: "Documentos — verificação",
    descricao: "Rascunhos criados pela mudança das regras e documentos com fonte alterada, para conferir.",
    filas: ["documentos_verificar", "documentos_fonte"],
    acesso: ["ferramentas_documentos_edicao"],
  },
  {
    id: "sistema_anomalias",
    nome: "Sistema — anomalias",
    descricao: "Sugestões de anomalia a avaliar.",
    filas: ["anomalias_sugeridas"],
    acesso: ["ferramentas_anomalias"],
  },
  {
    id: "sistema_relatos",
    nome: "Sistema — relatos",
    descricao: "Relatos de problema e sugestões sobre o sistema.",
    filas: ["relatos_sistema"],
    acesso: ["ferramentas_demandas", "ferramentas_tarefas"],
  },
]

/** Nome curto de cada fila (o título que aparece na Caixa de entrada). */
export const NOMES_FILAS: Readonly<Record<string, string>> = {
  ferias: "Férias a autorizar",
  custeios_autorizar: "Custeios a autorizar",
  custeios_vencidos_autorizacao: "Custeios vencidos sem autorização",
  custeios_parados_autorizacao: "Custeios parados na autorização",
  faltas: "Faltas justificadas",
  reembolsos_pessoal: "Reembolsos dos funcionários",
  diarias: "Diárias dos funcionários",
  ponto_conferir: "Ponto a conferir",
  ponto_justificativas: "Justificativas de ponto",
  ponto_compensacoes: "Compensações do banco de horas",
  ponto_contestacoes: "Contestações de ponto",
  ponto_acerto_recorrente: "Acertos do banco de horas",
  sem_jornada: "Funcionários sem jornada",
  uso_fora_aviso: "Uso fora do expediente",
  pessoal_roteiros: "Roteiros de admissão e desligamento",
  pessoal_experiencia: "Fim da experiência",
  plano_saude: "Plano de saúde",
  folha_enviar: "Movimento da folha a enviar",
  folha_receber: "Movimento da folha a receber (contabilidade)",
  diarias_diretoria: "Diárias da diretoria",
  deliberacoes_vencidas: "Deliberações vencidas",
  filiacao_solicitacoes: "Pedidos de filiação",
  filiacao_solicitacoes_atrasadas: "Pedidos de filiação atrasados",
  filiacao_fichas_paradas: "Fichas paradas",
  filiacao_processos_parados: "Processos parados",
  filiacao_pedidos_portal: "Pedidos do portal",
  homologacao_desfiliacao: "Desfiliações por homologação",
  repasse_atrasado: "Relações de desconto atrasadas",
  repasse_automatica_parada: "Cobrança automática parada",
  repasse_rh_lancar: "Relações do RH a lançar",
  desconto_exclusao_nao_cumprida: "Exclusões não cumpridas",
  desconto_comunicar: "Inclusões e exclusões a comunicar",
  reembolsos_juridico: "Reembolsos do jurídico",
  espacos: "Pedidos de espaço",
  viagens: "Pedidos de viagem",
  compras_comprador: "Aquisições a comprar",
  recebimentos: "Recebimentos",
  creditos_vencendo: "Créditos perto de vencer",
  ordens_segundo_pagamento: "Possível segundo pagamento",
  dados_bancarios_alteracoes: "Dados bancários a confirmar",
  tributos_guias: "Guias de tributos",
  votacao_sem_link: "Aptos sem link de voto",
  votacao_link_nao_usado: "Link de voto não usado",
  votacao_entrega_ruim: "Entrega do e-mail de voto",
  preventivas: "Revisões preventivas",
  documentos_numero: "Documentos aguardando número",
  documentos_cadeia: "Revisão em cadeia parada",
  documentos_guarda: "Arquivos com prazo de guarda vencido",
  documentos_verificar: "Documentos a verificar",
  documentos_fonte: "Documentos com fonte alterada",
  anomalias_sugeridas: "Anomalias sugeridas",
  relatos_sistema: "Relatos sobre o sistema",
}

/** Fontes que já são da pessoa: nunca passam pelo responsável. */
export const FONTES_PESSOAIS: ReadonlySet<string> = new Set([
  "tarefas_minhas_atrasadas",
  "tarefas_minhas_proximas",
  "deliberacoes_minhas_vencidas",
  "deliberacoes_minhas_proximas",
  "ponto_meus_dias",
  "ponto_minha_ciencia",
  "assinaturas",
  "compras_devolvidas",
  "ordens_devolvidas",
  "notas_marketplace",
  "oficios_parados_assinatura",
  "caixa_reconhecer",
  "caixa_nao_reconhecidas",
  "coord_ferias",
  "coord_faltas",
  "coord_diarias",
  "coord_ponto_justificativas",
  "coord_ponto_compensacoes",
  "documentos_aprovar",
  "documentos_ler",
])

/**
 * Atendimentos do portal: uma fila só com dois públicos separados pelo
 * assunto (equipe geral e equipe de saúde, com sigilo). Fica fora dos
 * responsáveis até virar duas filas.
 */
export const FONTES_SEM_RESPONSAVEL: ReadonlySet<string> = new Set(["atendimentos"])

/** Autorização de ordens: decide quem tem alçada. */
export const FONTES_ALCADA: ReadonlySet<string> = new Set(["ordens", "ordens_vencidas_autorizacao"])

const AREA_DA_FILA = new Map<string, AreaCaixa>(AREAS_CAIXA.flatMap((a) => a.filas.map((f) => [f, a] as const)))

export function areaDaFila(chave: string): AreaCaixa | null {
  return AREA_DA_FILA.get(chave) ?? null
}

export function areaPorId(id: string): AreaCaixa | null {
  return AREAS_CAIXA.find((a) => a.id === id) ?? null
}

/** Fonte desconhecida conta como pessoal: na dúvida, não some de ninguém. */
export function tipoDaFonte(chave: string): TipoFonte {
  if (FONTES_ALCADA.has(chave)) return "alcada"
  if (AREA_DA_FILA.has(chave)) return "fila"
  return "pessoal"
}

/**
 * Responsáveis nomeados, por alvo: `area:<id>` vale para a área inteira e
 * `fila:<chave>` é a exceção de uma fila.
 */
export type Responsaveis = ReadonlyMap<string, readonly string[]>

export const alvoArea = (id: string) => `area:${id}`
export const alvoFila = (chave: string) => `fila:${chave}`

/**
 * Quem responde pela fila: os da exceção, se houver; senão os da área.
 * Lista vazia = fila sem responsável.
 */
export function responsaveisDaFila(chave: string, responsaveis: Responsaveis): readonly string[] {
  const proprios = responsaveis.get(alvoFila(chave)) ?? []
  if (proprios.length) return proprios
  const area = areaDaFila(chave)
  return area ? (responsaveis.get(alvoArea(area.id)) ?? []) : []
}

export type SituacaoNaCaixa = "minha" | "sem_responsavel" | "acompanhada" | "outra"

/**
 * Onde a fonte entra para a pessoa: na Caixa (é dela, ou ninguém foi nomeado)
 * ou no bloco "Outras filas". Sem usuário (rotina sem pessoa) tudo é "minha".
 */
export function situacaoNaCaixa(
  chave: string,
  usuarioId: string | null | undefined,
  responsaveis: Responsaveis,
  acompanha: ReadonlySet<string>
): SituacaoNaCaixa {
  if (tipoDaFonte(chave) !== "fila") return "minha"
  const quem = responsaveisDaFila(chave, responsaveis)
  if (!quem.length) return "sem_responsavel"
  if (!usuarioId || quem.includes(usuarioId)) return "minha"
  return acompanha.has(chave) ? "acompanhada" : "outra"
}

/**
 * Separa a lista: o que vai para a Caixa (com o selo "sem responsável" quando
 * for o caso) e o que vai para "Outras filas".
 */
export function separarPorResponsavel<T extends { chave: string }>(
  lista: readonly T[],
  usuarioId: string | null | undefined,
  responsaveis: Responsaveis,
  acompanha: ReadonlySet<string>
): { minhas: (T & { semResponsavel?: true; acompanhada?: true })[]; outras: T[] } {
  const minhas: (T & { semResponsavel?: true; acompanhada?: true })[] = []
  const outras: T[] = []
  for (const p of lista) {
    const s = situacaoNaCaixa(p.chave, usuarioId, responsaveis, acompanha)
    if (s === "outra") outras.push(p)
    else if (s === "sem_responsavel") minhas.push({ ...p, semResponsavel: true })
    else if (s === "acompanhada") minhas.push({ ...p, acompanhada: true })
    else minhas.push(p)
  }
  return { minhas, outras }
}

/**
 * Público de um aviso de pedido novo da fila: com responsáveis, só eles e quem
 * acompanha (entre os que têm acesso); sem responsável, ou se nenhum deles
 * tem mais acesso, todos com acesso.
 */
export function publicoDoAviso<T extends { id: string }>(
  fila: string,
  comAcesso: readonly T[],
  responsaveis: Responsaveis,
  acompanhantes: ReadonlySet<string>
): T[] {
  const quem = responsaveisDaFila(fila, responsaveis)
  if (!quem.length) return [...comAcesso]
  const publico = comAcesso.filter((d) => quem.includes(d.id) || acompanhantes.has(d.id))
  // Responsável que perdeu o acesso (ou saiu): o pedido não pode ficar sem ninguém.
  return publico.length ? publico : [...comAcesso]
}
