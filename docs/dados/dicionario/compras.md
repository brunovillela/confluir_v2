<!-- GERADO por scripts/gerar-dicionario.mjs a partir do banco. Não editar à mão: mude o comentário no banco (migração) e rode `npm run db:dicionario`. -->

# Compras, fornecedores e contratos

49 tabelas. Diagrama: [er/compras.md](../er/compras.md).

| Tabela | Dado pessoal | Descrição |
|---|---|---|
| [compras_config](#compras_config) | identificação | Configuração de Aquisição da entidade (uma linha por entidade): prazo para iniciar a cotação. |
| [compras_creditos_usos](#compras_creditos_usos) | identificação | Cada uso do crédito de uma compra cancelada pelo vendedor: a ordem e o processo da compra nova em que foi abatido e quanto. Desfeito (desfei… |
| [compras_departamentos_acesso](#compras_departamentos_acesso) | identificação | Quais departamentos cada usuário enxerga em Compras (acesso às compras por departamento), definido por um gestor. |
| [compras_devolucoes_recebimentos](#compras_devolucoes_recebimentos) | identificação | Cada valor que voltou da devolução de uma compra cancelada pelo vendedor (pode vir em partes ou menor que o cancelado). |
| [compras_fornecimentos](#compras_fornecimentos) | identificação | Cada compra efetivada com um fornecedor dentro de um processo de compra: valor, forma de pagamento, nota fiscal, ordem de pagamento, recebim… |
| [compras_itens](#compras_itens) | — | Itens de solicitação de compra migrados do Bubble (descrição, quantidade, unidade). Sem uso encontrado no código (possível legado do Bubble)… |
| [compras_ordem_compra](#compras_ordem_compra) | — | Ordem de compra do modelo antigo do Bubble, com preços e quantidades por item em arrays. Sem uso encontrado no código (possível legado do Bu… |
| [compras_pedido](#compras_pedido) | identificação | Pedido de compra do modelo antigo do Bubble (frete, preço, autorizador). Sem uso encontrado no código (possível legado do Bubble), vazia. |
| [compras_propostas](#compras_propostas) | identificação | Propostas (cotações) de fornecedores num processo de compra, com valor, prazo e arquivo; a escolhida vira fornecimento. Boa parte migrada do… |
| [compras_rpa](#compras_rpa) | financeiro, identificação | Recibo de Pagamento a Autônomo emitido a fornecedor pessoa física por contrato ou compra de serviço, com cálculo de INSS, IRRF e ISS, ordem … |
| [compras_rpa_config](#compras_rpa_config) | — | Parâmetros fiscais por tenant para o cálculo do RPA: alíquota e teto do INSS, faixas do IRRF, dedução por dependente e ISS padrão. |
| [compras_solicitacao](#compras_solicitacao) | — | Solicitação de compra do modelo antigo do Bubble, com até cinco itens em colunas numeradas. Sem uso encontrado no código (possível legado do… |
| [compras_solicitacoes](#compras_solicitacoes) | identificação | Processo de compra: da solicitação (ou aquisição direta) à cotação, avaliação, compra, pagamento e recebimento. Maioria migrada do Bubble; c… |
| [contratos](#contratos) | identificação, financeiro | Contratos da entidade com fornecedores (PJ ou PF): objeto, vigência, valor, aditivos, autorização e arquivo. Migrados do Bubble e mantidos e… |
| [contratos_categorias](#contratos_categorias) | — | Categorias de contrato por tenant; categoria sigilosa restringe quem vê os contratos dela. |
| [contratos_clausulas_fixas](#contratos_clausulas_fixas) | — | Cláusulas padrão que a entidade quer em toda minuta gerada pela IA, opcionalmente só para alguns tipos de minuta. |
| [contratos_minuta_tipos](#contratos_minuta_tipos) | — | Tipos de minuta de contrato oferecidos no assistente de minutas, com a orientação passada à IA para cada tipo. |
| [contratos_minutas](#contratos_minutas) | identificação, financeiro | Minutas de contrato redigidas com a IA e revisadas pela entidade. parametros = dados informados; texto = versão atual. |
| [contratos_minutas_versoes](#contratos_minutas_versoes) | identificação | Histórico de versões do texto de uma minuta de contrato, com a origem (IA ou edição manual) e o pedido feito à IA. |
| [documento_assinatura_eventos](#documento_assinatura_eventos) | identificação | Trilha de auditoria da assinatura (enviado, reenviado, visualizado, codigo_enviado, codigo_invalido, assinado, recusado, cancelado). Só inse… |
| [documento_assinaturas](#documento_assinaturas) | identificação, trabalhista, **credencial (nunca exportar)** | Envelope de assinatura eletrônica de um documento (ofício, termo de cessão), por assinante: token do link, código por e-mail, hash do conteú… |
| [fa_documentos](#fa_documentos) | — | Documentos institucionais da entidade (estatuto, regimentos, normas), migrados do FA Documentos do Bubble; os arquivos ficam nas versões. Us… |
| [fa_documentos_acessos](#fa_documentos_acessos) | identificação | Pessoas e departamentos que abrem um documento restrito. |
| [fa_documentos_ajustes](#fa_documentos_ajustes) | identificação | Gestão documental da entidade: documentos controlados ligados e quem ocupa hoje o cargo máximo e a alternância. |
| [fa_documentos_aprovacoes](#fa_documentos_aprovacoes) | identificação | Decisões sobre as revisões (aprovada ou devolvida); só recebe acréscimo. |
| [fa_documentos_assinaturas](#fa_documentos_assinaturas) | identificação | Assinatura eletrônica do cargo máximo em nome da entidade, por revisão; só recebe acréscimo. |
| [fa_documentos_autores](#fa_documentos_autores) | identificação | Quem mexeu em cada revisão controlada; nenhum deles a aprova. Só recebe acréscimo. |
| [fa_documentos_cadeia_itens](#fa_documentos_cadeia_itens) | — | Andamento da revisão em cadeia em cada documento. |
| [fa_documentos_cadeias](#fa_documentos_cadeias) | — | Revisão em cadeia: uma por mudança das regras dos documentos. |
| [fa_documentos_categorias](#fa_documentos_categorias) | — | Categorias dos documentos institucionais, migradas do Bubble. |
| [fa_documentos_categorias_junction](#fa_documentos_categorias_junction) | — | Ligação muitos-para-muitos entre documentos institucionais e categorias. |
| [fa_documentos_ciencias](#fa_documentos_ciencias) | identificação | Ciência de leitura: quem confirmou ter lido cada revisão. Só recebe acréscimo. |
| [fa_documentos_citacoes](#fa_documentos_citacoes) | identificação | Em que cada parte da revisão se apoia. Congela com a revisão. |
| [fa_documentos_codigos](#fa_documentos_codigos) | — | Códigos já usados por cada documento, inclusive antigos; nunca reaproveitados. |
| [fa_documentos_config](#fa_documentos_config) | — | Regras da gestão documental da entidade, por versão. |
| [fa_documentos_contadores](#fa_documentos_contadores) | — | Último número usado em cada sequência de códigos. |
| [fa_documentos_descarte_itens](#fa_documentos_descarte_itens) | — | O que cada termo eliminou, com o prazo aplicado. |
| [fa_documentos_descartes](#fa_documentos_descartes) | identificação | Termos de descarte: quem autorizou eliminar arquivos com o prazo de guarda vencido. Não se altera nem se apaga. |
| [fa_documentos_eventos](#fa_documentos_eventos) | identificação | Histórico de cada documento; só recebe acréscimo. |
| [fa_documentos_fonte_paginas](#fa_documentos_fonte_paginas) | identificação | Texto lido do PDF de uma versão, por página, para a Base de informações. Só é usado depois de conferido. |
| [fa_documentos_fontes](#fa_documentos_fontes) | identificação | Base de informações: documentos, acordos e deliberações que a gestão escolheu para o assistente de redação consultar. Só a ligação, sem cópi… |
| [fa_documentos_fontes_conferidas](#fa_documentos_fontes_conferidas) | identificação | Mudança de fonte que uma pessoa conferiu e que não altera o documento. |
| [fa_documentos_leitura_avisos](#fa_documentos_leitura_avisos) | identificação | Avisos da confirmação de leitura: pedido, cobrança e lembrete de atraso enviados a cada pessoa. Só recebe acréscimo. |
| [fa_documentos_lote_itens](#fa_documentos_lote_itens) | — | PDFs do envio em lote, com a sugestão a conferir. |
| [fa_documentos_lotes](#fa_documentos_lotes) | identificação | Envio de vários PDFs de uma vez, até a pessoa conferir. Sai sozinho depois de 30 dias. |
| [fa_documentos_partes](#fa_documentos_partes) | — | Texto das revisões dos documentos controlados, por parte (Objetivo, Abrangência…). |
| [fa_documentos_substitutos](#fa_documentos_substitutos) | identificação | Substituto de quem aprova documentos, por período. |
| [fa_documentos_versao](#fa_documentos_versao) | — | Versões (arquivos) dos documentos comuns e revisões dos controlados. Uma vigente por documento. |
| [fa_documentos_versao_departamentos](#fa_documentos_versao_departamentos) | — | Departamentos abrangidos por cada revisão; definem quem aprova. |

## compras_config

Configuração de Aquisição da entidade (uma linha por entidade): prazo para iniciar a cotação.

- **LGPD:** identificação · titulares: usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `cotacao_prazo_dias_uteis` | integer | sim |  |  | nenhum | Em quantos dias úteis depois da solicitação o comprador deve iniciar a cotação (null = sem prazo). |
| `atualizado_por_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem alterou a configuração por último. |
| `created_at` | timestamp with time zone | não | `now()` |  | nenhum |  |
| `updated_at` | timestamp with time zone | sim |  |  | nenhum |  |

Checks: `compras_config_cotacao_prazo_dias_uteis_check` `CHECK (((cotacao_prazo_dias_uteis IS NULL) OR ((cotacao_prazo_dias_uteis >= 1) AND (cotacao_prazo_dias_uteis <= 60))))`

Índices: `compras_config_emp`, `compras_config_pkey`

## compras_creditos_usos

Cada uso do crédito de uma compra cancelada pelo vendedor: a ordem e o processo da compra nova em que foi abatido e quanto. Desfeito (desfeito_em) quando a ordem que o usou é cancelada.

- **LGPD:** identificação · titulares: usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `credito_fornecimento_id` | uuid | não |  | → compras_fornecimentos (**cascade**) | nenhum | O crédito: o fornecimento cancelado com cancelamento_desfecho = credito. |
| `processo_id` | uuid | sim |  | → compras_solicitacoes (set null) | nenhum | Processo de compra em que o crédito foi abatido. |
| `ordem_id` | uuid | sim |  | → ordens_pagamento (set null) | nenhum | Ordem de pagamento que saiu com o valor descontado. |
| `valor` | numeric(12,2) | não |  |  | financeiro | Valor do crédito abatido nesta compra. |
| `criado_por_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem abateu o crédito. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `desfeito_em` | timestamp with time zone | sim |  |  | nenhum | Quando o uso foi desfeito (ordem cancelada): o valor volta ao saldo do crédito. |
| `desfeito_motivo` | text | sim |  |  | nenhum | Por que o uso foi desfeito. |

Checks: `compras_creditos_usos_valor_check` `CHECK ((valor > (0)::numeric))`

Índices: `compras_creditos_usos_credito`, `compras_creditos_usos_ordem`, `compras_creditos_usos_pkey`

## compras_departamentos_acesso

Quais departamentos cada usuário enxerga em Compras (acesso às compras por departamento), definido por um gestor.

- **LGPD:** identificação · titulares: usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `usuario_id` | uuid | sim |  | → usuarios (**cascade**) | identificação |  |
| `departamento_id` | uuid | sim |  | → empresa_departamentos (**cascade**) |  |  |
| `definido_por` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `compras_departamentos_acesso_pkey`, `idx_compras_deptos_acesso_emp`, `ux_compras_deptos_acesso`

## compras_devolucoes_recebimentos

Cada valor que voltou da devolução de uma compra cancelada pelo vendedor (pode vir em partes ou menor que o cancelado).

- **LGPD:** identificação · titulares: usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `fornecimento_id` | uuid | não |  | → compras_fornecimentos (**cascade**) | nenhum | O fornecimento cancelado com cancelamento_desfecho = devolucao. |
| `valor` | numeric(12,2) | não |  |  | financeiro | Quanto voltou neste recebimento. |
| `data` | date | não |  |  | nenhum | Data em que o dinheiro voltou. |
| `lancamento_id` | uuid | sim |  | → banco_lancamentos (set null) | nenhum | Crédito do extrato bancário conciliado com este recebimento. |
| `obs` | text | sim |  |  | nenhum | Como o dinheiro voltou (extrato, estorno na fatura do cartão…). |
| `registrado_por_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem registrou o recebimento. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `compras_devolucoes_recebimentos_valor_check` `CHECK ((valor > (0)::numeric))`

Índices: `compras_devolucoes_recebimentos_fornecimento`, `compras_devolucoes_recebimentos_lancamento`, `compras_devolucoes_recebimentos_pkey`

## compras_fornecimentos

Cada compra efetivada com um fornecedor dentro de um processo de compra: valor, forma de pagamento, nota fiscal, ordem de pagamento, recebimento e envio da ordem de compra por e-mail.

- **LGPD:** identificação · titulares: fornecedores PF, usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `processo_id` | uuid | não |  | → compras_solicitacoes |  |  |
| `proposta_id` | uuid | sim |  | → compras_propostas |  |  |
| `fornecedor_id` | uuid | não |  | → empresa |  |  |
| `valor` | numeric | não |  |  |  |  |
| `forma_pagamento` | text | sim |  |  |  |  |
| `previsao_entrega` | date | sim |  |  |  |  |
| `comprador_id` | uuid | sim |  | → usuarios | identificação |  |
| `data_compra` | date | sim |  |  |  |  |
| `nota_fiscal_url` | text | sim |  |  |  |  |
| `ordem_pagamento_id` | uuid | sim |  | → ordens_pagamento |  |  |
| `recebido` | boolean | não | `false` |  |  |  |
| `recebimento_data` | date | sim |  |  |  |  |
| `recebimento_recebido_por_id` | uuid | sim |  | → usuarios | identificação |  |
| `recebimento_de_acordo` | boolean | sim |  |  |  |  |
| `recebimento_observacao` | text | sim |  |  | identificação |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |
| `oc_enviada_em` | timestamp with time zone | sim |  |  |  | Último envio da ordem de compra (PDF) ao fornecedor por e-mail. |
| `oc_enviada_para` | text | sim |  |  | identificação | E-mails dos contatos do fornecedor que receberam a ordem de compra. |
| `oc_enviada_por_id` | uuid | sim |  | → usuarios |  |  |
| `nota_a_receber` | boolean | não | `false` |  |  | Compra em marketplace cuja nota fiscal ainda não chegou. |
| `nota_aviso_em` | timestamp with time zone | sim |  |  |  | Último aviso por e-mail cobrando a nota a receber. |
| `vendedor_id` | uuid | sim |  | → empresa (set null) |  | Vendedor do marketplace (loja) quando difere do fornecedor. |
| `cancelamento_desfecho` | text | sim |  |  | nenhum | Compra cancelada pelo vendedor depois de feita: credito (para compras futuras) ou devolucao (o dinheiro voltou). Nulo = não cancelada. |
| `cancelamento_valor` | numeric(12,2) | sim |  |  | financeiro | Valor do crédito ou da devolução informado no cancelamento. |
| `cancelamento_data` | date | sim |  |  | nenhum | Data do cancelamento (do estorno ou da concessão do crédito). |
| `cancelamento_obs` | text | sim |  |  | nenhum | Observação do cancelamento (motivo, código do crédito, como foi devolvido). |
| `cancelamento_comprovante_url` | text | sim |  |  | nenhum | Comprovante do cancelamento (e-mail do vendedor, estorno, vale-crédito) no bucket de compras. Vale como documento equivalente à nota na ordem. |
| `cancelado_em` | timestamp with time zone | sim |  |  | nenhum | Quando o cancelamento foi registrado no sistema. |
| `cancelado_por_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem registrou o cancelamento. |
| `credito_usado_em` | timestamp with time zone | sim |  |  | nenhum | Quando o crédito do cancelamento foi marcado como usado. Nulo com desfecho credito = crédito em aberto. |
| `credito_usado_por_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem marcou o crédito como usado. |
| `credito_usado_obs` | text | sim |  |  | nenhum | Em que compra o crédito foi usado (código do processo ou observação). |
| `devolucao_recebida_em` | timestamp with time zone | sim |  |  | nenhum | Quando o dinheiro da compra cancelada voltou (devolução recebida). Nulo com desfecho devolucao = devolução a receber. |
| `devolucao_recebida_por_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem confirmou que a devolução chegou. |
| `devolucao_recebida_obs` | text | sim |  |  | nenhum | Como a devolução chegou (crédito no extrato, estorno na fatura do cartão…). |
| `devolucao_lancamento_id` | uuid | sim |  | → banco_lancamentos (set null) | nenhum | Lançamento do extrato bancário que trouxe a devolução, quando conciliado. |
| `credito_validade` | date | sim |  |  | nenhum | Até quando o crédito do cancelamento pode ser usado. Vencido, não é mais abatido. |
| `cancelamento_parcial` | boolean | não | `false` |  | nenhum | O vendedor cancelou só parte da compra (cancelamento_valor): a compra segue ativa. false = cancelamento da compra toda. |
| `cancelamento_ordem_reduzida_id` | uuid | sim |  | → ordens_pagamento (set null) | nenhum | Cancelamento parcial: ordem ainda não paga que teve o valor reduzido no valor cancelado (desfazer devolve o valor). |
| `devolucao_perda_valor` | numeric(12,2) | sim |  |  | financeiro | Parte da devolução que não vai voltar, dada como perda ao encerrar a devolução. |
| `devolucao_perda_obs` | text | sim |  |  | nenhum | Motivo da diferença dada como perda (taxa retida, fornecedor não devolveu…). |
| `devolucao_cobrada_em` | date | sim |  |  | nenhum | Última vez que o fornecedor foi cobrado pela devolução; o aviso de devolução parada conta desta data. |
| `devolucao_cobranca_obs` | text | sim |  |  | nenhum | Como foi a última cobrança (protocolo, canal, resposta). |

Checks: `compras_fornecimentos_cancelamento_desfecho_check` `CHECK (((cancelamento_desfecho IS NULL) OR (cancelamento_desfecho = ANY (ARRAY['credito'::text, 'devolucao'::text]))))`; `compras_fornecimentos_valor_check` `CHECK ((valor >= (0)::numeric))`

Índices: `compras_fornecimentos_credito_aberto_idx`, `compras_fornecimentos_devolucao_aberta_idx`, `compras_fornecimentos_nota_a_receber_idx`, `compras_fornecimentos_pkey`, `compras_fornecimentos_vendedor_idx`, `idx_compras_fornecimentos_pendentes`, `idx_compras_fornecimentos_processo`

## compras_itens

Itens de solicitação de compra migrados do Bubble (descrição, quantidade, unidade). Sem uso encontrado no código (possível legado do Bubble), vazia.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `descricao_item` | text | sim |  |  |  |  |
| `quantidade` | integer | sim |  |  |  |  |
| `unidade_medida` | text | sim |  |  |  |  |
| `caracteristicas` | text | sim |  |  |  |  |
| `link_referencia` | text | sim |  |  |  |  |
| `processo_compras_id` | uuid | sim |  | → compras_solicitacao |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `compras_itens_bubble_id_key`, `compras_itens_pkey`

## compras_ordem_compra

Ordem de compra do modelo antigo do Bubble, com preços e quantidades por item em arrays. Sem uso encontrado no código (possível legado do Bubble), vazia.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: **nenhuma**

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `codigo` | text | sim |  |  |  |  |
| `observacao` | text | sim |  |  |  |  |
| `aprovacao` | boolean | sim | `false` |  |  |  |
| `custo_entrega` | numeric(15,2) | sim |  |  |  |  |
| `tempo_entrega` | integer | sim |  |  |  |  |
| `precos_unitarios` | numeric[] | sim |  |  |  |  |
| `precos_totais` | numeric[] | sim |  |  |  |  |
| `quantidades_fornecidas` | integer[] | sim |  |  |  |  |
| `fornecedor_id` | uuid | sim |  | → empresa |  |  |
| `solicitacao_id` | uuid | sim |  | → compras_solicitacao |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `compras_ordem_compra_bubble_id_key`, `compras_ordem_compra_pkey`

## compras_pedido

Pedido de compra do modelo antigo do Bubble (frete, preço, autorizador). Sem uso encontrado no código (possível legado do Bubble), vazia.

- **LGPD:** identificação · titulares: usuários do sistema
- **RLS:** ligado · policies: **nenhuma**

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `frete` | numeric(15,2) | sim |  |  |  |  |
| `quantidade` | integer | sim |  |  |  |  |
| `preco_unitario` | numeric(15,2) | sim |  |  |  |  |
| `ha_autorizacao` | boolean | sim | `false` |  |  |  |
| `entrega_tempo_dias` | integer | sim |  |  |  |  |
| `observacao_comprador` | text | sim |  |  |  |  |
| `lista_fornecedores` | text[] | sim |  |  |  | ids Bubble dos fornecedores consultados. |
| `autorizador` | text | sim |  |  | identificação | Nome ou id Bubble de quem autorizou. |
| `solicitacao_id` | uuid | sim |  | → compras_solicitacao |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `compras_pedido_bubble_id_key`, `compras_pedido_pkey`

## compras_propostas

Propostas (cotações) de fornecedores num processo de compra, com valor, prazo e arquivo; a escolhida vira fornecimento. Boa parte migrada do Bubble.

- **LGPD:** identificação · titulares: fornecedores PF, usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `forma_pagamento` | text | sim |  |  |  |  |
| `previsao_entrega` | date | sim |  |  |  |  |
| `proposta_arquivo_url` | text | sim |  |  | identificação | Arquivo da proposta; de fornecedor PF pode conter nome, CPF e contato. |
| `valor_proposta` | numeric | sim |  |  |  |  |
| `fornecedor_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `processo_compra_id` | uuid | sim |  | → compras_solicitacoes |  |  |
| `escolhida` | boolean | não | `false` |  |  |  |
| `escolhida_em` | timestamp with time zone | sim |  |  |  |  |
| `escolhida_por_id` | uuid | sim |  | → usuarios | identificação |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `compras_propostas_bubble_id_key`, `compras_propostas_pkey`, `idx_compras_propostas_processo`

## compras_rpa

Recibo de Pagamento a Autônomo emitido a fornecedor pessoa física por contrato ou compra de serviço, com cálculo de INSS, IRRF e ISS, ordem do líquido e assinatura do prestador por link ou anexo.

- **LGPD:** financeiro, identificação · titulares: fornecedores PF (autônomos)
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `numero` | integer | sim |  |  |  |  |
| `fornecedor_id` | uuid | sim |  | → empresa | identificação | Autônomo pessoa física que prestou o serviço. |
| `descricao_servico` | text | sim |  |  |  |  |
| `data_servico` | date | sim |  |  |  |  |
| `base` | text | sim |  |  |  | Se o valor informado é bruto ou líquido. |
| `valor_informado` | numeric | sim |  |  | financeiro |  |
| `valor_bruto` | numeric | sim |  |  | financeiro |  |
| `inss` | numeric | sim |  |  | financeiro | INSS retido do autônomo. |
| `irrf` | numeric | sim |  |  | financeiro | IRRF retido do autônomo. |
| `iss` | numeric | sim |  |  | financeiro |  |
| `iss_aliquota` | numeric | sim |  |  |  |  |
| `dependentes` | integer | não | `0` |  | identificação | Número de dependentes do autônomo para dedução do IRRF. |
| `valor_liquido` | numeric | sim |  |  | financeiro |  |
| `observacoes` | text | sim |  |  |  |  |
| `criado_por` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `contrato_id` | uuid | sim |  | → contratos (restrict) |  | Contrato a que o RPA pertence. Nulo = RPA de compra de serviço (processo_compra_id) ou anterior a 29/09/2026. |
| `ordem_pagamento_id` | uuid | sim |  | → ordens_pagamento (set null) |  | Ordem de pagamento gerada na emissão (valor líquido, tipo "RPA"). |
| `arquivo_assinado` | text | sim |  |  | identificação | Caminho (bucket compras) do recibo assinado pelo prestador. Com ele, o RPA não pode mais ser excluído. |
| `assinado_em` | timestamp with time zone | sim |  |  |  | Quando o recibo assinado foi anexado. |
| `assinado_por_id` | uuid | sim |  | → usuarios |  |  |
| `processo_compra_id` | uuid | sim |  | → compras_solicitacoes (set null) |  | Compra de serviço que originou o RPA (desde 02/10/2026). Nulo = RPA de contrato. |
| `fornecimento_id` | uuid | sim |  | → compras_fornecimentos (set null) |  | Fornecimento da compra pago por este RPA — a ordem do líquido é a ordem dele. |
| `assinatura_hash` | text | sim |  |  |  | SHA-256 do recibo enviado para assinatura eletrônica. |
| `assinatura_enviada_em` | timestamp with time zone | sim |  |  |  |  |
| `assinatura_origem` | text | sim |  |  |  | eletronica = assinado pelo link do e-mail; anexo = recibo assinado à mão ou pelo gov.br, anexado no painel (cancela o link). |
| `assinatura_validacao` | jsonb | sim |  |  | identificação | Resultado da validação das assinaturas digitais do PDF anexado: assinantes, CPF esperado e se confere. |
| `irrf_mes` | date | sim |  |  |  | Primeiro dia do mês do pagamento em que o IRRF e o teto do INSS deste RPA foram apurados. Nulo nos RPAs anteriores a 31/10/2026 e nos avulsos, emitidos sem data de pagamento. |
| `irrf_memoria` | jsonb | sim |  |  | financeiro | Memória do cálculo do mês, quando havia outros RPAs do prestador no mesmo mês do pagamento: os anteriores (número, bruto, INSS, IRRF), o bruto, o INSS, a base e o IRRF do mês e o já retido. Nulo quando o RPA foi o único do mês. |

Checks: `ck_compras_rpa_assinatura_origem` `CHECK (((assinatura_origem IS NULL) OR (assinatura_origem = ANY (ARRAY['eletronica'::text, 'anexo'::text])))) NOT VALID`

Índices: `compras_rpa_fornecimento_idx`, `compras_rpa_pkey`, `idx_compras_rpa_contrato`, `idx_compras_rpa_fornecedor`, `idx_compras_rpa_ordem`, `ux_compras_rpa_numero`

## compras_rpa_config

Parâmetros fiscais por tenant para o cálculo do RPA: alíquota e teto do INSS, faixas do IRRF, dedução por dependente e ISS padrão.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `inss_aliquota` | numeric | sim |  |  |  |  |
| `inss_teto` | numeric | sim |  |  |  |  |
| `irrf_faixas` | jsonb | sim |  |  |  |  |
| `irrf_deducao_dependente` | numeric | sim |  |  |  |  |
| `iss_aliquota_padrao` | numeric | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `inss_patronal_aliquota` | numeric(5,2) | não | `20` |  |  | Cota patronal do INSS sobre o bruto do RPA (20%), devida pela entidade e somada na guia do INSS. |
| `limite_rpas_mes` | integer | sim | `1` |  |  | A partir de quantos RPAs do mesmo prestador no mesmo mês (de emissão ou de pagamento) o sistema avisa. Só aviso desde 31/10/2026: o IRRF já é apurado pelo total do mês. Nulo = sem aviso; padrão 1. |

Checks: `compras_rpa_config_limite_rpas_mes_check` `CHECK (((limite_rpas_mes IS NULL) OR (limite_rpas_mes >= 1)))`

Índices: `compras_rpa_config_pkey`, `ux_compras_rpa_config_emp`

## compras_solicitacao

Solicitação de compra do modelo antigo do Bubble, com até cinco itens em colunas numeradas. Sem uso encontrado no código (possível legado do Bubble), vazia.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: **nenhuma**

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `situacao` | text | sim |  |  |  |  |
| `data_limite` | date | sim |  |  |  |  |
| `tem_data_limite` | boolean | sim | `false` |  |  |  |
| `departamento` | text | sim |  |  |  |  |
| `justificativa` | text | sim |  |  |  |  |
| `medida1` | text | sim |  |  |  |  |
| `medida2` | text | sim |  |  |  |  |
| `medida3` | text | sim |  |  |  |  |
| `medida4` | text | sim |  |  |  |  |
| `medida5` | text | sim |  |  |  |  |
| `pedido1` | text | sim |  |  |  |  |
| `pedido2` | text | sim |  |  |  |  |
| `pedido3` | text | sim |  |  |  |  |
| `descricao1` | text | sim |  |  |  |  |
| `descricao2` | text | sim |  |  |  |  |
| `descricao3` | text | sim |  |  |  |  |
| `descricao4` | text | sim |  |  |  |  |
| `descricao5` | text | sim |  |  |  |  |
| `especificacao1` | text | sim |  |  |  |  |
| `especificacao2` | text | sim |  |  |  |  |
| `especificacao3` | text | sim |  |  |  |  |
| `especificacao4` | text | sim |  |  |  |  |
| `especificacao5` | text | sim |  |  |  |  |
| `quantidade1` | integer | sim |  |  |  |  |
| `quantidade2` | integer | sim |  |  |  |  |
| `quantidade3` | integer | sim |  |  |  |  |
| `quantidade4` | integer | sim |  |  |  |  |
| `quantidade5` | integer | sim |  |  |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `compras_solicitacao_bubble_id_key`, `compras_solicitacao_pkey`

## compras_solicitacoes

Processo de compra: da solicitação (ou aquisição direta) à cotação, avaliação, compra, pagamento e recebimento. Maioria migrada do Bubble; colunas _raw guardam listas do Bubble ainda não normalizadas.

- **LGPD:** identificação · titulares: usuários do sistema, fornecedores PF
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `compra_leva_projeto_as_ordens` → `compra_leva_projeto_as_ordens`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `cancelado` | boolean | sim |  |  |  |  |
| `cancelado_quando` | date | sim |  |  |  |  |
| `cancelado_por_id` | uuid | sim |  | → usuarios |  |  |
| `codigo` | text | sim |  |  |  |  |
| `solicitacao_centro_custo_id` | uuid | sim |  | → centros_de_custo |  |  |
| `solicitacao_departamento_id` | uuid | sim |  | → empresa_departamentos |  |  |
| `solicitacao_observacao` | text | sim |  |  | identificação |  |
| `solicitacao_produto` | text | sim |  |  |  |  |
| `solicitacao_e_produto` | boolean | sim |  |  |  |  |
| `solicitacao_e_via_contrato` | boolean | sim |  |  |  | Compra feita no âmbito de um contrato existente. |
| `solicitacao_data_limite` | date | sim |  |  |  |  |
| `solicitacao_local` | text | sim |  |  |  | Local de entrega ou uso do item. |
| `solicitacao_projeto_id` | uuid | sim |  | → projeto |  |  |
| `descricao_objetivo` | text | sim |  |  |  |  |
| `justificativa` | text | sim |  |  |  |  |
| `link_referencia` | text | sim |  |  |  |  |
| `quantidade` | numeric | sim |  |  |  |  |
| `em_cotacao` | boolean | sim |  |  |  |  |
| `estocavel` | boolean | sim |  |  |  | Item vai para o estoque. |
| `estoque_id` | uuid | sim |  | → estoque |  |  |
| `proposta_comercial_url` | text | sim |  |  |  |  |
| `recebedor_id` | uuid | sim |  | → usuarios | identificação |  |
| `recebido` | boolean | sim |  |  |  |  |
| `cotacao_inicio` | date | sim |  |  |  |  |
| `cotacao_responsavel_id` | uuid | sim |  | → usuarios | identificação |  |
| `cotacao_termino` | date | sim |  |  |  |  |
| `cotacao_proposta_id` | uuid | sim |  | → compras_propostas |  |  |
| `cotacao_propostas_raw` | jsonb | sim |  |  |  | ids Bubble das propostas, legado. |
| `aprovacao_id` | uuid | sim |  |  |  |  |
| `avaliacao_aprovada` | boolean | sim |  |  |  |  |
| `avaliacao_avaliador_id` | uuid | sim |  | → usuarios | identificação |  |
| `avaliacao_data` | date | sim |  |  |  |  |
| `avaliacao_observacao` | text | sim |  |  | identificação |  |
| `comprado` | boolean | sim |  |  |  |  |
| `comprado_por_id` | uuid | sim |  | → usuarios | identificação |  |
| `comprovante_url` | text | sim |  |  |  |  |
| `compra_data` | date | sim |  |  |  |  |
| `compra_fornecedor_id` | uuid | sim |  | → empresa |  |  |
| `compra_valor` | numeric | sim |  |  |  |  |
| `pagamento_data` | date | sim |  |  |  |  |
| `pagamento_enviado_por_id` | uuid | sim |  | → usuarios |  |  |
| `pagamento_ordens_raw` | jsonb | sim |  |  |  | ids Bubble das ordens de pagamento, legado. |
| `comprovantes_fiscais_raw` | jsonb | sim |  |  |  | Comprovantes fiscais do Bubble, legado. |
| `recebimento_data` | date | sim |  |  |  |  |
| `recebimento_de_acordo` | boolean | sim |  |  |  |  |
| `recebimento_observacao` | text | sim |  |  | identificação |  |
| `recebimento_recebido_por_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `aquisicao_direta` | boolean | sim |  |  |  | Compra registrada sem passar por solicitação e cotação. |
| `solicitante_id` | uuid | sim |  | → usuarios | identificação | Quem registrou a compra (solicitação ou aquisição direta). Vê a compra mesmo fora dos seus departamentos. |
| `solicitacao_entrega_no_ato` | boolean | não | `false` |  |  | Item entregue no momento da compra. |
| `cancelado_motivo` | text | sim |  |  | nenhum | Por que a solicitação de compra foi cancelada (texto de quem cancelou). |
| `proposta_unica_justificativa` | text | sim |  |  | nenhum | Por que a compra seguiu com uma só proposta acima do limite da auditoria (texto do comprador). |
| `contrato_id` | uuid | sim |  | → contratos (set null) | nenhum | Contrato no âmbito do qual a compra é feita (opcional). Aparece na ordem de pagamento da compra e nos extratos. |

Únicas: `UNIQUE (bubble_id)`

Índices: `compras_solicitacoes_bubble_id_key`, `compras_solicitacoes_contrato_idx`, `compras_solicitacoes_pkey`, `idx_compras_solicitacoes_codigo`, `idx_compras_solicitacoes_criacao`

## contratos

Contratos da entidade com fornecedores (PJ ou PF): objeto, vigência, valor, aditivos, autorização e arquivo. Migrados do Bubble e mantidos em Compras, Contratos.

- **LGPD:** identificação, financeiro · titulares: fornecedores PF, usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`, `trg_contratos_updated_at` → `set_updated_at`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `vigencia_inicio` | date | sim |  |  |  |  |
| `vigencia_termino` | date | sim |  |  |  |  |
| `objeto` | text | sim |  |  |  |  |
| `ativo` | boolean | sim | `true` |  |  |  |
| `deletado` | boolean | sim | `false` |  |  |  |
| `aditivo` | boolean | sim | `false` |  |  | Registro é aditivo de contrato_principal_id. |
| `sob_demanda` | boolean | sim | `false` |  |  | Contrato sem valor fixo, pago conforme uso. |
| `responsavel_id` | uuid | sim |  | → usuarios | identificação |  |
| `fornecedor_id` | uuid | sim |  | → empresa |  | Contratado; quando pessoa física, o contrato é dado pessoal financeiro. |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `apoio_institucional` | boolean | sim | `false` |  |  | Contrato de apoio institucional (patrocínio), não de fornecimento. |
| `arquivo_contrato` | text | sim |  |  | identificação | PDF do contrato, com qualificação das partes. |
| `autorizacao_autorizador_id` | uuid | sim |  | → usuarios |  |  |
| `autorizacao_data` | date | sim |  |  |  |  |
| `autorizacao_esta_autorizado` | boolean | sim | `false` |  |  |  |
| `centro_custo_id` | uuid | sim |  | → centros_de_custo |  |  |
| `codigo` | text | sim |  |  |  |  |
| `contrato_principal_id` | uuid | sim |  | → contratos |  |  |
| `departamento_id` | uuid | sim |  | → empresa_departamentos |  |  |
| `slug` | text | sim |  |  |  |  |
| `valor` | numeric(15,2) | sim |  |  | financeiro | Valor do contrato; pessoal quando o contratado é PF. |
| `categoria_id` | uuid | sim |  | → contratos_categorias |  |  |
| `finalizado_em` | date | sim |  |  | nenhum | Data em que o contrato foi finalizado (cumprido, rescindido, substituído). Preenchida: a vigência é "finalizado", não vencido. |
| `finalizado_por` | uuid | sim |  |  | nenhum | Usuário (usuarios.id) que finalizou o contrato. |
| `finalizacao_motivo` | text | sim |  |  | nenhum | Motivo da finalização e a observação de quem finalizou. |

Únicas: `UNIQUE (bubble_id)`

Índices: `contratos_bubble_id_key`, `contratos_pkey`, `idx_bub_contratos`, `idx_contratos_categoria`, `idx_contratos_departamento`, `idx_contratos_emp_proprietaria`, `idx_contratos_fornecedor`, `idx_contratos_principal`, `idx_contratos_vigencia_termino`

## contratos_categorias

Categorias de contrato por tenant; categoria sigilosa restringe quem vê os contratos dela.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `nome` | text | sim |  |  |  |  |
| `sigiloso` | boolean | sim | `false` |  |  | Contratos da categoria só aparecem para quem tem permissão especial. |
| `criado_por_id` | uuid | sim |  | → usuarios |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `contratos_categorias_bubble_id_key`, `contratos_categorias_pkey`

## contratos_clausulas_fixas

Cláusulas padrão que a entidade quer em toda minuta gerada pela IA, opcionalmente só para alguns tipos de minuta.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `titulo` | text | não | `''::text` |  |  |  |
| `texto` | text | não | `''::text` |  |  |  |
| `ativa` | boolean | não | `true` |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `tipos` | uuid[] | não | `'{}'::uuid[]` |  |  | Tipos de minuta em que a cláusula entra; vazio = todos. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `contratos_clausulas_fixas_pkey`, `idx_contratos_clausulas_fixas_emp`

## contratos_minuta_tipos

Tipos de minuta de contrato oferecidos no assistente de minutas, com a orientação passada à IA para cada tipo.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `nome` | text | não | `''::text` |  |  |  |
| `descricao` | text | sim |  |  |  |  |
| `orientacao` | text | sim |  |  |  | Instruções de redação enviadas à IA para este tipo. |
| `ativo` | boolean | não | `true` |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `contratos_minuta_tipos_pkey`, `idx_contratos_minuta_tipos_emp`

## contratos_minutas

Minutas de contrato redigidas com a IA e revisadas pela entidade. parametros = dados informados; texto = versão atual.

- **LGPD:** identificação, financeiro · titulares: fornecedores PF, autônomos contratados
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `contrato_id` | uuid | sim |  | → contratos (set null) |  |  |
| `titulo` | text | sim |  |  |  |  |
| `tipo` | text | sim |  |  |  |  |
| `parametros` | jsonb | não | `'{}'::jsonb` |  | identificação | Dados informados para a redação: partes (nome, CPF, endereço), valores e condições. |
| `texto` | text | sim |  |  | identificação | Texto da minuta com a qualificação das partes. |
| `versao` | integer | não | `0` |  |  |  |
| `finalizada` | boolean | não | `false` |  |  |  |
| `deletado` | boolean | não | `false` |  |  |  |
| `criado_por_id` | uuid | sim |  | → usuarios |  |  |
| `atualizado_por_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |
| `tipo_id` | uuid | sim |  | → contratos_minuta_tipos (set null) |  |  |
| `assinatura_hash` | text | sim |  |  |  | SHA-256 do texto enviado para assinatura. Enquanto houver envio ativo ou assinatura, o texto não pode mudar. |
| `assinatura_enviada_em` | timestamp with time zone | sim |  |  |  |  |
| `assinada_em` | timestamp with time zone | sim |  |  |  |  |
| `arquivo_assinado` | text | sim |  |  | identificação |  |
| `arquivo_assinado_em` | timestamp with time zone | sim |  |  |  |  |
| `arquivo_assinado_por_id` | uuid | sim |  | → usuarios |  |  |
| `assinatura_validacao` | jsonb | sim |  |  | identificação | Validação das assinaturas digitais do PDF: assinantes e CPF conferido. |

Índices: `contratos_minutas_pkey`, `idx_contratos_minutas_contrato`, `idx_contratos_minutas_emp`

## contratos_minutas_versoes

Histórico de versões do texto de uma minuta de contrato, com a origem (IA ou edição manual) e o pedido feito à IA.

- **LGPD:** identificação · titulares: fornecedores PF, autônomos contratados
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `minuta_id` | uuid | sim |  | → contratos_minutas (**cascade**) |  |  |
| `versao` | integer | não |  |  |  |  |
| `texto` | text | não |  |  | identificação |  |
| `origem` | text | não | `'ia'::text` |  |  | Como a versão nasceu: ia ou manual. |
| `pedido` | text | sim |  |  |  | Instrução de ajuste dada à IA. |
| `criado_por_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `contratos_minutas_versoes_origem_check` `CHECK ((origem = ANY (ARRAY['ia'::text, 'ajuste'::text, 'edicao'::text, 'restauracao'::text])))`

Índices: `contratos_minutas_versoes_pkey`, `idx_contratos_minutas_versoes`

## documento_assinatura_eventos

Trilha de auditoria da assinatura (enviado, reenviado, visualizado, codigo_enviado, codigo_invalido, assinado, recusado, cancelado). Só inserção.

- **LGPD:** identificação · titulares: diretores, funcionários, público externo (assinantes)
- **RLS:** ligado · policies: `trilha_insercao`, `trilha_leitura`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `assinatura_id` | uuid | sim |  | → documento_assinaturas (**cascade**) |  |  |
| `tipo` | text | não |  |  |  |  |
| `detalhe` | text | sim |  |  | identificação |  |
| `ip` | text | sim |  |  | identificação |  |
| `user_agent` | text | sim |  |  | identificação |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `idx_oficios_assinaturas_eventos`, `oficios_assinaturas_eventos_pkey`

## documento_assinaturas

Envelope de assinatura eletrônica de um documento (ofício, termo de cessão), por assinante: token do link, código por e-mail, hash do conteúdo e certificado. Nome antigo: oficios_assinaturas.

- **LGPD:** identificação, trabalhista, **credencial (nunca exportar)** · titulares: diretores, funcionários, público externo (cessionários e signatários)
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `oficio_id` | uuid | sim |  | → oficios (**cascade**) |  |  |
| `integrante_id` | uuid | sim |  | → diretoria_integrantes (set null) |  |  |
| `nome` | text | sim |  |  | identificação |  |
| `cargo` | text | sim |  |  | trabalhista |  |
| `email` | text | sim |  |  | identificação |  |
| `token` | uuid | não | `gen_random_uuid()` |  | **credencial (nunca exportar)** | Token do link pessoal de assinatura. |
| `certificado` | text | sim |  |  | identificação | Certificado de assinatura com nome, data, IP e hash. |
| `situacao` | text | não | `'pendente'::text` |  |  |  |
| `hash_documento` | text | sim |  |  |  |  |
| `codigo_hash` | text | sim |  |  | **credencial (nunca exportar)** | Hash do código de uso único enviado ao assinante. |
| `codigo_expira_em` | timestamp with time zone | sim |  |  |  |  |
| `codigo_tentativas` | integer | não | `0` |  |  |  |
| `enviado_em` | timestamp with time zone | sim |  |  |  |  |
| `visualizado_em` | timestamp with time zone | sim |  |  |  |  |
| `assinado_em` | timestamp with time zone | sim |  |  |  |  |
| `recusado_em` | timestamp with time zone | sim |  |  |  |  |
| `motivo_recusa` | text | sim |  |  | identificação |  |
| `ip` | text | sim |  |  | identificação |  |
| `user_agent` | text | sim |  |  | identificação |  |
| `enviado_por_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `canal` | text | não | `'email'::text` |  |  | Por onde o convite e o código de uso único foram entregues: email ou telegram. |
| `telegram_chat_id` | text | sim |  |  | identificação |  |
| `telegram_telefone` | text | sim |  |  | identificação |  |
| `documento_tipo` | text | sim |  |  |  | oficio \| cessao \| minuta \| rpa \| ferias \| oposicao \| filiacao — define de onde sai o conteúdo assinado (documento_id) e o que acontece ao assinar. ferias: documento_id = pessoal_ferias_gozo.id (aviso de férias assinado pelo funcionário). oposicao: documento_id = oposicao_opositor.id (carta de oposição assinada pelo trabalhador no portal). filiacao: documento_id = filiacao_solicitacoes.id (ficha de filiação assinada pelo trabalhador na página da ficha). |
| `documento_id` | uuid | sim |  |  |  |  |
| `ordem` | smallint | não | `1` |  |  | Ordem de assinatura. A cessão tem dois assinantes: cedente (1) e concessionário (2). |
| `papel` | text | sim |  |  |  | Papel do assinante no documento (ex.: cedente, concessionário, signatário). |
| `cpf` | text | sim |  |  | identificação | CPF do assinante (só dígitos), informado no envio. Na assinatura da minuta a pessoa digita o CPF e ele precisa bater. |
| `nome_declarado` | text | sim |  |  | identificação | Nome digitado pelo assinante ao assinar. |
| `cpf_conferido_em` | timestamp with time zone | sim |  |  |  |  |
| `rodada` | uuid | sim |  |  | nenhum | Envio do mesmo documento para vários assinantes ao mesmo tempo: os envelopes de um envio têm a mesma rodada. Nulo nos envios de um assinante só. |

Checks: `ck_doc_assinaturas_papel` `CHECK (((papel IS NULL) OR (papel = ANY (ARRAY['cedente'::text, 'concessionario'::text, 'assinante'::text, 'contratante'::text, 'contratada'::text, 'testemunha'::text, 'prestador'::text])))) NOT VALID`; `ck_doc_assinaturas_tipo` `CHECK (((documento_tipo IS NULL) OR (documento_tipo = ANY (ARRAY['oficio'::text, 'cessao'::text, 'minuta'::text, 'rpa'::text, 'ferias'::text, 'oposicao'::text, 'filiacao'::text])))) NOT VALID`; `oficios_assinaturas_canal_check` `CHECK ((canal = ANY (ARRAY['email'::text, 'telegram'::text])))`; `oficios_assinaturas_situacao_check` `CHECK ((situacao = ANY (ARRAY['pendente'::text, 'assinado'::text, 'recusado'::text, 'cancelado'::text])))`

Índices: `documento_assinaturas_rodada_idx`, `idx_doc_assinaturas_documento`, `idx_oficios_assinaturas_oficio`, `oficios_assinaturas_pkey`, `ux_oficios_assinaturas_certificado`, `ux_oficios_assinaturas_token`

## fa_documentos

Documentos institucionais da entidade (estatuto, regimentos, normas), migrados do FA Documentos do Bubble; os arquivos ficam nas versões. Usado na tela de documentos institucionais.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `documento_proteger` → `fa_documentos_proteger`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `codigo` | text | sim |  |  |  | Código da revisão vigente (documento controlado). |
| `documento` | text | sim |  |  |  | Nome do documento. |
| `emp_proprietaria_id` | uuid | não |  |  |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `modified_at` | timestamp with time zone | sim |  |  |  |  |
| `controlado` | boolean | não | `false` |  |  | Documento controlado: texto por partes, aprovação e revisões numeradas. Falso = arquivo comum (alvará, certidão, estatuto). |
| `tipo` | text | sim |  |  |  | Tipo do documento controlado: politica, manual, procedimento, instrucao, formulario ou especificacao_treinamento. |
| `situacao` | text | não | `'ativo'::text` |  |  | ativo; arquivado (comum, fora de uso); cancelado (controlado que nunca vigorou); obsoleto (controlado que saiu de vigor sem substituto). |
| `restrito` | boolean | não | `false` |  |  | Só abre para quem está em fa_documentos_acessos, para o autor e para quem aprova. |
| `visivel_perfil` | boolean | não | `false` |  |  | Aparece em Meu perfil › Documentos para todos com acesso ao painel. |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem criou o documento. |
| `baixa_em` | timestamp with time zone | sim |  |  |  |  |
| `baixa_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem arquivou, cancelou ou tornou obsoleto. |
| `baixa_motivo` | text | sim |  |  |  | Motivo do arquivamento, cancelamento ou obsolescência. |
| `norteador` | boolean | não | `false` |  |  | Procedimento com as regras da gestão documental, gerado da configuração. Um ativo por entidade. |
| `formulario_padrao` | text | sim |  |  |  | Chave do formulário padrão criado pelo sistema (ficha_presenca). Um de cada por entidade. |
| `exige_ciencia` | boolean | não | `false` |  |  | Pede a confirmação de leitura deste documento, além dos tipos marcados nas regras. |
| `treinamento_id` | uuid | sim |  |  |  | Treinamento de Pessoal de onde sai a especificação. |

Chaves estrangeiras compostas: `treinamento_id, emp_proprietaria_id` → pessoal_treinamentos

Únicas: `UNIQUE (bubble_id)`

Checks: `fa_documentos_norteador_check` `CHECK (((NOT norteador) OR (controlado AND (tipo = 'procedimento'::text))))`; `fa_documentos_situacao_check` `CHECK ((situacao = ANY (ARRAY['ativo'::text, 'arquivado'::text, 'cancelado'::text, 'obsoleto'::text])))`; `fa_documentos_tipo_check` `CHECK (((controlado AND (tipo IS NOT NULL) AND (tipo = ANY (ARRAY['politica'::text, 'manual'::text, 'procedimento'::text, 'instrucao'::text, 'formulario'::text, 'especificacao_treinamento'::text]))) OR ((NOT controlado) AND (tipo IS NULL))))`

Índices: `fa_documentos_bubble_id_key`, `fa_documentos_formulario_padrao_uidx`, `fa_documentos_id_emp_uidx`, `fa_documentos_norteador_uidx`, `fa_documentos_pkey`, `fa_documentos_treinamento_uidx`

## fa_documentos_acessos

Pessoas e departamentos que abrem um documento restrito.

- **LGPD:** identificação · titulares: funcionarios,diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `documento_id` | uuid | não |  |  |  |  |
| `usuario_id` | uuid | sim |  | → usuarios (**cascade**) | identificação | Pessoa autorizada. |
| `departamento_id` | uuid | sim |  |  |  |  |
| `criado_por` | uuid | sim |  | → usuarios (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `departamento_id, emp_proprietaria_id` → empresa_departamentos; `documento_id, emp_proprietaria_id` → fa_documentos

Checks: `fa_documentos_acessos_alvo_check` `CHECK ((num_nonnulls(usuario_id, departamento_id) = 1))`

Índices: `fa_documentos_acessos_depto_uidx`, `fa_documentos_acessos_pkey`, `fa_documentos_acessos_usuario_uidx`

## fa_documentos_ajustes

Gestão documental da entidade: documentos controlados ligados e quem ocupa hoje o cargo máximo e a alternância.

- **LGPD:** identificação · titulares: diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `controle_ativo` | boolean | não | `false` |  |  |  |
| `aprovador_maximo_id` | uuid | sim |  | → usuarios (set null) | identificação | Pessoa que ocupa hoje o cargo máximo. |
| `aprovador_alternativo_id` | uuid | sim |  | → usuarios (set null) | identificação | Decide quando o autor é o cargo máximo. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Únicas: `UNIQUE (emp_proprietaria_id)`

Índices: `fa_documentos_ajustes_emp_proprietaria_id_key`, `fa_documentos_ajustes_pkey`

## fa_documentos_aprovacoes

Decisões sobre as revisões (aprovada ou devolvida); só recebe acréscimo.

- **LGPD:** identificação · titulares: funcionarios,diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `so_acrescimo` → `fa_documentos_so_acrescimo`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `versao_id` | uuid | não |  |  |  |  |
| `usuario_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem decidiu. |
| `em_nome_de` | uuid | sim |  | → usuarios (set null) | identificação | Titular substituído, quando quem decidiu foi o substituto. |
| `papel` | text | não |  |  |  | coordenador, maximo (cargo máximo) ou alternativo. |
| `decisao` | text | não |  |  |  |  |
| `motivo` | text | sim |  |  |  |  |
| `hash_conteudo` | text | não |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `lote` | uuid | sim |  |  |  | Aprovações dadas no mesmo clique (só mudança mecânica). A decisão continua uma por documento. |

Chaves estrangeiras compostas: `versao_id, emp_proprietaria_id` → fa_documentos_versao

Checks: `fa_documentos_aprovacoes_decisao_check` `CHECK ((decisao = ANY (ARRAY['aprovada'::text, 'devolvida'::text])))`; `fa_documentos_aprovacoes_motivo_check` `CHECK (((decisao = 'aprovada'::text) OR (btrim(COALESCE(motivo, ''::text)) <> ''::text)))`; `fa_documentos_aprovacoes_papel_check` `CHECK ((papel = ANY (ARRAY['coordenador'::text, 'maximo'::text, 'alternativo'::text])))`

Índices: `fa_documentos_aprovacoes_pkey`, `fa_documentos_aprovacoes_versao_idx`

## fa_documentos_assinaturas

Assinatura eletrônica do cargo máximo em nome da entidade, por revisão; só recebe acréscimo.

- **LGPD:** identificação · titulares: diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `so_acrescimo` → `fa_documentos_so_acrescimo`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `versao_id` | uuid | não |  |  |  |  |
| `usuario_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem assinou. |
| `em_nome_de` | uuid | sim |  | → usuarios (set null) | identificação | Titular substituído, quando quem assinou foi o substituto. |
| `cargo` | text | não |  |  |  | Cargo com que assinou, como nas regras da revisão. |
| `hash_conteudo` | text | não |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `versao_id, emp_proprietaria_id` → fa_documentos_versao

Únicas: `UNIQUE (versao_id)`

Índices: `fa_documentos_assinaturas_pkey`, `fa_documentos_assinaturas_versao_uk`

## fa_documentos_autores

Quem mexeu em cada revisão controlada; nenhum deles a aprova. Só recebe acréscimo.

- **LGPD:** identificação · titulares: funcionarios,diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `so_acrescimo` → `fa_documentos_so_acrescimo`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `versao_id` | uuid | não |  |  |  |  |
| `usuario_id` | uuid | sim |  | → usuarios (set null) | identificação | Autor. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `versao_id, emp_proprietaria_id` → fa_documentos_versao

Índices: `fa_documentos_autores_pkey`, `fa_documentos_autores_versao_idx`

## fa_documentos_cadeia_itens

Andamento da revisão em cadeia em cada documento.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `cadeia_id` | uuid | não |  |  |  |  |
| `documento_id` | uuid | não |  |  |  |  |
| `versao_id` | uuid | sim |  |  |  | Rascunho criado ou reaproveitado. |
| `estado` | text | não | `'pendente'::text` |  |  |  |
| `tentativas` | integer | não | `0` |  |  |  |
| `proxima_em` | timestamp with time zone | sim |  |  |  |  |
| `reserva` | uuid | sim |  |  |  | Identifica quem está processando; vence em reservado_ate. |
| `reservado_ate` | timestamp with time zone | sim |  |  |  |  |
| `rascunho_em` | timestamp with time zone | sim |  |  |  | Quando a parte mecânica ficou pronta; preenchido, ela não se repete. |
| `partes_novas` | text[] | não | `'{}'::text[]` |  |  | Partes que entraram nas regras e cujo texto a IA sugere. |
| `partes_mantidas` | text[] | não | `'{}'::text[]` |  |  | Partes que saíram das regras, mas têm texto de uma pessoa. |
| `aviso` | text | sim |  |  |  | O que a pessoa precisa resolver no rascunho. |
| `erro` | text | sim |  |  |  | Por que a última tentativa falhou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `cadeia_id, emp_proprietaria_id` → fa_documentos_cadeias; `documento_id, emp_proprietaria_id` → fa_documentos; `versao_id, emp_proprietaria_id` → fa_documentos_versao

Únicas: `UNIQUE (cadeia_id, documento_id)`

Checks: `fa_documentos_cadeia_itens_estado_check` `CHECK ((estado = ANY (ARRAY['pendente'::text, 'pronto'::text, 'nao_atingido'::text, 'atencao'::text, 'encerrado'::text])))`

Índices: `fa_documentos_cadeia_itens_documento_idx`, `fa_documentos_cadeia_itens_fila_idx`, `fa_documentos_cadeia_itens_pkey`, `fa_documentos_cadeia_itens_uk`, `fa_documentos_cadeia_itens_versao_idx`

## fa_documentos_cadeias

Revisão em cadeia: uma por mudança das regras dos documentos.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `config_id` | uuid | não |  |  |  |  |
| `norteador_versao_id` | uuid | não |  |  |  |  |
| `situacao` | text | não | `'aberta'::text` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `encerrada_em` | timestamp with time zone | sim |  |  |  |  |

Chaves estrangeiras compostas: `config_id, emp_proprietaria_id` → fa_documentos_config; `norteador_versao_id, emp_proprietaria_id` → fa_documentos_versao

Checks: `fa_documentos_cadeias_situacao_check` `CHECK ((situacao = ANY (ARRAY['aberta'::text, 'concluida'::text, 'encerrada'::text])))`

Índices: `fa_documentos_cadeias_aberta_uidx`, `fa_documentos_cadeias_id_emp_uidx`, `fa_documentos_cadeias_pkey`

## fa_documentos_categorias

Categorias dos documentos institucionais, migradas do Bubble.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `nome` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  |  |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `modified_at` | timestamp with time zone | sim |  |  |  |  |
| `guarda` | text | sim |  |  |  | Prazo de guarda do arquivo fora de uso: prazo, permanente ou vazio (não definido, nunca vence). |
| `guarda_meses` | integer | sim |  |  |  | Meses de guarda, contados do fim do uso. |

Únicas: `UNIQUE (bubble_id)`

Checks: `fa_documentos_categorias_guarda_check` `CHECK ((((guarda IS NULL) AND (guarda_meses IS NULL)) OR ((guarda = 'permanente'::text) AND (guarda_meses IS NULL)) OR ((guarda = 'prazo'::text) AND (guarda_meses IS NOT NULL) AND ((guarda_meses >= 1) AND (guarda_meses <= 1200)))))`

Índices: `fa_documentos_categorias_bubble_id_key`, `fa_documentos_categorias_pkey`

## fa_documentos_categorias_junction

Ligação muitos-para-muitos entre documentos institucionais e categorias.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation_pai`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `documento_id` | uuid | não |  | → fa_documentos (**cascade**) |  |  |
| 🔑 `categoria_id` | uuid | não |  | → fa_documentos_categorias (**cascade**) |  |  |

Índices: `fa_documentos_categorias_junction_pkey`

## fa_documentos_ciencias

Ciência de leitura: quem confirmou ter lido cada revisão. Só recebe acréscimo.

- **LGPD:** identificação · titulares: usuarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `so_acrescimo` → `fa_documentos_so_acrescimo`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `versao_id` | uuid | não |  |  |  |  |
| `usuario_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem leu. |
| `hash_conteudo` | text | não |  |  |  | Resumo do texto lido, para comprovar qual era. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `versao_id, emp_proprietaria_id` → fa_documentos_versao

Únicas: `UNIQUE (versao_id, usuario_id)`

Índices: `fa_documentos_ciencias_pkey`, `fa_documentos_ciencias_uk`, `fa_documentos_ciencias_usuario_idx`

## fa_documentos_citacoes

Em que cada parte da revisão se apoia. Congela com a revisão.

- **LGPD:** identificação · titulares: usuarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `citacoes_congelar` → `fa_documentos_citacoes_congelar`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `versao_id` | uuid | não |  |  |  |  |
| `parte_chave` | text | não |  |  |  |  |
| `tipo` | text | não |  |  |  |  |
| `rotulo` | text | não |  |  |  | Nome da fonte e o ponto citado, como estavam quando a referência entrou. Da deliberação, só o número e a data da ata. |
| `fonte_versao_id` | uuid | sim |  |  |  |  |
| `acordo_id` | uuid | sim |  |  |  |  |
| `deliberacao_id` | uuid | sim |  |  |  |  |
| `incluido_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem salvou a parte com a referência; na lei ou norma, quem a conferiu. |
| `created_at` | timestamp with time zone | não | `clock_timestamp()` |  |  |  |
| `trecho` | text | sim |  |  |  | Qual trecho da fonte foi citado (página, cláusula, parte ou deliberação). |
| `marca` | text | sim |  |  |  | Resumo do texto do trecho quando foi citado, para perceber que mudou. |

Chaves estrangeiras compostas: `acordo_id, emp_proprietaria_id` → acordo_coletivo; `deliberacao_id, emp_proprietaria_id` → reuniao_deliberacao; `fonte_versao_id, emp_proprietaria_id` → fa_documentos_versao; `versao_id, parte_chave` → fa_documentos_partes; `versao_id, emp_proprietaria_id` → fa_documentos_versao

Únicas: `UNIQUE (versao_id, parte_chave, rotulo)`

Checks: `fa_documentos_citacoes_tipo_check` `CHECK ((tipo = ANY (ARRAY['estatuto'::text, 'regimento'::text, 'outro'::text, 'acordo'::text, 'deliberacao'::text, 'controlado'::text, 'lei'::text])))`

Índices: `fa_documentos_citacoes_acordo_idx`, `fa_documentos_citacoes_deliberacao_idx`, `fa_documentos_citacoes_fonte_idx`, `fa_documentos_citacoes_pkey`, `fa_documentos_citacoes_rotulo_uk`

## fa_documentos_codigos

Códigos já usados por cada documento, inclusive antigos; nunca reaproveitados.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`, `so_acrescimo` → `fa_documentos_so_acrescimo`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `documento_id` | uuid | não |  |  |  |  |
| `codigo` | text | não |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `documento_id, emp_proprietaria_id` → fa_documentos

Índices: `fa_documentos_codigos_codigo_uidx`, `fa_documentos_codigos_pkey`

## fa_documentos_config

Regras da gestão documental da entidade, por versão.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `config_proteger` → `fa_documentos_config_proteger`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `numero` | integer | não |  |  |  |  |
| `situacao` | text | não | `'rascunho'::text` |  |  |  |
| `regras` | jsonb | não | `'{}'::jsonb` |  |  | Siglas, código, partes, quem elabora e aprova, prazos e assinatura. Congeladas ao sair do rascunho. Não guarda pessoas. |
| `criado_por` | uuid | sim |  | → usuarios (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `motivo` | text | sim |  |  |  | Motivo da mudança das regras; vira o motivo da revisão do procedimento. |
| `modelo` | integer | sim |  |  |  | Versão do modelo de texto que gerou o procedimento. |

Únicas: `UNIQUE (emp_proprietaria_id, numero)`

Checks: `fa_documentos_config_situacao_check` `CHECK ((situacao = ANY (ARRAY['rascunho'::text, 'em_aprovacao'::text, 'vigente'::text, 'substituida'::text, 'descartada'::text])))`

Índices: `fa_documentos_config_aberta_uidx`, `fa_documentos_config_id_emp_uidx`, `fa_documentos_config_numero_uk`, `fa_documentos_config_pkey`, `fa_documentos_config_vigente_uidx`

## fa_documentos_contadores

Último número usado em cada sequência de códigos.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `serie` | text | não |  |  |  |  |
| `ultimo` | integer | não | `0` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (emp_proprietaria_id, serie)`

Índices: `fa_documentos_contadores_pkey`, `fa_documentos_contadores_serie_uk`

## fa_documentos_descarte_itens

O que cada termo eliminou, com o prazo aplicado.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `termo_proteger` → `fa_documentos_descarte_proteger`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `descarte_id` | uuid | não |  |  |  |  |
| `documento_id` | uuid | não |  |  |  |  |
| `versao_id` | uuid | não |  |  |  |  |
| `titulo` | text | não |  |  |  |  |
| `versao` | text | sim |  |  |  |  |
| `categorias` | text | não |  |  |  |  |
| `prazo_meses` | integer | não |  |  |  |  |
| `fim_em` | date | não |  |  |  | Fim do uso, de onde o prazo conta. |
| `venceu_em` | date | não |  |  |  |  |
| `arquivo_url` | text | não |  |  |  |  |
| `apagado_em` | timestamp with time zone | sim |  |  |  | Quando o arquivo saiu do armazenamento; vazio = falta apagar. |

Chaves estrangeiras compostas: `descarte_id, emp_proprietaria_id` → fa_documentos_descartes; `documento_id, emp_proprietaria_id` → fa_documentos; `versao_id, emp_proprietaria_id` → fa_documentos_versao

Únicas: `UNIQUE (versao_id)`

Índices: `fa_documentos_descarte_itens_descarte_idx`, `fa_documentos_descarte_itens_pendentes_idx`, `fa_documentos_descarte_itens_pkey`, `fa_documentos_descarte_itens_versao_key`

## fa_documentos_descartes

Termos de descarte: quem autorizou eliminar arquivos com o prazo de guarda vencido. Não se altera nem se apaga.

- **LGPD:** identificação · titulares: usuarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `termo_proteger` → `fa_documentos_descarte_proteger`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `numero` | integer | não |  |  |  |  |
| `motivo` | text | não |  |  |  |  |
| `autorizado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem autorizou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (emp_proprietaria_id, numero)`

Índices: `fa_documentos_descartes_id_emp_uidx`, `fa_documentos_descartes_numero_key`, `fa_documentos_descartes_pkey`

## fa_documentos_eventos

Histórico de cada documento; só recebe acréscimo.

- **LGPD:** identificação · titulares: funcionarios,diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `so_acrescimo` → `fa_documentos_so_acrescimo`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `documento_id` | uuid | não |  |  |  |  |
| `versao_id` | uuid | sim |  |  |  |  |
| `tipo` | text | não |  |  |  |  |
| `detalhe` | text | sim |  |  |  |  |
| `usuario_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem fez; vazio quando foi o sistema. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `documento_id, emp_proprietaria_id` → fa_documentos

Índices: `fa_documentos_eventos_documento_idx`, `fa_documentos_eventos_pkey`

## fa_documentos_fonte_paginas

Texto lido do PDF de uma versão, por página, para a Base de informações. Só é usado depois de conferido.

- **LGPD:** identificação · titulares: usuarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `versao_id` | uuid | não |  |  |  |  |
| `pagina` | integer | não |  |  |  |  |
| `texto` | text | sim |  |  | identificação | Texto da página. Vazio (nulo) = ainda não lida; pode citar pessoas que o documento cita. |
| `lida_por_ia` | boolean | não | `false` |  |  | Página escaneada, lida pela IA. |
| `conferida_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem conferiu o texto com o PDF. |
| `conferida_em` | timestamp with time zone | sim |  |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `versao_id, emp_proprietaria_id` → fa_documentos_versao

Únicas: `UNIQUE (versao_id, pagina)`

Checks: `fa_documentos_fonte_paginas_conferida_check` `CHECK (((conferida_em IS NULL) OR (texto IS NOT NULL)))`

Índices: `fa_documentos_fonte_paginas_pkey`, `fa_documentos_fonte_paginas_uk`

## fa_documentos_fontes

Base de informações: documentos, acordos e deliberações que a gestão escolheu para o assistente de redação consultar. Só a ligação, sem cópia.

- **LGPD:** identificação · titulares: usuarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `tipo` | text | não |  |  |  |  |
| `documento_id` | uuid | sim |  |  |  |  |
| `acordo_id` | uuid | sim |  |  |  |  |
| `deliberacao_id` | uuid | sim |  |  |  |  |
| `incluido_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem incluiu na Base. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `acordo_id, emp_proprietaria_id` → acordo_coletivo; `deliberacao_id, emp_proprietaria_id` → reuniao_deliberacao; `documento_id, emp_proprietaria_id` → fa_documentos

Únicas: `UNIQUE (acordo_id)`; `UNIQUE (deliberacao_id)`; `UNIQUE (documento_id)`

Checks: `fa_documentos_fontes_tipo_check` `CHECK ((((tipo = ANY (ARRAY['estatuto'::text, 'regimento'::text, 'outro'::text])) AND (documento_id IS NOT NULL) AND (acordo_id IS NULL) AND (deliberacao_id IS NULL)) OR ((tipo = 'acordo'::text) AND (acordo_id IS NOT NULL) AND (documento_id IS NULL) AND (deliberacao_id IS NULL)) OR ((tipo = 'deliberacao'::text) AND (deliberacao_id IS NOT NULL) AND (documento_id IS NULL) AND (acordo_id IS NULL))))`

Índices: `fa_documentos_fontes_acordo_uk`, `fa_documentos_fontes_deliberacao_uk`, `fa_documentos_fontes_documento_uk`, `fa_documentos_fontes_emp_idx`, `fa_documentos_fontes_pkey`

## fa_documentos_fontes_conferidas

Mudança de fonte que uma pessoa conferiu e que não altera o documento.

- **LGPD:** identificação · titulares: usuarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `documento_id` | uuid | não |  |  |  |  |
| `trecho` | text | não |  |  |  |  |
| `estado` | text | não |  |  |  | Como a fonte estava quando foi conferida; se mudar de novo, o aviso volta. |
| `usuario_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem conferiu. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `documento_id, emp_proprietaria_id` → fa_documentos

Únicas: `UNIQUE (documento_id, trecho, estado)`

Índices: `fa_documentos_fontes_conferidas_pkey`, `fa_documentos_fontes_conferidas_uk`

## fa_documentos_leitura_avisos

Avisos da confirmação de leitura: pedido, cobrança e lembrete de atraso enviados a cada pessoa. Só recebe acréscimo.

- **LGPD:** identificação · titulares: usuarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `so_acrescimo` → `fa_documentos_leitura_avisos_proteger`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `versao_id` | uuid | não |  |  |  | Revisão em vigor quando o aviso saiu. |
| `leitura_id` | uuid | não |  |  |  | Revisão cuja leitura vale (a mesma quando só o código muda). |
| `usuario_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem foi avisado. |
| `tipo` | text | não |  |  |  |  |
| `prazo` | date | sim |  |  |  | Até quando a pessoa devia ler; gravado no pedido. |
| `enviado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem cobrou (vazio = o sistema). |
| `dia` | date | não | `((now() AT TIME ZONE 'America/Sao_Paulo'::text))::date` |  |  | Dia do aviso (horário de Brasília); limita cobrança e lembrete a um por dia. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `leitura_id, emp_proprietaria_id` → fa_documentos_versao; `versao_id, emp_proprietaria_id` → fa_documentos_versao

Checks: `fa_documentos_leitura_avisos_tipo_check` `CHECK ((tipo = ANY (ARRAY['pedido'::text, 'cobranca'::text, 'atraso'::text])))`

Índices: `fa_documentos_leitura_avisos_dia_uidx`, `fa_documentos_leitura_avisos_pedido_uidx`, `fa_documentos_leitura_avisos_pkey`, `fa_documentos_leitura_avisos_usuario_idx`, `fa_documentos_leitura_avisos_versao_idx`

## fa_documentos_lote_itens

PDFs do envio em lote, com a sugestão a conferir.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `lote_id` | uuid | não |  |  |  |  |
| `ordem` | integer | não |  |  |  |  |
| `nome_arquivo` | text | não |  |  |  | Nome do arquivo enviado (texto livre). |
| `caminho` | text | não |  |  |  | Onde o PDF espera no armazenamento. |
| `situacao` | text | não | `'esperando'::text` |  |  | esperando, lendo, pronto, incluindo, incluido ou retirado. |
| `reservado_em` | timestamp with time zone | sim |  |  |  | Quando a leitura ou a inclusão começou, para retomar a que parou. |
| `sugestao` | jsonb | sim |  |  |  | Título, categorias, vigência e tipo que o arquivo parece ter. Apagada quando o arquivo é incluído. |
| `aviso` | text | sim |  |  |  |  |
| `documento_id` | uuid | sim |  | → fa_documentos (set null) |  | Documento criado (ou que recebeu a versão). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `lote_id, emp_proprietaria_id` → fa_documentos_lotes

Checks: `fa_documentos_lote_itens_situacao_check` `CHECK ((situacao = ANY (ARRAY['esperando'::text, 'lendo'::text, 'pronto'::text, 'incluindo'::text, 'incluido'::text, 'retirado'::text])))`

Índices: `fa_documentos_lote_itens_caminho_uidx`, `fa_documentos_lote_itens_lote_idx`, `fa_documentos_lote_itens_pkey`

## fa_documentos_lotes

Envio de vários PDFs de uma vez, até a pessoa conferir. Sai sozinho depois de 30 dias.

- **LGPD:** identificação · titulares: usuarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `criado_por` | uuid | não |  | → usuarios (**cascade**) | identificação | Quem enviou; só essa pessoa vê o envio. |
| `com_ia` | boolean | não | `true` |  |  | A pessoa pediu a sugestão da IA para título, categoria e vigência. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `fa_documentos_lotes_autor_idx`, `fa_documentos_lotes_id_emp_uidx`, `fa_documentos_lotes_pkey`

## fa_documentos_partes

Texto das revisões dos documentos controlados, por parte (Objetivo, Abrangência…).

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `conteudo_congelado` → `fa_documentos_conteudo_congelado`, `parte_autor` → `fa_documentos_partes_autor`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `versao_id` | uuid | não |  |  |  |  |
| `chave` | text | não |  |  |  |  |
| `titulo` | text | não |  |  |  |  |
| `ordem` | integer | não |  |  |  |  |
| `texto` | text | sim |  |  |  | Texto formatado (lib/oficio-formatacao.ts). |
| `omitida` | boolean | não | `false` |  |  |  |
| `origem` | text | não | `'pessoa'::text` |  |  | pessoa, ia ou sistema. |
| `atualizado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem escreveu por último. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |
| `travada` | boolean | não | `false` |  |  | Texto gerado das regras: só muda quando as regras mudam. |

Chaves estrangeiras compostas: `versao_id, emp_proprietaria_id` → fa_documentos_versao

Únicas: `UNIQUE (versao_id, chave)`

Checks: `fa_documentos_partes_origem_check` `CHECK ((origem = ANY (ARRAY['pessoa'::text, 'ia'::text, 'sistema'::text])))`

Índices: `fa_documentos_partes_chave_uk`, `fa_documentos_partes_pkey`

## fa_documentos_substitutos

Substituto de quem aprova documentos, por período.

- **LGPD:** identificação · titulares: funcionarios,diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `titular_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Quem aprova. |
| `substituto_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Quem decide no período. |
| `inicio` | date | não |  |  |  |  |
| `fim` | date | não |  |  |  |  |
| `criado_por` | uuid | sim |  | → usuarios (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `fa_documentos_substitutos_periodo_check` `CHECK ((fim >= inicio))`; `fa_documentos_substitutos_pessoas_check` `CHECK ((titular_id <> substituto_id))`

Índices: `fa_documentos_substitutos_pkey`, `fa_documentos_substitutos_titular_idx`

## fa_documentos_versao

Versões (arquivos) dos documentos comuns e revisões dos controlados. Uma vigente por documento.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `config_acompanha` → `fa_documentos_config_acompanha`, `set_emp_from_jwt` → `set_emp_from_jwt`, `versao_apos_apagar` → `fa_documentos_versao_apos_apagar`, `versao_descartada` → `fa_documentos_versao_descartada`, `versao_preparar` → `fa_documentos_versao_preparar`, `versao_proteger` → `fa_documentos_versao_proteger`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `nome` | text | sim |  |  |  |  |
| `codigo` | text | sim |  |  |  |  |
| `arquivo_url` | text | sim |  |  |  | Caminho no bucket documentos ou URL externa legada. |
| `vigencia_inicio` | date | sim |  |  |  |  |
| `vigencia_termino` | date | sim |  |  |  |  |
| `sem_vigencia` | boolean | sim | `false` |  |  |  |
| `documento_id` | uuid | não |  |  |  | Documento da versão (fa_documentos.id). |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `documento_raw` | text | sim |  |  |  | bubble_id do documento; mantido em sintonia com documento_id para o código anterior. |
| `modified_at` | timestamp with time zone | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | não |  |  |  |  |
| `situacao` | text | não |  |  |  | rascunho, em_aprovacao, aguardando_assinatura, programada (começa a valer depois), vigente, substituida, retirada (comum, fora de uso) ou descartada. |
| `titulo` | text | sim |  |  |  | Título aprovado nesta revisão (controlado). |
| `revisao` | integer | sim |  |  |  | Número da revisão (controlado), a partir de 0. |
| `motivo` | text | sim |  |  |  | Motivo da revisão (controlado). |
| `config_id` | uuid | sim |  |  |  | Regras (fa_documentos_config) seguidas por esta revisão. |
| `norteador_versao_id` | uuid | sim |  |  |  | Revisão do procedimento norteador seguida por esta revisão. |
| `elaborado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem elaborou a revisão. |
| `enviado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem enviou para aprovação. |
| `enviado_em` | timestamp with time zone | sim |  |  |  |  |
| `vigente_desde` | timestamp with time zone | sim |  |  |  |  |
| `encerrada_em` | timestamp with time zone | sim |  |  |  |  |
| `hash_conteudo` | text | sim |  |  |  | Resumo SHA-256 do conteúdo enviado e aprovado. |
| `numero` | integer | sim |  |  |  | Número sequencial usado no código, sem siglas nem zeros. Vazio quando o código veio de fora. |
| `leitura_versao_id` | uuid | sim |  |  |  | Revisão cuja leitura vale para esta: a própria ou, se só o código mudou, a anterior com o mesmo texto. |
| `descarte_id` | uuid | sim |  |  |  | Termo que eliminou o arquivo desta versão. O registro da versão fica. |

Chaves estrangeiras compostas: `config_id, emp_proprietaria_id` → fa_documentos_config; `descarte_id, emp_proprietaria_id` → fa_documentos_descartes; `documento_id, emp_proprietaria_id` → fa_documentos; `leitura_versao_id, emp_proprietaria_id` → fa_documentos_versao; `norteador_versao_id, emp_proprietaria_id` → fa_documentos_versao

Únicas: `UNIQUE (bubble_id)`

Checks: `fa_documentos_versao_situacao_check` `CHECK ((situacao = ANY (ARRAY['rascunho'::text, 'em_aprovacao'::text, 'aguardando_assinatura'::text, 'programada'::text, 'vigente'::text, 'substituida'::text, 'retirada'::text, 'descartada'::text])))`

Índices: `fa_documentos_versao_aberta_uidx`, `fa_documentos_versao_bubble_id_key`, `fa_documentos_versao_documento_idx`, `fa_documentos_versao_id_emp_uidx`, `fa_documentos_versao_pkey`, `fa_documentos_versao_revisao_uidx`, `fa_documentos_versao_situacao_idx`, `fa_documentos_versao_vigente_uidx`

## fa_documentos_versao_departamentos

Departamentos abrangidos por cada revisão; definem quem aprova.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `conteudo_congelado` → `fa_documentos_conteudo_congelado`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `versao_id` | uuid | não |  |  |  |  |
| `departamento_id` | uuid | não |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `departamento_id, emp_proprietaria_id` → empresa_departamentos; `versao_id, emp_proprietaria_id` → fa_documentos_versao

Únicas: `UNIQUE (versao_id, departamento_id)`

Índices: `fa_documentos_versao_departamentos_pkey`, `fa_documentos_versao_departamentos_uk`
