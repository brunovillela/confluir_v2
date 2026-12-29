<!-- GERADO por scripts/gerar-dicionario.mjs a partir do banco. Não editar à mão: mude o comentário no banco (migração) e rode `npm run db:dicionario`. -->

# Diagrama — Plataforma, acesso e auditoria

Só chaves (PK e FK). Tabelas de outros módulos aparecem sem atributos. Colunas e descrições: [dicionário](../dicionario/plataforma.md).

```mermaid
erDiagram
  acesso_agente_comandos {
    uuid id PK
    uuid agente_id FK
  }
  acesso_agentes {
    uuid id PK
    uuid sede_id FK
  }
  acesso_eventos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid evento_id FK
    uuid agente_id FK
  }
  acesso_pessoas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid agente_id FK
    uuid evento_id FK
    uuid inscricao_id FK
  }
  acessos_revisao_ciclos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid aberto_por FK
    uuid encerrado_por FK
  }
  acessos_revisao_config {
    uuid emp_proprietaria_id PK,FK
    uuid atualizado_por FK
  }
  acessos_revisao_itens {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid ciclo_id FK
    uuid usuario_id FK
    uuid departamento_id FK
    uuid revisor_id FK
    uuid decidido_por FK
    uuid tratado_por FK
  }
  acessos_seguranca_config {
    uuid emp_proprietaria_id PK,FK
    uuid atualizado_por FK
  }
  analitica_atualizacoes {
    text fato PK
  }
  api_chaves {
    uuid id PK
  }
  api_requisicoes {
    bigint id PK
    uuid emp_proprietaria_id FK
    uuid chave_id FK
  }
  auditoria {
    bigint id PK
  }
  auditoria_regras {
    uuid id PK
    uuid atualizado_por FK
  }
  auth_codigos_envios {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  auth_identidades {
    uuid auth_user_id PK
    uuid emp_proprietaria_id PK,FK
  }
  auth_senhas_portal {
    uuid emp_proprietaria_id PK,FK
    text cpf PK
  }
  auth_vinculos_pendentes {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  email_avisos {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  email_bloqueios {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
  }
  email_config {
    uuid emp_proprietaria_id PK,FK
    uuid atualizado_por FK
    uuid chave_definida_por FK
  }
  email_envios {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
    uuid departamento_id FK
  }
  empresa {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid mesclado_em_id FK
    uuid mesclado_por FK
    uuid fonte_categoria_id FK
  }
  empresa_contatos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid empresa_id FK
  }
  empresa_departamentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid coordenador_id FK
    uuid organizacao_id FK
  }
  empresa_departamentos_integrantes {
    uuid departamento_id PK,FK
    uuid usuario_id PK,FK
  }
  empresa_sede {
    uuid id PK
    uuid emp_ref_id FK
    uuid emp_proprietaria_id FK
  }
  gestao_eventos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
  }
  ia_config {
    uuid emp_proprietaria_id PK,FK
    uuid chave_definida_por FK
    uuid atualizado_por FK
  }
  ia_cota_avisos {
    uuid emp_proprietaria_id PK,FK
    uuid departamento_id PK,FK
    text mes PK
    smallint nivel PK
  }
  ia_uso {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
    uuid departamento_id FK
  }
  lgpd_bloqueios_litigio {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
    uuid encerrado_por FK
  }
  lgpd_exportacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
  }
  lgpd_regras_retencao {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid ativada_por FK
  }
  lgpd_retencao_execucoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid regra_id FK
    uuid usuario_id FK
  }
  lgpd_solicitacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid filiacao_id FK
    uuid usuario_id FK
    uuid executado_por_id FK
    uuid inscricao_id FK
    uuid acesso_removido_por FK
  }
  login_tentativas {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  perfil_permissoes {
    uuid id PK
    uuid perfil_id FK
    uuid emp_proprietaria_id FK
  }
  perfis {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  permissoes {
    uuid id PK
    uuid usuario_id FK
  }
  permissoes_compras_depto {
    uuid permissao_id PK,FK
    uuid departamento_id PK,FK
  }
  plataforma_admins {
    uuid id PK
  }
  plataforma_filas_acompanhadas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
  }
  plataforma_filas_responsaveis {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
    uuid criado_por FK
  }
  retrospectiva_edicoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid calculada_por FK
    uuid liberada_por FK
    uuid aviso_por FK
  }
  retrospectiva_marcos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
  }
  retrospectiva_resumos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
    uuid filiacao_id FK
  }
  tenants {
    uuid id PK
    uuid empresa_id FK
  }
  usuario_perfis {
    uuid id PK
    uuid usuario_id FK
    uuid perfil_id FK
    uuid emp_proprietaria_id FK
  }
  usuarios {
    uuid id PK
    uuid sindicato_id FK
    uuid emp_proprietaria_id FK
    uuid unificado_em_id FK
  }
  usuarios_ocupacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid conta_id FK
    uuid pessoa_id FK
    uuid registrado_por_id FK
  }
  usuarios_unificacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid principal_usuario_id FK
    uuid secundario_usuario_id FK
    uuid feito_por_id FK
  }
  webhooks {
    uuid id PK
  }
  webhooks_entregas {
    uuid id PK
    uuid webhook_id FK
  }
  acesso_agente_comandos }o--|| acesso_agentes : "agente_id"
  acesso_agentes }o--o| empresa_sede : "sede_id"
  acesso_eventos }o--|| acesso_agentes : "agente_id"
  acesso_eventos }o--|| eventos : "evento_id"
  acesso_pessoas }o--o| eventos : "evento_id"
  acesso_pessoas }o--o| eventos_inscricoes : "inscricao_id"
  acesso_pessoas }o--|| acesso_agentes : "agente_id"
  acessos_revisao_ciclos }o--o| usuarios : "aberto_por"
  acessos_revisao_ciclos }o--o| usuarios : "encerrado_por"
  acessos_revisao_config }o--o| usuarios : "atualizado_por"
  acessos_revisao_itens }o--o| empresa_departamentos : "departamento_id"
  acessos_revisao_itens }o--o| usuarios : "decidido_por"
  acessos_revisao_itens }o--o| usuarios : "revisor_id"
  acessos_revisao_itens }o--o| usuarios : "tratado_por"
  acessos_revisao_itens }o--|| acessos_revisao_ciclos : "ciclo_id"
  acessos_revisao_itens }o--|| usuarios : "usuario_id"
  acessos_seguranca_config }o--o| usuarios : "atualizado_por"
  api_requisicoes }o--o| api_chaves : "chave_id"
  auditoria_regras }o--o| usuarios : "atualizado_por"
  email_bloqueios }o--o| usuarios : "criado_por"
  email_config }o--o| usuarios : "atualizado_por"
  email_config }o--o| usuarios : "chave_definida_por"
  email_envios }o--o| empresa_departamentos : "departamento_id"
  email_envios }o--o| usuarios : "usuario_id"
  empresa }o--o| empresa : "mesclado_em_id"
  empresa }o--o| fonte_categorias : "fonte_categoria_id"
  empresa }o--o| usuarios : "mesclado_por"
  empresa_contatos }o--o| empresa : "empresa_id"
  empresa_departamentos }o--o| empresa : "organizacao_id"
  empresa_departamentos }o--o| usuarios : "coordenador_id"
  empresa_departamentos_integrantes }o--|| empresa_departamentos : "departamento_id"
  empresa_departamentos_integrantes }o--|| usuarios : "usuario_id"
  empresa_sede }o--o| empresa : "emp_ref_id"
  gestao_eventos }o--o| usuarios : "usuario_id"
  ia_config }o--o| usuarios : "atualizado_por"
  ia_config }o--o| usuarios : "chave_definida_por"
  ia_cota_avisos }o--|| empresa_departamentos : "departamento_id"
  ia_uso }o--o| empresa_departamentos : "departamento_id"
  ia_uso }o--o| usuarios : "usuario_id"
  lgpd_bloqueios_litigio }o--o| usuarios : "criado_por"
  lgpd_bloqueios_litigio }o--o| usuarios : "encerrado_por"
  lgpd_exportacoes }o--o| usuarios : "usuario_id"
  lgpd_regras_retencao }o--o| usuarios : "ativada_por"
  lgpd_retencao_execucoes }o--o| lgpd_regras_retencao : "regra_id"
  lgpd_retencao_execucoes }o--o| usuarios : "usuario_id"
  lgpd_solicitacoes }o--o| eventos_inscricoes : "inscricao_id"
  lgpd_solicitacoes }o--o| filiacoes : "filiacao_id"
  lgpd_solicitacoes }o--o| usuarios : "acesso_removido_por"
  lgpd_solicitacoes }o--o| usuarios : "executado_por_id"
  lgpd_solicitacoes }o--o| usuarios : "usuario_id"
  perfil_permissoes }o--|| perfis : "perfil_id"
  permissoes }o--o| usuarios : "usuario_id"
  permissoes_compras_depto }o--|| empresa_departamentos : "departamento_id"
  permissoes_compras_depto }o--|| permissoes : "permissao_id"
  plataforma_filas_acompanhadas }o--|| usuarios : "usuario_id"
  plataforma_filas_responsaveis }o--o| usuarios : "criado_por"
  plataforma_filas_responsaveis }o--|| usuarios : "usuario_id"
  retrospectiva_edicoes }o--o| usuarios : "aviso_por"
  retrospectiva_edicoes }o--o| usuarios : "calculada_por"
  retrospectiva_edicoes }o--o| usuarios : "liberada_por"
  retrospectiva_marcos }o--o| usuarios : "criado_por"
  retrospectiva_resumos }o--o| filiacoes : "filiacao_id"
  retrospectiva_resumos }o--o| usuarios : "usuario_id"
  tenants }o--|| empresa : "empresa_id"
  usuario_perfis }o--|| perfis : "perfil_id"
  usuario_perfis }o--|| usuarios : "usuario_id"
  usuarios }o--o| empresa : "sindicato_id"
  usuarios }o--o| usuarios : "unificado_em_id"
  usuarios_ocupacoes }o--o| usuarios : "registrado_por_id"
  usuarios_ocupacoes }o--|| usuarios : "conta_id"
  usuarios_ocupacoes }o--|| usuarios : "pessoa_id"
  usuarios_unificacoes }o--o| usuarios : "feito_por_id"
  usuarios_unificacoes }o--o| usuarios : "principal_usuario_id"
  usuarios_unificacoes }o--o| usuarios : "secundario_usuario_id"
  webhooks_entregas }o--|| webhooks : "webhook_id"
```
