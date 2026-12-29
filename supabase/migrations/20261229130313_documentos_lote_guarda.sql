-- Confluir — Documentos: envio em lote, prazos de guarda e descarte autorizado (29/12/2026)
--
-- POR QUÊ
--   Cada PDF entrava por um formulário próprio, e as versões antigas ficavam
--   guardadas para sempre, sem prazo nem registro de quem decidiu eliminá-las.
--
-- COMO
--   1. fa_documentos_lotes e _lote_itens: espera do envio em lote. Nada vira
--      documento antes de uma pessoa conferir; o que sobra sai em 30 dias.
--   2. fa_documentos_categorias.guarda/guarda_meses: prazo por categoria. Com
--      mais de uma, vale o maior, e "permanente" prevalece. Sem prazo, nunca vence.
--   3. fa_documentos_guarda(p_emp): fonte única do que já pode ser descartado. Só
--      documento comum, versão fora de uso (ou documento arquivado). Conta do
--      fim do uso; nas versões antigas sem essa data, da inclusão da seguinte.
--      Impedem: bloqueio por processo (lgpd_bloqueios_litigio), estar na Base
--      de informações e ser citada por revisão em vigor ou em andamento.
--   4. fa_documentos_descartes e _descarte_itens: termo do descarte, com cópia do
--      que foi eliminado. fa_documento_descartar confere tudo de novo com o
--      documento travado; o servidor apaga o arquivo e confirma item a item.
--   5. Versão descartada não abre, não volta a valer e não é promovida quando
--      a vigente sai. Documento controlado nunca entra no descarte.
--   Nenhum prazo vem preenchido: sem escolha da entidade, nada muda. Idempotente.

-- 1. Envio em lote --------------------------------------------------------------

create table if not exists public.fa_documentos_lotes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  criado_por uuid not null references public.usuarios(id) on delete cascade,
  com_ia boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists fa_documentos_lotes_id_emp_uidx on public.fa_documentos_lotes (id, emp_proprietaria_id);
create index if not exists fa_documentos_lotes_autor_idx on public.fa_documentos_lotes (emp_proprietaria_id, criado_por, created_at desc);

create table if not exists public.fa_documentos_lote_itens (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  lote_id uuid not null,
  ordem integer not null,
  nome_arquivo text not null,
  caminho text not null,
  situacao text not null default 'esperando',
  reservado_em timestamptz,
  sugestao jsonb,
  aviso text,
  documento_id uuid references public.fa_documentos(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_lote_itens_situacao_check
    check (situacao in ('esperando', 'lendo', 'pronto', 'incluindo', 'incluido', 'retirado')),
  constraint fa_documentos_lote_itens_lote_fkey foreign key (lote_id, emp_proprietaria_id)
    references public.fa_documentos_lotes (id, emp_proprietaria_id) on delete cascade
);
create unique index if not exists fa_documentos_lote_itens_caminho_uidx on public.fa_documentos_lote_itens (caminho);
create index if not exists fa_documentos_lote_itens_lote_idx on public.fa_documentos_lote_itens (lote_id, ordem);

-- 2. Prazo de guarda por categoria ------------------------------------------------

alter table public.fa_documentos_categorias
  add column if not exists guarda text,
  add column if not exists guarda_meses integer;
alter table public.fa_documentos_categorias drop constraint if exists fa_documentos_categorias_guarda_check;
alter table public.fa_documentos_categorias add constraint fa_documentos_categorias_guarda_check check (
  (guarda is null and guarda_meses is null)
  or (guarda = 'permanente' and guarda_meses is null)
  or (guarda = 'prazo' and guarda_meses is not null and guarda_meses between 1 and 1200)
);

-- 3. Termos de descarte -----------------------------------------------------------

create table if not exists public.fa_documentos_descartes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  numero integer not null,
  motivo text not null,
  autorizado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_descartes_numero_key unique (emp_proprietaria_id, numero)
);
create unique index if not exists fa_documentos_descartes_id_emp_uidx on public.fa_documentos_descartes (id, emp_proprietaria_id);

create table if not exists public.fa_documentos_descarte_itens (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  descarte_id uuid not null,
  documento_id uuid not null,
  versao_id uuid not null,
  titulo text not null,
  versao text,
  categorias text not null,
  prazo_meses integer not null,
  fim_em date not null,
  venceu_em date not null,
  arquivo_url text not null,
  apagado_em timestamptz,
  constraint fa_documentos_descarte_itens_versao_key unique (versao_id),
  constraint fa_documentos_descarte_itens_descarte_fkey foreign key (descarte_id, emp_proprietaria_id)
    references public.fa_documentos_descartes (id, emp_proprietaria_id),
  constraint fa_documentos_descarte_itens_documento_fkey foreign key (documento_id, emp_proprietaria_id)
    references public.fa_documentos (id, emp_proprietaria_id),
  constraint fa_documentos_descarte_itens_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id)
);
create index if not exists fa_documentos_descarte_itens_descarte_idx on public.fa_documentos_descarte_itens (descarte_id);
create index if not exists fa_documentos_descarte_itens_pendentes_idx
  on public.fa_documentos_descarte_itens (emp_proprietaria_id) where apagado_em is null;

alter table public.fa_documentos_versao add column if not exists descarte_id uuid;
alter table public.fa_documentos_versao drop constraint if exists fa_documentos_versao_descarte_fkey;
alter table public.fa_documentos_versao add constraint fa_documentos_versao_descarte_fkey
  foreign key (descarte_id, emp_proprietaria_id) references public.fa_documentos_descartes (id, emp_proprietaria_id);

do $$
declare t text;
begin
  foreach t in array array['fa_documentos_lotes', 'fa_documentos_lote_itens', 'fa_documentos_descartes', 'fa_documentos_descarte_itens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated
         using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)
         with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)', t);
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
  grant select, insert, update, delete on public.fa_documentos_lotes, public.fa_documentos_lote_itens to authenticated;
  -- O termo só nasce pela função do descarte.
  grant select on public.fa_documentos_descartes, public.fa_documentos_descarte_itens to authenticated;
end $$;

-- O termo não se altera: só a confirmação de que o arquivo saiu, uma vez, e a
-- referência à pessoa (unificação de contas repetidas).
create or replace function public.fa_documentos_descarte_proteger()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare livres text[] := array['autorizado_por', 'apagado_em'];
begin
  if tg_op = 'DELETE' then raise exception 'O termo de descarte não pode ser apagado.'; end if;
  if (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres)
     or ((to_jsonb(old) ->> 'apagado_em') is not null and to_jsonb(new) -> 'apagado_em' is distinct from to_jsonb(old) -> 'apagado_em') then
    raise exception 'O termo de descarte não pode ser alterado.';
  end if;
  return new;
end $$;
drop trigger if exists termo_proteger on public.fa_documentos_descartes;
create trigger termo_proteger before update or delete on public.fa_documentos_descartes
  for each row execute function public.fa_documentos_descarte_proteger();
drop trigger if exists termo_proteger on public.fa_documentos_descarte_itens;
create trigger termo_proteger before update or delete on public.fa_documentos_descarte_itens
  for each row execute function public.fa_documentos_descarte_proteger();

-- 4. Versão descartada --------------------------------------------------------------

-- À parte de versao_proteger, que segue cuidando das revisões controladas.
create or replace function public.fa_documentos_versao_descartada()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if old.descarte_id is not null then raise exception 'O registro de uma versão descartada não pode ser apagado.'; end if;
    return old;
  end if;
  if old.descarte_id is null then
    if new.descarte_id is null then return new; end if;
    if exists (select 1 from fa_documentos where id = new.documento_id and controlado) then
      raise exception 'Documento controlado não entra no descarte.';
    end if;
  elsif new.descarte_id is distinct from old.descarte_id
     or (new.arquivo_url is not null and new.arquivo_url is distinct from old.arquivo_url) then
    raise exception 'O arquivo desta versão foi descartado.';
  end if;
  if new.situacao in ('vigente', 'programada') then
    raise exception 'O arquivo desta versão foi descartado, e ela não pode voltar a valer.';
  end if;
  return new;
end $$;
drop trigger if exists versao_descartada on public.fa_documentos_versao;
create trigger versao_descartada before update or delete on public.fa_documentos_versao
  for each row execute function public.fa_documentos_versao_descartada();

-- As duas promoções automáticas pulam a versão descartada.
create or replace function public.fa_documentos_versao_apos_apagar()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.situacao = 'vigente' then
    update fa_documentos_versao set situacao = 'vigente', encerrada_em = null
     where id = (select id from fa_documentos_versao
                  where documento_id = old.documento_id and situacao = 'substituida' and descarte_id is null
                  order by encerrada_em desc nulls last, created_at desc nulls last, id desc limit 1);
  end if;
  return null;
end $$;

create or replace function public.fa_documento_versao_retirar(p_emp uuid, p_versao uuid, p_usuario uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao; v_outra uuid;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if exists (select 1 from fa_documentos where id = v.documento_id and controlado) then
    raise exception 'Revisão de documento controlado não é retirada.';
  end if;
  if v.situacao = 'retirada' then return; end if;
  update fa_documentos_versao set situacao = 'retirada', encerrada_em = now() where id = v.id;
  perform fa_documento_evento(p_emp, v.documento_id, v.id, 'versao_retirada', v.nome, p_usuario);
  if v.situacao = 'vigente' then
    select id into v_outra from fa_documentos_versao
     where documento_id = v.documento_id and situacao = 'substituida' and descarte_id is null
     order by encerrada_em desc nulls last, created_at desc nulls last, id desc limit 1;
    if v_outra is not null then
      update fa_documentos_versao set situacao = 'vigente', vigente_desde = now(), encerrada_em = null where id = v_outra;
      perform fa_documento_evento(p_emp, v.documento_id, v_outra, 'versao_vigente', null, p_usuario);
    end if;
  end if;
end $$;

-- 5. Guarda e descarte ----------------------------------------------------------------

-- Versões de documento comum que já saíram de uso e ainda têm arquivo.
create or replace function public.fa_documentos_guarda(p_emp uuid)
returns table (
  documento_id uuid, versao_id uuid, titulo text, versao text, restrito boolean, categorias text,
  permanente boolean, prazo_meses integer, fim_em date, vence_em date, impedimento text)
language sql stable security definer set search_path = public, pg_temp as $$
  with fora as (
    select d.id as documento_id, v.id as versao_id, coalesce(nullif(btrim(d.documento), ''), '(sem título)') as titulo,
           v.nome as versao, d.restrito, v.arquivo_url,
           greatest(
             case when v.situacao = 'vigente' then d.baixa_em else coalesce(
               v.encerrada_em,
               (select min(n.created_at) from fa_documentos_versao n where n.documento_id = v.documento_id and n.created_at > v.created_at)
             ) end,
             case when v.sem_vigencia is true then null else v.vigencia_termino::timestamp at time zone 'America/Sao_Paulo' end
           ) as fim
      from fa_documentos_versao v
      join fa_documentos d on d.id = v.documento_id
     where v.emp_proprietaria_id = p_emp and d.emp_proprietaria_id = p_emp
       and not d.controlado and v.arquivo_url is not null and v.descarte_id is null
       and (v.situacao in ('substituida', 'retirada') or (v.situacao = 'vigente' and d.situacao = 'arquivado'))
  ), regra as (
    select j.documento_id, string_agg(c.nome, ', ' order by c.nome) as categorias,
           coalesce(bool_or(c.guarda = 'permanente'), false) as permanente, max(c.guarda_meses) as meses
      from fa_documentos_categorias_junction j
      join fa_documentos_categorias c on c.id = j.categoria_id and c.emp_proprietaria_id = p_emp
     group by j.documento_id
  )
  select f.documento_id, f.versao_id, f.titulo, f.versao, f.restrito, coalesce(r.categorias, ''),
         coalesce(r.permanente, false), r.meses, (f.fim at time zone 'America/Sao_Paulo')::date,
         case when coalesce(r.permanente, false) then null
              else ((f.fim at time zone 'America/Sao_Paulo')::date + make_interval(months => r.meses))::date end,
         case
           when exists (select 1 from lgpd_bloqueios_litigio b
                         where b.emp_proprietaria_id = p_emp and b.encerrado_em is null
                           and ((b.tabela = 'fa_documentos' and b.registro_id = f.documento_id)
                             or (b.tabela = 'fa_documentos_versao' and b.registro_id = f.versao_id))) then 'processo'
           when exists (select 1 from fa_documentos_fontes x where x.documento_id = f.documento_id and x.emp_proprietaria_id = p_emp) then 'base'
           when exists (select 1 from fa_documentos_citacoes x join fa_documentos_versao q on q.id = x.versao_id
                         where x.fonte_versao_id = f.versao_id
                           and q.situacao in ('rascunho', 'em_aprovacao', 'aguardando_assinatura', 'vigente')) then 'citada'
           when f.arquivo_url ~ '^(https?:)?//' then 'externo'
           when exists (select 1 from fa_documentos_versao o where o.arquivo_url = f.arquivo_url and o.id <> f.versao_id) then 'compartilhado'
         end
    from fora f left join regra r on r.documento_id = f.documento_id
$$;

-- Autoriza o descarte e grava o termo. Depois disto a versão já não abre; o
-- servidor apaga cada arquivo e confirma (fa_documento_descarte_confirmar).
create or replace function public.fa_documento_descartar(p_emp uuid, p_usuario uuid, p_versoes uuid[], p_motivo text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ids uuid[] := array(select distinct x from unnest(p_versoes) as x where x is not null);
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_termo uuid; v_num integer; r record; v_feitos integer := 0;
begin
  if coalesce(array_length(v_ids, 1), 0) = 0 then raise exception 'Escolha pelo menos um arquivo.'; end if;
  if array_length(v_ids, 1) > 100 then raise exception 'Descarte no máximo 100 arquivos por vez.'; end if;
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'Informe o motivo do descarte.'; end if;
  if not exists (select 1 from usuarios where id = p_usuario and emp_proprietaria_id = p_emp) then raise exception 'Pessoa não encontrada.'; end if;

  -- Trava os documentos sempre na mesma ordem, antes de conferir.
  perform 1 from fa_documentos d
    where d.emp_proprietaria_id = p_emp
      and d.id in (select v.documento_id from fa_documentos_versao v where v.id = any (v_ids) and v.emp_proprietaria_id = p_emp)
    order by d.id for update;
  perform pg_advisory_xact_lock(hashtextextended('fa_documentos_descartes:' || p_emp::text, 0));
  select coalesce(max(numero), 0) + 1 into v_num from fa_documentos_descartes where emp_proprietaria_id = p_emp;
  insert into fa_documentos_descartes (emp_proprietaria_id, numero, motivo, autorizado_por)
  values (p_emp, v_num, btrim(p_motivo), p_usuario) returning id into v_termo;

  insert into fa_documentos_descarte_itens
    (emp_proprietaria_id, descarte_id, documento_id, versao_id, titulo, versao, categorias, prazo_meses, fim_em, venceu_em, arquivo_url)
  select p_emp, v_termo, g.documento_id, g.versao_id, g.titulo, g.versao, g.categorias, g.prazo_meses, g.fim_em, g.vence_em, v.arquivo_url
    from fa_documentos_guarda(p_emp) g join fa_documentos_versao v on v.id = g.versao_id
   where g.versao_id = any (v_ids) and g.impedimento is null and g.vence_em <= v_hoje;
  get diagnostics v_feitos = row_count;
  if v_feitos <> array_length(v_ids, 1) then
    raise exception 'A lista mudou: algum arquivo já não pode ser descartado. Atualize a página e confira de novo.';
  end if;

  for r in select versao_id, documento_id, versao from fa_documentos_descarte_itens where descarte_id = v_termo loop
    -- A cópia do texto (se um dia esteve na Base de informações) sai junto.
    delete from fa_documentos_fonte_paginas where versao_id = r.versao_id;
    update fa_documentos_versao
       set descarte_id = v_termo,
           encerrada_em = case when situacao = 'vigente' then now() else encerrada_em end,
           situacao = case when situacao = 'vigente' then 'retirada' else situacao end
     where id = r.versao_id;
    perform fa_documento_evento(p_emp, r.documento_id, r.versao_id, 'arquivo_eliminado', concat_ws(' · ', r.versao, 'termo ' || v_num), p_usuario);
  end loop;
  return v_termo;
end $$;

-- O arquivo saiu do armazenamento.
create or replace function public.fa_documento_descarte_confirmar(p_emp uuid, p_item uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_versao uuid;
begin
  update fa_documentos_descarte_itens set apagado_em = now()
   where id = p_item and emp_proprietaria_id = p_emp and apagado_em is null returning versao_id into v_versao;
  if v_versao is null then return; end if;
  update fa_documentos_versao set arquivo_url = null where id = v_versao and descarte_id is not null;
end $$;

-- Só o servidor chama: as funções recebem a entidade como parâmetro.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and (p.proname like 'fa\_documento\_%' or p.proname like 'fa\_documentos\_%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 6. Comentários ----------------------------------------------------------------------

comment on column public.permissoes.ferramentas_documentos_gestao is 'Ferramentas › Documentos: categorias, prazos de guarda, acesso restrito, exibição no Meu perfil, arquivamento e descarte de arquivos com o prazo vencido. [lgpd:nenhum]';
comment on table public.fa_documentos_lotes is 'Envio de vários PDFs de uma vez, até a pessoa conferir. Sai sozinho depois de 30 dias. [lgpd:identificacao|titulares:usuarios]';
comment on column public.fa_documentos_lotes.criado_por is 'Quem enviou; só essa pessoa vê o envio. [lgpd:identificacao]';
comment on column public.fa_documentos_lotes.com_ia is 'A pessoa pediu a sugestão da IA para título, categoria e vigência.';
comment on table public.fa_documentos_lote_itens is 'PDFs do envio em lote, com a sugestão a conferir. [lgpd:nenhum]';
comment on column public.fa_documentos_lote_itens.nome_arquivo is 'Nome do arquivo enviado (texto livre).';
comment on column public.fa_documentos_lote_itens.caminho is 'Onde o PDF espera no armazenamento.';
comment on column public.fa_documentos_lote_itens.situacao is 'esperando, lendo, pronto, incluindo, incluido ou retirado.';
comment on column public.fa_documentos_lote_itens.reservado_em is 'Quando a leitura ou a inclusão começou, para retomar a que parou.';
comment on column public.fa_documentos_lote_itens.sugestao is 'Título, categorias, vigência e tipo que o arquivo parece ter. Apagada quando o arquivo é incluído.';
comment on column public.fa_documentos_lote_itens.documento_id is 'Documento criado (ou que recebeu a versão).';
comment on column public.fa_documentos_categorias.guarda is 'Prazo de guarda do arquivo fora de uso: prazo, permanente ou vazio (não definido, nunca vence).';
comment on column public.fa_documentos_categorias.guarda_meses is 'Meses de guarda, contados do fim do uso.';
comment on table public.fa_documentos_descartes is 'Termos de descarte: quem autorizou eliminar arquivos com o prazo de guarda vencido. Não se altera nem se apaga. [lgpd:identificacao|titulares:usuarios]';
comment on column public.fa_documentos_descartes.autorizado_por is 'Quem autorizou. [lgpd:identificacao]';
comment on table public.fa_documentos_descarte_itens is 'O que cada termo eliminou, com o prazo aplicado. [lgpd:nenhum]';
comment on column public.fa_documentos_descarte_itens.fim_em is 'Fim do uso, de onde o prazo conta.';
comment on column public.fa_documentos_descarte_itens.apagado_em is 'Quando o arquivo saiu do armazenamento; vazio = falta apagar.';
comment on column public.fa_documentos_versao.descarte_id is 'Termo que eliminou o arquivo desta versão. O registro da versão fica.';
