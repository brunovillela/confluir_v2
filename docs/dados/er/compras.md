<!-- GERADO por scripts/gerar-dicionario.mjs a partir do banco. Não editar à mão: mude o comentário no banco (migração) e rode `npm run db:dicionario`. -->

# Diagrama — Compras, fornecedores e contratos

Só chaves (PK e FK). Tabelas de outros módulos aparecem sem atributos. Colunas e descrições: [dicionário](../dicionario/compras.md).

```mermaid
erDiagram
  compras_config {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid atualizado_por_id FK
  }
  compras_creditos_usos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid credito_fornecimento_id FK
    uuid processo_id FK
    uuid ordem_id FK
    uuid criado_por_id FK
  }
  compras_departamentos_acesso {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid usuario_id FK
    uuid departamento_id FK
    uuid definido_por FK
  }
  compras_devolucoes_recebimentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid fornecimento_id FK
    uuid lancamento_id FK
    uuid registrado_por_id FK
  }
  compras_fornecimentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid processo_id FK
    uuid proposta_id FK
    uuid fornecedor_id FK
    uuid comprador_id FK
    uuid ordem_pagamento_id FK
    uuid recebimento_recebido_por_id FK
    uuid oc_enviada_por_id FK
    uuid vendedor_id FK
    uuid cancelado_por_id FK
    uuid credito_usado_por_id FK
    uuid devolucao_recebida_por_id FK
    uuid devolucao_lancamento_id FK
    uuid cancelamento_ordem_reduzida_id FK
  }
  compras_itens {
    uuid id PK
    uuid processo_compras_id FK
    uuid emp_proprietaria_id FK
  }
  compras_ordem_compra {
    uuid id PK
    uuid fornecedor_id FK
    uuid solicitacao_id FK
  }
  compras_pedido {
    uuid id PK
    uuid solicitacao_id FK
  }
  compras_propostas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid fornecedor_id FK
    uuid processo_compra_id FK
    uuid escolhida_por_id FK
  }
  compras_rpa {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid fornecedor_id FK
    uuid criado_por FK
    uuid contrato_id FK
    uuid ordem_pagamento_id FK
    uuid assinado_por_id FK
    uuid processo_compra_id FK
    uuid fornecimento_id FK
  }
  compras_rpa_config {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  compras_solicitacao {
    uuid id PK
  }
  compras_solicitacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid cancelado_por_id FK
    uuid solicitacao_centro_custo_id FK
    uuid solicitacao_departamento_id FK
    uuid solicitacao_projeto_id FK
    uuid estoque_id FK
    uuid recebedor_id FK
    uuid cotacao_responsavel_id FK
    uuid cotacao_proposta_id FK
    uuid avaliacao_avaliador_id FK
    uuid comprado_por_id FK
    uuid compra_fornecedor_id FK
    uuid pagamento_enviado_por_id FK
    uuid recebimento_recebido_por_id FK
    uuid solicitante_id FK
    uuid contrato_id FK
  }
  contratos {
    uuid id PK
    uuid responsavel_id FK
    uuid fornecedor_id FK
    uuid emp_proprietaria_id FK
    uuid autorizacao_autorizador_id FK
    uuid centro_custo_id FK
    uuid contrato_principal_id FK
    uuid departamento_id FK
    uuid categoria_id FK
  }
  contratos_categorias {
    uuid id PK
    uuid criado_por_id FK
    uuid emp_proprietaria_id FK
  }
  contratos_clausulas_fixas {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  contratos_minuta_tipos {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  contratos_minutas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid contrato_id FK
    uuid criado_por_id FK
    uuid atualizado_por_id FK
    uuid tipo_id FK
    uuid arquivo_assinado_por_id FK
  }
  contratos_minutas_versoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid minuta_id FK
    uuid criado_por_id FK
  }
  documento_assinatura_eventos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid assinatura_id FK
  }
  documento_assinaturas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid oficio_id FK
    uuid integrante_id FK
    uuid enviado_por_id FK
  }
  fa_documentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
    uuid baixa_por FK
    uuid treinamento_id FK
  }
  fa_documentos_acessos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid documento_id FK
    uuid usuario_id FK
    uuid departamento_id FK
    uuid criado_por FK
  }
  fa_documentos_ajustes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid aprovador_maximo_id FK
    uuid aprovador_alternativo_id FK
  }
  fa_documentos_aprovacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid versao_id FK
    uuid usuario_id FK
    uuid em_nome_de FK
  }
  fa_documentos_assinaturas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid versao_id FK
    uuid usuario_id FK
    uuid em_nome_de FK
  }
  fa_documentos_autores {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid versao_id FK
    uuid usuario_id FK
  }
  fa_documentos_cadeia_itens {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid cadeia_id FK
    uuid documento_id FK
    uuid versao_id FK
  }
  fa_documentos_cadeias {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid config_id FK
    uuid norteador_versao_id FK
  }
  fa_documentos_categorias {
    uuid id PK
  }
  fa_documentos_categorias_junction {
    uuid documento_id PK,FK
    uuid categoria_id PK,FK
  }
  fa_documentos_ciencias {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid versao_id FK
    uuid usuario_id FK
  }
  fa_documentos_citacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid versao_id FK
    text parte_chave FK
    uuid fonte_versao_id FK
    uuid acordo_id FK
    uuid deliberacao_id FK
    uuid incluido_por FK
  }
  fa_documentos_codigos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid documento_id FK
  }
  fa_documentos_config {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
  }
  fa_documentos_contadores {
    uuid id PK
    uuid emp_proprietaria_id FK
  }
  fa_documentos_descarte_itens {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid descarte_id FK
    uuid documento_id FK
    uuid versao_id FK
  }
  fa_documentos_descartes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid autorizado_por FK
  }
  fa_documentos_eventos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid documento_id FK
    uuid usuario_id FK
  }
  fa_documentos_fonte_paginas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid versao_id FK
    uuid conferida_por FK
  }
  fa_documentos_fontes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid documento_id FK
    uuid acordo_id FK
    uuid deliberacao_id FK
    uuid incluido_por FK
  }
  fa_documentos_fontes_conferidas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid documento_id FK
    uuid usuario_id FK
  }
  fa_documentos_leitura_avisos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid versao_id FK
    uuid leitura_id FK
    uuid usuario_id FK
    uuid enviado_por FK
  }
  fa_documentos_lote_itens {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid lote_id FK
    uuid documento_id FK
  }
  fa_documentos_lotes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid criado_por FK
  }
  fa_documentos_partes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid versao_id FK
    uuid atualizado_por FK
  }
  fa_documentos_substitutos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid titular_id FK
    uuid substituto_id FK
    uuid criado_por FK
  }
  fa_documentos_versao {
    uuid id PK
    uuid documento_id FK
    uuid emp_proprietaria_id FK
    uuid config_id FK
    uuid norteador_versao_id FK
    uuid elaborado_por FK
    uuid enviado_por FK
    uuid leitura_versao_id FK
    uuid descarte_id FK
  }
  fa_documentos_versao_departamentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid versao_id FK
    uuid departamento_id FK
  }
  compras_config }o--o| usuarios : "atualizado_por_id"
  compras_creditos_usos }o--o| compras_solicitacoes : "processo_id"
  compras_creditos_usos }o--o| ordens_pagamento : "ordem_id"
  compras_creditos_usos }o--o| usuarios : "criado_por_id"
  compras_creditos_usos }o--|| compras_fornecimentos : "credito_fornecimento_id"
  compras_departamentos_acesso }o--o| empresa_departamentos : "departamento_id"
  compras_departamentos_acesso }o--o| usuarios : "definido_por"
  compras_departamentos_acesso }o--o| usuarios : "usuario_id"
  compras_devolucoes_recebimentos }o--o| banco_lancamentos : "lancamento_id"
  compras_devolucoes_recebimentos }o--o| usuarios : "registrado_por_id"
  compras_devolucoes_recebimentos }o--|| compras_fornecimentos : "fornecimento_id"
  compras_fornecimentos }o--o| banco_lancamentos : "devolucao_lancamento_id"
  compras_fornecimentos }o--o| compras_propostas : "proposta_id"
  compras_fornecimentos }o--o| empresa : "vendedor_id"
  compras_fornecimentos }o--o| ordens_pagamento : "cancelamento_ordem_reduzida_id"
  compras_fornecimentos }o--o| ordens_pagamento : "ordem_pagamento_id"
  compras_fornecimentos }o--o| usuarios : "cancelado_por_id"
  compras_fornecimentos }o--o| usuarios : "comprador_id"
  compras_fornecimentos }o--o| usuarios : "credito_usado_por_id"
  compras_fornecimentos }o--o| usuarios : "devolucao_recebida_por_id"
  compras_fornecimentos }o--o| usuarios : "oc_enviada_por_id"
  compras_fornecimentos }o--o| usuarios : "recebimento_recebido_por_id"
  compras_fornecimentos }o--|| compras_solicitacoes : "processo_id"
  compras_fornecimentos }o--|| empresa : "fornecedor_id"
  compras_itens }o--o| compras_solicitacao : "processo_compras_id"
  compras_itens }o--o| compras_solicitacoes : "processo_compras_id"
  compras_ordem_compra }o--o| compras_solicitacao : "solicitacao_id"
  compras_ordem_compra }o--o| empresa : "fornecedor_id"
  compras_pedido }o--o| compras_solicitacao : "solicitacao_id"
  compras_propostas }o--o| compras_solicitacoes : "processo_compra_id"
  compras_propostas }o--o| empresa : "fornecedor_id"
  compras_propostas }o--o| usuarios : "escolhida_por_id"
  compras_rpa }o--o| compras_fornecimentos : "fornecimento_id"
  compras_rpa }o--o| compras_solicitacoes : "processo_compra_id"
  compras_rpa }o--o| contratos : "contrato_id"
  compras_rpa }o--o| empresa : "fornecedor_id"
  compras_rpa }o--o| ordens_pagamento : "ordem_pagamento_id"
  compras_rpa }o--o| usuarios : "assinado_por_id"
  compras_rpa }o--o| usuarios : "criado_por"
  compras_solicitacoes }o--o| centros_de_custo : "solicitacao_centro_custo_id"
  compras_solicitacoes }o--o| compras_propostas : "cotacao_proposta_id"
  compras_solicitacoes }o--o| contratos : "contrato_id"
  compras_solicitacoes }o--o| empresa : "compra_fornecedor_id"
  compras_solicitacoes }o--o| empresa_departamentos : "solicitacao_departamento_id"
  compras_solicitacoes }o--o| estoque : "estoque_id"
  compras_solicitacoes }o--o| projeto : "solicitacao_projeto_id"
  compras_solicitacoes }o--o| usuarios : "avaliacao_avaliador_id"
  compras_solicitacoes }o--o| usuarios : "cancelado_por_id"
  compras_solicitacoes }o--o| usuarios : "comprado_por_id"
  compras_solicitacoes }o--o| usuarios : "cotacao_responsavel_id"
  compras_solicitacoes }o--o| usuarios : "pagamento_enviado_por_id"
  compras_solicitacoes }o--o| usuarios : "recebedor_id"
  compras_solicitacoes }o--o| usuarios : "recebimento_recebido_por_id"
  compras_solicitacoes }o--o| usuarios : "solicitante_id"
  contratos }o--o| centros_de_custo : "centro_custo_id"
  contratos }o--o| contratos : "contrato_principal_id"
  contratos }o--o| contratos_categorias : "categoria_id"
  contratos }o--o| empresa : "fornecedor_id"
  contratos }o--o| empresa_departamentos : "departamento_id"
  contratos }o--o| usuarios : "autorizacao_autorizador_id"
  contratos }o--o| usuarios : "responsavel_id"
  contratos_categorias }o--o| usuarios : "criado_por_id"
  contratos_minutas }o--o| contratos : "contrato_id"
  contratos_minutas }o--o| contratos_minuta_tipos : "tipo_id"
  contratos_minutas }o--o| usuarios : "arquivo_assinado_por_id"
  contratos_minutas }o--o| usuarios : "atualizado_por_id"
  contratos_minutas }o--o| usuarios : "criado_por_id"
  contratos_minutas_versoes }o--o| contratos_minutas : "minuta_id"
  contratos_minutas_versoes }o--o| usuarios : "criado_por_id"
  documento_assinatura_eventos }o--o| documento_assinaturas : "assinatura_id"
  documento_assinaturas }o--o| diretoria_integrantes : "integrante_id"
  documento_assinaturas }o--o| oficios : "oficio_id"
  documento_assinaturas }o--o| usuarios : "enviado_por_id"
  fa_documentos }o--o| usuarios : "baixa_por"
  fa_documentos }o--o| usuarios : "criado_por"
  fa_documentos }o--|| pessoal_treinamentos : "treinamento_id,emp_proprietaria_id"
  fa_documentos_acessos }o--o| usuarios : "criado_por"
  fa_documentos_acessos }o--o| usuarios : "usuario_id"
  fa_documentos_acessos }o--|| empresa_departamentos : "departamento_id,emp_proprietaria_id"
  fa_documentos_acessos }o--|| fa_documentos : "documento_id,emp_proprietaria_id"
  fa_documentos_ajustes }o--o| usuarios : "aprovador_alternativo_id"
  fa_documentos_ajustes }o--o| usuarios : "aprovador_maximo_id"
  fa_documentos_aprovacoes }o--o| usuarios : "em_nome_de"
  fa_documentos_aprovacoes }o--o| usuarios : "usuario_id"
  fa_documentos_aprovacoes }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_assinaturas }o--o| usuarios : "em_nome_de"
  fa_documentos_assinaturas }o--o| usuarios : "usuario_id"
  fa_documentos_assinaturas }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_autores }o--o| usuarios : "usuario_id"
  fa_documentos_autores }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_cadeia_itens }o--|| fa_documentos : "documento_id,emp_proprietaria_id"
  fa_documentos_cadeia_itens }o--|| fa_documentos_cadeias : "cadeia_id,emp_proprietaria_id"
  fa_documentos_cadeia_itens }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_cadeias }o--|| fa_documentos_config : "config_id,emp_proprietaria_id"
  fa_documentos_cadeias }o--|| fa_documentos_versao : "norteador_versao_id,emp_proprietaria_id"
  fa_documentos_categorias_junction }o--|| fa_documentos : "documento_id"
  fa_documentos_categorias_junction }o--|| fa_documentos_categorias : "categoria_id"
  fa_documentos_ciencias }o--o| usuarios : "usuario_id"
  fa_documentos_ciencias }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_citacoes }o--o| usuarios : "incluido_por"
  fa_documentos_citacoes }o--|| acordo_coletivo : "acordo_id,emp_proprietaria_id"
  fa_documentos_citacoes }o--|| fa_documentos_partes : "versao_id,parte_chave"
  fa_documentos_citacoes }o--|| fa_documentos_versao : "fonte_versao_id,emp_proprietaria_id"
  fa_documentos_citacoes }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_citacoes }o--|| reuniao_deliberacao : "deliberacao_id,emp_proprietaria_id"
  fa_documentos_codigos }o--|| fa_documentos : "documento_id,emp_proprietaria_id"
  fa_documentos_config }o--o| usuarios : "criado_por"
  fa_documentos_descarte_itens }o--|| fa_documentos : "documento_id,emp_proprietaria_id"
  fa_documentos_descarte_itens }o--|| fa_documentos_descartes : "descarte_id,emp_proprietaria_id"
  fa_documentos_descarte_itens }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_descartes }o--o| usuarios : "autorizado_por"
  fa_documentos_eventos }o--o| usuarios : "usuario_id"
  fa_documentos_eventos }o--|| fa_documentos : "documento_id,emp_proprietaria_id"
  fa_documentos_fonte_paginas }o--o| usuarios : "conferida_por"
  fa_documentos_fonte_paginas }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_fontes }o--o| usuarios : "incluido_por"
  fa_documentos_fontes }o--|| acordo_coletivo : "acordo_id,emp_proprietaria_id"
  fa_documentos_fontes }o--|| fa_documentos : "documento_id,emp_proprietaria_id"
  fa_documentos_fontes }o--|| reuniao_deliberacao : "deliberacao_id,emp_proprietaria_id"
  fa_documentos_fontes_conferidas }o--o| usuarios : "usuario_id"
  fa_documentos_fontes_conferidas }o--|| fa_documentos : "documento_id,emp_proprietaria_id"
  fa_documentos_leitura_avisos }o--o| usuarios : "enviado_por"
  fa_documentos_leitura_avisos }o--o| usuarios : "usuario_id"
  fa_documentos_leitura_avisos }o--|| fa_documentos_versao : "leitura_id,emp_proprietaria_id"
  fa_documentos_leitura_avisos }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_lote_itens }o--o| fa_documentos : "documento_id"
  fa_documentos_lote_itens }o--|| fa_documentos_lotes : "lote_id,emp_proprietaria_id"
  fa_documentos_lotes }o--|| usuarios : "criado_por"
  fa_documentos_partes }o--o| usuarios : "atualizado_por"
  fa_documentos_partes }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
  fa_documentos_substitutos }o--o| usuarios : "criado_por"
  fa_documentos_substitutos }o--|| usuarios : "substituto_id"
  fa_documentos_substitutos }o--|| usuarios : "titular_id"
  fa_documentos_versao }o--o| usuarios : "elaborado_por"
  fa_documentos_versao }o--o| usuarios : "enviado_por"
  fa_documentos_versao }o--|| fa_documentos : "documento_id,emp_proprietaria_id"
  fa_documentos_versao }o--|| fa_documentos_config : "config_id,emp_proprietaria_id"
  fa_documentos_versao }o--|| fa_documentos_descartes : "descarte_id,emp_proprietaria_id"
  fa_documentos_versao }o--|| fa_documentos_versao : "leitura_versao_id,emp_proprietaria_id"
  fa_documentos_versao }o--|| fa_documentos_versao : "norteador_versao_id,emp_proprietaria_id"
  fa_documentos_versao_departamentos }o--|| empresa_departamentos : "departamento_id,emp_proprietaria_id"
  fa_documentos_versao_departamentos }o--|| fa_documentos_versao : "versao_id,emp_proprietaria_id"
```
