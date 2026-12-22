# Plano — Lembrete de quem pegou dinheiro do caixa

Plano de 22/12/2026, refeito no mesmo dia a pedido do Bruno: só um lembrete, dentro
do ambiente do usuário. **Implementado em 22/12/2026.**

## O que é

Um quadro em **Meu caixa**, **Quem está com dinheiro**, para o responsável anotar
que entregou R$ 100 ao José. É anotação pessoal:

- **não mexe no saldo**, no extrato nem na prestação de contas;
- **só o responsável vê**: não aparece no Financeiro nem em relatório;
- a pessoa não precisa de cadastro: basta o nome.

## Como funciona

- **Anotar:** nome, valor e data (vem com hoje). Observação opcional.
- **A lista:** nome, valor, data e há quantos dias, com o total embaixo:
  "R$ 100,00 com outras pessoas. Pelo saldo, na gaveta deve haver R$ 400,00."
- **Devolveu:** um clique tira da lista. Fica em "Ver devolvidos", e dá para
  desfazer.
- **Editar** ou **Excluir:** se devolveu só uma parte, corrige-se o valor.
- **Em Prestar contas:** se houver anotação em aberto, a janela lembra "R$ 100,00
  estão com José". Só avisa, não trava.

## Parte técnica

- Tabela `caixa_lembretes`: usuário, nome, valor, data, observação, devolvido_em e
  entidade. Policy `tenant_isolation`, grants, trigger `set_emp_from_jwt`, registro
  em `TABELAS_TENANT` depois da migração, comentários `[lgpd:…]` e entrada em
  `docs/lgpd/processos.mjs`.
- Toda leitura e gravação filtra pelo usuário da sessão, no servidor.
- Tela: `src/app/painel/perfil/caixa/` (`page.tsx`, `actions.ts`, componente novo).
  `calcularSaldo`, os tipos de movimentação e o Financeiro não mudam.
- Ajuda `financeiro/caixa.mdx` e novidades.
- Teste na demo: anotar, editar, devolver, desfazer, excluir; o saldo não muda e
  outro usuário não vê.
