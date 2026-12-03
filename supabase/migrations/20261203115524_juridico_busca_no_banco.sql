-- Jurídico: busca, ordenação e paginação das listas feitas no banco.
--
-- POR QUÊ: as listas de Homologações e Processos traziam até 1.000 linhas
-- (o teto do PostgREST) e só então buscavam pelo nome, empregador ou CPF,
-- ordenavam e paginavam em memória. Passando de 1.000 registros (as
-- homologações já são 599), a busca deixaria de achar os mais antigos sem
-- aviso, e a exportação sairia cortada. As contagens por motivo e por tipo
-- do painel do Jurídico tinham o mesmo teto.
--
-- COMO:
--  • juridico_homologacoes_pagina e juridico_processos_pagina: aplicam os
--    filtros, a busca (sem acento e sem caixa, nos mesmos campos da tela) e a
--    ordenação, e devolvem os ids da página com o total. A tela lê as linhas
--    completas por esses ids.
--  • juridico_contagens: motivos e anos das homologações, tipos dos processos.
--  • Só para o service role, como filiacao_receitas_totais (o servidor passa
--    a entidade em p_emp). O texto da busca chega com %, _ e \ escapados.
--  Idempotente.

create or replace function public.juridico_homologacoes_pagina(
  p_emp uuid,
  p_busca text default null,
  p_ano integer default null,
  p_motivo text default null,
  p_fonte uuid default null,
  p_filiacao text default null,
  p_ordem text default 'data',
  p_dir text default 'desc',
  p_limite integer default 30,
  p_deslocamento integer default 0
)
returns table (id uuid, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select h.id,
           h.data,
           public.f_unaccent(lower(coalesce(nullif(btrim(f.nome_completo), ''), h.trabalhador_nome, ''))) as trabalhador,
           public.f_unaccent(lower(coalesce(nullif(btrim(e.nome_fantasia), ''), nullif(btrim(e.nome_razao), ''), ''))) as empregador,
           public.f_unaccent(lower(coalesce(h.motivo, ''))) as motivo,
           regexp_replace(coalesce(f.cpf, h.trabalhador_cpf, ''), '\D', '', 'g') as cpf
      from public.juridico_homologacoes h
      left join public.filiacoes f on f.id = h.filiado_id
      left join public.empresa e on e.id = h.fonte_pg_id
     where h.emp_proprietaria_id = p_emp
       and (p_ano is null or (h.data >= make_date(p_ano, 1, 1) and h.data < make_date(p_ano + 1, 1, 1)))
       and (p_motivo is null or h.motivo = p_motivo)
       and (p_fonte is null or h.fonte_pg_id = p_fonte)
       and (coalesce(p_filiacao, 'todos') = 'todos'
            or (p_filiacao = 'filiados' and h.filiado_id is not null)
            or (p_filiacao = 'nao_filiados' and h.filiado_id is null))
  ),
  filtrada as (
    select b.*,
           case p_ordem
             when 'trabalhador' then b.trabalhador
             when 'empregador' then b.empregador
             when 'motivo' then b.motivo
           end as chave
      from base b
     where coalesce(p_busca, '') = ''
        or concat_ws(' ', b.trabalhador, b.empregador, b.motivo) like '%' || public.f_unaccent(lower(p_busca)) || '%'
        or (length(regexp_replace(p_busca, '\D', '', 'g')) >= 3
            and b.cpf like '%' || regexp_replace(p_busca, '\D', '', 'g') || '%')
  )
  select x.id, count(*) over () as total
    from filtrada x
   order by
     case when p_dir = 'asc' then x.chave end asc nulls first,
     case when p_dir <> 'asc' then x.chave end desc nulls last,
     case when p_dir = 'asc' then x.data end asc nulls first,
     case when p_dir <> 'asc' then x.data end desc nulls last,
     case when p_dir = 'asc' then x.id end asc,
     case when p_dir <> 'asc' then x.id end desc
   limit greatest(p_limite, 0)
  offset greatest(p_deslocamento, 0)
$$;

create or replace function public.juridico_processos_pagina(
  p_emp uuid,
  p_busca text default null,
  p_tipo text default null,
  p_status text default null,
  p_andamento text default null,
  p_natureza text default null,
  p_filiado uuid default null,
  p_ordem text default 'data',
  p_dir text default 'desc',
  p_limite integer default 30,
  p_deslocamento integer default 0
)
returns table (id uuid, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select p.id,
           coalesce(p.data_abertura::timestamptz, p.created_at) as data_ref,
           case p_ordem
             when 'numero' then lower(coalesce(p.numero_processo, ''))
             when 'status' then public.f_unaccent(lower(coalesce(p.status_processo, '')))
             when 'tipo' then public.f_unaccent(lower(coalesce(p.tipo, '')))
           end as chave,
           public.f_unaccent(lower(concat_ws(' ',
             p.numero_processo, p.tipo, p.status_processo, p.parte_assessorada,
             coalesce(nullif(btrim(u.nome_completo), ''), u.nome_guerra),
             array_to_string(p.outras_partes, ' '),
             fil.nomes))) as alvo,
           coalesce(fil.cpfs, '') as cpfs
      from public.juridico_processos p
      left join public.usuarios u on u.id = p.responsavel_id
      left join lateral (
        select string_agg(f.nome_completo, ' ') as nomes,
               string_agg(regexp_replace(coalesce(f.cpf, ''), '\D', '', 'g'), ' ') as cpfs
          from public.juridico_processos_filiados pf
          join public.filiacoes f on f.id = pf.filiado_id
         where pf.processo_id = p.id
      ) fil on true
     where p.emp_proprietaria_id = p_emp
       and (p_filiado is null or exists (
             select 1 from public.juridico_processos_filiados pf
              where pf.processo_id = p.id and pf.filiado_id = p_filiado))
       and (p_tipo is null or p.tipo = p_tipo)
       and (p_status is null or p.status_processo = p_status)
       and (coalesce(p_andamento, 'todos') = 'todos'
            or (p_andamento = 'abertos' and p.finalizado is not true)
            or (p_andamento = 'finalizados' and p.finalizado is true))
       and (coalesce(p_natureza, 'todas') = 'todas'
            or (p_natureza = 'coletivo' and p.coletivo is true)
            or (p_natureza = 'individual' and p.coletivo is not true))
  ),
  filtrada as (
    select b.*
      from base b
     where coalesce(p_busca, '') = ''
        or b.alvo like '%' || public.f_unaccent(lower(p_busca)) || '%'
        or (length(regexp_replace(p_busca, '\D', '', 'g')) >= 3
            and b.cpfs like '%' || regexp_replace(p_busca, '\D', '', 'g') || '%')
  )
  select x.id, count(*) over () as total
    from filtrada x
   order by
     case when p_dir = 'asc' then x.chave end asc nulls first,
     case when p_dir <> 'asc' then x.chave end desc nulls last,
     case when p_dir = 'asc' then x.data_ref end asc nulls first,
     case when p_dir <> 'asc' then x.data_ref end desc nulls last,
     case when p_dir = 'asc' then x.id end asc,
     case when p_dir <> 'asc' then x.id end desc
   limit greatest(p_limite, 0)
  offset greatest(p_deslocamento, 0)
$$;

create or replace function public.juridico_contagens(p_emp uuid)
returns table (grupo text, chave text, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  select 'motivo', h.motivo, count(*)
    from public.juridico_homologacoes h
   where h.emp_proprietaria_id = p_emp and h.motivo is not null
   group by h.motivo
  union all
  select 'ano', extract(year from h.data)::integer::text, count(*)
    from public.juridico_homologacoes h
   where h.emp_proprietaria_id = p_emp and h.data is not null
   group by 2
  union all
  select 'tipo', p.tipo, count(*)
    from public.juridico_processos p
   where p.emp_proprietaria_id = p_emp and p.tipo is not null
   group by p.tipo
$$;

comment on function public.juridico_homologacoes_pagina(uuid, text, integer, text, uuid, text, text, text, integer, integer) is
  'Ids de uma página da lista de homologações (filtros, busca sem acento, ordenação) com o total. Só service role.';
comment on function public.juridico_processos_pagina(uuid, text, text, text, text, text, uuid, text, text, integer, integer) is
  'Ids de uma página da lista de processos (filtros, busca sem acento, ordenação) com o total. Só service role.';
comment on function public.juridico_contagens(uuid) is
  'Contagens do Jurídico: homologações por motivo e por ano, processos por tipo. Só service role.';

revoke all on function public.juridico_homologacoes_pagina(uuid, text, integer, text, uuid, text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.juridico_processos_pagina(uuid, text, text, text, text, text, uuid, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.juridico_contagens(uuid) from public, anon, authenticated;
grant execute on function public.juridico_homologacoes_pagina(uuid, text, integer, text, uuid, text, text, text, integer, integer) to service_role;
grant execute on function public.juridico_processos_pagina(uuid, text, text, text, text, text, uuid, text, text, integer, integer) to service_role;
grant execute on function public.juridico_contagens(uuid) to service_role;
