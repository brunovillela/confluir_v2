# Avaliação de design e padronização — 10/12/2026

Pente fino da parte visual e da padronização de componentes do Confluir. Nada
foi alterado no código; este documento só aponta o que melhorar e propõe a
ordem.

**Alcance.** As contagens de código cobrem o sistema todo (painel, portal,
hotel, páginas públicas). A conferência visual no navegador cobriu **só o
painel**; portal do associado, área do hotel e páginas públicas (/filiar,
votação, congresso) não foram abertos e merecem uma passada própria.
Atualização de 15/12/2026: o portal ganhou o teste a 375 px em
`tests/e2e/celular.spec.ts` (Início, Carteirinha, Contribuição, Meu cadastro,
Hospedagem, Eventos, Votação, Atendimento e o primeiro acesso, quando
pendente). A conferência visual dele, no navegador, continua por fazer.

**Como foi feito**

- Varredura dos 1.604 arquivos `.tsx` (684 páginas) com scripts de contagem:
  componentes usados, classes repetidas, cores, tamanhos e padrões de tela.
- Telas reais no demo (porta 3222), em 1280 px e 375 px, nos temas claro e escuro.
  No formulário de Nova compra e na lista de Ordens, alturas, cantos e fundos dos
  campos foram medidos no navegador.
- Comparação com as regras do [DESIGN.md](../DESIGN.md), com a avaliação geral de
  03/10 ([avaliacao-sistema-2026-10-03.md](avaliacao-sistema-2026-10-03.md), itens
  U1–U15) e com as decisões já tomadas: visual HUD do painel, escala tipográfica
  reduzida, `GRADE_AREAS` e tema escuro "modelo F". Essas decisões não são
  questionadas aqui; o que se aponta é **aplicação desigual**.

Esforço: **P** = horas; **M** = 1–2 dias; **G** = vários dias.

**Situação (10/12/2026): Onda 1 feita.**

- **1.1** Cerca de 320 arquivos convertidos para os componentes `SelectNativo`, `Textarea` e `Input`: cerca de 570 selects, 64 caixas de texto e 125 campos de texto.
  - As constantes copiadas (`SELECT`, `SELECT_FILTRO`, `TEXTAREA`, `CAMPO`…) saíram.
  - Cada campo manteve só as classes de largura que já tinha (`max-w-52`, `truncate`, `flex-1`…). Selects sem largura ganharam `w-auto`, para não esticar na barra de filtros.
  - O `Textarea` passou a respeitar `rows`. Antes, o `field-sizing-content` ignorava o `rows` e encolhia a caixa.
  - Medido em Nova compra: todos os campos com 32 px, canto de 10 px e o mesmo fundo. O Tab mostra o anel laranja em todos.
- **1.2**
  - 25 botões Buscar/Limpar de formulários de filtro passaram de `sm` (28 px) para a altura padrão (32 px).
  - 136 `h-7` repetidos em botões `sm` foram removidos (sem efeito visual).
- **1.3** Novo `components/campo-busca.tsx` (lupa + `Input`, nunca menor que 12rem), usado nas 10 listas que montavam a busca à mão.
  - Funcionários no celular corrigido: os chips descem de linha.
- **Ficou de fora**
  - `filiados/atendimentos/page.tsx` (2 selects), que estava em edição por outra sessão.
  - O código Pix somente leitura do portal (`cobranca-pix.tsx`), que é um `<textarea>` de exibição.
  - Os campos grandes (48 px) de propósito da ficha pública `/filiar` e de `/ficha/[token]`.

**Situação (10/12/2026): Onda 2 feita.**

- **2.1 Situações**
  - 220 badges `variant="outline"` com a cor escrita à mão viraram a variante do tom (`success`, `warning`, `info`, `error`), com borda, fundo leve e texto.
  - Nos mapas de situação e nas condicionais (`COR_SITUACAO…`, `classe:` dos mapas), 186 cores ganharam o mesmo fundo leve, ficando iguais às variantes. Nisso, o `destructive` dos selos passou para os tokens de `error`.
  - O laranja deixou de marcar situação: "aberta" (faturas de cartão) e "em curso" (negociações) passaram a `info`; cartão ativo e inclusão (auditoria) passaram a `success`.
  - Na ciência do ponto, pendente passou a `warning`, aceita e concordou a `success`, contestada a `error`.
  - A pílula branca do Mapa de treinamentos e o "Falta reservar" de Viagens viraram `Badge`.
  - Os `<Alert>` não foram tocados; ficam para a 4.1.
- **2.2 Cores cruas**
  - 160 classes da paleta do Tailwind, em 37 arquivos (Congressos, Oposição, Compras, Receitas, Eventos…), viraram tokens. Os `dark:` delas saíram, porque o token já resolve o tema escuro.
  - Atribuições: a escala de percentual dos relatórios e o selo da matriz usam tokens.
  - Exceções que ficam como estão:
    - as cores por categoria de risco, que alimentam também o PDF;
    - as 8 cores de etiqueta de núcleo (paleta categórica escolhida pelo usuário);
    - `links/page.tsx` e `global-error.tsx`, que não carregam o CSS do sistema;
    - o botão da página de impressão do ofício.
  - PDFs: novo `lib/pdf/tema.ts` (`COR.texto`, `apoio`, `suave`, `linha`, `fundo`, `marca`, `sucesso`, `atencao`, `erro`…). São 354 cores em 37 documentos; as ~10 variações de cinza viraram 5 nomes. O preto e o branco puros ficaram (etiqueta e cédula).
- **2.3 Piso de texto**
  - Novo degrau `text-2xs` (11 px, linha de 16 px) no `@theme`.
  - 66 `text-[10px]`/`[11px]`/`[9px]`/`[0.65rem]`/`[0.6875rem]` passaram para ele.
  - Ficaram em 10 px só os três contadores redondos de 16 px (sino, pendências, portal) e a tecla de atalho da busca.

**Situação (10/12/2026): Onda 3 em parte.** As regras novas estão no DESIGN.md, em "Estrutura das páginas".

- **3.1 feito em parte.**
  - Novo `components/cabecalho-pagina.tsx`, aplicado nos 128 cabeçalhos com a forma padrão (`<div>` + h1 + descrição).
  - 43 descrições em `text-sm` ou `mt-2` logo abaixo do h1 passaram a `text-xs`.
  - Pendências fechadas em 10/12/2026: dos 381 h1 do painel fora do `CabecalhoPagina`, 368 já tinham exatamente a classe padrão (os outros só somam `text-balance`, `truncate` ou o `flex` do selo). Destoavam:
    - o h1 de "Comparação de acordos", em `text-xl`, que passou ao padrão;
    - 14 descrições em `text-sm`, que passaram a `text-xs`.
  - Ficaram de propósito:
    - os cabeçalhos só de impressão dos relatórios;
    - a tela "sem acesso" (centralizada);
    - a sala do congresso, que vai para o telão.
  - Não houve troca em massa para o componente: o visual já é igual, e trocar 368 blocos não muda nada na tela.
- **3.2 feito.**
  - A tabela da avaliação estava desatualizada: o `AbasLink` já era segmentado desde 01/12. Por isso ficou um desenho só, o segmento.
  - Novo `components/alternador.tsx`, com `tamanho="sm"` para barras de botões. `AbasLink` e `AbasVisao` passaram a usá-lo.
  - Passaram a ele: os 7 seletores de ano do Pessoal, Extrato/Lista das Ordens, Período em Aquisição, as áreas da Diretoria, Individual/Em massa em Nova filiação e a origem em Novo RPA.
  - **Ficaram como estão:**
    - os filtros compactos (`text-xs`) dentro de tabelas e formulários: controle de receitas, tarefas, ofício, saúde dos cadastros, envio de contribuições;
    - o de liberações da Diretoria, que é por botão (estado no cliente);
    - o da Agenda, compacto, dentro da barra do calendário;
    - a cédula da votação.
- **3.3 feito em parte.**
  - 241 caixas feitas à mão (`div`/`li`/`section`/`label` com borda e enchimento), em 152 arquivos, passaram do canto de 8 px ao de 10 px, o dos cartões.
  - Pendências (10/12/2026):
    - **Enchimento das caixas, feito.** A contagem mostrou um padrão: `p-3` (292) é a caixa normal, `p-2` é o item compacto e `p-4` a zona solta. Os 22 `p-2.5` passaram a `p-3`, e a regra está no DESIGN.md.
    - **`gap` nos `Card`, feito.** `gap-4`, `gap-3` e `gap-2` seguem a densidade do conteúdo. Os 19 `gap-5` passaram a `gap-4`, e a regra está no DESIGN.md.
    - **Unificação dos indicadores, feita nos hubs.**
      - O `TileIndicador` virou o indicador do sistema: ganhou `tom` (atenção/erro), `icone`, `moldura="caixa"`, aceita número (formatado em pt-BR) e veio com a grade única `GRADE_INDICADORES`.
      - Migraram os hubs de Financeiro, Hospedagem, Veículos, Espaços, Jurídico e Saúde. Os cartões de número eram feitos à mão em cada um, com 3 desenhos diferentes. Aquisição já usava o componente e passou à grade única.
      - **Ficaram:**
        - Filiados, que tem alterações de outra frente em andamento;
        - as filas do dia do Financeiro, que são uma lista de filas com contagem e não um indicador;
        - o `KpiHud` do Painel, que é identidade à parte;
      - As cerca de 35 funções locais de número (`Indicador`, `Numero`, `CardResumo`, `Tile`, `Contador`…) das telas internas também trocaram pelo `TileIndicador` (ganhou `tom="sucesso"`). Ficou só a célula de número da carga de trabalho (Tarefas), que não é indicador; o `Kpi` do painel de Saúde continua como embrulho clicável (filtro) em volta do `TileIndicador`.
- **3.4 feito.**
  - O `EstadoVazio` do portal passou a `components/estado-vazio.tsx`, com ícone opcional e a frase como filho. O caminho antigo reexporta.
  - 140 parágrafos "Nenhum…/Sem…" centralizados, em 123 arquivos, passaram a usá-lo. `py-6`/`py-8`/`py-10` viraram um só; os `py-4`/`py-2` de espaço apertado ficaram.
  - Os vazios dentro de `TableCell` e o `SemRegistros` do Pessoal ficaram.
- **3.5 feito em parte.**
  - Tabela mais larga que a tela: a borda do lado com mais colunas esmaece. É CSS ligado à rolagem, para todas as `Table`, e não aparece quando a tabela cabe.
  - Pendências (10/12/2026):
    - **Tabelas cruas, feito.** Das 40 `<table>` cruas em 36 arquivos, 31 viraram `Table`, com `whitespace-normal` nas células de texto livre. Ficaram 9, com o motivo anotado no código:
      - calendários (tarefas, agenda de veículos);
      - comparação lado a lado do mesclar;
      - quadro empresa × competência;
      - demonstrativo do RPA;
      - grade de horários da jornada;
      - importação de congressos com cabeçalho fixo;
      - tabelas de dados dos gráficos.
    - O `align-top` em `TableRow` não fazia efeito, porque o `TableCell` fixa `align-middle`. Passou a `[&>td]:align-top` em todas as linhas que o usavam.
    - **Listas em cartões no celular, feito.**
      - `<Table cartoesNoCelular>` (opção do `Table`; o padrão não muda): abaixo de 640 px cada linha vira um bloco, com título e rótulo da coluna.
      - Aplicado às 5 listas da avaliação: filiados, funcionários, ordens (visão lista), solicitações de viagem e agendamentos de veículo (2 tabelas).
      - O teste de celular passou a abrir essas listas e falha se uma lista em cartões rolar de lado ou mostrar o cabeçalho. Foi esse teste que achou a descrição da ordem, que não encolhia.

**Situação (10/12/2026): Onda 4 em parte.** As regras estão no DESIGN.md, em "Retorno ao usuário e acabamento".

- **4.1 feito.**
  - A regra Alert/Toast/Faixa foi escrita.
  - As mensagens só de texto feitas à mão viraram `Alert`: linha removida (Linhas), funcionário e vínculo excluídos (Funcionários) e área negada (Hotel).
  - A contagem da avaliação (43) somava caixas que são zonas com conteúdo: exclusão com formulário, resultado de importação, cancelamento da compra, reserva. Essas ficam tingidas, como manda a regra.
  - As faixas do portal e do hotel também ficam.
  - Os "avisos com ação" (mensagem e botões: nota a receber em `compras/[id]`, envio do RH no controle de receitas, falta de dados bancários no lote de reembolsos) ficam tingidos, e a regra foi escrita. Pendência fechada em 10/12/2026:
    - As 33 caixas tingidas restantes foram lidas: 30 são zona com conteúdo, aviso com ação ou faixa de sistema e ficam. Viraram `Alert` a mensagem de consulta do hotel e dois `Alert` que refaziam a cor à mão.
    - Achado maior: 308 `Alert` (em 211 arquivos) pintavam a cor por `className` (`border-success/40 text-success-fg`), sem o fundo da variante. Todos passaram a `variant="success" | "warning" | "info"`.
    - O lint ganhou a regra contra cor de `Alert` por `className`.
- **4.2 feito.**
  - 15 `confirm()` passaram a `confirmarEnvio`/`confirmar`, em 11 arquivos.
  - Os 4 `alert()` de "informe o motivo" passaram a `ErroNoCampo`, junto do campo.
  - O `prompt()`/`alert()` do link do editor de ofício virou uma janela própria, com o erro junto do campo e a seleção preservada (10/12/2026).
- **4.3 feito para os botões.**
  - O `Button` ganhou `dica`: o `Tooltip` aparece no mouse e no foco. No botão só com ícone, a dica vira também o `aria-label`.
  - 79 `title` de `Button`, em 60 arquivos, passaram a `dica`.
  - Os `title` de outros elementos ficaram, porque são em boa parte texto truncado.
- **4.4 feito (10/12/2026).**
  - Os 90 `<button>` crus de `src/app` e `src/components` foram lidos um a um.
  - Viraram `Button` os que parecem botão: 44, entre links de texto (`variant="link"`), X de remover (`ghost`/`icon-xs`), setas do carrossel, o ícone "Pergunte à IA" e a câmera do avatar.
  - Os demais ficaram crus, com o motivo anotado (`eslint-disable … -- motivo`): opção de lista, célula de calendário, ponto de carrossel, segmento de alternador próprio, cartão inteiro clicável e cabeçalho de coluna ordenável.
  - O lint ganhou a regra contra `<button>` cru.
- **4.5 feito.**
  - Novos `EsqueletoFicha` e `EsqueletoFormulario`, ao lado de `EsqueletoHub` e `EsqueletoLista`.
  - 166 `loading.tsx` novos nos módulos Pessoal, Institucional, Financeiro, Representação, Gestão e Espaços:
    - 92 de ficha, nas pastas `[id]`;
    - 34 de formulário, em novo/editar;
    - 39 de lista, em páginas com tabela cujo esqueleto herdado não era de lista;
    - a raiz de Gestão (hub) e a de Espaços (lista).
  - Em Gestão, as subpáginas sem esqueleto (auditoria, controle de acesso, linha do tempo) ganharam o de lista, para não herdar o do hub.
  - Pendência fechada em 10/12/2026: as 10 páginas de Institucional e Oposição que herdavam o esqueleto do hub ganharam o de lista ou de formulário. As 3 que são hubs de fato (Linhas, Organização, Viagens) ficaram com o do hub.
- **4.6 feito.**
  - A regra de tamanhos de ícone foi escrita.
  - O `⚠` da classificação da CAT virou `TriangleAlert`, e o texto de Abastecimentos que citava o `⚠` foi corrigido.
  - O "📱 Compartilhar meu número" fica: é o rótulo do botão do Telegram.

---

## O que já está bom e não precisa mexer

- **Título de página**: 512 páginas usam exatamente o mesmo `h1`
  (`text-2xl font-semibold tracking-tight`).
- **Botão de voltar**: 415 de 432 são `Button ghost sm` com seta.
- **Datas e dinheiro**: `formatarData`/`formatarDataHora` (1.500 usos) e
  `formatarMoeda` (555) dominam. Restam só 23 `toLocaleString(... currency)` e
  12 `toLocaleDateString` soltos.
- **Confirmações**: 261 usos do diálogo do sistema (`confirmarEnvio`/`confirmar`).
  O `confirm()` do navegador sumiu quase todo.
- **Hubs de módulo**: `CartaoArea` + `GRADE_AREAS` em todos os hubs conferidos
  (Pessoal, Financeiro, Filiados, Aquisição, Comunicação, Veículos, Gestão,
  Institucional, Jurídico, Saúde, Patrimônio, Hospedagem, Ferramentas,
  Representação). Eventos e Cessão de espaços abrem direto numa lista.
- **Celular**: nenhuma das 20 telas do painel medidas a 375 px (hubs, listas,
  fichas, formulários) tem conteúdo cortado ou empurrando a página para o lado.
  As tabelas largas rolam dentro da própria caixa; ver 3.5 sobre a leitura.
- **Paginação**: o componente `Paginacao` é usado em 69 listas.

---

## Onda 1 — Formulários: campos com três aparências diferentes (maior impacto visível)

### 1.1 Selects, textos longos e campos de texto não combinam entre si

**O que se vê.** No formulário de **Nova compra**, medido no tema escuro:

| Campo | Altura | Canto | Fundo no escuro | Sombra |
|---|---|---|---|---|
| Quantidade, Unidade, Data (`Input`) | 32 px | 10 px | navy translúcido (mais claro) | não |
| Tipo, Departamento, Centro de custo (`<select>` com a constante `SELECT`) | 36 px | 8 px | `#040a19` (o fundo da página) | sim |
| Produto, Observações (`<textarea>` cru) | — | 8 px | `#040a19` | sim |

Na mesma linha, os campos de texto ficam mais claros e mais baixos que os
selects ao lado. Na lista de **Ordens de pagamento**, a busca e os selects dos
filtros têm 36 px com canto de 8 px, o botão Buscar tem 32 px e os botões do
topo têm 28 px e 32 px.

**Sem indicação de foco.** Medido navegando com Tab no mesmo formulário: ao
chegar em Produto, Observações ou Tipo (`<select>`/`<textarea>` com a classe
copiada), **nada muda na tela**. A classe traz `outline-none`, e borda e
sombra ficam idênticas às dos campos sem foco. Quem usa teclado não sabe onde
está. Os componentes `Input`/`SelectNativo`/`Textarea` mostram o anel laranja.
É uma falha de acessibilidade que vale para os ~579 selects e 66 textareas
crus.

**Causa.** Há componentes padrão (`Input`, `SelectNativo` e `Textarea`, todos com
32 px e canto de 10 px), mas a maior parte do código usa classes copiadas:

- **579 `<select>` crus**. **182 arquivos** declaram a sua própria
  `const SELECT`, 238 alguma `SELECT_*` (`SELECT_FILTRO`…), e 263 contando
  também `CAMPO`/`FILTRO`. Há pelo menos 8 variações do texto da classe: com e
  sem `truncate`, `max-w-52` ou `max-w-56`, com e sem `color-scheme`.
- Contra isso, `<SelectNativo>` aparece em **178** usos.
- **66 `<textarea>` crus** em 47 arquivos, contra 216 `<Textarea>`.
- **Cerca de 135 `<input>` crus** em 83 arquivos (a contagem pode incluir
  alguns de cor ou data). Exemplo: os campos de endereço da sede em
  `institucional/organizacao/organizacao-forms.tsx` (linhas 233–249).
- **Crescimento**: a avaliação de 03/10 (U5) apontou a constante `SELECT`
  copiada **168 vezes**. A U5 foi resolvida pelo lado da confirmação e do erro
  por campo, mas a parte do select ficou de fora: hoje são **182** arquivos com
  `const SELECT`, e as cópias seguem crescendo porque nada impede uma nova.

**Padrão proposto.** Todo campo de formulário passa a ser `Input`, `SelectNativo`
ou `Textarea`: 32 px no mouse, 44 px no toque, canto de 10 px e o mesmo fundo e o
mesmo foco. A troca é mecânica: `<select className={SELECT}>` vira
`<SelectNativo>`, e as constantes locais são apagadas. Para não voltar a crescer,
vale uma regra de lint que barre `<select>`, `<textarea>` e `<input type="text">`
crus fora de `components/ui`.

**Esforço:** M (script de conversão + revisão visual por módulo).

### 1.2 Altura de botões e campos na mesma barra

- `Button size="sm"` (28 px) tem **2.043** usos, e `default` (32 px) tem 1.145.
  Mais de 200 botões forçam altura à mão (`h-7`, `h-8`, `h-9`, `h-11`, `h-12`,
  `h-14`). Só `sm` + `h-7` são 144 casos, que repetem o que o tamanho já faz.
- Em barra de busca ou filtro, um campo de 32/36 px ao lado de um botão de 28 px
  fica desalinhado (Ordens, Funcionários e outras).

**Padrão.** Campo e botão na mesma linha têm a mesma altura: em formulário e
barra de filtros, usar `Button` sem `size`, com 32 px igual ao campo. Deixar `sm`
para ações dentro de tabelas, cartões e listas. Remover as alturas forçadas.

**Esforço:** P–M.

### 1.3 Barra de busca e filtros sem componente comum

- Há 31 formulários de busca (`method="GET"`), cada um montado à mão, e 22 lupas
  posicionadas à mão.
- **Defeito visto no celular** em **Pessoal › Funcionários**
  (`pessoal/funcionarios/page.tsx:172`): o campo de busca encolhe até sobrar só
  a lupa, porque divide a linha com os chips Ativos/Desligados/Todos.
- Existe um `FiltrosLista` (6 usos), mas as outras listas fazem do seu jeito.

**Padrão.** Um componente `BarraBusca`, com campo e botão Buscar na mesma altura.
No celular o campo ocupa a linha inteira e os chips descem; ao lado, um espaço
para filtros e ações. Adotar primeiro nas listas principais: filiados,
funcionários, ordens, fornecedores, empregadores, CAT e processos.

**Esforço:** M.

---

## Onda 2 — Cores de situação e uso da paleta

### 2.1 Um mesmo status aparece com cores e formatos diferentes

- O `Badge` tem as variantes `success`, `warning`, `info` e `error` (borda +
  fundo leve + texto). Mesmo assim, **226 badges** usam `variant="outline"` com a
  cor escrita à mão (borda + texto, **sem** fundo). Os mais comuns são
  `border-success/40 text-success-fg` (54) e `border-warning/40 text-warning-fg`
  (27+8). Resultado: "Pago" ou "Aprovado" sai com fundo verde numa tela e sem
  fundo em outra.
- **151 badges** usam a variante `default`, que é **laranja cheio**. A regra de
  marca reserva o laranja para ação e destaque; em status, ele compete com o
  botão principal.
- Pelo menos **16 arquivos** têm o seu próprio mapa de cor por situação
  (`COR_SITUACAO…`, `TOM_STATUS…`). Exemplos: `financeiro/situacao-badge.tsx`,
  `financeiro/ordens/[id]/page.tsx`, `institucional/deliberacoes/selos.tsx`,
  `representacao/votacoes/navegacao.tsx` (`COR_SITUACAO_RODADA`),
  `congressos/logistica-componentes.tsx` e `portal/oposicao/situacao-portal.ts`.
- Há 17 pílulas feitas à mão (`rounded-full px-2 text-xs`) em vez de `Badge`,
  como em `pessoal/atribuicoes/*` e `institucional/viagens/[id]`.

**Padrão.** Um vocabulário único de situação, num componente
`<SituacaoBadge tom="…">`:

| Tom | Quando | Variante |
|---|---|---|
| aguardando | precisa de alguém agir (em autorização, a avaliar, pendente) | `warning` |
| em andamento | correndo normalmente (em atendimento, processando, agendado) | `info` |
| concluído | terminou bem (pago, aprovado, assinado, vigente) | `success` |
| problema | recusado, vencido, cancelado com erro, estornado | `error` |
| neutro | rascunho, arquivado, encerrado sem efeito | `secondary` |

Laranja (`default`) fica só para contagens e destaques ("Novo", número de
pendências). Os mapas locais passam a apontar para esses tons.

**Esforço:** M.

### 2.2 Cores cruas fora dos tokens (contra a regra de ouro do DESIGN.md)

- **165 classes da paleta do Tailwind** (`text-emerald-700`, `bg-red-50`,
  `text-amber-600`…) em 39 arquivos, e **143 ajustes `dark:`** feitos à mão.
  Mais de 60 delas estão em **Congressos**: `representacao/congressos/[id]/page.tsx`
  (14), `logistica-componentes.tsx` (12), `congresso/eu/[token]/page.tsx` (10),
  `congressos/[id]/regimento/page.tsx` (10), `mocoes-componentes.tsx` (9) e
  `assinar-mocao.tsx` (8). Os tokens `text-success-fg`, `bg-warning/10` etc. já
  resolvem o claro e o escuro sozinhos.
- **Hexadecimais na interface**: 31 em 10 arquivos.
  - A maior parte está em `pessoal/atribuicoes/*` (relatórios, matriz, GHE,
    atividades): a escala de percentual (verde/amarelo/vermelho em `pctCor`) e as
    cores por categoria de risco (`COR_CATEGORIA`, pílulas brancas de 10 px
    sobre a cor). Deveriam virar tokens (`--risco-…`, ou `success`/`warning`/
    `error` na escala), para acompanhar o tema escuro e o contraste.
  - Os outros: `global-error.tsx`, `links/page.tsx` e
    `congressos/formularios.tsx`.
- **PDFs**: são 375 hexadecimais em `lib/pdf/*` e nas páginas de impressão. Isso
  é aceitável, porque PDF não lê os tokens. O problema é que os 40+ documentos de
  `lib/pdf` repetem cada um a sua gama de cinzas (`#111827`, `#444444`,
  `#4b5563`, `#d1d5db`, `#dddddd`…); não há um arquivo de cores comum
  importado por eles. Um `lib/pdf/tema.ts` com 6–8 cores
  (texto, apoio, linha, fundo de cabeçalho, sucesso, atenção, erro e o laranja da
  marca) deixa ofício, extrato, RPA, aviso de férias, ordem de compra e os demais
  com a mesma cara.

**Esforço:** M para Congressos e riscos; M para o tema dos PDFs.

### 2.3 Textos menores que o piso da escala

- **77 tamanhos arbitrários** (`text-[10px]`, `text-[11px]`, `text-[0.6875rem]`…)
  em 56 arquivos. Exemplos: `pessoal/ferias/distribuicao-mensal.tsx`,
  `saude/indicadores/painel-saude.tsx`, `veiculos/agenda/page.tsx`,
  `components/gantt.tsx` e `votacoes/fontes/[id]/page.tsx`.
- 10 px fica abaixo do legível para boa parte do público (diretores, conferência
  em celular).

**Padrão.** Criar um degrau oficial `text-2xs` (11 px, o mesmo do `.hud-rotulo`)
para rótulos de gráfico, calendário e Gantt, e eliminar o 10 px. Fora desses
três casos, o mínimo é `text-xs` (12 px).

**Esforço:** P.

---

## Onda 3 — Estrutura das páginas

### 3.1 Cabeçalho de página montado à mão em cada tela

- O `h1` é consistente (512), mas há **28 variações** em volta dele: `mt-6`,
  `text-xl`, `text-lg`, `text-base`, com ícone, com selo.
- O subtítulo logo abaixo tem **24 variações**: `text-xs` (299, o padrão
  decidido em 28/07), `text-sm` (63), além de `max-w-2xl`/`max-w-3xl` e `mt-2`.
  Os 63 em `text-sm` sobraram da troca de 28/07.
- O **portal** já tem `CabecalhoPagina`; o painel não.

**Padrão.** Um `<CabecalhoPagina titulo descricao voltar acoes selo>` no painel,
com o mesmo espaçamento do título ao subtítulo e dele às ações. Também evita que
os botões de ação fiquem em lugares diferentes: hoje às vezes à direita do
título, às vezes embaixo.

**Esforço:** M (aplicação gradual; as páginas novas já nascem com ele).

### 3.2 Cinco aparências de aba

| Estilo | Onde |
|---|---|
| Sublinhado (`AbasLink`) | 14 telas: Pessoal (atestados, férias, ponto…) e Trilhas de auditoria |
| Segmentado em pílula (`bg-muted p-1`) | Diretoria; Extrato/Lista em Ordens; Nova filiação; Novo RPA; páginas do funcionário em atestados, contracheques, diárias, faltas e ponto; análise do ponto |
| HUD (`.hud-abas`) | Painel |
| `Tabs` do shadcn | 3 arquivos |
| Chips feitos com `Button` | Ativos/Desligados/Todos (Funcionários) e outros filtros |

**Padrão.** Dois componentes, com regra de uso no DESIGN.md:

- **Abas** (sublinhado): trocam de **seção** da mesma coisa.
- **Alternador** (segmentado): troca o **modo de ver** os mesmos dados
  (Extrato/Lista, Individual/Em massa) ou um filtro de poucas opções.

O painel HUD fica como está, por ser decisão de identidade.

**Esforço:** M.

### 3.3 Cartões e "caixas" sem regra

- 1.551 `Card`, e ao lado **597 caixas feitas à mão**
  (`rounded-md|lg border p-2..6`) em 327 arquivos, com canto de 8 px numas e de
  10 px noutras, e enchimento variando de 8 a 24 px.
- Dentro dos `Card`, o espaçamento do conteúdo tem **44 variações**: `gap-4`
  (245), `gap-3` (177), `gap-2` (91), `gap-1`, `gap-5`, `gap-6`, `pt-6`…
- Os números de destaque ("Vencidas R$ 79.909,71", "Vencem hoje") são montados
  à mão em pelo menos 55 arquivos. Existem 3 componentes para isso (`KpiHud`,
  `TileIndicador` e `Indicador`), e cada módulo usa um.

**Padrão.**

- Um componente `Bloco` (ou variante de `Card`) para a "caixa dentro do
  cartão": canto 10 px (`rounded-lg`), enchimento 12 px e borda padrão.
- Espaçamento interno: `gap-4` entre campos de formulário e `gap-3` entre itens
  de lista.
- Um único `Indicador` para os números de destaque, com rótulo, valor,
  complemento, tom (normal/atenção/erro) e link opcional.

**Esforço:** M–G (o mais trabalhoso; fazer por módulo).

### 3.4 Estados vazios

- **28 variações** de "Nenhum…/Sem…": texto simples (215), centralizado com
  `py-6` (42), `py-4` (17), `py-8` (11), `py-10`…
- O portal tem `EstadoVazio`; o painel não.

**Padrão.** `<EstadoVazio icone titulo descricao acao>` no painel, em dois
tamanhos: dentro de cartão e página inteira. Quando houver ação ("Cadastrar o
primeiro…"), ela aparece no próprio vazio.

**Esforço:** P–M.

### 3.5 Tabelas

- 43 `<table>` cruas em 38 arquivos não usam o componente `Table`, então ficam
  sem o texto de 13 px, o hover e as bordas padrão. Exemplos:
  `pessoal/plano-saude/fatura/page.tsx` (3), `plano-saude/[id]`,
  `ponto/fora-do-expediente`, `components/avaliacoes-indicadores.tsx`,
  `compras/notas-a-receber`.
- **No celular**, as tabelas largas rolam para o lado. Em Funcionários, por
  exemplo, só cabem Nome e Cargo, e o resto fica fora da tela sem pista de que
  existe. Não é estouro, mas a leitura é ruim nas listas mais usadas no
  celular.

**Padrão.** Usar sempre `Table`. Para as 5–6 listas mais acessadas no celular
(filiados, funcionários, ordens, viagens, agendamentos de veículo), mostrar
abaixo de 640 px uma lista em cartões (nome + 2 dados + situação). Nas demais,
uma sombra na borda direita indicando que há mais colunas.

**Esforço:** P para as tabelas cruas; M para as listas em cartões.

---

## Onda 4 — Retorno ao usuário e detalhes de acabamento

### 4.1 Como o sistema avisa que deu certo

- O padrão é o `Alert` vindo de `?salvo=1`. Ao lado dele, há **54 toasts**
  (`sonner`) em 23 arquivos: Congressos, edição de marcações do ponto,
  certificados e contas de função.
- **43 caixas de aviso feitas à mão** (`border-warning/40 bg-warning/10…`) em 36
  arquivos, em vez de `Alert`. Exemplos: `compras/[id]/page.tsx` (3),
  `filiados/saude-cadastros.tsx` (3), `pessoal/funcionarios/page.tsx` (2) e as
  faixas do topo do portal e do hotel.

**Padrão.** Documentar quando usar cada um:

- **Alert** no topo, para o resultado de um envio que recarrega a página.
- **Toast** para ação que não sai da tela: marcar, copiar, alternar.
- **Faixa** para avisos permanentes de sistema: fora do horário, ver como, modo
  de teste.

Trocar as caixas manuais por `Alert`.

**Esforço:** P.

### 4.2 Sobras de `confirm()` e `alert()` do navegador

- 16 `confirm()` crus. Exemplos: `filiados/receitas/controle/link-rh.tsx` (3),
  `oposicao/gestao-forms.tsx` (2), `votacoes/rodadas/[id]/aviso-aptos.tsx` (2),
  `compras/[id]/cancelamento-compra.tsx` e `ferramentas/filtros-salvos.tsx`.
- 4 `alert()`: `compras/avaliacoes/avaliacao-ordem-form.tsx` ("Informe o motivo
  da devolução"), `coordenador/decisao-pedido.tsx`,
  `perfil/despesas-caixa/formularios.tsx` e
  `veiculos/agendamentos/agendamento-forms.tsx`.

**Padrão.** `confirmar()` no lugar do `confirm()`, e erro junto do campo
(`ErroNoCampo`) no lugar do `alert()`.

**Esforço:** P.

### 4.3 Dicas ao passar o mouse

- **125 atributos `title=`** em 88 arquivos, contra 4 `Tooltip`. O `title` não
  aparece no toque nem no teclado e demora a surgir.

**Padrão.** Botão só com ícone leva `Tooltip` + `aria-label`. O `title` fica só
para texto truncado.

**Esforço:** P–M.

### 4.4 Botões e controles feitos à mão

- **93 `<button>` crus** em 57 arquivos. Exemplos:
  `saude/indicadores/painel-saude.tsx` (9), `ferramentas/agenda/calendario.tsx`
  (5), `congressos/formularios.tsx` (4) e `duplicidades/mesclar/mesclar-form.tsx`
  (3).
- Parte é legítima (pontos do carrossel, células de calendário). O resto deveria
  ser `Button` com a variante certa, para ganhar foco, estado desabilitado e área
  de toque de 44 px.

**Esforço:** P.

### 4.5 Carregamento

- O painel tem 46 `loading.tsx`. Os módulos menores (Comunicação, Ferramentas,
  Filiados) já têm esqueleto por lista. Nos grandes, porém, o esqueleto da raiz
  vale para todas as páginas internas:
  - **Pessoal**: 124 páginas, 2 esqueletos;
  - **Institucional**: 50 páginas, 1 (`EsqueletoHub`, a grade de cartões);
  - **Financeiro**: 30 páginas, 2;
  - **Representação**: só o `EsqueletoHub`.

  Ao abrir uma ficha ou lista nesses módulos, o que aparece enquanto carrega é o
  desenho do hub, que não tem nada a ver com a tela que vem depois.
- **Gestão** (16 páginas) e **Cessão de espaços** (7) não têm esqueleto
  nenhum.
- Esse ponto é parte da U13 da avaliação de 03/10 ("esqueleto de detalhe
  diferente do de hub"), que ficou em aberto nos módulos grandes.

**Padrão.** Três esqueletos prontos (`EsqueletoLista`, `EsqueletoFicha`,
`EsqueletoFormulario`), colocados nas pastas de lista e de detalhe dos módulos
grandes.

**Esforço:** M.

### 4.6 Ícones e símbolos

- Tamanhos de ícone razoavelmente coerentes: `size-4` (540), `size-3.5` (268),
  `size-5` (151) e `size-3` (103). Falta só a regra escrita:
  - 4 em botão e texto normal;
  - 3.5 em texto pequeno e badges;
  - 5 em título de cartão;
  - 6 nos hubs.
- Emojis e símbolos em 9 arquivos (`⚠`, `📱`, `↔`): `compras/contratos/[id]`,
  `saude/cat/classificacao-cat.tsx`, `veiculos/abastecimentos`,
  `votar/entrar-form.tsx` e outros. Trocar `⚠` e `📱` por ícones do lucide, para
  manter o mesmo traço e a mesma cor do resto.

**Esforço:** P.

---

## Onda 5 — Manter o padrão (para não regredir de novo)

**Situação (10/12/2026): Onda 5 feita.** O DESIGN.md tem a seção "Componentes do sistema", com a guarda no lint e o teste de celular.

- **5.1 feito.**
  - A ordem do hub foi corrigida: alertas logo depois do cabeçalho, antes das áreas.
  - Uma tabela "Para… / Use / Onde" lista os 14 componentes do sistema, com as classes HUD.
- **5.2 feito.**
  - O `/style-guide` ganhou `AbasLink`, `CampoArquivo`, confirmação, `ErroNoCampo`, `Paginacao`, `TileIndicador` e `KpiHud`.
  - Na onda 4 já tinham entrado a `dica` e os esqueletos. `CabecalhoPagina`, `Alternador`, `EstadoVazio` e `SelectNativo` já estavam.
  - `SituacaoBadge`, `BarraBusca`, `Indicador` e `Bloco` não viraram componentes: as ondas 2 e 3 resolveram com as variantes do `Badge`, o `Input` com ícone, o `TileIndicador` e o `Card`.
- **5.3 feito, como aviso.**
  - `REGRAS_DESIGN` no `eslint.config.mjs` cobre:
    - `select`, `textarea`, `table` e `input` de texto crus;
    - paleta crua e texto abaixo de 11 px;
    - `confirm`/`alert`;
    - `Badge` outline com cor de situação;
    - `title` em `Button`.
  - Na primeira passada, fora as tabelas, o lint apontou 20 casos:
    - 6 `title` em `Button` viraram `dica`;
    - 2 verdes crus do e-mail (Gestão) viraram `text-success-fg`;
    - 9 exceções ganharam o porquê no comentário (contadores de 16 px, tecla de atalho, código Pix, caixas de dígito, impressão do ofício, `alert` do editor de ofício);
    - 3 ficaram (2 `select` em Atendimentos e 1 `title` em Cadastros pendentes), em arquivos que outra frente está editando. Em 10/12/2026 o lint do projeto inteiro só acusa esses 3; as 62 exceções têm o motivo anotado.
  - Restam 41 avisos de `<table>` crua em telas antigas, a trocar quando cada tela for mexida.
- **5.4 feito.**
  - `tests/e2e/celular.spec.ts` abre 20 telas a 375 px e falha se a página rolar de lado ou se um elemento passar da borda fora de um contêiner que rola. As 20 passam.
  - Controle: um elemento de 600 px posto na página é acusado.

Os selects copiados, apontados em 03/10 (168 cópias), passaram para 182 mesmo
com o `SelectNativo` pronto. Sem guarda, o padrão volta a se desfazer.

1. **DESIGN.md desatualizado.**
   - Diz (linhas 66–70) que no hub os alertas vêm **depois** dos indicadores,
     mas a decisão de 26/11 é alertas **antes** da grade de áreas, como já está
     em Pessoal e Veículos.
   - Não menciona `CampoArquivo`, `SelectNativo`, `AbasLink`, `confirmarEnvio`,
     `ErroNoCampo`, `Paginacao` (só citada), `KpiHud`/`TileIndicador` nem as
     classes HUD.
2. **/style-guide incompleto.** Dos componentes acima, só o `SelectNativo`
   aparece lá. Acrescentar a mostra de cada um nos dois temas e os componentes
   novos propostos (`CabecalhoPagina`, `EstadoVazio`, `SituacaoBadge`,
   `BarraBusca`, `Indicador`, `Bloco`).
3. **Regras de lint** (ESLint `no-restricted-syntax` / `no-restricted-imports`),
   que avisam no editor e no build:
   - `<select>`, `<textarea>`, `<table>` e `<input type="text">` crus fora de
     `components/ui`;
   - classes da paleta crua (`text-emerald-…`, `bg-red-…`) e `text-[10px]`;
   - `confirm(` e `alert(`;
   - `Badge variant="outline"` com cor de status.
4. **Checagem de celular automática**: o script usado nesta avaliação (mede o
   que passa da borda a 375 px) pode rodar nos testes de ponta a ponta das
   15–20 telas principais.

**Esforço:** P–M. É o que mais protege o investimento das outras ondas.

---

## Ordem sugerida

| Onda | O quê | Por quê primeiro | Esforço |
|---|---|---|---|
| 1 | Campos de formulário iguais; altura de botões; barra de busca | É o que mais se vê, em quase toda tela, e a troca é mecânica | M |
| 5 | DESIGN.md, style-guide e lint | Feito logo depois da 1, impede a regressão | P–M |
| 2 | Situações (badges); cores cruas de Congressos; tema dos PDFs; piso de 11 px | Coerência de significado: a mesma cor quer dizer a mesma coisa | M |
| 3 | Cabeçalho, abas, blocos, indicadores, vazios, tabelas | Estrutura: as telas passam a "parecer do mesmo sistema" | M–G |
| 4 | Avisos, `confirm`/`alert`, dicas, botões crus, esqueletos, ícones | Acabamento | P–M |

## Anexo — números da varredura

| Medida | Valor |
|---|---|
| Arquivos `.tsx` / páginas | 1.604 / 684 |
| `<select>` cru / `SelectNativo` | 579 / 178 |
| Arquivos com `const SELECT` copiada | 182 (eram 168 em 03/10); 263 com variantes |
| Campos crus sem indicação de foco | selects e textareas com a classe copiada |
| `<textarea>` cru / `Textarea` | 66 / 216 |
| `<input>` de texto cru / `Input` | 135 / 1.567 |
| `<button>` cru | 93 em 57 arquivos |
| `<table>` crua | 43 em 38 arquivos |
| `Badge` outline com cor à mão / variante de status | 226 / 178 |
| `Badge` laranja (`default`) | 151 |
| Classes da paleta crua do Tailwind / ajustes `dark:` | 165 / 143 |
| Hex na interface / em PDFs e impressão | 31 / 375 |
| Tamanhos de texto arbitrários | 77 em 56 arquivos |
| Variações de `h1` / de subtítulo | 28 / 24 |
| Caixas feitas à mão / `Card` | 597 / 1.551 |
| Variações de espaçamento no `CardContent` | 44 |
| Variações de estado vazio | 28 |
| Estilos de aba | 5 |
| `Alert` / `toast` / caixas de aviso manuais | 1.773 / 54 / 43 |
| `confirmarEnvio` / `confirm()` cru / `alert()` | 261 / 16 / 4 |
| `title=` / `Tooltip` | 125 / 4 |
| Módulos sem esqueleto de carregamento | Gestão, Cessão de espaços |
| Telas do painel com conteúdo cortado a 375 px | 0 de 20 medidas |
