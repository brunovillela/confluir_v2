<!-- GERADO por scripts/gerar-dicionario.mjs a partir do banco. Não editar à mão: mude o comentário no banco (migração) e rode `npm run db:dicionario`. -->

# Jurídico

8 tabelas. Diagrama: [er/juridico.md](../er/juridico.md).

| Tabela | Dado pessoal | Descrição |
|---|---|---|
| [juridico_configuracoes](#juridico_configuracoes) | — | Configuração do jurídico, uma linha por tenant: centro de custo padrão das ordens de reembolso. |
| [juridico_homologacoes](#juridico_homologacoes) | identificação, trabalhista, **sensível: sindical** | Homologações de rescisão acompanhadas pelo Jurídico, de filiados ou não filiados: data, demissão, motivo e parecer. Espelho de Jurídico - Ho… |
| [juridico_processo_documentos](#juridico_processo_documentos) | identificação, trabalhista | Arquivos do processo (petições, sentenças, acordos). |
| [juridico_processo_eventos](#juridico_processo_eventos) | trabalhista | Andamentos, audiências e prazos do processo, anotados pela equipe. |
| [juridico_processo_publicacoes](#juridico_processo_publicacoes) | identificação, trabalhista | Publicações do processo no Diário de Justiça Eletrônico Nacional (fonte pública do CNJ). |
| [juridico_processos](#juridico_processos) | identificação, **sensível: sindical** | Processos judiciais acompanhados pela assessoria jurídica da entidade: número, área, partes, escritório e responsável. Origem Bubble. |
| [juridico_processos_filiados](#juridico_processos_filiados) | **sensível: sindical** | Ligação N:N entre processo judicial e os filiados que ele assessora. |
| [juridico_reembolsos](#juridico_reembolsos) | financeiro | Reembolsos de despesas de processos jurídicos: valor, comprovante, avaliação e ordem de pagamento gerada. Origem Bubble. |

## juridico_configuracoes

Configuração do jurídico, uma linha por tenant: centro de custo padrão das ordens de reembolso.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `centro_custo_id` | uuid | sim |  | → centros_de_custo |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `juridico_configuracoes_bubble_id_key`, `juridico_configuracoes_pkey`, `uq_juridico_configuracoes_emp`

## juridico_homologacoes

Homologações de rescisão acompanhadas pelo Jurídico, de filiados ou não filiados: data, demissão, motivo e parecer. Espelho de Jurídico - Homologações do Bubble.

- **LGPD:** identificação, trabalhista, **sensível: sindical** · titulares: filiados e trabalhadores não filiados
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `data` | date | sim |  |  |  |  |
| `data_demissao` | date | sim |  |  | trabalhista |  |
| `motivo` | text | sim |  |  | trabalhista |  |
| `parecer_url` | text | sim |  |  | trabalhista | URL do arquivo no Bubble CDN -- TODO: migrar para Supabase Storage |
| `trabalhador_nao_filiado` | text | sim |  |  | identificação | Legado Bubble: identificação textual do não filiado. |
| `filiado_id` | uuid | sim |  | → filiacoes | **sensível: sindical** |  |
| `fonte_pg_id` | uuid | sim |  | → empresa |  |  |
| `sindicato_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `trabalhador_nome` | text | sim |  |  | identificação | Nome do trabalhador quando NÃO-FILIADO (filiado_id nulo). Nos filiados o nome vem de filiacoes. Os 460 não-filiados migrados do Bubble ficam sem nome — o legado não gravou; só se preenche daqui pra frente. |
| `trabalhador_cpf` | text | sim |  |  | identificação | CPF (só dígitos) do trabalhador não-filiado. Idem: legado sem CPF. |
| `observacoes` | text | sim |  |  | trabalhista |  |
| `registrado_por_id` | uuid | sim |  | → usuarios |  | Usuário do painel que cadastrou a homologação. Nulo no legado. |

Únicas: `UNIQUE (bubble_id)`

Índices: `juridico_homologacoes_bubble_id_key`, `juridico_homologacoes_data_idx`, `juridico_homologacoes_filiado_idx`, `juridico_homologacoes_fonte_idx`, `juridico_homologacoes_motivo_idx`, `juridico_homologacoes_pkey`

## juridico_processo_documentos

Arquivos do processo (petições, sentenças, acordos).

- **LGPD:** identificação, trabalhista · titulares: partes dos processos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `processo_id` | uuid | não |  |  |  |  |
| `nome` | text | não |  |  | identificação | Nome dado ao arquivo, em texto livre; pode citar pessoas. |
| `caminho` | text | não |  |  |  | Caminho no bucket privado juridico; o link sai assinado na hora de abrir. |
| `enviado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem enviou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `processo_id, emp_proprietaria_id` → juridico_processos

Únicas: `UNIQUE (caminho)`

Índices: `juridico_processo_documentos_caminho_key`, `juridico_processo_documentos_pkey`, `juridico_processo_documentos_processo_idx`

## juridico_processo_eventos

Andamentos, audiências e prazos do processo, anotados pela equipe.

- **LGPD:** trabalhista · titulares: partes dos processos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `processo_id` | uuid | não |  |  |  |  |
| `publicacao_id` | uuid | sim |  | → juridico_processo_publicacoes (set null) |  |  |
| `tipo` | text | não |  |  |  |  |
| `data` | date | não |  |  |  |  |
| `hora` | time without time zone | sim |  |  |  |  |
| `titulo` | text | não |  |  | identificação | Do que se trata, em texto livre; pode citar pessoas. |
| `descricao` | text | sim |  |  | identificação | Texto livre; pode citar pessoas. |
| `local` | text | sim |  |  | nenhum | Local ou link da audiência, em texto livre. |
| `concluido_em` | timestamp with time zone | sim |  |  |  | Quando o prazo foi cumprido ou a audiência aconteceu. |
| `concluido_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem marcou como concluído. |
| `registrado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem anotou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `processo_id, emp_proprietaria_id` → juridico_processos

Checks: `juridico_processo_eventos_tipo_check` `CHECK ((tipo = ANY (ARRAY['andamento'::text, 'audiencia'::text, 'prazo'::text])))`

Índices: `juridico_processo_eventos_abertos_idx`, `juridico_processo_eventos_pkey`, `juridico_processo_eventos_processo_idx`, `juridico_processo_eventos_publicacao_idx`

## juridico_processo_publicacoes

Publicações do processo no Diário de Justiça Eletrônico Nacional (fonte pública do CNJ).

- **LGPD:** identificação, trabalhista · titulares: partes e advogados dos processos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `processo_id` | uuid | não |  |  |  |  |
| `comunicacao_id` | bigint | não |  |  |  | Identificador da comunicação no DJEN. |
| `disponibilizada_em` | date | não |  |  |  | Dia em que saiu no diário. A publicação legal é no dia útil seguinte. |
| `tribunal` | text | sim |  |  |  |  |
| `orgao` | text | sim |  |  |  |  |
| `tipo_comunicacao` | text | sim |  |  |  |  |
| `tipo_documento` | text | sim |  |  |  |  |
| `classe` | text | sim |  |  |  |  |
| `texto` | text | não | `''::text` |  | identificação | Inteiro teor, sem marcação. |
| `link` | text | sim |  |  |  |  |
| `partes` | jsonb | não | `'[]'::jsonb` |  | identificação | Destinatários: nome e polo. |
| `advogados` | jsonb | não | `'[]'::jsonb` |  | identificação | Advogados: nome e OAB. |
| `cancelada` | boolean | não | `false` |  |  |  |
| `explicacao` | text | sim |  |  | trabalhista | Explicação em linguagem simples, feita por IA a pedido. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `processo_id, emp_proprietaria_id` → juridico_processos

Únicas: `UNIQUE (processo_id, comunicacao_id)`

Índices: `juridico_processo_publicacoes_data_idx`, `juridico_processo_publicacoes_pkey`, `juridico_processo_publicacoes_unica`

## juridico_processos

Processos judiciais acompanhados pela assessoria jurídica da entidade: número, área, partes, escritório e responsável. Origem Bubble.

- **LGPD:** identificação, **sensível: sindical** · titulares: filiados
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `numero_processo` | text | sim |  |  | identificação |  |
| `coletivo` | boolean | sim | `false` |  |  |  |
| `finalizado` | boolean | sim | `false` |  |  |  |
| `parte_assessorada` | text | sim |  |  | identificação |  |
| `partes_assessoradas` | text[] | sim |  |  | identificação |  |
| `outras_partes` | text[] | sim |  |  | identificação |  |
| `status_processo` | text | sim |  |  |  |  |
| `assessoria_id` | uuid | sim |  | → empresa |  | Escritório de advocacia responsável pelo caso (linha de empresa/fornecedor). Favorecido dos reembolsos do processo. |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `filiados_raw` | jsonb | sim |  |  | **sensível: sindical** | Lista de bubble_ids de Filiações -- TODO: normalizar (junção N:N) |
| `tipo` | text | sim |  |  |  | Área do direito (Trabalhista, Cível, Previdenciário, …). Lista controlada na aplicação. |
| `data_abertura` | date | sim |  |  |  | Data de distribuição/abertura. Opcional; a ordenação cai para created_at quando ausente. |
| `observacoes` | text | sim |  |  | identificação |  |
| `responsavel_id` | uuid | sim |  | → usuarios |  | Usuário do sindicato responsável pelo acompanhamento do processo. |
| `registrado_por_id` | uuid | sim |  | → usuarios |  | Usuário do painel que cadastrou o processo. |
| `empregador_id` | uuid | sim |  | → empresa | nenhum | Empregador envolvido na ação (empresa), para a política sindical por empresa. |
| `objeto` | text | sim |  |  | trabalhista | O que se discute na ação, em texto livre. |
| `valor_causa` | numeric(15,2) | sim |  |  | financeiro | Valor da causa. |
| `valor_obtido` | numeric(15,2) | sim |  |  | financeiro | Valor conquistado em acordo ou decisão. |
| `orgao_julgador` | text | sim |  |  | nenhum | Vara ou turma da publicação mais recente. |
| `classe` | text | sim |  |  | nenhum | Classe processual da publicação mais recente. |
| `acompanhar_publicacoes` | boolean | não | `true` |  | nenhum | Busca publicações no DJEN todo dia enquanto o processo estiver aberto. |
| `publicacoes_tentativa_em` | timestamp with time zone | sim |  |  | nenhum | Última tentativa de consulta ao DJEN. |
| `publicacoes_consultadas_em` | timestamp with time zone | sim |  |  | nenhum | Última consulta ao DJEN que deu certo; vazio = nunca. |
| `publicacoes_erro` | text | sim |  |  | nenhum | Por que a última consulta falhou; vazio = deu certo. |

Únicas: `UNIQUE (bubble_id)`

Índices: `juridico_processos_assessoria_idx`, `juridico_processos_bubble_id_key`, `juridico_processos_emp_idx`, `juridico_processos_empregador_idx`, `juridico_processos_id_emp_uidx`, `juridico_processos_pkey`, `juridico_processos_responsavel_idx`, `juridico_processos_status_idx`, `juridico_processos_tipo_idx`

## juridico_processos_filiados

Ligação N:N entre processo judicial e os filiados que ele assessora.

- **LGPD:** **sensível: sindical** · titulares: filiados
- **RLS:** ligado · policies: `tenant_isolation_pai`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `processo_id` | uuid | não |  | → juridico_processos (**cascade**) |  |  |
| 🔑 `filiado_id` | uuid | não |  | → filiacoes (**cascade**) |  |  |

Índices: `juridico_processos_filiados_filiado_idx`, `juridico_processos_filiados_pkey`

## juridico_reembolsos

Reembolsos de despesas de processos jurídicos: valor, comprovante, avaliação e ordem de pagamento gerada. Origem Bubble.

- **LGPD:** financeiro · titulares: usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `valor` | numeric(15,2) | sim |  |  | financeiro |  |
| `data_pagamento` | date | sim |  |  |  |  |
| `descricao_despesa` | text | sim |  |  | financeiro |  |
| `comprovante_despesa` | text | sim |  |  | financeiro | Caminho do comprovante no bucket privado `juridico`. Nunca URL pública — a URL assinada é gerada no servidor na hora da exibição. |
| `processo_id` | uuid | sim |  | → juridico_processos |  |  |
| `ordem_pagamento_id` | uuid | sim |  | → ordens_pagamento |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `situacao` | text | não | `'aguardando'::text` |  |  | aguardando \| aprovado \| reprovado. O estado 'pago' deriva da ordem de pagamento vinculada (ordem_pagamento_id.pago). |
| `data_despesa` | date | sim |  |  |  |  |
| `solicitante_id` | uuid | sim |  | → usuarios |  |  |
| `avaliador_id` | uuid | sim |  | → usuarios |  |  |
| `avaliacao_data` | timestamp with time zone | sim |  |  |  |  |
| `avaliacao_observacao` | text | sim |  |  |  | Justificativa do avaliador ao aprovar ou reprovar. |

Únicas: `UNIQUE (bubble_id)`

Índices: `juridico_reembolsos_bubble_id_key`, `juridico_reembolsos_ordem_idx`, `juridico_reembolsos_pkey`, `juridico_reembolsos_processo_idx`, `juridico_reembolsos_situacao_idx`
