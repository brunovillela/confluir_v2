/**
 * Eventos que o bot do Telegram pode notificar (push) e seus rótulos. Fonte
 * ÚNICA compartilhada entre servidor (db/telegram.ts) e cliente (o formulário
 * de preferências) — por isso NÃO é `server-only`.
 *
 * Preferência é OPT-IN desde 07/10/2026: ausência de chave = desligado. A
 * pessoa liga, por canal, o que quer receber em Meu perfil → Avisos
 * (`usuarios.notif_email_prefs`, `telegram_notif_prefs` e
 * `push_notif_prefs`, jsonb).
 *
 * ACESSO: aviso que traz informação de uma área só aparece (e só pode ser
 * ligado) para quem tem a permissão daquela área — as mesmas que o envio usa
 * para escolher os destinatários. Aviso sobre a própria pessoa (contracheque,
 * férias…) aparece para quem é do quadro; sem `acesso`, vale para todos.
 *
 * GRUPO (06/10/2026 — caixa de entrada × notificações):
 *   • "notificacao" — o que aconteceu com a pessoa: entra no SINO (histórico)
 *     e sai por e-mail/Telegram conforme a preferência;
 *   • "pendencia" — algo espera a pessoa agir: fica na CAIXA DE ENTRADA (que
 *     some quando resolvido) e só avisa por e-mail/Telegram/celular — nunca
 *     no sino;
 *   • "resumo" — lembrete e resumos periódicos: só e-mail/Telegram/celular.
 */
export type GrupoEvento = "notificacao" | "pendencia" | "resumo"

/**
 * Quem pode ligar o aviso: quem tiver uma das `permissoes` — ou, com
 * `coordenador`, quem coordena um departamento. Com `alcada`, além da
 * permissão é preciso alçada de aprovação. `quadro` é para os avisos sobre a
 * própria pessoa: só funcionário, ou funcionário e diretor.
 */
type Acesso = {
  permissoes?: readonly string[]
  coordenador?: boolean
  alcada?: boolean
  quadro?: "funcionario" | "funcionario_ou_diretor"
}

/** Áreas do resumo de vencimentos (lib/db/vencimentos.ts → vencimentosDoTenant). */
const PERMISSOES_VENCIMENTOS = [
  "ferramentas_documentos",
  "ferramentas_documentos_edicao",
  "ferramentas_documentos_gestao",
  "aquisicoes_contratos",
  "aquisicoes_contratos_edicao",
  "apoio_institucional",
  "apoio_institucional_edicao",
  "acordos_coletivos",
  "veiculos_gestao",
  "pessoal_gestao",
  "pessoal_aso",
  "viagens_gestao",
  "financeiro_pagamento",
  "financeiro_leitura",
  "diretoria_mandatos",
  "configuracoes",
  "filiacao_convenios",
  "filiacao_gestao",
  "saude_cat",
  "saude_atendimento",
  "saude_gestao",
  "juridico_geral",
  "juridico_gestao",
] as const

export const EVENTOS_TELEGRAM = [
  { chave: "contracheque", rotulo: "Contracheque liberado", grupo: "notificacao", acesso: { quadro: "funcionario" } },
  { chave: "ponto", rotulo: "Espelho de ponto liberado", grupo: "notificacao", acesso: { quadro: "funcionario" } },
  { chave: "ponto_autorizacao_he", rotulo: "Hora extra autorizada para você (ou cancelada)", grupo: "notificacao", acesso: { quadro: "funcionario" } },
  { chave: "ponto_justificativa", rotulo: "Dias do seu ponto para justificar e a decisão da sua justificativa", grupo: "notificacao", acesso: { quadro: "funcionario" } },
  { chave: "ferias", rotulo: "Férias autorizadas", grupo: "notificacao", acesso: { quadro: "funcionario" } },
  { chave: "diarias", rotulo: "Diárias avaliadas", grupo: "notificacao", acesso: { quadro: "funcionario_ou_diretor" } },
  { chave: "viagens", rotulo: "Viagem reservada, recusada ou cancelada", grupo: "notificacao", acesso: { quadro: "funcionario_ou_diretor" } },
  { chave: "informe", rotulo: "Informe de rendimentos liberado", grupo: "notificacao", acesso: { quadro: "funcionario" } },
  { chave: "retrospectiva", rotulo: "Sua Retrospectiva do ano liberada", grupo: "notificacao", acesso: { quadro: "funcionario" } },
  { chave: "reembolso", rotulo: "Reembolso avaliado", grupo: "notificacao", acesso: { quadro: "funcionario" } },
  { chave: "treinamento", rotulo: "Matrícula em treinamento", grupo: "notificacao", acesso: { quadro: "funcionario" } },
  { chave: "dados_bancarios", rotulo: "Alteração dos seus dados bancários confirmada ou recusada pelo Financeiro", grupo: "notificacao", acesso: { quadro: "funcionario_ou_diretor" } },
  { chave: "pessoal_cancelamento", rotulo: "Férias ou falta cancelada depois de autorizada (quem cuida do Pessoal)", grupo: "notificacao", acesso: { permissoes: ["pessoal_gestao", "pessoal_faltas_justificadas"], coordenador: true } },
  // Só o nome e o dia: o motivo pode ser de saúde (Onda 3 do ponto, 04/12/2026).
  { chave: "ponto_justificativa_equipe", rotulo: "Justificativa do ponto da sua equipe esperando decisão (coordenador)", grupo: "notificacao", acesso: { permissoes: ["pessoal_gestao"], coordenador: true } },
  { chave: "pessoal_aviso_ferias", rotulo: "Aviso de férias assinado pelo funcionário (quem cuida do Pessoal)", grupo: "notificacao", acesso: { permissoes: ["pessoal_gestao"], coordenador: true } },
  // Sem o assunto (o sigilo da deliberação não vale fora do painel): só o prazo e o link.
  { chave: "deliberacao_responsavel", rotulo: "Deliberação de ata atribuída a você", grupo: "notificacao", acesso: { permissoes: ["deliberacoes_livre", "deliberacoes_reservado", "deliberacoes_restrito"] } },
  // Responsável por tarefa pode ser qualquer pessoa do painel (não só quem tem Tarefas).
  { chave: "tarefa_responsavel", rotulo: "Tarefa atribuída a você", grupo: "notificacao" },
  // Confirmação de leitura (lib/db/documentos-leitura-avisos.ts). O e-mail vai sempre: a entidade precisa comprovar que avisou.
  { chave: "documento_leitura", rotulo: "Documento da entidade para você ler, cobrança e prazo da leitura (o e-mail chega mesmo desmarcado)", grupo: "notificacao" },
  // Prazo da tarefa (tick diário): a véspera e o atraso para o responsável;
  // o atraso também para quem pediu a tarefa (lib/db/tarefas-lembrete.ts).
  { chave: "tarefa_prazo", rotulo: "Tarefa sua que vence amanhã ou passou do prazo", grupo: "pendencia" },
  { chave: "tarefa_atrasada", rotulo: "Tarefa que você pediu passou do prazo", grupo: "notificacao" },
  // Tick diário: gasto do projeto passou do orçamento (lib/db/projetos-orcamento-aviso.ts),
  // uma vez por projeto e orçamento, a quem edita projetos e ao coordenador do departamento.
  { chave: "projeto_orcamento", rotulo: "Projeto passou do orçamento (quem edita projetos e o coordenador do departamento responsável)", grupo: "notificacao", acesso: { permissoes: ["ferramentas_projetos_edicao"], coordenador: true } },
  // Conversa da tarefa: o texto da mensagem não sai do painel (só quem escreveu e a tarefa).
  { chave: "tarefa_comentario", rotulo: "Mensagem nova numa tarefa sua ou que você pediu", grupo: "notificacao" },
  // Dependência (Gantt): a última tarefa anterior foi concluída e esta pode começar.
  { chave: "tarefa_liberada", rotulo: "Tarefa sua liberada para começar (as anteriores foram concluídas)", grupo: "notificacao" },
  // Onda 3: automação que avisa uma pessoa; pedido recebido pelo responsável do formulário; pedido concluído para quem pediu.
  { chave: "regra_aviso", rotulo: "Aviso de uma automação de tarefas", grupo: "notificacao" },
  { chave: "pedido_recebido", rotulo: "Pedido recebido por um formulário que você atende", grupo: "pendencia" },
  { chave: "pedido_concluido", rotulo: "Pedido seu concluído pelo setor", grupo: "notificacao" },
  // Onda 4: menção (@Fulano) na conversa da tarefa; novidade numa tarefa ou demanda que a pessoa segue.
  { chave: "tarefa_mencao", rotulo: "Alguém mencionou você na conversa de uma tarefa", grupo: "notificacao" },
  { chave: "item_seguido", rotulo: "Novidade numa tarefa ou demanda que você segue", grupo: "notificacao" },
  // Ofício que quem enviou ainda espera assinatura (3, 7, 14 dias e depois a cada 14).
  { chave: "oficio_assinatura_parada", rotulo: "Ofício que você enviou continua esperando assinatura", grupo: "pendencia" },
  // Avisos a quem precisa AGIR (onda 2, U2): entram só para quem tem a
  // permissão correspondente (ou coordena quem pediu).
  { chave: "pendencia_aprovacao", rotulo: "Ordem de pagamento entrou na sua alçada", grupo: "pendencia", acesso: { permissoes: ["aquisicoes_avaliacoes"], alcada: true } },
  { chave: "pendencia_pessoal", rotulo: "Pedido de férias, diária, reembolso ou falta a avaliar", grupo: "pendencia", acesso: { permissoes: ["pessoal_gestao", "pessoal_diarias", "pessoal_reembolsos", "pessoal_faltas_justificadas", "diretoria_diarias", "configuracoes"], coordenador: true } },
  { chave: "pendencia_custeio", rotulo: "Custeio institucional submetido para autorização", grupo: "pendencia", acesso: { permissoes: ["custeio_institucional_autorizacao"] } },
  { chave: "pendencia_contabilidade", rotulo: "Movimento da folha enviado à contabilidade ou a enviar", grupo: "pendencia", acesso: { permissoes: ["pessoal_contabilidade", "pessoal_contabilidade_envio"] } },
  { chave: "pendencia_filiacao", rotulo: "Solicitação de filiação ou reembolso jurídico a avaliar", grupo: "pendencia", acesso: { permissoes: ["filiacao_gestao", "juridico_gestao", "juridico_geral"] } },
  // Só a quantidade e o número do processo: o teor cita pessoas e fica no painel.
  { chave: "juridico_publicacao", rotulo: "Publicação nova em processo do Jurídico (o responsável; sem responsável, quem cuida do Jurídico)", grupo: "notificacao", acesso: { permissoes: ["juridico_geral", "juridico_gestao", "juridico_homologacoes"] } },
  // Sem nome nem assunto: só que a resposta chegou, com o link.
  { chave: "juridico_encaminhamento", rotulo: "Resposta da pessoa à autorização de um encaminhamento a escritório (quem acompanha; sem ninguém definido, quem cuida do Jurídico)", grupo: "notificacao", acesso: { permissoes: ["juridico_geral", "juridico_gestao", "juridico_homologacoes"] } },
  { chave: "pendencia_espacos", rotulo: "Pedido de uso de espaço", grupo: "pendencia", acesso: { permissoes: ["espacos", "espacos_gestao"] } },
  { chave: "pendencia_viagens", rotulo: "Pedido de viagem a atender", grupo: "pendencia", acesso: { permissoes: ["viagens_gestao"] } },
  { chave: "pendencia_dados_bancarios", rotulo: "Conta bancária incluída, alterada ou excluída por funcionário/diretor a confirmar", grupo: "pendencia", acesso: { permissoes: ["financeiro_pagamento"] } },
  { chave: "compra_cancelada", rotulo: "Solicitação de compra cancelada (a sua ou uma da fila do comprador)", grupo: "notificacao", acesso: { permissoes: ["aquisicoes_compras_edicao", "aquisicoes_comprador"] } },
  { chave: "cotacao_atrasada", rotulo: "Solicitação de compra esperando a cotação além do prazo (comprador e coordenador do departamento)", grupo: "pendencia", acesso: { permissoes: ["aquisicoes_comprador"], coordenador: true } },
  { chave: "custeio_decidido", rotulo: "Custeio que você lançou autorizado, reprovado ou cancelado por outra pessoa", grupo: "notificacao", acesso: { permissoes: ["custeio_institucional_edicao"] } },
  { chave: "ordem_devolvida", rotulo: "Ordem de compra que você lançou devolvida pelo avaliador (e lembrete semanal)", grupo: "notificacao", acesso: { permissoes: ["aquisicoes_compras_edicao", "aquisicoes_compra_direta", "aquisicoes_comprador"] } },
  { chave: "compra_andamento", rotulo: "Sua solicitação de compra foi comprada ou recebida", grupo: "notificacao", acesso: { permissoes: ["aquisicoes_compras_edicao", "aquisicoes_comprador"] } },
  { chave: "pendencia_cotacao", rotulo: "Nova aquisição a cotar (comprador)", grupo: "pendencia", acesso: { permissoes: ["aquisicoes_comprador"] } },
  { chave: "recebimento_atrasado", rotulo: "Compra com a entrega atrasada e sem recebimento registrado (quem comprou, quem pediu e quem recebe)", grupo: "pendencia", acesso: { permissoes: ["aquisicoes_recebimentos", "aquisicoes_compras_edicao", "aquisicoes_compra_direta", "aquisicoes_comprador"] } },
  { chave: "pendencia_recebimentos", rotulo: "Fornecimento a receber", grupo: "pendencia", acesso: { permissoes: ["aquisicoes_recebimentos", "aquisicoes_compras_edicao"] } },
  { chave: "pendencia_caixa", rotulo: "Despesa lançada no seu caixa a reconhecer, despesa sua não reconhecida ou aporte recusado", grupo: "pendencia" },
  { chave: "veiculos_manutencao", rotulo: "Revisão preventiva da frota próxima ou vencida", grupo: "pendencia", acesso: { permissoes: ["veiculos_gestao"] } },
  // Carro que não voltou na previsão de retorno (29/11/2026): o condutor e a recepção.
  { chave: "veiculo_retorno_atrasado", rotulo: "Veículo com você passou da previsão de retorno", grupo: "notificacao" },
  { chave: "veiculos_retorno_recepcao", rotulo: "Veículo da frota não voltou na previsão de retorno", grupo: "pendencia", acesso: { permissoes: ["veiculos_recepcao", "veiculos_gestao"] } },
  // Sugestões de anomalia do tick diário: só a contagem (podem citar funcionário ou condutor).
  { chave: "anomalia_sugerida", rotulo: "Sugestões de anomalia do sistema para avaliar", grupo: "pendencia", acesso: { permissoes: ["ferramentas_anomalias"] } },
  { chave: "feedback_sistema", rotulo: "Relato de problema ou sugestão sobre o sistema (quem cuida das demandas)", grupo: "pendencia", acesso: { permissoes: ["ferramentas_demandas", "ferramentas_tarefas"] } },
  { chave: "atendimento_filiado", rotulo: "Solicitação ou resposta de filiado pelo portal (quem cuida das demandas)", grupo: "pendencia", acesso: { permissoes: ["ferramentas_demandas", "ferramentas_tarefas"] } },
  // Pedido de saúde do portal (RIPD de saúde, R2): só a equipe de saúde, e o
  // texto é sempre genérico — sem nome, CPF nem título (avisos.ts, `sensivel`).
  { chave: "atendimento_saude", rotulo: "Pedido de saúde pelo portal (equipe de saúde; aviso sem dados do filiado)", grupo: "pendencia", acesso: { permissoes: ["saude_atendimento", "saude_gestao"] } },
  // Gestão › IA (19/11/2026): teto mensal a 80% e a 100% (uma vez cada por mês)
  // e chave da entidade recusada pela OpenAI (no máximo uma vez por dia).
  { chave: "gestao_ia", rotulo: "IA da entidade: teto mensal perto do fim ou atingido, e chave da OpenAI recusada", grupo: "notificacao", acesso: { permissoes: ["gestao_sistema"] } },
  // Gestão (20/11/2026): revisão periódica de acessos aberta (coordenador confirma a equipe)
  // e cota mensal de IA do departamento a 80% e a 100%.
  { chave: "revisao_acessos", rotulo: "Revisão de acessos: confirmar quem da sua equipe ainda precisa do acesso", grupo: "notificacao", acesso: { permissoes: ["gestao_sistema"], coordenador: true } },
  { chave: "ia_cota_departamento", rotulo: "IA do departamento: cota mensal perto do fim ou atingida", grupo: "notificacao", acesso: { permissoes: ["gestao_sistema"], coordenador: true } },
  // Gestão › E-mail (27/11/2026, fase 5): teto e cota a 80% e 100%, rejeição alta,
  // chave da conta própria recusada, remetente sem domínio verificado e falhas seguidas.
  { chave: "gestao_email", rotulo: "E-mail da entidade: teto mensal, rejeição alta, créditos acabando, conta própria com problema ou envios falhando", grupo: "notificacao", acesso: { permissoes: ["gestao_sistema"] } },
  { chave: "email_cota_departamento", rotulo: "E-mails do departamento: cota mensal perto do fim ou atingida", grupo: "notificacao", acesso: { permissoes: ["gestao_sistema"], coordenador: true } },
  { chave: "lembrete_pendencias", rotulo: "Lembrete diário do que está esperando você", grupo: "resumo" },
  { chave: "resumo_vencimentos", rotulo: "Resumo diário de vencimentos das áreas que você cuida", grupo: "resumo", acesso: { permissoes: PERMISSOES_VENCIMENTOS } },
  { chave: "resumo_semanal", rotulo: "Resumo semanal de gestão (segunda-feira)", grupo: "resumo" },
  // O mesmo resumo por IA do painel (Comunicação), uma vez por dia, quando é gerado.
  { chave: "resumo_noticias", rotulo: "Resumo de notícias do dia (o mesmo do painel)", grupo: "resumo" },
] as const satisfies readonly { chave: string; rotulo: string; grupo: GrupoEvento; acesso?: Acesso }[]

export type EventoTelegram = (typeof EVENTOS_TELEGRAM)[number]["chave"]

/** Só os eventos do grupo "notificacao" entram no sino. */
export function entraNoSino(evento: EventoTelegram): boolean {
  return EVENTOS_TELEGRAM.find((e) => e.chave === evento)?.grupo === "notificacao"
}

export type PreferenciasTelegram = Record<EventoTelegram, boolean>

/** Normaliza o jsonb cru em prefs completas (opt-in: só `true` liga). */
export function normalizarPreferencias(bruto: unknown): PreferenciasTelegram {
  const obj =
    bruto && typeof bruto === "object" ? (bruto as Record<string, unknown>) : {}
  const prefs = {} as PreferenciasTelegram
  for (const { chave } of EVENTOS_TELEGRAM) {
    prefs[chave] = obj[chave] === true
  }
  return prefs
}

/** O que decide quais avisos a pessoa pode ligar. */
export type PerfilDeAvisos = {
  permissoes: Record<string, unknown> | null
  /** Coordena algum departamento. */
  coordenador: boolean
  /** Tem alçada de aprovação de ordens (> 0). */
  alcada: boolean
  /** É funcionário (quadro de pessoal). */
  funcionario: boolean
  /** Integra a diretoria do mandato vigente. */
  diretor: boolean
}

/** A pessoa pode ligar este aviso? (Meu perfil → Avisos e a gravação.) */
export function eventoPermitido(evento: EventoTelegram, perfil: PerfilDeAvisos): boolean {
  const def = EVENTOS_TELEGRAM.find((e) => e.chave === evento)
  if (!def) return false
  if (!("acesso" in def)) return true
  const acesso: Acesso = def.acesso
  if (acesso.quadro) return perfil.funcionario || (acesso.quadro === "funcionario_ou_diretor" && perfil.diretor)
  if (acesso.alcada && !perfil.alcada) return false
  const temPermissao = (acesso.permissoes ?? []).some((c) => perfil.permissoes?.[c] === true)
  return temPermissao || (Boolean(acesso.coordenador) && perfil.coordenador)
}
