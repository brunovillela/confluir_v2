<!-- GERADO por scripts/gerar-dicionario.mjs a partir do banco. Não editar à mão: mude o comentário no banco (migração) e rode `npm run db:dicionario`. -->

# Jurídico

12 tabelas. Diagrama: [er/juridico.md](../er/juridico.md).

| Tabela | Dado pessoal | Descrição |
|---|---|---|
| [juridico_configuracoes](#juridico_configuracoes) | — | Configuração do jurídico, uma linha por tenant: centro de custo padrão das ordens de reembolso. |
| [juridico_encaminhamento_eventos](#juridico_encaminhamento_eventos) | trabalhista | Histórico do encaminhamento: o que o sistema fez, as anotações da equipe e os retornos do escritório. |
| [juridico_encaminhamentos](#juridico_encaminhamentos) | identificação, trabalhista, **sensível: sindical** | Pessoas encaminhadas a escritórios de advocacia, com a autorização para compartilhar os dados e o desfecho. |
| [juridico_homologacao_irregularidades](#juridico_homologacao_irregularidades) | trabalhista, financeiro | Irregularidades encontradas na rescisão e o que foi feito delas. |
| [juridico_homologacao_verbas](#juridico_homologacao_verbas) | trabalhista, financeiro | Verbas da rescisão: o valor no termo e o valor devido apurado. |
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
| `homologacao_desfiliacao` | text | não | `'confirmacao'::text` |  | nenhum | O que a homologação de filiado faz com a filiação: desligada, confirmacao (propõe) ou automatica. |

Únicas: `UNIQUE (bubble_id)`

Checks: `juridico_configuracoes_homologacao_desfiliacao_check` `CHECK ((homologacao_desfiliacao = ANY (ARRAY['desligada'::text, 'confirmacao'::text, 'automatica'::text])))`

Índices: `juridico_configuracoes_bubble_id_key`, `juridico_configuracoes_pkey`, `uq_juridico_configuracoes_emp`

## juridico_encaminhamento_eventos

Histórico do encaminhamento: o que o sistema fez, as anotações da equipe e os retornos do escritório.

- **LGPD:** trabalhista · titulares: pessoas encaminhadas a escritórios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `encaminhamento_id` | uuid | não |  |  |  |  |
| `tipo` | text | não | `'anotacao'::text` |  |  |  |
| `texto` | text | não |  |  | identificação | Texto livre; pode citar pessoas. |
| `registrado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem anotou; vazio = a própria pessoa, pelo link. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `encaminhamento_id, emp_proprietaria_id` → juridico_encaminhamentos

Checks: `juridico_encaminhamento_eventos_tipo_check` `CHECK ((tipo = ANY (ARRAY['sistema'::text, 'anotacao'::text, 'retorno'::text])))`

Índices: `juridico_encaminhamento_eventos_enc_idx`, `juridico_encaminhamento_eventos_pkey`

## juridico_encaminhamentos

Pessoas encaminhadas a escritórios de advocacia, com a autorização para compartilhar os dados e o desfecho.

- **LGPD:** identificação, trabalhista, **sensível: sindical** · titulares: filiados, dependentes e trabalhadores não filiados
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `pessoa_tipo` | text | não |  |  | **sensível: sindical** | filiado, dependente (de um filiado) ou nao_filiado. |
| `filiado_id` | uuid | sim |  | → filiacoes | **sensível: sindical** | O filiado encaminhado ou, no dependente, o titular. |
| `pessoa_nome` | text | sim |  |  | identificação | Nome do dependente ou do não filiado. |
| `pessoa_cpf` | text | sim |  |  | identificação | CPF do dependente ou do não filiado, só dígitos. |
| `pessoa_email` | text | sim |  |  | identificação | E-mail informado neste encaminhamento; vazio no filiado = o do cadastro. |
| `pessoa_telefone` | text | sim |  |  | identificação | Telefone informado neste encaminhamento; vazio no filiado = o do cadastro. |
| `parentesco` | text | sim |  |  | identificação | Relação do dependente com o filiado, em texto livre. |
| `escritorio_id` | uuid | sim |  | → empresa | nenhum | Escritório de advocacia (fornecedor). |
| `empregador_id` | uuid | sim |  | → empresa | trabalhista | Empregador envolvido no assunto. |
| `area` | text | sim |  |  | nenhum | Área do direito. |
| `assunto` | text | não |  |  | trabalhista | Do que se trata, em poucas palavras; vai na carta. |
| `relato` | text | sim |  |  | trabalhista | Relato da pessoa, em texto livre; vai na carta só se a autorização o incluir. |
| `situacao` | text | não | `'aberto'::text` |  |  | aberto, encaminhado, em_atendimento, concluido ou cancelado. |
| `desfecho` | text | sim |  |  | trabalhista | No que deu, de lista fechada. |
| `desfecho_obs` | text | sim |  |  | trabalhista | Detalhe do desfecho, em texto livre. |
| `encerrado_em` | timestamp with time zone | sim |  |  |  |  |
| `encaminhado_em` | timestamp with time zone | sim |  |  |  |  |
| `cobrar_retorno_em` | date | sim |  |  |  | Dia em que a equipe é lembrada de cobrar retorno do escritório. |
| `carta_caminho` | text | sim |  |  |  | Carta entregue ao escritório, no bucket privado juridico. |
| `responsavel_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem acompanha na entidade. |
| `registrado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem cadastrou. |
| `atendimento_id` | uuid | sim |  |  |  | Solicitação do portal que deu origem, se houver. |
| `processo_id` | uuid | sim |  |  |  | Processo judicial que nasceu do encaminhamento, se houver. |
| `autorizacao_token` | uuid | sim |  |  | **credencial (nunca exportar)** | Segredo do link de autorização; vazio = nenhum link valendo. |
| `autorizacao_expira_em` | timestamp with time zone | sim |  |  |  |  |
| `autorizacao_tentativas` | integer | não | `0` |  |  | Conferências de CPF erradas no link; o limite invalida o link. |
| `autorizacao_texto` | text | sim |  |  | identificação | Texto exato apresentado à pessoa: a quem, quais dados e para quê. |
| `autorizado_em` | timestamp with time zone | sim |  |  |  | Quando a pessoa autorizou; vazio = ainda não. |
| `autorizacao_forma` | text | sim |  |  |  | link (a própria pessoa, pelo endereço recebido) ou presencial (termo assinado). |
| `autorizacao_documento` | text | sim |  |  |  | Termo assinado digitalizado, no bucket privado juridico. |
| `autorizacao_registrada_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem registrou o termo em papel. |
| `autorizacao_recusada_em` | timestamp with time zone | sim |  |  |  | Quando a pessoa recusou pelo link. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `atendimento_id, emp_proprietaria_id` → portal_atendimentos; `processo_id, emp_proprietaria_id` → juridico_processos

Únicas: `UNIQUE (autorizacao_token)`

Checks: `juridico_encaminhamentos_autorizado_check` `CHECK (((situacao = ANY (ARRAY['aberto'::text, 'cancelado'::text])) OR ((autorizado_em IS NOT NULL) AND (autorizacao_texto IS NOT NULL) AND (escritorio_id IS NOT NULL) AND (encaminhado_em IS NOT NULL))))`; `juridico_encaminhamentos_desfecho_check` `CHECK (((situacao <> 'concluido'::text) OR (desfecho IS NOT NULL)))`; `juridico_encaminhamentos_forma_check` `CHECK ((autorizacao_forma = ANY (ARRAY['link'::text, 'presencial'::text])))`; `juridico_encaminhamentos_pessoa_check` `CHECK ((((pessoa_tipo = 'filiado'::text) AND (filiado_id IS NOT NULL)) OR ((pessoa_tipo = 'dependente'::text) AND (filiado_id IS NOT NULL) AND (pessoa_nome IS NOT NULL) AND (parentesco IS NOT NULL)) OR ((pessoa_tipo = 'nao_filiado'::text) AND (filiado_id IS NULL) AND (pessoa_nome IS NOT NULL))))`; `juridico_encaminhamentos_situacao_check` `CHECK ((situacao = ANY (ARRAY['aberto'::text, 'encaminhado'::text, 'em_atendimento'::text, 'concluido'::text, 'cancelado'::text])))`; `juridico_encaminhamentos_tipo_check` `CHECK ((pessoa_tipo = ANY (ARRAY['filiado'::text, 'dependente'::text, 'nao_filiado'::text])))`

Índices: `juridico_encaminhamentos_atendimento_idx`, `juridico_encaminhamentos_autorizacao_token_key`, `juridico_encaminhamentos_emp_idx`, `juridico_encaminhamentos_empregador_idx`, `juridico_encaminhamentos_escritorio_idx`, `juridico_encaminhamentos_filiado_idx`, `juridico_encaminhamentos_id_emp_uidx`, `juridico_encaminhamentos_pkey`, `juridico_encaminhamentos_processo_idx`, `juridico_encaminhamentos_retorno_idx`

## juridico_homologacao_irregularidades

Irregularidades encontradas na rescisão e o que foi feito delas.

- **LGPD:** trabalhista, financeiro · titulares: trabalhadores com rescisão homologada
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `homologacao_id` | uuid | não |  |  |  |  |
| `tipo` | text | não |  |  | trabalhista | Chave da lista de irregularidades do sistema. |
| `detalhe` | text | sim |  |  | trabalhista | Texto livre sobre a irregularidade. |
| `valor_estimado` | numeric(14,2) | sim |  |  | financeiro | Quanto o trabalhador deixou de receber, estimado. |
| `situacao` | text | não | `'aberta'::text` |  |  |  |
| `valor_recuperado` | numeric(14,2) | sim |  |  | financeiro | Quanto foi pago depois. |
| `resolucao` | text | sim |  |  | trabalhista | Como terminou. |
| `resolvida_em` | date | sim |  |  |  |  |
| `registrada_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem registrou. |
| `resolvida_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem encerrou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `homologacao_id, emp_proprietaria_id` → juridico_homologacoes

Checks: `juridico_homologacao_irregularidades_situacao_check` `CHECK ((situacao = ANY (ARRAY['aberta'::text, 'resolvida'::text, 'sem_solucao'::text])))`; `juridico_homologacao_irregularidades_valores_check` `CHECK (((COALESCE(valor_estimado, (0)::numeric) >= (0)::numeric) AND (COALESCE(valor_recuperado, (0)::numeric) >= (0)::numeric)))`

Índices: `juridico_homologacao_irregularidades_emp_idx`, `juridico_homologacao_irregularidades_homologacao_idx`, `juridico_homologacao_irregularidades_pkey`, `juridico_homologacao_irregularidades_registrada_idx`, `juridico_homologacao_irregularidades_resolvida_idx`

## juridico_homologacao_verbas

Verbas da rescisão: o valor no termo e o valor devido apurado.

- **LGPD:** trabalhista, financeiro · titulares: trabalhadores com rescisão homologada
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `homologacao_id` | uuid | não |  |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `verba` | text | não |  |  | trabalhista | Chave da lista de verbas do sistema. |
| `descricao` | text | sim |  |  | trabalhista | Complemento, obrigatório em "outra". |
| `valor_termo` | numeric(14,2) | sim |  |  | financeiro | Valor que consta no termo de rescisão. |
| `valor_devido` | numeric(14,2) | sim |  |  | financeiro | Valor que a entidade apurou como devido. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `homologacao_id, emp_proprietaria_id` → juridico_homologacoes

Checks: `juridico_homologacao_verbas_valores_check` `CHECK (((COALESCE(valor_termo, (0)::numeric) >= (0)::numeric) AND (COALESCE(valor_devido, (0)::numeric) >= (0)::numeric)))`

Índices: `juridico_homologacao_verbas_emp_idx`, `juridico_homologacao_verbas_homologacao_idx`, `juridico_homologacao_verbas_pkey`

## juridico_homologacoes

Homologações de rescisão acompanhadas pelo Jurídico, de filiados ou não filiados: data, demissão, motivo e parecer. Espelho de Jurídico - Homologações do Bubble.

- **LGPD:** identificação, trabalhista, **sensível: sindical** · titulares: filiados e trabalhadores não filiados
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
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
| `resultado` | text | sim |  |  | trabalhista | homologada, com_ressalvas ou recusada; vazio = não informado (registros antigos). |
| `ressalvas` | text | sim |  |  | trabalhista | O que foi ressalvado no termo ou, na recusada, por que não homologou. |
| `data_pagamento` | date | sim |  |  | trabalhista | Dia em que as verbas foram pagas. |
| `data_entrega_documentos` | date | sim |  |  | trabalhista | Dia em que os documentos da rescisão foram entregues. |
| `desfiliacao_situacao` | text | sim |  |  | **sensível: sindical** | efetivada ou dispensada; vazio = ninguém decidiu. |
| `desfiliacao_modo` | text | sim |  |  | nenhum | confirmacao (alguém confirmou) ou automatica (regra da entidade). |
| `desfiliacao_vinculo_id` | uuid | sim |  |  | **sensível: sindical** | Vínculo encerrado por esta homologação. |
| `desfiliacao_data` | date | sim |  |  | **sensível: sindical** | Data de desfiliação gravada no vínculo. |
| `desfiliacao_obs` | text | sim |  |  | **sensível: sindical** | Por que a desfiliação foi dispensada, ou observação de quem confirmou. |
| `desfiliacao_antes` | jsonb | sim |  |  | **sensível: sindical** | Como estavam o vínculo e a condição, para desfazer. |
| `desfiliacao_decidida_em` | timestamp with time zone | sim |  |  | nenhum | Quando a desfiliação foi decidida. |
| `desfiliacao_decidida_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem decidiu (na automática, quem registrou a homologação). |
| `desfiliacao_desfeita_em` | timestamp with time zone | sim |  |  | nenhum | Quando a desfiliação foi desfeita; com data, a regra automática não age de novo. |

Chaves estrangeiras compostas: `desfiliacao_vinculo_id, emp_proprietaria_id` → filiacao_vinculos

Únicas: `UNIQUE (bubble_id)`

Checks: `juridico_homologacoes_desfiliacao_check` `CHECK ((desfiliacao_situacao = ANY (ARRAY['efetivada'::text, 'dispensada'::text])))`; `juridico_homologacoes_desfiliacao_modo_check` `CHECK ((desfiliacao_modo = ANY (ARRAY['confirmacao'::text, 'automatica'::text])))`; `juridico_homologacoes_ressalvas_check` `CHECK (((resultado IS DISTINCT FROM 'com_ressalvas'::text) OR (ressalvas IS NOT NULL)))`; `juridico_homologacoes_resultado_check` `CHECK ((resultado = ANY (ARRAY['homologada'::text, 'com_ressalvas'::text, 'recusada'::text])))`

Índices: `juridico_homologacoes_bubble_id_key`, `juridico_homologacoes_data_idx`, `juridico_homologacoes_desfiliacao_por_idx`, `juridico_homologacoes_desfiliacao_vinculo_idx`, `juridico_homologacoes_filiado_idx`, `juridico_homologacoes_fonte_idx`, `juridico_homologacoes_id_emp_uidx`, `juridico_homologacoes_motivo_idx`, `juridico_homologacoes_pkey`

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
| `trabalhadores_alcancados` | integer | sim |  |  |  | Quantos trabalhadores a ação alcança, informado pela equipe. Vazio: o painel usa a quantidade de filiados ligados. |
| `data_resultado` | date | sim |  |  |  | Data do acordo ou da decisão que deu o valor obtido. O painel político soma o valor pelo período desta data. |

Únicas: `UNIQUE (bubble_id)`

Checks: `juridico_processos_alcancados_check` `CHECK ((trabalhadores_alcancados > 0))`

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
