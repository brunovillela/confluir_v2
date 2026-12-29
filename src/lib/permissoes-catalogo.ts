/**
 * Catálogo das permissões (colunas boolean de `permissoes`) agrupadas por área,
 * com rótulos legíveis. Fonte única da tela de Usuários e Permissões.
 * Seguro para o client (sem `server-only`). Ver [[confluir-fase-3a]].
 */

export type FlagPermissao = { chave: string; rotulo: string }
export type AreaPermissao = { area: string; flags: FlagPermissao[] }

export const CATALOGO_PERMISSOES: AreaPermissao[] = [
  {
    area: "Aquisições",
    flags: [
      { chave: "aquisicoes_compras", rotulo: "Aquisição" },
      { chave: "aquisicoes_compras_edicao", rotulo: "Aquisição — editar" },
      { chave: "aquisicoes_compra_direta", rotulo: "Aquisição — registrar aquisição direta" },
      { chave: "aquisicoes_comprador", rotulo: "Comprador (operar processos)" },
      { chave: "aquisicoes_avaliacoes", rotulo: "Avaliação de ordens (alçada)" },
      { chave: "aquisicoes_contratos", rotulo: "Contratos" },
      { chave: "aquisicoes_contratos_edicao", rotulo: "Contratos — editar" },
      { chave: "aquisicoes_contratos_autorizacao", rotulo: "Contratos — autorizar (contrato e pagamentos extraordinários)" },
      { chave: "aquisicoes_fornecedores", rotulo: "Fornecedores" },
      { chave: "aquisicoes_fornecedores_edicao", rotulo: "Fornecedores — cadastrar, editar e mesclar" },
      { chave: "aquisicoes_recebimentos", rotulo: "Recebimentos" },
    ],
  },
  {
    area: "Financeiro",
    flags: [
      { chave: "financeiro_caixa", rotulo: "Caixa" },
      { chave: "financeiro_caixa_admin", rotulo: "Caixa — administração" },
      { chave: "financeiro_pagamento", rotulo: "Ordens de pagamento" },
      { chave: "financeiro_centro_custo", rotulo: "Centros de custo" },
      { chave: "financeiro_receitas_sindicais", rotulo: "Receitas sindicais" },
      { chave: "financeiro_tributos", rotulo: "Tributos" },
      { chave: "financeiro_apoio", rotulo: "Apoio financeiro" },
      { chave: "financeiro_leitura", rotulo: "Financeiro — somente leitura" },
      { chave: "financeiro_auditoria", rotulo: "Auditoria das ordens — configurar regras" },
      { chave: "financeiro_estorno", rotulo: "Estorno de pagamento — registrar e configurar prazo" },
    ],
  },
  {
    area: "Filiação",
    flags: [
      { chave: "filiacao_filiados", rotulo: "Filiados" },
      { chave: "filiacao_gestao", rotulo: "Gestão da filiação" },
      { chave: "filiacao_lgpd", rotulo: "LGPD — anonimizar cadastro (direito ao esquecimento)" },
      { chave: "filiacao_receitas", rotulo: "Receitas e contribuições" },
      { chave: "filiacao_reembolsos", rotulo: "Reembolsos" },
      { chave: "filiacao_empresas", rotulo: "Empresas" },
      { chave: "filiacao_convenios", rotulo: "Convênios" },
      { chave: "filiacao_consulta_convenios", rotulo: "Consulta de convênios" },
      { chave: "filiacao_hospedagens", rotulo: "Hospedagens" },
      { chave: "filiacao_hospedagens_edicao", rotulo: "Hospedagens — editar" },
      { chave: "filiacao_hospedagens_gestao", rotulo: "Hospedagens — gestão" },
    ],
  },
  {
    area: "Pessoal",
    flags: [
      { chave: "pessoal_gestao", rotulo: "Gestão de pessoal" },
      { chave: "pessoal_contracheque", rotulo: "Contracheques" },
      { chave: "pessoal_anuenios", rotulo: "Anuênios" },
      { chave: "pessoal_niveis_salariais", rotulo: "Níveis salariais" },
      { chave: "pessoal_diarias", rotulo: "Diárias" },
      { chave: "pessoal_reembolsos", rotulo: "Reembolsos do ACT" },
      { chave: "pessoal_aso", rotulo: "ASO" },
      { chave: "pessoal_faltas_justificadas", rotulo: "Faltas justificadas" },
      { chave: "pessoal_registro_ponto", rotulo: "Registro de ponto" },
      { chave: "pessoal_informes_rendimentos", rotulo: "Informes de rendimentos" },
      { chave: "pessoal_contabilidade", rotulo: "Movimento da folha — contabilidade (consultar, exportar, dar recebimento)" },
      { chave: "pessoal_contabilidade_envio", rotulo: "Movimento da folha — conferir e enviar à contabilidade" },
    ],
  },
  {
    area: "Veículos",
    flags: [
      { chave: "veiculos", rotulo: "Veículos" },
      { chave: "veiculos_gestao", rotulo: "Gestão de veículos" },
      {
        chave: "veiculos_recepcao",
        rotulo: "Recepção (saída/devolução e agendamentos)",
      },
      { chave: "veiculos_checklist", rotulo: "Checklist da frota" },
      { chave: "veiculos_manutencao", rotulo: "Manutenções" },
      { chave: "veiculos_condutores", rotulo: "Condutores" },
      { chave: "veiculos_contratos", rotulo: "Contratos de aluguel" },
      { chave: "veiculos_infracoes", rotulo: "Infrações" },
    ],
  },
  {
    area: "Saúde",
    flags: [
      { chave: "saude_cat", rotulo: "CATs" },
      { chave: "saude_atendimento", rotulo: "Atendimentos" },
      { chave: "saude_gestao", rotulo: "Gestão de saúde" },
    ],
  },
  {
    area: "Jurídico",
    flags: [
      { chave: "juridico_geral", rotulo: "Jurídico geral" },
      { chave: "juridico_gestao", rotulo: "Gestão jurídica" },
      { chave: "juridico_homologacoes", rotulo: "Homologações" },
    ],
  },
  {
    area: "Ferramentas administrativas",
    flags: [
      { chave: "ferramentas_projetos", rotulo: "Projetos" },
      { chave: "ferramentas_projetos_edicao", rotulo: "Projetos — editar" },
      { chave: "ferramentas_demandas", rotulo: "Demandas" },
      { chave: "ferramentas_tarefas", rotulo: "Tarefas" },
      { chave: "ferramentas_anomalias", rotulo: "Anomalias" },
      { chave: "ferramentas_documentos", rotulo: "Documentos — consultar" },
      { chave: "ferramentas_documentos_edicao", rotulo: "Documentos — criar e editar" },
      { chave: "ferramentas_documentos_gestao", rotulo: "Documentos — categorias, acesso, arquivamento e descarte" },
      { chave: "ferramentas_agendas", rotulo: "Agenda" },
      { chave: "ferramentas_agendas_edicao", rotulo: "Agenda — criar e editar compromissos" },
      { chave: "ferramentas_oficios", rotulo: "Ofícios" },
      { chave: "ferramentas_oficios_todos", rotulo: "Ofícios — todos os departamentos" },
      { chave: "ferramentas_ci", rotulo: "Comunicação interna" },
      { chave: "ferramentas_busca_pessoas", rotulo: "Busca de pessoas" },
    ],
  },
  {
    area: "Diretoria",
    flags: [
      { chave: "diretoria_mandatos", rotulo: "Mandatos e integrantes" },
      { chave: "diretoria_diarias", rotulo: "Diárias da diretoria" },
      { chave: "diretoria_atas_consulta", rotulo: "Atas de reunião — consultar" },
      { chave: "diretoria_reunioes", rotulo: "Atas de reunião — criar e editar" },
      // Nível de sigilo das deliberações: CUMULATIVO, vale a mais alta marcada
      // (nenhuma = nenhum). lib/deliberacoes-constantes.ts → nivelSigilo.
      { chave: "deliberacoes_livre", rotulo: "Deliberações — sigilo livre" },
      { chave: "deliberacoes_reservado", rotulo: "Deliberações — até reservado" },
      { chave: "deliberacoes_restrito", rotulo: "Deliberações — até restrito (todas)" },
    ],
  },
  {
    // Substitui `diretoria_passagens`, herdada do Bubble e sem tela
    // (supabase/viagens.sql copia quem a tinha).
    area: "Viagens",
    flags: [
      { chave: "viagens_gestao", rotulo: "Passagens e hospedagens — atender e lançar" },
      { chave: "viagens_solicitar", rotulo: "Solicitar viagem para si" },
      { chave: "viagens_solicitar_terceiros", rotulo: "Solicitar viagem para terceiros" },
    ],
  },
  {
    area: "Representação Sindical",
    flags: [
      { chave: "assembleias", rotulo: "Votações e assembleias" },
      { chave: "oposicao", rotulo: "Oposição à contribuição assistencial" },
      // Valem quando a decisão jurídica "permissões separadas" está ligada
      // (entidade ou campanha); sem ela, "oposicao" faz tudo.
      { chave: "oposicao_configurar", rotulo: "Oposição — configurar campanhas (com permissões separadas)" },
      { chave: "oposicao_avaliar", rotulo: "Oposição — avaliar oposições (com permissões separadas)" },
      { chave: "acordos_coletivos", rotulo: "Acordos coletivos" },
      {
        chave: "negociacoes",
        rotulo: "Negociações sindicais (pauta e propostas — sigiloso)",
      },
      { chave: "empregadores", rotulo: "Empregadores e fontes pagadoras" },
      { chave: "congressos", rotulo: "Congressos e conferências — consultar" },
      { chave: "congressos_gestao", rotulo: "Congressos e conferências — configurar e gerir participantes" },
      { chave: "congressos_credenciamento", rotulo: "Congressos e conferências — mesa de credenciamento, porta e quórum" },
      { chave: "congressos_relatoria", rotulo: "Congressos e conferências — relatoria, consolidação e mesa da plenária" },
    ],
  },
  {
    area: "Patrimônio",
    flags: [
      { chave: "patrimonio_geral", rotulo: "Patrimônio" },
      { chave: "patrimonio_leitura", rotulo: "Patrimônio — somente leitura" },
    ],
  },
  {
    area: "Cessão de espaços",
    flags: [
      { chave: "espacos", rotulo: "Cessão de espaços" },
      { chave: "espacos_gestao", rotulo: "Cessão — cadastrar espaço e agenda" },
      { chave: "espacos_autorizacao", rotulo: "Cessão — autorizar (avaliação política)" },
    ],
  },
  {
    area: "Eventos",
    flags: [
      { chave: "eventos", rotulo: "Eventos" },
      { chave: "eventos_gestao", rotulo: "Gestão de eventos" },
      { chave: "eventos_recepcao", rotulo: "Recepção (confirmar presença)" },
    ],
  },
  {
    area: "Comunicação",
    flags: [
      { chave: "noticias", rotulo: "Notícias" },
      {
        chave: "comunicacao_etiquetas",
        rotulo: "Etiquetas para os Correios (endereços dos filiados)",
      },
      {
        chave: "comunicacao_mensagens",
        rotulo: "Mensagens aos filiados (aniversariantes e mala direta)",
      },
    ],
  },
  {
    area: "Institucional",
    flags: [
      { chave: "configuracoes", rotulo: "Organização (identidade e sedes)" },
      { chave: "registro_mte", rotulo: "Registro sindical (MTE)" },
      { chave: "ferramentas_emails_internos", rotulo: "E-mails institucionais" },
      { chave: "ferramentas_linhas_telefone", rotulo: "Linhas institucionais" },
      { chave: "apoio_institucional", rotulo: "Ajudas institucionais" },
      {
        chave: "apoio_institucional_edicao",
        rotulo: "Ajudas institucionais — editar",
      },
      { chave: "custeio_institucional", rotulo: "Custeio institucional — consultar (os de todos só com Ver os lançamentos de todos)" },
      {
        chave: "custeio_institucional_edicao",
        rotulo: "Custeio institucional — lançar e editar (vê só os que cadastrou)",
      },
      {
        chave: "custeio_institucional_todos",
        rotulo: "Custeio institucional — ver os lançamentos de todos",
      },
      {
        chave: "custeio_institucional_autorizacao",
        rotulo: "Custeio institucional — autorizar (custeio e pagamentos extraordinários)",
      },
    ],
  },
  {
    area: "Gestão",
    flags: [
      { chave: "gestao_sistema", rotulo: "Gestão do sistema (IA, integrações e revisão de acessos)" },
      { chave: "permissoes", rotulo: "Gerenciar usuários e permissões" },
      { chave: "institucional_auditoria", rotulo: "Auditoria (quem alterou o quê)" },
    ],
  },
]

/** Todas as chaves de flag, achatadas. */
export const CHAVES_PERMISSAO: string[] = CATALOGO_PERMISSOES.flatMap((a) =>
  a.flags.map((f) => f.chave)
)

/** Rótulo de uma chave (para resumos). */
export const ROTULO_PERMISSAO: Record<string, string> = Object.fromEntries(
  CATALOGO_PERMISSOES.flatMap((a) => a.flags.map((f) => [f.chave, f.rotulo]))
)
