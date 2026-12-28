-- Confluir — Ferramentas › Documentos: base da gestão documental (28/12/2026)
--
-- POR QUÊ
--   A área tratava a versão mais recente como a vigente, apagava documento e
--   arquivo em definitivo e tinha uma permissão só para consultar, editar e
--   excluir. O vínculo da versão com o documento era o bubble_id
--   (documento_raw), porque documento_id tinha FK para pessoal_treinamentos.
--   Também faltava base para o documento controlado: texto por partes,
--   aprovação e revisões que não mudam depois de aprovadas.
--
-- COMO
--   1. fa_documentos_versao: documento_id passa a apontar para fa_documentos e
--      é preenchido; `situacao` diz qual é a vigente (uma só por documento).
--      documento_raw continua gravado (o código anterior lê por ele).
--   2. fa_documentos: controlado, tipo, situacao, restrito, visivel_perfil…
--   3. Tabelas novas: partes, departamentos da revisão, aprovações, eventos,
--      acessos, códigos, configuração, ajustes e substitutos.
--   4. Toda troca de situação é uma função (uma transação só), chamada pelo
--      servidor com a entidade (p_emp) e conferida aqui dentro.
--   5. Gatilhos: revisão aprovada não muda, documento controlado não se apaga,
--      aprovação e histórico só recebem acréscimo.
--   6. Permissões ferramentas_documentos_edicao e _gestao; quem tinha
--      ferramentas_documentos recebe as duas.
--   7. Sai o padrão com a entidade fixa em emp_proprietaria_id.
--   O documento controlado fica desligado por entidade
--   (fa_documentos_ajustes.controle_ativo). Idempotente.

-- 1. Versões ------------------------------------------------------------------

alter table public.fa_documentos alter column emp_proprietaria_id drop default;
alter table public.fa_documentos_versao alter column emp_proprietaria_id drop default;
alter table public.fa_documentos_categorias alter column emp_proprietaria_id drop default;
alter table public.fa_documentos alter column created_at set default now();
alter table public.fa_documentos_categorias alter column created_at set default now();

alter table public.fa_documentos
  add column if not exists controlado boolean not null default false,
  add column if not exists tipo text,
  add column if not exists situacao text not null default 'ativo',
  add column if not exists restrito boolean not null default false,
  add column if not exists visivel_perfil boolean not null default false,
  add column if not exists criado_por uuid references public.usuarios(id) on delete set null,
  add column if not exists baixa_em timestamptz,
  add column if not exists baixa_por uuid references public.usuarios(id) on delete set null,
  add column if not exists baixa_motivo text;

alter table public.fa_documentos_versao
  add column if not exists situacao text,
  add column if not exists titulo text,
  add column if not exists revisao integer,
  add column if not exists motivo text,
  add column if not exists config_id uuid,
  add column if not exists norteador_versao_id uuid,
  add column if not exists elaborado_por uuid references public.usuarios(id) on delete set null,
  add column if not exists enviado_por uuid references public.usuarios(id) on delete set null,
  add column if not exists enviado_em timestamptz,
  add column if not exists vigente_desde timestamptz,
  add column if not exists encerrada_em timestamptz,
  add column if not exists hash_conteudo text;

do $$
declare v_ruins integer;
begin
  -- A FK errada sai antes de preencher a coluna.
  if exists (
    select 1 from pg_constraint
     where conrelid = 'public.fa_documentos_versao'::regclass
       and conname = 'fa_documentos_versao_documento_id_fkey'
       and confrelid = 'public.pessoal_treinamentos'::regclass
  ) then
    alter table public.fa_documentos_versao drop constraint fa_documentos_versao_documento_id_fkey;
  end if;

  select count(*) into v_ruins from public.fa_documentos where emp_proprietaria_id is null;
  if v_ruins > 0 then raise exception 'Há % documento(s) sem entidade.', v_ruins; end if;

  update public.fa_documentos_versao v
     set documento_id = d.id
    from public.fa_documentos d
   where v.documento_id is null
     and d.bubble_id = v.documento_raw
     and d.emp_proprietaria_id = v.emp_proprietaria_id;

  select count(*) into v_ruins from public.fa_documentos_versao where documento_id is null;
  if v_ruins > 0 then raise exception 'Há % versão(ões) sem documento correspondente.', v_ruins; end if;

  -- A mais recente vira a vigente; as outras, substituídas.
  with ordem as (
    select id, row_number() over (partition by documento_id order by created_at desc nulls last, id desc) as n
      from public.fa_documentos_versao
     where documento_id in (
       select documento_id from public.fa_documentos_versao group by documento_id having bool_and(situacao is null)
     )
  )
  update public.fa_documentos_versao v
     set situacao = case when o.n = 1 then 'vigente' else 'substituida' end
    from ordem o
   where o.id = v.id;
end $$;

alter table public.fa_documentos alter column emp_proprietaria_id set not null;
alter table public.fa_documentos_versao alter column emp_proprietaria_id set not null;
alter table public.fa_documentos_versao alter column documento_id set not null;
alter table public.fa_documentos_versao alter column situacao set not null;

create unique index if not exists fa_documentos_id_emp_uidx on public.fa_documentos (id, emp_proprietaria_id);
create unique index if not exists fa_documentos_versao_id_emp_uidx on public.fa_documentos_versao (id, emp_proprietaria_id);
create unique index if not exists empresa_departamentos_id_emp_uidx on public.empresa_departamentos (id, emp_proprietaria_id);

alter table public.fa_documentos drop constraint if exists fa_documentos_situacao_check;
alter table public.fa_documentos add constraint fa_documentos_situacao_check
  check (situacao in ('ativo', 'arquivado', 'cancelado', 'obsoleto'));
alter table public.fa_documentos drop constraint if exists fa_documentos_tipo_check;
alter table public.fa_documentos add constraint fa_documentos_tipo_check
  check (
    (controlado and tipo is not null and tipo in ('politica', 'manual', 'procedimento', 'instrucao', 'formulario', 'especificacao_treinamento'))
    or (not controlado and tipo is null)
  );
alter table public.fa_documentos_versao drop constraint if exists fa_documentos_versao_situacao_check;
alter table public.fa_documentos_versao add constraint fa_documentos_versao_situacao_check
  check (situacao in ('rascunho', 'em_aprovacao', 'aguardando_assinatura', 'programada', 'vigente', 'substituida', 'retirada', 'descartada'));
alter table public.fa_documentos_versao drop constraint if exists fa_documentos_versao_documento_fkey;
alter table public.fa_documentos_versao add constraint fa_documentos_versao_documento_fkey
  foreign key (documento_id, emp_proprietaria_id) references public.fa_documentos (id, emp_proprietaria_id);

create unique index if not exists fa_documentos_versao_vigente_uidx
  on public.fa_documentos_versao (documento_id) where situacao = 'vigente';
create unique index if not exists fa_documentos_versao_aberta_uidx
  on public.fa_documentos_versao (documento_id) where situacao in ('rascunho', 'em_aprovacao', 'aguardando_assinatura');
create unique index if not exists fa_documentos_versao_revisao_uidx
  on public.fa_documentos_versao (documento_id, revisao) where revisao is not null and situacao <> 'descartada';
create index if not exists fa_documentos_versao_documento_idx on public.fa_documentos_versao (documento_id, created_at desc);
create index if not exists fa_documentos_versao_situacao_idx on public.fa_documentos_versao (emp_proprietaria_id, situacao);

-- 2. Tabelas novas --------------------------------------------------------------

create table if not exists public.fa_documentos_partes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  versao_id uuid not null,
  chave text not null,
  titulo text not null,
  ordem integer not null,
  texto text,
  omitida boolean not null default false,
  origem text not null default 'pessoa',
  atualizado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fa_documentos_partes_origem_check check (origem in ('pessoa', 'ia', 'sistema')),
  constraint fa_documentos_partes_chave_uk unique (versao_id, chave),
  constraint fa_documentos_partes_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id)
);

create table if not exists public.fa_documentos_versao_departamentos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  versao_id uuid not null,
  departamento_id uuid not null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_versao_departamentos_uk unique (versao_id, departamento_id),
  constraint fa_documentos_versao_departamentos_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id),
  constraint fa_documentos_versao_departamentos_depto_fkey foreign key (departamento_id, emp_proprietaria_id)
    references public.empresa_departamentos (id, emp_proprietaria_id)
);

-- Todos que mexeram na revisão, e não só o último: nenhum deles a aprova.
create table if not exists public.fa_documentos_autores (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  versao_id uuid not null,
  usuario_id uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_autores_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id)
);
create index if not exists fa_documentos_autores_versao_idx on public.fa_documentos_autores (versao_id, usuario_id);

create table if not exists public.fa_documentos_aprovacoes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  versao_id uuid not null,
  usuario_id uuid references public.usuarios(id) on delete set null,
  em_nome_de uuid references public.usuarios(id) on delete set null,
  papel text not null,
  decisao text not null,
  motivo text,
  hash_conteudo text not null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_aprovacoes_papel_check check (papel in ('coordenador', 'maximo', 'alternativo')),
  constraint fa_documentos_aprovacoes_decisao_check check (decisao in ('aprovada', 'devolvida')),
  constraint fa_documentos_aprovacoes_motivo_check check (decisao = 'aprovada' or btrim(coalesce(motivo, '')) <> ''),
  constraint fa_documentos_aprovacoes_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id)
);
create index if not exists fa_documentos_aprovacoes_versao_idx on public.fa_documentos_aprovacoes (versao_id, created_at);

create table if not exists public.fa_documentos_eventos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  documento_id uuid not null,
  versao_id uuid,
  tipo text not null,
  detalhe text,
  usuario_id uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_eventos_documento_fkey foreign key (documento_id, emp_proprietaria_id)
    references public.fa_documentos (id, emp_proprietaria_id) on delete cascade
);
create index if not exists fa_documentos_eventos_documento_idx on public.fa_documentos_eventos (documento_id, created_at desc);

create table if not exists public.fa_documentos_acessos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  documento_id uuid not null,
  usuario_id uuid references public.usuarios(id) on delete cascade,
  departamento_id uuid,
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_acessos_alvo_check check (num_nonnulls(usuario_id, departamento_id) = 1),
  constraint fa_documentos_acessos_documento_fkey foreign key (documento_id, emp_proprietaria_id)
    references public.fa_documentos (id, emp_proprietaria_id) on delete cascade,
  constraint fa_documentos_acessos_depto_fkey foreign key (departamento_id, emp_proprietaria_id)
    references public.empresa_departamentos (id, emp_proprietaria_id)
);
create unique index if not exists fa_documentos_acessos_usuario_uidx on public.fa_documentos_acessos (documento_id, usuario_id) where usuario_id is not null;
create unique index if not exists fa_documentos_acessos_depto_uidx on public.fa_documentos_acessos (documento_id, departamento_id) where departamento_id is not null;

create table if not exists public.fa_documentos_codigos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  documento_id uuid not null,
  codigo text not null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_codigos_documento_fkey foreign key (documento_id, emp_proprietaria_id)
    references public.fa_documentos (id, emp_proprietaria_id)
);
create unique index if not exists fa_documentos_codigos_codigo_uidx on public.fa_documentos_codigos (emp_proprietaria_id, upper(codigo));

create table if not exists public.fa_documentos_config (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  numero integer not null,
  situacao text not null default 'rascunho',
  regras jsonb not null default '{}'::jsonb,
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint fa_documentos_config_situacao_check check (situacao in ('rascunho', 'em_aprovacao', 'vigente', 'substituida', 'descartada')),
  constraint fa_documentos_config_numero_uk unique (emp_proprietaria_id, numero)
);
create unique index if not exists fa_documentos_config_id_emp_uidx on public.fa_documentos_config (id, emp_proprietaria_id);
create unique index if not exists fa_documentos_config_vigente_uidx on public.fa_documentos_config (emp_proprietaria_id) where situacao = 'vigente';

create table if not exists public.fa_documentos_ajustes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null unique references public.empresa(id),
  controle_ativo boolean not null default false,
  aprovador_maximo_id uuid references public.usuarios(id) on delete set null,
  aprovador_alternativo_id uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

create table if not exists public.fa_documentos_substitutos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  titular_id uuid not null references public.usuarios(id) on delete cascade,
  substituto_id uuid not null references public.usuarios(id) on delete cascade,
  inicio date not null,
  fim date not null,
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_substitutos_periodo_check check (fim >= inicio),
  constraint fa_documentos_substitutos_pessoas_check check (titular_id <> substituto_id)
);
create index if not exists fa_documentos_substitutos_titular_idx on public.fa_documentos_substitutos (emp_proprietaria_id, titular_id, fim);

alter table public.fa_documentos_versao drop constraint if exists fa_documentos_versao_config_fkey;
alter table public.fa_documentos_versao add constraint fa_documentos_versao_config_fkey
  foreign key (config_id, emp_proprietaria_id) references public.fa_documentos_config (id, emp_proprietaria_id);
alter table public.fa_documentos_versao drop constraint if exists fa_documentos_versao_norteador_fkey;
alter table public.fa_documentos_versao add constraint fa_documentos_versao_norteador_fkey
  foreign key (norteador_versao_id, emp_proprietaria_id) references public.fa_documentos_versao (id, emp_proprietaria_id);

do $$
declare
  t text;
  -- Partes: o texto já fica na revisão e o histórico, nos eventos; aprovações e
  -- eventos só recebem acréscimo. A auditoria geral cobre o que se altera.
  sem_auditoria text[] := array['fa_documentos_partes', 'fa_documentos_autores', 'fa_documentos_aprovacoes', 'fa_documentos_eventos'];
begin
  foreach t in array array[
    'fa_documentos_partes', 'fa_documentos_versao_departamentos', 'fa_documentos_autores', 'fa_documentos_aprovacoes', 'fa_documentos_eventos',
    'fa_documentos_acessos', 'fa_documentos_codigos', 'fa_documentos_config', 'fa_documentos_ajustes', 'fa_documentos_substitutos'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated
         using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)
         with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)', t);
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
    if not (t = any (sem_auditoria)) then
      execute format('drop trigger if exists auditoria_registrar on public.%I', t);
      execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
    end if;
  end loop;
  foreach t in array array['fa_documentos', 'fa_documentos_versao', 'fa_documentos_categorias'] loop
    execute format('drop trigger if exists auditoria_registrar on public.%I', t);
    execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;

-- 3. Gatilhos -------------------------------------------------------------------

-- Versão nova: completa o vínculo (documento_id ↔ documento_raw) e, no
-- documento comum, decide a situação: vigente; programada, se começa depois de
-- hoje e já há uma vigente; anterior, se a vigência começa antes da atual.
create or replace function public.fa_documentos_versao_preparar()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  d record;
  v_atual record;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.documento_id is null then
    select id into new.documento_id from fa_documentos
     where bubble_id = new.documento_raw and emp_proprietaria_id = new.emp_proprietaria_id;
  end if;
  select id, bubble_id, controlado into d from fa_documentos
   where id = new.documento_id and emp_proprietaria_id = new.emp_proprietaria_id for update;
  if d.id is null then raise exception 'Documento não encontrado.'; end if;
  new.documento_raw := d.bubble_id;

  if d.controlado then
    if new.situacao is distinct from 'rascunho' then
      raise exception 'Documento controlado só recebe revisão nova como rascunho.';
    end if;
    return new;
  end if;
  if new.situacao is not null then
    raise exception 'A situação da versão é definida pelo sistema.';
  end if;

  select id, vigencia_inicio into v_atual from fa_documentos_versao
   where documento_id = d.id and situacao = 'vigente';
  if v_atual.id is not null and new.vigencia_inicio > v_hoje then
    new.situacao := 'programada';
  elsif v_atual.id is not null and new.vigencia_inicio < v_atual.vigencia_inicio then
    new.situacao := 'substituida';
  else
    update fa_documentos_versao set situacao = 'substituida', encerrada_em = now() where id = v_atual.id;
    new.situacao := 'vigente';
    new.vigente_desde := now();
  end if;
  return new;
end $$;

drop trigger if exists versao_preparar on public.fa_documentos_versao;
create trigger versao_preparar before insert on public.fa_documentos_versao
  for each row execute function public.fa_documentos_versao_preparar();

-- Revisão de documento controlado: fora do rascunho o conteúdo não muda; só
-- vira vigente com aprovação registrada; nunca é apagada. As referências a
-- pessoas podem mudar (unificação de contas repetidas).
create or replace function public.fa_documentos_versao_proteger()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  livres text[] := array['situacao', 'enviado_por', 'enviado_em', 'elaborado_por', 'vigente_desde', 'encerrada_em', 'hash_conteudo', 'modified_at'];
begin
  if not exists (select 1 from fa_documentos where id = old.documento_id and controlado) then
    if tg_op = 'DELETE' then return old; end if;
    if new.documento_id is distinct from old.documento_id or new.emp_proprietaria_id is distinct from old.emp_proprietaria_id then
      raise exception 'A versão não muda de documento.';
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Revisão de documento controlado não pode ser apagada.';
  end if;
  if new.documento_id is distinct from old.documento_id or new.emp_proprietaria_id is distinct from old.emp_proprietaria_id then
    raise exception 'A revisão não muda de documento.';
  end if;
  if old.situacao <> 'rascunho' and (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
    raise exception 'Esta revisão não está em rascunho e não pode ser alterada.';
  end if;
  if old.situacao not in ('rascunho', 'em_aprovacao') and new.hash_conteudo is distinct from old.hash_conteudo then
    raise exception 'Esta revisão não está em rascunho e não pode ser alterada.';
  end if;
  if new.situacao is distinct from old.situacao then
    if not (
      (old.situacao = 'rascunho' and new.situacao in ('em_aprovacao', 'descartada'))
      or (old.situacao = 'em_aprovacao' and new.situacao in ('rascunho', 'aguardando_assinatura', 'vigente'))
      or (old.situacao = 'aguardando_assinatura' and new.situacao in ('rascunho', 'vigente'))
      or (old.situacao = 'vigente' and new.situacao = 'substituida')
    ) then
      raise exception 'Mudança de situação não permitida nesta revisão.';
    end if;
    if new.situacao = 'vigente' and not exists (
      select 1 from fa_documentos_aprovacoes a
       where a.versao_id = new.id and a.decisao = 'aprovada' and a.hash_conteudo = new.hash_conteudo
    ) then
      raise exception 'A revisão só entra em vigor depois de aprovada.';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists versao_proteger on public.fa_documentos_versao;
create trigger versao_proteger before update or delete on public.fa_documentos_versao
  for each row execute function public.fa_documentos_versao_proteger();

-- Se a versão vigente de um documento comum for apagada (código anterior), a
-- anterior mais recente volta a valer.
create or replace function public.fa_documentos_versao_apos_apagar()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.situacao = 'vigente' then
    update fa_documentos_versao set situacao = 'vigente', encerrada_em = null
     where id = (select id from fa_documentos_versao
                  where documento_id = old.documento_id and situacao = 'substituida'
                  order by encerrada_em desc nulls last, created_at desc nulls last, id desc limit 1);
  end if;
  return null;
end $$;
drop trigger if exists versao_apos_apagar on public.fa_documentos_versao;
create trigger versao_apos_apagar after delete on public.fa_documentos_versao
  for each row execute function public.fa_documentos_versao_apos_apagar();

create or replace function public.fa_documentos_proteger()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if old.controlado then raise exception 'Documento controlado não pode ser apagado: cancele ou torne obsoleto.'; end if;
    return old;
  end if;
  if new.emp_proprietaria_id is distinct from old.emp_proprietaria_id then
    raise exception 'O documento não muda de entidade.';
  end if;
  if old.controlado and not new.controlado then
    raise exception 'Documento controlado não volta a ser comum.';
  end if;
  if old.controlado and new.situacao = 'arquivado' then
    raise exception 'Documento controlado não é arquivado: cancele ou torne obsoleto.';
  end if;
  return new;
end $$;
drop trigger if exists documento_proteger on public.fa_documentos;
create trigger documento_proteger before update or delete on public.fa_documentos
  for each row execute function public.fa_documentos_proteger();

-- Partes e departamentos: só mudam com a revisão em rascunho.
create or replace function public.fa_documentos_conteudo_congelado()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  v uuid := case when tg_op = 'DELETE' then old.versao_id else new.versao_id end;
  v_situacao text;
begin
  if tg_op = 'UPDATE' then
    if new.versao_id is distinct from old.versao_id then raise exception 'O texto não muda de revisão.'; end if;
    -- Só a referência à pessoa mudou (unificação de contas).
    if (to_jsonb(new) - 'atualizado_por') = (to_jsonb(old) - 'atualizado_por') then return new; end if;
  end if;
  select situacao into v_situacao from fa_documentos_versao where id = v for share;
  if v_situacao is distinct from 'rascunho' then
    raise exception 'Esta revisão não está em rascunho e não pode ser alterada.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists conteudo_congelado on public.fa_documentos_partes;
create trigger conteudo_congelado before insert or update or delete on public.fa_documentos_partes
  for each row execute function public.fa_documentos_conteudo_congelado();
drop trigger if exists conteudo_congelado on public.fa_documentos_versao_departamentos;
create trigger conteudo_congelado before insert or update or delete on public.fa_documentos_versao_departamentos
  for each row execute function public.fa_documentos_conteudo_congelado();

-- Aprovações, eventos e códigos: só acréscimo (a referência à pessoa pode ser
-- unificada). O evento sai em cascata com o documento comum.
create or replace function public.fa_documentos_so_acrescimo()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare pessoas text[] := array['usuario_id', 'em_nome_de'];
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then return old; end if;
    raise exception 'O histórico do documento não pode ser apagado.';
  end if;
  if (to_jsonb(new) - pessoas) is distinct from (to_jsonb(old) - pessoas) then
    raise exception 'O histórico do documento não pode ser alterado.';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['fa_documentos_autores', 'fa_documentos_aprovacoes', 'fa_documentos_eventos', 'fa_documentos_codigos'] loop
    execute format('drop trigger if exists so_acrescimo on public.%I', t);
    execute format('create trigger so_acrescimo before update or delete on public.%I for each row execute function public.fa_documentos_so_acrescimo()', t);
  end loop;
end $$;

-- Autores da revisão: quem abriu, quem mexeu na identificação, quem escreveu
-- alguma parte e quem enviou.
create or replace function public.fa_documento_autor(p_emp uuid, p_versao uuid, p_usuario uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into fa_documentos_autores (emp_proprietaria_id, versao_id, usuario_id)
  select p_emp, p_versao, p_usuario
   where p_usuario is not null
     and not exists (select 1 from fa_documentos_autores where versao_id = p_versao and usuario_id = p_usuario)
$$;
create or replace function public.fa_documentos_partes_autor()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (to_jsonb(new) - 'atualizado_por') is distinct from (to_jsonb(old) - 'atualizado_por') then
    perform fa_documento_autor(new.emp_proprietaria_id, new.versao_id, new.atualizado_por);
  end if;
  return null;
end $$;
drop trigger if exists parte_autor on public.fa_documentos_partes;
create trigger parte_autor after update on public.fa_documentos_partes
  for each row execute function public.fa_documentos_partes_autor();

-- 4. Funções (uma transação por ação) -------------------------------------------

-- Resumo do conteúdo que se aprova: título, tipo, código, revisão, motivo,
-- abrangência e partes. Quem aprova confere o mesmo resumo que leu.
create or replace function public.fa_documento_hash(p_emp uuid, p_versao uuid)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select encode(sha256(convert_to(jsonb_build_object(
    'documento', v.documento_id, 'tipo', d.tipo, 'titulo', v.titulo, 'codigo', v.codigo, 'revisao', v.revisao, 'motivo', v.motivo,
    'departamentos', (select coalesce(jsonb_agg(x.departamento_id order by x.departamento_id), '[]'::jsonb)
                        from fa_documentos_versao_departamentos x where x.versao_id = v.id),
    'partes', (select coalesce(jsonb_agg(jsonb_build_array(p.ordem, p.chave, p.titulo, p.omitida, coalesce(p.texto, '')) order by p.ordem, p.chave), '[]'::jsonb)
                 from fa_documentos_partes p where p.versao_id = v.id)
  )::text, 'UTF8')), 'hex')
  from fa_documentos_versao v join fa_documentos d on d.id = v.documento_id
  where v.id = p_versao and v.emp_proprietaria_id = p_emp
$$;

create or replace function public.fa_documento_evento(p_emp uuid, p_documento uuid, p_versao uuid, p_tipo text, p_detalhe text, p_usuario uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into fa_documentos_eventos (emp_proprietaria_id, documento_id, versao_id, tipo, detalhe, usuario_id)
  values (p_emp, p_documento, p_versao, p_tipo, nullif(btrim(p_detalhe), ''), p_usuario)
$$;

-- Trava o documento da versão e devolve a versão (fila por documento).
create or replace function public.fa_documento_travar(p_emp uuid, p_versao uuid)
returns public.fa_documentos_versao language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao;
begin
  perform 1 from fa_documentos d
    where d.emp_proprietaria_id = p_emp
      and d.id = (select documento_id from fa_documentos_versao where id = p_versao and emp_proprietaria_id = p_emp)
    for update;
  if not found then raise exception 'Versão não encontrada.'; end if;
  select * into v from fa_documentos_versao where id = p_versao and emp_proprietaria_id = p_emp for update;
  return v;
end $$;

-- Documento comum: a versão escolhida passa a valer.
create or replace function public.fa_documento_versao_vigente(p_emp uuid, p_versao uuid, p_usuario uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if exists (select 1 from fa_documentos where id = v.documento_id and controlado) then
    raise exception 'Documento controlado muda de revisão pela aprovação.';
  end if;
  if v.situacao = 'vigente' then return; end if;
  update fa_documentos_versao set situacao = 'substituida', encerrada_em = now()
   where documento_id = v.documento_id and situacao = 'vigente';
  update fa_documentos_versao set situacao = 'vigente', vigente_desde = now(), encerrada_em = null where id = v.id;
  perform fa_documento_evento(p_emp, v.documento_id, v.id, 'versao_vigente', v.nome, p_usuario);
end $$;

-- Documento comum: tira a versão de uso sem apagar o arquivo. Se era a
-- vigente, a anterior mais recente volta a valer.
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
     where documento_id = v.documento_id and situacao = 'substituida'
     order by encerrada_em desc nulls last, created_at desc nulls last, id desc limit 1;
    if v_outra is not null then
      update fa_documentos_versao set situacao = 'vigente', vigente_desde = now(), encerrada_em = null where id = v_outra;
      perform fa_documento_evento(p_emp, v.documento_id, v_outra, 'versao_vigente', null, p_usuario);
    end if;
  end if;
end $$;

-- Versões programadas cuja data chegou (chamada pela tarefa diária).
create or replace function public.fa_documentos_ativar_programadas(p_emp uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_total integer := 0; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for r in
    select distinct on (documento_id) id, documento_id, nome from fa_documentos_versao
     where emp_proprietaria_id = p_emp and situacao = 'programada' and vigencia_inicio <= v_hoje
     order by documento_id, vigencia_inicio desc, created_at desc
  loop
    perform fa_documento_travar(p_emp, r.id);
    if not exists (select 1 from fa_documentos_versao where id = r.id and situacao = 'programada') then continue; end if;
    update fa_documentos_versao set situacao = 'substituida', encerrada_em = now()
     where documento_id = r.documento_id and id <> r.id
       and (situacao = 'vigente' or (situacao = 'programada' and vigencia_inicio <= v_hoje));
    update fa_documentos_versao set situacao = 'vigente', vigente_desde = now() where id = r.id;
    perform fa_documento_evento(p_emp, r.documento_id, r.id, 'versao_vigente', r.nome, null);
    v_total := v_total + 1;
  end loop;
  return v_total;
end $$;

-- Documento controlado: nasce com a revisão 00 em rascunho.
create or replace function public.fa_documento_criar_controlado(
  p_emp uuid, p_usuario uuid, p_titulo text, p_tipo text, p_codigo text, p_restrito boolean, p_departamentos uuid[], p_partes jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_doc uuid; v_versao uuid;
begin
  if not exists (select 1 from fa_documentos_ajustes where emp_proprietaria_id = p_emp and controle_ativo) then
    raise exception 'Os documentos controlados não estão ativos nesta entidade.';
  end if;
  if btrim(coalesce(p_titulo, '')) = '' then raise exception 'Informe o título do documento.'; end if;
  if coalesce(array_length(p_departamentos, 1), 0) = 0 then raise exception 'Escolha pelo menos um departamento.'; end if;
  insert into fa_documentos (documento, bubble_id, emp_proprietaria_id, controlado, tipo, restrito, visivel_perfil, criado_por)
  values (btrim(p_titulo), 'app-' || gen_random_uuid(), p_emp, true, p_tipo, coalesce(p_restrito, false), true, p_usuario)
  returning id into v_doc;
  insert into fa_documentos_versao (documento_id, emp_proprietaria_id, situacao, titulo, codigo, revisao, elaborado_por, sem_vigencia)
  values (v_doc, p_emp, 'rascunho', btrim(p_titulo), nullif(btrim(p_codigo), ''), 0, p_usuario, true)
  returning id into v_versao;
  insert into fa_documentos_versao_departamentos (emp_proprietaria_id, versao_id, departamento_id)
  select p_emp, v_versao, x from (select distinct unnest(p_departamentos) as x) s;
  insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, origem)
  select p_emp, v_versao, e.x ->> 'chave', e.x ->> 'titulo', e.n::int, 'sistema'
    from jsonb_array_elements(p_partes) with ordinality as e(x, n);
  perform fa_documento_autor(p_emp, v_versao, p_usuario);
  perform fa_documento_evento(p_emp, v_doc, v_versao, 'criado', null, p_usuario);
  return v_doc;
end $$;

create or replace function public.fa_documento_abrir_revisao(p_emp uuid, p_documento uuid, p_usuario uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare d fa_documentos; v fa_documentos_versao; v_nova uuid; v_num integer;
begin
  select * into d from fa_documentos where id = p_documento and emp_proprietaria_id = p_emp for update;
  if d.id is null or not d.controlado then raise exception 'Documento não encontrado.'; end if;
  if d.situacao <> 'ativo' then raise exception 'Este documento não está ativo.'; end if;
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'Informe o motivo da revisão.'; end if;
  select id into v_nova from fa_documentos_versao
   where documento_id = d.id and situacao in ('rascunho', 'em_aprovacao', 'aguardando_assinatura');
  if v_nova is not null then raise exception 'Este documento já tem uma revisão em andamento.'; end if;
  select * into v from fa_documentos_versao where documento_id = d.id and situacao = 'vigente';
  if v.id is null then raise exception 'Este documento ainda não tem revisão vigente.'; end if;
  select coalesce(max(revisao), -1) + 1 into v_num from fa_documentos_versao where documento_id = d.id and situacao <> 'descartada';
  insert into fa_documentos_versao (documento_id, emp_proprietaria_id, situacao, titulo, codigo, revisao, motivo, elaborado_por, sem_vigencia, config_id, norteador_versao_id)
  values (d.id, p_emp, 'rascunho', v.titulo, v.codigo, v_num, btrim(p_motivo), p_usuario, true, v.config_id, v.norteador_versao_id)
  returning id into v_nova;
  insert into fa_documentos_versao_departamentos (emp_proprietaria_id, versao_id, departamento_id)
  select p_emp, v_nova, departamento_id from fa_documentos_versao_departamentos where versao_id = v.id;
  insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, texto, omitida, origem)
  select p_emp, v_nova, chave, titulo, ordem, texto, omitida, 'sistema' from fa_documentos_partes where versao_id = v.id;
  perform fa_documento_autor(p_emp, v_nova, p_usuario);
  perform fa_documento_evento(p_emp, d.id, v_nova, 'revisao_aberta', p_motivo, p_usuario);
  return v_nova;
end $$;

-- Cabeçalho do rascunho: título, código e abrangência de uma vez.
create or replace function public.fa_documento_salvar_cabecalho(
  p_emp uuid, p_versao uuid, p_usuario uuid, p_titulo text, p_codigo text, p_motivo text, p_departamentos uuid[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'rascunho' then raise exception 'Esta revisão não está em rascunho e não pode ser alterada.'; end if;
  if btrim(coalesce(p_titulo, '')) = '' then raise exception 'Informe o título do documento.'; end if;
  if coalesce(array_length(p_departamentos, 1), 0) = 0 then raise exception 'Escolha pelo menos um departamento.'; end if;
  update fa_documentos_versao set titulo = btrim(p_titulo), codigo = nullif(btrim(p_codigo), ''),
         motivo = nullif(btrim(p_motivo), ''), modified_at = now() where id = v.id;
  -- Enquanto nunca vigorou, o nome do documento acompanha o rascunho.
  update fa_documentos set documento = btrim(p_titulo), modified_at = now()
   where id = v.documento_id
     and not exists (select 1 from fa_documentos_versao x where x.documento_id = v.documento_id and x.situacao in ('vigente', 'substituida'));
  delete from fa_documentos_versao_departamentos where versao_id = v.id and not (departamento_id = any (p_departamentos));
  insert into fa_documentos_versao_departamentos (emp_proprietaria_id, versao_id, departamento_id)
  select p_emp, v.id, x from (select distinct unnest(p_departamentos) as x) s
  on conflict (versao_id, departamento_id) do nothing;
  perform fa_documento_autor(p_emp, v.id, p_usuario);
end $$;

create or replace function public.fa_documento_enviar(p_emp uuid, p_versao uuid, p_usuario uuid, p_hash text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao; v_hash text; v_dono uuid;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'rascunho' then raise exception 'Esta revisão não está em rascunho.'; end if;
  if v.codigo is null then raise exception 'Informe o código do documento.'; end if;
  if exists (select 1 from fa_documentos_partes where versao_id = v.id and not omitida
              and (btrim(coalesce(texto, '')) = '' or texto ~* '\[PREENCHER')) then
    raise exception 'Há partes sem texto ou com dado a preencher.';
  end if;
  v_hash := fa_documento_hash(p_emp, v.id);
  if v_hash is distinct from p_hash then
    raise exception 'O texto mudou enquanto você conferia. Recarregue a página e confira de novo.';
  end if;
  -- O código fica reservado para este documento e nunca é reaproveitado.
  select documento_id into v_dono from fa_documentos_codigos where emp_proprietaria_id = p_emp and upper(codigo) = upper(v.codigo);
  if v_dono is not null and v_dono <> v.documento_id then
    raise exception 'O código % já foi usado por outro documento.', v.codigo;
  end if;
  if v_dono is null then
    insert into fa_documentos_codigos (emp_proprietaria_id, documento_id, codigo) values (p_emp, v.documento_id, v.codigo);
  end if;
  update fa_documentos_versao set situacao = 'em_aprovacao', enviado_por = p_usuario, enviado_em = now(), hash_conteudo = v_hash where id = v.id;
  perform fa_documento_autor(p_emp, v.id, p_usuario);
  perform fa_documento_evento(p_emp, v.documento_id, v.id, 'enviado', null, p_usuario);
exception when unique_violation then
  raise exception 'Este código já foi usado por outro documento.';
end $$;

create or replace function public.fa_documento_voltar_rascunho(p_emp uuid, p_versao uuid, p_usuario uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'em_aprovacao' then raise exception 'Esta revisão não está em aprovação.'; end if;
  update fa_documentos_versao set situacao = 'rascunho', hash_conteudo = null where id = v.id;
  perform fa_documento_evento(p_emp, v.documento_id, v.id, 'retirado_da_aprovacao', null, p_usuario);
end $$;

-- A decisão. Quem pode decidir é resolvido pelo servidor (coordenação, cargo
-- máximo, substituto); aqui se garante que não é autor nem conta de função e
-- que o texto aprovado é o que foi lido.
create or replace function public.fa_documento_decidir(
  p_emp uuid, p_versao uuid, p_usuario uuid, p_em_nome_de uuid, p_papel text, p_decisao text, p_motivo text, p_hash text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao; v_hash text;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'em_aprovacao' then raise exception 'Esta revisão não está mais em aprovação.'; end if;
  if not exists (
    select 1 from usuarios u where u.id = p_usuario and u.emp_proprietaria_id = p_emp
       and u.conta_funcao is not true and u.inativo is not true and u.deletado is not true
  ) then
    raise exception 'A decisão precisa ser de uma pessoa ativa desta entidade.';
  end if;
  if p_usuario is not distinct from v.elaborado_por or p_usuario is not distinct from v.enviado_por
     or exists (select 1 from fa_documentos_autores where versao_id = v.id and usuario_id = p_usuario) then
    raise exception 'Quem elaborou o documento não pode aprová-lo.';
  end if;
  v_hash := fa_documento_hash(p_emp, v.id);
  if v_hash is distinct from p_hash or v_hash is distinct from v.hash_conteudo then
    raise exception 'O texto mudou enquanto você conferia. Recarregue a página e confira de novo.';
  end if;
  insert into fa_documentos_aprovacoes (emp_proprietaria_id, versao_id, usuario_id, em_nome_de, papel, decisao, motivo, hash_conteudo)
  values (p_emp, v.id, p_usuario, nullif(p_em_nome_de, p_usuario), p_papel, p_decisao, nullif(btrim(p_motivo), ''), v_hash);
  if p_decisao = 'devolvida' then
    update fa_documentos_versao set situacao = 'rascunho', hash_conteudo = null where id = v.id;
    perform fa_documento_evento(p_emp, v.documento_id, v.id, 'devolvido', p_motivo, p_usuario);
    return;
  end if;
  update fa_documentos_versao set situacao = 'substituida', encerrada_em = now()
   where documento_id = v.documento_id and situacao = 'vigente';
  update fa_documentos_versao set situacao = 'vigente', vigente_desde = now() where id = v.id;
  update fa_documentos set documento = v.titulo, codigo = v.codigo, modified_at = now() where id = v.documento_id;
  perform fa_documento_evento(p_emp, v.documento_id, v.id, 'aprovado', p_motivo, p_usuario);
end $$;

-- Descarta o rascunho. Documento que nunca vigorou fica cancelado.
create or replace function public.fa_documento_descartar(p_emp uuid, p_versao uuid, p_usuario uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'rascunho' then raise exception 'Só um rascunho pode ser descartado.'; end if;
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'Informe o motivo.'; end if;
  update fa_documentos_versao set situacao = 'descartada', encerrada_em = now() where id = v.id;
  perform fa_documento_evento(p_emp, v.documento_id, v.id, 'descartado', p_motivo, p_usuario);
  if not exists (select 1 from fa_documentos_versao where documento_id = v.documento_id and situacao in ('vigente', 'substituida')) then
    update fa_documentos set situacao = 'cancelado', baixa_em = now(), baixa_por = p_usuario, baixa_motivo = btrim(p_motivo) where id = v.documento_id;
    perform fa_documento_evento(p_emp, v.documento_id, null, 'cancelado', p_motivo, p_usuario);
  end if;
end $$;

create or replace function public.fa_documento_obsoletar(p_emp uuid, p_documento uuid, p_usuario uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare d fa_documentos;
begin
  select * into d from fa_documentos where id = p_documento and emp_proprietaria_id = p_emp for update;
  if d.id is null or not d.controlado then raise exception 'Documento não encontrado.'; end if;
  if d.situacao <> 'ativo' then raise exception 'Este documento não está ativo.'; end if;
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'Informe o motivo.'; end if;
  if exists (select 1 from fa_documentos_versao where documento_id = d.id and situacao in ('rascunho', 'em_aprovacao', 'aguardando_assinatura')) then
    raise exception 'Há uma revisão em andamento: descarte-a antes.';
  end if;
  update fa_documentos_versao set situacao = 'substituida', encerrada_em = now() where documento_id = d.id and situacao = 'vigente';
  if not found then raise exception 'Este documento não tem revisão vigente.'; end if;
  update fa_documentos set situacao = 'obsoleto', baixa_em = now(), baixa_por = p_usuario, baixa_motivo = btrim(p_motivo) where id = d.id;
  perform fa_documento_evento(p_emp, d.id, null, 'obsoleto', p_motivo, p_usuario);
end $$;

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

-- 5. Permissões -----------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'permissoes' and column_name = 'ferramentas_documentos_gestao'
  ) then
    alter table public.permissoes add column if not exists ferramentas_documentos_edicao boolean default false;
    alter table public.permissoes add column ferramentas_documentos_gestao boolean default false;
    update public.permissoes
       set ferramentas_documentos_edicao = true, ferramentas_documentos_gestao = true
     where ferramentas_documentos = true;
    insert into public.perfil_permissoes (perfil_id, emp_proprietaria_id, chave)
    select distinct pp.perfil_id, pp.emp_proprietaria_id, c.chave
      from public.perfil_permissoes pp
      cross join (values ('ferramentas_documentos_edicao'), ('ferramentas_documentos_gestao')) as c(chave)
     where pp.chave = 'ferramentas_documentos'
       and not exists (select 1 from public.perfil_permissoes x where x.perfil_id = pp.perfil_id and x.chave = c.chave);
  end if;
end $$;

-- 6. Comentários ----------------------------------------------------------------

comment on column public.permissoes.ferramentas_documentos is 'Ferramentas › Documentos: consultar a área, com versões anteriores e arquivados. [lgpd:nenhum]';
comment on column public.permissoes.ferramentas_documentos_edicao is 'Ferramentas › Documentos: criar documentos, incluir versões e redigir revisões. [lgpd:nenhum]';
comment on column public.permissoes.ferramentas_documentos_gestao is 'Ferramentas › Documentos: categorias, acesso restrito, exibição no Meu perfil e arquivamento. [lgpd:nenhum]';

comment on column public.fa_documentos.codigo is 'Código da revisão vigente (documento controlado).';
comment on column public.fa_documentos.controlado is 'Documento controlado: texto por partes, aprovação e revisões numeradas. Falso = arquivo comum (alvará, certidão, estatuto).';
comment on column public.fa_documentos.tipo is 'Tipo do documento controlado: politica, manual, procedimento, instrucao, formulario ou especificacao_treinamento.';
comment on column public.fa_documentos.situacao is 'ativo; arquivado (comum, fora de uso); cancelado (controlado que nunca vigorou); obsoleto (controlado que saiu de vigor sem substituto).';
comment on column public.fa_documentos.restrito is 'Só abre para quem está em fa_documentos_acessos, para o autor e para quem aprova.';
comment on column public.fa_documentos.visivel_perfil is 'Aparece em Meu perfil › Documentos para todos com acesso ao painel.';
comment on column public.fa_documentos.criado_por is 'Quem criou o documento. [lgpd:identificacao]';
comment on column public.fa_documentos.baixa_por is 'Quem arquivou, cancelou ou tornou obsoleto. [lgpd:identificacao]';
comment on column public.fa_documentos.baixa_motivo is 'Motivo do arquivamento, cancelamento ou obsolescência.';
comment on table public.fa_documentos_versao is 'Versões (arquivos) dos documentos comuns e revisões dos controlados. Uma vigente por documento. [lgpd:nenhum]';
comment on column public.fa_documentos_versao.documento_id is 'Documento da versão (fa_documentos.id).';
comment on column public.fa_documentos_versao.documento_raw is 'bubble_id do documento; mantido em sintonia com documento_id para o código anterior.';
comment on column public.fa_documentos_versao.situacao is 'rascunho, em_aprovacao, aguardando_assinatura, programada (começa a valer depois), vigente, substituida, retirada (comum, fora de uso) ou descartada.';
comment on column public.fa_documentos_versao.titulo is 'Título aprovado nesta revisão (controlado).';
comment on column public.fa_documentos_versao.revisao is 'Número da revisão (controlado), a partir de 0.';
comment on column public.fa_documentos_versao.motivo is 'Motivo da revisão (controlado).';
comment on column public.fa_documentos_versao.config_id is 'Regras (fa_documentos_config) seguidas por esta revisão.';
comment on column public.fa_documentos_versao.norteador_versao_id is 'Revisão do procedimento norteador seguida por esta revisão.';
comment on column public.fa_documentos_versao.elaborado_por is 'Quem elaborou a revisão. [lgpd:identificacao]';
comment on column public.fa_documentos_versao.enviado_por is 'Quem enviou para aprovação. [lgpd:identificacao]';
comment on column public.fa_documentos_versao.hash_conteudo is 'Resumo SHA-256 do conteúdo enviado e aprovado.';

comment on table public.fa_documentos_partes is 'Texto das revisões dos documentos controlados, por parte (Objetivo, Abrangência…). [lgpd:nenhum]';
comment on column public.fa_documentos_partes.texto is 'Texto formatado (lib/oficio-formatacao.ts).';
comment on column public.fa_documentos_partes.origem is 'pessoa, ia ou sistema.';
comment on column public.fa_documentos_partes.atualizado_por is 'Quem escreveu por último. [lgpd:identificacao]';
comment on table public.fa_documentos_versao_departamentos is 'Departamentos abrangidos por cada revisão; definem quem aprova. [lgpd:nenhum]';
comment on table public.fa_documentos_autores is 'Quem mexeu em cada revisão controlada; nenhum deles a aprova. Só recebe acréscimo. [lgpd:identificacao|titulares:funcionarios,diretores]';
comment on column public.fa_documentos_autores.usuario_id is 'Autor. [lgpd:identificacao]';
comment on table public.fa_documentos_aprovacoes is 'Decisões sobre as revisões (aprovada ou devolvida); só recebe acréscimo. [lgpd:identificacao|titulares:funcionarios,diretores]';
comment on column public.fa_documentos_aprovacoes.usuario_id is 'Quem decidiu. [lgpd:identificacao]';
comment on column public.fa_documentos_aprovacoes.em_nome_de is 'Titular substituído, quando quem decidiu foi o substituto. [lgpd:identificacao]';
comment on column public.fa_documentos_aprovacoes.papel is 'coordenador, maximo (cargo máximo) ou alternativo.';
comment on table public.fa_documentos_eventos is 'Histórico de cada documento; só recebe acréscimo. [lgpd:identificacao|titulares:funcionarios,diretores]';
comment on column public.fa_documentos_eventos.usuario_id is 'Quem fez; vazio quando foi o sistema. [lgpd:identificacao]';
comment on table public.fa_documentos_acessos is 'Pessoas e departamentos que abrem um documento restrito. [lgpd:identificacao|titulares:funcionarios,diretores]';
comment on column public.fa_documentos_acessos.usuario_id is 'Pessoa autorizada. [lgpd:identificacao]';
comment on table public.fa_documentos_codigos is 'Códigos já usados por cada documento, inclusive antigos; nunca reaproveitados. [lgpd:nenhum]';
comment on table public.fa_documentos_config is 'Regras da gestão documental da entidade, por versão. [lgpd:nenhum]';
comment on table public.fa_documentos_ajustes is 'Gestão documental da entidade: documentos controlados ligados e quem ocupa hoje o cargo máximo e a alternância. [lgpd:identificacao|titulares:diretores]';
comment on column public.fa_documentos_ajustes.aprovador_maximo_id is 'Pessoa que ocupa hoje o cargo máximo. [lgpd:identificacao]';
comment on column public.fa_documentos_ajustes.aprovador_alternativo_id is 'Decide quando o autor é o cargo máximo. [lgpd:identificacao]';
comment on table public.fa_documentos_substitutos is 'Substituto de quem aprova documentos, por período. [lgpd:identificacao|titulares:funcionarios,diretores]';
comment on column public.fa_documentos_substitutos.titular_id is 'Quem aprova. [lgpd:identificacao]';
comment on column public.fa_documentos_substitutos.substituto_id is 'Quem decide no período. [lgpd:identificacao]';
