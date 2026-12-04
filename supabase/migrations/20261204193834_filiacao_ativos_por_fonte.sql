-- Filiados ativos por fonte pagadora, contados no banco (lentidão de 04/12/2026).
--
-- POR QUÊ: a lista de fontes pagadoras (listarFontesPagadoras), que entra nas
-- pendências do painel consultadas a cada minuto por aba aberta, lia TODAS as
-- filiações e TODOS os vínculos da entidade (~44 páginas de 1.000 linhas) só
-- para contar os ativos de cada fonte. Em 04/12 essa leitura em avalanche
-- saturou o banco de produção.
--
-- COMO: a mesma regra de estatisticasFontes (src/lib/db/fontes.ts), numa
-- consulta só. Pessoa = CPF do registro (sem CPF, o próprio registro); pessoa
-- ativa = algum registro dela com filiacao_condicao = 'Ativo'; conta-se a
-- pessoa ativa uma vez por fonte em que tem vínculo em aberto (sem data de
-- desfiliação nem de saída). Devolve uma linha por fonte já referenciada nos
-- vínculos, inclusive com zero ativos. Só para o service role, como
-- filiacao_repasse_resumo. Idempotente.
create or replace function public.filiacao_ativos_por_fonte(p_emp uuid)
returns table (fonte_id uuid, ativos integer)
language sql
stable
security definer
set search_path = public
as $$
  with registro as (
    select f.id,
           coalesce(f.cpf, 'registro:' || f.id::text) as pessoa,
           f.filiacao_condicao = 'Ativo' as ativo
      from public.filiacoes f
     where f.emp_proprietaria_id = p_emp
  ),
  pessoa_ativa as (
    select distinct r.pessoa from registro r where r.ativo
  ),
  vinculo as (
    select v.fonte_pagadora_id,
           coalesce(r.pessoa, 'registro:' || v.filiado_id::text) as pessoa,
           v.data_desfiliacao is null and v.filiacao_data_saida is null as aberto
      from public.filiacao_vinculos v
      left join registro r on r.id = v.filiado_id
     where v.emp_proprietaria_id = p_emp
       and v.fonte_pagadora_id is not null
       and v.filiado_id is not null
  )
  select v.fonte_pagadora_id,
         (count(distinct v.pessoa) filter (where v.aberto and a.pessoa is not null))::integer
    from vinculo v
    left join pessoa_ativa a on a.pessoa = v.pessoa
   group by v.fonte_pagadora_id
$$;

revoke all on function public.filiacao_ativos_por_fonte(uuid) from public, anon, authenticated;
grant execute on function public.filiacao_ativos_por_fonte(uuid) to service_role;
