-- Receitas: total de cada remessa somado no banco (revisão da Filiação, item 35).
--
-- A página Receitas lia todos os lançamentos de cada remessa do ano (em "Todos
-- os anos", as ~890 mil linhas) só para mostrar a soma e a quantidade. Aqui o
-- banco soma pelo índice de cobertura (remessa_id, id) include (valor…) e
-- devolve uma linha por remessa, inclusive a que não tem lançamento.
-- Só para o service role, como filiacao_repasse_resumo. Idempotente.
create or replace function public.filiacao_receitas_totais(p_emp uuid, p_remessas uuid[])
returns table (remessa_id uuid, lancamentos integer, valor numeric)
language sql
stable
security definer
set search_path = public
as $$
  select r.id, t.n::integer, coalesce(t.v, 0)::numeric(14,2)
    from public.filiacao_recebe_remessa r
   cross join lateral (
     select count(*) as n, sum(f.valor) as v
       from public.filiacao_recebe f
      where f.remessa_id = r.id
   ) t
   where r.emp_proprietaria_id = p_emp
     and r.id = any (p_remessas)
$$;

revoke all on function public.filiacao_receitas_totais(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.filiacao_receitas_totais(uuid, uuid[]) to service_role;
