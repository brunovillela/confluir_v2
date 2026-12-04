# Varredura do Controle de ponto — 04/12/2026

Escopo: código do módulo (≈23 mil linhas em `app/painel/pessoal/ponto`, `app/painel/perfil/ponto`, `lib/ponto-*`, `lib/db/ponto-*`), dados de produção (só leitura, consultas agregadas), manual (`ponto.mdx`) e todas as telas abertas na demo.

Legenda: **[conferido]** = li o trecho do código ou consultei o dado; **[apontado]** = achado de revisão por leitura, plausível, ainda não conferido linha a linha.

---

## 1. Retrato da operação (produção, 04/12)

| Item | Situação |
|---|---|
| Remessas 2026 | Jan–Nov abertas (nenhuma finalizada); Dez ainda não existe |
| Espelhos liberados | Jan–Jun liberados; Jul 2, Ago 0, Set 1, Out 0, Nov 0 |
| `liberado_em` gravado | **0 registros** — nenhum espelho foi liberado depois da Onda B |
| Justificativas / ciências / fechamentos / autorizações de HE / emendas | **0 / 0 / 0 / 0 / 0** — o fluxo do funcionário nunca rodou de verdade |
| Telegram entre os 23 funcionários | **0**; todos têm login e jornada vinculada |
| PIS ligado | 22 de 23 |
| Sede por funcionário | 0 definidas à mão; todos têm lotação (Macaé 15, Campos 11) e o sistema usa a lotação |
| AFD importados | 3 arquivos, 1.313 batidas |
| Conta e cadeia 2026 | 0 quebras (Jan–Nov) |
| **Novembro** | horas vieram do AFD de 01/12 (provavelmente apuradas antes da regra "faixa 2 até zerar"): **17 registros com 100% negativa, −361,17 h** |
| Lacunas | 2025: só Jan, Fev (vazia) e Jul; **Jul/2025 com 25 registros sem horas**; Mar–Jun e Ago–Dez/2025 sem remessa |
| Legado 2023–2025 | conta quebrada em 504 registros e cadeia em 245 (Bubble); 7 pessoas com registro duplicado no mesmo mês (2023 e Jan/2025) |
| Regras da entidade | `faixa2_ate_zerar`, tolerância 10 min, prazo 5 dias úteis, acerto recorrente em dezembro, ambas as faixas |

**Leitura:** o módulo está completo no papel, mas na prática só a parte do Pessoal roda (importar, recalcular, relatório). Justificativa, ciência e fechamento serão exercidos pela primeira vez quando Jul–Nov forem liberados — e é aí que aparecem vários dos defeitos abaixo.

---

## 1b. Mapa das funcionalidades

| Funcionalidade | Em uso na produção? |
|---|---|
| Remessas mensais, import do espelho em PDF (IA), recálculo pelas marcações (registro e remessa) | sim |
| AFD do relógio (1510/671/REP-P) + PIS ligado | sim (novembro; 22/23 com PIS) |
| Regras de apuração (faixas, tolerância, negativas), isenções, feriados locais | sim |
| Horas pagas lidas do contracheque | sim (Jan–Out) |
| Histórico das horas, correções para o Secullum | histórico sim; lista do Secullum vazia |
| Acertos do banco (zeramento) | 1 acerto (dez/2025); recorrente de dezembro configurado |
| Relatório geral, PDF, CSV, Consolidado, página do funcionário, Análise + resenha IA | sim |
| Emendas de feriado | nunca usado |
| Autorização prévia de hora extra | nunca usado |
| Justificativa do funcionário + decisão do coordenador | nunca usado (nenhum espelho liberado depois de 29/11) |
| Ciência do espelho + fechamento do mês | nunca usado |
| Prévia do mês, Operação, dossiê para fiscalização | disponível; sem dados de fluxo para mostrar |
| Uso fora do expediente | sim |

---

## 2. Bloqueiam o fim do ano (dezembro, acerto de 31/12, AFD de janeiro)

1. **AFD cria registro sem o saldo anterior** [conferido] — `lib/db/ponto-afd.ts:490-494` insere sem `saldo_remessa_anterior_*`; o recálculo (`ponto-recalculo-registro.ts:102`) usa 0. Se o AFD de dezembro criar os registros, o banco de novembro some do saldo de dezembro e a cascata leva o erro adiante. Em novembro aconteceu: o histórico do AFD de 01/12 mostra saldo final = horas do mês, sem o anterior; foi corrigido por acaso pela cascata de 02/12. O import por PDF faz certo (`saldosAnterioresPonto`). Morde no primeiro mês em que o AFD criar os registros (dezembro, se vier por AFD; senão janeiro).
2. **Novembro fora da regra** [conferido] — 17 registros com 100% negativa (−361 h). Precisa ser refeito (Secullum, como combinado) antes do acerto de 31/12, senão o zeramento desconta/perdoa números errados.
3. **Acerto: falha no meio deixa metade da cadeia refeita** [conferido] — `criarAcerto` grava o acerto e os itens e depois recalcula pessoa a pessoa sem try/catch (`ponto-acertos.ts:256-261`; a action também não trata); repetir esbarra em "Já tem acerto neste mês". `apagarAcerto` apaga antes e não tem a trava de "mês seguinte finalizado". O acerto de dezembro é em massa (23 pessoas).
4. **Opção "perdoar" negativas não existe** [conhecido] — o acerto só desconta.
5. **AFD no layout 671 fica sem período** [conferido] — `lib/ponto-afd.ts:101-103` não lê as datas do cabeçalho; o arquivo só serve à remessa em que entrou, não pode ser reimportado (hash) nem apagado. Os arquivos atuais são 1510; o REP-P/671 é o caminho de janeiro.
6. **Batida que falta pode virar hora fantasma** [conferido] — `juntarViradas` (`lib/ponto-afd.ts:219-233`): num dia com número ímpar de batidas, se a última batida registrada fica a até 12 h da primeira do dia seguinte, esta é puxada para trás. Ex.: 08:00 12:00 19:30 (faltou uma) e no dia seguinte 07:00 → par 19:30→07:00 = 11,5 h inventadas e o dia seguinte fica ímpar. Nos AFDs de novembro: 50 dias ímpares, **1 caso** puxado — raro, mas silencioso.
7. **AFD grande falha com erro técnico** [apontado, baixa para o mês] — a tela aceita 20 MB, mas server action tem limite de 4 MB e a Vercel 4,5 MB. Um mês de 23 pessoas fica muito abaixo; só pesa para arquivo de vários meses.
8. **Liberação pode deixar registro sem `liberado_em`** [conferido] — `lib/db/pessoal.ts:782-806`: avisa o funcionário antes de gravar a data; se um aviso falha, os seguintes ficam liberados sem data e somem da justificativa e da ciência sem alerta. Pesa na liberação de Jul–Nov.

---

## 3. Defeitos de cálculo e integridade

| # | Achado | Gravidade | |
|---|---|---|---|
| 9 | Falha ao ler as regras da entidade cai no padrão (`faixa1`) sem aviso — `ponto-config.ts:59` | média | conferido |
| 10 | Falha ao ler ausências vira lista vazia — atestado/férias viram falta e negativa (`ponto-recalculo-registro.ts:56`, `uso-fora-expediente.ts:131-148`) | média | conferido |
| 11 | Import por PDF apura sem ausências cadastradas, emendas e feriados locais; recálculo apura com — o mesmo mês dá números diferentes conforme o caminho (`ponto-importacao.ts:146`) | média | apontado |
| 12 | Horas pagas do contracheque: erro no meio do laço deixa parte gravada e não marca a remessa (`ponto-horas-pagas.ts:588`) | média | apontado |
| 13 | Gravações concorrentes sem trava (marcações e saldos lidos-modificados-gravados): ajuste do gestor pode se perder durante um "Aplicar AFD" | média | apontado |
| 14 | Sem índice único (remessa, funcionário) em `pessoal_registro_ponto` — dois cliques/abas criam duplicado; a cascata fica com um só | média | apontado |
| 15 | Mesmo PDF importado duas vezes (sem hash) — IA lê tudo de novo; leitura em lote pode ler o mesmo item duas vezes em duas abas | média | apontado |
| 16 | Sem "desfazer" importação de PDF nem de AFD | média | apontado |
| 17 | AFD ignora isenções (cria registro para isento) | baixa | apontado |
| 18 | Saldo calculado em 5 lugares; 3 devolvem `null`, 2 devolvem 0 quando não há dados | baixa | apontado |
| 19 | Feriado cadastrado depois do AFD não entra no recálculo; "Fer" abreviado abona mas não joga a hora trabalhada na faixa 2 | baixa | apontado |
| 20 | Histórico das horas: erro de gravação ignorado; criação manual e transferência não registram; acerto aparece como "cascata" sem citar o acerto | baixa | apontado |
| 21 | Motivo do ajuste de marcação é opcional ("Motivo (opcional)") | baixa | apontado |
| 22 | Batidas "imutáveis" só por convenção: sem trigger; religar um PIS reatribui batidas de remessas finalizadas | baixa | apontado |
| 23 | Carnaval e Corpus Christi fixos como nacionais (não configurável por entidade) | baixa | apontado |

---

## 4. Fluxo do funcionário e do coordenador

| # | Achado | Gravidade | |
|---|---|---|---|
| 24 | Liberação automática (agendada) não manda o aviso "N dias para justificar"; na manual com PDF novo, o aviso roda antes de ler as marcações e acha 0 dias | média | conferido (código do `!amb`) |
| 25 | Contadores da caixa contam justificativas que a lista não mostra (remessa finalizada, registro bloqueado, desligado) — pendência eterna | média | apontado |
| 26 | Aprovação vale por pessoa+dia, não por ocorrência: se o dia muda depois (nova ocorrência), herda "Aprovada" | média | apontado |
| 27 | Duas decisões simultâneas: ambas tratam o dia e avisam (aprovada e recusada no mesmo dia) | média | apontado |
| 28 | Decisão em lote aceita, no servidor, itens que exigem tratamento do dia (a trava é só na tela) | média | apontado |
| 29 | Prazo corre enquanto o registro está bloqueado; recusa não dá novo prazo; licenças longas (>60 dias) param de pausar | média | apontado |
| 30 | Cancelar autorização de HE depois do trabalho faz surgir dias "sem autorização" já vencidos, sem aviso | média | apontado |
| 31 | Ciência que fica "desatualizada" (espelho mudou) não avisa o funcionário; contestação aceita com ajuste fora do espelho fica parada | média | apontado |
| 32 | Coordenador vê o texto livre da justificativa de saúde; motivo de recusa e de HE vão ao Telegram em texto livre — contraria a regra "Telegram nunca leva dado sensível" | média (LGPD) | apontado |
| 33 | Sem lembrete antes do prazo e sem aviso ao coordenador quando chega justificativa; com 0 Telegram, o funcionário só sabe se entrar no sistema | operacional | conferido (dado) |

Ponto positivo: acesso cruzado entre funcionários (trocar id) está bloqueado no servidor em todas as rotas e ações do fluxo.

---

## 5. Relatórios e saídas

| # | Achado | Gravidade | |
|---|---|---|---|
| 34 | O Consolidado soma só as horas positivas; o Relatório, o CSV e a Análise abatem as negativas — "horas extras realizadas" com dois totais para o mesmo filtro | alta (confusão) | conferido (é a regra do Consolidado; falta o rótulo e a conciliação) |
| 35 | "HE em grupos" (autorizada/depois/sem) é recalculada pelas marcações com as regras de hoje e não fecha com as realizadas gravadas — inclusive no dossiê de fiscalização | média | apontado |
| 36 | Custo médio da hora some (NaN) se alguém tem horas pagas com valor 0 — `ponto-relatorio-geral.ts:258/325` | média | conferido |
| 37 | "Banco" mensal não aplica o zeramento do acerto; "Banco no fim" aplica — após o acerto de dezembro os dois vão divergir | média | apontado |
| 38 | Registros sem funcionário ou remessa sem competência somem dos relatórios em silêncio | média | apontado |
| 39 | PDF individual do funcionário (tem atestados) não registra a exportação | média | conferido |
| 40 | Resenha por IA envia nomes + contagem de atestados ao modelo | baixa-média (LGPD) | apontado |
| 41 | Desempenho: toda a história (com marcações) é carregada a cada visita ao Ponto, Relatório, Análise, página do funcionário; Operação carrega duas vezes | média | apontado |
| 42 | Formato: PDF usa "-" e CSV usa "−" (Excel lê como texto); CSV não neutraliza células iniciadas por `=` | baixa | apontado |

---

## 6. Segurança, manual e código

- Toda ação/rota exige `pessoal_gestao`, coordenador ou o próprio — **sem falha de permissão encontrada**. RLS ligada em todas as tabelas (isolamento por entidade; entre funcionários só pelo código).
- 15 tabelas do ponto não estão em `TABELAS_TENANT`: as gravações nelas usam service role e dependem do filtro no código; 6 update/delete sem `emp` explícito (ids lidos antes, não explorável — defesa em profundidade).
- `definirSedesAction` aceita ids de funcionário do formulário sem conferir.
- Manual: diz que a liberação avisa os dias a justificar (a automática não avisa); anexo 3,5 MB no texto × 3,8 MB no código; PDF do espelho no Meu perfil não documentado; percentuais padrão 50/100 × colunas 70/100.
- Testes: 88 testes unitários do ponto passando (`playwright.unidade.config.ts`); a fórmula do saldo e a cascata não têm teste.
- Código: fórmula do saldo em 5 lugares, "HH:MM→minutos" em 4, `dataBR` em 6; 3 exports mortos; página da remessa gera links assinados um a um.
- Telas: as 28 páginas do ponto (gestão, remessa, funcionário, Meu perfil) responderam 200 sem erro na demo. Só o código de resposta: não testei botões, PDFs/CSVs, nem páginas de detalhe de acerto/emenda/importação (a demo não tem esses dados).

---

## 6b. Oportunidades de melhoria (não são defeitos)

- **Fechamento do mês em uma tela só:** importar AFD → ligar PIS em lote → criar quem não bateu → aplicar → conferir → liberar, com "desfazer" explícito.
- **Conciliação em todo relatório:** "realizadas gravadas X · HE pelas marcações Y · registros sem base Z"; no Consolidado, "positivas" e "líquidas" lado a lado.
- **Lembrete do prazo** 1–2 dias úteis antes, por e-mail (ninguém tem Telegram), e aviso ao coordenador quando chega justificativa.
- **"Seu espelho mudou, dê ciência de novo"** e saída do estado "contestação aceita".
- **Resenha da IA marcada como desatualizada** quando a remessa muda depois de gerada; sem dados de saúde no envio.
- **Trava otimista** nas marcações e nos saldos; índice único (remessa, funcionário); motivo obrigatório no ajuste.
- **Carregar só os anos do filtro** (e sem as marcações) nos relatórios — as telas ficam mais rápidas.
- **Um único formato de horas** (H:MM com um sinal) e coluna decimal onde vai para a contabilidade.
- **Fórmula do saldo e cascata num módulo puro com teste** (hoje em 5 lugares, sem teste).
- **Carnaval/Corpus Christi configuráveis** por entidade.

---

## 7. Já conhecidos (em aberto)

- Novembro pelos números do Secullum; dezembro idem; AFD como fonte a partir de jan/2027.
- Opção "perdoar" negativas no acerto de 31/12.
- Emendas: compensação acima da tolerância vira HE sem autorização.
- O import de PDF apura pelas batidas, não pelo total do Secullum.
- AEJ / registro INPI (Portaria 671) — consulta ao advogado.
- Caso individual de uma funcionária que o usuário ficou de olhar.

---

## 8. Proposta de ordem

**Onda 1 — antes de 31/12 (pequena, alto impacto):** itens 1, 3, 4, 8, 9, 10, 24, 36, 39 + rótulo/conciliação do Consolidado (34) + refazer novembro (2).

**Situação da Onda 1 (04/12):** conferida no demo, salvo onde dito.
- Feito:
  - **1** — o AFD e o espelho sem batidas gravam o saldo anterior; o recálculo completa o anterior que falta.
  - **3** — falha numa pessoa não interrompe o acerto e vira aviso; o desfazer também avisa.
  - **4** — o acerto pergunta se as negativas são descontadas ou perdoadas; o movimento da folha ignora as perdoadas (conferido pela leitura do código e pelos testes de unidade, não no demo).
  - **8** — a data da liberação é gravada antes do aviso, e a falha diz quem ficou sem aviso e quem ficou sem data.
  - **9 e 10** — o recálculo, a importação e o AFD não gravam nada se não conseguem ler as regras, as ausências ou as emendas.
  - **34** — o Consolidado concilia positivas, negativas e líquido.
  - **36** — o custo médio da hora não dá mais NaN.
  - **39** — o PDF por funcionário é registrado nas exportações.
- Em aberto:
  - **2** — refazer novembro; depende dos números do Secullum.
  - **24** — feito na Onda 3.
  - A trava de "mês seguinte finalizado" ao desfazer um acerto — feita (04/12, `seguinteFinalizada` em lib/ponto-acertos, a mesma regra do lançamento; testada no demo).
  - O recálculo só oferece Aplicar quando as horas mudam. Um registro antigo sem anterior e com as horas certas não é completado por ali. Em produção, nenhum registro de 2026 está assim; os casos (1 a 24 por mês) são de set/2023 a jul/2025, do histórico migrado do Bubble, com o remanescente já gravado; só mudariam se alguém recalculasse aqueles meses.

**Onda 2 — antes do AFD de janeiro:** 5, 6, 14, 15, 16, 17, 13 (trava otimista), 21.

**Situação da Onda 2 (04/12):** feita; migração 20261204124104 aplicada. Conferida no demo, salvo onde dito.
- **5** — o 671 lê o período e a geração do cabeçalho pelo padrão; sem eles, vale da primeira à última batida. Conferido com o cabeçalho do arquivo real de novembro. A migração deu o período 01/11–30/11 ao arquivo 671 já importado.
- **6** — a batida do dia seguinte só é puxada se o dia seguinte fica fechado ou continua a virada. Não conserta o que já foi aplicado: o par fantasma de 26–27/11 sai ao reaplicar o AFD de novembro (entra no "refazer novembro"). Rodadas a regra velha e a nova sobre as batidas reais: só mudou o caso conhecido (26–27/11).
- **13** — `marcacoes_versao` (gatilho) e `atualizarMarcacoes`: ajuste do gestor, aprovação de justificativa, AFD, importação do PDF e leitura da IA gravam sobre a versão lida e, se outro gravou no meio, relêem e aplicam de novo. No demo: ajuste do gestor, "Está certo como está", desfazer ajuste, AFD e aplicação do PDF. A aprovação de justificativa e a leitura da IA, só pelo código.
- **14** — índice único (remessa, funcionário) para o que o sistema cria. Os 15 repetidos de 2023–2025 vieram do Bubble e ficam fora. A unificação de cadastros já trata a violação como pendência.
- **15** — `hash` na importação: o mesmo PDF na mesma remessa reabre a que existe. `lendo_desde` reserva o item em leitura, com validade de 10 min. No demo, com item semeado sem a IA: a reserva, o erro e a liberação da reserva. O hash, só pelo código. Página com erro se lê de novo descartando e restaurando.
- **16** — `desfazer` no registro: "Desfazer a última aplicação" no AFD e na importação do PDF volta marcações, horas e saldos, apaga o registro criado pela aplicação e refaz a cadeia. Recusa quem foi mexido depois ou já liberado. Ao desfazer o AFD, só os arquivos que essa aplicação marcou pela primeira vez voltam a "não aplicado". O AFD não aplicado que cobre só o mês da remessa pode ser excluído. No demo: AFD aplicado duas vezes e desfeito; PDF com um registro atualizado e um criado, desfeito.
- **17** — isento no mês inteiro aparece como "isento" e não entra ao aplicar o AFD.
- **21** — o motivo é obrigatório para salvar ou retirar um dia ("Está certo como está" continua sem).
**Onda 3 — quando liberar Jul–Nov (fluxo do funcionário):** 25–31, 33 (lembrete por e-mail + aviso ao coordenador), 32.

**Situação da Onda 3 (04/12):** feita; migração 20261204141213 aplicada. Conferida no demo: 24 (liberação automática), 25, 26 (reabertura, aviso e reenvio), 28, 29 (recusa), 30, 31 (pedir nova ciência e aviso do espelho mudado), 33 (lembrete e aviso ao coordenador), e a rotina diária sem repetir aviso. Só pelo código: 27 (concorrência), a visão do coordenador em 32, o prazo da licença longa e o aviso na primeira leitura do PDF. Produção hoje não tem justificativa, ciência nem registro liberado com data, então nada muda até a liberação de Jul–Nov.
- **24** — a liberação automática (rotina diária, dentro do tenant) e a primeira leitura do PDF de um registro já liberado avisam os dias a justificar. Liberar de novo regrava a data da liberação: o prazo recomeça.
- **25** — os contadores da caixa de entrada contam só as enviadas de registros liberados, nas remessas abertas, e de quem está ativo (o mesmo recorte da lista).
- **26** — a aprovação guarda as ocorrências que cobriu; ocorrência nova no dia reabre como pendente. A rotina diária grava `reaberta_em` (o prazo conta dali) e avisa.
- **27** — a decisão reserva a linha com update condicional (`situacao = enviada`); a segunda pessoa recebe "acabou de ser decidida por outra pessoa". Se a correção das marcações falha, a reserva é desfeita.
- **28** — o servidor recusa no lote a que pede corrigir ou abonar o dia (mesma regra da tela, em `pedeTratamento`).
- **29** — recusa dá prazo novo contado da decisão; feriados e afastamentos são lidos até +400 dias para quem tem prazo longo.
- **30** — HE autorizada cancelada depois do trabalho: o prazo dos dias cobertos conta do cancelamento; a tela e o aviso dizem isso.
- **31** — espelho mudado depois da ciência avisa o funcionário (rotina diária, uma vez por resposta); contestação aceita corrigida fora do espelho ganha "Corrigido: pedir nova ciência".
- **32** — o servidor tira o texto, a observação e o histórico das justificativas de saúde para quem não é da gestão (na dúvida, trata como saúde). Telegram do ponto sem texto livre.
- **33** — lembrete 2 dias úteis antes do prazo (uma vez por remessa e prazo) e aviso ao coordenador no envio (evento novo, só nome e dia). E-mail, Telegram e celular seguem o opt-in de cada pessoa; o sino sempre.
**Onda 4 — relatórios e acabamento:** 35, 37, 38, 40–42, 11, 18–20, 22, 23, 7, manual e testes da cascata.

**Situação da Onda 4 (04/12), em três grupos.** Grupo 1 feito e testado no demo (acerto lançado/desfeito, cascata, criação à mão, transferência, aviso do que ficou de fora, limite do AFD), ainda sem commit, sem migração e sem mudar número gravado:
- **37** — o banco de cada mês no Relatório aplica o zeramento do acerto do mês (teste: a soma do último mês bate com o banco no fim).
- **35** — os grupos continuam saindo das marcações; Relatório (tela e PDF) e dossiê mostram a conciliação com as realizadas gravadas e por que não fecham.
- **38** — remessa sem competência e registro sem funcionário aparecem num aviso com link (produção: nenhum hoje).
- **42** — `celulaCsv` (lib/csv) nas três planilhas do ponto: texto iniciado por = + - @ ganha apóstrofo; número e hora com sinal (-1:30, +15:08) ficam. O "−" das horas fica: no Excel, hora negativa como número viraria ####; a coluna decimal é a de conta.
- **40** — a resenha manda códigos ("F01") e troca de volta ao guardar (lib/ia-pseudonimos); a contagem de atestados por pessoa saiu. ROPA e suboperadores atualizados.
- **20** — falha ao gravar o histórico vai ao log; criação à mão e transferência entram (origem "edicao" + motivo, sem migração: a coluna tem CHECK); a cascata do acerto cita "Acerto do banco de X lançado/desfeito".
- **7** — limite real de 3,5 MB por envio do AFD, conferido na tela antes de subir.
- **18 + testes da cascata** — `saldoRemanescente` e `planoDaCascata` (lib/ponto-saldo, testados) nos cinco lugares; tudo vazio continua null.
- Manual: PDF do espelho no Meu perfil, limite do AFD, conciliação, banco do mês, pseudônimos. 3,5 × 3,8 MB do comprovante é folga proposital; 50/100 × colunas 70/100 é só o nome interno.
**Grupo 2 (41), feito:** `carregarBasePonto({ jornada: false })` traz o departamento do espelho e se há dia lido projetados no banco, sem as marcações; `completarJornada` avalia só o recorte mostrado e `jornadaDoRegistro` lança se a jornada de fora dele for lida (nada de zero silencioso). Leve: Operação (uma carga só, marcações do período lidas uma vez), Relatório geral, acertos, página do registro; recortada: lista do Ponto (ano mostrado) e remessa (a remessa). Acertos e faixas correm junto com as ausências. Comparado em produção, só leitura (949 registros, 4 anos, 38 remessas): registros, indicadores de cada ano e de cada remessa e a Operação idênticos. Medido daqui: base 0,54–0,87 s → 0,42–0,54 s; a leitura dos registros 0,78 s → 0,25 s. Continuam com a carga completa: Análise, página e relatório do funcionário (a comparação entre anos usa as ocorrências de todos os anos) — o item fica aberto para elas.
**Grupo 3 (11, 19, 22; 23 adiado), feito.** Comparado antes em produção, só leitura (259 registros com marcações, 104 itens de importação); nada gravado muda sozinho, só o próximo recálculo ou importação.
- **11** — `apurarLeitura` (lib/db/ponto-importacao): a importação do PDF e o "Apurar pelo espelho" do registro apuram com as ausências cadastradas (`leituraComAfastamentos`) e os feriados da pessoa, como o recálculo; trocar o funcionário da linha reapura; o "Reapurar" lê ausências e feriados uma vez para todos. Aplicar usa o número conferido na tela. Produção: 2 itens de outubro (atestado e falta justificada cadastrados) mudariam.
- **19** — decisão do usuário: o calendário só **confirma** a ocorrência cortada ("Fer" = Feriado ou Férias, `abreviaFeriado`); dia sem ocorrência segue o espelho, porque em 8 registros (Sexta-feira Santa, São Jorge, São João de Macaé, com batidas) o Secullum não marcou feriado para quem trabalhou. Produção: 4 registros com "Fer" em 1/1 e 1/5 passam a faixa 2; em 2 o número bate exatamente com o Secullum. O recálculo lê os feriados (estrito). A lista de justificativas (`ocorrenciasDoMes`) ficou sem o calendário: com ele, dias de fevereiro a junho ganhariam ocorrências novas e reabririam dias aprovados — fica para decidir.
- **22** — `batidasARelegar`: religar um PIS não muda as batidas dos meses com remessa finalizada (as sem dono passam sempre). Migração 20261204181548 (aplicada): gatilho recusa mudar qualquer coluna da batida que não seja o funcionário e apagar batida solta (só a cascata do arquivo); testado numa transação desfeita.
- **23** — adiado com o usuário: nesta entidade o Secullum já trata Carnaval e Corpus Christi como feriado (13 e 23 registros), então a opção não mudaria nada aqui.
