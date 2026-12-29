<!-- GERADO por scripts/gerar-dicionario.mjs a partir do banco. Não editar à mão: mude o comentário no banco (migração) e rode `npm run db:dicionario`. -->

# Diagrama — Pessoal (RH da entidade)

Só chaves (PK e FK). Tabelas de outros módulos aparecem sem atributos. Colunas e descrições: [dicionário](../dicionario/pessoal.md).

```mermaid
erDiagram
  aso {
    uuid id PK
    uuid funcionario_id FK
  }
  pes_atestados_medicos {
    uuid id PK
    uuid funcionario_id FK
  }
  pessoal_anuenio {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid nivel_atual_id FK
    uuid proximo_nivel_id FK
  }
  pessoal_anuenio_base {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid sindicato_id FK
  }
  pessoal_atividade_documentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid atividade_id FK
    uuid documento_id FK
  }
  pessoal_atividade_medidas_seguranca {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid atividade_id FK
    uuid treinamento_id FK
    uuid risco_id FK
  }
  pessoal_atividades {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_atividades_executores {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid atividade_id FK
    uuid fornecedor_id FK
  }
  pessoal_atividades_ferramentas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid atividades_id FK
    uuid atividade_id FK
  }
  pessoal_atividades_perigos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid atividade_id FK
  }
  pessoal_atividades_riscos {
    uuid id PK
    uuid perigo_id FK
    uuid emp_proprietaria_id FK
    uuid atividade_id FK
    uuid executor_id FK
  }
  pessoal_atribuicoes_cargo {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid cargo_id FK
    uuid funcao_id FK
    uuid atividade_id FK
  }
  pessoal_ausencias {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid atestado_id FK
    uuid ferias_id FK
    uuid falta_id FK
    uuid compensacao_id FK
  }
  pessoal_cargo {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid sindicato_id FK
  }
  pessoal_contatos_emergencia {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid atualizado_por FK
  }
  pessoal_contracheque_importacao_itens {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid importacao_id FK
    uuid funcionario_id FK
    uuid contracheque_id FK
    uuid aplicado_por FK
  }
  pessoal_contracheque_importacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid remessa_id FK
    uuid criado_por FK
  }
  pessoal_contracheques {
    uuid id PK
    uuid funcionario_id FK
    uuid remessa_id FK
    uuid ordem_pagamento_id FK
  }
  pessoal_contracheques_config {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid centro_custo_despesa_id FK
    uuid departamento_id FK
    uuid atualizada_por FK
  }
  pessoal_contracheques_remessas {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_dependentes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
  }
  pessoal_diarias_centros_custo {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid departamento_id FK
    uuid despesa_tipo_id FK
    uuid centro_custo_id FK
  }
  pessoal_diarias_descontos {
    uuid id PK
    uuid diaria_solicitacao_id FK
    uuid infracao_id FK
  }
  pessoal_diarias_despesa_tipos {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_diarias_despesas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid lancamento_id FK
    uuid beneficiario_id FK
  }
  pessoal_diarias_lancamentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid remessa_id FK
    uuid beneficiario_id FK
    uuid tipo_id FK
  }
  pessoal_diarias_remessas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid beneficiario_id FK
    uuid departamento_id FK
    uuid avaliador_id FK
    uuid ordem_pagamento_id FK
    uuid enviado_por FK
    uuid devolvida_por FK
    uuid enviada_avaliacao_por FK
  }
  pessoal_diarias_solicitacao_despesas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid solicitacao_id FK
    uuid tipo_id FK
  }
  pessoal_diarias_solicitacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid diaria_id FK
    uuid avaliador_id FK
    uuid ordem_pagamento_id FK
    uuid departamento_id FK
    uuid solicitante_id FK
    uuid remessa_id FK
    uuid complemento_de FK
    uuid projeto_id FK
  }
  pessoal_faltas_config {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid atualizado_por_id FK
  }
  pessoal_faltas_justificadas {
    uuid id PK
    uuid autorizador_id FK
    uuid funcionario_id FK
    uuid emp_proprietaria_id FK
    uuid periodo_id FK
    uuid solicitado_por_id FK
    uuid cancelado_por FK
  }
  pessoal_faltas_justificadas_periodo {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_feriados {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
  }
  pessoal_ferias {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid trabalhador_id FK
    uuid empregador_id FK
  }
  pessoal_ferias_gozo {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid autorizador_id FK
    uuid empregador_id FK
    uuid ferias_periodo_id FK
    uuid cancelado_por FK
  }
  pessoal_folha_competencias {
    uuid id PK
    uuid enviada_por FK
    uuid recebida_por FK
  }
  pessoal_folha_config {
    uuid emp_proprietaria_id PK,FK
    uuid marco_definido_por FK
  }
  pessoal_funcionario_funcao {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid funcao_id FK
  }
  pessoal_funcionario_jornada {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
  }
  pessoal_funcionario_sede {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid sede_id FK
    uuid atualizado_por FK
  }
  pessoal_funcoes {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_ghe {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_ghe_membros {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid ghe_id FK
    uuid funcionario_id FK
  }
  pessoal_informes_rendimentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid remessa_id FK
  }
  pessoal_informes_rendimentos_remessas {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_jornada_dias {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid jornada_id FK
  }
  pessoal_jornada_funcionarios {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid jornada_id FK
  }
  pessoal_jornadas {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_nivel_salarial {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid nivel_atual_id FK
    uuid proximo_nivel_id FK
  }
  pessoal_nivel_salarial_base {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid cargo_id FK
    uuid sindicato_id FK
    uuid tabela_id FK
  }
  pessoal_ponto_acerto_itens {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid acerto_id FK
    uuid funcionario_id FK
  }
  pessoal_ponto_acertos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
  }
  pessoal_ponto_afd_arquivos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid remessa_id FK
    uuid importado_por FK
  }
  pessoal_ponto_autorizacoes_he {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid autorizado_por FK
    uuid cancelada_por FK
  }
  pessoal_ponto_batidas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid arquivo_id FK
    uuid funcionario_id FK
  }
  pessoal_ponto_ciencias {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid registro_id FK
    uuid remessa_id FK
    uuid funcionario_id FK
    uuid decidido_por FK
    uuid reaberta_por FK
  }
  pessoal_ponto_compensacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid solicitado_por FK
    uuid decidido_por FK
  }
  pessoal_ponto_emendas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
  }
  pessoal_ponto_emendas_dias {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid emenda_id FK
    uuid criado_por FK
  }
  pessoal_ponto_horas_historico {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid registro_id FK
    uuid funcionario_id FK
    uuid feito_por FK
  }
  pessoal_ponto_identificadores {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid criado_por FK
  }
  pessoal_ponto_importacao_itens {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid importacao_id FK
    uuid funcionario_id FK
    uuid registro_id FK
    uuid aplicado_por FK
  }
  pessoal_ponto_importacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid remessa_id FK
    uuid criado_por FK
  }
  pessoal_ponto_isencoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid registrado_por FK
    uuid encerrado_por FK
  }
  pessoal_ponto_justificativas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid registro_id FK
    uuid enviada_por FK
    uuid decidida_por FK
  }
  pessoal_ponto_lancamentos_externos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid registro_id FK
    uuid lancado_por FK
  }
  pessoal_ponto_remessa_fechamentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid remessa_id FK
    uuid feito_por FK
  }
  pessoal_ponto_resenhas {
    uuid id PK
    uuid gerada_por FK
  }
  pessoal_reembolsos_act {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid tipo_id FK
    uuid avaliador_id FK
  }
  pessoal_reembolsos_act_tipos {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_registro_ponto {
    uuid id PK
    uuid funcionario_id FK
    uuid remessa_id FK
    uuid pagas_contracheque_id FK
  }
  pessoal_registro_ponto_remessas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid contracheques_remessa_id FK
  }
  pessoal_roteiros {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid funcionario_id FK
    uuid vinculo_id FK
    uuid concluido_por FK
    uuid criado_por FK
  }
  pessoal_saude_beneficiarios {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid produto_id FK
    uuid titular_id FK
    uuid dependente_id FK
    uuid criado_por FK
  }
  pessoal_saude_contratos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid contrato_id FK
    uuid criado_por FK
  }
  pessoal_saude_coparticipacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid contrato_id FK
    uuid titular_id FK
    uuid criado_por FK
  }
  pessoal_saude_faturas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid contrato_id FK
    uuid conferida_por FK
    uuid criado_por FK
  }
  pessoal_saude_produtos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid contrato_id FK
  }
  pessoal_saude_regras_custeio {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid contrato_id FK
  }
  pessoal_saude_regras_dependentes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid contrato_id FK
  }
  pessoal_saude_tabelas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid produto_id FK
    uuid criado_por FK
  }
  pessoal_tabelas_salariais {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
  }
  pessoal_telegram_arquivos {
    text chat_id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
  }
  pessoal_telegram_diarias {
    text chat_id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
  }
  pessoal_treinamentos {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  pessoal_treinamentos_alunos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid aluno_id FK
    uuid treinamento_id FK
    uuid turma_id FK
  }
  pessoal_treinamentos_turmas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid treinamento_id FK
  }
  pessoal_uso_justificativas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
  }
  pessoal_uso_painel {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
  }
  pessoal_uso_vistos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
    uuid visto_por FK
  }
  prestadores_servico {
    uuid id PK
    uuid fornecedor_id FK
  }
  prestcont_remessa {
    uuid id PK
    uuid beneficiario_id FK
    uuid ordem_pagamento_id FK
  }
  aso }o--o| usuarios : "funcionario_id"
  pes_atestados_medicos }o--o| usuarios : "funcionario_id"
  pessoal_anuenio }o--o| pessoal_anuenio_base : "nivel_atual_id"
  pessoal_anuenio }o--o| pessoal_anuenio_base : "proximo_nivel_id"
  pessoal_anuenio }o--o| usuarios : "funcionario_id"
  pessoal_anuenio_base }o--o| empresa : "sindicato_id"
  pessoal_atividade_documentos }o--|| fa_documentos : "documento_id,emp_proprietaria_id"
  pessoal_atividade_documentos }o--|| pessoal_atividades : "atividade_id,emp_proprietaria_id"
  pessoal_atividade_medidas_seguranca }o--o| pessoal_atividades : "atividade_id"
  pessoal_atividade_medidas_seguranca }o--o| pessoal_atividades_riscos : "risco_id"
  pessoal_atividade_medidas_seguranca }o--o| pessoal_treinamentos : "treinamento_id"
  pessoal_atividades_executores }o--o| empresa : "fornecedor_id"
  pessoal_atividades_executores }o--o| pessoal_atividades : "atividade_id"
  pessoal_atividades_executores }o--o| usuarios : "funcionario_id"
  pessoal_atividades_ferramentas }o--o| pessoal_atividades : "atividade_id"
  pessoal_atividades_ferramentas }o--o| pessoal_atividades : "atividades_id"
  pessoal_atividades_perigos }o--o| pessoal_atividades : "atividade_id"
  pessoal_atividades_riscos }o--o| pessoal_atividades : "atividade_id"
  pessoal_atividades_riscos }o--o| pessoal_atividades_executores : "executor_id"
  pessoal_atividades_riscos }o--o| pessoal_atividades_perigos : "perigo_id"
  pessoal_atribuicoes_cargo }o--o| pessoal_atividades : "atividade_id"
  pessoal_atribuicoes_cargo }o--o| pessoal_cargo : "cargo_id"
  pessoal_atribuicoes_cargo }o--o| pessoal_funcoes : "funcao_id"
  pessoal_ausencias }o--o| pes_atestados_medicos : "atestado_id"
  pessoal_ausencias }o--o| pessoal_faltas_justificadas : "falta_id"
  pessoal_ausencias }o--o| pessoal_ferias_gozo : "ferias_id"
  pessoal_ausencias }o--o| pessoal_ponto_compensacoes : "compensacao_id"
  pessoal_ausencias }o--o| usuarios : "funcionario_id"
  pessoal_cargo }o--o| empresa : "sindicato_id"
  pessoal_contatos_emergencia }o--o| usuarios : "atualizado_por"
  pessoal_contatos_emergencia }o--|| usuarios : "funcionario_id"
  pessoal_contracheque_importacao_itens }o--o| pessoal_contracheques : "contracheque_id"
  pessoal_contracheque_importacao_itens }o--o| usuarios : "aplicado_por"
  pessoal_contracheque_importacao_itens }o--o| usuarios : "funcionario_id"
  pessoal_contracheque_importacao_itens }o--|| pessoal_contracheque_importacoes : "importacao_id"
  pessoal_contracheque_importacoes }o--o| usuarios : "criado_por"
  pessoal_contracheque_importacoes }o--|| pessoal_contracheques_remessas : "remessa_id"
  pessoal_contracheques }o--o| ordens_pagamento : "ordem_pagamento_id"
  pessoal_contracheques }o--o| pessoal_contracheques_remessas : "remessa_id"
  pessoal_contracheques }o--o| usuarios : "funcionario_id"
  pessoal_contracheques_config }o--o| centros_de_custo : "centro_custo_despesa_id"
  pessoal_contracheques_config }o--o| empresa_departamentos : "departamento_id"
  pessoal_contracheques_config }o--o| usuarios : "atualizada_por"
  pessoal_dependentes }o--o| usuarios : "funcionario_id"
  pessoal_diarias_centros_custo }o--o| empresa_departamentos : "departamento_id"
  pessoal_diarias_centros_custo }o--o| pessoal_diarias_despesa_tipos : "despesa_tipo_id"
  pessoal_diarias_centros_custo }o--|| centros_de_custo : "centro_custo_id"
  pessoal_diarias_descontos }o--|| pessoal_diarias_solicitacoes : "diaria_solicitacao_id"
  pessoal_diarias_descontos }o--|| veiculos_infracoes : "infracao_id"
  pessoal_diarias_despesas }o--o| pessoal_diarias_lancamentos : "lancamento_id"
  pessoal_diarias_despesas }o--o| usuarios : "beneficiario_id"
  pessoal_diarias_lancamentos }o--o| financeiro_diarias : "tipo_id"
  pessoal_diarias_lancamentos }o--o| pessoal_diarias_remessas : "remessa_id"
  pessoal_diarias_lancamentos }o--o| usuarios : "beneficiario_id"
  pessoal_diarias_remessas }o--o| empresa_departamentos : "departamento_id"
  pessoal_diarias_remessas }o--o| ordens_pagamento : "ordem_pagamento_id"
  pessoal_diarias_remessas }o--o| usuarios : "avaliador_id"
  pessoal_diarias_remessas }o--o| usuarios : "beneficiario_id"
  pessoal_diarias_remessas }o--o| usuarios : "devolvida_por"
  pessoal_diarias_remessas }o--o| usuarios : "enviada_avaliacao_por"
  pessoal_diarias_remessas }o--o| usuarios : "enviado_por"
  pessoal_diarias_solicitacao_despesas }o--o| pessoal_diarias_despesa_tipos : "tipo_id"
  pessoal_diarias_solicitacao_despesas }o--|| pessoal_diarias_solicitacoes : "solicitacao_id"
  pessoal_diarias_solicitacoes }o--o| empresa_departamentos : "departamento_id"
  pessoal_diarias_solicitacoes }o--o| ordens_pagamento : "ordem_pagamento_id"
  pessoal_diarias_solicitacoes }o--o| pessoal_diarias_remessas : "remessa_id"
  pessoal_diarias_solicitacoes }o--o| pessoal_diarias_solicitacoes : "complemento_de"
  pessoal_diarias_solicitacoes }o--o| projeto : "projeto_id"
  pessoal_diarias_solicitacoes }o--o| usuarios : "avaliador_id"
  pessoal_diarias_solicitacoes }o--o| usuarios : "solicitante_id"
  pessoal_diarias_solicitacoes }o--|| financeiro_diarias : "diaria_id"
  pessoal_diarias_solicitacoes }o--|| usuarios : "funcionario_id"
  pessoal_faltas_config }o--o| usuarios : "atualizado_por_id"
  pessoal_faltas_justificadas }o--o| pessoal_faltas_justificadas_periodo : "periodo_id"
  pessoal_faltas_justificadas }o--o| usuarios : "autorizador_id"
  pessoal_faltas_justificadas }o--o| usuarios : "cancelado_por"
  pessoal_faltas_justificadas }o--o| usuarios : "funcionario_id"
  pessoal_faltas_justificadas }o--o| usuarios : "solicitado_por_id"
  pessoal_feriados }o--o| usuarios : "criado_por"
  pessoal_ferias }o--o| empresa : "empregador_id"
  pessoal_ferias }o--o| usuarios : "trabalhador_id"
  pessoal_ferias_gozo }o--o| empresa : "empregador_id"
  pessoal_ferias_gozo }o--o| pessoal_ferias : "ferias_periodo_id"
  pessoal_ferias_gozo }o--o| usuarios : "autorizador_id"
  pessoal_ferias_gozo }o--o| usuarios : "cancelado_por"
  pessoal_ferias_gozo }o--o| usuarios : "funcionario_id"
  pessoal_folha_competencias }o--o| usuarios : "enviada_por"
  pessoal_folha_competencias }o--o| usuarios : "recebida_por"
  pessoal_folha_config }o--o| usuarios : "marco_definido_por"
  pessoal_funcionario_funcao }o--o| pessoal_funcoes : "funcao_id"
  pessoal_funcionario_funcao }o--o| usuarios : "funcionario_id"
  pessoal_funcionario_jornada }o--o| usuarios : "funcionario_id"
  pessoal_funcionario_sede }o--o| usuarios : "atualizado_por"
  pessoal_funcionario_sede }o--|| empresa_sede : "sede_id"
  pessoal_funcionario_sede }o--|| usuarios : "funcionario_id"
  pessoal_ghe_membros }o--o| pessoal_ghe : "ghe_id"
  pessoal_ghe_membros }o--o| usuarios : "funcionario_id"
  pessoal_informes_rendimentos }o--o| pessoal_informes_rendimentos_remessas : "remessa_id"
  pessoal_informes_rendimentos }o--o| usuarios : "funcionario_id"
  pessoal_jornada_dias }o--|| pessoal_jornadas : "jornada_id"
  pessoal_jornada_funcionarios }o--|| pessoal_jornadas : "jornada_id"
  pessoal_jornada_funcionarios }o--|| usuarios : "funcionario_id"
  pessoal_nivel_salarial }o--o| pessoal_nivel_salarial_base : "nivel_atual_id"
  pessoal_nivel_salarial }o--o| pessoal_nivel_salarial_base : "proximo_nivel_id"
  pessoal_nivel_salarial }o--o| usuarios : "funcionario_id"
  pessoal_nivel_salarial_base }o--o| empresa : "sindicato_id"
  pessoal_nivel_salarial_base }o--o| pessoal_cargo : "cargo_id"
  pessoal_nivel_salarial_base }o--o| pessoal_tabelas_salariais : "tabela_id"
  pessoal_ponto_acerto_itens }o--|| pessoal_ponto_acertos : "acerto_id"
  pessoal_ponto_acerto_itens }o--|| usuarios : "funcionario_id"
  pessoal_ponto_acertos }o--o| usuarios : "criado_por"
  pessoal_ponto_afd_arquivos }o--o| pessoal_registro_ponto_remessas : "remessa_id"
  pessoal_ponto_afd_arquivos }o--o| usuarios : "importado_por"
  pessoal_ponto_autorizacoes_he }o--o| usuarios : "autorizado_por"
  pessoal_ponto_autorizacoes_he }o--o| usuarios : "cancelada_por"
  pessoal_ponto_autorizacoes_he }o--|| usuarios : "funcionario_id"
  pessoal_ponto_batidas }o--o| usuarios : "funcionario_id"
  pessoal_ponto_batidas }o--|| pessoal_ponto_afd_arquivos : "arquivo_id"
  pessoal_ponto_ciencias }o--o| pessoal_registro_ponto_remessas : "remessa_id"
  pessoal_ponto_ciencias }o--o| usuarios : "decidido_por"
  pessoal_ponto_ciencias }o--o| usuarios : "reaberta_por"
  pessoal_ponto_ciencias }o--|| pessoal_registro_ponto : "registro_id"
  pessoal_ponto_ciencias }o--|| usuarios : "funcionario_id"
  pessoal_ponto_compensacoes }o--o| usuarios : "decidido_por"
  pessoal_ponto_compensacoes }o--o| usuarios : "solicitado_por"
  pessoal_ponto_compensacoes }o--|| usuarios : "funcionario_id"
  pessoal_ponto_emendas }o--o| usuarios : "criado_por"
  pessoal_ponto_emendas_dias }o--o| usuarios : "criado_por"
  pessoal_ponto_emendas_dias }o--|| pessoal_ponto_emendas : "emenda_id"
  pessoal_ponto_horas_historico }o--o| usuarios : "feito_por"
  pessoal_ponto_horas_historico }o--o| usuarios : "funcionario_id"
  pessoal_ponto_horas_historico }o--|| pessoal_registro_ponto : "registro_id"
  pessoal_ponto_identificadores }o--o| usuarios : "criado_por"
  pessoal_ponto_identificadores }o--|| usuarios : "funcionario_id"
  pessoal_ponto_importacao_itens }o--o| pessoal_registro_ponto : "registro_id"
  pessoal_ponto_importacao_itens }o--o| usuarios : "aplicado_por"
  pessoal_ponto_importacao_itens }o--o| usuarios : "funcionario_id"
  pessoal_ponto_importacao_itens }o--|| pessoal_ponto_importacoes : "importacao_id"
  pessoal_ponto_importacoes }o--o| usuarios : "criado_por"
  pessoal_ponto_importacoes }o--|| pessoal_registro_ponto_remessas : "remessa_id"
  pessoal_ponto_isencoes }o--o| usuarios : "encerrado_por"
  pessoal_ponto_isencoes }o--o| usuarios : "registrado_por"
  pessoal_ponto_isencoes }o--|| usuarios : "funcionario_id"
  pessoal_ponto_justificativas }o--o| pessoal_registro_ponto : "registro_id"
  pessoal_ponto_justificativas }o--o| usuarios : "decidida_por"
  pessoal_ponto_justificativas }o--o| usuarios : "enviada_por"
  pessoal_ponto_justificativas }o--|| usuarios : "funcionario_id"
  pessoal_ponto_lancamentos_externos }o--o| usuarios : "lancado_por"
  pessoal_ponto_lancamentos_externos }o--|| pessoal_registro_ponto : "registro_id"
  pessoal_ponto_remessa_fechamentos }o--o| usuarios : "feito_por"
  pessoal_ponto_remessa_fechamentos }o--|| pessoal_registro_ponto_remessas : "remessa_id"
  pessoal_ponto_resenhas }o--o| usuarios : "gerada_por"
  pessoal_reembolsos_act }o--o| usuarios : "avaliador_id"
  pessoal_reembolsos_act }o--|| pessoal_reembolsos_act_tipos : "tipo_id"
  pessoal_reembolsos_act }o--|| usuarios : "funcionario_id"
  pessoal_registro_ponto }o--o| pessoal_contracheques : "pagas_contracheque_id"
  pessoal_registro_ponto }o--o| pessoal_registro_ponto_remessas : "remessa_id"
  pessoal_registro_ponto }o--o| usuarios : "funcionario_id"
  pessoal_registro_ponto_remessas }o--o| pessoal_contracheques_remessas : "contracheques_remessa_id"
  pessoal_roteiros }o--o| usuarios : "concluido_por"
  pessoal_roteiros }o--o| usuarios : "criado_por"
  pessoal_roteiros }o--|| usuarios : "funcionario_id"
  pessoal_roteiros }o--|| vinculos_trabalhistas : "vinculo_id"
  pessoal_saude_beneficiarios }o--o| pessoal_dependentes : "dependente_id"
  pessoal_saude_beneficiarios }o--o| usuarios : "criado_por"
  pessoal_saude_beneficiarios }o--|| pessoal_saude_produtos : "produto_id"
  pessoal_saude_beneficiarios }o--|| usuarios : "titular_id"
  pessoal_saude_contratos }o--o| contratos : "contrato_id"
  pessoal_saude_contratos }o--o| usuarios : "criado_por"
  pessoal_saude_coparticipacoes }o--o| usuarios : "criado_por"
  pessoal_saude_coparticipacoes }o--|| pessoal_saude_contratos : "contrato_id"
  pessoal_saude_coparticipacoes }o--|| usuarios : "titular_id"
  pessoal_saude_faturas }o--o| usuarios : "conferida_por"
  pessoal_saude_faturas }o--o| usuarios : "criado_por"
  pessoal_saude_faturas }o--|| pessoal_saude_contratos : "contrato_id"
  pessoal_saude_produtos }o--|| pessoal_saude_contratos : "contrato_id"
  pessoal_saude_regras_custeio }o--|| pessoal_saude_contratos : "contrato_id"
  pessoal_saude_regras_dependentes }o--|| pessoal_saude_contratos : "contrato_id"
  pessoal_saude_tabelas }o--o| usuarios : "criado_por"
  pessoal_saude_tabelas }o--|| pessoal_saude_produtos : "produto_id"
  pessoal_tabelas_salariais }o--o| usuarios : "criado_por"
  pessoal_telegram_arquivos }o--|| usuarios : "usuario_id"
  pessoal_telegram_diarias }o--|| usuarios : "usuario_id"
  pessoal_treinamentos_alunos }o--o| pessoal_treinamentos : "treinamento_id"
  pessoal_treinamentos_alunos }o--o| pessoal_treinamentos_turmas : "turma_id,emp_proprietaria_id"
  pessoal_treinamentos_alunos }o--o| usuarios : "aluno_id"
  pessoal_treinamentos_turmas }o--|| pessoal_treinamentos : "treinamento_id,emp_proprietaria_id"
  pessoal_uso_justificativas }o--|| usuarios : "usuario_id"
  pessoal_uso_painel }o--|| usuarios : "usuario_id"
  pessoal_uso_vistos }o--o| usuarios : "visto_por"
  pessoal_uso_vistos }o--|| usuarios : "usuario_id"
  prestadores_servico }o--o| empresa : "fornecedor_id"
  prestcont_remessa }o--o| ordens_pagamento : "ordem_pagamento_id"
  prestcont_remessa }o--o| usuarios : "beneficiario_id"
```
