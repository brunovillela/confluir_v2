-- Jurídico: homologação completa e desfiliação a partir dela
--
-- POR QUÊ
--   A homologação só guardava data, motivo e um parecer em PDF. O que interessa
--   à entidade (o que foi pago e o que faltou, irregularidades, ressalvas e o
--   atraso do pagamento) ficava em texto livre ou fora do sistema. E a rescisão
--   homologada não encerrava o vínculo do filiado com a empresa: havia pessoas
--   homologadas há mais de um ano com o vínculo aberto.
--
-- COMO
--   1. juridico_homologacoes ganha o resultado, as ressalvas, as datas do
--      pagamento e da entrega dos documentos e a decisão sobre a desfiliação.
--      Tudo opcional: os registros antigos seguem válidos. Sai o padrão fixo de
--      entidade (o gatilho set_emp_from_jwt já preenche a do acesso).
--   2. juridico_homologacao_verbas e juridico_homologacao_irregularidades.
--   3. juridico_configuracoes.homologacao_desfiliacao: cada entidade escolhe se
--      a homologação não mexe na filiação, propõe (padrão) ou desfilia sozinha.
--   4. homologacao_desfiliacao_candidatos: o vínculo aberto que a homologação
--      encerraria. Olha todos os cadastros da pessoa (mesmo CPF) e ignora o
--      vínculo que começou depois da demissão (readmissão).
--   5. homologacao_desfiliar e homologacao_desfiliacao_desfazer: vínculo,
--      condição e homologação mudam juntos ou nada muda. Só quem está Ativo
--      passa a Inativo; quem está em desfiliação segue no Acompanhamento.
--   6. juridico_homologacoes_pagina ganha o filtro de situação (a assinatura
--      antiga sai; o parâmetro novo tem padrão, então o código atual segue
--      funcionando).
--   Nenhum registro existente é alterado. Idempotente.

-- 1. Homologação ------------------------------------------------------------------

alter table public.juridico_homologacoes
  add column if not exists resultado text,
  add column if not exists ressalvas text,
  add column if not exists data_pagamento date,
  add column if not exists data_entrega_documentos date,
  add column if not exists desfiliacao_situacao text,
  add column if not exists desfiliacao_modo text,
  add column if not exists desfiliacao_vinculo_id uuid,
  add column if not exists desfiliacao_data date,
  add column if not exists desfiliacao_obs text,
  add column if not exists desfiliacao_antes jsonb,
  add column if not exists desfiliacao_decidida_em timestamptz,
  add column if not exists desfiliacao_decidida_por uuid,
  add column if not exists desfiliacao_desfeita_em timestamptz;

alter table public.juridico_homologacoes alter column emp_proprietaria_id drop default;
alter table public.juridico_homologacoes alter column emp_proprietaria_id set not null;

create unique index if not exists juridico_homologacoes_id_emp_uidx on public.juridico_homologacoes (id, emp_proprietaria_id);
create unique index if not exists filiacao_vinculos_id_emp_uidx on public.filiacao_vinculos (id, emp_proprietaria_id);
create index if not exists juridico_homologacoes_desfiliacao_vinculo_idx on public.juridico_homologacoes (desfiliacao_vinculo_id, emp_proprietaria_id);
create index if not exists juridico_homologacoes_desfiliacao_por_idx on public.juridico_homologacoes (desfiliacao_decidida_por);

alter table public.juridico_homologacoes
  drop constraint if exists juridico_homologacoes_resultado_check,
  drop constraint if exists juridico_homologacoes_ressalvas_check,
  drop constraint if exists juridico_homologacoes_desfiliacao_check,
  drop constraint if exists juridico_homologacoes_desfiliacao_modo_check,
  drop constraint if exists juridico_homologacoes_desfiliacao_vinculo_fkey,
  drop constraint if exists juridico_homologacoes_desfiliacao_por_fkey;
alter table public.juridico_homologacoes
  add constraint juridico_homologacoes_resultado_check check (resultado in ('homologada', 'com_ressalvas', 'recusada')),
  add constraint juridico_homologacoes_ressalvas_check check (resultado is distinct from 'com_ressalvas' or ressalvas is not null),
  add constraint juridico_homologacoes_desfiliacao_check check (desfiliacao_situacao in ('efetivada', 'dispensada')),
  add constraint juridico_homologacoes_desfiliacao_modo_check check (desfiliacao_modo in ('confirmacao', 'automatica')),
  add constraint juridico_homologacoes_desfiliacao_vinculo_fkey foreign key (desfiliacao_vinculo_id, emp_proprietaria_id)
    references public.filiacao_vinculos (id, emp_proprietaria_id) on delete set null (desfiliacao_vinculo_id),
  add constraint juridico_homologacoes_desfiliacao_por_fkey foreign key (desfiliacao_decidida_por)
    references public.usuarios (id) on delete set null;

-- 2. Verbas e irregularidades -------------------------------------------------------

create table if not exists public.juridico_homologacao_verbas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  homologacao_id uuid not null,
  ordem integer not null default 0,
  verba text not null,
  descricao text,
  valor_termo numeric(14, 2),
  valor_devido numeric(14, 2),
  created_at timestamptz not null default now(),
  constraint juridico_homologacao_verbas_valores_check check (coalesce(valor_termo, 0) >= 0 and coalesce(valor_devido, 0) >= 0),
  constraint juridico_homologacao_verbas_homologacao_fkey foreign key (homologacao_id, emp_proprietaria_id)
    references public.juridico_homologacoes (id, emp_proprietaria_id) on delete cascade
);
create index if not exists juridico_homologacao_verbas_homologacao_idx on public.juridico_homologacao_verbas (homologacao_id, emp_proprietaria_id);
create index if not exists juridico_homologacao_verbas_emp_idx on public.juridico_homologacao_verbas (emp_proprietaria_id);

create table if not exists public.juridico_homologacao_irregularidades (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  homologacao_id uuid not null,
  tipo text not null,
  detalhe text,
  valor_estimado numeric(14, 2),
  situacao text not null default 'aberta',
  valor_recuperado numeric(14, 2),
  resolucao text,
  resolvida_em date,
  registrada_por uuid references public.usuarios(id) on delete set null,
  resolvida_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint juridico_homologacao_irregularidades_situacao_check check (situacao in ('aberta', 'resolvida', 'sem_solucao')),
  constraint juridico_homologacao_irregularidades_valores_check check (coalesce(valor_estimado, 0) >= 0 and coalesce(valor_recuperado, 0) >= 0),
  constraint juridico_homologacao_irregularidades_homologacao_fkey foreign key (homologacao_id, emp_proprietaria_id)
    references public.juridico_homologacoes (id, emp_proprietaria_id) on delete cascade
);
create index if not exists juridico_homologacao_irregularidades_homologacao_idx on public.juridico_homologacao_irregularidades (homologacao_id, emp_proprietaria_id);
create index if not exists juridico_homologacao_irregularidades_emp_idx on public.juridico_homologacao_irregularidades (emp_proprietaria_id, situacao);
create index if not exists juridico_homologacao_irregularidades_registrada_idx on public.juridico_homologacao_irregularidades (registrada_por);
create index if not exists juridico_homologacao_irregularidades_resolvida_idx on public.juridico_homologacao_irregularidades (resolvida_por);

do $$
declare t text;
begin
  foreach t in array array['juridico_homologacao_verbas', 'juridico_homologacao_irregularidades'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated
         using (emp_proprietaria_id = ((select auth.jwt()) ->> ''tenant_id'')::uuid)
         with check (emp_proprietaria_id = ((select auth.jwt()) ->> ''tenant_id'')::uuid)', t);
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

-- As verbas são gravadas de uma vez: a lista inteira troca, ou nada muda.
create or replace function public.homologacao_verbas_salvar(p_emp uuid, p_homologacao uuid, p_verbas jsonb)
returns void
language plpgsql
set search_path = public
as $$
begin
  perform 1 from public.juridico_homologacoes h
    where h.id = p_homologacao and h.emp_proprietaria_id = p_emp for update;
  if not found then raise exception 'Homologação não encontrada.'; end if;
  delete from public.juridico_homologacao_verbas where homologacao_id = p_homologacao and emp_proprietaria_id = p_emp;
  insert into public.juridico_homologacao_verbas (emp_proprietaria_id, homologacao_id, ordem, verba, descricao, valor_termo, valor_devido)
  select p_emp, p_homologacao, x.ord::integer, x.v ->> 'verba', nullif(x.v ->> 'descricao', ''),
         (x.v ->> 'valor_termo')::numeric, (x.v ->> 'valor_devido')::numeric
    from jsonb_array_elements(coalesce(p_verbas, '[]'::jsonb)) with ordinality as x(v, ord);
end $$;

-- 3. Opção da entidade ----------------------------------------------------------------

alter table public.juridico_configuracoes
  add column if not exists homologacao_desfiliacao text not null default 'confirmacao';
alter table public.juridico_configuracoes drop constraint if exists juridico_configuracoes_homologacao_desfiliacao_check;
alter table public.juridico_configuracoes
  add constraint juridico_configuracoes_homologacao_desfiliacao_check
  check (homologacao_desfiliacao in ('desligada', 'confirmacao', 'automatica'));

-- 4. Quem a homologação desfiliaria -----------------------------------------------------

-- CPF que identifica uma pessoa (dígitos verificadores certos), só dígitos; senão, nulo.
-- Mesma regra de cpfConfiavel() no código.
create or replace function public.cpf_confiavel(p text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when d ~ '^\d{11}$' and d !~ '^(\d)\1{10}$'
     and (select (sum(substr(d, i, 1)::integer * (11 - i)) * 10) % 11 % 10 from generate_series(1, 9) i) = substr(d, 10, 1)::integer
     and (select (sum(substr(d, i, 1)::integer * (12 - i)) * 10) % 11 % 10 from generate_series(1, 10) i) = substr(d, 11, 1)::integer
    then d end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

-- Todos os cadastros vivos da pessoa: o próprio e os de mesmo CPF.
create or replace function public.filiacao_cadastros_da_pessoa(p_emp uuid, p_filiado uuid)
returns table (id uuid)
language sql
stable
set search_path = public
as $$
  select f.id from public.filiacoes f where f.id = p_filiado and f.emp_proprietaria_id = p_emp
  union
  select o.id
    from public.filiacoes f
    cross join lateral (select public.cpf_confiavel(f.cpf) as d) c
    join public.filiacoes o
      on o.emp_proprietaria_id = p_emp
     and o.cpf in (c.d, regexp_replace(c.d, '(\d{3})(\d{3})(\d{3})(\d{2})', '\1.\2.\3-\4'))
     and o.filiacao_excluida is not true
   where f.id = p_filiado and f.emp_proprietaria_id = p_emp
$$;

create or replace function public.homologacao_desfiliacao_candidatos(p_emp uuid, p_homologacao uuid default null)
returns table (
  homologacao_id uuid,
  vinculo_id uuid,
  vinculo_filiado_id uuid,
  vinculo_inicio date,
  candidatos integer,
  outros_abertos integer,
  tem_ativo boolean,
  paga_direto boolean
)
language sql
stable
set search_path = public
as $$
  with h as (
    select x.id, x.filiado_id, x.fonte_pg_id, coalesce(x.data_demissao, x.data) as saida
      from public.juridico_homologacoes x
     where x.emp_proprietaria_id = p_emp
       and (p_homologacao is null or x.id = p_homologacao)
       and x.filiado_id is not null
       and x.fonte_pg_id is not null
       and x.desfiliacao_situacao is null
       and coalesce(x.data_demissao, x.data) <= (now() at time zone 'America/Sao_Paulo')::date
  ),
  abertos as (
    select h.id as homologacao_id, h.fonte_pg_id, h.saida, v.id, v.filiado_id, v.fonte_pagadora_id,
           greatest(v.data_entrada_admissao, v.data_filiacao, v.filiacao_data_adesao, v.fonte_pg_admissao) as inicio
      from h
      cross join lateral public.filiacao_cadastros_da_pessoa(p_emp, h.filiado_id) p
      join public.filiacao_vinculos v
        on v.filiado_id = p.id and v.emp_proprietaria_id = p_emp
       and v.data_desfiliacao is null and v.filiacao_data_saida is null
  ),
  cand as (
    select a.* from abertos a
     where a.fonte_pagadora_id = a.fonte_pg_id and (a.inicio is null or a.inicio <= a.saida)
  )
  select c.homologacao_id, c.id, c.filiado_id, c.inicio,
         (count(*) over (partition by c.homologacao_id))::integer,
         (select count(*) from abertos a where a.homologacao_id = c.homologacao_id and a.id <> c.id)::integer,
         coalesce(s.ativo, false),
         coalesce(s.direto, false)
    from cand c
    join h on h.id = c.homologacao_id
    cross join lateral (
      select bool_or(f.filiacao_condicao = 'Ativo') as ativo, bool_or(f.forma_recebimento in ('pix', 'boleto')) as direto
        from public.filiacao_cadastros_da_pessoa(p_emp, h.filiado_id) p
        join public.filiacoes f on f.id = p.id
    ) s
$$;

-- 5. Desfiliar e desfazer --------------------------------------------------------------

create or replace function public.homologacao_desfiliar(
  p_emp uuid,
  p_homologacao uuid,
  p_vinculo uuid,
  p_data date,
  p_motivo text,
  p_inativar boolean,
  p_modo text,
  p_usuario uuid,
  p_obs text default null
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_h public.juridico_homologacoes;
  v_v public.filiacao_vinculos;
  v_c record;
  v_pessoa uuid[];
  v_inativados jsonb := '[]'::jsonb;
begin
  select * into v_h from public.juridico_homologacoes
    where id = p_homologacao and emp_proprietaria_id = p_emp for update;
  if not found then raise exception 'Homologação não encontrada.'; end if;
  if v_h.desfiliacao_situacao is not null then
    raise exception 'A desfiliação desta homologação já foi tratada. Recarregue a página.';
  end if;
  if p_data is null then raise exception 'Informe a data da desfiliação.'; end if;
  if p_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data da desfiliação não pode ser futura.';
  end if;

  select * into v_v from public.filiacao_vinculos
    where id = p_vinculo and emp_proprietaria_id = p_emp for update;
  select * into v_c from public.homologacao_desfiliacao_candidatos(p_emp, p_homologacao) c where c.vinculo_id = p_vinculo;
  if v_v.id is null or v_c.vinculo_id is null then
    raise exception 'O vínculo mudou enquanto isso. Recarregue a página.';
  end if;
  if v_c.vinculo_inicio > p_data then
    raise exception 'A data da desfiliação é anterior ao início do vínculo.';
  end if;

  select array_agg(p.id) into v_pessoa from public.filiacao_cadastros_da_pessoa(p_emp, v_h.filiado_id) p;
  if p_inativar and v_c.outros_abertos > 0 then
    raise exception 'A pessoa tem outro vínculo aberto e continua filiada por ele.';
  end if;

  update public.filiacao_vinculos
     set data_desfiliacao = p_data,
         data_saida_demissao = coalesce(data_saida_demissao, v_h.data_demissao, p_data),
         desfiliacao_motivo = coalesce(desfiliacao_motivo, p_motivo)
   where id = p_vinculo;

  if p_inativar then
    with antes as (
      select f.id, f.condicao_desde, f.inativo_em from public.filiacoes f
       where f.id = any (v_pessoa) and f.emp_proprietaria_id = p_emp and f.filiacao_condicao = 'Ativo'
       for update
    ), mudou as (
      update public.filiacoes f
         set filiacao_condicao = 'Inativo',
             condicao_desde = now(),
             inativo_em = (p_data + time '12:00') at time zone 'America/Sao_Paulo'
        from antes a
       where f.id = a.id
      returning f.id, a.condicao_desde as desde_antes, a.inativo_em as inativo_antes
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'condicao_desde', m.desde_antes, 'inativo_em', m.inativo_antes)), '[]'::jsonb)
      into v_inativados from mudou m;
  end if;

  update public.juridico_homologacoes
     set desfiliacao_situacao = 'efetivada',
         desfiliacao_modo = p_modo,
         desfiliacao_vinculo_id = p_vinculo,
         desfiliacao_data = p_data,
         desfiliacao_obs = p_obs,
         desfiliacao_decidida_em = now(),
         desfiliacao_decidida_por = p_usuario,
         desfiliacao_desfeita_em = null,
         desfiliacao_antes = jsonb_build_object(
           'data_saida_demissao', v_v.data_saida_demissao,
           'desfiliacao_motivo', v_v.desfiliacao_motivo,
           'inativados', v_inativados),
         updated_at = now()
   where id = p_homologacao;

  return jsonb_build_object(
    'filiado_id', v_v.filiado_id,
    'inativados', (select coalesce(jsonb_agg(x ->> 'id'), '[]'::jsonb) from jsonb_array_elements(v_inativados) x));
end $$;

create or replace function public.homologacao_desfiliacao_desfazer(p_emp uuid, p_homologacao uuid)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_h public.juridico_homologacoes;
  v_v public.filiacao_vinculos;
  v_item jsonb;
begin
  select * into v_h from public.juridico_homologacoes
    where id = p_homologacao and emp_proprietaria_id = p_emp for update;
  if not found or v_h.desfiliacao_situacao is distinct from 'efetivada' then
    raise exception 'Não há desfiliação a desfazer nesta homologação.';
  end if;
  select * into v_v from public.filiacao_vinculos
    where id = v_h.desfiliacao_vinculo_id and emp_proprietaria_id = p_emp for update;
  if v_v.id is null or v_v.data_desfiliacao is distinct from v_h.desfiliacao_data then
    raise exception 'O vínculo foi alterado depois desta desfiliação. Corrija pela ficha do filiado.';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(v_h.desfiliacao_antes -> 'inativados', '[]'::jsonb)) loop
    update public.filiacoes
       set filiacao_condicao = 'Ativo',
           condicao_desde = (v_item ->> 'condicao_desde')::timestamptz,
           inativo_em = (v_item ->> 'inativo_em')::timestamptz
     where id = (v_item ->> 'id')::uuid
       and emp_proprietaria_id = p_emp
       and filiacao_condicao = 'Inativo'
       and filiacao_excluida is not true
       and inativo_em = (v_h.desfiliacao_data + time '12:00') at time zone 'America/Sao_Paulo';
    if not found then
      raise exception 'A condição da pessoa mudou depois desta desfiliação. Corrija pela ficha do filiado.';
    end if;
  end loop;

  update public.filiacao_vinculos
     set data_desfiliacao = null,
         data_saida_demissao = (v_h.desfiliacao_antes ->> 'data_saida_demissao')::date,
         desfiliacao_motivo = v_h.desfiliacao_antes ->> 'desfiliacao_motivo'
   where id = v_v.id;

  update public.juridico_homologacoes
     set desfiliacao_situacao = null, desfiliacao_modo = null, desfiliacao_vinculo_id = null, desfiliacao_data = null,
         desfiliacao_obs = null, desfiliacao_antes = null, desfiliacao_decidida_em = null, desfiliacao_decidida_por = null,
         desfiliacao_desfeita_em = now(), updated_at = now()
   where id = p_homologacao;

  return jsonb_build_object(
    'filiado_id', v_v.filiado_id,
    'reativados', (select coalesce(jsonb_agg(x ->> 'id'), '[]'::jsonb) from jsonb_array_elements(coalesce(v_h.desfiliacao_antes -> 'inativados', '[]'::jsonb)) x));
end $$;

-- 6. Lista com filtro de situação ----------------------------------------------------------

drop function if exists public.juridico_homologacoes_pagina(uuid, text, integer, text, uuid, text, text, text, integer, integer);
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
  p_deslocamento integer default 0,
  p_situacao text default null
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
       and (coalesce(p_situacao, '') = ''
            or (p_situacao in ('com_ressalvas', 'recusada') and h.resultado = p_situacao)
            or (p_situacao = 'irregularidade' and exists (
                  select 1 from public.juridico_homologacao_irregularidades i
                   where i.homologacao_id = h.id and i.situacao = 'aberta'))
            or (p_situacao = 'fora_prazo' and greatest(h.data_pagamento, h.data_entrega_documentos) > h.data_demissao + 10))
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

-- Acesso às funções --------------------------------------------------------------------------

do $$
declare f text;
begin
  foreach f in array array[
    'homologacao_verbas_salvar(uuid, uuid, jsonb)',
    'cpf_confiavel(text)',
    'filiacao_cadastros_da_pessoa(uuid, uuid)',
    'homologacao_desfiliacao_candidatos(uuid, uuid)',
    'homologacao_desfiliar(uuid, uuid, uuid, date, text, boolean, text, uuid, text)',
    'homologacao_desfiliacao_desfazer(uuid, uuid)',
    'juridico_homologacoes_pagina(uuid, text, integer, text, uuid, text, text, text, integer, integer, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

comment on function public.homologacao_verbas_salvar(uuid, uuid, jsonb) is 'Troca a lista de verbas da homologação, inteira. Só service role.';
comment on function public.cpf_confiavel(text) is 'CPF só dígitos quando os verificadores conferem; senão, nulo. Mesma regra de cpfConfiavel() no código.';
comment on function public.filiacao_cadastros_da_pessoa(uuid, uuid) is 'O cadastro e os demais cadastros vivos com o mesmo CPF. Só service role.';
comment on function public.homologacao_desfiliacao_candidatos(uuid, uuid) is 'Vínculos abertos que as homologações ainda não tratadas encerrariam. Só service role.';
comment on function public.homologacao_desfiliar(uuid, uuid, uuid, date, text, boolean, text, uuid, text) is 'Encerra o vínculo da homologação e, se pedido, passa a pessoa de Ativo a Inativo. Só service role.';
comment on function public.homologacao_desfiliacao_desfazer(uuid, uuid) is 'Desfaz a desfiliação da homologação, se nada mudou depois. Só service role.';
comment on function public.juridico_homologacoes_pagina(uuid, text, integer, text, uuid, text, text, text, integer, integer, text) is
  'Ids de uma página da lista de homologações (filtros, busca sem acento, ordenação) com o total. Só service role.';

comment on column public.juridico_homologacoes.resultado is 'homologada, com_ressalvas ou recusada; vazio = não informado (registros antigos). [lgpd:trabalhista]';
comment on column public.juridico_homologacoes.ressalvas is 'O que foi ressalvado no termo ou, na recusada, por que não homologou. [lgpd:trabalhista]';
comment on column public.juridico_homologacoes.data_pagamento is 'Dia em que as verbas foram pagas. [lgpd:trabalhista]';
comment on column public.juridico_homologacoes.data_entrega_documentos is 'Dia em que os documentos da rescisão foram entregues. [lgpd:trabalhista]';
comment on column public.juridico_homologacoes.desfiliacao_situacao is 'efetivada ou dispensada; vazio = ninguém decidiu. [lgpd:sensivel_sindical]';
comment on column public.juridico_homologacoes.desfiliacao_modo is 'confirmacao (alguém confirmou) ou automatica (regra da entidade). [lgpd:nenhum]';
comment on column public.juridico_homologacoes.desfiliacao_vinculo_id is 'Vínculo encerrado por esta homologação. [lgpd:sensivel_sindical]';
comment on column public.juridico_homologacoes.desfiliacao_data is 'Data de desfiliação gravada no vínculo. [lgpd:sensivel_sindical]';
comment on column public.juridico_homologacoes.desfiliacao_obs is 'Por que a desfiliação foi dispensada, ou observação de quem confirmou. [lgpd:sensivel_sindical]';
comment on column public.juridico_homologacoes.desfiliacao_antes is 'Como estavam o vínculo e a condição, para desfazer. [lgpd:sensivel_sindical]';
comment on column public.juridico_homologacoes.desfiliacao_decidida_em is 'Quando a desfiliação foi decidida. [lgpd:nenhum]';
comment on column public.juridico_homologacoes.desfiliacao_decidida_por is 'Quem decidiu (na automática, quem registrou a homologação). [lgpd:identificacao]';
comment on column public.juridico_homologacoes.desfiliacao_desfeita_em is 'Quando a desfiliação foi desfeita; com data, a regra automática não age de novo. [lgpd:nenhum]';
comment on table public.juridico_homologacao_verbas is 'Verbas da rescisão: o valor no termo e o valor devido apurado. [lgpd:trabalhista,financeiro|titulares:trabalhadores com rescisão homologada]';
comment on column public.juridico_homologacao_verbas.verba is 'Chave da lista de verbas do sistema. [lgpd:trabalhista]';
comment on column public.juridico_homologacao_verbas.descricao is 'Complemento, obrigatório em "outra". [lgpd:trabalhista]';
comment on column public.juridico_homologacao_verbas.valor_termo is 'Valor que consta no termo de rescisão. [lgpd:financeiro]';
comment on column public.juridico_homologacao_verbas.valor_devido is 'Valor que a entidade apurou como devido. [lgpd:financeiro]';
comment on table public.juridico_homologacao_irregularidades is 'Irregularidades encontradas na rescisão e o que foi feito delas. [lgpd:trabalhista,financeiro|titulares:trabalhadores com rescisão homologada]';
comment on column public.juridico_homologacao_irregularidades.tipo is 'Chave da lista de irregularidades do sistema. [lgpd:trabalhista]';
comment on column public.juridico_homologacao_irregularidades.detalhe is 'Texto livre sobre a irregularidade. [lgpd:trabalhista]';
comment on column public.juridico_homologacao_irregularidades.valor_estimado is 'Quanto o trabalhador deixou de receber, estimado. [lgpd:financeiro]';
comment on column public.juridico_homologacao_irregularidades.valor_recuperado is 'Quanto foi pago depois. [lgpd:financeiro]';
comment on column public.juridico_homologacao_irregularidades.resolucao is 'Como terminou. [lgpd:trabalhista]';
comment on column public.juridico_homologacao_irregularidades.registrada_por is 'Quem registrou. [lgpd:identificacao]';
comment on column public.juridico_homologacao_irregularidades.resolvida_por is 'Quem encerrou. [lgpd:identificacao]';
comment on column public.juridico_configuracoes.homologacao_desfiliacao is 'O que a homologação de filiado faz com a filiação: desligada, confirmacao (propõe) ou automatica. [lgpd:nenhum]';
