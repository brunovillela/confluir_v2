<!-- GERADO por scripts/gerar-dicionario.mjs a partir do banco. Não editar à mão: mude o comentário no banco (migração) e rode `npm run db:dicionario`. -->

# Pessoal (RH da entidade)

92 tabelas. Diagrama: [er/pessoal.md](../er/pessoal.md).

| Tabela | Dado pessoal | Descrição |
|---|---|---|
| [aso](#aso) | **sensível: saúde**, trabalhista | Atestados de Saúde Ocupacional (NR-7) dos funcionários da entidade: data, tipo, vencimento, se foi realizado e enviado, com o arquivo. Grava… |
| [pes_atestados_medicos](#pes_atestados_medicos) | **sensível: saúde**, identificação, trabalhista | Atestado médico de um funcionário da entidade (período, dias, CID, arquivo, acompanhamento de familiar). Migrado do Bubble; gravado na ficha… |
| [pessoal_anuenio](#pessoal_anuenio) | financeiro, trabalhista | Lançamento de anuênio de um funcionário: degrau atual e próximo na tabela de anuênios, com as datas de avanço (automático no aniversário de … |
| [pessoal_anuenio_base](#pessoal_anuenio_base) | — | Tabela de degraus do anuênio: anos de casa (nivel, 0 a 30) e alíquota sobre o salário básico. Espelho do Bubble; cadastrada em Pessoal > Anu… |
| [pessoal_atividade_documentos](#pessoal_atividade_documentos) | — | Documentos que orientam uma atividade das atribuições. |
| [pessoal_atividade_medidas_seguranca](#pessoal_atividade_medidas_seguranca) | — | Espelho de "Pessoal - Atividade medidas segurança" do Bubble |
| [pessoal_atividades](#pessoal_atividades) | trabalhista | Atividade (atribuição) executada na entidade, base do inventário de SST: descrição, presença e avaliação; filhas guardam executores, ferrame… |
| [pessoal_atividades_executores](#pessoal_atividades_executores) | trabalhista | Quem executa uma atividade (funcionário ou fornecedor), com recorrência e tempo dedicado. Espelho do Bubble; editada em Pessoal > Atribuiçõe… |
| [pessoal_atividades_ferramentas](#pessoal_atividades_ferramentas) | — | Espelho de "Pessoal - Atividades ferramentas" do Bubble |
| [pessoal_atividades_perigos](#pessoal_atividades_perigos) | trabalhista | Perigo identificado numa atividade (fonte, circunstâncias, severidade, norma), base do levantamento de riscos de SST. Espelho do Bubble; edi… |
| [pessoal_atividades_riscos](#pessoal_atividades_riscos) | — | Risco de SST de um perigo/atividade (tipo, lesões possíveis, severidade e probabilidade, inclusive residuais). Herdado do Bubble; editado em… |
| [pessoal_atribuicoes_cargo](#pessoal_atribuicoes_cargo) | — | Espelho de "Pessoal - Atribuições Do Cargo" do Bubble |
| [pessoal_ausencias](#pessoal_ausencias) | **sensível: saúde**, trabalhista | Ausência de um funcionário (período e motivo), ligada ao atestado, às férias ou à falta justificada que a explica. Espelho do Bubble; gravad… |
| [pessoal_cargo](#pessoal_cargo) | — | Cargo do quadro de funcionários, com carga horária padrão e reduzida; eixo da tabela salarial. Espelho do Bubble; só lido em lib/db/carreira… |
| [pessoal_contatos_emergencia](#pessoal_contatos_emergencia) | identificação | Contatos de emergência do funcionário (nome, telefone e parentesco): quem avisar em caso de acidente ou urgência no trabalho. Cadastrados pe… |
| [pessoal_contracheque_importacao_itens](#pessoal_contracheque_importacao_itens) | identificação, financeiro | Um funcionário de uma folha de contracheques importada: as páginas dele, a leitura da IA e a situação até virar o contracheque da remessa. |
| [pessoal_contracheque_importacoes](#pessoal_contracheque_importacoes) | identificação, financeiro | Folha de contracheques em PDF (um ou vários funcionários) enviada a uma remessa para separar por funcionário e ler o valor líquido (src/lib/… |
| [pessoal_contracheques](#pessoal_contracheques) | financeiro, trabalhista | Contracheque (PDF) de um funcionário numa remessa da folha, com valor líquido e a ordem de pagamento gerada. Migrado do Bubble; enviado em P… |
| [pessoal_contracheques_config](#pessoal_contracheques_config) | — | Configuração por entidade da geração de ordem de pagamento a partir dos contracheques (conta, departamento, forma de pagamento). Gravada em … |
| [pessoal_contracheques_remessas](#pessoal_contracheques_remessas) | — | Espelho de "Pessoal - Contracheques - remessas" do Bubble |
| [pessoal_dependentes](#pessoal_dependentes) | identificação | Dependente de um funcionário (nome, CPF, nascimento, parentesco). Espelho do Bubble; alterações entram no movimento da folha enviado à conta… |
| [pessoal_diarias_centros_custo](#pessoal_diarias_centros_custo) | — | Conta contábil de cada gasto de diária. Busca: (quadro, departamento, tipo) → (quadro, sem departamento, tipo) → nada, e aí a ordem sai sem … |
| [pessoal_diarias_descontos](#pessoal_diarias_descontos) | financeiro | Infração de trânsito abatida de uma diária na aprovação (valor descontado). Gravada em lib/db/diarias. |
| [pessoal_diarias_despesa_tipos](#pessoal_diarias_despesa_tipos) | — | Gastos que podem acompanhar uma diária (hospedagem, alimentação, passagem). Cada um tem conta própria em pessoal_diarias_centros_custo. |
| [pessoal_diarias_despesas](#pessoal_diarias_despesas) | financeiro | Despesa extra (hospedagem, alimentação etc.) de uma diária migrada do Bubble, com custo e comprovante. Só leitura, no histórico de diárias. |
| [pessoal_diarias_lancamentos](#pessoal_diarias_lancamentos) | financeiro, trabalhista | Diária histórica migrada do Bubble: data, atividade, local e valores pagos a um beneficiário. Só leitura, no histórico de diárias. |
| [pessoal_diarias_remessas](#pessoal_diarias_remessas) | financeiro | Remessa mensal de diárias de um beneficiário (funcionário ou diretor): preparação, envio, avaliação, devolução e ordem de pagamento. Parte m… |
| [pessoal_diarias_solicitacao_despesas](#pessoal_diarias_solicitacao_despesas) | financeiro | Despesa extra anexada a uma solicitação de diária (descrição, valor, comprovante). Gravada em lib/db/diarias-despesas. |
| [pessoal_diarias_solicitacoes](#pessoal_diarias_solicitacoes) | financeiro, trabalhista | Solicitação de diária de um funcionário ou diretor (período, motivo, valores, avaliação), que entra na remessa e gera ordem de pagamento. Gr… |
| [pessoal_faltas_config](#pessoal_faltas_config) | — | Regras por entidade das faltas justificadas: limites por ano/mês/semana, tipos de justificativa e exigência de comprovante. Gravada em lib/d… |
| [pessoal_faltas_justificadas](#pessoal_faltas_justificadas) | trabalhista, **sensível: saúde** | Pedido de falta justificada de um funcionário (data, tipo, comprovante, autorização ou recusa). Migrado do Bubble; gravado em Meu perfil e a… |
| [pessoal_faltas_justificadas_periodo](#pessoal_faltas_justificadas_periodo) | — | Espelho de "Pessoal - Faltas justificadas - período" do Bubble |
| [pessoal_feriados](#pessoal_feriados) | — | Feriado estadual ou municipal da entidade (os nacionais o sistema já conhece), por sede: entra no ponto, no uso fora do expediente e no iníc… |
| [pessoal_ferias](#pessoal_ferias) | trabalhista | Período aquisitivo/concessivo de férias de um funcionário, com dias disponíveis e abono. Espelho do Bubble; lido em Pessoal > Férias (lib/db… |
| [pessoal_ferias_gozo](#pessoal_ferias_gozo) | trabalhista | Gozo de férias solicitado por um funcionário dentro de um período (datas, dias, abono, autorização, aviso). Espelho do Bubble; pedido em Meu… |
| [pessoal_folha_competencias](#pessoal_folha_competencias) | identificação, financeiro, trabalhista | Competências do movimento da folha ENVIADAS à contabilidade, com a fotografia (snapshot) das linhas entregues. Competência sem linha aqui es… |
| [pessoal_folha_config](#pessoal_folha_config) | identificação | Configuração do movimento da folha para a contabilidade, uma linha por entidade (src/lib/db/folha-movimento.ts). |
| [pessoal_funcionario_funcao](#pessoal_funcionario_funcao) | trabalhista | Função (atribuição) exercida por um funcionário. Gravada em Pessoal > Atribuições; alterações entram no movimento da folha. |
| [pessoal_funcionario_jornada](#pessoal_funcionario_jornada) | trabalhista | LEGADO (até 09/11/2026): jornada gravada em cada funcionário, por dia da semana. Substituída por pessoal_jornadas + pessoal_jornada_funciona… |
| [pessoal_funcionario_sede](#pessoal_funcionario_sede) | trabalhista | Sede em que cada funcionário trabalha (uma por pessoa): decide os feriados locais que valem para ele. |
| [pessoal_funcoes](#pessoal_funcoes) | — | Catálogo de funções da entidade (nome, descrição) atribuíveis aos funcionários. Gravado em Pessoal > Atribuições. |
| [pessoal_ghe](#pessoal_ghe) | — | Grupo Homogêneo de Exposição (GHE) de SST: funcionários expostos aos mesmos riscos. Gravado em Pessoal > Atribuições. |
| [pessoal_ghe_membros](#pessoal_ghe_membros) | trabalhista | Funcionário integrante de um GHE (grupo de exposição a riscos de SST). Gravado em Pessoal > Atribuições. |
| [pessoal_informes_rendimentos](#pessoal_informes_rendimentos) | financeiro | Informe de rendimentos anual (PDF) de um funcionário numa remessa, liberado para consulta em Meu perfil. Espelho do Bubble; enviado em Pesso… |
| [pessoal_informes_rendimentos_remessas](#pessoal_informes_rendimentos_remessas) | — | Espelho de "Pessoal - Informes de rendimentos - Remessas" do Bubble |
| [pessoal_jornada_dias](#pessoal_jornada_dias) | — | Horário de cada dia da semana de uma jornada (0=domingo … 6=sábado). Dia sem linha = sem expediente. |
| [pessoal_jornada_funcionarios](#pessoal_jornada_funcionarios) | trabalhista | Jornada de trabalho de cada funcionário (uma por funcionário). Alterações entram no movimento da folha. |
| [pessoal_jornadas](#pessoal_jornadas) | — | Jornadas de trabalho da entidade (ex.: "Administrativo 8h–17h"): configuradas uma vez e vinculadas aos funcionários. Alterar a jornada alter… |
| [pessoal_nivel_salarial](#pessoal_nivel_salarial) | financeiro, trabalhista | Lançamento de nível salarial de um funcionário (nível atual e próximo, tipo de avanço: automático, mérito, ajuste, inicial). Espelho do Bubb… |
| [pessoal_nivel_salarial_base](#pessoal_nivel_salarial_base) | — | Tabela salarial: cargo x nível vertical x horizontal x carreira, com o salário base. Espelho do Bubble; cadastrada em Pessoal > Níveis. |
| [pessoal_ponto_acerto_itens](#pessoal_ponto_acerto_itens) | trabalhista | Quem foi zerado num acerto do banco de horas e quanto. |
| [pessoal_ponto_acertos](#pessoal_ponto_acertos) | trabalhista | Marco de acerto do banco de horas: no fechamento do mês, o saldo das pessoas do acerto é zerado (pago, compensado, vencido, rescisão, acordo… |
| [pessoal_ponto_afd_arquivos](#pessoal_ponto_afd_arquivos) | trabalhista | AFD (Arquivo Fonte de Dados) importado do relógio de ponto: o relógio, o período, o hash e o original guardado. |
| [pessoal_ponto_autorizacoes_he](#pessoal_ponto_autorizacoes_he) | trabalhista | Autorização prévia de hora extra: quem, em que período, até quantas horas por dia e por quê. Dispensa a justificativa do funcionário, salvo … |
| [pessoal_ponto_batidas](#pessoal_ponto_batidas) | trabalhista | Batida do relógio como veio no AFD (imutável): a marcação original sobre a qual se justifica e se trata. |
| [pessoal_ponto_ciencias](#pessoal_ponto_ciencias) | trabalhista | Ciência do funcionário no espelho de ponto liberado: concordo ou contesto, com o código do espelho naquele momento; a contestação recebe a r… |
| [pessoal_ponto_compensacoes](#pessoal_ponto_compensacoes) | trabalhista | Pedido do funcionário para compensar o banco de horas (não vir o dia inteiro ou parte dele, abatendo o saldo positivo) e a autorização do co… |
| [pessoal_ponto_emendas](#pessoal_ponto_emendas) | — | Período de compensação das emendas de feriado (em geral o ano): os dias de emenda folgados e quantos dias de férias descontar no cálculo dos… |
| [pessoal_ponto_emendas_dias](#pessoal_ponto_emendas_dias) | — | Dia do período de emendas: emenda (folga a compensar) ou abono (folga concedida, sem compensação). |
| [pessoal_ponto_horas_historico](#pessoal_ponto_horas_historico) | trabalhista | Cada mudança nas horas de um registro de ponto (horas extras realizadas e pagas, saldo do banco): antes, depois, origem, motivo e quem. Só s… |
| [pessoal_ponto_identificadores](#pessoal_ponto_identificadores) | identificação | PIS (ou CPF) que o relógio usa → funcionário: ligado uma vez, reaproveitado nas importações. |
| [pessoal_ponto_importacao_itens](#pessoal_ponto_importacao_itens) | identificação, trabalhista | Um funcionário de um relatório de ponto importado: as páginas dele, a leitura da IA, a apuração pelas batidas e a situação até virar o regis… |
| [pessoal_ponto_importacoes](#pessoal_ponto_importacoes) | identificação, trabalhista | Relatório de ponto (PDF do relógio, um ou vários funcionários) enviado a uma remessa para apurar as horas pelas batidas (src/lib/db/ponto-im… |
| [pessoal_ponto_isencoes](#pessoal_ponto_isencoes) | identificação, trabalhista | Isenções de registro de ponto: funcionário, período e justificativa; quem está isento no mês da remessa não aparece como pendente (src/lib/d… |
| [pessoal_ponto_justificativas](#pessoal_ponto_justificativas) | trabalhista | Justificativa do funcionário para um dia do ponto com ocorrência (hora extra sem autorização, condição inaceitável, marcação ímpar, jornada … |
| [pessoal_ponto_lancamentos_externos](#pessoal_ponto_lancamentos_externos) | trabalhista | Dia do ponto corrigido no Confluir que o Pessoal lançou no sistema do relógio (Secullum), para o espelho oficial: como o dia estava ao ser l… |
| [pessoal_ponto_remessa_fechamentos](#pessoal_ponto_remessa_fechamentos) | identificação | Finalizar e reabrir a remessa de ponto: quem, quando, o motivo da reabertura e o que estava pendente ao finalizar. |
| [pessoal_ponto_resenhas](#pessoal_ponto_resenhas) | trabalhista, identificação | Resenhas redigidas por IA sobre o controle de ponto (riscos trabalhistas, quem acompanhar), por remessa, ano ou departamento. |
| [pessoal_reembolsos_act](#pessoal_reembolsos_act) | financeiro, **sensível: saúde** | Pedido de reembolso previsto no ACT feito por um funcionário (tipo, valores, comprovante, avaliação, pagamento). Parte migrada do Bubble; gr… |
| [pessoal_reembolsos_act_tipos](#pessoal_reembolsos_act_tipos) | — | Tipos de reembolso previstos no ACT dos funcionários, com teto e proporção reembolsável. Cadastrados em Pessoal > Reembolsos. |
| [pessoal_registro_ponto](#pessoal_registro_ponto) | trabalhista, financeiro | Espelho de ponto mensal (PDF) de um funcionário numa remessa, com saldos de horas extras 70% e 100% e as marcações diárias lidas por IA. Mig… |
| [pessoal_registro_ponto_remessas](#pessoal_registro_ponto_remessas) | — | Remessa mensal de espelhos de ponto (mês de referência, finalizada). Migrada do Bubble; gerida em Pessoal > Ponto. |
| [pessoal_roteiros](#pessoal_roteiros) | trabalhista | Roteiro de admissão ou de desligamento do funcionário: os itens feitos à mão ou dispensados (com quem e quando) e a conclusão; os itens que … |
| [pessoal_saude_beneficiarios](#pessoal_saude_beneficiarios) | identificação, trabalhista | Adesão ao plano de saúde: o titular (funcionário ativo, ou demitido ou aposentado que manteve o plano), um dependente dele ou um agregado, c… |
| [pessoal_saude_contratos](#pessoal_saude_contratos) | identificação | Contrato de plano de saúde dos funcionários com uma operadora: tipo de contratação, mês de aniversário (reajuste anual), quando muda a faixa… |
| [pessoal_saude_coparticipacoes](#pessoal_saude_coparticipacoes) | financeiro, **sensível: saúde** | Valor da coparticipação do plano de saúde cobrado no mês por titular; só o total, nunca o procedimento. |
| [pessoal_saude_faturas](#pessoal_saude_faturas) | financeiro | Fatura da operadora do plano de saúde lida por IA, por contrato e mês, para conferir com o cálculo do sistema. Sem o arquivo e sem CPF. |
| [pessoal_saude_produtos](#pessoal_saude_produtos) | — | Produto (plano) de um contrato de plano de saúde: nome, registro na ANS, acomodação e abrangência. |
| [pessoal_saude_regras_custeio](#pessoal_saude_regras_custeio) | identificação | Regra de custeio do plano de saúde: quanto a entidade paga (percentual da mensalidade ou valor fixo, com teto) e a parte do funcionário na c… |
| [pessoal_saude_regras_dependentes](#pessoal_saude_regras_dependentes) | — | Graus de dependente aceitos num contrato de plano de saúde e a idade-limite (e a de estudante). |
| [pessoal_saude_tabelas](#pessoal_saude_tabelas) | — | Tabela de preço de um produto de plano de saúde nas 10 faixas etárias da ANS (RN 63/2003), com vigência; cada reajuste é uma tabela nova. |
| [pessoal_tabelas_salariais](#pessoal_tabelas_salariais) | identificação | Tabela salarial de um período, com os degraus em pessoal_nivel_salarial_base; no máximo uma vigente por entidade (src/lib/db/tabelas-salaria… |
| [pessoal_telegram_arquivos](#pessoal_telegram_arquivos) | identificação, financeiro, **sensível: saúde** | Comprovante mandado ao bot do Telegram (foto ou PDF) aguardando confirmação: o que a IA leu e o passo da conversa; apagada ao confirmar ou c… |
| [pessoal_telegram_diarias](#pessoal_telegram_diarias) | identificação | Pedido de diária em andamento no bot do Telegram (/diaria): o passo da conversa e as respostas até ali; apagada ao confirmar ou cancelar e e… |
| [pessoal_treinamentos](#pessoal_treinamentos) | — | Catálogo de treinamentos (carga horária e validade em meses) usado em SST. Herdado do Bubble; cadastrado em Pessoal > Treinamentos. |
| [pessoal_treinamentos_alunos](#pessoal_treinamentos_alunos) | trabalhista | Participação de um funcionário num treinamento (datas e certificado), usada no controle de vencimentos. Espelho do Bubble; gravada em Pessoa… |
| [pessoal_treinamentos_turmas](#pessoal_treinamentos_turmas) | identificação | Turmas dos treinamentos: datas, local, instrutor e situação. |
| [pessoal_uso_justificativas](#pessoal_uso_justificativas) | trabalhista | Motivo que o funcionário informa para o uso do painel fora do expediente num dia (urgência, combinado com a chefia, plantão, compensação, ou… |
| [pessoal_uso_painel](#pessoal_uso_painel) | identificação | Blocos contínuos de uso do painel por funcionário com jornada vinculada (sinal por minuto com a aba visível e em uso). Base do relatório de … |
| [pessoal_uso_vistos](#pessoal_uso_vistos) | trabalhista | Uso do painel fora do expediente que a gestão do Pessoal marcou como visto, por funcionário e mês, com o retrato do que foi visto (22/12/202… |
| [prestadores_servico](#prestadores_servico) | identificação | Prestador de serviço pessoa física (CPF, nome) ligado a um fornecedor. Sem uso encontrado no código (possível legado do Bubble). |
| [prestcont_remessa](#prestcont_remessa) | financeiro | Remessa de prestação de contas de um beneficiário (planilha, período, valor total, ordem de pagamento). Sem uso encontrado no código (possív… |

## aso

Atestados de Saúde Ocupacional (NR-7) dos funcionários da entidade: data, tipo, vencimento, se foi realizado e enviado, com o arquivo. Gravada pela área Pessoal (aba Saúde) e usada nos alertas de vencimento; origem Bubble.

- **LGPD:** **sensível: saúde**, trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation_pai`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `data` | date | sim |  |  | **sensível: saúde** |  |
| `tipo` | text | sim |  |  | **sensível: saúde** | Tipo do exame NR-7 (admissional, periódico, demissional etc.). |
| `arquivo` | text | sim |  |  | **sensível: saúde** | Arquivo do ASO, com o parecer de aptidão. |
| `ultimo` | boolean | sim | `false` |  |  | Marca o ASO mais recente do funcionário. |
| `vencimento` | date | sim |  |  | **sensível: saúde** |  |
| `enviado` | boolean | sim | `false` |  |  | Se o ASO já foi enviado ao funcionário/contabilidade. |
| `realizado` | boolean | sim | `false` |  | **sensível: saúde** |  |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `aso_bubble_id_key`, `aso_pkey`

## pes_atestados_medicos

Atestado médico de um funcionário da entidade (período, dias, CID, arquivo, acompanhamento de familiar). Migrado do Bubble; gravado na ficha do funcionário em Pessoal (lib/db/pessoal-saude) e usado para justificar ausências.

- **LGPD:** **sensível: saúde**, identificação, trabalhista · titulares: funcionários; familiares acompanhados (inclusive filhos menores de 6 anos)
- **RLS:** ligado · policies: `tenant_isolation_pai`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `cid10` | text | sim |  |  | **sensível: saúde** | CID-10 do diagnóstico informado no atestado. |
| `atestado` | text | sim |  |  | **sensível: saúde** | Arquivo (URL) do atestado médico digitalizado. |
| `ano` | anos_enum | sim |  |  |  |  |
| `mes` | meses_enum | sim |  |  |  |  |
| `consideracao` | text | sim |  |  | **sensível: saúde** | Observação livre sobre o atestado. |
| `inicio` | date | sim |  |  | **sensível: saúde** |  |
| `termino` | date | sim |  |  | **sensível: saúde** |  |
| `quantidade_dias` | integer | sim |  |  | **sensível: saúde** | Dias de afastamento. |
| `nome_acompanhado` | text | sim |  |  | **sensível: saúde** | Nome do familiar que o funcionário acompanhou em atendimento de saúde. |
| `filho_menor_6_anos` | boolean | sim | `false` |  | **sensível: saúde** | Acompanhamento de filho menor de 6 anos (dado de criança). |
| `atestado_acompanhamento` | boolean | sim | `false` |  | **sensível: saúde** | Atestado de acompanhamento de familiar, não do próprio funcionário. |
| `pericias_retorno` | text[] | sim |  |  | **sensível: saúde** | Perícias de retorno ao trabalho, herdadas do Bubble. |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `aso_retorno_raw` | jsonb | sim |  |  | **sensível: saúde** | Lista de bubble_ids de ASO - Atestado de Saúde Ocupacional ("ASO de retorno") -- TODO: normalizar (junção N:N) |

Únicas: `UNIQUE (bubble_id)`

Índices: `pes_atestados_medicos_bubble_id_key`, `pes_atestados_medicos_pkey`

## pessoal_anuenio

Lançamento de anuênio de um funcionário: degrau atual e próximo na tabela de anuênios, com as datas de avanço (automático no aniversário de emprego). Espelho do Bubble; gravado em Pessoal > Anuênios (lib/db/carreira).

- **LGPD:** financeiro, trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `ano` | text | sim |  |  |  |  |
| `mes` | text | sim |  |  |  |  |
| `informado_contabilidade` | boolean | sim |  |  |  | Se o avanço já foi comunicado à contabilidade. |
| `id_schedule_proximo_anuenio` | text | sim |  |  |  | Id do agendamento (workflow) do Bubble que fazia o avanço; legado. |
| `nivel_atual_data` | date | sim |  |  | trabalhista | Desde quando vale o degrau atual. |
| `proximo_nivel_data` | date | sim |  |  | trabalhista | Data prevista do próximo avanço (atual + 1 ano). |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `nivel_atual_id` | uuid | sim |  | → pessoal_anuenio_base | financeiro | Degrau atual em pessoal_anuenio_base (define a alíquota sobre o salário). |
| `proximo_nivel_id` | uuid | sim |  | → pessoal_anuenio_base |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_anuenio_bubble_id_key`, `pessoal_anuenio_pkey`

## pessoal_anuenio_base

Tabela de degraus do anuênio: anos de casa (nivel, 0 a 30) e alíquota sobre o salário básico. Espelho do Bubble; cadastrada em Pessoal > Anuênios.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `aliquota` | numeric | sim |  |  |  | Fração do salário básico (ex.: 0.046). |
| `nivel` | numeric | sim |  |  |  | Anos de casa a que o degrau corresponde. |
| `sindicato_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_anuenio_base_bubble_id_key`, `pessoal_anuenio_base_pkey`

## pessoal_atividade_documentos

Documentos que orientam uma atividade das atribuições.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `atividade_id` | uuid | não |  |  |  |  |
| `documento_id` | uuid | não |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `atividade_id, emp_proprietaria_id` → pessoal_atividades; `documento_id, emp_proprietaria_id` → fa_documentos

Únicas: `UNIQUE (atividade_id, documento_id)`

Índices: `pessoal_atividade_documentos_documento_idx`, `pessoal_atividade_documentos_pkey`, `pessoal_atividade_documentos_uk`

## pessoal_atividade_medidas_seguranca

Espelho de "Pessoal - Atividade medidas segurança" do Bubble

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `descricao` | text | sim |  |  |  |  |
| `tipo` | text | sim |  |  |  |  |
| `risco_raw` | jsonb | sim |  |  |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `atividade_id` | uuid | sim |  | → pessoal_atividades (**cascade**) |  |  |
| `treinamento_id` | uuid | sim |  | → pessoal_treinamentos (set null) |  |  |
| `recorrencia_meses` | integer | sim |  |  |  | Periodicidade da medida, em meses. |
| `epi_ca` | text | sim |  |  |  | Número do Certificado de Aprovação (CA) do EPI. |
| `risco_id` | uuid | sim |  | → pessoal_atividades_riscos (set null) |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `idx_pessoal_ativ_medidas_ativ`, `pessoal_atividade_medidas_seguranca_bubble_id_key`, `pessoal_atividade_medidas_seguranca_pkey`

## pessoal_atividades

Atividade (atribuição) executada na entidade, base do inventário de SST: descrição, presença e avaliação; filhas guardam executores, ferramentas, perigos e riscos. Espelho do Bubble; editada em Pessoal > Atribuições (lib/db/pessoal-sst).

- **LGPD:** trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `atividade` | text | sim |  |  |  |  |
| `descricao_detalhada` | text | sim |  |  |  |  |
| `funcionarios_raw` | jsonb | sim |  |  | trabalhista | Lista de bubble_ids dos funcionários ligados à atividade (legado). |
| `departamentos_raw` | jsonb | sim |  |  |  |  |
| `executores_raw` | jsonb | sim |  |  | trabalhista | Lista de bubble_ids de executores (legado). |
| `treinamentos_raw` | jsonb | sim |  |  |  |  |
| `ferramentas_raw` | jsonb | sim |  |  |  |  |
| `atribuicoes_relacionadas_raw` | jsonb | sim |  |  |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `nome` | text | sim |  |  |  |  |
| `descricao` | text | sim |  |  |  |  |
| `presenca` | text | sim |  |  |  | Modo de execução (presencial, remoto etc.). |
| `avaliada_em` | date | sim |  |  |  |  |
| `observacoes` | text | sim |  |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `idx_pessoal_atividades_emp`, `pessoal_atividades_bubble_id_key`, `pessoal_atividades_id_emp_uidx`, `pessoal_atividades_pkey`

## pessoal_atividades_executores

Quem executa uma atividade (funcionário ou fornecedor), com recorrência e tempo dedicado. Espelho do Bubble; editada em Pessoal > Atribuições.

- **LGPD:** trabalhista · titulares: funcionários; fornecedores PF
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `recorrente` | boolean | sim |  |  |  |  |
| `horas_execucao_semanal` | numeric | sim |  |  | trabalhista |  |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `atividade_id` | uuid | sim |  | → pessoal_atividades (**cascade**) |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `tempo_min_mes` | integer | sim |  |  | trabalhista | Minutos por mês dedicados à atividade. |
| `avaliado_em` | date | sim |  |  |  |  |
| `recorrencia` | text | sim |  |  |  |  |
| `frequencia` | text | sim |  |  |  |  |
| `fornecedor_id` | uuid | sim |  | → empresa |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `idx_pessoal_ativ_exec_fornecedor`, `idx_pessoal_ativ_exec_func`, `pessoal_atividades_executores_bubble_id_key`, `pessoal_atividades_executores_pkey`, `ux_pessoal_ativ_exec_fornecedor`, `ux_pessoal_ativ_exec_par`

## pessoal_atividades_ferramentas

Espelho de "Pessoal - Atividades ferramentas" do Bubble

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `nome` | text | sim |  |  |  |  |
| `tipo` | text | sim |  |  |  |  |
| `habilitacao_necessaria` | boolean | sim |  |  |  |  |
| `atividades_id` | uuid | sim |  | → pessoal_atividades |  | FK antiga à atividade, duplicada por atividade_id. |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `atividade_id` | uuid | sim |  | → pessoal_atividades (**cascade**) |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `idx_pessoal_ativ_ferr_ativ`, `pessoal_atividades_ferramentas_bubble_id_key`, `pessoal_atividades_ferramentas_pkey`

## pessoal_atividades_perigos

Perigo identificado numa atividade (fonte, circunstâncias, severidade, norma), base do levantamento de riscos de SST. Espelho do Bubble; editada em Pessoal > Atribuições.

- **LGPD:** trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `fonte` | text | sim |  |  |  |  |
| `descricao` | text | sim |  |  |  |  |
| `circunstancias` | text | sim |  |  |  |  |
| `riscos_raw` | jsonb | sim |  |  |  |  |
| `funcionarios_raw` | jsonb | sim |  |  | trabalhista | Lista de bubble_ids dos funcionários expostos ao perigo (legado). |
| `atividade_id` | uuid | sim |  | → pessoal_atividades (**cascade**) |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `severidade` | integer | sim |  |  |  |  |
| `norma` | text | sim |  |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `idx_pessoal_ativ_perigos_ativ`, `pessoal_atividades_perigos_bubble_id_key`, `pessoal_atividades_perigos_pkey`

## pessoal_atividades_riscos

Risco de SST de um perigo/atividade (tipo, lesões possíveis, severidade e probabilidade, inclusive residuais). Herdado do Bubble; editado em Pessoal > Atribuições (lib/db/pessoal-sst).

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `tipo` | text | sim |  |  |  |  |
| `possiveis_lesoes` | text | sim |  |  |  | Lesões possíveis em tese (não de uma pessoa). |
| `severidade` | text | sim |  |  |  |  |
| `probabilidade` | text | sim |  |  |  |  |
| `perigo_id` | uuid | sim |  | → pessoal_atividades_perigos |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `medidas_seguranca_raw` | jsonb | sim |  |  |  | Lista de bubble_ids de Pessoal - Atividade medidas segurança -- TODO: normalizar (junção N:N) |
| `atividade_id` | uuid | sim |  | → pessoal_atividades (**cascade**) |  |  |
| `categoria` | text | sim |  |  |  |  |
| `probabilidade_residual` | integer | sim |  |  |  | Probabilidade após as medidas de segurança. |
| `severidade_residual` | integer | sim |  |  |  | Severidade após as medidas de segurança. |
| `observacao` | text | sim |  |  |  |  |
| `executor_id` | uuid | sim |  | → pessoal_atividades_executores (**cascade**) |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `idx_pessoal_ativ_riscos_ativ`, `idx_pessoal_ativ_riscos_exec`, `pessoal_atividades_riscos_bubble_id_key`, `pessoal_atividades_riscos_pkey`

## pessoal_atribuicoes_cargo

Espelho de "Pessoal - Atribuições Do Cargo" do Bubble

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `atribuicao` | text | sim |  |  |  |  |
| `cargo_id` | uuid | sim |  | → pessoal_cargo |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `funcao_id` | uuid | sim |  | → pessoal_funcoes (**cascade**) |  |  |
| `descricao` | text | sim |  |  |  |  |
| `atividade_id` | uuid | sim |  | → pessoal_atividades (set null) |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `idx_pessoal_atrib_cargo_funcao`, `pessoal_atribuicoes_cargo_bubble_id_key`, `pessoal_atribuicoes_cargo_pkey`

## pessoal_ausencias

Ausência de um funcionário (período e motivo), ligada ao atestado, às férias ou à falta justificada que a explica. Espelho do Bubble; gravada em Pessoal (pessoal-saude e faltas) e usada na análise do ponto.

- **LGPD:** **sensível: saúde**, trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `inicio` | date | sim |  |  | trabalhista |  |
| `termino` | date | sim |  |  | trabalhista |  |
| `motivo` | text | sim |  |  | **sensível: saúde** | Motivo da ausência; pode indicar doença (atestado). |
| `periodo_raw` | text | sim |  |  | trabalhista | Intervalo de datas do Bubble em texto. |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `atestado_id` | uuid | sim |  | → pes_atestados_medicos | **sensível: saúde** | Atestado médico que justificou a ausência. |
| `ferias_id` | uuid | sim |  | → pessoal_ferias_gozo |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `observacao` | text | sim |  |  | **sensível: saúde** |  |
| `falta_id` | uuid | sim |  | → pessoal_faltas_justificadas (set null) |  |  |
| `compensacao_id` | uuid | sim |  | → pessoal_ponto_compensacoes (set null) |  | Pedido de compensação do banco de horas que gerou a ausência (dia inteiro autorizado). |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_ausencias_bubble_id_key`, `pessoal_ausencias_pkey`

## pessoal_cargo

Cargo do quadro de funcionários, com carga horária padrão e reduzida; eixo da tabela salarial. Espelho do Bubble; só lido em lib/db/carreira.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `nome` | text | não |  |  |  |  |
| `carga_horaria_padrao` | numeric | sim |  |  |  |  |
| `carga_horaria_reduzida` | numeric | sim |  |  |  |  |
| `sindicato_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_cargo_bubble_id_key`, `pessoal_cargo_pkey`

## pessoal_contatos_emergencia

Contatos de emergência do funcionário (nome, telefone e parentesco): quem avisar em caso de acidente ou urgência no trabalho. Cadastrados pela gestão do Pessoal ou pelo próprio funcionário em Meu perfil.

- **LGPD:** identificação · titulares: funcionarios e terceiros indicados (familiares)
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `funcionario_id` | uuid | não |  | → usuarios (**cascade**) | identificação | O funcionário dono do contato. |
| `nome` | text | não |  |  | identificação | Nome do contato (terceiro indicado pelo funcionário). |
| `telefone` | text | não |  |  | identificação | Telefone do contato, só dígitos, com DDD. |
| `vinculo` | text | sim |  |  | identificação | Parentesco ou relação com o funcionário. |
| `origem` | text | não | `'painel'::text` |  |  | Quem cadastrou: painel (gestão do Pessoal) ou perfil (o próprio funcionário). |
| `atualizado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem gravou por último. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `pessoal_contatos_emergencia_nome_check` `CHECK (((char_length(nome) >= 2) AND (char_length(nome) <= 120)))`; `pessoal_contatos_emergencia_origem_check` `CHECK ((origem = ANY (ARRAY['painel'::text, 'perfil'::text])))`; `pessoal_contatos_emergencia_telefone_check` `CHECK ((telefone ~ '^[0-9]{10,11}$'::text))`

Índices: `pessoal_contatos_emergencia_funcionario_idx`, `pessoal_contatos_emergencia_pkey`

## pessoal_contracheque_importacao_itens

Um funcionário de uma folha de contracheques importada: as páginas dele, a leitura da IA e a situação até virar o contracheque da remessa.

- **LGPD:** identificação, financeiro · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  | Identificador do item. |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  | Entidade (tenant). |
| `importacao_id` | uuid | não |  | → pessoal_contracheque_importacoes (**cascade**) |  | Importação a que pertence. |
| `paginas` | integer[] | não |  |  |  | Páginas do PDF deste funcionário. |
| `nome_lido` | text | sim |  |  | identificação | Nome do funcionário achado nas páginas. |
| `cpf_lido` | text | sim |  |  | identificação | CPF lido nas páginas. |
| `funcionario_id` | uuid | sim |  | → usuarios | identificação | Funcionário do cadastro (achado pelo CPF ou pelo nome, ou escolhido). |
| `arquivo` | text | não |  |  | financeiro | PDF só com as páginas deste funcionário (bucket pessoal). |
| `situacao` | text | não | `'pendente'::text` |  |  | pendente (a ler), lido, erro, aplicado (virou contracheque) ou descartado. |
| `leitura` | jsonb | sim |  |  | financeiro | Leitura da IA: nome, CPF, competência, total de proventos, total de descontos e valor líquido. |
| `erro` | text | sim |  |  |  | Motivo da falha na leitura. |
| `lido_em` | timestamp with time zone | sim |  |  |  | Quando a IA leu. |
| `contracheque_id` | uuid | sim |  | → pessoal_contracheques (set null) |  | Contracheque criado ao aplicar. |
| `aplicado_em` | timestamp with time zone | sim |  |  |  | Quando foi aplicado à remessa. |
| `aplicado_por` | uuid | sim |  | → usuarios | identificação | Quem aplicou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  | Criação do item. |

Checks: `pessoal_contracheque_importacao_itens_situacao_check` `CHECK ((situacao = ANY (ARRAY['pendente'::text, 'lido'::text, 'erro'::text, 'aplicado'::text, 'descartado'::text])))`

Índices: `pessoal_contracheque_importacao_itens_imp_idx`, `pessoal_contracheque_importacao_itens_pkey`

## pessoal_contracheque_importacoes

Folha de contracheques em PDF (um ou vários funcionários) enviada a uma remessa para separar por funcionário e ler o valor líquido (src/lib/db/contracheque-importacao.ts).

- **LGPD:** identificação, financeiro · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  | Identificador da importação. |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  | Entidade (tenant). |
| `remessa_id` | uuid | não |  | → pessoal_contracheques_remessas (**cascade**) |  | Remessa de contracheques que recebe a importação. |
| `arquivo` | text | não |  |  | financeiro | Caminho do PDF original no Storage (bucket pessoal). |
| `nome_arquivo` | text | sim |  |  |  | Nome do arquivo enviado. |
| `paginas` | integer | não | `0` |  |  | Número de páginas do PDF. |
| `criado_por` | uuid | sim |  | → usuarios | identificação | Quem enviou o PDF. |
| `created_at` | timestamp with time zone | não | `now()` |  |  | Envio do PDF. |

Índices: `pessoal_contracheque_importacoes_pkey`, `pessoal_contracheque_importacoes_remessa_idx`

## pessoal_contracheques

Contracheque (PDF) de um funcionário numa remessa da folha, com valor líquido e a ordem de pagamento gerada. Migrado do Bubble; enviado em Pessoal > Contracheques e liberado ao funcionário em Meu perfil.

- **LGPD:** financeiro, trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation_pai`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `ordem` | integer | sim |  |  |  |  |
| `liberado` | boolean | sim | `false` |  |  | Se o funcionário já pode ver o contracheque. |
| `arquivo` | text | sim |  |  | financeiro | PDF do contracheque. |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `remessa_id` | uuid | sim |  | → pessoal_contracheques_remessas |  |  |
| `valor_liquido` | numeric(14,2) | sim |  |  | financeiro | Valor líquido a pagar ao funcionário — vira o valor da ordem de pagamento. |
| `ordem_pagamento_id` | uuid | sim |  | → ordens_pagamento (set null) |  | Ordem de pagamento gerada no registro do contracheque (tipo Folha de pagamento). |
| `he_lidas` | jsonb | sim |  |  | financeiro | Linhas de hora extra lidas do contracheque: {chave, origem, linhas: [{rubrica, faixa, tipo, horas, valor, texto}]}. |
| `he_lidas_em` | timestamp with time zone | sim |  |  |  | Quando as linhas de hora extra foram lidas. |

Únicas: `UNIQUE (bubble_id)`

Índices: `idx_pessoal_contracheques_ordem`, `pessoal_contracheques_bubble_id_key`, `pessoal_contracheques_pkey`

## pessoal_contracheques_config

Configuração por entidade da geração de ordem de pagamento a partir dos contracheques (conta, departamento, forma de pagamento). Gravada em lib/db/contracheques-ordens.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `gerar_ordem` | boolean | não | `true` |  |  | Se cada contracheque registrado vira ordem de pagamento. |
| `centro_custo_despesa_id` | uuid | sim |  | → centros_de_custo |  |  |
| `departamento_id` | uuid | sim |  | → empresa_departamentos |  |  |
| `forma_pagamento` | text | não | `'Depósito bancário (TED)'::text` |  |  |  |
| `atualizada_por` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `he_rubricas` | jsonb | não | `'[]'::jsonb` |  |  | Rubricas de hora extra do contracheque da entidade: [{codigo, descricao, faixa (1\|2), tipo (horas\|valor)}]. "valor" soma só o valor (ex.: DSR sobre horas extras). |
| `he_referencia` | text | não | `'decimal'::text` |  |  | Como a referência das horas vem impressa: decimal (10,50 = 10h30) ou hhmm (10,30 = 10h30). "10:30" vale nos dois. |
| `he_ia_linhas` | boolean | não | `true` |  |  | Se a IA pode interpretar as linhas de hora extra que o texto não resolve. Vão só essas linhas, sem nome nem CPF. |
| `he_ler_imagem` | boolean | não | `false` |  |  | Se a IA pode ler o contracheque escaneado (sem texto) inteiro: vai a página toda, com nome, CPF e todos os valores. Desligado por padrão. |

Checks: `pessoal_contracheques_config_he_referencia_check` `CHECK ((he_referencia = ANY (ARRAY['decimal'::text, 'hhmm'::text])))`; `pessoal_contracheques_config_he_rubricas_check` `CHECK ((jsonb_typeof(he_rubricas) = 'array'::text))`

Índices: `pessoal_contracheques_config_pkey`, `ux_pessoal_contracheques_config_emp`

## pessoal_contracheques_remessas

Espelho de "Pessoal - Contracheques - remessas" do Bubble

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `decimo_terceiro` | boolean | sim |  |  |  |  |
| `ordem` | integer | sim |  |  |  |  |
| `ferias` | boolean | sim |  |  |  |  |
| `finalizada` | boolean | sim |  |  |  |  |
| `adiantamento` | boolean | sim |  |  |  |  |
| `complementar_mensal` | boolean | sim |  |  |  |  |
| `nome_remessa` | text | sim |  |  |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `data_pagamento` | date | sim |  |  |  | Dia do pagamento da folha — vencimento das ordens geradas pelos contracheques. |
| `liberar_em` | date | sim |  |  |  | Dia em que a rotina diária libera ao funcionário os contracheques ainda bloqueados (vazio = só liberação manual). |
| `liberada_automaticamente_em` | timestamp with time zone | sim |  |  |  | Quando a rotina diária liberou a remessa (uma vez; nova data futura zera). |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_contracheques_remessas_bubble_id_key`, `pessoal_contracheques_remessas_liberar_idx`, `pessoal_contracheques_remessas_pkey`

## pessoal_dependentes

Dependente de um funcionário (nome, CPF, nascimento, parentesco). Espelho do Bubble; alterações entram no movimento da folha enviado à contabilidade.

- **LGPD:** identificação · titulares: dependentes (menores!) de funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `cpf` | text | sim |  |  | identificação |  |
| `ativo` | boolean | sim |  |  |  |  |
| `nascimento` | date | sim |  |  | identificação |  |
| `nome_completo` | text | sim |  |  | identificação |  |
| `grau_parentesco` | text | sim |  |  | identificação |  |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_dependentes_bubble_id_key`, `pessoal_dependentes_pkey`

## pessoal_diarias_centros_custo

Conta contábil de cada gasto de diária. Busca: (quadro, departamento, tipo) → (quadro, sem departamento, tipo) → nada, e aí a ordem sai sem conta para o financeiro classificar.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `quadro` | text | não |  |  |  | funcionario \| diretor \| convidado (convidado de evento — só passagem e hospedagem, via Viagens). |
| `departamento_id` | uuid | sim |  | → empresa_departamentos |  |  |
| `despesa_tipo_id` | uuid | sim |  | → pessoal_diarias_despesa_tipos (**cascade**) |  |  |
| `centro_custo_id` | uuid | não |  | → centros_de_custo |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `pessoal_diarias_centros_custo_quadro_check` `CHECK ((quadro = ANY (ARRAY['funcionario'::text, 'diretor'::text, 'convidado'::text])))`

Índices: `pessoal_diarias_centros_custo_pkey`, `ux_diarias_centros_custo_chave`

## pessoal_diarias_descontos

Infração de trânsito abatida de uma diária na aprovação (valor descontado). Gravada em lib/db/diarias.

- **LGPD:** financeiro · titulares: funcionários; diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  |  |  |  |
| `diaria_solicitacao_id` | uuid | não |  | → pessoal_diarias_solicitacoes (**cascade**) |  |  |
| `infracao_id` | uuid | não |  | → veiculos_infracoes | financeiro | Multa de trânsito atribuída ao beneficiário. |
| `valor` | numeric | não |  |  | financeiro |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `pessoal_diarias_descontos_infracao_idx`, `pessoal_diarias_descontos_pkey`, `pessoal_diarias_descontos_solic_idx`

## pessoal_diarias_despesa_tipos

Gastos que podem acompanhar uma diária (hospedagem, alimentação, passagem). Cada um tem conta própria em pessoal_diarias_centros_custo.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `nome` | text | não |  |  |  |  |
| `descricao` | text | sim |  |  |  |  |
| `exige_comprovante` | boolean | não | `true` |  |  |  |
| `ativa` | boolean | não | `true` |  |  |  |
| `ordem` | integer | não | `0` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Índices: `pessoal_diarias_despesa_tipos_pkey`, `ux_diarias_despesa_tipos_nome`

## pessoal_diarias_despesas

Despesa extra (hospedagem, alimentação etc.) de uma diária migrada do Bubble, com custo e comprovante. Só leitura, no histórico de diárias.

- **LGPD:** financeiro · titulares: funcionários; diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `codigo` | text | sim |  |  |  |  |
| `lancamento_id` | uuid | sim |  | → pessoal_diarias_lancamentos (**cascade**) |  |  |
| `beneficiario_id` | uuid | sim |  | → usuarios |  |  |
| `tipo_despesa` | text | sim |  |  |  |  |
| `custo` | numeric(14,2) | sim |  |  | financeiro |  |
| `comprovante` | text | sim |  |  | financeiro | Arquivo do comprovante da despesa. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `idx_pessoal_diarias_despesas_lancamento`, `pessoal_diarias_despesas_pkey`, `ux_pessoal_diarias_despesas_bubble`

## pessoal_diarias_lancamentos

Diária histórica migrada do Bubble: data, atividade, local e valores pagos a um beneficiário. Só leitura, no histórico de diárias.

- **LGPD:** financeiro, trabalhista · titulares: funcionários; diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `codigo` | text | sim |  |  |  |  |
| `remessa_id` | uuid | sim |  | → pessoal_diarias_remessas (**cascade**) |  |  |
| `beneficiario_id` | uuid | sim |  | → usuarios |  |  |
| `tipo_id` | uuid | sim |  | → financeiro_diarias |  |  |
| `data` | date | sim |  |  |  |  |
| `atividade` | text | sim |  |  | trabalhista |  |
| `local` | text | sim |  |  | trabalhista | Local da viagem/atividade. |
| `valor_diaria` | numeric(14,2) | sim |  |  | financeiro |  |
| `valor_despesas` | numeric(14,2) | sim |  |  | financeiro |  |
| `valor_total` | numeric(14,2) | sim |  |  | financeiro |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Índices: `idx_pessoal_diarias_lancamentos_emp`, `idx_pessoal_diarias_lancamentos_remessa`, `pessoal_diarias_lancamentos_pkey`, `ux_pessoal_diarias_lancamentos_bubble`

## pessoal_diarias_remessas

Remessa mensal de diárias de um beneficiário (funcionário ou diretor): preparação, envio, avaliação, devolução e ordem de pagamento. Parte migrada do Bubble; fluxo em lib/db/diarias-remessas.

- **LGPD:** financeiro · titulares: funcionários; diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `codigo` | text | sim |  |  |  |  |
| `beneficiario_id` | uuid | sim |  | → usuarios |  |  |
| `departamento_id` | uuid | sim |  | → empresa_departamentos |  |  |
| `inicio` | date | sim |  |  |  |  |
| `termino` | date | sim |  |  |  |  |
| `ano` | integer | sim |  |  |  |  |
| `mes` | text | sim |  |  |  |  |
| `valor_total` | numeric(14,2) | sim |  |  | financeiro |  |
| `enviado` | boolean | sim |  |  |  |  |
| `avaliacao_aprovado` | boolean | sim |  |  |  |  |
| `avaliacao_data` | timestamp with time zone | sim |  |  |  |  |
| `avaliacao_observacao` | text | sim |  |  | financeiro |  |
| `avaliador_id` | uuid | sim |  | → usuarios |  |  |
| `forma_pagamento` | text | sim |  |  | financeiro |  |
| `ordem_pagamento_id` | uuid | sim |  | → ordens_pagamento (set null) |  |  |
| `pagamento_pago` | boolean | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `beneficiario_tipo` | text | sim |  |  |  | Quadro da remessa (funcionario \| diretor) — decide a porta (Pessoal ou Diretoria). Nulo nas migradas do sistema anterior. |
| `enviado_em` | timestamp with time zone | sim |  |  |  |  |
| `enviado_por` | uuid | sim |  | → usuarios |  |  |
| `situacao` | text | não | `'aberta'::text` |  |  | preparacao (a pessoa junta as diárias) \| aberta (enviada, em avaliação) \| devolvida \| reenviada \| aprovada (ordem gerada). |
| `devolucao_observacao` | text | sim |  |  | financeiro |  |
| `devolvida_em` | timestamp with time zone | sim |  |  |  |  |
| `devolvida_por` | uuid | sim |  | → usuarios |  |  |
| `reenviada_em` | timestamp with time zone | sim |  |  |  |  |
| `historico` | jsonb | não | `'[]'::jsonb` |  | financeiro | Passos da avaliação: [{em, por, acao: devolvida\|reenviada\|aprovada, observacao, pendencias:[{diariaId, observacao}]}]. |
| `enviada_avaliacao_em` | timestamp with time zone | sim |  |  |  |  |
| `enviada_avaliacao_por` | uuid | sim |  | → usuarios |  |  |
| `lembrete_em` | timestamp with time zone | sim |  |  |  | Último lembrete de remessa em preparação (um por semana, a partir de 7 dias da primeira diária). |

Checks: `pessoal_diarias_remessas_situacao_chk` `CHECK ((situacao = ANY (ARRAY['preparacao'::text, 'aberta'::text, 'devolvida'::text, 'reenviada'::text, 'aprovada'::text])))`

Índices: `idx_diarias_remessas_abertas`, `idx_diarias_remessas_situacao`, `idx_pessoal_diarias_remessas_benef`, `idx_pessoal_diarias_remessas_emp`, `pessoal_diarias_remessas_pkey`, `ux_pessoal_diarias_remessas_bubble`

## pessoal_diarias_solicitacao_despesas

Despesa extra anexada a uma solicitação de diária (descrição, valor, comprovante). Gravada em lib/db/diarias-despesas.

- **LGPD:** financeiro · titulares: funcionários; diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `solicitacao_id` | uuid | não |  | → pessoal_diarias_solicitacoes (**cascade**) |  |  |
| `tipo_id` | uuid | sim |  | → pessoal_diarias_despesa_tipos |  |  |
| `descricao` | text | sim |  |  | financeiro |  |
| `valor` | numeric | não |  |  | financeiro |  |
| `comprovante` | text | sim |  |  | financeiro | Arquivo do comprovante. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `pessoal_diarias_solicitacao_despesas_valor_check` `CHECK ((valor > (0)::numeric))`

Índices: `idx_diarias_solic_despesas_solicitacao`, `pessoal_diarias_solicitacao_despesas_pkey`

## pessoal_diarias_solicitacoes

Solicitação de diária de um funcionário ou diretor (período, motivo, valores, avaliação), que entra na remessa e gera ordem de pagamento. Gravada em lib/db/diarias.

- **LGPD:** financeiro, trabalhista · titulares: funcionários; diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `funcionario_id` | uuid | não |  | → usuarios |  |  |
| `diaria_id` | uuid | não |  | → financeiro_diarias |  |  |
| `quantidade` | numeric | não | `1` |  |  |  |
| `motivo` | text | não |  |  | trabalhista | Atividade/viagem que justifica a diária. |
| `data_inicio` | date | sim |  |  |  |  |
| `data_termino` | date | sim |  |  |  |  |
| `situacao` | text | não | `'aguardando'::text` |  |  |  |
| `valor_unitario` | numeric | sim |  |  | financeiro |  |
| `valor_total` | numeric | sim |  |  | financeiro |  |
| `avaliador_id` | uuid | sim |  | → usuarios |  |  |
| `avaliacao_data` | timestamp with time zone | sim |  |  |  |  |
| `avaliacao_observacao` | text | sim |  |  | financeiro |  |
| `ordem_pagamento_id` | uuid | sim |  | → ordens_pagamento |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |
| `beneficiario_tipo` | text | não | `'funcionario'::text` |  |  | Em que condição a pessoa recebe: funcionario (Pessoal) ou diretor (Diretoria). Decide a conta e quem avalia. |
| `departamento_id` | uuid | sim |  | → empresa_departamentos |  | Departamento que banca a atividade — dá a conta contábil da diária de diretor. |
| `solicitante_id` | uuid | sim |  | → usuarios |  | Quem lançou, quando não foi o próprio beneficiário (a secretaria lança pelo diretor sem conta). |
| `valor_despesas` | numeric | sim |  |  | financeiro | Soma das despesas extras aprovadas; valor_total continua sendo só a diária. |
| `remessa_id` | uuid | sim |  | → pessoal_diarias_remessas |  | Remessa do beneficiário em que a diária entrou ao ser lançada. |
| `valor_descontos` | numeric(12,2) | sim |  |  | financeiro | Infrações de trânsito abatidas na aprovação (a diária entra líquida na remessa). |
| `pendencia_observacao` | text | sim |  |  |  | Não conformidade apontada pelo avaliador na última devolução da remessa. |
| `complemento_de` | uuid | sim |  | → pessoal_diarias_solicitacoes |  | Diária já recebida de que esta solicitação é complemento: só despesas lançadas depois da viagem (valor da diária zero). |
| `projeto_id` | uuid | sim |  | → projeto (set null) | nenhum | Projeto da atividade que gerou a diária (opcional). A diária (com as despesas) entra no gasto do projeto. |

Checks: `pessoal_diarias_solicitacoes_beneficiario_tipo_check` `CHECK ((beneficiario_tipo = ANY (ARRAY['funcionario'::text, 'diretor'::text])))`; `pessoal_diarias_solicitacoes_quantidade_check` `CHECK ((quantidade > (0)::numeric))`; `pessoal_diarias_solicitacoes_situacao_check` `CHECK ((situacao = ANY (ARRAY['aguardando'::text, 'aprovada'::text, 'reprovada'::text, 'cancelada'::text])))`

Índices: `idx_diarias_solicitacoes_complemento`, `idx_diarias_solicitacoes_departamento`, `idx_diarias_solicitacoes_funcionario`, `idx_diarias_solicitacoes_remessa`, `idx_diarias_solicitacoes_situacao`, `idx_diarias_solicitacoes_tipo_benef`, `pessoal_diarias_solicitacoes_pkey`, `pessoal_diarias_solicitacoes_projeto_idx`

## pessoal_faltas_config

Regras por entidade das faltas justificadas: limites por ano/mês/semana, tipos de justificativa e exigência de comprovante. Gravada em lib/db/faltas.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `limite_ano` | integer | sim |  |  |  |  |
| `limite_mes` | integer | sim |  |  |  |  |
| `limite_semana` | integer | sim |  |  |  |  |
| `tipos` | text[] | sim |  |  |  | Tipos de justificativa oferecidos no pedido. |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `atualizado_por_id` | uuid | sim |  | → usuarios |  |  |
| `exige_comprovacao` | boolean | não | `false` |  |  |  |
| `trava_sem_comprovacao` | boolean | não | `false` |  |  | Impede autorizar falta sem comprovante. |

Checks: `pessoal_faltas_config_limite_ano_check` `CHECK (((limite_ano IS NULL) OR (limite_ano >= 0)))`; `pessoal_faltas_config_limite_mes_check` `CHECK (((limite_mes IS NULL) OR (limite_mes >= 0)))`; `pessoal_faltas_config_limite_semana_check` `CHECK (((limite_semana IS NULL) OR (limite_semana >= 0)))`

Índices: `pessoal_faltas_config_pkey`, `ux_pessoal_faltas_config_emp`

## pessoal_faltas_justificadas

Pedido de falta justificada de um funcionário (data, tipo, comprovante, autorização ou recusa). Migrado do Bubble; gravado em Meu perfil e avaliado em Pessoal (lib/db/faltas).

- **LGPD:** trabalhista, **sensível: saúde** · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `falta_numero` | integer | sim |  |  |  | Número sequencial da falta no período. |
| `solicitacao_numero` | integer | sim |  |  |  |  |
| `data_falta` | date | sim |  |  | trabalhista |  |
| `data_autorizacao` | date | sim |  |  |  |  |
| `justificativa_tipo` | text | sim |  |  | trabalhista |  |
| `comprovacao` | text | sim |  |  | **sensível: saúde** | Arquivo comprovante; pode ser documento médico. |
| `autorizado` | boolean | sim | `false` |  |  |  |
| `ano` | text | sim |  |  |  |  |
| `mes` | text | sim |  |  |  |  |
| `autorizador_id` | uuid | sim |  | → usuarios |  |  |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `periodo_id` | uuid | sim |  | → pessoal_faltas_justificadas_periodo |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `recusado` | boolean | não | `false` |  |  |  |
| `motivo_recusa` | text | sim |  |  | trabalhista |  |
| `observacao` | text | sim |  |  | trabalhista |  |
| `solicitado_por_id` | uuid | sim |  | → usuarios |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `cancelado_em` | timestamp with time zone | sim |  |  |  | Quando a falta foi cancelada (null = vigente). Cancelada não conta no limite, no ponto nem na folha; fica só como histórico. |
| `cancelado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem cancelou: o próprio funcionário (enquanto aguardava) ou a gestão de pessoal (já autorizada). |

Únicas: `UNIQUE (bubble_id)`

Índices: `idx_faltas_justificadas_funcionario_data`, `pessoal_faltas_justificadas_bubble_id_key`, `pessoal_faltas_justificadas_pkey`

## pessoal_faltas_justificadas_periodo

Espelho de "Pessoal - Faltas justificadas - período" do Bubble

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `act_inicio_fim` | text | sim |  |  |  | Campo "ACT (início - fim)" -- relação reversa FALTAS JUSTIFICADAS (list) não migrada como coluna; FK fica em pessoal_faltas_justificadas.periodo_id |
| `finalizado` | boolean | sim |  |  |  |  |
| `inicio_vigencia` | date | sim |  |  |  |  |
| `termino_vigencia` | date | sim |  |  |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_faltas_justificadas_periodo_bubble_id_key`, `pessoal_faltas_justificadas_periodo_pkey`

## pessoal_feriados

Feriado estadual ou municipal da entidade (os nacionais o sistema já conhece), por sede: entra no ponto, no uso fora do expediente e no início das férias.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `data` | date | não |  |  |  | Dia do feriado (se recorrente, vale o dia e o mês em todo ano a partir deste). |
| `nome` | text | não |  |  |  | Nome do feriado (ex.: Aniversário de Macaé). |
| `abrangencia` | text | não | `'municipal'::text` |  |  | estadual ou municipal. |
| `recorrente` | boolean | não | `true` |  |  | Repete todo ano no mesmo dia e mês. |
| `sede_ids` | uuid[] | não | `'{}'::uuid[]` |  |  | Sedes (empresa_sede) em que vale; vazio = todas. |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem cadastrou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `pessoal_feriados_abrangencia_check` `CHECK ((abrangencia = ANY (ARRAY['estadual'::text, 'municipal'::text])))`; `pessoal_feriados_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`

Índices: `pessoal_feriados_emp_idx`, `pessoal_feriados_pkey`

## pessoal_ferias

Período aquisitivo/concessivo de férias de um funcionário, com dias disponíveis e abono. Espelho do Bubble; lido em Pessoal > Férias (lib/db/ferias).

- **LGPD:** trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `concessivo_inicio` | date | sim |  |  | trabalhista |  |
| `concessivo_termino` | date | sim |  |  | trabalhista |  |
| `aquisitivo_inicio` | date | sim |  |  | trabalhista |  |
| `aquisitivo_termino` | date | sim |  |  | trabalhista |  |
| `finalizado` | boolean | sim |  |  |  |  |
| `dias_disponiveis` | numeric | sim |  |  | trabalhista |  |
| `abono_pecuniario` | boolean | sim |  |  | trabalhista |  |
| `trabalhador_id` | uuid | sim |  | → usuarios |  | Funcionário dono do período. |
| `empregador_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_ferias_bubble_id_key`, `pessoal_ferias_pkey`

## pessoal_ferias_gozo

Gozo de férias solicitado por um funcionário dentro de um período (datas, dias, abono, autorização, aviso). Espelho do Bubble; pedido em Meu perfil e autorizado em Pessoal > Férias.

- **LGPD:** trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `dias` | numeric | sim |  |  | trabalhista |  |
| `inicio` | date | sim |  |  | trabalhista |  |
| `termino` | date | sim |  |  | trabalhista |  |
| `ano` | text | sim |  |  |  |  |
| `mes` | text | sim |  |  |  |  |
| `autorizado` | boolean | sim |  |  |  |  |
| `aviso_ferias_url` | text | sim |  |  | trabalhista | URL do arquivo no Bubble CDN -- TODO: migrar para Supabase Storage |
| `periodo_gozo_raw` | text | sim |  |  |  | Campo date_range do Bubble armazenado como texto -- TODO: normalizar |
| `data_autorizacao` | date | sim |  |  |  |  |
| `autorizador_observacoes` | text | sim |  |  | trabalhista |  |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `autorizador_id` | uuid | sim |  | → usuarios |  |  |
| `empregador_id` | uuid | sim |  | → empresa |  |  |
| `ferias_periodo_id` | uuid | sim |  | → pessoal_ferias |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `abono_solicitado` | boolean | não | `false` |  | trabalhista |  |
| `cancelado_em` | timestamp with time zone | sim |  |  |  | Quando o gozo foi cancelado (null = vigente). Cancelado não conta no saldo nem nas 3 partes do período; fica só como histórico. |
| `cancelado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem cancelou: o próprio funcionário (até o início das férias) ou alguém da gestão de pessoal. |
| `dias_em_dobro` | smallint | sim |  |  | trabalhista | Dias do gozo depois do fim do período concessivo: pagos em dobro (CLT art. 137). Nulo ou 0 = dentro do prazo. |

Únicas: `UNIQUE (bubble_id)`

Checks: `pessoal_ferias_gozo_dias_em_dobro_check` `CHECK (((dias_em_dobro IS NULL) OR (dias_em_dobro >= 0)))`

Índices: `pessoal_ferias_gozo_bubble_id_key`, `pessoal_ferias_gozo_pkey`

## pessoal_folha_competencias

Competências do movimento da folha ENVIADAS à contabilidade, com a fotografia (snapshot) das linhas entregues. Competência sem linha aqui está aberta.

- **LGPD:** identificação, financeiro, trabalhista · titulares: funcionários; dependentes
- **RLS:** ligado · policies: `tenant_isolation`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  |  |  |  |
| `competencia` | text | não |  |  |  |  |
| `situacao` | text | não | `'enviada'::text` |  |  |  |
| `enviada_em` | timestamp with time zone | não | `now()` |  |  |  |
| `enviada_por` | uuid | sim |  | → usuarios |  |  |
| `observacao` | text | sim |  |  | trabalhista |  |
| `snapshot` | jsonb | não | `'[]'::jsonb` |  | financeiro | Linhas do movimento enviadas à contabilidade, com nome, CPF, matrícula, descrição e valor por funcionário. |
| `total_itens` | integer | não | `0` |  |  |  |
| `recebida_em` | timestamp with time zone | sim |  |  |  |  |
| `recebida_por` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (emp_proprietaria_id, competencia)`

Checks: `pessoal_folha_competencias_competencia_check` `CHECK ((competencia ~ '^\d{4}-(0[1-9]|1[0-2])$'::text))`; `pessoal_folha_competencias_situacao_check` `CHECK ((situacao = 'enviada'::text))`

Índices: `pessoal_folha_competencias_emp_proprietaria_id_competencia_key`, `pessoal_folha_competencias_pkey`

## pessoal_folha_config

Configuração do movimento da folha para a contabilidade, uma linha por entidade (src/lib/db/folha-movimento.ts).

- **LGPD:** identificação · titulares: usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `emp_proprietaria_id` | uuid | não |  | → empresa |  | Entidade (tenant). |
| `marco_inicial` | timestamp with time zone | sim |  |  |  | Marco inicial do movimento: o que foi registrado até este momento conta como enviado à contabilidade e pago; competências enviadas antes dele são desconsideradas. |
| `marco_observacao` | text | sim |  |  |  | Por que o marco foi definido. |
| `marco_definido_por` | uuid | sim |  | → usuarios | identificação | Quem definiu o marco. |
| `marco_definido_em` | timestamp with time zone | sim |  |  |  | Quando o marco foi definido. |
| `created_at` | timestamp with time zone | não | `now()` |  |  | Criação do registro. |
| `he_faixa1_percentual` | numeric(5,2) | não | `50` |  |  | Percentual da faixa 1 de hora extra (colunas *_70 de pessoal_registro_ponto); padrão 50%, o mínimo da CLT. |
| `he_faixa2_percentual` | numeric(5,2) | não | `100` |  |  | Percentual da faixa 2 de hora extra (colunas *_100 de pessoal_registro_ponto: domingos, feriados e folgas); padrão 100%. |
| `he_faixa2_sabado` | boolean | não | `true` |  |  | Apuração do ponto: horas a mais no sábado vão para a faixa 2 (senão, faixa 1). |
| `he_faixa2_domingo` | boolean | não | `true` |  |  | Apuração do ponto: horas a mais no domingo vão para a faixa 2. |
| `he_faixa2_feriado` | boolean | não | `true` |  |  | Apuração do ponto: horas a mais em feriado vão para a faixa 2. |
| `he_negativas` | text | não | `'faixa1'::text` |  |  | Apuração do ponto: horas negativas descontam só da faixa 1 (faixa1, pode ficar negativa); da faixa 1 até zerar e o resto da faixa 2 (faixa1_depois_faixa2, a faixa 2 pode ficar negativa); ou da faixa 1 até zerar, depois da faixa 2 até zerar e o resto negativo na faixa 1 (faixa2_ate_zerar). |
| `he_tolerancia_diaria_min` | integer | não | `10` |  |  | Apuração do ponto: diferença diária até estes minutos não conta, nem a mais nem a menos (CLT art. 58, § 1º: até 10). |
| `he_ocorrencias_abonam` | text[] | não | `ARRAY['Feriado'::text, 'Férias'::text, 'Atestado'::text, 'Folga'::text, 'Compensado'::text, 'Recesso'::text, 'DSR'::text, 'Abono'::text, 'Abonado'::text, 'Licença'::text]` |  |  | Apuração do ponto: ocorrências do cartão que abonam o dia (sem jornada prevista nem falta). |
| `he_mes_sem_batidas` | text | não | `'alertar'::text` |  |  | Apuração do ponto: funcionário sem nenhuma batida no mês — só alertar (alertar) ou lançar o negativo mesmo assim (lancar). |
| `ferias_pagamento_dias` | smallint | sim |  |  |  | Prazo do pagamento das férias: quantos dias antes do início do gozo (úteis ou corridos, ver ferias_pagamento_dias_uteis). Nulo: o aviso de férias não mostra data de pagamento. |
| `ferias_pagamento_dias_uteis` | boolean | não | `false` |  |  | Se o prazo do pagamento das férias conta dias úteis (pula sábado, domingo e feriados nacionais) ou corridos. |
| `ferias_pagamento_descricao` | text | sim |  |  |  | O que é pago nas férias, como aparece no aviso (ex.: gratificação de férias de 100% da remuneração). |
| `ferias_pagamento_fundamento` | text | sim |  |  |  | Fundamento da regra de pagamento citado no aviso (ex.: cláusula 3ª do ACT). Opcional. |
| `reembolso_prazo_dias` | integer | sim |  |  |  | Reembolso do ACT: até quantos dias depois da data da despesa o pedido é aceito (null = sem limite). Vale para o pedido do funcionário (Meu perfil e Telegram). |
| `acerto_meses` | smallint[] | sim |  |  |  | Meses (1 a 12) em que a entidade zera o banco de horas (o ACT pode fixá-los); a caixa de entrada lembra. Vazio = sem acerto recorrente. |
| `acerto_faixas` | text | não | `'ambas'::text` |  |  | Acerto recorrente: faixas zeradas (ambas, faixa1, faixa2). |
| `acerto_motivo` | text | não | `'compensado'::text` |  |  | Acerto recorrente: motivo padrão. |
| `ponto_he_limite_diario_min` | smallint | não | `120` |  |  | Limite diário de hora extra (minutos; CLT art. 59: 120). Acima dele, a hora extra exige justificativa mesmo autorizada. |
| `ponto_intervalo_min` | smallint | não | `60` |  |  | Intervalo intrajornada mínimo em jornada acima de 6 h (minutos; CLT art. 71: 60). |
| `ponto_interjornada_min` | smallint | não | `660` |  |  | Descanso mínimo entre jornadas (minutos; CLT art. 66: 660 = 11 h). |
| `ponto_jornada_max_min` | smallint | não | `600` |  |  | Jornada máxima no dia (minutos; padrão 600 = 10 h). |
| `ponto_prazo_justificativa_dias` | smallint | não | `3` |  |  | Dias úteis para o funcionário justificar uma ocorrência do ponto. |
| `ponto_motivos` | jsonb | sim |  |  |  | Catálogo de motivos de justificativa do ponto: [{chave, rotulo, anexo, ativo}]. Null = o padrão do sistema. |
| `roteiro_itens_admissao` | text[] | sim |  |  |  | Itens próprios da entidade no roteiro de admissão, além da lista padrão. |
| `roteiro_itens_desligamento` | text[] | sim |  |  |  | Itens próprios da entidade no roteiro de desligamento, além da lista padrão. |

Checks: `ck_folha_config_ferias_pagamento_dias` `CHECK (((ferias_pagamento_dias IS NULL) OR ((ferias_pagamento_dias >= 0) AND (ferias_pagamento_dias <= 60))))`; `pessoal_folha_config_acerto_faixas_check` `CHECK ((acerto_faixas = ANY (ARRAY['ambas'::text, 'faixa1'::text, 'faixa2'::text])))`; `pessoal_folha_config_acerto_meses_check` `CHECK (((acerto_meses IS NULL) OR (acerto_meses <@ ARRAY[(1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint, (5)::smallint, (6)::smallint, (7)::smallint, (8)::smallint, (9)::smallint, (10)::smallint, (11)::smallint, (12)::smallint])))`; `pessoal_folha_config_acerto_motivo_check` `CHECK ((acerto_motivo = ANY (ARRAY['pago'::text, 'compensado'::text, 'vencido'::text, 'rescisao'::text, 'acordo'::text, 'outro'::text])))`; `pessoal_folha_config_he_mes_sem_batidas_check` `CHECK ((he_mes_sem_batidas = ANY (ARRAY['alertar'::text, 'lancar'::text])))`; `pessoal_folha_config_he_negativas_check` `CHECK ((he_negativas = ANY (ARRAY['faixa1'::text, 'faixa1_depois_faixa2'::text, 'faixa2_ate_zerar'::text])))`; `pessoal_folha_config_he_tolerancia_check` `CHECK (((he_tolerancia_diaria_min >= 0) AND (he_tolerancia_diaria_min <= 60)))`; `pessoal_folha_config_ponto_limites_check` `CHECK ((((ponto_he_limite_diario_min >= 1) AND (ponto_he_limite_diario_min <= 720)) AND ((ponto_intervalo_min >= 0) AND (ponto_intervalo_min <= 240)) AND ((ponto_interjornada_min >= 0) AND (ponto_interjornada_min <= 1440)) AND ((ponto_jornada_max_min >= 60) AND (ponto_jornada_max_min <= 1440)) AND ((ponto_prazo_justificativa_dias >= 1) AND (ponto_prazo_justificativa_dias <= 60))))`; `pessoal_folha_config_ponto_motivos_check` `CHECK (((ponto_motivos IS NULL) OR (jsonb_typeof(ponto_motivos) = 'array'::text)))`; `pessoal_folha_config_reembolso_prazo_dias_check` `CHECK (((reembolso_prazo_dias IS NULL) OR ((reembolso_prazo_dias >= 1) AND (reembolso_prazo_dias <= 3650))))`

Índices: `pessoal_folha_config_pkey`

## pessoal_funcionario_funcao

Função (atribuição) exercida por um funcionário. Gravada em Pessoal > Atribuições; alterações entram no movimento da folha.

- **LGPD:** trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `funcao_id` | uuid | sim |  | → pessoal_funcoes (**cascade**) |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `idx_pessoal_func_funcao_funcao`, `pessoal_funcionario_funcao_pkey`, `ux_pessoal_func_funcao_pessoa`

## pessoal_funcionario_jornada

LEGADO (até 09/11/2026): jornada gravada em cada funcionário, por dia da semana. Substituída por pessoal_jornadas + pessoal_jornada_funcionarios; o sistema não lê nem grava mais aqui.

- **LGPD:** trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `dia_semana` | smallint | sim |  |  | trabalhista |  |
| `hora_inicio` | time without time zone | sim |  |  | trabalhista |  |
| `hora_fim` | time without time zone | sim |  |  | trabalhista |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Índices: `idx_pessoal_jornada_func`, `pessoal_funcionario_jornada_pkey`, `ux_pessoal_jornada_dia`

## pessoal_funcionario_sede

Sede em que cada funcionário trabalha (uma por pessoa): decide os feriados locais que valem para ele.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `funcionario_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Funcionário. |
| `sede_id` | uuid | não |  | → empresa_sede (**cascade**) | trabalhista | Sede (empresa_sede) onde trabalha. |
| `atualizado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem definiu. |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (emp_proprietaria_id, funcionario_id)`

Índices: `pessoal_funcionario_sede_pkey`, `pessoal_funcionario_sede_unico`

## pessoal_funcoes

Catálogo de funções da entidade (nome, descrição) atribuíveis aos funcionários. Gravado em Pessoal > Atribuições.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `nome` | text | sim |  |  |  |  |
| `descricao` | text | sim |  |  |  |  |
| `ativo` | boolean | não | `true` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Índices: `idx_pessoal_funcoes_emp`, `pessoal_funcoes_pkey`

## pessoal_ghe

Grupo Homogêneo de Exposição (GHE) de SST: funcionários expostos aos mesmos riscos. Gravado em Pessoal > Atribuições.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `nome` | text | sim |  |  |  |  |
| `descricao` | text | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Índices: `idx_pessoal_ghe_emp`, `pessoal_ghe_pkey`

## pessoal_ghe_membros

Funcionário integrante de um GHE (grupo de exposição a riscos de SST). Gravado em Pessoal > Atribuições.

- **LGPD:** trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `ghe_id` | uuid | sim |  | → pessoal_ghe (**cascade**) |  |  |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Índices: `idx_pessoal_ghe_membros_func`, `pessoal_ghe_membros_pkey`, `ux_pessoal_ghe_membro`

## pessoal_informes_rendimentos

Informe de rendimentos anual (PDF) de um funcionário numa remessa, liberado para consulta em Meu perfil. Espelho do Bubble; enviado em Pessoal > Informes.

- **LGPD:** financeiro · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `arquivo_url` | text | sim |  |  | financeiro | URL do arquivo no Bubble CDN -- TODO: migrar para Supabase Storage |
| `ordem` | integer | sim |  |  |  |  |
| `liberado` | boolean | sim |  |  |  |  |
| `ano_referencia_os` | text | sim |  |  |  | Ano de referência em texto (option set do Bubble). |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `remessa_id` | uuid | sim |  | → pessoal_informes_rendimentos_remessas |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_informes_rendimentos_bubble_id_key`, `pessoal_informes_rendimentos_pkey`

## pessoal_informes_rendimentos_remessas

Espelho de "Pessoal - Informes de rendimentos - Remessas" do Bubble

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `ordem` | integer | sim |  |  |  |  |
| `fechada` | boolean | sim |  |  |  |  |
| `ano_referencia` | date | sim |  |  |  |  |
| `ano_referencia_os` | text | sim |  |  |  | Ano de referência em texto (option set do Bubble). |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_informes_rendimentos_remessas_bubble_id_key`, `pessoal_informes_rendimentos_remessas_pkey`

## pessoal_jornada_dias

Horário de cada dia da semana de uma jornada (0=domingo … 6=sábado). Dia sem linha = sem expediente.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `jornada_id` | uuid | não |  | → pessoal_jornadas (**cascade**) |  |  |
| `dia_semana` | smallint | não |  |  |  |  |
| `hora_inicio` | time without time zone | não |  |  | nenhum | Entrada do primeiro turno do dia. |
| `hora_fim` | time without time zone | não |  |  | nenhum | Saída do primeiro turno do dia. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `hora_inicio_2` | time without time zone | sim |  |  | nenhum | Entrada do segundo turno (volta do intervalo intrajornada); null = dia de turno único. |
| `hora_fim_2` | time without time zone | sim |  |  | nenhum | Saída do segundo turno (última saída do dia); null = dia de turno único. |

Checks: `pessoal_jornada_dias_dia_semana_check` `CHECK (((dia_semana >= 0) AND (dia_semana <= 6)))`; `pessoal_jornada_dias_horario` `CHECK ((hora_fim > hora_inicio))`; `pessoal_jornada_dias_segundo_turno` `CHECK ((((hora_inicio_2 IS NULL) AND (hora_fim_2 IS NULL)) OR ((hora_inicio_2 IS NOT NULL) AND (hora_fim_2 IS NOT NULL) AND (hora_inicio_2 > hora_fim) AND (hora_fim_2 > hora_inicio_2))))`

Índices: `pessoal_jornada_dias_dia`, `pessoal_jornada_dias_pkey`

## pessoal_jornada_funcionarios

Jornada de trabalho de cada funcionário (uma por funcionário). Alterações entram no movimento da folha.

- **LGPD:** trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `funcionario_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Funcionário. |
| `jornada_id` | uuid | não |  | → pessoal_jornadas (restrict) | trabalhista | Jornada a que está vinculado. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Índices: `pessoal_jornada_funcionarios_jornada`, `pessoal_jornada_funcionarios_pkey`, `pessoal_jornada_funcionarios_um`

## pessoal_jornadas

Jornadas de trabalho da entidade (ex.: "Administrativo 8h–17h"): configuradas uma vez e vinculadas aos funcionários. Alterar a jornada altera todos os vinculados (09/11/2026).

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `nome` | text | não |  |  | nenhum | Nome da jornada, único na entidade. |
| `observacao` | text | sim |  |  | nenhum | Observação livre (ex.: cláusula do acordo que a define). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `pessoal_jornadas_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`

Índices: `pessoal_jornadas_nome`, `pessoal_jornadas_pkey`

## pessoal_nivel_salarial

Lançamento de nível salarial de um funcionário (nível atual e próximo, tipo de avanço: automático, mérito, ajuste, inicial). Espelho do Bubble; gravado em Pessoal > Níveis (lib/db/carreira).

- **LGPD:** financeiro, trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `ano` | text | sim |  |  |  |  |
| `mes` | text | sim |  |  |  |  |
| `proximo_nivel_texto` | text | sim |  |  | trabalhista |  |
| `tipo_avanco` | text | sim |  |  | trabalhista |  |
| `proximo_nivel_data` | date | sim |  |  | trabalhista |  |
| `nivel_atual_data` | date | sim |  |  | trabalhista |  |
| `id_schedule_proximo_nivel` | text | sim |  |  |  | Id do agendamento do Bubble que fazia o avanço; legado. |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `nivel_atual_id` | uuid | sim |  | → pessoal_nivel_salarial_base | financeiro | Degrau em pessoal_nivel_salarial_base (dá o salário base). |
| `proximo_nivel_id` | uuid | sim |  | → pessoal_nivel_salarial_base |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_nivel_salarial_bubble_id_key`, `pessoal_nivel_salarial_pkey`

## pessoal_nivel_salarial_base

Tabela salarial: cargo x nível vertical x horizontal x carreira, com o salário base. Espelho do Bubble; cadastrada em Pessoal > Níveis.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim | `'c763cb99-edfd-4840-8453-ed3fcb66d4a1'::uuid` | → empresa |  |  |
| `ordem` | integer | sim |  |  |  |  |
| `nivel_vertical` | text | sim |  |  |  | Faixa vertical da tabela (ex.: 428). |
| `salario_base` | numeric | sim |  |  |  |  |
| `nivel_horizontal` | text | sim |  |  |  | Letra horizontal (A, B). |
| `nivel_carreira` | text | sim |  |  |  | Júnior, Pleno ou Sênior. |
| `cargo_id` | uuid | sim |  | → pessoal_cargo |  |  |
| `sindicato_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `tabela_id` | uuid | sim |  | → pessoal_tabelas_salariais |  | Tabela salarial a que o degrau pertence. |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_nivel_salarial_base_bubble_id_key`, `pessoal_nivel_salarial_base_pkey`, `pessoal_nivel_salarial_base_tabela_idx`

## pessoal_ponto_acerto_itens

Quem foi zerado num acerto do banco de horas e quanto.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `acerto_id` | uuid | não |  | → pessoal_ponto_acertos (**cascade**) |  | Acerto a que pertence. |
| `funcionario_id` | uuid | não |  | → usuarios | identificação | Funcionário zerado. |
| `competencia` | text | não |  |  |  | Mês do acerto (cópia, para impedir dois acertos da mesma pessoa no mesmo mês). |
| `saldo_70` | numeric(8,2) | sim |  |  | trabalhista | Saldo da faixa 1 zerado (negativo = horas a descontar). Null = faixa não zerada. |
| `saldo_100` | numeric(8,2) | sim |  |  | trabalhista | Saldo da faixa 2 zerado (negativo = horas a descontar). Null = faixa não zerada. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (funcionario_id, competencia)`; `UNIQUE (acerto_id, funcionario_id)`

Índices: `pessoal_ponto_acerto_itens_func_idx`, `pessoal_ponto_acerto_itens_mes_unico`, `pessoal_ponto_acerto_itens_pkey`, `pessoal_ponto_acerto_itens_unica`

## pessoal_ponto_acertos

Marco de acerto do banco de horas: no fechamento do mês, o saldo das pessoas do acerto é zerado (pago, compensado, vencido, rescisão, acordo). Saldo negativo zerado é descontado em folha.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `competencia` | text | não |  |  |  | Mês do acerto (AAAA-MM): o saldo no fechamento dele é zerado; a remessa seguinte começa do zero. |
| `faixas` | text | não | `'ambas'::text` |  |  | Faixas zeradas: ambas, faixa1 (colunas *_70) ou faixa2 (colunas *_100). |
| `motivo` | text | não |  |  |  | pago (em folha), compensado (em folga), vencido (prazo de compensação), rescisao, acordo ou outro. |
| `observacao` | text | sim |  |  |  | Explicação do acerto (cláusula do ACT, acordo individual). |
| `alcance` | text | não | `'parcial'::text` |  |  | individual, parcial (algumas pessoas) ou massa (todos). |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem lançou o acerto. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `negativas` | text | não | `'descontar'::text` |  | trabalhista | O que acontece com o saldo NEGATIVO zerado no acerto: descontar em folha (padrão) ou perdoar (abonar, nada a lançar). |

Checks: `pessoal_ponto_acertos_alcance_check` `CHECK ((alcance = ANY (ARRAY['individual'::text, 'parcial'::text, 'massa'::text])))`; `pessoal_ponto_acertos_competencia_check` `CHECK ((competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text))`; `pessoal_ponto_acertos_faixas_check` `CHECK ((faixas = ANY (ARRAY['ambas'::text, 'faixa1'::text, 'faixa2'::text])))`; `pessoal_ponto_acertos_motivo_check` `CHECK ((motivo = ANY (ARRAY['pago'::text, 'compensado'::text, 'vencido'::text, 'rescisao'::text, 'acordo'::text, 'outro'::text])))`; `pessoal_ponto_acertos_negativas_check` `CHECK ((negativas = ANY (ARRAY['descontar'::text, 'perdoar'::text])))`

Índices: `pessoal_ponto_acertos_emp_idx`, `pessoal_ponto_acertos_pkey`

## pessoal_ponto_afd_arquivos

AFD (Arquivo Fonte de Dados) importado do relógio de ponto: o relógio, o período, o hash e o original guardado.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `nome_arquivo` | text | sim |  |  |  | Nome do arquivo enviado. |
| `hash` | text | não |  |  |  | SHA-256 do conteúdo: o mesmo arquivo não entra duas vezes. |
| `layout` | text | não |  |  |  | 1510 (PIS) ou 671 (CPF). |
| `cnpj` | text | sim |  |  |  | CNPJ do empregador no cabeçalho do AFD. |
| `rep` | text | sim |  |  |  | Número de fabricação do relógio (REP). |
| `periodo_inicio` | date | sim |  |  |  | Primeiro dia do período do arquivo. |
| `periodo_fim` | date | sim |  |  |  | Último dia do período do arquivo. |
| `gerado_em` | timestamp without time zone | sim |  |  |  | Quando o arquivo foi gerado (cabeçalho). |
| `total_batidas` | integer | não | `0` |  |  | Batidas atribuíveis (com PIS ou CPF). |
| `sem_identificador` | jsonb | não | `'[]'::jsonb` |  | trabalhista | Batidas sem PIS/CPF (inclusão manual exportada zerada): [{data, hora}]. |
| `arquivo` | text | sim |  |  | trabalhista | O arquivo original no bucket pessoal. |
| `remessa_id` | uuid | sim |  | → pessoal_registro_ponto_remessas (set null) |  | Remessa de ponto em que foi importado. |
| `importado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem importou. |
| `aplicado_em` | timestamp with time zone | sim |  |  |  | Quando as batidas viraram as marcações da remessa. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `conteudo` | text | sim |  |  | trabalhista | O AFD original, como veio do relógio (texto; o hash confere). |

Únicas: `UNIQUE (emp_proprietaria_id, hash)`

Checks: `pessoal_ponto_afd_arquivos_layout_check` `CHECK ((layout = ANY (ARRAY['1510'::text, '671'::text])))`; `pessoal_ponto_afd_arquivos_sem_id_check` `CHECK ((jsonb_typeof(sem_identificador) = 'array'::text))`

Índices: `pessoal_ponto_afd_arquivos_pkey`, `pessoal_ponto_afd_arquivos_unico`

## pessoal_ponto_autorizacoes_he

Autorização prévia de hora extra: quem, em que período, até quantas horas por dia e por quê. Dispensa a justificativa do funcionário, salvo condições inaceitáveis.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `lote_id` | uuid | não |  |  |  | Amarra as autorizações criadas num mesmo pedido (várias pessoas). |
| `funcionario_id` | uuid | não |  | → usuarios | identificação | Funcionário autorizado. |
| `inicio` | date | não |  |  |  | Primeiro dia autorizado. |
| `fim` | date | não |  |  |  | Último dia autorizado (igual ao início para um dia só). |
| `limite_diario_min` | smallint | sim |  |  | trabalhista | Hora extra autorizada por dia, em minutos (null = o limite diário da entidade). |
| `dsr_feriado` | boolean | não | `false` |  |  | Vale também em domingo, folga e feriado. |
| `motivo` | text | não |  |  | trabalhista | Por que a hora extra é necessária (evento, plantão, assembleia…). |
| `autorizado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem autorizou. |
| `papel` | text | não | `'pessoal'::text` |  |  | Como autorizou: pessoal (gestão do Pessoal) ou coordenador (do departamento da pessoa). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `cancelada_em` | timestamp with time zone | sim |  |  |  | Cancelada (deixa de valer dali em diante; o histórico fica). |
| `cancelada_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem cancelou. |
| `motivo_cancelamento` | text | sim |  |  |  | Por que foi cancelada. |

Checks: `pessoal_ponto_autorizacoes_he_limite_check` `CHECK (((limite_diario_min IS NULL) OR ((limite_diario_min >= 1) AND (limite_diario_min <= 720))))`; `pessoal_ponto_autorizacoes_he_motivo_check` `CHECK ((length(TRIM(BOTH FROM motivo)) > 0))`; `pessoal_ponto_autorizacoes_he_papel_check` `CHECK ((papel = ANY (ARRAY['pessoal'::text, 'coordenador'::text])))`; `pessoal_ponto_autorizacoes_he_periodo_check` `CHECK ((fim >= inicio))`

Índices: `pessoal_ponto_autorizacoes_he_func_idx`, `pessoal_ponto_autorizacoes_he_lote_idx`, `pessoal_ponto_autorizacoes_he_pkey`

## pessoal_ponto_batidas

Batida do relógio como veio no AFD (imutável): a marcação original sobre a qual se justifica e se trata.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `pessoal_ponto_batidas_imutavel` → `pessoal_ponto_batidas_imutavel`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `arquivo_id` | uuid | não |  | → pessoal_ponto_afd_arquivos (**cascade**) |  | AFD de onde veio. |
| `identificador` | text | não |  |  | identificação | PIS (layout 1510) ou CPF (671), 11 dígitos. |
| `tipo_identificador` | text | não | `'pis'::text` |  |  | pis ou cpf. |
| `funcionario_id` | uuid | sim |  | → usuarios | identificação | Funcionário (quando o identificador é reconhecido). |
| `data` | date | não |  |  | trabalhista | Dia da batida. |
| `hora` | text | não |  |  | trabalhista | Hora da batida (HH:MM). |
| `nsr` | bigint | sim |  |  |  | Número sequencial do registro no relógio. |
| `rep` | text | sim |  |  |  | Relógio de onde veio. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `pessoal_ponto_batidas_hora_check` `CHECK ((hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text))`; `pessoal_ponto_batidas_tipo_check` `CHECK ((tipo_identificador = ANY (ARRAY['pis'::text, 'cpf'::text])))`

Índices: `pessoal_ponto_batidas_arquivo_idx`, `pessoal_ponto_batidas_func_idx`, `pessoal_ponto_batidas_id_idx`, `pessoal_ponto_batidas_pkey`

## pessoal_ponto_ciencias

Ciência do funcionário no espelho de ponto liberado: concordo ou contesto, com o código do espelho naquele momento; a contestação recebe a resposta do Pessoal. Só se acrescenta.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `registro_id` | uuid | não |  | → pessoal_registro_ponto (**cascade**) |  | Espelho (pessoal_registro_ponto) respondido. |
| `remessa_id` | uuid | sim |  | → pessoal_registro_ponto_remessas (**cascade**) |  | Remessa do espelho. |
| `funcionario_id` | uuid | não |  | → usuarios | identificação | Quem respondeu (o dono do espelho). |
| `resposta` | text | não |  |  |  | concordo ou contesto. |
| `motivo` | text | sim |  |  | trabalhista | Motivo da contestação (obrigatório ao contestar). |
| `hash` | text | não |  |  |  | SHA-256 do espelho (marcações e horas realizadas) no momento da resposta: se o espelho muda, a ciência perde a validade. |
| `ip` | text | sim |  |  | identificação | IP de onde respondeu. |
| `navegador` | text | sim |  |  | identificação | Navegador (user agent) de onde respondeu. |
| `respondido_em` | timestamp with time zone | não | `now()` |  |  | Quando respondeu. |
| `decisao` | text | sim |  |  |  | Resposta do Pessoal à contestação: aceita (o espelho será corrigido e volta para nova ciência), mantida, ou substituida (o funcionário respondeu de novo). |
| `resposta_gestao` | text | sim |  |  | trabalhista | O que o Pessoal respondeu ao funcionário. |
| `decidido_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem respondeu pelo Pessoal. |
| `decidido_em` | timestamp with time zone | sim |  |  |  | Quando o Pessoal respondeu. |
| `reaberta_em` | timestamp with time zone | sim |  |  | nenhum | Quando o Pessoal, depois de aceitar a contestação e corrigir fora do espelho, pediu a nova ciência do funcionário. |
| `reaberta_por` | uuid | sim |  | → usuarios (set null) | nenhum | Quem do Pessoal pediu a nova ciência. |

Checks: `pessoal_ponto_ciencias_decisao_check` `CHECK (((decisao IS NULL) OR (decisao = ANY (ARRAY['aceita'::text, 'mantida'::text, 'substituida'::text]))))`; `pessoal_ponto_ciencias_motivo_check` `CHECK (((resposta = 'concordo'::text) OR (length(TRIM(BOTH FROM COALESCE(motivo, ''::text))) > 0)))`; `pessoal_ponto_ciencias_resposta_check` `CHECK ((resposta = ANY (ARRAY['concordo'::text, 'contesto'::text])))`

Índices: `pessoal_ponto_ciencias_abertas_idx`, `pessoal_ponto_ciencias_pkey`, `pessoal_ponto_ciencias_registro_idx`

## pessoal_ponto_compensacoes

Pedido do funcionário para compensar o banco de horas (não vir o dia inteiro ou parte dele, abatendo o saldo positivo) e a autorização do coordenador ou do Pessoal.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `funcionario_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Funcionário que compensa. |
| `data` | date | não |  |  | trabalhista | Dia da compensação. |
| `dia_inteiro` | boolean | não | `true` |  |  | Compensa o dia inteiro (sem horário) ou só um intervalo. |
| `hora_inicio` | time without time zone | sim |  |  | trabalhista | Início do intervalo compensado (parte do dia). |
| `hora_fim` | time without time zone | sim |  |  | trabalhista | Fim do intervalo compensado (parte do dia). |
| `observacao` | text | sim |  |  | trabalhista | O que o funcionário explicou. |
| `situacao` | text | não | `'aguardando'::text` |  |  | aguardando, autorizada, recusada ou cancelada. |
| `informada_depois` | boolean | não | `false` |  | trabalhista | O pedido chegou depois do início da compensação (lançamento posterior). |
| `saldo_referencia` | jsonb | sim |  |  | trabalhista | O último saldo do banco de horas conhecido no envio ({competencia, faixa1Min, faixa2Min}); só referência. |
| `solicitado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem lançou o pedido (o funcionário ou o Pessoal). |
| `solicitado_em` | timestamp with time zone | não | `now()` |  |  |  |
| `decidido_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem autorizou ou recusou. |
| `decidido_em` | timestamp with time zone | sim |  |  |  |  |
| `decisao_obs` | text | sim |  |  | trabalhista | Observação de quem decidiu (motivo da recusa). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `pessoal_ponto_compensacoes_horas_check` `CHECK (((dia_inteiro AND (hora_inicio IS NULL) AND (hora_fim IS NULL)) OR ((NOT dia_inteiro) AND (hora_inicio IS NOT NULL) AND (hora_fim IS NOT NULL) AND (hora_fim > hora_inicio))))`; `pessoal_ponto_compensacoes_situacao_check` `CHECK ((situacao = ANY (ARRAY['aguardando'::text, 'autorizada'::text, 'recusada'::text, 'cancelada'::text])))`

Índices: `pessoal_ponto_compensacoes_funcionario_idx`, `pessoal_ponto_compensacoes_pkey`, `pessoal_ponto_compensacoes_situacao_idx`

## pessoal_ponto_emendas

Período de compensação das emendas de feriado (em geral o ano): os dias de emenda folgados e quantos dias de férias descontar no cálculo dos minutos a compensar por dia.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `nome` | text | não |  |  |  | Nome do período (ex.: Emendas de 2027). |
| `inicio` | date | não |  |  |  | Primeiro dia do período de compensação. |
| `fim` | date | não |  |  |  | Último dia do período de compensação. |
| `dias_ferias` | integer | não | `30` |  |  | Dias corridos de férias descontados (no modo por funcionário, proporcionais ao tempo de vínculo no período). |
| `modo` | text | não | `'linear'::text` |  |  | linear (uma conta por carga horária, igual para todos da mesma jornada) ou funcionario (a conta de cada pessoa: jornada, sede, vínculo, férias proporcionais). |
| `feriados` | text[] | não | `'{nacional,estadual}'::text[]` |  |  | Feriados que entram na conta e nas sugestões: nacional, estadual, municipal. |
| `observacao` | text | sim |  |  |  | Observação livre (acordo, comunicado aos funcionários). |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem cadastrou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `pessoal_ponto_emendas_feriados_check` `CHECK ((feriados <@ ARRAY['nacional'::text, 'estadual'::text, 'municipal'::text]))`; `pessoal_ponto_emendas_ferias_check` `CHECK (((dias_ferias >= 0) AND (dias_ferias <= 60)))`; `pessoal_ponto_emendas_modo_check` `CHECK ((modo = ANY (ARRAY['linear'::text, 'funcionario'::text])))`; `pessoal_ponto_emendas_nome_check` `CHECK ((length(TRIM(BOTH FROM nome)) > 0))`; `pessoal_ponto_emendas_periodo_check` `CHECK (((fim >= inicio) AND (fim <= (inicio + 731))))`

Índices: `pessoal_ponto_emendas_emp_idx`, `pessoal_ponto_emendas_pkey`

## pessoal_ponto_emendas_dias

Dia do período de emendas: emenda (folga a compensar) ou abono (folga concedida, sem compensação).

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `emenda_id` | uuid | não |  | → pessoal_ponto_emendas (**cascade**) |  | Período de emendas (pessoal_ponto_emendas). |
| `data` | date | não |  |  |  | O dia. |
| `tipo` | text | não | `'emenda'::text` |  |  | emenda (compensada) ou abono (não compensado). |
| `motivo` | text | sim |  |  |  | Motivo (ex.: Emenda de Corpus Christi). |
| `sede_ids` | uuid[] | não | `'{}'::uuid[]` |  |  | Sedes (empresa_sede) em que vale; vazio = todas. |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem lançou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (emenda_id, data)`

Checks: `pessoal_ponto_emendas_dias_tipo_check` `CHECK ((tipo = ANY (ARRAY['emenda'::text, 'abono'::text])))`

Índices: `pessoal_ponto_emendas_dias_emp_idx`, `pessoal_ponto_emendas_dias_pkey`, `pessoal_ponto_emendas_dias_unico`

## pessoal_ponto_horas_historico

Cada mudança nas horas de um registro de ponto (horas extras realizadas e pagas, saldo do banco): antes, depois, origem, motivo e quem. Só se acrescenta.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `registro_id` | uuid | não |  | → pessoal_registro_ponto (**cascade**) |  | Registro de ponto (pessoal_registro_ponto) cujas horas mudaram. |
| `funcionario_id` | uuid | sim |  | → usuarios (set null) | identificação | Dono do registro. |
| `origem` | text | não |  |  |  | recalculo (pelas marcações, a pedido), cascata (saldo refeito por mudança numa remessa anterior), edicao (horas digitadas), afd (aplicar o AFD), justificativa (aprovação que corrigiu o dia), contracheque (horas pagas lidas do contracheque) ou relatorio (relatório de ponto importado). |
| `motivo` | text | sim |  |  | trabalhista | O que levou à mudança (ex.: a remessa de origem da cascata). |
| `antes` | jsonb | não | `'{}'::jsonb` |  | trabalhista | Horas antes: { horas_realizadas_70, horas_realizadas_100, horas_pagas_70, horas_pagas_100, saldo_remessa_anterior_70/100, saldo_remanescente_70/100 }. |
| `depois` | jsonb | não | `'{}'::jsonb` |  | trabalhista | Horas depois, nos mesmos campos. |
| `feito_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem fez a mudança (nulo quando automática, sem sessão). |
| `feito_em` | timestamp with time zone | não | `now()` |  |  | Quando. |

Checks: `pessoal_ponto_horas_historico_origem_check` `CHECK ((origem = ANY (ARRAY['recalculo'::text, 'cascata'::text, 'edicao'::text, 'afd'::text, 'justificativa'::text, 'contracheque'::text, 'relatorio'::text])))`

Índices: `pessoal_ponto_horas_historico_pkey`, `pessoal_ponto_horas_historico_registro_idx`

## pessoal_ponto_identificadores

PIS (ou CPF) que o relógio usa → funcionário: ligado uma vez, reaproveitado nas importações.

- **LGPD:** identificação · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `identificador` | text | não |  |  | identificação | PIS ou CPF, 11 dígitos. |
| `tipo` | text | não | `'pis'::text` |  |  | pis ou cpf. |
| `funcionario_id` | uuid | não |  | → usuarios | identificação | Funcionário dono do identificador. |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem ligou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (emp_proprietaria_id, identificador)`

Checks: `pessoal_ponto_identificadores_tipo_check` `CHECK ((tipo = ANY (ARRAY['pis'::text, 'cpf'::text])))`

Índices: `pessoal_ponto_identificadores_pkey`, `pessoal_ponto_identificadores_unico`

## pessoal_ponto_importacao_itens

Um funcionário de um relatório de ponto importado: as páginas dele, a leitura da IA, a apuração pelas batidas e a situação até virar o registro da remessa.

- **LGPD:** identificação, trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  | Identificador do item. |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  | Entidade (tenant). |
| `importacao_id` | uuid | não |  | → pessoal_ponto_importacoes (**cascade**) |  | Importação a que pertence. |
| `paginas` | integer[] | não |  |  |  | Páginas do relatório deste funcionário. |
| `nome_lido` | text | sim |  |  | identificação | Nome lido no relatório. |
| `cpf_lido` | text | sim |  |  | identificação | CPF lido no relatório. |
| `funcionario_id` | uuid | sim |  | → usuarios | identificação | Funcionário do cadastro (achado pelo CPF ou pelo nome, ou escolhido). |
| `arquivo` | text | não |  |  | trabalhista | PDF só com as páginas deste funcionário (bucket pessoal). |
| `situacao` | text | não | `'pendente'::text` |  |  | pendente (a ler), lido, erro, aplicado (virou registro) ou descartado. |
| `leitura` | jsonb | sim |  |  | trabalhista | Leitura da IA: batidas e ocorrências de cada dia, jornada prevista por dia da semana e o total do relatório. |
| `apuracao` | jsonb | sim |  |  | trabalhista | Apuração pelas batidas com as regras da entidade: saldo de cada dia, positivos por faixa, negativos e alertas. |
| `erro` | text | sim |  |  |  | Motivo da falha na leitura. |
| `lido_em` | timestamp with time zone | sim |  |  |  | Quando a IA leu. |
| `registro_id` | uuid | sim |  | → pessoal_registro_ponto (set null) |  | Registro de ponto criado ou atualizado ao aplicar. |
| `aplicado_em` | timestamp with time zone | sim |  |  |  | Quando foi aplicado à remessa. |
| `aplicado_por` | uuid | sim |  | → usuarios | identificação | Quem aplicou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  | Criação do item. |
| `lendo_desde` | timestamp with time zone | sim |  |  | nenhum | Quando a leitura pela IA começou: o item fica reservado para não ser lido duas vezes (duas abas). |

Checks: `pessoal_ponto_importacao_itens_situacao_check` `CHECK ((situacao = ANY (ARRAY['pendente'::text, 'lido'::text, 'erro'::text, 'aplicado'::text, 'descartado'::text])))`

Índices: `pessoal_ponto_importacao_itens_imp_idx`, `pessoal_ponto_importacao_itens_pkey`

## pessoal_ponto_importacoes

Relatório de ponto (PDF do relógio, um ou vários funcionários) enviado a uma remessa para apurar as horas pelas batidas (src/lib/db/ponto-importacao.ts).

- **LGPD:** identificação, trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  | Identificador da importação. |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  | Entidade (tenant). |
| `remessa_id` | uuid | não |  | → pessoal_registro_ponto_remessas (**cascade**) |  | Remessa de ponto que recebe a importação. |
| `arquivo` | text | não |  |  | trabalhista | Caminho do PDF original no Storage (bucket pessoal). |
| `nome_arquivo` | text | sim |  |  |  | Nome do arquivo enviado. |
| `paginas` | integer | não | `0` |  |  | Número de páginas do relatório. |
| `periodo_inicio` | date | sim |  |  |  | Início do período impresso no relatório. |
| `periodo_fim` | date | sim |  |  |  | Fim do período impresso no relatório. |
| `criado_por` | uuid | sim |  | → usuarios | identificação | Quem enviou o relatório. |
| `created_at` | timestamp with time zone | não | `now()` |  |  | Envio do relatório. |
| `hash` | text | sim |  |  | nenhum | SHA-256 do PDF enviado: o mesmo arquivo na mesma remessa reabre a importação que já existe. |

Índices: `pessoal_ponto_importacoes_hash_ix`, `pessoal_ponto_importacoes_pkey`, `pessoal_ponto_importacoes_remessa_idx`

## pessoal_ponto_isencoes

Isenções de registro de ponto: funcionário, período e justificativa; quem está isento no mês da remessa não aparece como pendente (src/lib/db/ponto-isencoes.ts).

- **LGPD:** identificação, trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  | Identificador da isenção. |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  | Entidade (tenant). |
| `funcionario_id` | uuid | não |  | → usuarios | identificação | Funcionário isento (usuarios.id). |
| `inicio` | date | não |  |  |  | Primeiro dia da isenção. |
| `fim` | date | sim |  |  |  | Último dia da isenção; vazio = sem prazo definido. |
| `justificativa` | text | não |  |  | trabalhista | Por que o funcionário não registra ponto no período. |
| `registrado_por` | uuid | sim |  | → usuarios | identificação | Quem registrou a isenção. |
| `encerrado_por` | uuid | sim |  | → usuarios | identificação | Quem encerrou a isenção (preencheu o fim). |
| `encerrado_em` | timestamp with time zone | sim |  |  |  | Quando a isenção foi encerrada. |
| `created_at` | timestamp with time zone | não | `now()` |  |  | Criação do registro. |

Checks: `pessoal_ponto_isencoes_justificativa` `CHECK ((length(btrim(justificativa)) > 0))`; `pessoal_ponto_isencoes_periodo` `CHECK (((fim IS NULL) OR (fim >= inicio)))`

Índices: `pessoal_ponto_isencoes_funcionario_idx`, `pessoal_ponto_isencoes_pkey`

## pessoal_ponto_justificativas

Justificativa do funcionário para um dia do ponto com ocorrência (hora extra sem autorização, condição inaceitável, marcação ímpar, jornada a menos, falta) e a decisão do coordenador ou do Pessoal.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `funcionario_id` | uuid | não |  | → usuarios | identificação | Funcionário que justifica. |
| `data` | date | não |  |  |  | Dia justificado. |
| `registro_id` | uuid | sim |  | → pessoal_registro_ponto (set null) |  | Registro de ponto (remessa do mês) de onde vieram as marcações. |
| `ocorrencias` | jsonb | não | `'[]'::jsonb` |  | trabalhista | As ocorrências do dia quando a justificativa foi enviada: [{chave, texto}]. |
| `motivo` | text | não |  |  |  | Motivo do catálogo da entidade (esqueci de marcar, serviço externo, atestado…). |
| `texto` | text | sim |  |  | trabalhista | O que o funcionário explicou. |
| `anexo` | text | sim |  |  | **sensível: saúde** | Comprovante (bucket pessoal). Atestado: só a gestão do Pessoal abre. |
| `situacao` | text | não | `'enviada'::text` |  |  | enviada (a decidir), aprovada ou recusada. |
| `enviada_em` | timestamp with time zone | não | `now()` |  |  |  |
| `enviada_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem enviou (o funcionário, ou o Pessoal por ele). |
| `fora_do_prazo` | boolean | não | `false` |  |  | Enviada depois do prazo da entidade. |
| `decidida_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem decidiu (coordenador do departamento ou Pessoal). |
| `decidida_em` | timestamp with time zone | sim |  |  |  |  |
| `decisao_obs` | text | sim |  |  | trabalhista | Observação da decisão (obrigatória na recusa). |
| `historico` | jsonb | não | `'[]'::jsonb` |  | trabalhista | Tentativas anteriores (recusadas): motivo, texto, decisão. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |
| `marcacoes_propostas` | jsonb | sim |  |  | trabalhista | Horários do dia propostos pelo funcionário (HH:MM, entrada e saída em pares). |
| `tratamento` | jsonb | sim |  |  | trabalhista | O que a aprovação fez no dia: {tipo: correcao\|abono, marcacoes, ocorrencia, recalculado}. |
| `reaberta_em` | timestamp with time zone | sim |  |  | nenhum | Quando o dia já aprovado ganhou uma ocorrência nova e voltou a pedir justificativa (o prazo conta daqui); null ao reenviar. |

Únicas: `UNIQUE (funcionario_id, data)`

Checks: `pessoal_ponto_justificativas_historico_check` `CHECK ((jsonb_typeof(historico) = 'array'::text))`; `pessoal_ponto_justificativas_ocorrencias_check` `CHECK ((jsonb_typeof(ocorrencias) = 'array'::text))`; `pessoal_ponto_justificativas_propostas_check` `CHECK (((marcacoes_propostas IS NULL) OR (jsonb_typeof(marcacoes_propostas) = 'array'::text)))`; `pessoal_ponto_justificativas_situacao_check` `CHECK ((situacao = ANY (ARRAY['enviada'::text, 'aprovada'::text, 'recusada'::text])))`

Índices: `pessoal_ponto_justificativas_emp_idx`, `pessoal_ponto_justificativas_pkey`, `pessoal_ponto_justificativas_unica`

## pessoal_ponto_lancamentos_externos

Dia do ponto corrigido no Confluir que o Pessoal lançou no sistema do relógio (Secullum), para o espelho oficial: como o dia estava ao ser lançado, quem e quando.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `registro_id` | uuid | não |  | → pessoal_registro_ponto (**cascade**) |  | Registro de ponto do dia. |
| `data` | date | não |  |  |  | Dia lançado. |
| `sistema` | text | não | `'secullum'::text` |  |  | Sistema em que foi lançado (secullum). |
| `dia` | jsonb | não |  |  | trabalhista | O dia no momento do lançamento: { marcacoes, ocorrencia }. Se o dia mudar depois, o lançamento fica desatualizado. |
| `lancado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem lançou. |
| `lancado_em` | timestamp with time zone | não | `now()` |  |  | Quando marcou como lançado. |

Únicas: `UNIQUE (registro_id, data, sistema)`

Índices: `pessoal_ponto_lancamentos_externos_pkey`, `pessoal_ponto_lancamentos_externos_unico`

## pessoal_ponto_remessa_fechamentos

Finalizar e reabrir a remessa de ponto: quem, quando, o motivo da reabertura e o que estava pendente ao finalizar.

- **LGPD:** identificação · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `remessa_id` | uuid | não |  | → pessoal_registro_ponto_remessas (**cascade**) |  |  |
| `acao` | text | não |  |  |  | finalizada ou reaberta. |
| `motivo` | text | sim |  |  |  | Motivo da reabertura (obrigatório ao reabrir). |
| `pendencias` | jsonb | não | `'{}'::jsonb` |  |  | Ao finalizar: { liberados, comCiencia, semCiencia, contestacoesAbertas, justificativasADecidir }. |
| `feito_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem finalizou ou reabriu. |
| `feito_em` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `pessoal_ponto_remessa_fechamentos_acao_check` `CHECK ((acao = ANY (ARRAY['finalizada'::text, 'reaberta'::text])))`

Índices: `pessoal_ponto_remessa_fechamentos_pkey`, `pessoal_ponto_remessa_fechamentos_remessa_idx`

## pessoal_ponto_resenhas

Resenhas redigidas por IA sobre o controle de ponto (riscos trabalhistas, quem acompanhar), por remessa, ano ou departamento.

- **LGPD:** trabalhista, identificação · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  |  |  |  |
| `escopo` | text | não |  |  |  | remessa, ano ou departamento. |
| `chave` | text | não |  |  |  | Identificador do recorte dentro do escopo. |
| `conteudo` | jsonb | não |  |  | trabalhista | Texto da IA; cita funcionários a acompanhar e riscos trabalhistas. |
| `indicadores` | jsonb | sim |  |  | trabalhista | Indicadores enviados à IA, incluindo até 30 pessoas por nome com horas extras e ocorrências. |
| `modelo` | text | sim |  |  |  |  |
| `gerada_em` | timestamp with time zone | não | `now()` |  |  |  |
| `gerada_por` | uuid | sim |  | → usuarios |  |  |

Únicas: `UNIQUE (emp_proprietaria_id, escopo, chave)`

Checks: `pessoal_ponto_resenhas_escopo_check` `CHECK ((escopo = ANY (ARRAY['remessa'::text, 'ano'::text, 'departamento'::text])))`

Índices: `pessoal_ponto_resenhas_emp_proprietaria_id_escopo_chave_key`, `pessoal_ponto_resenhas_pkey`

## pessoal_reembolsos_act

Pedido de reembolso previsto no ACT feito por um funcionário (tipo, valores, comprovante, avaliação, pagamento). Parte migrada do Bubble; gravado em Meu perfil e avaliado em Pessoal > Reembolsos (lib/db/reembolsos).

- **LGPD:** financeiro, **sensível: saúde** · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `funcionario_id` | uuid | não |  | → usuarios |  |  |
| `tipo_id` | uuid | não |  | → pessoal_reembolsos_act_tipos |  |  |
| `valor_solicitado` | numeric | não |  |  | financeiro |  |
| `valor_aprovado` | numeric | sim |  |  | financeiro |  |
| `descricao` | text | não |  |  | **sensível: saúde** | Texto livre; tipos de reembolso do ACT podem ser de saúde (medicamento, ótica etc.). |
| `comprovante_url` | text | sim |  |  | **sensível: saúde** | Nota/recibo; pode ser de despesa médica. |
| `situacao` | text | não | `'aguardando'::text` |  |  |  |
| `avaliador_id` | uuid | sim |  | → usuarios |  |  |
| `avaliacao_data` | timestamp with time zone | sim |  |  |  |  |
| `avaliacao_observacao` | text | sim |  |  | financeiro |  |
| `pagamento_mes` | text | sim |  |  |  |  |
| `pagamento_ano` | text | sim |  |  |  |  |
| `pago_em` | date | sim |  |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `despesa_paga_em` | date | sim |  |  |  | Data da despesa (quando o funcionário pagou), obrigatória no pedido desde 14/11/2026; o pagamento pela entidade é pago_em. |

Checks: `pessoal_reembolsos_act_situacao_check` `CHECK ((situacao = ANY (ARRAY['aguardando'::text, 'aprovado'::text, 'reprovado'::text, 'cancelado'::text, 'pago'::text])))`; `pessoal_reembolsos_act_valor_aprovado_check` `CHECK (((valor_aprovado IS NULL) OR (valor_aprovado > (0)::numeric)))`; `pessoal_reembolsos_act_valor_solicitado_check` `CHECK ((valor_solicitado > (0)::numeric))`

Índices: `idx_reembolsos_act_funcionario`, `idx_reembolsos_act_situacao`, `pessoal_reembolsos_act_pkey`, `ux_reembolsos_act_bubble`

## pessoal_reembolsos_act_tipos

Tipos de reembolso previstos no ACT dos funcionários, com teto e proporção reembolsável. Cadastrados em Pessoal > Reembolsos.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `nome` | text | não |  |  |  |  |
| `descricao` | text | sim |  |  |  |  |
| `valor_limite` | numeric | sim |  |  |  |  |
| `ativa` | boolean | não | `true` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `proporcao_reembolsavel` | numeric | sim |  |  |  | Parte da despesa que o ACT reembolsa (0,5 = 50%). O teto fica em valor_limite. |
| `icone_url` | text | sim |  |  |  |  |
| `teto_periodo` | text | não | `'pedido'::text` |  |  | A que o teto (valor_limite) se aplica: pedido (cada pedido), mes ou ano (a soma dos aprovados do funcionário no tipo, pelo mês ou ano da despesa). |

Checks: `pessoal_reembolsos_act_tipos_proporcao_reembolsavel_check` `CHECK (((proporcao_reembolsavel IS NULL) OR ((proporcao_reembolsavel > (0)::numeric) AND (proporcao_reembolsavel <= (1)::numeric))))`; `pessoal_reembolsos_act_tipos_teto_periodo_check` `CHECK ((teto_periodo = ANY (ARRAY['pedido'::text, 'mes'::text, 'ano'::text])))`; `pessoal_reembolsos_act_tipos_valor_limite_check` `CHECK (((valor_limite IS NULL) OR (valor_limite > (0)::numeric)))`

Índices: `pessoal_reembolsos_act_tipos_pkey`, `ux_reembolsos_act_tipos_bubble`

## pessoal_registro_ponto

Espelho de ponto mensal (PDF) de um funcionário numa remessa, com saldos de horas extras 70% e 100% e as marcações diárias lidas por IA. Migrado do Bubble; enviado em Pessoal > Ponto.

- **LGPD:** trabalhista, financeiro · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation_pai`
- **Triggers:** `pessoal_registro_ponto_versao_marcacoes` → `pessoal_registro_ponto_versao_marcacoes`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `ordem` | integer | sim |  |  |  |  |
| `horas_realizadas_70` | numeric(8,2) | sim |  |  | trabalhista |  |
| `horas_pagas_70` | numeric(8,2) | sim |  |  | financeiro |  |
| `saldo_remanescente_70` | numeric(8,2) | sim |  |  | trabalhista |  |
| `saldo_remessa_anterior_70` | numeric(8,2) | sim |  |  | trabalhista |  |
| `horas_realizadas_100` | numeric(8,2) | sim |  |  | trabalhista |  |
| `horas_pagas_100` | numeric(8,2) | sim |  |  | financeiro |  |
| `saldo_remanescente_100` | numeric(8,2) | sim |  |  | trabalhista |  |
| `saldo_remessa_anterior_100` | numeric(8,2) | sim |  |  | trabalhista |  |
| `liberado` | boolean | sim | `false` |  |  |  |
| `arquivo` | text | sim |  |  | trabalhista | PDF do espelho de ponto. |
| `funcionario_id` | uuid | sim |  | → usuarios |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `remessa_id` | uuid | sim |  | → pessoal_registro_ponto_remessas |  |  |
| `marcacoes` | jsonb | sim |  |  | trabalhista | Marcações diárias lidas do espelho pela IA: { departamento, carga_diaria, dias: [{ data, ocorrencia, marcacoes[] }] }. |
| `marcacoes_lidas_em` | timestamp with time zone | sim |  |  |  |  |
| `marcacoes_erro` | text | sim |  |  |  | Erro da leitura por IA, quando houver. |
| `valor_pago_70` | numeric(12,2) | sim |  |  | financeiro | Valor (R$) pago pelas horas extras da faixa 1, lido do contracheque. |
| `valor_pago_100` | numeric(12,2) | sim |  |  | financeiro | Valor (R$) pago pelas horas extras da faixa 2, lido do contracheque. |
| `pagas_contracheque_id` | uuid | sim |  | → pessoal_contracheques (set null) |  | Contracheque de onde as horas pagas foram lidas (null = digitadas). |
| `pagas_lidas_em` | timestamp with time zone | sim |  |  |  | Quando as horas pagas foram preenchidas pelo contracheque. |
| `liberado_em` | timestamp with time zone | sim |  |  |  | Quando o registro foi liberado ao funcionário (a justificativa das ocorrências conta o prazo daqui). |
| `marcacoes_versao` | integer | não | `0` |  | nenhum | Versão das marcações: o gatilho soma 1 a cada mudança; quem grava confere a versão lida (trava otimista). |
| `desfazer` | jsonb | sim |  |  | trabalhista | Estado do registro antes da última aplicação do AFD ou do relatório em PDF (marcações, horas e saldos), para desfazê-la enquanto nada mudou depois. |

Únicas: `UNIQUE (bubble_id)`

Índices: `ix_pessoal_registro_ponto_pagas_cc`, `pessoal_registro_ponto_bubble_id_key`, `pessoal_registro_ponto_pkey`, `pessoal_registro_ponto_remessa_funcionario_uk`

## pessoal_registro_ponto_remessas

Remessa mensal de espelhos de ponto (mês de referência, finalizada). Migrada do Bubble; gerida em Pessoal > Ponto.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `ordem` | integer | sim |  |  |  |  |
| `nome_remessa` | text | sim |  |  |  |  |
| `mes_referencia` | text | sim |  |  |  |  |
| `mes_referencia_os` | text | sim |  |  |  | Mês em texto (option set do Bubble). |
| `ano_referencia_os` | text | sim |  |  |  | Ano em texto (option set do Bubble). |
| `finalizada` | boolean | sim | `false` |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `liberar_em` | date | sim |  |  |  | Dia em que a rotina diária libera ao funcionário os registros de ponto ainda bloqueados (vazio = só liberação manual). |
| `liberada_automaticamente_em` | timestamp with time zone | sim |  |  |  | Quando a rotina diária liberou a remessa (uma vez; nova data futura zera). |
| `contracheques_remessa_id` | uuid | sim |  | → pessoal_contracheques_remessas (set null) |  | Remessa de contracheques de onde vieram as horas pagas (em geral a do mês seguinte). |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_registro_ponto_remessas_bubble_id_key`, `pessoal_registro_ponto_remessas_liberar_idx`, `pessoal_registro_ponto_remessas_mes_unico`, `pessoal_registro_ponto_remessas_pkey`

## pessoal_roteiros

Roteiro de admissão ou de desligamento do funcionário: os itens feitos à mão ou dispensados (com quem e quando) e a conclusão; os itens que o sistema confere saem dos dados.

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `funcionario_id` | uuid | não |  | → usuarios | identificação | O funcionário admitido ou desligado. |
| `vinculo_id` | uuid | não |  | → vinculos_trabalhistas (**cascade**) |  | O vínculo trabalhista do roteiro. |
| `tipo` | text | não |  |  |  | admissao ou desligamento. |
| `data_referencia` | date | não |  |  |  | Data da admissão ou do desligamento. |
| `marcas` | jsonb | não | `'{}'::jsonb` |  | trabalhista | Por chave do item: { situacao: feito\|dispensado, por, em, obs }. |
| `concluido_em` | timestamp with time zone | sim |  |  |  | Quando o roteiro foi concluído. |
| `concluido_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem concluiu o roteiro. |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem abriu o roteiro. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (vinculo_id, tipo)`

Checks: `pessoal_roteiros_tipo_check` `CHECK ((tipo = ANY (ARRAY['admissao'::text, 'desligamento'::text])))`

Índices: `pessoal_roteiros_abertos_idx`, `pessoal_roteiros_funcionario_idx`, `pessoal_roteiros_pkey`, `pessoal_roteiros_unico`

## pessoal_saude_beneficiarios

Adesão ao plano de saúde: o titular (funcionário ativo, ou demitido ou aposentado que manteve o plano), um dependente dele ou um agregado, com o produto, a carteirinha e as datas de inclusão e exclusão.

- **LGPD:** identificação, trabalhista · titulares: funcionários, dependentes (inclusive menores), ex-funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `produto_id` | uuid | não |  | → pessoal_saude_produtos |  | Produto do plano. |
| `titular_id` | uuid | não |  | → usuarios | identificação | Funcionário titular. |
| `tipo` | text | não |  |  |  | titular, dependente ou agregado. |
| `dependente_id` | uuid | sim |  | → pessoal_dependentes (set null) | identificação | Dependente em pessoal_dependentes (tipo dependente). |
| `grau` | text | sim |  |  |  | Grau do agregado (no dependente, vale o de pessoal_dependentes). |
| `nome` | text | sim |  |  | identificação | Nome do agregado. |
| `nascimento` | date | sim |  |  | identificação | Nascimento do agregado (define a faixa etária). |
| `cpf` | text | sim |  |  | identificação | CPF do agregado. |
| `condicao` | text | não | `'ativo'::text` |  | trabalhista | Condição do titular: ativo, demitido (art. 30 da Lei 9.656) ou aposentado (art. 31). |
| `carteirinha` | text | sim |  |  | identificação | Número da carteirinha na operadora. |
| `inclusao` | date | não |  |  |  | Data de inclusão no plano. |
| `exclusao` | date | sim |  |  |  | Data de exclusão do plano (vazio: ativo). |
| `motivo_exclusao` | text | sim |  |  | trabalhista | Motivo da exclusão. |
| `estudante_ate` | date | sim |  |  | identificação | Comprovante de estudante válido até esta data (vale a idade-limite de estudante). |
| `observacao` | text | sim |  |  |  | Observação livre. |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem registrou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `pessoal_saude_beneficiarios_agregado_check` `CHECK (((tipo <> 'agregado'::text) OR ((nome IS NOT NULL) AND (nascimento IS NOT NULL))))`; `pessoal_saude_beneficiarios_condicao_check` `CHECK ((condicao = ANY (ARRAY['ativo'::text, 'demitido'::text, 'aposentado'::text])))`; `pessoal_saude_beneficiarios_datas_check` `CHECK (((exclusao IS NULL) OR (exclusao >= inclusao)))`; `pessoal_saude_beneficiarios_tipo_check` `CHECK ((tipo = ANY (ARRAY['titular'::text, 'dependente'::text, 'agregado'::text])))`

Índices: `pessoal_saude_beneficiarios_pkey`, `pessoal_saude_beneficiarios_produto_idx`, `pessoal_saude_beneficiarios_titular_idx`

## pessoal_saude_contratos

Contrato de plano de saúde dos funcionários com uma operadora: tipo de contratação, mês de aniversário (reajuste anual), quando muda a faixa etária e se há coparticipação (src/lib/db/plano-saude.ts).

- **LGPD:** identificação · titulares: usuários do sistema
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `nome` | text | não |  |  |  | Nome do contrato na entidade (ex.: "Unimed — empresarial"). |
| `operadora` | text | não |  |  |  | Nome da operadora. |
| `registro_ans_operadora` | text | sim |  |  |  | Registro da operadora na ANS. |
| `contrato_id` | uuid | sim |  | → contratos (set null) |  | O contrato em Contratos (fornecedor, vigência, arquivo), quando cadastrado lá. |
| `tipo_contratacao` | text | não | `'coletivo_empresarial'::text` |  |  | coletivo_empresarial, coletivo_adesao ou individual. |
| `mes_aniversario` | smallint | sim |  |  |  | Mês do reajuste anual da tabela (1–12). |
| `faixa_muda` | text | não | `'mes_seguinte'::text` |  |  | Quando o preço da nova faixa etária vale: mes_seguinte (ao do aniversário) ou mes_aniversario. |
| `coparticipacao` | boolean | não | `false` |  |  | O contrato cobra coparticipação. |
| `inicio` | date | sim |  |  |  | Início do contrato. |
| `fim` | date | sim |  |  |  | Fim do contrato (vazio: em vigor). |
| `observacoes` | text | sim |  |  |  | Observações livres. |
| `ativo` | boolean | não | `true` |  |  | Contrato em uso. |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem cadastrou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `pessoal_saude_contratos_datas_check` `CHECK (((fim IS NULL) OR (inicio IS NULL) OR (fim >= inicio)))`; `pessoal_saude_contratos_faixa_check` `CHECK ((faixa_muda = ANY (ARRAY['mes_seguinte'::text, 'mes_aniversario'::text])))`; `pessoal_saude_contratos_mes_check` `CHECK (((mes_aniversario IS NULL) OR ((mes_aniversario >= 1) AND (mes_aniversario <= 12))))`; `pessoal_saude_contratos_tipo_check` `CHECK ((tipo_contratacao = ANY (ARRAY['coletivo_empresarial'::text, 'coletivo_adesao'::text, 'individual'::text])))`

Índices: `pessoal_saude_contratos_pkey`

## pessoal_saude_coparticipacoes

Valor da coparticipação do plano de saúde cobrado no mês por titular; só o total, nunca o procedimento.

- **LGPD:** financeiro, **sensível: saúde** · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `contrato_id` | uuid | não |  | → pessoal_saude_contratos (**cascade**) |  | Contrato de plano de saúde. |
| `titular_id` | uuid | não |  | → usuarios | identificação | Funcionário titular. |
| `competencia` | text | não |  |  |  | Mês (AAAA-MM). |
| `valor` | numeric(12,2) | não |  |  | financeiro, **sensível: saúde** | Total da coparticipação do titular e dependentes no mês (revela uso do plano). |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem lançou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Únicas: `UNIQUE (contrato_id, titular_id, competencia)`

Checks: `pessoal_saude_coparticipacoes_competencia_check` `CHECK ((competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text))`; `pessoal_saude_coparticipacoes_valor_check` `CHECK ((valor >= (0)::numeric))`

Índices: `pessoal_saude_coparticipacoes_pkey`, `pessoal_saude_coparticipacoes_unica`

## pessoal_saude_faturas

Fatura da operadora do plano de saúde lida por IA, por contrato e mês, para conferir com o cálculo do sistema. Sem o arquivo e sem CPF.

- **LGPD:** financeiro · titulares: funcionários, dependentes
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `contrato_id` | uuid | não |  | → pessoal_saude_contratos (**cascade**) |  | Contrato de plano de saúde. |
| `competencia` | text | não |  |  |  | Mês da fatura (AAAA-MM). |
| `arquivo_nome` | text | sim |  |  |  | Nome do arquivo lido (o arquivo não é guardado). |
| `total` | numeric(12,2) | sim |  |  |  | Total cobrado na fatura. |
| `linhas` | jsonb | não | `'[]'::jsonb` |  | identificação, financeiro | Linhas da fatura: nome, carteirinha, mensalidade, coparticipação (só o valor), outros valores e o beneficiário casado. |
| `conferida_em` | timestamp with time zone | sim |  |  |  | Quando a fatura foi marcada como conferida. |
| `conferida_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem marcou como conferida. |
| `observacao` | text | sim |  |  |  | Observação de quem conferiu. |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem enviou a fatura. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Únicas: `UNIQUE (contrato_id, competencia)`

Checks: `pessoal_saude_faturas_competencia_check` `CHECK ((competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'::text))`; `pessoal_saude_faturas_linhas_check` `CHECK ((jsonb_typeof(linhas) = 'array'::text))`

Índices: `pessoal_saude_faturas_emp_idx`, `pessoal_saude_faturas_pkey`, `pessoal_saude_faturas_unica`

## pessoal_saude_produtos

Produto (plano) de um contrato de plano de saúde: nome, registro na ANS, acomodação e abrangência.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `contrato_id` | uuid | não |  | → pessoal_saude_contratos (**cascade**) |  | Contrato de plano de saúde. |
| `nome` | text | não |  |  |  | Nome do produto (ex.: Básico, Executivo). |
| `registro_ans` | text | sim |  |  |  | Número de registro do produto na ANS. |
| `acomodacao` | text | sim |  |  |  | enfermaria ou apartamento. |
| `abrangencia` | text | sim |  |  |  | Abrangência geográfica (texto livre). |
| `ativo` | boolean | não | `true` |  |  | Produto em uso. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `pessoal_saude_produtos_acomodacao_check` `CHECK (((acomodacao IS NULL) OR (acomodacao = ANY (ARRAY['enfermaria'::text, 'apartamento'::text]))))`

Índices: `pessoal_saude_produtos_contrato_idx`, `pessoal_saude_produtos_pkey`

## pessoal_saude_regras_custeio

Regra de custeio do plano de saúde: quanto a entidade paga (percentual da mensalidade ou valor fixo, com teto) e a parte do funcionário na coparticipação, com filtros opcionais; vale a de menor prioridade que casa.

- **LGPD:** identificação · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `contrato_id` | uuid | não |  | → pessoal_saude_contratos (**cascade**) |  | Contrato de plano de saúde. |
| `nome` | text | não |  |  |  | Nome da regra (ex.: "Titular 100%"). |
| `prioridade` | integer | não | `100` |  |  | Ordem de avaliação: menor primeiro; a primeira regra que casa vale. |
| `vigencia_inicio` | date | sim |  |  |  | Início da vigência (vazio: sempre). |
| `vigencia_fim` | date | sim |  |  |  | Fim da vigência (vazio: sem fim). |
| `beneficiarios` | text[] | sim |  |  |  | Filtro: titular e/ou graus de dependente (vazio: todos). |
| `condicoes` | text[] | sim |  |  |  | Filtro: condição do titular — ativo, demitido, aposentado (vazio: todas). |
| `produtos` | uuid[] | sim |  |  |  | Filtro: produtos (vazio: todos). |
| `cargos` | text[] | sim |  |  |  | Filtro: cargos do titular (vazio: todos). |
| `departamentos` | text[] | sim |  |  |  | Filtro: departamentos do titular (vazio: todos). |
| `funcionarios` | uuid[] | sim |  |  | identificação | Filtro: titulares específicos (vazio: todos). |
| `idade_min` | smallint | sim |  |  |  | Filtro: idade mínima do beneficiário. |
| `idade_max` | smallint | sim |  |  |  | Filtro: idade máxima do beneficiário. |
| `modo` | text | não | `'percentual'::text` |  |  | percentual (da mensalidade) ou valor_fixo. |
| `entidade_percentual` | numeric(5,2) | sim |  |  |  | Percentual da mensalidade pago pela entidade (modo percentual). |
| `entidade_valor` | numeric(12,2) | sim |  |  |  | Valor pago pela entidade (modo valor_fixo), limitado à mensalidade. |
| `entidade_teto` | numeric(12,2) | sim |  |  |  | Teto do que a entidade paga por beneficiário (opcional). |
| `copart_funcionario_percentual` | numeric(5,2) | sim |  |  |  | Percentual da coparticipação descontado do funcionário (vazio: 100%). |
| `copart_limite_mensal` | numeric(12,2) | sim |  |  |  | Limite mensal do desconto de coparticipação (opcional). |
| `clausula` | text | sim |  |  |  | Cláusula do acordo coletivo ou norma interna que sustenta a regra. |
| `ativo` | boolean | não | `true` |  |  | Regra em uso. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Checks: `pessoal_saude_regras_custeio_copart_check` `CHECK (((copart_funcionario_percentual IS NULL) OR ((copart_funcionario_percentual >= (0)::numeric) AND (copart_funcionario_percentual <= (100)::numeric))))`; `pessoal_saude_regras_custeio_datas_check` `CHECK (((vigencia_fim IS NULL) OR (vigencia_inicio IS NULL) OR (vigencia_fim >= vigencia_inicio)))`; `pessoal_saude_regras_custeio_modo_check` `CHECK ((modo = ANY (ARRAY['percentual'::text, 'valor_fixo'::text])))`; `pessoal_saude_regras_custeio_pct_check` `CHECK (((entidade_percentual IS NULL) OR ((entidade_percentual >= (0)::numeric) AND (entidade_percentual <= (100)::numeric))))`; `pessoal_saude_regras_custeio_valor_check` `CHECK ((((modo = 'percentual'::text) AND (entidade_percentual IS NOT NULL)) OR ((modo = 'valor_fixo'::text) AND (entidade_valor IS NOT NULL))))`

Índices: `pessoal_saude_regras_custeio_contrato_idx`, `pessoal_saude_regras_custeio_pkey`

## pessoal_saude_regras_dependentes

Graus de dependente aceitos num contrato de plano de saúde e a idade-limite (e a de estudante).

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `contrato_id` | uuid | não |  | → pessoal_saude_contratos (**cascade**) |  | Contrato de plano de saúde. |
| `grau` | text | não |  |  |  | Grau de parentesco (como em pessoal_dependentes) ou Agregado. |
| `permitido` | boolean | não | `true` |  |  | O grau pode entrar no plano. |
| `idade_limite` | smallint | sim |  |  |  | Idade em que perde o direito (vazio: sem limite). |
| `idade_limite_estudante` | smallint | sim |  |  |  | Idade-limite para quem comprova ser estudante (vazio: igual à geral). |
| `observacao` | text | sim |  |  |  | Observação livre. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Únicas: `UNIQUE (contrato_id, grau)`

Índices: `pessoal_saude_regras_dependentes_pkey`, `pessoal_saude_regras_dependentes_unica`

## pessoal_saude_tabelas

Tabela de preço de um produto de plano de saúde nas 10 faixas etárias da ANS (RN 63/2003), com vigência; cada reajuste é uma tabela nova.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `produto_id` | uuid | não |  | → pessoal_saude_produtos (**cascade**) |  | Produto. |
| `vigencia_inicio` | date | não |  |  |  | Início da vigência. |
| `vigencia_fim` | date | sim |  |  |  | Fim da vigência (vazio: até a próxima tabela). |
| `motivo` | text | não | `'inicial'::text` |  |  | inicial, reajuste_anual, reajuste_ans, renegociacao ou correcao. |
| `percentual` | numeric(7,4) | sim |  |  |  | Percentual do reajuste sobre a tabela anterior, quando houver. |
| `precos` | numeric(12,2)[] | não |  |  |  | Mensalidade das 10 faixas, na ordem: 0–18, 19–23, 24–28, 29–33, 34–38, 39–43, 44–48, 49–53, 54–58, 59+. |
| `observacao` | text | sim |  |  |  | Observação livre. |
| `criado_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem registrou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim |  |  |  |  |

Únicas: `UNIQUE (produto_id, vigencia_inicio)`

Checks: `pessoal_saude_tabelas_datas_check` `CHECK (((vigencia_fim IS NULL) OR (vigencia_fim >= vigencia_inicio)))`; `pessoal_saude_tabelas_motivo_check` `CHECK ((motivo = ANY (ARRAY['inicial'::text, 'reajuste_anual'::text, 'reajuste_ans'::text, 'renegociacao'::text, 'correcao'::text])))`; `pessoal_saude_tabelas_precos_check` `CHECK ((array_length(precos, 1) = 10))`

Índices: `pessoal_saude_tabelas_pkey`, `pessoal_saude_tabelas_unica`

## pessoal_tabelas_salariais

Tabela salarial de um período, com os degraus em pessoal_nivel_salarial_base; no máximo uma vigente por entidade (src/lib/db/tabelas-salariais.ts).

- **LGPD:** identificação · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  | Identificador da tabela. |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  | Entidade (tenant). |
| `nome` | text | sim |  |  |  | Gerado pelo sistema: "[Ano de início] - [Ano de término]". Vazio até informar a vigência. |
| `data_inicio` | date | sim |  |  |  | Início da vigência. |
| `data_fim` | date | sim |  |  |  | Término da vigência. |
| `vigente` | boolean | não | `false` |  |  | Se é a tabela em uso: os lançamentos e o reajuste trabalham com ela. |
| `criado_por` | uuid | sim |  | → usuarios | identificação | Quem cadastrou. |
| `created_at` | timestamp with time zone | não | `now()` |  |  | Criação da tabela. |
| `updated_at` | timestamp with time zone | sim |  |  |  | Última alteração da tabela. |

Checks: `pessoal_tabelas_salariais_datas_check` `CHECK ((((data_inicio IS NULL) = (data_fim IS NULL)) AND ((data_fim IS NULL) OR (data_fim >= data_inicio))))`

Índices: `pessoal_tabelas_salariais_periodo_idx`, `pessoal_tabelas_salariais_pkey`, `pessoal_tabelas_salariais_vigente_idx`

## pessoal_telegram_arquivos

Comprovante mandado ao bot do Telegram (foto ou PDF) aguardando confirmação: o que a IA leu e o passo da conversa; apagada ao confirmar ou cancelar e expira em 30 minutos (src/lib/telegram-arquivo.ts).

- **LGPD:** identificação, financeiro, **sensível: saúde** · titulares: funcionários, diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `chat_id` | text | não |  |  | identificação | Chat do Telegram da pessoa (o mesmo de usuarios.telegram_chat_id). |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  | Entidade (tenant). |
| `usuario_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Quem mandou o arquivo. |
| `passo` | text | não |  |  | nenhum | Passo atual da conversa (tipo, tipo do reembolso, veículo, hodômetro, funcionário, confirmar, corrigir). |
| `dados` | jsonb | não | `'{}'::jsonb` |  | identificação, financeiro, **sensível: saúde** | file_id do Telegram e o que a IA leu/a pessoa respondeu: valor e descrição do reembolso; posto, litros, valor, veículo e km do abastecimento; início, dias, acompanhamento e CID do atestado. |
| `atualizado_em` | timestamp with time zone | não | `now()` |  | nenhum | Última resposta. |
| `expira_em` | timestamp with time zone | não |  |  | nenhum | Depois disso a conversa é descartada e o arquivo precisa ser mandado de novo. |

Índices: `pessoal_telegram_arquivos_expira_idx`, `pessoal_telegram_arquivos_pkey`

## pessoal_telegram_diarias

Pedido de diária em andamento no bot do Telegram (/diaria): o passo da conversa e as respostas até ali; apagada ao confirmar ou cancelar e expira em 30 minutos (src/lib/telegram-diaria.ts).

- **LGPD:** identificação · titulares: funcionários, diretores
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `chat_id` | text | não |  |  | identificação | Chat do Telegram da pessoa (o mesmo de usuarios.telegram_chat_id). |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  | Entidade (tenant). |
| `usuario_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Quem está pedindo — e quem recebe a diária. |
| `passo` | text | não |  |  | nenhum | Passo atual da conversa (tipo, início, término, quantidade, motivo, confirmar). |
| `dados` | jsonb | não | `'{}'::jsonb` |  | identificação | Respostas dadas até o passo atual: tipo de diária, datas, quantidade e motivo. |
| `atualizado_em` | timestamp with time zone | não | `now()` |  | nenhum | Última resposta. |
| `expira_em` | timestamp with time zone | não |  |  | nenhum | Depois disso a conversa é descartada e o /diaria recomeça. |

Índices: `pessoal_telegram_diarias_expira_idx`, `pessoal_telegram_diarias_pkey`

## pessoal_treinamentos

Catálogo de treinamentos (carga horária e validade em meses) usado em SST. Herdado do Bubble; cadastrado em Pessoal > Treinamentos.

- **LGPD:** nenhum dado pessoal
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `treinamento` | text | sim |  |  |  |  |
| `carga_horaria` | numeric(6,1) | sim |  |  |  |  |
| `vencimento_meses` | integer | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `publico_alvo` | text | sim |  |  |  | Para quem é o treinamento. Vai para a especificação de treinamento. |
| `objetivos` | text | sim |  |  |  | O que a pessoa deve saber fazer ao final. |
| `conteudo` | text | sim |  |  |  | Conteúdo programático. |
| `metodologia` | text | sim |  |  |  | Como o treinamento é dado. |
| `avaliacao` | text | sim |  |  |  | Como a pessoa é avaliada e o que precisa para receber o certificado. |

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_treinamentos_bubble_id_key`, `pessoal_treinamentos_id_emp_uidx`, `pessoal_treinamentos_pkey`

## pessoal_treinamentos_alunos

Participação de um funcionário num treinamento (datas e certificado), usada no controle de vencimentos. Espelho do Bubble; gravada em Pessoal > Treinamentos.

- **LGPD:** trabalhista · titulares: funcionários
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `turma_aluno_preparar` → `pessoal_turma_aluno_preparar`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `emp_proprietaria_id` | uuid | sim |  | → empresa |  |  |
| `data_inicio` | date | sim |  |  | trabalhista |  |
| `data_termino` | date | sim |  |  | trabalhista |  |
| `certificado_url` | text | sim |  |  | trabalhista | URL do arquivo no Bubble CDN -- TODO: migrar para Supabase Storage |
| `aluno_id` | uuid | sim |  | → usuarios |  |  |
| `treinamento_id` | uuid | sim |  | → pessoal_treinamentos |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | sim | `now()` |  |  |  |
| `turma_id` | uuid | sim |  |  |  | Turma do registro; vazio = registro avulso. |
| `concluido` | boolean | não | `true` |  |  | Fez o treinamento. Na turma, só depois de encerrada e com a presença marcada. |

Chaves estrangeiras compostas: `turma_id, emp_proprietaria_id` → pessoal_treinamentos_turmas

Únicas: `UNIQUE (bubble_id)`

Índices: `pessoal_treinamentos_alunos_bubble_id_key`, `pessoal_treinamentos_alunos_pkey`, `pessoal_treinamentos_alunos_turma_uidx`

## pessoal_treinamentos_turmas

Turmas dos treinamentos: datas, local, instrutor e situação.

- **LGPD:** identificação · titulares: usuarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`, `turma_datas` → `pessoal_turma_datas`, `turma_proteger` → `pessoal_turma_proteger`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa |  |  |
| `treinamento_id` | uuid | não |  |  |  |  |
| `data_inicio` | date | não |  |  |  |  |
| `data_termino` | date | sim |  |  |  |  |
| `horario` | text | sim |  |  |  |  |
| `local` | text | sim |  |  |  |  |
| `instrutor` | text | sim |  |  | identificação | Nome de quem dá o treinamento (texto livre). |
| `situacao` | text | não | `'prevista'::text` |  |  |  |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Chaves estrangeiras compostas: `treinamento_id, emp_proprietaria_id` → pessoal_treinamentos

Checks: `pessoal_treinamentos_turmas_datas_check` `CHECK (((data_termino IS NULL) OR (data_termino >= data_inicio)))`; `pessoal_treinamentos_turmas_situacao_check` `CHECK ((situacao = ANY (ARRAY['prevista'::text, 'realizada'::text, 'cancelada'::text])))`

Índices: `pessoal_treinamentos_turmas_id_emp_uidx`, `pessoal_treinamentos_turmas_pkey`, `pessoal_treinamentos_turmas_treinamento_idx`

## pessoal_uso_justificativas

Motivo que o funcionário informa para o uso do painel fora do expediente num dia (urgência, combinado com a chefia, plantão, compensação, outro). Aparece no relatório de uso fora do expediente e na fila de conferência do ponto (19/11/2026).

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `usuario_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Quem informou o motivo (o próprio funcionário). |
| `data` | date | não |  |  |  | Dia (horário de São Paulo) a que o motivo se refere. |
| `motivo` | text | não |  |  | trabalhista | urgencia, combinado (com a chefia), plantao (ou sobreaviso), compensacao (de horas) ou outro. |
| `detalhe` | text | sim |  |  | trabalhista | Detalhe livre e curto escrito pelo funcionário (até 300 caracteres). |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |
| `updated_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (usuario_id, data)`

Checks: `pessoal_uso_justificativas_detalhe_curto` `CHECK (((detalhe IS NULL) OR (length(detalhe) <= 300)))`; `pessoal_uso_justificativas_motivo` `CHECK ((motivo = ANY (ARRAY['urgencia'::text, 'combinado'::text, 'plantao'::text, 'compensacao'::text, 'outro'::text])))`

Índices: `pessoal_uso_justificativas_emp_data_idx`, `pessoal_uso_justificativas_pkey`, `pessoal_uso_justificativas_um_por_dia`

## pessoal_uso_painel

Blocos contínuos de uso do painel por funcionário com jornada vinculada (sinal por minuto com a aba visível e em uso). Base do relatório de uso fora do expediente (Pessoal › Controle de ponto, 19/11/2026). Não guarda página nem conteúdo.

- **LGPD:** identificação · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `usuario_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Quem estava usando o painel. |
| `inicio` | timestamp with time zone | não |  |  |  | Início do bloco de uso (um minuto antes do primeiro sinal). |
| `fim` | timestamp with time zone | não |  |  |  | Último sinal de uso do bloco. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Checks: `pessoal_uso_painel_ordem` `CHECK ((fim >= inicio))`

Índices: `pessoal_uso_painel_emp_inicio_idx`, `pessoal_uso_painel_pkey`, `pessoal_uso_painel_usuario_fim_idx`

## pessoal_uso_vistos

Uso do painel fora do expediente que a gestão do Pessoal marcou como visto, por funcionário e mês, com o retrato do que foi visto (22/12/2026).

- **LGPD:** trabalhista · titulares: funcionarios
- **RLS:** ligado · policies: `tenant_isolation`
- **Triggers:** `auditoria_registrar` → `registrar_auditoria`, `set_emp_from_jwt` → `set_emp_from_jwt`

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `gen_random_uuid()` |  |  |  |
| `emp_proprietaria_id` | uuid | não |  | → empresa (**cascade**) |  |  |
| `usuario_id` | uuid | não |  | → usuarios (**cascade**) | identificação | Funcionário cujo uso foi visto. |
| `competencia` | text | não |  |  |  | Mês (AAAA-MM) a que o visto se refere. |
| `considerado_min` | integer | não | `0` |  | trabalhista | Minutos fora do expediente a considerar no mês quando foi visto. |
| `dias_afastamento` | date[] | não | `'{}'::date[]` |  | trabalhista | Dias de férias ou afastamento com uso do painel quando foi visto. |
| `observacao` | text | sim |  |  | trabalhista | Observação livre de quem viu (até 300 caracteres). |
| `visto_por` | uuid | sim |  | → usuarios (set null) | identificação | Quem marcou como visto. |
| `visto_em` | timestamp with time zone | não | `now()` |  |  | Quando foi marcado como visto. |
| `created_at` | timestamp with time zone | não | `now()` |  |  |  |

Únicas: `UNIQUE (emp_proprietaria_id, usuario_id, competencia)`

Checks: `pessoal_uso_vistos_competencia` `CHECK ((competencia ~ '^\d{4}-(0[1-9]|1[0-2])$'::text))`; `pessoal_uso_vistos_considerado` `CHECK ((considerado_min >= 0))`; `pessoal_uso_vistos_observacao_curta` `CHECK (((observacao IS NULL) OR (length(observacao) <= 300)))`

Índices: `pessoal_uso_vistos_competencia_idx`, `pessoal_uso_vistos_pkey`, `pessoal_uso_vistos_um_por_mes`

## prestadores_servico

Prestador de serviço pessoa física (CPF, nome) ligado a um fornecedor. Sem uso encontrado no código (possível legado do Bubble).

- **LGPD:** identificação · titulares: fornecedores PF
- **RLS:** ligado · policies: **nenhuma**

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `cpf` | text | sim |  |  | identificação |  |
| `nome_completo` | text | sim |  |  | identificação |  |
| `nome_fantasia` | text | sim |  |  | identificação |  |
| `fornecedor_id` | uuid | sim |  | → empresa |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `prestadores_servico_bubble_id_key`, `prestadores_servico_pkey`

## prestcont_remessa

Remessa de prestação de contas de um beneficiário (planilha, período, valor total, ordem de pagamento). Sem uso encontrado no código (possível legado do Bubble).

- **LGPD:** financeiro · titulares: funcionários; diretores
- **RLS:** ligado · policies: **nenhuma**

| Coluna | Tipo | Nulo | Padrão | Referência | LGPD | Descrição |
|---|---|---|---|---|---|---|
| 🔑 `id` | uuid | não | `uuid_generate_v4()` |  |  |  |
| `bubble_id` | text | sim |  |  |  |  |
| `planilha` | text | sim |  |  | financeiro | Arquivo da planilha de prestação de contas. |
| `valor_total` | numeric(15,2) | sim |  |  | financeiro |  |
| `periodo_inicio` | date | sim |  |  |  |  |
| `periodo_termino` | date | sim |  |  |  |  |
| `beneficiario_id` | uuid | sim |  | → usuarios |  |  |
| `ordem_pagamento_id` | uuid | sim |  | → ordens_pagamento |  |  |
| `created_at` | timestamp with time zone | sim | `now()` |  |  |  |

Únicas: `UNIQUE (bubble_id)`

Índices: `prestcont_remessa_bubble_id_key`, `prestcont_remessa_pkey`
