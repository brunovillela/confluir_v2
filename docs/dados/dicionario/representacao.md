<!-- GERADO por scripts/gerar-dicionario.mjs a partir do banco. Não editar à mão: mude o comentário no banco (migração) e rode `npm run db:dicionario`. -->

# Representação, acordos e negociações

75 tabelas. Diagrama: [er/representacao.md](../er/representacao.md).

| Tabela | Dado pessoal | Descrição |
|---|---|---|
| [acordo_clausulas](#acordo_clausulas) | — | Cada cláusula de um acordo ou convenção coletiva, separada do texto integral pela IA ou à mão em Representação > Acordos. Base da busca por … |
| [acordo_coletivo](#acordo_coletivo) | — | Acordo coletivo (ACT) ou convenção (CCT) cadastrado em Representação > Acordos, com vigência, PDF e texto integral extraído. Também guarda d… |
| [acordo_comparacao_pares](#acordo_comparacao_pares) | — | Par de cláusulas (acordo A x acordo B) de uma comparação de ACTs, com situação (igual, alterada, nova, suprimida), resumo da mudança e avali… |
| [acordo_comparacoes](#acordo_comparacoes) | — | Comparação entre dois acordos coletivos criada no Comparador de ACTs; os pares de cláusulas ficam em acordo_comparacao_pares. |
| [acordo_fontes](#acordo_fontes) | — | Junção acordo coletivo x fonte pagadora (empresa) abrangida pelo acordo. |
| [agenda](#agenda) | identificação, **sensível: sindical** | Compromisso da agenda institucional (reunião, assembleia, evento, compromisso avulso), gravado pela tela Ferramentas > Agendas ou gerado por… |
| [agenda_representantes](#agenda_representantes) | identificação | Participantes (usuários representantes) de um compromisso da agenda. Tabela vazia; não veio dado na migração do Bubble e o código não a usa. |
| [ato_eventos](#ato_eventos) | identificação | Atos e mobilizações sindicais (nome, cidade, fotos, período). Sem uso encontrado no código (possível legado do Bubble), tabela vazia. |
| [ato_eventos_participantes](#ato_eventos_participantes) | **sensível: sindical** | Junção ato x usuário participante. Sem uso encontrado no código (possível legado do Bubble), tabela vazia. |
| [congresso_anexos](#congresso_anexos) | **sensível: sindical** | Foto ou PDF da folha em papel do congresso (lista de presença da sessão, folha de assinaturas da moção numa versão, boletim da urna, relatór… |
| [congresso_apontamentos](#congresso_apontamentos) | identificação | Anotações e emendas (acréscimo, supressão, alteração) e dissensos registrados pela relatoria de cada grupo. Só inserção; retirar marca retir… |
| [congresso_apreciacoes](#congresso_apreciacoes) | identificação | Votação de uma proposta no grupo (a favor, contra, abstenção) e a classificação pela regra do regimento. |
| [congresso_certificados](#congresso_certificados) | **sensível: sindical** | Certificados de participação: código conferível em /verificar, nome, condição (papel) e frequência no momento da emissão. Revogar não apaga. |
| [congresso_chapa_membros](#congresso_chapa_membros) | **sensível: sindical** | Quem compõe cada chapa: participante, base, titular ou suplente, ordem e se foi eleito. |
| [congresso_chapas](#congresso_chapas) | **sensível: sindical** | Chapas inscritas na eleição da delegação para a etapa seguinte, com horário de inscrição, situação (homologada, impugnada, retirada), votos … |
| [congresso_config_versoes](#congresso_config_versoes) | — | Histórico da configuração de cada congresso (só inserção): quem mudou, por quê e, depois da aprovação do regimento, a deliberação que autori… |
| [congresso_crachas](#congresso_crachas) | **sensível: sindical** | Vias do crachá de cada participante. Só a via ativa vale; segunda via invalida a anterior. O QR leva um código cujo hash fica aqui. |
| [congresso_criancas](#congresso_criancas) | identificação, **sensível: saúde** | Creche do congresso: crianças dos participantes, idade, cuidados (alergia, medicação) e quem pode buscar. |
| [congresso_cronograma_marcos](#congresso_cronograma_marcos) | — | Marcos do cronograma que vêm das datas do congresso (chave do ajuste ou do evento), para acompanhar mudanças de data. |
| [congresso_eixos](#congresso_eixos) | — | Eixos temáticos do congresso. |
| [congresso_eleicao_votantes](#congresso_eleicao_votantes) | **sensível: sindical** | Quem já votou em cada eleição (não em quem votou): impede votar duas vezes, em qualquer urna, e confere as cédulas da urna. |
| [congresso_eleicoes](#congresso_eleicoes) | — | Eleições do congresso além da delegação da Fase 6 (direção, conselho fiscal, delegação por segmento…): vagas, chapa ou candidatura individua… |
| [congresso_falas](#congresso_falas) | identificação | Fila de fala da plenária: quem se inscreveu, tipo (fala, a favor, contra, questão de ordem, esclarecimento, encaminhamento, declaração de vo… |
| [congresso_fiscais](#congresso_fiscais) | **sensível: sindical** | Fiscais indicados por cada chapa, para a eleição toda ou para uma urna. |
| [congresso_grupo_funcoes](#congresso_grupo_funcoes) | **sensível: sindical** | Coordenação e relatoria de cada grupo de trabalho, eleitas no grupo ou indicadas pela comissão. |
| [congresso_grupos](#congresso_grupos) | — | Grupos de trabalho (GT) do congresso, com eixo e vagas. |
| [congresso_logistica](#congresso_logistica) | identificação | O que cada participante do congresso precisa de hospedagem e transporte (datas, cidade de origem, quarto individual ou coletivo, alimentação… |
| [congresso_mesa_membros](#congresso_mesa_membros) | **sensível: sindical** | Quem compõe a mesa diretora, com o cargo; saída e substituição registradas. |
| [congresso_mesas](#congresso_mesas) | — | Composição da mesa diretora do congresso (sessão nula) ou de uma sessão: forma (indicada, eleita, referendada, aclamada), situação e a decis… |
| [congresso_mocao_assinaturas](#congresso_mocao_assinaturas) | **sensível: sindical** | Assinaturas de moções: participante, versão e hash do texto lido, papel e base naquele instante, meio (link pessoal, estação da mesa, papel)… |
| [congresso_mocao_eventos](#congresso_mocao_eventos) | identificação | Trilha da moção (criação, nova versão, assinatura retirada, protocolo, habilitação, resultado). Só inserção. |
| [congresso_mocoes](#congresso_mocoes) | **sensível: sindical** | Moções do congresso: texto com versão e hash, base de origem, proponente, código público do QR, situação e o limiar de assinaturas calculado… |
| [congresso_orcamento](#congresso_orcamento) | — | Linhas do orçamento do congresso por categoria, com o valor previsto e se entram no rateio entre as entidades. |
| [congresso_papeis](#congresso_papeis) | — | Papéis do congresso (delegado, nato, suplente, observador, convidado…) com a matriz de direitos em jsonb (voz, voto, assinar moção, candidat… |
| [congresso_participante_historico](#congresso_participante_historico) | **sensível: sindical** | Trilha de cada participante (só inserção): inscrição, troca de papel ou base, lista de espera, cancelamento. |
| [congresso_participantes](#congresso_participantes) | identificação, **sensível: sindical** | Pessoas do congresso: delegados, natos, suplentes, observadores, convidados. Podem ser filiados ou não. A participação revela atuação sindic… |
| [congresso_pesquisa_participacoes](#congresso_pesquisa_participacoes) | identificação | Quem já respondeu à pesquisa de avaliação do congresso, separado da resposta, para cada pessoa responder uma vez. |
| [congresso_pesquisa_perguntas](#congresso_pesquisa_perguntas) | — | Perguntas da pesquisa de avaliação de cada edição do congresso: texto, tipo (nota de 1 a 5, escolha, sim/não, texto livre), opções e ordem. |
| [congresso_pesquisa_respostas](#congresso_pesquisa_respostas) | identificação | Respostas da pesquisa de avaliação do congresso, sem pessoa e sem hora; a tabela não passa pela auditoria (mesmo desenho do voto secreto, AD… |
| [congresso_plenaria_estado](#congresso_plenaria_estado) | — | Estado da mesa da plenária: sessão em curso, inscrições abertas, assunto em debate e início da rodada de inscrições. |
| [congresso_poderes_casos](#congresso_poderes_casos) | **sensível: sindical** | Casos da comissão de verificação de poderes: impugnação de credencial, recurso contra recusa ou lista de espera e pedido de exceção, com a d… |
| [congresso_presenca_lotes](#congresso_presenca_lotes) | identificação | Lista de presença em papel lançada de uma vez numa sessão: hora de entrada, quantas presenças entraram, quantas já estavam e quantas foram r… |
| [congresso_presencas](#congresso_presencas) | **sensível: sindical** | Presença por sessão: entrada, saída, meio (porta, código da sala, chamada, estação, virtual, papel) e nível de prova de que a pessoa estava … |
| [congresso_proposta_origens](#congresso_proposta_origens) | — | De quais propostas uma proposta fundida nasceu, para rastrear qualquer resolução até o apontamento inicial. |
| [congresso_proposta_versoes](#congresso_proposta_versoes) | identificação | Cada versão do texto de uma proposta, com o motivo (grupo, consolidação, fusão, plenária). Só inserção: texto nunca é sobrescrito. |
| [congresso_propostas](#congresso_propostas) | — | Propostas do congresso: caderno de teses, etapas anteriores, novas no grupo ou em plenária, e as nascidas de fusão. O texto atual é a última… |
| [congresso_rateio_entidades](#congresso_rateio_entidades) | — | Quanto cada entidade deve no fechamento do rateio das despesas (com a quantidade que serviu de base) e o pagamento registrado. Não bloqueia … |
| [congresso_rateios](#congresso_rateios) | identificação | Fechamento do rateio das despesas do congresso entre as entidades: a base (inscritos, credenciados ou partes iguais), de onde veio o total (… |
| [congresso_regimento_destaques](#congresso_regimento_destaques) | **sensível: sindical** | Destaques à proposta de regimento apreciados na plenária: artigo, redação proposta, autor e resultado. |
| [congresso_regimento_versoes](#congresso_regimento_versoes) | — | Versões do regimento do congresso: proposta da comissão, versão aprovada e alterações posteriores, com o texto, a versão da configuração em … |
| [congresso_relatos](#congresso_relatos) | **sensível: sindical** | Relato de cada delegado na volta de um evento externo, enviado pelo link pessoal. |
| [congresso_resolucao_eventos](#congresso_resolucao_eventos) | identificação | Acompanhamento de cada resolução: mudança de situação, vínculo, nota. Só inserção. |
| [congresso_resolucoes](#congresso_resolucoes) | identificação | Resoluções do congresso: o texto aprovado (de uma proposta, de uma moção ou avulsa), marca de reservada (fora do caderno público, como estra… |
| [congresso_sessoes](#congresso_sessoes) | — | Sessões do programa (plenária, mesa, grupo, setorial, atividade conjunta…), com horário. |
| [congresso_substituicoes](#congresso_substituicoes) | **sensível: sindical** | Suplente que assume no lugar de um titular, com quem autorizou. Desfazer não apaga: marca desfeita_em. |
| [congresso_sugestoes_ia](#congresso_sugestoes_ia) | identificação | Sugestões da IA na relatoria do congresso (redação, fusão, eixo, abrangência, competência, correlação entre grupos, síntese, triagem de moçã… |
| [congresso_teses](#congresso_teses) | — | Teses que a entidade leva a um evento externo (modo participa) e o resultado obtido lá. |
| [congresso_unidades](#congresso_unidades) | — | Bases, entidades, segmentos ou ramos que formam as delegações, com limite de delegados e número de sócios para o cálculo de vagas. |
| [congresso_urna_votos](#congresso_urna_votos) | — | Votos de cada chapa ou candidatura em cada urna, lançados na apuração. |
| [congresso_urnas](#congresso_urnas) | identificação | Urnas da eleição: local, segmento, coordenador, abertura e encerramento, cédulas encontradas, brancos, nulos e ocorrências da apuração. |
| [congresso_votacao_itens](#congresso_votacao_itens) | — | Propostas de cada votação da plenária (uma, ou várias numa votação em bloco). |
| [congresso_votacoes](#congresso_votacoes) | identificação | Resultado de cada votação da plenária (de uma proposta ou de um bloco): forma, contagem do crachá, maioria aplicada e resultado. Votos indiv… |
| [congresso_votacoes_vivo](#congresso_votacoes_vivo) | identificação | Votação eletrônica aberta pela mesa da plenária: item votado, sigilo (aberta ou secreta), simples ou priorização, base de votantes, abertura… |
| [congresso_voto_participacoes](#congresso_voto_participacoes) | **sensível: sindical** | Quem votou em cada votação eletrônica e por qual canal (link pessoal ou estação da mesa), separado do voto. |
| [congresso_votos_vivo](#congresso_votos_vivo) | **sensível: sindical** | Votos da votação eletrônica. Na secreta não há pessoa nem hora, e a tabela não passa pela auditoria (ADR 0021); na aberta (nominal), o voto … |
| [congressos](#congressos) | — | Congressos, plenárias e conferências que a entidade promove ou de que participa. Cada um aponta para um evento do módulo Eventos e guarda a … |
| [negociacao_empresas](#negociacao_empresas) | — | Junção negociação coletiva x empresa (fonte pagadora) envolvida. |
| [negociacao_eventos](#negociacao_eventos) | — | Linha do tempo de uma negociação coletiva: reuniões, propostas e marcos registrados no painel de Negociações. |
| [negociacoes](#negociacoes) | — | Negociação coletiva (ACT ou CCT) com data-base, situação, acordo vigente e final, e a campanha de votação ligada. Tela Representação > Negoc… |
| [representacao_documentos](#representacao_documentos) | — | Documentos de representação por empregador (cartas, termos, registros), com vigência e arquivo, em Representação > Empregadores. |
| [representacao_reuniao_participantes](#representacao_reuniao_participantes) | identificação, **sensível: sindical**, trabalhista | Participante de uma reunião com empregador ou setorial, do lado do sindicato, da empresa ou dos trabalhadores, com nome e cargo. |
| [representacao_reunioes](#representacao_reunioes) | identificação | Reunião com empregador ou setorial registrada em Representação > Empregadores, com pauta, resumo (opcionalmente por IA a partir da ata), enc… |
| [reuniao_ata](#reuniao_ata) | identificação, **sensível: sindical** | Ata de reunião da diretoria, conselho fiscal ou assembleia, ligada ao mandato, com pauta, resumo, presentes e o PDF; as deliberações ficam e… |
| [reuniao_deliberacao](#reuniao_deliberacao) | identificação, **sensível: sindical** | Deliberação (decisão) de uma reunião registrada em ata: assunto, teor, votação, responsável, prazo, situação do cumprimento e grau de sigilo… |
| [reuniao_deliberacao_eventos](#reuniao_deliberacao_eventos) | identificação, **sensível: sindical** | Trilha das deliberações das atas: criação, alteração (campo, antes e depois) e exclusão, com autor e data. Mostrada só a quem alcança o sigi… |

## acordo_clausulas

Cada cláusula de um acordo ou convenção coletiva, separada do texto integral pela IA ou à mão em Representação > Acordos. Base da busca por tema e do comparador de ACTs.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `acordo_id` | uuid | sim |  | → acordo_coletivo (**cascade**) |  |  |
| `numero` | text | sim |  |  |  |  |
| `titulo` | text | sim |  |  |  |  |
| `texto` | text | sim |  |  |  |  |
| `categoria` | text | não | `'outro'::text` |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `tema` | text | sim |  |  |  | Tema (lista em src/lib/acordos-constantes.ts: TEMAS_CLAUSULA). Sugerido pela IA na extração; a entidade corrige. |
| `grupo` | text | sim |  |  |  | Agrupamento da cláusula (capítulo ou seção do acordo) usado para ordenar. |
| `resumo` | text | sim |  |  |  |  |
| `numero_ordem` | integer | sim |  |  |  | Número da cláusula convertido em inteiro para ordenar e parear na comparação. |
| `origem` | text | não | `'manual'::text` |  |  | Como a cláusula foi criada: manual ou extracao (separação automática pela IA). |

Checks: `acordo_clausulas_categoria_check` `CHECK ((categoria = ANY (ARRAY['reajuste'::text, 'beneficio'::text, 'jornada'::text, 'saude'::text, 'seguranca'::text, 'outro'::text])))`

Índices: `acordo_clausulas_pkey`, `idx_acordo_clausulas_acordo`, `idx_acordo_clausulas_tema`

## acordo_coletivo

Acordo coletivo (ACT) ou convenção (CCT) cadastrado em Representação > Acordos, com vigência, PDF e texto integral extraído. Também guarda documentos sigilosos de uma negociação (pauta, proposta) quando negociacao_id está preenchido.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `tipo` | text | não | `'act'::text` |  |  |  |
| `titulo` | text | sim |  |  |  |  |
| `numero_registro` | text | sim |  |  |  |  |
| `data_base` | text | sim |  |  |  |  |
| `vigencia_inicio` | date | sim |  |  |  |  |
| `vigencia_fim` | date | sim |  |  |  |  |
| `abrangencia` | text | sim |  |  |  |  |
| `situacao` | text | não | `'em_negociacao'::text` |  |  |  |
| `documento_url` | text | sim |  |  |  |  |
| `observacoes` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |
| `com_funcionarios_entidade` | boolean | não | `false` |  |  | Marca o acordo que vale para os funcionários da própria entidade sindical. |
| `texto_integral` | text | sim |  |  |  | Texto extraído do PDF (base da separação em cláusulas e da busca). |
| `preambulo` | text | sim |  |  |  |  |
| `anexos` | text | sim |  |  |  |  |
| `extracao_em` | timestamp with time zone | sim |  |  |  |  |
| `extracao_avisos` | text | sim |  |  |  | Avisos da IA ao extrair o texto e separar as cláusulas. |
| `clausulas_revisadas_em` | timestamp with time zone | sim |  |  |  |  |
| `clausulas_revisadas_por_id` | uuid | sim |  | → usuarios |  | Usuário do painel que revisou as cláusulas extraídas. |
| `negociacao_id` | uuid | sim |  | → negociacoes (**cascade**) |  | Documento sigiloso de uma negociação (pauta/proposta). Some de Acordos coletivos; ao concluir, o final perde o vínculo e vira vigente. |
| `papel_negociacao` | text | sim |  |  |  | Papel do documento dentro da negociação: pauta, proposta, contraproposta etc. |
| `rodada_negociacao` | integer | sim |  |  |  | Número da rodada da negociação a que o documento pertence. |
| `data_documento` | date | sim |  |  |  |  |

Checks: `acordo_coletivo_situacao_check` `CHECK ((situacao = ANY (ARRAY['em_negociacao'::text, 'vigente'::text, 'arquivado'::text])))`; `acordo_coletivo_tipo_check` `CHECK ((tipo = ANY (ARRAY['act'::text, 'cct'::text])))`

Índices: `acordo_coletivo_id_emp_uidx`, `acordo_coletivo_pkey`, `idx_acordo_emp`, `idx_acordo_negociacao`, `idx_acordo_vigencia`

## acordo_comparacao_pares

Par de cláusulas (acordo A x acordo B) de uma comparação de ACTs, com situação (igual, alterada, nova, suprimida), resumo da mudança e avaliação favorável/desfavorável pela IA ou manual.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `comparacao_id` | uuid | sim |  | → acordo_comparacoes (**cascade**) |  |  |
| `clausula_a_id` | uuid | sim |  | → acordo_clausulas (set null) |  |  |
| `clausula_b_id` | uuid | sim |  | → acordo_clausulas (set null) |  |  |
| `situacao` | text | não | `'alterada'::text` |  |  |  |
| `origem_par` | text | sim |  |  |  | Como o par foi formado: automático (similaridade/IA) ou manual. |
| `similaridade` | numeric | sim |  |  |  | Grau de semelhança textual entre as duas cláusulas, de 0 a 1. |
| `tema` | text | sim |  |  |  |  |
| `resumo_mudanca` | text | sim |  |  |  |  |
| `avaliacao` | text | sim |  |  |  |  |
| `avaliacao_motivo` | text | sim |  |  |  |  |
| `avaliacao_manual` | boolean | não | `false` |  |  | Verdadeiro quando a avaliação foi ajustada por uma pessoa, não pela IA. |
| `ordem` | integer | não | `0` |  |  |  |

Checks: `acordo_comparacao_pares_avaliacao_check` `CHECK (((avaliacao IS NULL) OR (avaliacao = ANY (ARRAY['favoravel'::text, 'desfavoravel'::text, 'neutra'::text]))))`; `acordo_comparacao_pares_situacao_check` `CHECK ((situacao = ANY (ARRAY['igual'::text, 'alterada'::text, 'nova'::text, 'suprimida'::text])))`

Índices: `acordo_comparacao_pares_pkey`, `idx_acordo_comparacao_pares`

## acordo_comparacoes

Comparação entre dois acordos coletivos criada no Comparador de ACTs; os pares de cláusulas ficam em acordo_comparacao_pares.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `acordo_a_id` | uuid | sim |  | → acordo_coletivo (**cascade**) |  |  |
| `acordo_b_id` | uuid | sim |  | → acordo_coletivo (**cascade**) |  |  |
| `titulo` | text | sim |  |  |  |  |
| `analise_avisos` | text | sim |  |  |  | Avisos da IA durante a análise da comparação. |
| `criado_por_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `acordo_comparacoes_pkey`, `idx_acordo_comparacoes_emp`

## acordo_fontes

Junção acordo coletivo x fonte pagadora (empresa) abrangida pelo acordo.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `acordo_id` | uuid | sim |  | → acordo_coletivo (**cascade**) |  |  |
| `empresa_id` | uuid | sim |  | → empresa |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (acordo_id, empresa_id)`

Índices: `acordo_fontes_acordo_id_empresa_id_key`, `acordo_fontes_pkey`, `idx_acordo_fontes_acordo`

## agenda

Compromisso da agenda institucional (reunião, assembleia, evento, compromisso avulso), gravado pela tela Ferramentas > Agendas ou gerado por assembleias/eventos. Origem Bubble para os antigos (bubble_id).

- **LGPD:** identificação, **sensível: sindical** · titulares: filiados, diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `atividade` | text | sim |  |  | identificação | Título do compromisso; pode citar nomes de pessoas. |
| `local` | text | sim |  |  |  |  |
| `inicio` | timestamp with time zone | sim |  |  |  |  |
| `termino` | timestamp with time zone | sim |  |  |  |  |
| `dia_todo` | boolean | sim | `false` |  |  |  |
| `aplicativo` | boolean | sim | `false` |  |  | Se o compromisso aparece no aplicativo/portal (herança do Bubble). |
| `evento_interno` | boolean | sim | `false` |  |  |  |
| `informacoes_gerais` | text | sim |  |  | identificação | Texto livre do compromisso; pode conter nomes e contatos. |
| `tipo` | text | sim |  |  |  |  |
| `sede_os` | text | sim |  |  |  | Sede como texto do Bubble (option set), antes da normalização em sede_id. |
| `projeto_id` | uuid | sim |  |  |  |  |
| `sede_id` | uuid | sim |  | → empresa_sede |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `slug` | text | sim |  |  |  |  |
| `departamento_id` | uuid | sim |  | → empresa_departamentos |  |  |
| `filiacao_id` | uuid | sim |  | → filiacoes | **sensível: sindical** | Filiado ligado ao compromisso (ex.: atendimento); revela a filiação. |
| `assembleia_id` | uuid | sim |  | → voto_assembleias (**cascade**) |  |  |
| `evento_id` | uuid | sim |  | → eventos (set null) |  |  |
| `criado_por` | uuid | sim |  | → usuarios |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `agenda_bubble_id_key`, `agenda_pkey`, `idx_agenda_assembleia`, `idx_agenda_evento`, `idx_agenda_inicio`

## agenda_representantes

Participantes (usuários representantes) de um compromisso da agenda. Tabela vazia; não veio dado na migração do Bubble e o código não a usa.

- **LGPD:** identificação · titulares: diretores, usuários do sistema
- **RLS:** ligado · policies: **nenhuma**

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `agenda_id` | uuid | não |  | → agenda (**cascade**) |  |  |
| 🔑 `usuario_id` | uuid | não |  | → usuarios (**cascade**) |  |  |

Índices: `agenda_representantes_pkey`

## ato_eventos

Atos e mobilizações sindicais (nome, cidade, fotos, período). Sem uso encontrado no código (possível legado do Bubble), tabela vazia.

- **LGPD:** identificação · titulares: público externo (pessoas em fotos de atos)
- **RLS:** ligado · policies: **nenhuma**

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `nome_ato` | text | sim |  |  |  |  |
| `tipo` | text | sim |  |  |  |  |
| `cidade` | text | sim |  |  |  |  |
| `links` | text | sim |  |  |  |  |
| `fotos` | text[] | sim |  |  | identificação | Fotos do ato; podem mostrar rostos de participantes. |
| `detalhamento` | text | sim |  |  |  |  |
| `data_hora_inicio` | timestamp with time zone | sim |  |  |  |  |
| `data_hora_termino` | timestamp with time zone | sim |  |  |  |  |
| `emp_contratante_id` | uuid | sim |  | → empresa |  | Tenant no padrão antigo do Bubble (equivale a emp_proprietaria_id). |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `ato_eventos_bubble_id_key`, `ato_eventos_pkey`

## ato_eventos_participantes

Junção ato x usuário participante. Sem uso encontrado no código (possível legado do Bubble), tabela vazia.

- **LGPD:** **sensível: sindical** · titulares: filiados
- **RLS:** ligado · policies: **nenhuma**

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `evento_id` | uuid | não |  | → ato_eventos (**cascade**) |  |  |
| 🔑 `usuario_id` | uuid | não |  | → usuarios (**cascade**) | **sensível: sindical** | Participação da pessoa em ato sindical revela posição sindical. |

Índices: `ato_eventos_participantes_pkey`

## congresso_anexos

Foto ou PDF da folha em papel do congresso (lista de presença da sessão, folha de assinaturas da moção numa versão, boletim da urna, relatório do grupo), guardada como prova do que foi lançado. A folha de moção mostra o nome de quem assinou (posição política). Só quem opera aquela parte vê; nunca vai ao link pessoal nem a página pública. Retirar exige motivo e não apaga.

- **LGPD:** **sensível: sindical** · titulares: participantes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `tipo` | text | não |  |  |  |  |
| `sessao_id` | uuid | sim |  | → congresso_sessoes (**cascade**) |  |  |
| `mocao_id` | uuid | sim |  | → congresso_mocoes (**cascade**) |  |  |
| `mocao_versao` | integer | sim |  |  |  |  |
| `urna_id` | uuid | sim |  | → congresso_urnas (**cascade**) |  |  |
| `grupo_id` | uuid | sim |  | → congresso_grupos (**cascade**) |  |  |
| `descricao` | text | sim |  |  | nenhum | Descrição livre da folha (ex.: página 2 de 3). |
| `caminho` | text | não |  |  | nenhum | Caminho no bucket privado congressos (tenant/congresso/tipo/...). |
| `nome_arquivo` | text | sim |  |  | nenhum | Nome do arquivo enviado. |
| `tamanho` | integer | sim |  |  |  |  |
| `tipo_mime` | text | sim |  |  |  |  |
| `enviado_por` | text | sim |  |  | identificação | Quem anexou a folha. |
| `enviado_por_id` | uuid | sim |  | → usuarios (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `retirado_em` | timestamp with time zone | sim |  |  |  |  |
| `retirado_por` | text | sim |  |  | identificação | Quem retirou a folha (com o motivo). |
| `motivo_retirada` | text | sim |  |  |  |  |

Checks: `congresso_anexos_alvo` `CHECK ((((tipo = 'presenca'::text) AND (sessao_id IS NOT NULL)) OR ((tipo = 'mocao'::text) AND (mocao_id IS NOT NULL) AND (mocao_versao IS NOT NULL)) OR ((tipo = 'urna'::text) AND (urna_id IS NOT NULL)) OR ((tipo = 'grupo'::text) AND (grupo_id IS NOT NULL))))`; `congresso_anexos_descricao_check` `CHECK (((descricao IS NULL) OR (length(descricao) <= 300)))`; `congresso_anexos_mocao_versao_check` `CHECK (((mocao_versao IS NULL) OR (mocao_versao > 0)))`; `congresso_anexos_retirada` `CHECK (((retirado_em IS NULL) OR (length(TRIM(BOTH FROM COALESCE(motivo_retirada, ''::text))) > 0)))`; `congresso_anexos_tipo_check` `CHECK ((tipo = ANY (ARRAY['presenca'::text, 'mocao'::text, 'urna'::text, 'grupo'::text])))`

Índices: `congresso_anexos_congresso`, `congresso_anexos_pkey`

## congresso_apontamentos

Anotações e emendas (acréscimo, supressão, alteração) e dissensos registrados pela relatoria de cada grupo. Só inserção; retirar marca retirado_em.

- **LGPD:** identificação · titulares: relatores de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `grupo_id` | uuid | sim |  | → congresso_grupos (**cascade**) |  |  |
| `proposta_id` | uuid | sim |  | → congresso_propostas (**cascade**) |  |  |
| `tipo` | text | não | `'apontamento'::text` |  |  |  |
| `texto` | text | não |  |  |  |  |
| `autor` | text | sim |  |  | identificação | Nome de quem registrou o apontamento (relator), não de quem falou no grupo. |
| `retirado_em` | timestamp with time zone | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_apontamentos_texto_check` `CHECK ((length(TRIM(BOTH FROM texto)) > 0))`; `congresso_apontamentos_tipo_check` `CHECK ((tipo = ANY (ARRAY['apontamento'::text, 'acrescimo'::text, 'supressao'::text, 'alteracao'::text, 'dissenso'::text])))`

Índices: `congresso_apontamentos_grupo`, `congresso_apontamentos_pkey`, `congresso_apontamentos_proposta`

## congresso_apreciacoes

Votação de uma proposta no grupo (a favor, contra, abstenção) e a classificação pela regra do regimento.

- **LGPD:** identificação · titulares: relatores de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `grupo_id` | uuid | não |  | → congresso_grupos (**cascade**) |  |  |
| `proposta_id` | uuid | não |  | → congresso_propostas (**cascade**) |  |  |
| `a_favor` | integer | não | `0` |  |  |  |
| `contra` | integer | não | `0` |  |  |  |
| `abstencao` | integer | não | `0` |  |  |  |
| `resultado` | text | não |  |  |  |  |
| `autor` | text | sim |  |  | identificação | Nome de quem registrou a contagem. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_apreciacoes_a_favor_check` `CHECK ((a_favor >= 0))`; `congresso_apreciacoes_abstencao_check` `CHECK ((abstencao >= 0))`; `congresso_apreciacoes_contra_check` `CHECK ((contra >= 0))`; `congresso_apreciacoes_resultado_check` `CHECK ((resultado = ANY (ARRAY['aprovada_direto'::text, 'plenaria'::text, 'plenaria_com_vencida'::text, 'rejeitada'::text])))`

Índices: `congresso_apreciacoes_pkey`, `congresso_apreciacoes_um`

## congresso_certificados

Certificados de participação: código conferível em /verificar, nome, condição (papel) e frequência no momento da emissão. Revogar não apaga.

- **LGPD:** **sensível: sindical** · titulares: participantes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `codigo` | text | não |  |  | nenhum | Código público do certificado (QR e /verificar). |
| `nome` | text | não |  |  | identificação | Nome como saiu no certificado. |
| `condicao` | text | não |  |  |  |  |
| `frequencia` | numeric(5,2) | sim |  |  |  |  |
| `emitido_em` | timestamp with time zone | não | `now()` |  |  |  |
| `emitido_por` | text | sim |  |  | identificação | Quem emitiu. |
| `revogado_em` | timestamp with time zone | sim |  |  |  |  |
| `revogado_motivo` | text | sim |  |  |  |  |

Únicas: `UNIQUE (codigo)`

Índices: `congresso_certificados_codigo_key`, `congresso_certificados_pkey`, `congresso_certificados_um_valido`

## congresso_chapa_membros

Quem compõe cada chapa: participante, base, titular ou suplente, ordem e se foi eleito.

- **LGPD:** **sensível: sindical** · titulares: candidatos a delegado da etapa seguinte
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `chapa_id` | uuid | não |  | → congresso_chapas (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `unidade_id` | uuid | sim |  | → congresso_unidades (set null) |  |  |
| `condicao` | text | não | `'titular'::text` |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `eleito` | boolean | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `cargo` | text | sim |  |  | **sensível: sindical** | Cargo que a pessoa ocupará se a chapa for eleita (presidente, secretária…). |

Checks: `congresso_chapa_membros_condicao_check` `CHECK ((condicao = ANY (ARRAY['titular'::text, 'suplente'::text])))`

Índices: `congresso_chapa_membros_participante`, `congresso_chapa_membros_pkey`, `congresso_chapa_membros_um`

## congresso_chapas

Chapas inscritas na eleição da delegação para a etapa seguinte, com horário de inscrição, situação (homologada, impugnada, retirada), votos e vagas obtidas.

- **LGPD:** **sensível: sindical** · titulares: candidatos a delegado da etapa seguinte
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `numero` | integer | não |  |  |  |  |
| `nome` | text | não |  |  |  |  |
| `situacao` | text | não | `'inscrita'::text` |  |  |  |
| `motivo` | text | sim |  |  |  |  |
| `votos` | integer | sim |  |  |  |  |
| `vagas_titulares` | integer | sim |  |  |  |  |
| `vagas_suplentes` | integer | sim |  |  |  |  |
| `inscrita_em` | timestamp with time zone | não | `now()` |  |  |  |
| `inscrita_por` | text | sim |  |  | identificação | Quem registrou a inscrição. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `eleicao_id` | uuid | sim |  | → congresso_eleicoes (**cascade**) | nenhum | Eleição a que a chapa (ou candidatura individual) pertence; nula = eleição da delegação da Fase 6. |

Checks: `congresso_chapas_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `congresso_chapas_numero_check` `CHECK ((numero > 0))`; `congresso_chapas_situacao_check` `CHECK ((situacao = ANY (ARRAY['inscrita'::text, 'homologada'::text, 'impugnada'::text, 'retirada'::text])))`; `congresso_chapas_vagas_suplentes_check` `CHECK (((vagas_suplentes IS NULL) OR (vagas_suplentes >= 0)))`; `congresso_chapas_vagas_titulares_check` `CHECK (((vagas_titulares IS NULL) OR (vagas_titulares >= 0)))`; `congresso_chapas_votos_check` `CHECK (((votos IS NULL) OR (votos >= 0)))`

Índices: `congresso_chapas_numero_eleicao`, `congresso_chapas_pkey`

## congresso_config_versoes

Histórico da configuração de cada congresso (só inserção): quem mudou, por quê e, depois da aprovação do regimento, a deliberação que autorizou.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `versao` | integer | não |  |  |  |  |
| `config` | jsonb | não |  |  |  |  |
| `motivo` | text | sim |  |  |  |  |
| `deliberacao` | text | sim |  |  |  |  |
| `autor_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem gravou a versão. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_config_versoes_versao_check` `CHECK ((versao > 0))`

Índices: `congresso_config_versoes_pkey`, `congresso_config_versoes_um`

## congresso_crachas

Vias do crachá de cada participante. Só a via ativa vale; segunda via invalida a anterior. O QR leva um código cujo hash fica aqui.

- **LGPD:** **sensível: sindical** · titulares: participantes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `via` | integer | não | `1` |  |  |  |
| `codigo_hash` | text | não |  |  | **credencial (nunca exportar)** | SHA-256 do código impresso no QR do crachá. |
| `ativo` | boolean | não | `true` |  |  |  |
| `emitido_em` | timestamp with time zone | não | `now()` |  |  |  |
| `emitido_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem emitiu a via. |
| `invalidado_em` | timestamp with time zone | sim |  |  |  |  |
| `motivo` | text | sim |  |  | nenhum | Motivo da segunda via ou da invalidação. |

Checks: `congresso_crachas_via_check` `CHECK ((via > 0))`

Índices: `congresso_crachas_ativo`, `congresso_crachas_codigo`, `congresso_crachas_pkey`

## congresso_criancas

Creche do congresso: crianças dos participantes, idade, cuidados (alergia, medicação) e quem pode buscar.

- **LGPD:** identificação, **sensível: saúde** · titulares: crianças filhas de participantes
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `nome` | text | não |  |  | identificação | Nome da criança. |
| `nascimento` | date | não |  |  | identificação | Data de nascimento da criança (idade aceita pela creche). |
| `cuidados` | text | sim |  |  | **sensível: saúde** | Cuidados informados pelo responsável: alergia, medicação, necessidade especial. |
| `autorizados` | text | sim |  |  | identificação | Quem, além do responsável, pode buscar a criança. |
| `situacao` | text | não | `'inscrita'::text` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_criancas_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `congresso_criancas_situacao_check` `CHECK ((situacao = ANY (ARRAY['inscrita'::text, 'confirmada'::text, 'lista_espera'::text, 'cancelada'::text])))`

Índices: `congresso_criancas_congresso`, `congresso_criancas_pkey`

## congresso_cronograma_marcos

Marcos do cronograma que vêm das datas do congresso (chave do ajuste ou do evento), para acompanhar mudanças de data.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `chave` | text | não |  |  | nenhum | Origem da data: a chave do ajuste da configuração (ex.: inscricao.abre) ou evento.inicio / evento.termino. |
| `marco_id` | uuid | não |  | → projeto_marcos (**cascade**) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `congresso_cronograma_marcos_chave`, `congresso_cronograma_marcos_pkey`

## congresso_eixos

Eixos temáticos do congresso.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `nome` | text | não |  |  |  |  |
| `descricao` | text | sim |  |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_eixos_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`

Índices: `congresso_eixos_pkey`

## congresso_eleicao_votantes

Quem já votou em cada eleição (não em quem votou): impede votar duas vezes, em qualquer urna, e confere as cédulas da urna.

- **LGPD:** **sensível: sindical** · titulares: delegados votantes
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `eleicao_id` | uuid | não |  | → congresso_eleicoes (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `urna_id` | uuid | sim |  | → congresso_urnas (set null) |  |  |
| `registrado_por` | text | sim |  |  | identificação | Mesário que registrou o voto na urna. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `congresso_eleicao_votantes_pkey`, `congresso_eleicao_votantes_um`, `congresso_eleicao_votantes_urna`

## congresso_eleicoes

Eleições do congresso além da delegação da Fase 6 (direção, conselho fiscal, delegação por segmento…): vagas, chapa ou candidatura individual, apuração majoritária ou proporcional, cláusula de barreira, paridade de gênero, aclamação de chapa única, urnas ou crachá, posse.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `nome` | text | não |  |  |  |  |
| `objeto` | text | não | `'direcao'::text` |  |  |  |
| `candidatura` | text | não | `'chapa'::text` |  |  |  |
| `por_segmento` | boolean | não | `false` |  |  |  |
| `vagas_segmento` | jsonb | não | `'{}'::jsonb` |  | nenhum | Vagas por segmento (id da unidade do tipo segmento → número), na eleição entre pares. |
| `vagas` | integer | não | `1` |  |  |  |
| `suplentes` | integer | não | `0` |  |  |  |
| `apuracao` | text | não | `'majoritaria'::text` |  |  |  |
| `barreira` | numeric(5,2) | não | `0` |  | nenhum | Cláusula de barreira: % mínimo dos votos válidos para a chapa ter vaga na apuração proporcional. |
| `paridade` | numeric(5,2) | não | `0` |  | nenhum | Mínimo de cada gênero na composição eleita, em % (50 = paridade); 0 = sem regra. |
| `chapa_completa` | boolean | não | `true` |  |  |  |
| `quem_compoe` | text | não | `'delegados_credenciados'::text` |  |  |  |
| `chapa_unica` | text | não | `'aclamacao'::text` |  |  |  |
| `forma_voto` | text | não | `'urna'::text` |  |  |  |
| `inscricao_inicio` | timestamp with time zone | sim |  |  |  |  |
| `inscricao_fim` | timestamp with time zone | sim |  |  |  |  |
| `posse` | text | não | `'imediata'::text` |  |  |  |
| `posse_em` | date | sim |  |  |  |  |
| `apurada_em` | timestamp with time zone | sim |  |  |  |  |
| `aclamada_em` | timestamp with time zone | sim |  |  |  |  |
| `aclamacao_obs` | text | sim |  |  | nenhum | Registro da autorização da plenária para a aclamação da chapa única. |
| `brancos` | integer | sim |  |  |  |  |
| `nulos` | integer | sim |  |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `criada_por` | text | sim |  |  | identificação | Quem cadastrou a eleição. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_eleicoes_apuracao_check` `CHECK ((apuracao = ANY (ARRAY['majoritaria'::text, 'proporcional'::text])))`; `congresso_eleicoes_barreira_check` `CHECK (((barreira >= (0)::numeric) AND (barreira <= (100)::numeric)))`; `congresso_eleicoes_brancos_check` `CHECK (((brancos IS NULL) OR (brancos >= 0)))`; `congresso_eleicoes_candidatura_check` `CHECK ((candidatura = ANY (ARRAY['chapa'::text, 'individual'::text])))`; `congresso_eleicoes_chapa_unica_check` `CHECK ((chapa_unica = ANY (ARRAY['votacao'::text, 'aclamacao'::text])))`; `congresso_eleicoes_forma_voto_check` `CHECK ((forma_voto = ANY (ARRAY['urna'::text, 'cracha'::text])))`; `congresso_eleicoes_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `congresso_eleicoes_nulos_check` `CHECK (((nulos IS NULL) OR (nulos >= 0)))`; `congresso_eleicoes_objeto_check` `CHECK ((objeto = ANY (ARRAY['direcao'::text, 'conselho_fiscal'::text, 'delegacao'::text, 'outro'::text])))`; `congresso_eleicoes_paridade_check` `CHECK (((paridade >= (0)::numeric) AND (paridade <= (50)::numeric)))`; `congresso_eleicoes_posse_check` `CHECK ((posse = ANY (ARRAY['imediata'::text, 'data'::text])))`; `congresso_eleicoes_quem_compoe_check` `CHECK ((quem_compoe = ANY (ARRAY['delegados_credenciados'::text, 'credenciados'::text, 'participantes'::text])))`; `congresso_eleicoes_suplentes_check` `CHECK (((suplentes >= 0) AND (suplentes <= 500)))`; `congresso_eleicoes_vagas_check` `CHECK (((vagas >= 1) AND (vagas <= 500)))`

Índices: `congresso_eleicoes_congresso`, `congresso_eleicoes_pkey`

## congresso_falas

Fila de fala da plenária: quem se inscreveu, tipo (fala, a favor, contra, questão de ordem, esclarecimento, encaminhamento, declaração de voto), ordem e cronômetro.

- **LGPD:** identificação · titulares: participantes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `sessao_id` | uuid | sim |  | → congresso_sessoes (set null) |  |  |
| `participante_id` | uuid | sim |  | → congresso_participantes (set null) |  |  |
| `nome` | text | não |  |  | identificação | Nome de quem fala, como aparece no telão. |
| `tipo` | text | não | `'fala'::text` |  |  |  |
| `assunto` | text | sim |  |  |  |  |
| `situacao` | text | não | `'inscrita'::text` |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `segundos` | integer | não |  |  |  |  |
| `inscrita_em` | timestamp with time zone | não | `now()` |  |  |  |
| `inscrita_por` | text | sim |  |  | identificação | Quem fez a inscrição (a própria pessoa pelo link ou a mesa). |
| `inicio_em` | timestamp with time zone | sim |  |  |  |  |
| `pausada_em` | timestamp with time zone | sim |  |  |  |  |
| `pausado_ms` | integer | não | `0` |  |  |  |
| `fim_em` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_falas_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `congresso_falas_segundos_check` `CHECK ((segundos > 0))`; `congresso_falas_situacao_check` `CHECK ((situacao = ANY (ARRAY['inscrita'::text, 'falando'::text, 'concluida'::text, 'cancelada'::text])))`; `congresso_falas_tipo_check` `CHECK ((tipo = ANY (ARRAY['fala'::text, 'a_favor'::text, 'contra'::text, 'questao_ordem'::text, 'esclarecimento'::text, 'encaminhamento'::text, 'declaracao_voto'::text])))`

Índices: `congresso_falas_congresso`, `congresso_falas_pkey`, `congresso_falas_uma_falando`

## congresso_fiscais

Fiscais indicados por cada chapa, para a eleição toda ou para uma urna.

- **LGPD:** **sensível: sindical** · titulares: fiscais indicados pelas chapas
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `eleicao_id` | uuid | não |  | → congresso_eleicoes (**cascade**) |  |  |
| `chapa_id` | uuid | não |  | → congresso_chapas (**cascade**) |  |  |
| `urna_id` | uuid | sim |  | → congresso_urnas (**cascade**) |  |  |
| `participante_id` | uuid | sim |  | → congresso_participantes (set null) |  |  |
| `nome` | text | não |  |  | identificação | Nome do fiscal. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_fiscais_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`

Índices: `congresso_fiscais_eleicao`, `congresso_fiscais_pkey`

## congresso_grupo_funcoes

Coordenação e relatoria de cada grupo de trabalho, eleitas no grupo ou indicadas pela comissão.

- **LGPD:** **sensível: sindical** · titulares: participantes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `grupo_id` | uuid | não |  | → congresso_grupos (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `funcao` | text | não |  |  |  |  |
| `escolha` | text | não | `'eleita'::text` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_grupo_funcoes_escolha_check` `CHECK ((escolha = ANY (ARRAY['eleita'::text, 'indicada'::text])))`; `congresso_grupo_funcoes_funcao_check` `CHECK ((funcao = ANY (ARRAY['coordenacao'::text, 'relatoria'::text, 'relatoria_adjunta'::text])))`

Índices: `congresso_grupo_funcoes_pkey`, `congresso_grupo_funcoes_um`

## congresso_grupos

Grupos de trabalho (GT) do congresso, com eixo e vagas.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `eixo_id` | uuid | sim |  | → congresso_eixos (set null) |  |  |
| `nome` | text | não |  |  |  |  |
| `sala` | text | sim |  |  |  |  |
| `vagas` | integer | sim |  |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `relatorio_entregue_em` | timestamp with time zone | sim |  |  | nenhum | Quando o relatório do grupo foi entregue; depois disso o grupo não altera mais propostas nem apontamentos. |
| `relatorio_entregue_por` | text | sim |  |  | identificação | Nome de quem entregou o relatório (relator pelo link pessoal ou usuário do painel). |
| `sintese` | text | sim |  |  | nenhum | Síntese do grupo (resumo e minuta do relatório), revista por uma pessoa antes de guardar. |
| `sintese_em` | timestamp with time zone | sim |  |  | nenhum | Quando a síntese foi guardada. |
| `sintese_por` | text | sim |  |  | identificação | Quem guardou a síntese. |

Checks: `congresso_grupos_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `congresso_grupos_vagas_check` `CHECK (((vagas IS NULL) OR (vagas > 0)))`

Índices: `congresso_grupos_pkey`

## congresso_logistica

O que cada participante do congresso precisa de hospedagem e transporte (datas, cidade de origem, quarto individual ou coletivo, alimentação) e o pedido de viagem gerado a partir disso; a situação do atendimento é a da viagem. A restrição alimentar pode revelar saúde ou religião: só quem organiza vê.

- **LGPD:** identificação · titulares: participantes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `nao_precisa` | boolean | não | `false` |  | nenhum | A pessoa informou que não precisa de hospedagem nem de transporte. |
| `hospedagem` | boolean | não | `false` |  | nenhum | Precisa de hospedagem. |
| `chegada` | date | sim |  |  | nenhum | Data de chegada (entrada no hotel). |
| `saida` | date | sim |  |  | nenhum | Data de saída (do hotel). |
| `quarto` | text | sim |  |  | nenhum | Quarto individual, coletivo ou tanto faz. |
| `dividir_com` | text | sim |  |  | identificação | Com quem prefere dividir o quarto (texto livre). |
| `transporte` | boolean | não | `false` |  | nenhum | Precisa de passagem. |
| `cidade_origem` | text | sim |  |  | identificação | Cidade de onde sai. |
| `modal` | text | sim |  |  | nenhum | Meio de transporte preferido. |
| `alimentacao` | text | sim |  |  | **sensível: saúde** | Restrição alimentar informada pela pessoa. Pode revelar saúde ou religião: mostrar só a quem organiza, nunca à entidade. |
| `observacoes` | text | sim |  |  | identificação | Observações sobre a logística. |
| `informado_por` | text | não | `'participante'::text` |  | nenhum | Quem informou a necessidade: a própria pessoa, a comissão ou a entidade. |
| `atualizado_em` | timestamp with time zone | não | `now()` |  |  |  |
| `viagem_id` | uuid | sim |  | → viagens_solicitacoes (set null) | nenhum | Pedido de viagem gerado no módulo Viagens. |
| `encaminhado_em` | timestamp with time zone | sim |  |  |  |  |
| `encaminhado_por` | text | sim |  |  | identificação | Quem encaminhou à equipe de Viagens. |
| `encaminhado_por_id` | uuid | sim |  | → usuarios (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_logistica_datas` `CHECK (((chegada IS NULL) OR (saida IS NULL) OR (saida >= chegada)))`; `congresso_logistica_informado_por_check` `CHECK ((informado_por = ANY (ARRAY['participante'::text, 'comissao'::text, 'entidade'::text])))`; `congresso_logistica_modal_check` `CHECK (((modal IS NULL) OR (modal = ANY (ARRAY['aerea'::text, 'rodoviaria'::text, 'tanto_faz'::text]))))`; `congresso_logistica_quarto_check` `CHECK (((quarto IS NULL) OR (quarto = ANY (ARRAY['individual'::text, 'coletivo'::text, 'tanto_faz'::text]))))`

Índices: `congresso_logistica_congresso`, `congresso_logistica_participante`, `congresso_logistica_pkey`, `congresso_logistica_viagem`

## congresso_mesa_membros

Quem compõe a mesa diretora, com o cargo; saída e substituição registradas.

- **LGPD:** **sensível: sindical** · titulares: membros da mesa diretora
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `mesa_id` | uuid | não |  | → congresso_mesas (**cascade**) |  |  |
| `participante_id` | uuid | sim |  | → congresso_participantes (set null) |  |  |
| `nome` | text | não |  |  | identificação | Nome do membro da mesa (participante ou convidado). |
| `cargo` | text | não |  |  | **sensível: sindical** | Função na mesa (coordenação, secretaria, relatoria…). |
| `ordem` | integer | não | `0` |  |  |  |
| `entrou_em` | timestamp with time zone | não | `now()` |  |  |  |
| `saiu_em` | timestamp with time zone | sim |  |  |  |  |
| `saida_motivo` | text | sim |  |  | nenhum | Por que o membro deixou a mesa. |
| `substituiu_id` | uuid | sim |  | → congresso_mesa_membros (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_mesa_membros_cargo_check` `CHECK ((length(TRIM(BOTH FROM cargo)) > 0))`; `congresso_mesa_membros_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`

Índices: `congresso_mesa_membros_mesa`, `congresso_mesa_membros_pkey`

## congresso_mesas

Composição da mesa diretora do congresso (sessão nula) ou de uma sessão: forma (indicada, eleita, referendada, aclamada), situação e a decisão da plenária.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `sessao_id` | uuid | sim |  | → congresso_sessoes (**cascade**) |  |  |
| `forma` | text | não | `'referendada'::text` |  |  |  |
| `situacao` | text | não | `'proposta'::text` |  |  |  |
| `indicada_por` | text | sim |  |  | nenhum | Quem indicou a composição (comissão organizadora, direção…). |
| `favor` | integer | sim |  |  |  |  |
| `contra` | integer | sim |  |  |  |  |
| `abstencoes` | integer | sim |  |  |  |  |
| `decidida_em` | timestamp with time zone | sim |  |  |  |  |
| `obs` | text | sim |  |  | nenhum | Registro da decisão da plenária sobre a mesa (ata). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_mesas_abstencoes_check` `CHECK ((abstencoes >= 0))`; `congresso_mesas_contra_check` `CHECK ((contra >= 0))`; `congresso_mesas_favor_check` `CHECK ((favor >= 0))`; `congresso_mesas_forma_check` `CHECK ((forma = ANY (ARRAY['indicada'::text, 'eleita'::text, 'referendada'::text, 'aclamada'::text])))`; `congresso_mesas_situacao_check` `CHECK ((situacao = ANY (ARRAY['proposta'::text, 'instalada'::text, 'rejeitada'::text])))`

Índices: `congresso_mesas_pkey`, `congresso_mesas_vigente`

## congresso_mocao_assinaturas

Assinaturas de moções: participante, versão e hash do texto lido, papel e base naquele instante, meio (link pessoal, estação da mesa, papel), modalidade e nível de prova de presença, IP e navegador. Retirar marca retirada_em; nada é apagado.

- **LGPD:** **sensível: sindical** · titulares: delegados que assinam moções
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `mocao_id` | uuid | não |  | → congresso_mocoes (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `versao` | integer | não |  |  |  |  |
| `texto_hash` | text | não |  |  |  |  |
| `papel` | text | sim |  |  |  |  |
| `categoria` | text | sim |  |  |  |  |
| `unidade_id` | uuid | sim |  | → congresso_unidades (set null) |  |  |
| `meio` | text | não |  |  |  |  |
| `modalidade` | text | não | `'presencial'::text` |  |  |  |
| `nivel` | text | sim |  |  |  |  |
| `ip` | text | sim |  |  | identificação | IP de onde a assinatura foi feita (prova da assinatura eletrônica). |
| `navegador` | text | sim |  |  | identificação | Navegador usado na assinatura (prova da assinatura eletrônica). |
| `registrado_por` | uuid | sim |  | → usuarios (set null) | identificação | Usuário que lançou a assinatura na estação da mesa ou a partir do papel. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `retirada_em` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_mocao_assinaturas_meio_check` `CHECK ((meio = ANY (ARRAY['link'::text, 'estacao'::text, 'papel'::text])))`; `congresso_mocao_assinaturas_modalidade_check` `CHECK ((modalidade = ANY (ARRAY['presencial'::text, 'distancia'::text])))`; `congresso_mocao_assinaturas_nivel_check` `CHECK (((nivel IS NULL) OR (nivel = ANY (ARRAY['A'::text, 'B'::text, 'C'::text, 'D'::text, 'E'::text]))))`; `congresso_mocao_assinaturas_versao_check` `CHECK ((versao > 0))`

Índices: `congresso_mocao_assinaturas_mocao`, `congresso_mocao_assinaturas_pkey`, `congresso_mocao_assinaturas_uma`

## congresso_mocao_eventos

Trilha da moção (criação, nova versão, assinatura retirada, protocolo, habilitação, resultado). Só inserção.

- **LGPD:** identificação · titulares: proponentes e comissão de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `mocao_id` | uuid | não |  | → congresso_mocoes (**cascade**) |  |  |
| `acao` | text | não |  |  |  |  |
| `detalhe` | jsonb | não | `'{}'::jsonb` |  |  |  |
| `autor` | text | sim |  |  | identificação | Nome de quem fez o ato. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `congresso_mocao_eventos_mocao`, `congresso_mocao_eventos_pkey`

## congresso_mocoes

Moções do congresso: texto com versão e hash, base de origem, proponente, código público do QR, situação e o limiar de assinaturas calculado e gravado no protocolo.

- **LGPD:** **sensível: sindical** · titulares: proponentes de moções em congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `numero` | integer | não |  |  |  |  |
| `codigo` | text | não |  |  | nenhum | Código público da moção (QR e verificação). Não dá acesso a assinar: a assinatura exige o link pessoal ou a estação da mesa. |
| `tipo` | text | sim |  |  |  |  |
| `titulo` | text | não |  |  |  |  |
| `destinatario` | text | sim |  |  |  |  |
| `texto` | text | não |  |  |  |  |
| `versao` | integer | não | `1` |  |  |  |
| `texto_hash` | text | não |  |  | nenhum | SHA-256 do texto da versão atual; cada assinatura grava o hash do texto que leu. |
| `unidade_id` | uuid | sim |  | → congresso_unidades (set null) |  |  |
| `proponente_id` | uuid | sim |  | → congresso_participantes (set null) | **sensível: sindical** | Participante que apresentou a moção (nulo quando a comissão registrou). |
| `proponente_nome` | text | sim |  |  | **sensível: sindical** | Nome de quem apresentou (participante ou usuário do painel). |
| `situacao` | text | não | `'coleta'::text` |  |  |  |
| `protocolada_em` | timestamp with time zone | sim |  |  |  |  |
| `limiar` | jsonb | sim |  |  | nenhum | Limiar gravado no protocolo: alternativas (número, percentual), exigido, atingido e o denominador daquele momento. |
| `decisao_motivo` | text | sim |  |  | nenhum | Motivo da habilitação ou da não habilitação pela comissão. |
| `decidida_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem decidiu a habilitação. |
| `decidida_em` | timestamp with time zone | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_mocoes_numero_check` `CHECK ((numero > 0))`; `congresso_mocoes_situacao_check` `CHECK ((situacao = ANY (ARRAY['coleta'::text, 'protocolada'::text, 'habilitada'::text, 'nao_habilitada'::text, 'aprovada'::text, 'rejeitada'::text, 'retirada'::text])))`; `congresso_mocoes_texto_check` `CHECK ((length(TRIM(BOTH FROM texto)) > 0))`; `congresso_mocoes_titulo_check` `CHECK ((length(TRIM(BOTH FROM titulo)) > 0))`; `congresso_mocoes_versao_check` `CHECK ((versao > 0))`

Índices: `congresso_mocoes_codigo`, `congresso_mocoes_numero`, `congresso_mocoes_pkey`

## congresso_orcamento

Linhas do orçamento do congresso por categoria, com o valor previsto e se entram no rateio entre as entidades.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `categoria` | text | não |  |  |  |  |
| `descricao` | text | não |  |  | nenhum | Descrição da linha do orçamento. |
| `previsto` | numeric(14,2) | não | `0` |  |  |  |
| `ratear` | boolean | não | `true` |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_orcamento_categoria_check` `CHECK ((categoria = ANY (ARRAY['hospedagem'::text, 'transporte'::text, 'alimentacao'::text, 'local'::text, 'material'::text, 'outros'::text])))`; `congresso_orcamento_descricao_check` `CHECK ((length(TRIM(BOTH FROM descricao)) > 0))`; `congresso_orcamento_previsto_check` `CHECK ((previsto >= (0)::numeric))`

Índices: `congresso_orcamento_congresso`, `congresso_orcamento_pkey`

## congresso_papeis

Papéis do congresso (delegado, nato, suplente, observador, convidado…) com a matriz de direitos em jsonb (voz, voto, assinar moção, candidatar-se, quórum…).

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `nome` | text | não |  |  |  |  |
| `categoria` | text | não | `'outro'::text` |  |  |  |
| `cor` | text | sim |  |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `direitos` | jsonb | não | `'{}'::jsonb` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `inscricao_publica` | boolean | não | `false` |  | nenhum | O papel aparece como opção na inscrição pública (ex.: delegado, observador). |

Checks: `congresso_papeis_categoria_check` `CHECK ((categoria = ANY (ARRAY['delegado'::text, 'suplente'::text, 'nato'::text, 'observador'::text, 'convidado'::text, 'expositor'::text, 'assessor'::text, 'imprensa'::text, 'equipe'::text, 'comissao'::text, 'outro'::text])))`; `congresso_papeis_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`

Índices: `congresso_papeis_nome`, `congresso_papeis_pkey`

## congresso_participante_historico

Trilha de cada participante (só inserção): inscrição, troca de papel ou base, lista de espera, cancelamento.

- **LGPD:** **sensível: sindical** · titulares: participantes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `participante_id` | uuid | sim |  | → congresso_participantes (set null) |  |  |
| `acao` | text | não |  |  |  |  |
| `detalhe` | jsonb | não | `'{}'::jsonb` |  | **sensível: sindical** | O que mudou (antes e depois). |
| `autor_id` | uuid | sim |  | → usuarios (set null) | identificação | Quem fez a alteração. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `congresso_participante_historico_pessoa`, `congresso_participante_historico_pkey`

## congresso_participantes

Pessoas do congresso: delegados, natos, suplentes, observadores, convidados. Podem ser filiados ou não. A participação revela atuação sindical.

- **LGPD:** identificação, **sensível: sindical** · titulares: delegados, observadores e convidados de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `congresso_participantes_ensaio_ficticio` → `congresso_participantes_ensaio_ficticio`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `nome` | text | não |  |  | identificação | Nome civil. |
| `nome_social` | text | sim |  |  | identificação | Nome social, usado no crachá e nas listas quando informado. |
| `cpf` | text | sim |  |  | identificação | CPF só com dígitos, para evitar duplicidade e conferir no credenciamento. |
| `email` | text | sim |  |  | identificação | E-mail para o link pessoal e avisos do congresso. |
| `telefone` | text | sim |  |  | identificação | Telefone de contato. |
| `genero` | text | sim |  |  | identificação | Gênero declarado, usado só para conferir cotas e paridade. |
| `filiacao_id` | uuid | sim |  | → filiacoes (set null) | **sensível: sindical** | Filiado correspondente, quando houver. |
| `usuario_id` | uuid | sim |  | → usuarios (set null) | identificação | Usuário do Confluir correspondente (ex.: diretor nato). |
| `papel_id` | uuid | sim |  | → congresso_papeis (set null) | **sensível: sindical** | Papel no congresso (define os direitos). |
| `unidade_id` | uuid | sim |  | → congresso_unidades (set null) | **sensível: sindical** | Base, entidade ou segmento que a pessoa representa. |
| `grupo_id` | uuid | sim |  | → congresso_grupos (set null) |  |  |
| `titular_id` | uuid | sim |  | → congresso_participantes (set null) | nenhum | Para suplentes: o titular a quem a pessoa substitui. |
| `situacao` | text | não | `'inscrito'::text` |  | nenhum | inscrito, confirmado, lista_espera, recusado ou cancelado. |
| `origem` | text | não | `'manual'::text` |  | nenhum | Como entrou: manual, nato, inscricao, planilha, indicacao, ata ou copia. |
| `inscrito_em` | timestamp with time zone | não | `now()` |  | nenhum | Horário da inscrição; decide a ordem quando o regimento define delegados por ordem de inscrição. |
| `acessibilidade` | text | sim |  |  | **sensível: saúde** | Necessidade de acessibilidade informada pela pessoa. Pode revelar deficiência: mostrar só a quem organiza. |
| `observacao` | text | sim |  |  | identificação | Observação interna da comissão. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `token_hash` | text | sim |  |  | **credencial (nunca exportar)** | SHA-256 do token do link pessoal (/congresso/eu/<token>). O token em claro só existe no link enviado. |
| `token_gerado_em` | timestamp with time zone | sim |  |  | nenhum | Quando o link pessoal atual foi gerado; gerar outro invalida o anterior. |
| `aceite_em` | timestamp with time zone | sim |  |  | nenhum | Ciência do tratamento de dados na inscrição pública. |
| `inscricao_ip` | text | sim |  |  | identificação | IP da inscrição pública, para apurar abuso (ex.: inscrições em massa). |
| `credenciado_em` | timestamp with time zone | sim |  |  | nenhum | Quando a pessoa foi credenciada (uma vez por congresso). Nulo = não credenciada. |
| `credenciado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem credenciou na mesa. |
| `documento_conferido` | boolean | não | `false` |  | nenhum | A mesa conferiu documento com foto no credenciamento. |
| `modalidade` | text | não | `'presencial'::text` |  | nenhum | presencial ou distancia: define que atos a pessoa pode fazer e com que prova (local da decisão). |

Checks: `congresso_participantes_cpf_check` `CHECK (((cpf IS NULL) OR (cpf ~ '^[0-9]{11}$'::text)))`; `congresso_participantes_modalidade` `CHECK ((modalidade = ANY (ARRAY['presencial'::text, 'distancia'::text])))`; `congresso_participantes_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `congresso_participantes_origem_check` `CHECK ((origem = ANY (ARRAY['manual'::text, 'nato'::text, 'inscricao'::text, 'planilha'::text, 'indicacao'::text, 'ata'::text, 'copia'::text])))`; `congresso_participantes_situacao_check` `CHECK ((situacao = ANY (ARRAY['inscrito'::text, 'confirmado'::text, 'lista_espera'::text, 'recusado'::text, 'cancelado'::text])))`

Índices: `congresso_participantes_cpf`, `congresso_participantes_filiacao`, `congresso_participantes_ordem`, `congresso_participantes_pkey`, `congresso_participantes_token`

## congresso_pesquisa_participacoes

Quem já respondeu à pesquisa de avaliação do congresso, separado da resposta, para cada pessoa responder uma vez.

- **LGPD:** identificação · titulares: participantes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `congresso_pesquisa_participacoes_pkey`, `congresso_pesquisa_participacoes_uma`

## congresso_pesquisa_perguntas

Perguntas da pesquisa de avaliação de cada edição do congresso: texto, tipo (nota de 1 a 5, escolha, sim/não, texto livre), opções e ordem.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `texto` | text | não |  |  |  |  |
| `tipo` | text | não | `'nota'::text` |  |  |  |
| `opcoes` | text[] | não | `'{}'::text[]` |  |  |  |
| `obrigatoria` | boolean | não | `false` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_pesquisa_perguntas_texto_check` `CHECK (((length(TRIM(BOTH FROM texto)) >= 1) AND (length(TRIM(BOTH FROM texto)) <= 300)))`; `congresso_pesquisa_perguntas_tipo_check` `CHECK ((tipo = ANY (ARRAY['nota'::text, 'escolha'::text, 'sim_nao'::text, 'texto'::text])))`

Índices: `congresso_pesquisa_perguntas_congresso`, `congresso_pesquisa_perguntas_pkey`

## congresso_pesquisa_respostas

Respostas da pesquisa de avaliação do congresso, sem pessoa e sem hora; a tabela não passa pela auditoria (mesmo desenho do voto secreto, ADR 0021). O texto livre pode conter opinião de quem respondeu.

- **LGPD:** identificação · titulares: participantes de congressos (respostas anônimas)
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `respostas` | jsonb | não | `'{}'::jsonb` |  | identificação | Resposta a cada pergunta (pergunta → nota, opção ou texto), sem identificar quem respondeu. |

Índices: `congresso_pesquisa_respostas_congresso`, `congresso_pesquisa_respostas_pkey`

## congresso_plenaria_estado

Estado da mesa da plenária: sessão em curso, inscrições abertas, assunto em debate e início da rodada de inscrições.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `sessao_id` | uuid | sim |  | → congresso_sessoes (set null) |  |  |
| `inscricoes_abertas` | boolean | não | `true` |  |  |  |
| `assunto` | text | sim |  |  |  |  |
| `rodada_desde` | timestamp with time zone | não | `now()` |  |  |  |
| `atualizado_em` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `congresso_plenaria_estado_pkey`

## congresso_poderes_casos

Casos da comissão de verificação de poderes: impugnação de credencial, recurso contra recusa ou lista de espera e pedido de exceção, com a decisão, o efeito aplicado e o recurso à plenária.

- **LGPD:** **sensível: sindical** · titulares: participantes do congresso
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `numero` | integer | não |  |  | nenhum | Número do caso no congresso (1, 2, 3…), para citar na plenária e na ata. |
| `tipo` | text | não |  |  | nenhum | impugnacao (contesta a credencial de alguém), recurso (de quem teve a inscrição ou a credencial negada) ou excecao (pede exceção à regra). |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `pedido` | text | não | `'outro'::text` |  | nenhum | O que se pede: descredenciar, credenciar, confirmar a inscrição, trocar o papel ou outro (sem efeito automático). |
| `papel_pedido_id` | uuid | sim |  | → congresso_papeis (set null) |  |  |
| `motivo` | text | não |  |  | **sensível: sindical** | Razões de quem apresentou o caso. |
| `autor_nome` | text | sim |  |  | identificação | Quem apresentou o caso (pessoa, delegação ou chapa). |
| `autor_participante_id` | uuid | sim |  | → congresso_participantes (set null) |  |  |
| `canal` | text | não | `'mesa'::text` |  |  |  |
| `registrado_por` | text | sim |  |  | identificação | Quem registrou o caso no sistema. |
| `situacao` | text | não | `'aberto'::text` |  |  |  |
| `decisao` | text | sim |  |  | **sensível: sindical** | Fundamentação da decisão da comissão. |
| `decidido_por` | text | sim |  |  | identificação | Quem registrou a decisão. |
| `decidido_em` | timestamp with time zone | sim |  |  |  |  |
| `efeito` | jsonb | sim |  |  | nenhum | O que a decisão mudou no participante (situação, credencial, papel) e o estado anterior, para a plenária poder reformar. |
| `plenaria` | text | sim |  |  | nenhum | Recurso à plenária: pendente, mantida (a decisão da comissão vale) ou reformada (desfeita). |
| `plenaria_obs` | text | sim |  |  | nenhum | Registro da deliberação da plenária sobre o recurso. |
| `plenaria_favor` | integer | sim |  |  |  |  |
| `plenaria_contra` | integer | sim |  |  |  |  |
| `plenaria_abstencoes` | integer | sim |  |  |  |  |
| `plenaria_em` | timestamp with time zone | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_poderes_casos_canal_check` `CHECK ((canal = ANY (ARRAY['mesa'::text, 'link'::text])))`; `congresso_poderes_casos_motivo_check` `CHECK ((length(TRIM(BOTH FROM motivo)) > 0))`; `congresso_poderes_casos_numero_check` `CHECK ((numero > 0))`; `congresso_poderes_casos_pedido_check` `CHECK ((pedido = ANY (ARRAY['descredenciar'::text, 'credenciar'::text, 'confirmar'::text, 'trocar_papel'::text, 'outro'::text])))`; `congresso_poderes_casos_plenaria_abstencoes_check` `CHECK ((plenaria_abstencoes >= 0))`; `congresso_poderes_casos_plenaria_check` `CHECK ((plenaria = ANY (ARRAY['pendente'::text, 'mantida'::text, 'reformada'::text])))`; `congresso_poderes_casos_plenaria_contra_check` `CHECK ((plenaria_contra >= 0))`; `congresso_poderes_casos_plenaria_favor_check` `CHECK ((plenaria_favor >= 0))`; `congresso_poderes_casos_situacao_check` `CHECK ((situacao = ANY (ARRAY['aberto'::text, 'deferido'::text, 'indeferido'::text, 'retirado'::text])))`; `congresso_poderes_casos_tipo_check` `CHECK ((tipo = ANY (ARRAY['impugnacao'::text, 'recurso'::text, 'excecao'::text])))`

Índices: `congresso_poderes_casos_numero`, `congresso_poderes_casos_participante`, `congresso_poderes_casos_pkey`

## congresso_presenca_lotes

Lista de presença em papel lançada de uma vez numa sessão: hora de entrada, quantas presenças entraram, quantas já estavam e quantas foram recusadas, a foto da lista e quem lançou; desfazer apaga só as presenças que o lote criou.

- **LGPD:** identificação · titulares: usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `sessao_id` | uuid | não |  | → congresso_sessoes (**cascade**) |  |  |
| `entrada_em` | timestamp with time zone | não |  |  |  |  |
| `lancadas` | integer | não | `0` |  |  |  |
| `ja_presentes` | integer | não | `0` |  |  |  |
| `recusadas` | integer | não | `0` |  |  |  |
| `anexo_id` | uuid | sim |  | → congresso_anexos (set null) |  |  |
| `lancado_por` | text | sim |  |  | identificação | Quem lançou a lista. |
| `lancado_por_id` | uuid | sim |  | → usuarios (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `desfeito_em` | timestamp with time zone | sim |  |  |  |  |
| `desfeito_por` | text | sim |  |  | identificação | Quem desfez o lote. |

Índices: `congresso_presenca_lotes_pkey`, `congresso_presenca_lotes_sessao`

## congresso_presencas

Presença por sessão: entrada, saída, meio (porta, código da sala, chamada, estação, virtual, papel) e nível de prova de que a pessoa estava no local.

- **LGPD:** **sensível: sindical** · titulares: participantes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `sessao_id` | uuid | não |  | → congresso_sessoes (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `entrada_em` | timestamp with time zone | não | `now()` |  |  |  |
| `saida_em` | timestamp with time zone | sim |  |  |  |  |
| `metodo` | text | não |  |  |  |  |
| `nivel` | text | não |  |  |  |  |
| `modalidade` | text | não | `'presencial'::text` |  |  |  |
| `registrado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem registrou (nulo quando a própria pessoa leu o código da sala). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `lote_id` | uuid | sim |  | → congresso_presenca_lotes (set null) | nenhum | Lista em papel lançada de uma vez que criou esta presença (nulo nas demais). |

Checks: `congresso_presencas_metodo_check` `CHECK ((metodo = ANY (ARRAY['porta'::text, 'codigo_sala'::text, 'chamada'::text, 'estacao'::text, 'virtual'::text, 'papel'::text])))`; `congresso_presencas_modalidade_check` `CHECK ((modalidade = ANY (ARRAY['presencial'::text, 'distancia'::text])))`; `congresso_presencas_nivel_check` `CHECK ((nivel = ANY (ARRAY['A'::text, 'B'::text, 'C'::text, 'D'::text, 'E'::text])))`

Índices: `congresso_presencas_congresso`, `congresso_presencas_lote`, `congresso_presencas_pkey`, `congresso_presencas_um`

## congresso_proposta_origens

De quais propostas uma proposta fundida nasceu, para rastrear qualquer resolução até o apontamento inicial.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `proposta_id` | uuid | não |  | → congresso_propostas (**cascade**) |  |  |
| `origem_id` | uuid | não |  | → congresso_propostas (**cascade**) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_proposta_origens_diferentes` `CHECK ((proposta_id <> origem_id))`

Índices: `congresso_proposta_origens_pkey`, `congresso_proposta_origens_um`

## congresso_proposta_versoes

Cada versão do texto de uma proposta, com o motivo (grupo, consolidação, fusão, plenária). Só inserção: texto nunca é sobrescrito.

- **LGPD:** identificação · titulares: relatores de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `proposta_id` | uuid | não |  | → congresso_propostas (**cascade**) |  |  |
| `versao` | integer | não |  |  |  |  |
| `texto` | text | não |  |  |  |  |
| `motivo` | text | não | `'criada'::text` |  |  |  |
| `autor` | text | sim |  |  | identificação | Nome de quem registrou a versão. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_proposta_versoes_motivo_check` `CHECK ((motivo = ANY (ARRAY['criada'::text, 'grupo'::text, 'consolidacao'::text, 'fusao'::text, 'plenaria'::text, 'correcao'::text, 'redacao_ia'::text])))`; `congresso_proposta_versoes_versao_check` `CHECK ((versao > 0))`

Índices: `congresso_proposta_versoes_pkey`, `congresso_proposta_versoes_um`

## congresso_propostas

Propostas do congresso: caderno de teses, etapas anteriores, novas no grupo ou em plenária, e as nascidas de fusão. O texto atual é a última versão; a autoria é do grupo ou da origem, não de pessoa.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `numero` | integer | não |  |  |  |  |
| `eixo_id` | uuid | sim |  | → congresso_eixos (set null) |  |  |
| `grupo_id` | uuid | sim |  | → congresso_grupos (set null) |  |  |
| `origem` | text | não | `'grupo'::text` |  |  |  |
| `origem_descricao` | text | sim |  |  |  |  |
| `abrangencia` | text | sim |  |  |  |  |
| `texto` | text | não |  |  | nenhum | Texto da versão atual (cópia da última linha de congresso_proposta_versoes). |
| `versao` | integer | não | `1` |  |  |  |
| `situacao` | text | não | `'em_debate'::text` |  |  |  |
| `classificacao` | text | sim |  |  |  |  |
| `fundida_em` | uuid | sim |  | → congresso_propostas (set null) |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `destaque_por` | text | sim |  |  | identificação | Quem pediu destaque na plenária, quando o regimento manda registrar o nome. |
| `destaque_em` | timestamp with time zone | sim |  |  |  |  |
| `criada_por` | text | sim |  |  | identificação | Quem registrou a proposta no sistema (relator ou usuário do painel). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `percentual_origem` | numeric(5,2) | sim |  |  | nenhum | Percentual a favor que a proposta obteve na etapa de origem (quando veio de outra etapa). |
| `origem_proposta_id` | uuid | sim |  | → congresso_propostas (set null) | nenhum | Proposta da etapa anterior de onde esta veio (rastro entre etapas). |

Checks: `congresso_propostas_classificacao_check` `CHECK (((classificacao IS NULL) OR (classificacao = ANY (ARRAY['consenso'::text, 'debate'::text]))))`; `congresso_propostas_numero_check` `CHECK ((numero > 0))`; `congresso_propostas_origem_check` `CHECK ((origem = ANY (ARRAY['caderno'::text, 'etapa_anterior'::text, 'documento'::text, 'grupo'::text, 'plenaria'::text, 'fusao'::text])))`; `congresso_propostas_situacao_check` `CHECK ((situacao = ANY (ARRAY['em_debate'::text, 'entregue'::text, 'fundida'::text, 'plenaria'::text, 'aprovada'::text, 'rejeitada'::text, 'retirada'::text, 'anais'::text])))`; `congresso_propostas_texto_check` `CHECK ((length(TRIM(BOTH FROM texto)) > 0))`; `congresso_propostas_versao_check` `CHECK ((versao > 0))`

Índices: `congresso_propostas_eixo`, `congresso_propostas_grupo`, `congresso_propostas_numero`, `congresso_propostas_origem_unica`, `congresso_propostas_pkey`

## congresso_rateio_entidades

Quanto cada entidade deve no fechamento do rateio das despesas (com a quantidade que serviu de base) e o pagamento registrado. Não bloqueia o credenciamento.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `rateio_id` | uuid | não |  | → congresso_rateios (**cascade**) |  |  |
| `unidade_id` | uuid | sim |  | → congresso_unidades (set null) |  |  |
| `entidade` | text | não |  |  | nenhum | Nome da entidade no instante do fechamento. |
| `quantidade` | integer | não | `0` |  |  |  |
| `valor` | numeric(14,2) | não |  |  |  |  |
| `pago_em` | date | sim |  |  |  |  |
| `pago_valor` | numeric(14,2) | sim |  |  |  |  |
| `pago_obs` | text | sim |  |  | nenhum | Observação do pagamento (ex.: comprovante, forma). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_rateio_entidades_pago_valor_check` `CHECK (((pago_valor IS NULL) OR (pago_valor >= (0)::numeric)))`; `congresso_rateio_entidades_valor_check` `CHECK ((valor >= (0)::numeric))`

Índices: `congresso_rateio_entidades_pkey`, `congresso_rateio_entidades_rateio`, `congresso_rateio_entidades_unidade`

## congresso_rateios

Fechamento do rateio das despesas do congresso entre as entidades: a base (inscritos, credenciados ou partes iguais), de onde veio o total (previsto no orçamento ou informado) e quem fechou; reabrir exige motivo e o fechamento antigo fica.

- **LGPD:** identificação · titulares: usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `base` | text | não |  |  |  |  |
| `origem` | text | não |  |  |  |  |
| `total` | numeric(14,2) | não |  |  |  |  |
| `linhas` | jsonb | não | `'[]'::jsonb` |  | nenhum | Linhas do orçamento que entraram no total, como estavam no fechamento (categoria, descrição, previsto): o demonstrativo não muda se o orçamento for editado depois. |
| `fechado_por` | text | sim |  |  | identificação | Quem fechou o rateio. |
| `fechado_por_id` | uuid | sim |  | → usuarios (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `reaberto_em` | timestamp with time zone | sim |  |  |  |  |
| `reaberto_por` | text | sim |  |  | identificação | Quem reabriu o rateio. |
| `motivo_reabertura` | text | sim |  |  | nenhum | Por que o rateio foi reaberto. |

Checks: `congresso_rateios_base_check` `CHECK ((base = ANY (ARRAY['inscritos'::text, 'credenciados'::text, 'partes_iguais'::text])))`; `congresso_rateios_origem_check` `CHECK ((origem = ANY (ARRAY['previsto'::text, 'informado'::text])))`; `congresso_rateios_reabertura` `CHECK (((reaberto_em IS NULL) OR (length(TRIM(BOTH FROM COALESCE(motivo_reabertura, ''::text))) > 0)))`; `congresso_rateios_total_check` `CHECK ((total >= (0)::numeric))`

Índices: `congresso_rateios_pkey`, `congresso_rateios_vigente`

## congresso_regimento_destaques

Destaques à proposta de regimento apreciados na plenária: artigo, redação proposta, autor e resultado.

- **LGPD:** **sensível: sindical** · titulares: autores de destaques
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `versao_id` | uuid | não |  | → congresso_regimento_versoes (**cascade**) |  |  |
| `numero` | integer | não |  |  | nenhum | Número do destaque na versão (1, 2, 3…). |
| `artigo` | text | sim |  |  | nenhum | Artigo, parágrafo ou inciso destacado. |
| `texto_proposto` | text | não |  |  | nenhum | Redação proposta pelo destaque (nova, supressão ou acréscimo). |
| `autor` | text | sim |  |  | **sensível: sindical** | Quem apresentou o destaque (pessoa ou delegação). |
| `situacao` | text | não | `'pendente'::text` |  | nenhum | pendente, aprovado, rejeitado ou retirado pelo autor. |
| `forma` | text | sim |  |  |  |  |
| `favor` | integer | sim |  |  |  |  |
| `contra` | integer | sim |  |  |  |  |
| `abstencoes` | integer | sim |  |  |  |  |
| `explicacao` | text | sim |  |  | nenhum | Resultado da votação explicado pela maioria exigida. |
| `decidido_em` | timestamp with time zone | sim |  |  |  |  |
| `registrado_por` | text | sim |  |  | identificação | Quem registrou o destaque ou o resultado. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_regimento_destaques_abstencoes_check` `CHECK ((abstencoes >= 0))`; `congresso_regimento_destaques_contra_check` `CHECK ((contra >= 0))`; `congresso_regimento_destaques_favor_check` `CHECK ((favor >= 0))`; `congresso_regimento_destaques_forma_check` `CHECK ((forma = ANY (ARRAY['sem_oposicao'::text, 'visual'::text, 'contagem'::text, 'urna'::text])))`; `congresso_regimento_destaques_numero_check` `CHECK ((numero > 0))`; `congresso_regimento_destaques_situacao_check` `CHECK ((situacao = ANY (ARRAY['pendente'::text, 'aprovado'::text, 'rejeitado'::text, 'retirado'::text])))`; `congresso_regimento_destaques_texto_proposto_check` `CHECK ((length(TRIM(BOTH FROM texto_proposto)) > 0))`

Índices: `congresso_regimento_destaques_numero`, `congresso_regimento_destaques_pkey`

## congresso_regimento_versoes

Versões do regimento do congresso: proposta da comissão, versão aprovada e alterações posteriores, com o texto, a versão da configuração em vigor e a decisão.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `numero` | integer | não |  |  | nenhum | Número da versão no congresso (1, 2, 3…). |
| `tipo` | text | não |  |  | nenhum | proposta (da comissão, para apreciação), aprovada (pela plenária ou pelo órgão) ou alteracao (mudança depois de aprovado). |
| `origem` | text | não | `'comissao'::text` |  | nenhum | De onde veio o texto: comissao, edicao_anterior (copiado ao criar a edição), plenaria ou orgao (outro órgão aprovou). |
| `texto` | text | sim |  |  | nenhum | Texto do regimento nesta versão. |
| `arquivo_nome` | text | sim |  |  | nenhum | Nome do arquivo de onde o texto foi lido, se veio de arquivo. |
| `config_versao` | integer | sim |  |  | nenhum | Versão da configuração do congresso em vigor quando esta versão foi registrada (a aprovada congela as regras). |
| `forma` | text | sim |  |  | nenhum | Como foi votada: sem_oposicao, visual (crachá erguido), contagem ou urna. |
| `favor` | integer | sim |  |  |  |  |
| `contra` | integer | sim |  |  |  |  |
| `abstencoes` | integer | sim |  |  |  |  |
| `explicacao` | text | sim |  |  | nenhum | Resultado da votação explicado pela maioria exigida. |
| `deliberacao` | text | sim |  |  | nenhum | Deliberação que aprovou ou alterou o regimento (ata, resolução). |
| `obs` | text | sim |  |  | nenhum | Observações da comissão sobre a versão. |
| `decidido_em` | timestamp with time zone | sim |  |  |  |  |
| `registrado_por` | text | sim |  |  | identificação | Quem registrou a versão no sistema. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_regimento_versoes_abstencoes_check` `CHECK ((abstencoes >= 0))`; `congresso_regimento_versoes_contra_check` `CHECK ((contra >= 0))`; `congresso_regimento_versoes_favor_check` `CHECK ((favor >= 0))`; `congresso_regimento_versoes_forma_check` `CHECK ((forma = ANY (ARRAY['sem_oposicao'::text, 'visual'::text, 'contagem'::text, 'urna'::text])))`; `congresso_regimento_versoes_numero_check` `CHECK ((numero > 0))`; `congresso_regimento_versoes_origem_check` `CHECK ((origem = ANY (ARRAY['comissao'::text, 'edicao_anterior'::text, 'plenaria'::text, 'orgao'::text])))`; `congresso_regimento_versoes_tipo_check` `CHECK ((tipo = ANY (ARRAY['proposta'::text, 'aprovada'::text, 'alteracao'::text])))`

Índices: `congresso_regimento_versoes_numero`, `congresso_regimento_versoes_pkey`

## congresso_relatos

Relato de cada delegado na volta de um evento externo, enviado pelo link pessoal.

- **LGPD:** **sensível: sindical** · titulares: delegados da entidade
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `texto` | text | não |  |  | **sensível: sindical** | Texto do relato do delegado. |
| `enviado_em` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_relatos_texto_check` `CHECK ((length(TRIM(BOTH FROM texto)) > 0))`

Índices: `congresso_relatos_pkey`, `congresso_relatos_um`

## congresso_resolucao_eventos

Acompanhamento de cada resolução: mudança de situação, vínculo, nota. Só inserção.

- **LGPD:** identificação · titulares: comissão e responsáveis
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `resolucao_id` | uuid | não |  | → congresso_resolucoes (**cascade**) |  |  |
| `acao` | text | não |  |  |  |  |
| `situacao` | text | sim |  |  |  |  |
| `detalhe` | text | sim |  |  |  |  |
| `autor` | text | sim |  |  | identificação | Quem registrou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `congresso_resolucao_eventos_pkey`, `congresso_resolucao_eventos_resolucao`

## congresso_resolucoes

Resoluções do congresso: o texto aprovado (de uma proposta, de uma moção ou avulsa), marca de reservada (fora do caderno público, como estratégia de luta), destino, responsável, prazo, situação do cumprimento e vínculo com negociação ou ofício.

- **LGPD:** identificação · titulares: responsáveis pelas resoluções
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `numero` | integer | não |  |  |  |  |
| `proposta_id` | uuid | sim |  | → congresso_propostas (set null) |  |  |
| `mocao_id` | uuid | sim |  | → congresso_mocoes (set null) |  |  |
| `eixo_id` | uuid | sim |  | → congresso_eixos (set null) |  |  |
| `titulo` | text | sim |  |  |  |  |
| `texto` | text | não |  |  | nenhum | Texto aprovado, congelado no momento da geração. |
| `reservada` | boolean | não | `false` |  | nenhum | Resolução reservada: não sai no caderno público, na página do congresso nem na busca entre edições fora do painel. |
| `destino` | text | não | `'registro'::text` |  |  |  |
| `responsavel` | text | sim |  |  | identificação | Quem responde pelo encaminhamento (pessoa, diretoria ou departamento). |
| `prazo` | date | sim |  |  |  |  |
| `situacao` | text | não | `'a_encaminhar'::text` |  |  |  |
| `negociacao_id` | uuid | sim |  | → negociacoes (set null) |  |  |
| `oficio_id` | uuid | sim |  | → oficios (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_resolucoes_destino_check` `CHECK ((destino = ANY (ARRAY['registro'::text, 'pauta_act'::text, 'plano_lutas'::text, 'oficio'::text, 'direcao'::text, 'etapa_seguinte'::text])))`; `congresso_resolucoes_numero_check` `CHECK ((numero > 0))`; `congresso_resolucoes_situacao_check` `CHECK ((situacao = ANY (ARRAY['a_encaminhar'::text, 'em_andamento'::text, 'cumprida'::text, 'parcial'::text, 'nao_cumprida'::text, 'prejudicada'::text])))`; `congresso_resolucoes_texto_check` `CHECK ((length(TRIM(BOTH FROM texto)) > 0))`

Índices: `congresso_resolucoes_mocao`, `congresso_resolucoes_numero`, `congresso_resolucoes_pkey`, `congresso_resolucoes_proposta`

## congresso_sessoes

Sessões do programa (plenária, mesa, grupo, setorial, atividade conjunta…), com horário.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `tipo` | text | não | `'plenaria'::text` |  |  |  |
| `titulo` | text | não |  |  |  |  |
| `inicio` | timestamp with time zone | sim |  |  |  |  |
| `fim` | timestamp with time zone | sim |  |  |  |  |
| `grupo_id` | uuid | sim |  | → congresso_grupos (set null) |  |  |
| `eixo_id` | uuid | sim |  | → congresso_eixos (set null) |  |  |
| `local` | text | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `segredo` | text | sim |  |  | **credencial (nunca exportar)** | Semente do código da sala, que muda a cada poucos segundos (prova de presença nível C). Nunca sai do servidor. |

Checks: `congresso_sessoes_horario` `CHECK (((fim IS NULL) OR (inicio IS NULL) OR (fim >= inicio)))`; `congresso_sessoes_tipo_check` `CHECK ((tipo = ANY (ARRAY['credenciamento'::text, 'plenaria'::text, 'mesa_debate'::text, 'grupo'::text, 'setorial'::text, 'atividade_conjunta'::text, 'cultural'::text, 'eleicao'::text, 'outra'::text])))`; `congresso_sessoes_titulo_check` `CHECK ((length(TRIM(BOTH FROM titulo)) > 0))`

Índices: `congresso_sessoes_congresso`, `congresso_sessoes_pkey`

## congresso_substituicoes

Suplente que assume no lugar de um titular, com quem autorizou. Desfazer não apaga: marca desfeita_em.

- **LGPD:** **sensível: sindical** · titulares: delegados e suplentes de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `titular_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `suplente_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `motivo` | text | sim |  |  |  |  |
| `autorizado_por` | text | sim |  |  | identificação | Nome de quem autorizou a troca (coordenação da base ou comissão), quando o regimento exige. |
| `registrado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem registrou na mesa. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `desfeita_em` | timestamp with time zone | sim |  |  |  |  |
| `desfeita_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem desfez a troca. |

Checks: `congresso_substituicoes_pessoas` `CHECK ((titular_id <> suplente_id))`

Índices: `congresso_substituicoes_pkey`, `congresso_substituicoes_suplente`, `congresso_substituicoes_titular`

## congresso_sugestoes_ia

Sugestões da IA na relatoria do congresso (redação, fusão, eixo, abrangência, competência, correlação entre grupos, síntese, triagem de moção, leitura do caderno e do regimento), com aceite ou recusa de quem revisou. Os textos enviados à IA vão sem nomes de pessoas.

- **LGPD:** identificação · titulares: relatores e comissão de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `lote` | uuid | não | `gen_random_uuid()` |  |  |  |
| `funcao` | text | não |  |  |  |  |
| `grupo_id` | uuid | sim |  | → congresso_grupos (**cascade**) |  |  |
| `mocao_id` | uuid | sim |  | → congresso_mocoes (**cascade**) |  |  |
| `proposta_ids` | uuid[] | não | `'{}'::uuid[]` |  |  |  |
| `conteudo` | jsonb | não | `'{}'::jsonb` |  | nenhum | O que a IA sugeriu (texto, propostas envolvidas, motivo, alertas). Não guarda nomes de pessoas. |
| `situacao` | text | não | `'pendente'::text` |  |  |  |
| `pedida_por` | text | sim |  |  | identificação | Nome de quem pediu a sugestão. |
| `decidida_por` | text | sim |  |  | identificação | Nome de quem aceitou ou recusou. |
| `decidida_em` | timestamp with time zone | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_sugestoes_ia_funcao_check` `CHECK ((funcao = ANY (ARRAY['refino'::text, 'mesclagem'::text, 'eixo'::text, 'abrangencia'::text, 'competencia'::text, 'correlacao'::text, 'sintese'::text, 'triagem_mocao'::text, 'caderno'::text, 'regimento'::text])))`; `congresso_sugestoes_ia_situacao_check` `CHECK ((situacao = ANY (ARRAY['pendente'::text, 'aceita'::text, 'ajustada'::text, 'recusada'::text, 'obsoleta'::text])))`

Índices: `congresso_sugestoes_ia_congresso`, `congresso_sugestoes_ia_pkey`, `congresso_sugestoes_ia_propostas`

## congresso_teses

Teses que a entidade leva a um evento externo (modo participa) e o resultado obtido lá.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `texto` | text | não |  |  |  |  |
| `eixo` | text | sim |  |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `resultado` | text | não | `'pendente'::text` |  |  |  |
| `observacao` | text | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_teses_resultado_check` `CHECK ((resultado = ANY (ARRAY['pendente'::text, 'aprovada'::text, 'aprovada_alterada'::text, 'rejeitada'::text, 'nao_apreciada'::text, 'retirada'::text])))`; `congresso_teses_texto_check` `CHECK ((length(TRIM(BOTH FROM texto)) > 0))`

Índices: `congresso_teses_congresso`, `congresso_teses_pkey`

## congresso_unidades

Bases, entidades, segmentos ou ramos que formam as delegações, com limite de delegados e número de sócios para o cálculo de vagas.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `tipo` | text | não | `'base'::text` |  |  |  |
| `nome` | text | não |  |  |  |  |
| `limite_delegados` | integer | sim |  |  |  |  |
| `socios` | integer | sim |  |  |  |  |
| `observacao` | text | sim |  |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `token_hash` | text | sim |  |  | **credencial (nunca exportar)** | SHA-256 do link da entidade (o link em claro só existe na mensagem enviada); gerar de novo invalida o anterior. |
| `link_gerado_em` | timestamp with time zone | sim |  |  | nenhum | Quando o link da entidade foi gerado. |
| `representante_nome` | text | sim |  |  | identificação | Representante legal que assinou a indicação da delegação. |
| `representante_cpf` | text | sim |  |  | identificação | CPF do representante legal que assinou a indicação. |
| `representante_cargo` | text | sim |  |  | identificação | Cargo do representante legal na entidade. |
| `indicacao_assinada_em` | timestamp with time zone | sim |  |  | nenhum | Quando o representante assinou a indicação. |
| `indicacao_hash` | text | sim |  |  | nenhum | SHA-256 da lista indicada no momento da assinatura: se a lista mudar, a assinatura deixa de valer. |
| `indicacao_ip` | text | sim |  |  | identificação | IP de onde a indicação foi assinada (prova da assinatura eletrônica). |
| `indicacao_navegador` | text | sim |  |  | identificação | Navegador usado na assinatura da indicação. |
| `taxa_paga_em` | date | sim |  |  | nenhum | Data do pagamento da taxa ou do rateio pela entidade. |
| `taxa_paga_valor` | numeric(12,2) | sim |  |  | nenhum | Valor pago pela entidade. |
| `taxa_obs` | text | sim |  |  | nenhum | Observação sobre o pagamento (comprovante, isenção). |

Checks: `congresso_unidades_limite_delegados_check` `CHECK (((limite_delegados IS NULL) OR (limite_delegados >= 0)))`; `congresso_unidades_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `congresso_unidades_socios_check` `CHECK (((socios IS NULL) OR (socios >= 0)))`; `congresso_unidades_tipo_check` `CHECK ((tipo = ANY (ARRAY['base'::text, 'entidade'::text, 'segmento'::text, 'ramo'::text, 'delegacao'::text])))`

Índices: `congresso_unidades_nome`, `congresso_unidades_pkey`, `congresso_unidades_token`

## congresso_urna_votos

Votos de cada chapa ou candidatura em cada urna, lançados na apuração.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `urna_id` | uuid | não |  | → congresso_urnas (**cascade**) |  |  |
| `chapa_id` | uuid | não |  | → congresso_chapas (**cascade**) |  |  |
| `votos` | integer | não | `0` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_urna_votos_votos_check` `CHECK ((votos >= 0))`

Índices: `congresso_urna_votos_pkey`, `congresso_urna_votos_um`

## congresso_urnas

Urnas da eleição: local, segmento, coordenador, abertura e encerramento, cédulas encontradas, brancos, nulos e ocorrências da apuração.

- **LGPD:** identificação
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `eleicao_id` | uuid | não |  | → congresso_eleicoes (**cascade**) |  |  |
| `nome` | text | não |  |  |  |  |
| `local` | text | sim |  |  |  |  |
| `unidade_id` | uuid | sim |  | → congresso_unidades (set null) |  |  |
| `coordenador_id` | uuid | sim |  | → congresso_participantes (set null) |  |  |
| `coordenador_nome` | text | sim |  |  | identificação | Coordenador ou mesário responsável pela urna. |
| `situacao` | text | não | `'preparada'::text` |  |  |  |
| `aberta_em` | timestamp with time zone | sim |  |  |  |  |
| `encerrada_em` | timestamp with time zone | sim |  |  |  |  |
| `apurada_em` | timestamp with time zone | sim |  |  |  |  |
| `cedulas` | integer | sim |  |  |  |  |
| `brancos` | integer | sim |  |  |  |  |
| `nulos` | integer | sim |  |  |  |  |
| `ocorrencias` | text | sim |  |  | nenhum | Ocorrências registradas na urna e na apuração (ata). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `congresso_urnas_brancos_check` `CHECK (((brancos IS NULL) OR (brancos >= 0)))`; `congresso_urnas_cedulas_check` `CHECK (((cedulas IS NULL) OR (cedulas >= 0)))`; `congresso_urnas_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `congresso_urnas_nulos_check` `CHECK (((nulos IS NULL) OR (nulos >= 0)))`; `congresso_urnas_situacao_check` `CHECK ((situacao = ANY (ARRAY['preparada'::text, 'aberta'::text, 'encerrada'::text, 'apurada'::text])))`

Índices: `congresso_urnas_eleicao`, `congresso_urnas_pkey`

## congresso_votacao_itens

Propostas de cada votação da plenária (uma, ou várias numa votação em bloco).

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `votacao_id` | uuid | não |  | → congresso_votacoes (**cascade**) |  |  |
| `proposta_id` | uuid | sim |  | → congresso_propostas (**cascade**) |  |  |
| `mocao_id` | uuid | sim |  | → congresso_mocoes (**cascade**) | nenhum | Moção votada (quando o item não é uma proposta). |

Checks: `congresso_votacao_itens_um_alvo` `CHECK (((proposta_id IS NULL) <> (mocao_id IS NULL)))`

Índices: `congresso_votacao_itens_mocao`, `congresso_votacao_itens_pkey`, `congresso_votacao_itens_proposta`, `congresso_votacao_itens_um`, `congresso_votacao_itens_um_mocao`

## congresso_votacoes

Resultado de cada votação da plenária (de uma proposta ou de um bloco): forma, contagem do crachá, maioria aplicada e resultado. Votos individuais não são guardados.

- **LGPD:** identificação · titulares: usuários que registram a votação
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `sessao_id` | uuid | sim |  | → congresso_sessoes (set null) |  |  |
| `tipo` | text | não | `'proposta'::text` |  |  |  |
| `forma` | text | não |  |  |  |  |
| `a_favor` | integer | sim |  |  |  |  |
| `contra` | integer | sim |  |  |  |  |
| `abstencao` | integer | sim |  |  |  |  |
| `maioria` | text | não |  |  |  |  |
| `base_votantes` | integer | sim |  |  |  |  |
| `resultado` | text | não |  |  |  |  |
| `observacao` | text | sim |  |  |  |  |
| `registrado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem lançou o resultado. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `desfeita_em` | timestamp with time zone | sim |  |  |  |  |
| `desfeita_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem desfez o lançamento. |

Checks: `congresso_votacoes_a_favor_check` `CHECK (((a_favor IS NULL) OR (a_favor >= 0)))`; `congresso_votacoes_abstencao_check` `CHECK (((abstencao IS NULL) OR (abstencao >= 0)))`; `congresso_votacoes_contra_check` `CHECK (((contra IS NULL) OR (contra >= 0)))`; `congresso_votacoes_forma_check` `CHECK ((forma = ANY (ARRAY['sem_oposicao'::text, 'visual'::text, 'contagem'::text, 'urna'::text, 'eletronica'::text])))`; `congresso_votacoes_resultado_check` `CHECK ((resultado = ANY (ARRAY['aprovada'::text, 'rejeitada'::text, 'empate'::text])))`; `congresso_votacoes_tipo_check` `CHECK ((tipo = ANY (ARRAY['proposta'::text, 'bloco'::text])))`

Índices: `congresso_votacoes_congresso`, `congresso_votacoes_pkey`

## congresso_votacoes_vivo

Votação eletrônica aberta pela mesa da plenária: item votado, sigilo (aberta ou secreta), simples ou priorização, base de votantes, abertura, fechamento e resultado.

- **LGPD:** identificação · titulares: mesa da plenária
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `sessao_id` | uuid | sim |  | → congresso_sessoes (set null) |  |  |
| `titulo` | text | não |  |  |  |  |
| `tipo` | text | não | `'simples'::text` |  |  |  |
| `sigilo` | text | não | `'secreta'::text` |  |  |  |
| `proposta_ids` | uuid[] | não | `'{}'::uuid[]` |  |  |  |
| `mocao_ids` | uuid[] | não | `'{}'::uuid[]` |  |  |  |
| `itens` | jsonb | não | `'[]'::jsonb` |  |  |  |
| `maximo_escolhas` | integer | sim |  |  |  |  |
| `base_votantes` | integer | sim |  |  |  |  |
| `aberta_em` | timestamp with time zone | não | `now()` |  |  |  |
| `aberta_por` | text | sim |  |  | identificação | Quem abriu a votação. |
| `fechada_em` | timestamp with time zone | sim |  |  |  |  |
| `fechada_por` | text | sim |  |  | identificação | Quem fechou a votação. |
| `cancelada_em` | timestamp with time zone | sim |  |  |  |  |
| `resultado` | jsonb | sim |  |  | nenhum | Contagem por opção ou classificação da priorização, gravada no fechamento. |
| `votacao_id` | uuid | sim |  | → congresso_votacoes (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_votacoes_vivo_maximo_escolhas_check` `CHECK (((maximo_escolhas IS NULL) OR (maximo_escolhas > 0)))`; `congresso_votacoes_vivo_sigilo_check` `CHECK ((sigilo = ANY (ARRAY['aberta'::text, 'secreta'::text])))`; `congresso_votacoes_vivo_tipo_check` `CHECK ((tipo = ANY (ARRAY['simples'::text, 'priorizacao'::text])))`; `congresso_votacoes_vivo_titulo_check` `CHECK ((length(TRIM(BOTH FROM titulo)) > 0))`

Índices: `congresso_votacoes_vivo_congresso`, `congresso_votacoes_vivo_pkey`, `congresso_votacoes_vivo_uma_aberta`

## congresso_voto_participacoes

Quem votou em cada votação eletrônica e por qual canal (link pessoal ou estação da mesa), separado do voto.

- **LGPD:** **sensível: sindical** · titulares: delegados de congressos
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `votacao_vivo_id` | uuid | não |  | → congresso_votacoes_vivo (**cascade**) |  |  |
| `participante_id` | uuid | não |  | → congresso_participantes (**cascade**) |  |  |
| `canal` | text | não |  |  |  |  |
| `nivel` | text | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `congresso_voto_participacoes_canal_check` `CHECK ((canal = ANY (ARRAY['link'::text, 'estacao'::text])))`

Índices: `congresso_voto_participacoes_pkey`, `congresso_voto_participacoes_um`

## congresso_votos_vivo

Votos da votação eletrônica. Na secreta não há pessoa nem hora, e a tabela não passa pela auditoria (ADR 0021); na aberta (nominal), o voto leva o participante.

- **LGPD:** **sensível: sindical** · titulares: delegados de congressos (votação aberta)
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `congresso_id` | uuid | não |  | → congressos (**cascade**) |  |  |
| `votacao_vivo_id` | uuid | não |  | → congresso_votacoes_vivo (**cascade**) |  |  |
| `opcao` | text | não |  |  |  |  |
| `participante_id` | uuid | sim |  | → congresso_participantes (**cascade**) | **sensível: sindical** | Só na votação aberta (nominal); nulo na secreta. |

Checks: `congresso_votos_vivo_opcao_check` `CHECK (((length(opcao) >= 1) AND (length(opcao) <= 64)))`

Índices: `congresso_votos_vivo_pkey`, `congresso_votos_vivo_votacao`

## congressos

Congressos, plenárias e conferências que a entidade promove ou de que participa. Cada um aponta para um evento do módulo Eventos e guarda a configuração vigente das regras (regimento como dado).

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `congressos_trava_ensaio` → `congressos_trava_ensaio`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `evento_id` | uuid | sim |  | → eventos (set null) |  |  |
| `nome` | text | não |  |  |  |  |
| `edicao` | integer | sim |  |  |  |  |
| `tema` | text | sim |  |  |  |  |
| `modo` | text | não | `'promove'::text` |  | nenhum | promove: a entidade organiza; participa: a entidade só envia delegação a um evento externo. |
| `situacao` | text | não | `'preparacao'::text` |  | nenhum | preparacao, inscricoes, em_andamento, encerrado ou cancelado. |
| `etapa_anterior_id` | uuid | sim |  | → congressos (set null) |  |  |
| `etapa_seguinte_id` | uuid | sim |  | → congressos (set null) |  |  |
| `etapa_seguinte_nome` | text | sim |  |  | nenhum | Nome da etapa seguinte quando ela não está no Confluir (ex.: Plenafup 2027). |
| `config` | jsonb | não | `'{}'::jsonb` |  | nenhum | Configuração vigente (catálogo em docs/plano-congressos-configuracao.md), normalizada por src/lib/congressos/config.ts. Cópia da última linha de congresso_config_versoes. |
| `config_versao` | integer | não | `1` |  | nenhum | Número da versão vigente da configuração. |
| `regimento_aprovado_em` | timestamp with time zone | sim |  |  | nenhum | Quando o regimento foi aprovado; depois disso, mudar a configuração exige registrar a deliberação. |
| `criado_por` | uuid | sim |  | → usuarios (set null) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `slug` | text | sim |  |  | nenhum | Endereço da página pública de inscrição (/congresso/<slug>), único na entidade. |
| `inscricao_publica` | boolean | não | `false` |  | nenhum | Liga a inscrição pela página pública; a janela de datas vem da configuração (inscricao.abre/fecha). |
| `encerrado_em` | timestamp with time zone | sim |  |  | nenhum | Quando a comissão encerrou o congresso (resoluções geradas, relatório e certificados liberados). |
| `encerrado_por` | text | sim |  |  | identificação | Quem encerrou o congresso. |
| `relato_sintese` | text | sim |  |  | nenhum | Síntese do relato da participação, escrita pela coordenação. |
| `relato_em` | timestamp with time zone | sim |  |  | nenhum | Quando a síntese do relato foi gravada. |
| `relato_por` | text | sim |  |  | identificação | Quem gravou a síntese do relato. |
| `poderes_comissao` | text | sim |  |  | identificação | Membros da comissão de verificação de poderes, um por linha. |
| `poderes_parecer` | text | sim |  |  | nenhum | Texto do parecer da comissão de verificação de poderes. |
| `poderes_lido_em` | timestamp with time zone | sim |  |  | nenhum | Quando o parecer foi lido na plenária. |
| `poderes_lido_por` | text | sim |  |  | identificação | Quem registrou a leitura do parecer. |
| `cronograma_projeto_id` | uuid | sim |  | → projeto (set null) | nenhum | Projeto (Ferramentas → Projetos) que é o cronograma da comissão organizadora: tarefas, prazos e marcos. |
| `ensaio` | boolean | não | `false` |  | nenhum | Congresso de treino (ensaio geral), com participantes fictícios; não muda depois de criado e é o único congresso que pode ser apagado. |
| `ensaio_de` | uuid | sim |  | → congressos (set null) | nenhum | Congresso real de onde o ensaio foi copiado. |
| `ensaio_inicio` | timestamp with time zone | sim |  |  | nenhum | Início do ensaio (o congresso real tem as datas pelo evento; o ensaio não liga evento). |
| `ensaio_termino` | timestamp with time zone | sim |  |  | nenhum | Fim do ensaio. |
| `ensaio_semente` | text | sim |  |  | **credencial (nunca exportar)** | Semente dos links pessoais dos participantes fictícios do ensaio, para reimprimir as fichas com QR (participantes fictícios; segredo, nunca exportar). |

Checks: `congressos_edicao_check` `CHECK (((edicao IS NULL) OR (edicao > 0)))`; `congressos_ensaio_coerente` `CHECK (((ensaio AND (evento_id IS NULL) AND (NOT inscricao_publica)) OR ((NOT ensaio) AND (ensaio_de IS NULL) AND (ensaio_inicio IS NULL) AND (ensaio_termino IS NULL) AND (ensaio_semente IS NULL))))`; `congressos_ensaio_periodo` `CHECK (((ensaio_termino IS NULL) OR (ensaio_inicio IS NULL) OR (ensaio_termino >= ensaio_inicio)))`; `congressos_modo_check` `CHECK ((modo = ANY (ARRAY['promove'::text, 'participa'::text])))`; `congressos_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `congressos_situacao_check` `CHECK ((situacao = ANY (ARRAY['preparacao'::text, 'inscricoes'::text, 'em_andamento'::text, 'encerrado'::text, 'cancelado'::text])))`

Índices: `congressos_emp`, `congressos_ensaio_de_idx`, `congressos_evento`, `congressos_pkey`, `congressos_slug`

## negociacao_empresas

Junção negociação coletiva x empresa (fonte pagadora) envolvida.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `negociacao_id` | uuid | sim |  | → negociacoes (**cascade**) |  |  |
| `empresa_id` | uuid | sim |  | → empresa |  |  |

Índices: `negociacao_empresas_pkey`, `uq_negociacao_empresas`

## negociacao_eventos

Linha do tempo de uma negociação coletiva: reuniões, propostas e marcos registrados no painel de Negociações.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `negociacao_id` | uuid | sim |  | → negociacoes (**cascade**) |  |  |
| `data` | date | não | `CURRENT_DATE` |  |  |  |
| `tipo` | text | não | `'reuniao'::text` |  |  |  |
| `titulo` | text | sim |  |  |  |  |
| `descricao` | text | sim |  |  |  |  |
| `criado_por_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `idx_negociacao_eventos`, `negociacao_eventos_pkey`

## negociacoes

Negociação coletiva (ACT ou CCT) com data-base, situação, acordo vigente e final, e a campanha de votação ligada. Tela Representação > Negociações.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `titulo` | text | sim |  |  |  |  |
| `tipo` | text | não | `'act'::text` |  |  |  |
| `data_base` | text | sim |  |  |  |  |
| `situacao` | text | não | `'preparacao'::text` |  |  |  |
| `acordo_vigente_id` | uuid | sim |  | → acordo_coletivo (set null) |  |  |
| `acordo_final_id` | uuid | sim |  | → acordo_coletivo (set null) |  |  |
| `campanha_id` | uuid | sim |  | → voto_campanha (set null) |  |  |
| `inicio` | date | sim |  |  |  |  |
| `conclusao` | date | sim |  |  |  |  |
| `observacoes` | text | sim |  |  |  |  |
| `criado_por_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `idx_negociacoes_emp`, `negociacoes_pkey`

## representacao_documentos

Documentos de representação por empregador (cartas, termos, registros), com vigência e arquivo, em Representação > Empregadores.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `empresa_id` | uuid | sim |  | → empresa (**cascade**) |  |  |
| `tipo` | text | não | `'outro'::text` |  |  |  |
| `titulo` | text | sim |  |  |  |  |
| `numero` | text | sim |  |  |  |  |
| `data_documento` | date | sim |  |  |  |  |
| `vigencia_fim` | date | sim |  |  |  |  |
| `arquivo_url` | text | sim |  |  |  |  |
| `observacoes` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `representacao_documentos_tipo_check` `CHECK ((tipo = ANY (ARRAY['carta_sindical'::text, 'ata'::text, 'edital'::text, 'procuracao'::text, 'acordo'::text, 'outro'::text])))`

Índices: `idx_rep_docs_emp`, `idx_rep_docs_empresa`, `representacao_documentos_pkey`

## representacao_reuniao_participantes

Participante de uma reunião com empregador ou setorial, do lado do sindicato, da empresa ou dos trabalhadores, com nome e cargo.

- **LGPD:** identificação, **sensível: sindical**, trabalhista · titulares: diretores, representantes de empresa e trabalhadores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `reuniao_id` | uuid | sim |  | → representacao_reunioes (**cascade**) |  |  |
| `lado` | text | não | `'sindicato'::text` |  | **sensível: sindical** | sindicato, empresa ou trabalhador. |
| `usuario_id` | uuid | sim |  | → usuarios (set null) |  |  |
| `nome` | text | sim |  |  | identificação |  |
| `cargo` | text | sim |  |  | trabalhista |  |
| `ordem` | integer | não | `0` |  |  |  |

Índices: `idx_representacao_reuniao_participantes`, `representacao_reuniao_participantes_pkey`

## representacao_reunioes

Reunião com empregador ou setorial registrada em Representação > Empregadores, com pauta, resumo (opcionalmente por IA a partir da ata), encaminhamentos e ata anexada.

- **LGPD:** identificação · titulares: trabalhadores e representantes citados
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `empresa_id` | uuid | sim |  | → empresa (**cascade**) |  |  |
| `tipo` | text | não | `'empregador'::text` |  |  |  |
| `situacao` | text | não | `'realizada'::text` |  |  |  |
| `titulo` | text | sim |  |  |  |  |
| `data` | date | sim |  |  |  |  |
| `hora_inicio` | text | sim |  |  |  |  |
| `hora_fim` | text | sim |  |  |  |  |
| `modalidade` | text | não | `'presencial'::text` |  |  |  |
| `local` | text | sim |  |  |  |  |
| `link_online` | text | sim |  |  |  |  |
| `unidade` | text | sim |  |  |  |  |
| `presentes_total` | integer | sim |  |  |  | Número de trabalhadores presentes. |
| `pauta` | text | sim |  |  |  |  |
| `resumo` | text | sim |  |  | identificação | Texto livre que pode citar trabalhadores. |
| `encaminhamentos` | text | sim |  |  | identificação |  |
| `ata_caminho` | text | sim |  |  | identificação | Ata da reunião; costuma listar presentes. |
| `ata_nome` | text | sim |  |  |  |  |
| `resumo_por_ia` | boolean | não | `false` |  |  | Resumo gerado pela IA a partir da ata. |
| `criado_por_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `idx_representacao_reunioes_empresa`, `representacao_reunioes_pkey`

## reuniao_ata

Ata de reunião da diretoria, conselho fiscal ou assembleia, ligada ao mandato, com pauta, resumo, presentes e o PDF; as deliberações ficam em reuniao_deliberacao.

- **LGPD:** identificação, **sensível: sindical** · titulares: diretores e participantes
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `mandato_id` | uuid | sim |  | → diretoria_mandatos |  |  |
| `tipo` | text | não | `'diretoria'::text` |  |  |  |
| `orgao` | text | sim |  |  |  |  |
| `titulo` | text | sim |  |  |  |  |
| `data` | date | sim |  |  |  |  |
| `hora` | text | sim |  |  |  |  |
| `local` | text | sim |  |  |  |  |
| `pauta` | text | sim |  |  |  |  |
| `resumo` | text | sim |  |  | identificação | Breve resumo da reunião (o que se discutiu). As decisões ficam em reuniao_deliberacao, com situação e sigilo. |
| `presentes` | text | sim |  |  | **sensível: sindical** | Nomes dos presentes em reunião de órgão sindical. |
| `observacoes` | text | sim |  |  | identificação |  |
| `documento_url` | text | sim |  |  | identificação |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |
| `sigilo_documento` | text | não | `'restrito'::text` |  | nenhum | Sigilo da ata: PDF, pauta, resumo e observações só aparecem para quem tem nível de sigilo das deliberações igual ou acima (livre, reservado, restrito). Título, data, local, tipo e presentes ficam visíveis a quem consulta atas. Padrão restrito. |

Checks: `reuniao_ata_sigilo_documento_check` `CHECK ((sigilo_documento = ANY (ARRAY['livre'::text, 'reservado'::text, 'restrito'::text])))`; `reuniao_ata_tipo_check` `CHECK ((tipo = ANY (ARRAY['diretoria'::text, 'conselho_fiscal'::text, 'assembleia'::text, 'outra'::text])))`

Índices: `idx_reuniao_ata_data`, `idx_reuniao_ata_emp`, `idx_reuniao_ata_mandato`, `reuniao_ata_pkey`

## reuniao_deliberacao

Deliberação (decisão) de uma reunião registrada em ata: assunto, teor, votação, responsável, prazo, situação do cumprimento e grau de sigilo. Consulta em Institucional › Deliberações.

- **LGPD:** identificação, **sensível: sindical** · titulares: diretores e participantes
- **RLS:** ligado · policies: `tenant_isolation`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `ata_id` | uuid | não |  | → reuniao_ata (**cascade**) | nenhum | Ata da reunião em que a decisão foi tomada; a data da deliberação é a da ata. |
| `ordem` | integer | não | `1` |  | nenhum | Posição da deliberação na ata (1, 2, 3…). |
| `assunto` | text | não |  |  | identificação | Assunto curto da decisão, usado na busca e nos filtros. |
| `texto` | text | sim |  |  | identificação | Teor da decisão como deliberado. |
| `votacao` | text | sim |  |  | identificação | Resultado da votação, quando houve (ex.: "aprovada por unanimidade", "5 a 2"). |
| `responsavel` | text | sim |  |  | identificação | Responsável em texto livre, quando não é usuário do sistema (ex.: "Secretaria-geral"). |
| `prazo` | date | sim |  |  | nenhum | Prazo para cumprir a decisão, quando fixado. |
| `situacao` | text | não | `'a_cumprir'::text` |  | nenhum | a_cumprir, em_execucao, cumprida ou cancelada. |
| `sigilo` | text | não | `'reservado'::text` |  | nenhum | livre, reservado ou restrito: quem pode consultar depende do nível de sigilo concedido ao usuário. |
| `criado_por` | uuid | sim |  |  | identificação | Usuário que registrou a deliberação. |
| `atualizado_por` | uuid | sim |  |  | identificação | Usuário que alterou a deliberação por último. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |
| `responsavel_id` | uuid | sim |  | → usuarios (set null) | identificação | Usuário responsável por cumprir a decisão; recebe o aviso de prazo vencido. Precisa ter nível de sigilo que alcance a deliberação. |

Checks: `reuniao_deliberacao_sigilo_check` `CHECK ((sigilo = ANY (ARRAY['livre'::text, 'reservado'::text, 'restrito'::text])))`; `reuniao_deliberacao_situacao_check` `CHECK ((situacao = ANY (ARRAY['a_cumprir'::text, 'em_execucao'::text, 'cumprida'::text, 'cancelada'::text])))`

Índices: `reuniao_deliberacao_ata_idx`, `reuniao_deliberacao_emp_situacao_idx`, `reuniao_deliberacao_id_emp_uidx`, `reuniao_deliberacao_pkey`, `reuniao_deliberacao_responsavel_idx`

## reuniao_deliberacao_eventos

Trilha das deliberações das atas: criação, alteração (campo, antes e depois) e exclusão, com autor e data. Mostrada só a quem alcança o sigilo gravado na linha.

- **LGPD:** identificação, **sensível: sindical** · titulares: diretores e participantes
- **RLS:** ligado · policies: `tenant_isolation`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `deliberacao_id` | uuid | sim |  | → reuniao_deliberacao (set null) | nenhum | Deliberação a que o evento se refere; nulo depois que ela é excluída (a trilha fica). |
| `ata_id` | uuid | sim |  | → reuniao_ata (**cascade**) | nenhum | Ata da deliberação — mantém a trilha ligada à ata mesmo após a exclusão da deliberação. |
| `evento` | text | não |  |  | nenhum | criada, alterada ou excluida. |
| `origem` | text | não | `'manual'::text` |  | nenhum | manual (formulário) ou ia (lida do PDF da ata ao salvar). |
| `mudancas` | jsonb | não | `'[]'::jsonb` |  | identificação | Na alteração: lista de {campo, antes, depois} já formatados para leitura (responsável pelo nome, datas dd/mm/aaaa). |
| `assunto` | text | sim |  |  | identificação | Assunto da deliberação no momento do evento (identifica a excluída). |
| `sigilo` | text | não |  |  | nenhum | Sigilo da deliberação no momento do evento — decide quem vê a linha. |
| `autor_id` | uuid | sim |  |  | identificação | Usuário que fez a mudança. |
| `autor_nome` | text | sim |  |  | identificação | Nome do autor no momento (a trilha não muda se o cadastro mudar). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `reuniao_deliberacao_eventos_evento_check` `CHECK ((evento = ANY (ARRAY['criada'::text, 'alterada'::text, 'excluida'::text])))`; `reuniao_deliberacao_eventos_origem_check` `CHECK ((origem = ANY (ARRAY['manual'::text, 'ia'::text])))`; `reuniao_deliberacao_eventos_sigilo_check` `CHECK ((sigilo = ANY (ARRAY['livre'::text, 'reservado'::text, 'restrito'::text])))`

Índices: `reuniao_deliberacao_eventos_ata_idx`, `reuniao_deliberacao_eventos_deliberacao_idx`, `reuniao_deliberacao_eventos_pkey`
