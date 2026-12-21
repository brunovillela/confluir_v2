-- Confluir — Custeio institucional: data da submissão para autorização
--
-- POR QUÊ: a caixa de entrada mostra os custeios "esperando autorização há
-- mais de 7 dias" e contava pelo updated_at, que muda quando alguém anexa ou
-- troca a formalização de um custeio que aguarda — a contagem recomeçava.
-- Com a data da submissão guardada, o prazo conta do momento em que o
-- custeio foi para autorização.
--
-- COMO: coluna institucional_custeios.submetido_em, gravada a cada submissão
-- (inclusive a nova submissão de um reprovado que foi reaberto). Para os que
-- já aguardam autorização, o melhor dado que existe é o updated_at. Os demais
-- ficam em branco. Idempotente.

alter table public.institucional_custeios
  add column if not exists submetido_em timestamptz;

update public.institucional_custeios
   set submetido_em = updated_at
 where situacao = 'aguardando_autorizacao'
   and submetido_em is null;

comment on column public.institucional_custeios.submetido_em is 'Custeio institucional: quando foi submetido para autorização (a última vez). Conta o prazo de "esperando autorização há mais de 7 dias". [lgpd:nenhum]';
