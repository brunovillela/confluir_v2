<!-- GERADO por scripts/gerar-dicionario.mjs a partir do banco. Não editar à mão: mude o comentário no banco (migração) e rode `npm run db:dicionario`. -->

# Diagrama — Jurídico

Só chaves (PK e FK). Tabelas de outros módulos aparecem sem atributos. Colunas e descrições: [dicionário](../dicionario/juridico.md).

```mermaid
erDiagram
  juridico_configuracoes {
    uuid id PK
    uuid centro_custo_id FK
  }
  juridico_encaminhamento_eventos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid encaminhamento_id FK
    uuid registrado_por FK
  }
  juridico_encaminhamentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid filiado_id FK
    uuid escritorio_id FK
    uuid empregador_id FK
    uuid responsavel_id FK
    uuid registrado_por FK
    uuid atendimento_id FK
    uuid processo_id FK
    uuid autorizacao_registrada_por FK
  }
  juridico_homologacao_irregularidades {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid homologacao_id FK
    uuid registrada_por FK
    uuid resolvida_por FK
  }
  juridico_homologacao_verbas {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid homologacao_id FK
  }
  juridico_homologacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid filiado_id FK
    uuid fonte_pg_id FK
    uuid sindicato_id FK
    uuid registrado_por_id FK
    uuid desfiliacao_vinculo_id FK
    uuid desfiliacao_decidida_por FK
  }
  juridico_processo_documentos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid processo_id FK
    uuid enviado_por FK
  }
  juridico_processo_eventos {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid processo_id FK
    uuid publicacao_id FK
    uuid concluido_por FK
    uuid registrado_por FK
  }
  juridico_processo_publicacoes {
    uuid id PK
    uuid emp_proprietaria_id FK
    uuid processo_id FK
  }
  juridico_processos {
    uuid id PK
    uuid assessoria_id FK
    uuid emp_proprietaria_id FK
    uuid responsavel_id FK
    uuid registrado_por_id FK
    uuid empregador_id FK
  }
  juridico_processos_filiados {
    uuid processo_id PK,FK
    uuid filiado_id PK,FK
  }
  juridico_reembolsos {
    uuid id PK
    uuid processo_id FK
    uuid ordem_pagamento_id FK
    uuid emp_proprietaria_id FK
    uuid solicitante_id FK
    uuid avaliador_id FK
  }
  juridico_configuracoes }o--o| centros_de_custo : "centro_custo_id"
  juridico_encaminhamento_eventos }o--o| usuarios : "registrado_por"
  juridico_encaminhamento_eventos }o--|| juridico_encaminhamentos : "encaminhamento_id,emp_proprietaria_id"
  juridico_encaminhamentos }o--o| empresa : "empregador_id"
  juridico_encaminhamentos }o--o| empresa : "escritorio_id"
  juridico_encaminhamentos }o--o| filiacoes : "filiado_id"
  juridico_encaminhamentos }o--o| usuarios : "autorizacao_registrada_por"
  juridico_encaminhamentos }o--o| usuarios : "registrado_por"
  juridico_encaminhamentos }o--o| usuarios : "responsavel_id"
  juridico_encaminhamentos }o--|| juridico_processos : "processo_id,emp_proprietaria_id"
  juridico_encaminhamentos }o--|| portal_atendimentos : "atendimento_id,emp_proprietaria_id"
  juridico_homologacao_irregularidades }o--o| usuarios : "registrada_por"
  juridico_homologacao_irregularidades }o--o| usuarios : "resolvida_por"
  juridico_homologacao_irregularidades }o--|| juridico_homologacoes : "homologacao_id,emp_proprietaria_id"
  juridico_homologacao_verbas }o--|| juridico_homologacoes : "homologacao_id,emp_proprietaria_id"
  juridico_homologacoes }o--o| empresa : "fonte_pg_id"
  juridico_homologacoes }o--o| empresa : "sindicato_id"
  juridico_homologacoes }o--o| filiacoes : "filiado_id"
  juridico_homologacoes }o--o| usuarios : "desfiliacao_decidida_por"
  juridico_homologacoes }o--o| usuarios : "registrado_por_id"
  juridico_homologacoes }o--|| filiacao_vinculos : "desfiliacao_vinculo_id,emp_proprietaria_id"
  juridico_processo_documentos }o--o| usuarios : "enviado_por"
  juridico_processo_documentos }o--|| juridico_processos : "processo_id,emp_proprietaria_id"
  juridico_processo_eventos }o--o| juridico_processo_publicacoes : "publicacao_id"
  juridico_processo_eventos }o--o| usuarios : "concluido_por"
  juridico_processo_eventos }o--o| usuarios : "registrado_por"
  juridico_processo_eventos }o--|| juridico_processos : "processo_id,emp_proprietaria_id"
  juridico_processo_publicacoes }o--|| juridico_processos : "processo_id,emp_proprietaria_id"
  juridico_processos }o--o| empresa : "assessoria_id"
  juridico_processos }o--o| empresa : "empregador_id"
  juridico_processos }o--o| usuarios : "registrado_por_id"
  juridico_processos }o--o| usuarios : "responsavel_id"
  juridico_processos_filiados }o--|| filiacoes : "filiado_id"
  juridico_processos_filiados }o--|| juridico_processos : "processo_id"
  juridico_reembolsos }o--o| juridico_processos : "processo_id"
  juridico_reembolsos }o--o| ordens_pagamento : "ordem_pagamento_id"
  juridico_reembolsos }o--o| usuarios : "avaliador_id"
  juridico_reembolsos }o--o| usuarios : "solicitante_id"
```
