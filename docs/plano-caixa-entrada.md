# Plano — Caixa de entrada por responsável

Plano de 15/12/2026, com as decisões do Bruno no fim. Nada implementado.

## O problema

A Caixa de entrada (contador do cabeçalho, cartão do painel, selos das abas,
lembrete diário, resumo semanal e `/pendencias` do bot) sai de uma lista só:
`pendenciasPara` em `src/lib/db/pendencias.ts`. Hoje são cerca de 75 fontes, e
quase todas entram pela **permissão**: quem pode abrir a tela de Férias vê
"Férias a autorizar", quem pode abrir Viagens vê "Viagens a atender", e assim
por diante.

Permissão responde "pode ver e agir". A Caixa precisa responder "é você quem
deve agir". Quem tem acesso amplo — administração, diretoria, quem cobre
férias de colega — recebe a fila de todo mundo, e a Caixa deixa de servir para
saber o que é seu.

## As fontes em três tipos

| Tipo | Exemplos (chaves) | Hoje | Proposta |
|---|---|---|---|
| **Já são da pessoa** (~16) | `tarefas_minhas_*`, `deliberacoes_minhas_*`, `ponto_meus_dias`, `ponto_minha_ciencia`, `assinaturas`, `compras_devolvidas`, `ordens_devolvidas`, `notas_marketplace`, `oficios_parados_assinatura`, `caixa_reconhecer`, `caixa_nao_reconhecidas`, `coord_*` | Filtradas pela pessoa (responsável, e-mail, quem lançou, equipe coordenada). | Não mudam. |
| **Decisão por alçada** (2) | `ordens`, `ordens_vencidas_autorizacao` | Quem tem alçada vê a fila dentro dela. | Não mudam na v1: quem tem alçada é, de fato, quem decide. Pode ganhar "aprovador designado" depois. |
| **Filas de equipe** (~55) | Pessoal (`ferias`, `diarias`, `ponto_*`, `plano_saude`, `faltas`…), Filiação e repasses, Jurídico, Espaços, Viagens, Aquisição (`compras_comprador`, `recebimentos`), Atendimentos, Financeiro (`tributos_guias`, `dados_bancarios_alteracoes`…), Votação, Frota, Anomalias, Relatos | Todos com a permissão veem. | **É aqui que entra o responsável.** |

## A ideia: separar acesso de responsabilidade

- A **permissão continua igual**: abre a tela, deixa agir. Nenhuma permissão
  muda.
- Cada **fila de equipe** ganha **responsáveis** (pessoas). Só eles recebem a
  fila na Caixa, no contador, no lembrete diário e no resumo.
- Quem tem acesso mas não é responsável vê a fila num bloco recolhido
  **"Outras filas que você pode ver"**, sem entrar no número nem no lembrete.
  Dá para marcar **Acompanhar** numa fila e trazê-la de volta para a Caixa.
- **Fila sem responsável não some**: continua como hoje (todos com acesso
  veem), com o selo *sem responsável*. Senão uma pendência fica parada sem
  ninguém saber — foi o que aconteceu com o custeio de 18/11.

### A página "Quem cuida de quê"

Em Gestão (perto de Usuários e Perfis de acesso):

- Uma linha por **área** (Pessoal — férias e faltas; Pessoal — ponto; Filiação;
  Repasses; Viagens; Compras; Financeiro…), com as filas dela.
- Para cada área: os **responsáveis**, quantas pessoas **têm acesso** e o total
  pendente agora.
- **Exceção por fila**: dentro da área, uma fila pode ter responsável próprio
  (ex.: "Plano de saúde para conferir" com outra pessoa do Pessoal).
- No alto, o alerta **"N filas sem responsável"**, com atalho para cada uma.
- Só aparece como opção quem tem a permissão da fila (não dá para nomear
  responsável quem não consegue abrir a tela).
- Quem edita: só quem tem **Gerenciar usuários e permissões** (a mesma chave
  da tela de Usuários) ou **Gestão do sistema**. Os outros não veem a página.

Configurar por área, e não fila por fila, deixa a página com ~15 linhas em vez
de ~55. O "Quem atende" de Viagens passa a ler daqui.

## Alternativas comparadas

| | Como funciona | A favor | Contra |
|---|---|---|---|
| (a) Cada um esconde o que não é seu | Botão "não é comigo" em cada item da Caixa. | Barato, sem tela de gestão. | Ninguém vê fila órfã; quem esconde por engano perde a pendência. |
| (b) Página de responsáveis | Gestão nomeia quem cuida de cada área. | Uma regra clara, visível, auditável. | Precisa ser configurada no início. |
| **(c) Híbrido — recomendado** | (b) + bloco recolhido "Outras filas" com **Acompanhar**. | Responsável recebe; quem só tem acesso não perde a visão; fila sem dono continua aparecendo. | Um pouco mais de tela. |

## Como fica no código

- Cada `Fonte` ganha `tipo` (`pessoal` | `alcada` | `fila`) e, nas filas,
  `area`.
- `AmbientePendencias` ganha as **responsabilidades** da entidade (lidas uma
  vez) e as filas que a pessoa **acompanha**.
- Um **único filtro** no fim de `pendenciasPara`: fila com responsável que não
  é a pessoa (nem acompanhada) sai da lista principal e vai para a lista
  "outras". Como tudo lê daqui — contador, cartão, selos, `/api/painel/contadores`,
  lembrete, resumo, bot —, os números continuam batendo entre si.
- **Avisos de pedido novo** (e-mail, Telegram, sino em `avisarQuemPode…`) são
  outro caminho. Numa fase própria, o público deles passa a ser os
  responsáveis da área quando houver; sem responsável, segue como hoje.

### Dados (migração futura, só com autorização)

- `caixa_responsaveis` — entidade, área (ou chave da fila, para a exceção),
  pessoa, quem nomeou e quando.
- `caixa_acompanha` — pessoa e fila que ela quer manter na Caixa sem ser
  responsável.
- RLS por entidade **com leitura** (lição da tabela "deny-all" que grava e não
  lê), etiqueta LGPD nas colunas de pessoa, dicionário e ROPA regenerados.

## Fases

0. **Medição (só leitura)** — para cada login de uma entidade, quantas filas e
   itens a Caixa mostra hoje, e quantas são de equipe. Uma pessoa por vez, sem
   varredura em paralelo (já derrubou a API uma vez).
1. **Classificar as fontes** — `tipo` e `area` em cada uma. Nada muda na
   tela; os testes de unidade travam a classificação.
2. **Responsáveis + Caixa** — migração, página "Quem cuida de quê", o filtro,
   o bloco "Outras filas" e Acompanhar. Lembrete diário e resumo semanal já
   vêm juntos (mesma lista).
3. **Avisos de pedido novo** — e-mail, Telegram e sino dos eventos de fila
   passam a ir aos responsáveis.
4. **Manual e Novidades** — artigo em Gestão, menção na Caixa e nos artigos
   das áreas que tinham "quem é avisado".

## Decisões (Bruno, 15/12/2026)

1. **Escopo: Caixa e avisos.** A Caixa (contador, cartão, selos, lembrete
   diário, resumo semanal, bot) e os avisos de pedido novo (e-mail, Telegram,
   sino) passam a seguir os responsáveis. A Fase 3 faz parte da entrega.
2. **Fila sem responsável: todos com acesso**, como hoje, com o selo *sem
   responsável* e o alerta na página. Vale também para os avisos.
3. **Quem nomeia: a administração** (Gerenciar usuários e permissões ou Gestão
   do sistema). Coordenador de departamento não edita.
4. **Quem tem acesso e não é responsável: bloco recolhido** "Outras filas que
   você pode ver", fora do número e do lembrete, com **Acompanhar**.

### Consequências para os avisos

- O aviso de pedido novo de uma fila com responsável vai só aos responsáveis
  (e a quem acompanha a fila), pelos canais que cada um ligou em Meu perfil →
  Avisos. Quem só tem acesso deixa de receber.
- Em **Meu perfil → Avisos**, o evento continua oferecido a quem tem a
  permissão (pode virar responsável amanhã); a tela explica que o aviso chega
  só a quem cuida da fila ou a acompanha.
- Os avisos com destinatário próprio (resultado do seu pedido, sua tarefa, sua
  assinatura) não mudam.
- Antes da Fase 3, levantar cada chamada de `avisarQuemPode…` e ligar o evento
  à área dele; evento sem área fica como está.

## Implementação (15/12/2026)

- `src/lib/caixa-filas.ts` (puro): 24 áreas, cada uma com **um portão só**, igual ao
  das filas em `pendencias.ts` (o teste `tests/unidade/caixa-filas.spec.ts` confere
  lendo o fonte). Por isso férias, faltas e reembolsos do Pessoal, envio e
  recebimento da folha, pagamentos e tributos, anomalias e relatos viraram áreas
  separadas — área com portões misturados deixaria fila com responsável que não a vê.
- `atendimentos` fica **fora** (`FONTES_SEM_RESPONSAVEL`): uma fila só com dois
  públicos (geral e saúde, com sigilo). Para entrar, precisa virar duas fontes.
- Tabelas `plataforma_filas_responsaveis` (alvo `area:<id>` ou `fila:<chave>`) e
  `plataforma_filas_acompanhadas` (migração `20261215190843`).
- `pendenciasPara` devolve só as "minhas"; `pendenciasSeparadas` devolve também as
  "outras" (Caixa, contadores, lembrete, resumo e bot ficam iguais entre si).
  A marca "sem responsável" só aparece para quem pode nomear.
- Responsável desligado/inativado não conta (lido junto do usuário). Responsável que
  só perdeu a permissão: alerta na Saúde do sistema e no cartão; os avisos recuam para
  todos com acesso (`publicoDoAviso`), a Caixa não (não resolve permissões alheias a
  cada minuto).
- Avisos: campo `fila` no `Aviso` (`avisarQuemPode*`) e `soResponsaveis()` nos
  lembretes montados à mão (anomalias, cotação, recebimentos, preventivas).
  Coordenadores continuam recebendo pela equipe.
