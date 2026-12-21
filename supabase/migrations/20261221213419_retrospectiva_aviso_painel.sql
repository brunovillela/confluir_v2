-- Confluir — Retrospectiva: o aviso do painel tem fim (21/12/2026)
--
-- POR QUÊ: a faixa "Sua Retrospectiva chegou!" do painel ficava para sempre
-- enquanto a edição estivesse liberada. Agora ela sai (a) para cada pessoa,
-- assim que ela abre a sua retrospectiva, e (b) para todos, depois da data
-- que a Gestão define (padrão: 31 de janeiro do ano seguinte, no código).
-- A retrospectiva continua aberta para rever pelo Meu perfil.
--
-- COMO:
--   retrospectiva_edicoes.aviso_painel_ate .. último dia da faixa no painel
--                                             (nulo = o padrão).
--   retrospectiva_resumos.vista_em ........... quando a pessoa abriu a sua
--                                             pela primeira vez. Gravado só
--                                             pelo servidor (a tabela segue
--                                             sem política de escrita) e lido
--                                             só pela própria pessoa (RLS já
--                                             existente). Recalcular não apaga
--                                             (o upsert não envia a coluna).
-- Idempotente.

alter table public.retrospectiva_edicoes add column if not exists aviso_painel_ate date;
alter table public.retrospectiva_resumos add column if not exists vista_em timestamptz;

comment on column public.retrospectiva_edicoes.aviso_painel_ate is
  'Último dia em que a faixa da Retrospectiva aparece no painel. Nulo = 31 de janeiro do ano seguinte. Depois dela a retrospectiva segue disponível no Meu perfil.';
comment on column public.retrospectiva_resumos.vista_em is
  'Quando a própria pessoa abriu a sua retrospectiva pela primeira vez: a faixa do painel deixa de aparecer para ela. [lgpd:identificacao]';
