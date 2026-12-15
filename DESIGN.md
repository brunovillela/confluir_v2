# Design System Confluir

Referência viva: **/style-guide** (dois temas lado a lado).
Arquivo único de tokens: [`src/app/globals.css`](src/app/globals.css).

## Regra de ouro

**Nenhuma cor crua fora do `globals.css`.** Componentes usam apenas tokens
semânticos (via utilitários Tailwind). Se precisar de uma cor que não existe,
crie/ajuste um token — não escreva hex, `oklch()` nem classes tipo
`text-emerald-700` em componente.

## Camadas de cor

1. **Paleta bruta** (`--primary-500`, `--navy-900`, `--success-400`…) — só o
   `globals.css` usa. Bases exatas: laranja `#FF5722` (primary-500) e navy
   `#091747` (navy-900); tudo o mais deriva delas em OKLCH.
2. **Tokens semânticos** (light **e** dark): superfícies (`--bg-base`,
   `--bg-surface`, `--bg-elevated`, `--bg-inset`), texto (`--text-primary`,
   `--text-secondary`, `--text-muted`, `--text-inverse`, `--text-on-action`),
   bordas (`--border-subtle/-default/-strong`), ação (`--action*`), feedback
   (`--success/-fg` etc.), utilitários (`--focus-ring`, `--overlay`,
   `--link`).
3. **Variáveis shadcn** (`--background`, `--card`, `--primary`…) mapeadas
   para os tokens semânticos — é o que os componentes consomem via classes
   (`bg-card`, `text-muted-foreground`, `border-input`…).

### Classes mais usadas

| Preciso de… | Use |
|---|---|
| Fundo de página / card / popover / input rebaixado | `bg-background` / `bg-card` / `bg-popover` / `bg-inset` |
| Texto padrão / apoio / discreto | `text-foreground` / — / `text-muted-foreground` |
| Ação primária (laranja) | `bg-primary text-primary-foreground` (Button `default`) |
| Status positivo / atenção / erro / informativo | `text-success-fg`, `border-success/40`, `bg-success/10` (idem `warning`, `error`, `info`) — ou `<Badge variant="success">`, `<Alert variant="warning">` |
| Foco visível | já vem dos componentes (`ring-ring`); nunca remova `focus-visible` |
| Gráficos | `bg-chart-1..5` (categóricas validadas nos dois temas) |

## Uso das cores (regra de marca)

- **Laranja = ação/destaque**: botão primário, link ativo, indicadores, foco.
  Nunca como fundo de grandes áreas.
- **Navy = estrutura**: sidebar (nos dois temas) e base do tema escuro.
- Feedback tem croma contido de propósito para não competir com o laranja.

## Tema light/dark/system

- `next-themes` com `attribute="data-theme"` no `<html>`; modo `system` segue
  o SO, escolha manual persiste em `localStorage`, sem flash (script inline).
- Para forçar um tema num subtree (ex.: style guide): `<div data-theme="dark">`.
- Variante `dark:` do Tailwind segue `[data-theme="dark"]` — mas prefira
  tokens que já mudam sozinhos (ex.: `text-success-fg` em vez de
  `text-X dark:text-Y`).

## Tokens não-cor

- **Tipografia**: Poppins (400 corpo · 500 UI · 600 títulos · 700 destaque),
  escala `text-xs`…`text-5xl` (12→48px) com line-height e tracking embutidos.
  Exceção: **tabelas** usam 13px (`text-[0.8125rem]`, definido em
  `ui/table.tsx`) — um degrau abaixo do corpo, para densidade.
- **Tabelas longas**: paginar com `<Paginacao>` (components/paginacao.tsx) +
  `lerPaginacao`/`paginar` (lib/paginacao.ts), dirigido por URL
  (`?pagina=`/`?porPagina=`, prefixo quando há 2+ tabelas na página).
  Padrões: **30** itens em página dedicada à lista, **10** em página
  concorrida (lista dividindo espaço com cards/formulários).
- **Ordem das seções num hub de módulo** (10/09/2026, revista em 26/11/2026):
  1) cabeçalho da página (título, subtítulo, botões de ação) → 2) **alertas**
  (o que pede ação: pendência, prazo, configuração que falta) → 3) grade de
  áreas do módulo (`GRADE_AREAS`) → 4) grandes indicadores (cartões de
  número) → 5) o resto (filtros, tabelas, gráficos). É o que já está em
  Pessoal e Veículos: quem abre o módulo vê primeiro o que precisa de ação.
- **Grade de áreas (hubs)**: os cartões de área de todo hub de módulo usam
  `CartaoArea` dentro de `className={GRADE_AREAS}` (components/cartao-area.tsx):
  1 coluna no celular, 2 de `sm`, 3 de `md`, **5 de `xl`**. Nunca uma
  grade própria por página — era isso que fazia cada hub parecer diferente.
- **Gráficos categóricos (donuts, barras)**: paleta de marca em ordem FIXA —
  `--chart-marca-1` (laranja) → `--chart-marca-2` (navy) → `--chart-marca-4`
  (navy claro) → `--chart-marca-3`; "não informado" é `--muted-foreground`.
  Gráficos irmãos usam as mesmas cores na mesma ordem; legenda sempre com
  rótulo e valor em texto (a cor só acompanha). O navy de marca é de croma
  baixo — o validador de paleta o aponta; a legenda textual compensa.
- **Dropdowns**: opção que vem de lista dinâmica (sedes, pessoas, veículos,
  fornecedores…) chega **em ordem alfabética** (`localeCompare("pt-BR")` ou
  `.order("<nome>")` na origem, em lib/db). Listas fixas (situações, tipos)
  seguem a ordem do processo.
- **Espaçamento**: escala de 4px (utilitários padrão: `p-1` = 4px…).
- **Raio**: `rounded-sm/md/lg/xl` derivados de `--radius`.
- **Elevação**: `shadow-xs/md/lg/xl` (mais sutil no dark — lá a separação é
  por borda).
- **Z-index**: `z-(--z-sticky|dropdown|overlay|modal|toast)`.
- **Movimento**: `--duration-fast/base`, `--ease-standard`;
  `prefers-reduced-motion` é respeitado globalmente.
- **Breakpoints**: `sm` 640 (mobile→) · `md` 768 (tablet) · `lg` 1024
  (desktop) · `xl` 1280 / `2xl` 1536 (wide).

## Estrutura das páginas (onda 3, 10/12/2026)

- **Cabeçalho**: `CabecalhoPagina` (components/cabecalho-pagina.tsx) — h1
  `text-2xl font-semibold tracking-tight`, descrição como filho em `text-xs`
  `mt-1`, `acoes` à direita (descem no celular), `selo` ao lado do título.
  O "voltar" fica acima, fora dele. Descrição nunca em `text-sm`.
- **Abas e alternadores**: um desenho só, o segmento do `Alternador`
  (components/alternador.tsx), sempre por link (estado na URL).
  - Seções da mesma coisa → `AbasLink` (com contador e atalhos para outras telas).
  - Modo de ver os mesmos dados (Extrato/Lista, Individual/Em massa), período,
    ano → `Alternador` direto, ou `AbasVisao` quando cada visão tem ícone.
  - Na mesma linha de botões `sm`: `tamanho="sm"` (32 px).
  - O HUD do Painel (`.hud-abas`) é identidade e fica à parte.
- **Lista vazia**: `EstadoVazio` (components/estado-vazio.tsx), o mesmo do
  portal: `<EstadoVazio>Nenhuma ordem.</EstadoVazio>`; com `icone`,
  `descricao` e `acao` quando ajudam. Espaço apertado: `className="py-4"`.
  No Pessoal, a linha tracejada com "Lançar…" é o `SemRegistros`.
- **Caixa dentro de cartão**: `rounded-lg border p-3` (o canto dos cartões).
  - `p-2` para item compacto de lista;
  - `p-4` para zona solta, fora de cartão (exclusão com formulário, confirmação);
  - nada de `p-2.5`.
- **Espaço dentro do `CardContent`**: `gap-4` entre campos de formulário,
  `gap-3` entre itens de lista e `gap-2` em lista compacta. `gap-6` só separa
  seções grandes dentro do mesmo cartão. Nada de `gap-5`.
- **Tabelas**: sempre `Table` (ui/table.tsx). Quando a tabela é mais larga que
  a tela, a borda do lado com mais colunas esmaece sozinha (CSS em
  globals.css, `[data-slot="table-container"]`) — não precisa fazer nada.
- **Lista em cartões no celular**: `<Table cartoesNoCelular>` nas listas mais
  usadas no celular (filiados, funcionários, ordens, viagens, agendamentos).
  Abaixo de 640 px cada linha vira um bloco: a 1ª célula é o título, as demais
  trazem o rótulo da coluna (tirado do cabeçalho; `data-rotulo` no `TableHead`
  troca o texto) e as colunas `hidden sm|md|lg:table-cell` continuam escondidas.
  Por isso: a 1ª coluna é a que identifica a linha (nome, código), e o que não
  cabe no cartão fica com `hidden md:table-cell`.
- **Indicadores (números de destaque)**: sempre `TileIndicador`, numa
  `GRADE_INDICADORES` (1 coluna no celular, 2 de `sm`, quantas couberem de
  `lg`). `tom="sucesso" | "atencao" | "erro"` pinta o número; `icone` vai ao lado do
  rótulo; `moldura="caixa"` para números dentro de um cartão; `valor` numérico
  sai em pt-BR. Nada de cartão de número feito à mão.

## Retorno ao usuário e acabamento (onda 4, 10/12/2026)

- **Como avisar que deu certo (ou não)**
  - `Alert` no topo, para o resultado de um envio que recarrega a página
    (`?salvo=1`, `estado.ok`). Sem ícone, só `AlertDescription`.
  - Toast (`sonner`) para ação que não sai da tela: marcar, copiar, alternar.
  - Faixa fixa para aviso permanente de sistema: "ver como", modo de teste,
    fora do horário, primeiro acesso.
  - Mensagem só de texto nunca é caixa feita à mão
    (`border-warning/40 bg-warning/10…`): é `Alert`. Caixa tingida fica
    para **zona com conteúdo** (formulário de exclusão, resultado de importação,
    dados de uma reserva) e para **aviso com ação** — mensagem e botões em
    `flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3`,
    porque o `AlertAction` (canto, absoluto) só comporta um botão pequeno.
  - O `Alert` sai com `role="alert"`: o leitor de tela lê na hora e corta o
    que estava falando. Fica assim para resultado de envio e erro. Aviso fixo
    da página (pausa, recado, primeiro acesso) leva `role="note"`; aviso
    informativo que chega depois, pelo `Suspense`, leva `role="status"`.
- **Confirmação e erro**: `confirmarEnvio(e, "Excluir…? explicação")` (no
  `onSubmit` ou no `onClick` do botão de envio) ou `await confirmar(…)`; nunca
  `confirm()`. Campo obrigatório que faltou: `ErroNoCampo` junto do campo,
  nunca `alert()`.
- **Dicas**: `<Button dica="Editar">` em vez de `title` — aparece no mouse e no
  foco pelo teclado; em botão só com ícone vira também o nome para leitor de
  tela. O `title` fica para texto truncado e para elementos que não são botão.
- **Carregamento**: `loading.tsx` com o esqueleto do tipo de tela —
  `EsqueletoHub` (hub), `EsqueletoLista`, `EsqueletoFicha` (pastas `[id]`),
  `EsqueletoFormulario` (novo/editar), em components/layout/esqueleto-hub.tsx.
  Pasta nova de lista, ficha ou formulário já nasce com o seu.
- **Ícones** (lucide, nunca emoji ou `⚠`): `size-4` em botão e texto normal;
  `size-3.5` em texto pequeno e selo; `size-5` em título de cartão; `size-6`
  em hub e estado vazio. Exceção: o texto que repete o rótulo de um botão de
  outro app (o "📱 Compartilhar meu número" do Telegram).
- **Botões**: sempre `Button` (foco, desabilitado e área de toque de 44 px no
  tamanho padrão). O `size="sm"` dá 40 px no toque: em ação de toque sozinha,
  use o tamanho padrão ou some `pointer-coarse:min-h-11`.
  `<button>` cru só onde o elemento não parece botão: célula de calendário,
  ponto de carrossel, linha clicável.

## Componentes do sistema (onda 5, 10/12/2026)

Todos com exemplo no `/style-guide`. Antes de escrever um campo, uma aba ou
um cartão à mão, procure aqui.

| Para… | Use | Onde |
|---|---|---|
| Lista de opções | `SelectNativo` (nunca `<select>`) | ui/select-nativo.tsx |
| Texto, número, data | `Input`, `Textarea` | ui/input.tsx, ui/textarea.tsx |
| Anexo | `CampoArquivo` (arrastar, limite, nome do arquivo) | ui/campo-arquivo.tsx |
| Senha | `CampoSenha` | ui/campo-senha.tsx |
| Confirmar antes de enviar | `confirmarEnvio(e, …)` / `await confirmar(…)` | ui/confirmacao.tsx |
| Campo que faltou | `ErroNoCampo` (+ `useEnvioFormulario`) | ui/erro-no-campo.tsx |
| Título da página | `CabecalhoPagina` | cabecalho-pagina.tsx |
| Seções da mesma coisa | `AbasLink` | pessoal/abas-link.tsx |
| Modo de ver, período | `Alternador` / `AbasVisao` | alternador.tsx, abas-visao.tsx |
| Lista longa | `Paginacao` + `lerPaginacao`/`paginar` | paginacao.tsx, lib/paginacao.ts |
| Lista vazia | `EstadoVazio` | estado-vazio.tsx |
| Número de destaque | `TileIndicador` em `GRADE_INDICADORES` | graficos/tile.tsx |
| Número do Painel | `KpiHud` dentro de `.hud-fundo` | painel/hud.tsx |
| Carregamento | `EsqueletoHub/Lista/Ficha/Formulario` | layout/esqueleto-hub.tsx |

**Classes HUD** (globals.css), só no Painel, que é identidade e fica à parte:
`.hud-fundo` (fundo com grade), `.hud-cartao`, `.hud-rotulo` (11 px,
caixa-alta), `.hud-numero` / `.hud-numero-destaque` (mono, degradê da
marca) e `.hud-abas` / `.hud-aba`.

### Guarda no lint

`eslint.config.mjs` (`REGRAS_DESIGN`) avisa, em `src/app` e
`src/components` (fora de `components/ui` e do style-guide):

- `<select>`, `<textarea>`, `<table>` e `<input type="text|email|…">` crus;
- cor da paleta crua (`text-emerald-700`, `bg-red-50`…) e texto abaixo de
  11 px (`text-[10px]`);
- `confirm()` e `alert()`;
- `Badge variant="outline"` com cor de situação;
- `title` em `Button` (é `dica`).

É aviso, não erro. Exceção legítima leva o porquê no próprio comentário:
`// eslint-disable-next-line no-restricted-syntax -- contador de 16 px`.
Hoje restam só os avisos de `<table>` em telas antigas (41), a trocar
quando a tela for mexida.

### Celular

`tests/e2e/celular.spec.ts` abre as telas principais do painel e do portal
a 375 px e falha se a página rolar de lado ou se algum elemento passar da
borda fora de um contêiner que rola. O portal entra como a filiada do demo e
confere o título de cada tela antes de medir. Rodar com o demo no ar:
`npm run test:e2e -- celular`. Tela nova importante entra na lista `TELAS`
(painel) ou `TELAS_PORTAL` (portal).

## Como adicionar um componente novo sem quebrar o sistema

1. `npx shadcn add <componente>` (registro `radix-nova`) — ele já sai usando
   as variáveis mapeadas.
2. Estados obrigatórios: default, hover, active, focus-visible, disabled e,
   quando couber, loading/error/selected/read-only — sempre com tokens.
3. Contraste AA: texto ≥ 4.5:1, texto grande/UI ≥ 3:1 (os pares
   `*-fg`/superfícies do tema já garantem isso; valide se sair deles).
4. Estados nunca só por cor (ícone/label junto) e hit target ≥ 44px no touch.
5. Adicione o componente ao `/style-guide` nos dois temas.
