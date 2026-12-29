<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Banco de dados: só por migração

O schema é versionado com a CLI do Supabase (ver `supabase/LEIA-ME.md`).

- SQL novo = `npm run db:nova -- <nome>` → arquivo em `supabase/migrations/`. **Nunca** criar `.sql` solto em `supabase/` nem em `supabase/historico/` (arquivo morto, já contido na linha de base).
- Migração idempotente, com cabeçalho POR QUÊ / COMO; migração aplicada não se edita (corrige-se com outra).
- Aplicar em produção com `npm run db:aplicar` (pede confirmação; precisa da autorização do usuário), **antes** de commitar o código que depende dela. Conferir com `npm run db:status`. O `db:aplicar` regrava `supabase/schema-impressao.json` e o dicionário `docs/dados/`, que vão no mesmo commit da migração (tabela/coluna nova leva `comment on` com etiqueta `[lgpd:…]`, ver `docs/dados/LEIA-ME.md`; tabela nova com dado pessoal entra num processo de `docs/lgpd/processos.mjs`, senão o ROPA acusa); `npm run db:deriva` acusa mudança fora das migrações.
- Política de RLS chama `auth.*()` sempre dentro de um subselect: `emp_proprietaria_id = ((select auth.jwt()) ->> 'tenant_id')::uuid`, no `using` e no `with check`. Solta, a função pode ser recalculada a cada linha (aviso `auth_rls_initplan` do Supabase). As migrações anteriores a 29/12/2026 têm a forma antiga: não copiar delas.
- Nada de schema pelo dashboard ou SQL Editor: vira deriva e quebra a restauração.
- `SUPABASE_DB_URL` (no `.env.local`) nunca é impressa nem colada em comandos visíveis; os scripts `db.mjs` e `linha-de-base-schema.mjs` a leem sozinhos.
- Comentários antigos que citam `supabase/<nome>.sql` apontam para `supabase/historico/<nome>.sql` (seeds do demo: `supabase/seed/demo/`).

# O que há de novo

- Deploy com mudança que o usuário vê ganha um item em `src/lib/novidades.ts`, em linguagem de usuário, no mesmo commit: na entrada do dia, ou numa entrada nova no topo com a data (o `id` novo é o que dispara o aviso). Depois, `npm run produto:notas` regenera `docs/produto/notas-de-versao.md` (ADR 0024).
- Cada item é `{ modulo, texto }`. O `modulo` é um de `MODULOS_NOVIDADE` (os módulos do menu, mais Geral, Meu perfil, Portal do associado, Viagens e Manual): onde a mudança aparece para quem usa. A tela e as notas agrupam por ele.
  - O texto não repete o módulo no começo. Ele começa pela área ou tela: `{ modulo: "Veículos", texto: "Abastecimentos: …" }`, nunca `"Veículos → Abastecimentos: …"`.
  - Mudança em vários módulos vira um item por módulo.
  - O que vale para o sistema todo (login, busca, menu, celular, Telegram em geral) vai em "Geral".
  - `tests/unidade/novidades.spec.ts` confere.

# Texto de tela

- Mensagem que o usuário vê nunca cita arquivo `.sql`, migração, "SQL Editor", Supabase, nome de tabela/coluna nem variável de ambiente. Use as mensagens de `src/lib/mensagens-sistema.ts` (`AVISO_INDISPONIVEL`, `avisoIndisponivel`, `avisoServicoNaoConfigurado`) e deixe o detalhe técnico num comentário acima ou no `console.error`.
- Erro do banco, de rede ou de biblioteca nunca vai cru para a tela:
  - Na tela, use `mensagemErro(error)` de `src/lib/erro-amigavel.ts`, nunca `error.message`. Ela traduz os códigos conhecidos, mantém as nossas mensagens em português (raise exception das funções do banco e `throw new Error("…")`) e manda o resto para o log.
  - Para lógica que reconhece o texto do erro (por exemplo, `/already registered/`), use `textoDoErro(error)`.
  - O teste `tests/unidade/erro-amigavel.spec.ts` acusa `error.message` cru em retorno `{ erro }`.

# Dados pessoais e fornecedores

- Integração nova que receba dado pessoal (API, SDK, webhook, IA, e-mail, analytics) entra em `docs/lgpd/suboperadores.md` e em `SUBOPERADORES` de `docs/lgpd/processos.mjs` antes de ir ao ar.
- Toda chamada de IA passa por `src/lib/ia.ts` (com `store: false`); não chamar a OpenAI de outro lugar.
- Mensagem de Telegram nunca leva dado sensível (saúde, voto) nem CPF completo: o detalhe fica atrás de um link.
