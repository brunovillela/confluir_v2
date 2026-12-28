-- Confluir — Ferramentas › Documentos: regras da entidade e procedimento norteador (28/12/2026)
--
-- POR QUÊ
--   A Onda 1 deixou a base do documento controlado (partes, aprovação,
--   revisões), mas cada entidade ainda não tinha como definir as próprias
--   regras: siglas, código, partes usadas, quem aprova, prazos e assinatura.
--   Sem elas, o código era livre e nada garantia que o procedimento escrito
--   dissesse o mesmo que o sistema faz.
--
-- COMO
--   1. fa_documentos_config guarda as regras por versão. A situação dela
--      acompanha a da revisão do procedimento norteador (gatilho): as regras
--      só entram em vigor junto com o texto aprovado, e depois não mudam.
--   2. O procedimento norteador é um documento controlado marcado
--      (fa_documentos.norteador). As partes geradas ficam travadas.
--   3. Documento controlado só nasce com regras em vigor, e cada revisão
--      registra as regras e a revisão do norteador que seguiu.
--   4. Numeração por série (fa_documentos_contadores).
--   5. Assinatura opcional do cargo máximo depois da aprovação, por tipo.
--   6. Formulários padrão (fa_documentos.formulario_padrao), um por entidade.
--   As funções que mudaram de assinatura aceitam as chamadas do código
--   anterior (parâmetros novos têm padrão). Idempotente.

-- 1. Colunas e tabelas ----------------------------------------------------------

alter table public.fa_documentos
  add column if not exists norteador boolean not null default false,
  add column if not exists formulario_padrao text;
alter table public.fa_documentos_versao
  add column if not exists numero integer;
alter table public.fa_documentos_partes
  add column if not exists travada boolean not null default false;
alter table public.fa_documentos_config
  add column if not exists motivo text,
  add column if not exists modelo integer;

alter table public.fa_documentos drop constraint if exists fa_documentos_norteador_check;
alter table public.fa_documentos add constraint fa_documentos_norteador_check
  check (not norteador or (controlado and tipo = 'procedimento'));
create unique index if not exists fa_documentos_norteador_uidx
  on public.fa_documentos (emp_proprietaria_id) where norteador and situacao = 'ativo';
create unique index if not exists fa_documentos_formulario_padrao_uidx
  on public.fa_documentos (emp_proprietaria_id, formulario_padrao) where formulario_padrao is not null;
create unique index if not exists fa_documentos_config_aberta_uidx
  on public.fa_documentos_config (emp_proprietaria_id) where situacao in ('rascunho', 'em_aprovacao');

create table if not exists public.fa_documentos_contadores (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  serie text not null,
  ultimo integer not null default 0,
  created_at timestamptz not null default now(),
  constraint fa_documentos_contadores_serie_uk unique (emp_proprietaria_id, serie)
);

create table if not exists public.fa_documentos_assinaturas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  versao_id uuid not null,
  usuario_id uuid references public.usuarios(id) on delete set null,
  em_nome_de uuid references public.usuarios(id) on delete set null,
  cargo text not null,
  hash_conteudo text not null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_assinaturas_versao_uk unique (versao_id),
  constraint fa_documentos_assinaturas_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id)
);

do $$
declare t text;
begin
  foreach t in array array['fa_documentos_contadores', 'fa_documentos_assinaturas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated
         using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)
         with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)', t);
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    -- Só as funções abaixo escrevem; a entidade apenas lê.
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;
drop trigger if exists so_acrescimo on public.fa_documentos_assinaturas;
create trigger so_acrescimo before update or delete on public.fa_documentos_assinaturas
  for each row execute function public.fa_documentos_so_acrescimo();

-- 2. Gatilhos -------------------------------------------------------------------

-- Regras: só mudam em rascunho. A situação acompanha a revisão do norteador
-- (gatilho config_acompanha); direto, só o rascunho sem revisão é descartado.
create or replace function public.fa_documentos_config_proteger()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare livres text[] := array['situacao', 'criado_por', 'updated_at'];
begin
  if tg_op = 'DELETE' then raise exception 'As regras dos documentos não podem ser apagadas.'; end if;
  if new.emp_proprietaria_id is distinct from old.emp_proprietaria_id or new.numero is distinct from old.numero then
    raise exception 'As regras não mudam de entidade nem de número.';
  end if;
  if old.situacao <> 'rascunho' and (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
    raise exception 'Estas regras não estão em rascunho e não podem ser alteradas.';
  end if;
  if new.situacao is distinct from old.situacao and pg_trigger_depth() < 2
     and not (old.situacao = 'rascunho' and new.situacao = 'descartada'
              and not exists (select 1 from fa_documentos_versao where config_id = old.id and situacao <> 'descartada')) then
    raise exception 'As regras mudam de situação com a revisão do procedimento.';
  end if;
  return new;
end $$;
drop trigger if exists config_proteger on public.fa_documentos_config;
create trigger config_proteger before update or delete on public.fa_documentos_config
  for each row execute function public.fa_documentos_config_proteger();

create or replace function public.fa_documentos_config_acompanha()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.situacao is distinct from old.situacao and new.config_id is not null
     and exists (select 1 from fa_documentos where id = new.documento_id and norteador) then
    update fa_documentos_config
       set situacao = case new.situacao when 'aguardando_assinatura' then 'em_aprovacao' else new.situacao end, updated_at = now()
     where id = new.config_id and emp_proprietaria_id = new.emp_proprietaria_id;
  end if;
  return null;
end $$;
drop trigger if exists config_acompanha on public.fa_documentos_versao;
create trigger config_acompanha after update of situacao on public.fa_documentos_versao
  for each row execute function public.fa_documentos_config_acompanha();

-- Documento: o norteador não troca de papel.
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
  if new.norteador is distinct from old.norteador then
    raise exception 'O procedimento de documentos não troca de papel.';
  end if;
  if new.norteador and new.restrito then
    raise exception 'O procedimento de documentos vale para todos e não pode ser restrito.';
  end if;
  if old.norteador and new.situacao = 'obsoleto' then
    raise exception 'O procedimento de documentos não fica obsoleto: abra uma revisão dele.';
  end if;
  return new;
end $$;

-- Partes: o texto gerado das regras só muda pela gravação das regras.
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
  if tg_table_name = 'fa_documentos_partes' and tg_op <> 'INSERT'
     and coalesce(current_setting('confluir.gera_procedimento', true), '') <> '1' then
    if (to_jsonb(old) ->> 'travada')::boolean then
      raise exception 'Este texto sai das regras: altere as regras para mudá-lo.';
    end if;
  end if;
  select situacao into v_situacao from fa_documentos_versao where id = v for share;
  if v_situacao is distinct from 'rascunho' then
    raise exception 'Esta revisão não está em rascunho e não pode ser alterada.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Revisão devolvida por quem assinaria volta a rascunho e perde o resumo.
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
  if old.situacao not in ('rascunho', 'em_aprovacao') and new.hash_conteudo is distinct from old.hash_conteudo
     and not (old.situacao = 'aguardando_assinatura' and new.situacao = 'rascunho' and new.hash_conteudo is null) then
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
    if new.situacao = 'vigente' and old.situacao = 'aguardando_assinatura' and not exists (
      select 1 from fa_documentos_assinaturas a where a.versao_id = new.id and a.hash_conteudo = new.hash_conteudo
    ) then
      raise exception 'A revisão só entra em vigor depois de assinada.';
    end if;
  end if;
  return new;
end $$;

-- 3. Funções --------------------------------------------------------------------

-- Regras em vigor e a revisão do norteador que as aprovou.
create or replace function public.fa_documento_regras_vigentes(p_emp uuid, out config_id uuid, out norteador_versao_id uuid, out regras jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, v.id, c.regras
    from fa_documentos_config c
    left join fa_documentos_versao v on v.config_id = c.id and v.situacao = 'vigente'
     and exists (select 1 from fa_documentos d where d.id = v.documento_id and d.norteador)
   where c.emp_proprietaria_id = p_emp and c.situacao = 'vigente'
$$;

-- Próximo número da série. Olha também os códigos que já existem com o mesmo
-- começo (inclusive de documento cancelado), para nunca sugerir um repetido.
create or replace function public.fa_documento_proximo_numero(p_emp uuid, p_serie text, p_prefixo text)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v integer; v_usado integer;
begin
  if not exists (select 1 from fa_documentos_ajustes where emp_proprietaria_id = p_emp and controle_ativo) then
    raise exception 'Os documentos controlados não estão ativos nesta entidade.';
  end if;
  insert into fa_documentos_contadores (emp_proprietaria_id, serie) values (p_emp, p_serie)
  on conflict (emp_proprietaria_id, serie) do nothing;
  select ultimo into v from fa_documentos_contadores where emp_proprietaria_id = p_emp and serie = p_serie for update;
  select coalesce(max(substr(codigo, length(p_prefixo) + 1)::integer), 0) into v_usado from (
    select codigo from fa_documentos_codigos where emp_proprietaria_id = p_emp
    union all
    select codigo from fa_documentos_versao where emp_proprietaria_id = p_emp and codigo is not null
  ) x where upper(left(codigo, length(p_prefixo))) = upper(p_prefixo) and substr(codigo, length(p_prefixo) + 1) ~ '^[0-9]{1,6}$';
  v := greatest(v, v_usado) + 1;
  update fa_documentos_contadores set ultimo = v where emp_proprietaria_id = p_emp and serie = p_serie;
  return v;
end $$;

-- Abre a mudança das regras: cópia das vigentes ou, na primeira vez, das
-- últimas descartadas.
create or replace function public.fa_documentos_config_abrir(p_emp uuid, p_usuario uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_regras jsonb; v_vigente boolean;
begin
  -- Fila por entidade: dois cliques não abrem duas mudanças.
  perform 1 from fa_documentos_ajustes where emp_proprietaria_id = p_emp and controle_ativo for update;
  if not found then raise exception 'Os documentos controlados não estão ativos nesta entidade.'; end if;
  select id into v_id from fa_documentos_config where emp_proprietaria_id = p_emp and situacao in ('rascunho', 'em_aprovacao');
  if v_id is not null then return v_id; end if;
  select regras, situacao = 'vigente' into v_regras, v_vigente from fa_documentos_config
   where emp_proprietaria_id = p_emp and situacao in ('vigente', 'descartada')
   order by (situacao = 'vigente') desc, numero desc limit 1;
  if v_vigente and btrim(coalesce(p_motivo, '')) = '' then raise exception 'Informe o motivo da mudança.'; end if;
  insert into fa_documentos_config (emp_proprietaria_id, numero, regras, criado_por, motivo, updated_at)
  values (p_emp, (select coalesce(max(numero), 0) + 1 from fa_documentos_config where emp_proprietaria_id = p_emp),
          coalesce(v_regras, '{}'::jsonb), p_usuario, nullif(btrim(p_motivo), ''), now())
  returning id into v_id;
  return v_id;
end $$;

-- Grava as regras e, se o procedimento já foi gerado (ou p_gerar), o texto
-- dele, na mesma transação: texto e regra nunca divergem.
create or replace function public.fa_documentos_config_gravar(
  p_emp uuid, p_usuario uuid, p_config uuid, p_carimbo timestamptz, p_regras jsonb, p_modelo integer, p_gerar boolean,
  p_titulo text, p_codigo text, p_numero integer, p_revisao integer, p_motivo text, p_partes jsonb, p_departamentos uuid[])
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare c fa_documentos_config; v fa_documentos_versao; v_doc uuid; v_novo boolean := false; e record;
begin
  select * into c from fa_documentos_config where id = p_config and emp_proprietaria_id = p_emp for update;
  if c.id is null then raise exception 'Regras não encontradas.'; end if;
  if c.situacao <> 'rascunho' then raise exception 'Estas regras não estão em rascunho e não podem ser alteradas.'; end if;
  if c.updated_at is distinct from p_carimbo then
    raise exception 'Outra pessoa alterou as regras depois que você abriu a tela. Recarregue a página e confira.';
  end if;
  update fa_documentos_config set regras = p_regras, modelo = p_modelo, updated_at = clock_timestamp() where id = c.id;

  select * into v from fa_documentos_versao where config_id = c.id and situacao = 'rascunho'
     and exists (select 1 from fa_documentos d where d.id = documento_id and d.norteador) for update;
  if v.id is null and not p_gerar then return null; end if;

  if v.id is null then
    select id into v_doc from fa_documentos where emp_proprietaria_id = p_emp and norteador and situacao = 'ativo' for update;
    if v_doc is null then
      v_novo := true;
      insert into fa_documentos (documento, bubble_id, emp_proprietaria_id, controlado, tipo, norteador, visivel_perfil, criado_por)
      values (btrim(p_titulo), 'app-' || gen_random_uuid(), p_emp, true, 'procedimento', true, true, p_usuario)
      returning id into v_doc;
    end if;
    insert into fa_documentos_versao (documento_id, emp_proprietaria_id, situacao, titulo, codigo, numero, revisao, motivo, elaborado_por, sem_vigencia, config_id)
    values (v_doc, p_emp, 'rascunho', btrim(p_titulo), p_codigo, p_numero,
            case when v_novo then p_revisao
                 else (select coalesce(max(revisao), -1) + 1 from fa_documentos_versao where documento_id = v_doc and situacao <> 'descartada') end,
            coalesce(c.motivo, p_motivo), p_usuario, true, c.id)
    returning * into v;
    -- O texto complementar segue o da revisão vigente.
    insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, texto, omitida, origem)
    select p_emp, v.id, p.chave, p.titulo, p.ordem, p.texto, p.omitida, 'sistema'
      from fa_documentos_partes p join fa_documentos_versao x on x.id = p.versao_id
     where x.documento_id = v_doc and x.situacao = 'vigente' and not p.travada;
    perform fa_documento_evento(p_emp, v_doc, v.id, case when v_novo then 'criado' else 'revisao_aberta' end, coalesce(c.motivo, p_motivo), p_usuario);
  else
    v_doc := v.documento_id;
    update fa_documentos_versao set titulo = btrim(p_titulo), codigo = p_codigo, numero = p_numero, modified_at = now(),
           -- Na primeira emissão, a revisão e o motivo vêm das regras.
           revisao = case when exists (select 1 from fa_documentos_versao x where x.documento_id = v_doc and x.situacao in ('vigente', 'substituida'))
                          then revisao else p_revisao end,
           motivo = coalesce(c.motivo, p_motivo)
     where id = v.id;
  end if;
  update fa_documentos set documento = btrim(p_titulo), modified_at = now()
   where id = v_doc and not exists (select 1 from fa_documentos_versao x where x.documento_id = v_doc and x.situacao in ('vigente', 'substituida'));

  delete from fa_documentos_versao_departamentos where versao_id = v.id and not (departamento_id = any (p_departamentos));
  insert into fa_documentos_versao_departamentos (emp_proprietaria_id, versao_id, departamento_id)
  select p_emp, v.id, x from (select distinct unnest(p_departamentos) as x) s
  on conflict (versao_id, departamento_id) do nothing;

  perform set_config('confluir.gera_procedimento', '1', true);
  delete from fa_documentos_partes where versao_id = v.id
     and chave not in (select x ->> 'chave' from jsonb_array_elements(p_partes) x);
  for e in select x, n::int as n from jsonb_array_elements(p_partes) with ordinality as j(x, n) loop
    insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, texto, omitida, travada, origem)
    values (p_emp, v.id, e.x ->> 'chave', e.x ->> 'titulo', e.n, nullif(e.x ->> 'texto', ''),
            coalesce((e.x ->> 'omitida')::boolean, false), coalesce((e.x ->> 'travada')::boolean, false), 'sistema')
    on conflict (versao_id, chave) do update
      set titulo = excluded.titulo, ordem = excluded.ordem,
          -- A parte livre fica como a pessoa escreveu.
          texto = case when excluded.travada then excluded.texto else fa_documentos_partes.texto end,
          omitida = case when excluded.travada then excluded.omitida else fa_documentos_partes.omitida end,
          travada = excluded.travada, updated_at = clock_timestamp(), atualizado_por = p_usuario
      where (fa_documentos_partes.titulo, fa_documentos_partes.ordem, fa_documentos_partes.travada) is distinct from (excluded.titulo, excluded.ordem, excluded.travada)
         or (excluded.travada and (fa_documentos_partes.texto, fa_documentos_partes.omitida) is distinct from (excluded.texto, excluded.omitida));
  end loop;
  perform set_config('confluir.gera_procedimento', '', true);
  perform fa_documento_autor(p_emp, v.id, p_usuario);
  return v_doc;
end $$;

-- Documento controlado: nasce com as regras em vigor. Com p_formulario, é um
-- formulário padrão do sistema: um por entidade, sem autor.
drop function if exists public.fa_documento_criar_controlado(uuid, uuid, text, text, text, boolean, uuid[], jsonb);
create or replace function public.fa_documento_criar_controlado(
  p_emp uuid, p_usuario uuid, p_titulo text, p_tipo text, p_codigo text, p_restrito boolean, p_departamentos uuid[], p_partes jsonb,
  p_numero integer default null, p_formulario text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_doc uuid; v_versao uuid; r record;
begin
  if not exists (select 1 from fa_documentos_ajustes where emp_proprietaria_id = p_emp and controle_ativo) then
    raise exception 'Os documentos controlados não estão ativos nesta entidade.';
  end if;
  select * into r from fa_documento_regras_vigentes(p_emp);
  if r.config_id is null then
    raise exception 'Antes de criar documentos controlados, a entidade precisa aprovar o procedimento com as regras.';
  end if;
  if btrim(coalesce(p_titulo, '')) = '' then raise exception 'Informe o título do documento.'; end if;
  if coalesce(array_length(p_departamentos, 1), 0) = 0 then raise exception 'Escolha pelo menos um departamento.'; end if;
  if p_formulario is not null then
    perform 1 from fa_documentos_ajustes where emp_proprietaria_id = p_emp for update;
    select id into v_doc from fa_documentos where emp_proprietaria_id = p_emp and formulario_padrao = p_formulario;
    if v_doc is not null then return v_doc; end if;
  end if;
  insert into fa_documentos (documento, bubble_id, emp_proprietaria_id, controlado, tipo, restrito, visivel_perfil, criado_por, formulario_padrao)
  values (btrim(p_titulo), 'app-' || gen_random_uuid(), p_emp, true, p_tipo, coalesce(p_restrito, false), true, p_usuario, p_formulario)
  returning id into v_doc;
  insert into fa_documentos_versao (documento_id, emp_proprietaria_id, situacao, titulo, codigo, numero, revisao, elaborado_por, sem_vigencia, config_id, norteador_versao_id)
  values (v_doc, p_emp, 'rascunho', btrim(p_titulo), nullif(btrim(p_codigo), ''), p_numero,
          coalesce((r.regras ->> 'primeiraRevisao')::integer, 0), p_usuario, true, r.config_id, r.norteador_versao_id)
  returning id into v_versao;
  insert into fa_documentos_versao_departamentos (emp_proprietaria_id, versao_id, departamento_id)
  select p_emp, v_versao, x from (select distinct unnest(p_departamentos) as x) s;
  insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, texto, origem)
  select p_emp, v_versao, e.x ->> 'chave', e.x ->> 'titulo', e.n::int, nullif(e.x ->> 'texto', ''), 'sistema'
    from jsonb_array_elements(p_partes) with ordinality as e(x, n);
  perform fa_documento_autor(p_emp, v_versao, p_usuario);
  perform fa_documento_evento(p_emp, v_doc, v_versao, 'criado', null, p_usuario);
  return v_doc;
end $$;

-- Rascunho pelas regras em vigor: partes, código e a revisão do norteador.
-- Parte que saiu das regras só é retirada se estiver vazia, não se aplicar ou
-- repetir a revisão vigente; com texto novo, fica para a pessoa decidir.
create or replace function public.fa_documento_aplicar_regras(p_emp uuid, p_versao uuid, p_usuario uuid, p_codigo text, p_numero integer, p_partes jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao; r record;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'rascunho' then raise exception 'Esta revisão não está em rascunho e não pode ser alterada.'; end if;
  if exists (select 1 from fa_documentos where id = v.documento_id and norteador) then
    raise exception 'O procedimento de documentos muda pelas regras.';
  end if;
  select * into r from fa_documento_regras_vigentes(p_emp);
  if r.config_id is null then raise exception 'A entidade ainda não tem regras em vigor.'; end if;
  update fa_documentos_versao set config_id = r.config_id, norteador_versao_id = r.norteador_versao_id,
         codigo = nullif(btrim(p_codigo), ''), numero = p_numero, modified_at = now() where id = v.id;
  delete from fa_documentos_partes p where p.versao_id = v.id
     and p.chave not in (select x ->> 'chave' from jsonb_array_elements(p_partes) x)
     and (p.omitida or btrim(coalesce(p.texto, '')) = '' or exists (
       select 1 from fa_documentos_partes a join fa_documentos_versao va on va.id = a.versao_id
        where va.documento_id = v.documento_id and va.situacao = 'vigente' and a.chave = p.chave and a.texto is not distinct from p.texto));
  insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, origem)
  select p_emp, v.id, e.x ->> 'chave', e.x ->> 'titulo', e.n::int, 'sistema'
    from jsonb_array_elements(p_partes) with ordinality as e(x, n)
  on conflict (versao_id, chave) do update set titulo = excluded.titulo, ordem = excluded.ordem
    where (fa_documentos_partes.titulo, fa_documentos_partes.ordem) is distinct from (excluded.titulo, excluded.ordem);
end $$;

drop function if exists public.fa_documento_abrir_revisao(uuid, uuid, uuid, text);
create or replace function public.fa_documento_abrir_revisao(
  p_emp uuid, p_documento uuid, p_usuario uuid, p_motivo text, p_codigo text default null, p_numero integer default null, p_partes jsonb default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare d fa_documentos; v fa_documentos_versao; v_nova uuid; v_num integer;
begin
  select * into d from fa_documentos where id = p_documento and emp_proprietaria_id = p_emp for update;
  if d.id is null or not d.controlado then raise exception 'Documento não encontrado.'; end if;
  if d.norteador then raise exception 'A revisão deste procedimento começa pelas regras.'; end if;
  if d.situacao <> 'ativo' then raise exception 'Este documento não está ativo.'; end if;
  if btrim(coalesce(p_motivo, '')) = '' then raise exception 'Informe o motivo da revisão.'; end if;
  select id into v_nova from fa_documentos_versao
   where documento_id = d.id and situacao in ('rascunho', 'em_aprovacao', 'aguardando_assinatura');
  if v_nova is not null then raise exception 'Este documento já tem uma revisão em andamento.'; end if;
  select * into v from fa_documentos_versao where documento_id = d.id and situacao = 'vigente';
  if v.id is null then raise exception 'Este documento ainda não tem revisão vigente.'; end if;
  select coalesce(max(revisao), -1) + 1 into v_num from fa_documentos_versao where documento_id = d.id and situacao <> 'descartada';
  insert into fa_documentos_versao (documento_id, emp_proprietaria_id, situacao, titulo, codigo, numero, revisao, motivo, elaborado_por, sem_vigencia, config_id, norteador_versao_id)
  values (d.id, p_emp, 'rascunho', v.titulo, v.codigo, v.numero, v_num, btrim(p_motivo), p_usuario, true, v.config_id, v.norteador_versao_id)
  returning id into v_nova;
  insert into fa_documentos_versao_departamentos (emp_proprietaria_id, versao_id, departamento_id)
  select p_emp, v_nova, departamento_id from fa_documentos_versao_departamentos where versao_id = v.id;
  insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, texto, omitida, origem)
  select p_emp, v_nova, chave, titulo, ordem, texto, omitida, 'sistema' from fa_documentos_partes where versao_id = v.id;
  if p_partes is not null then
    perform fa_documento_aplicar_regras(p_emp, v_nova, p_usuario, p_codigo, p_numero, p_partes);
  end if;
  perform fa_documento_autor(p_emp, v_nova, p_usuario);
  perform fa_documento_evento(p_emp, d.id, v_nova, 'revisao_aberta', p_motivo, p_usuario);
  return v_nova;
end $$;

-- O mesmo, pedido pela pessoa num rascunho que ficou com regras antigas.
create or replace function public.fa_documento_atualizar_rascunho(p_emp uuid, p_versao uuid, p_usuario uuid, p_codigo text, p_numero integer, p_partes jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_doc uuid;
begin
  perform fa_documento_aplicar_regras(p_emp, p_versao, p_usuario, p_codigo, p_numero, p_partes);
  select documento_id into v_doc from fa_documentos_versao where id = p_versao and emp_proprietaria_id = p_emp;
  perform fa_documento_autor(p_emp, p_versao, p_usuario);
  perform fa_documento_evento(p_emp, v_doc, p_versao, 'regras_atualizadas', null, p_usuario);
end $$;

drop function if exists public.fa_documento_salvar_cabecalho(uuid, uuid, uuid, text, text, text, uuid[]);
create or replace function public.fa_documento_salvar_cabecalho(
  p_emp uuid, p_versao uuid, p_usuario uuid, p_titulo text, p_codigo text, p_motivo text, p_departamentos uuid[], p_numero integer default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'rascunho' then raise exception 'Esta revisão não está em rascunho e não pode ser alterada.'; end if;
  if exists (select 1 from fa_documentos where id = v.documento_id and norteador) then
    raise exception 'O procedimento de documentos muda pelas regras.';
  end if;
  if btrim(coalesce(p_titulo, '')) = '' then raise exception 'Informe o título do documento.'; end if;
  if coalesce(array_length(p_departamentos, 1), 0) = 0 then raise exception 'Escolha pelo menos um departamento.'; end if;
  if exists (select 1 from fa_documentos_codigos where emp_proprietaria_id = p_emp and upper(codigo) = upper(btrim(p_codigo)) and documento_id <> v.documento_id)
     or exists (select 1 from fa_documentos_versao where emp_proprietaria_id = p_emp and upper(codigo) = upper(btrim(p_codigo))
                 and documento_id <> v.documento_id and situacao <> 'descartada') then
    raise exception 'O código % já está em outro documento.', btrim(p_codigo);
  end if;
  update fa_documentos_versao set titulo = btrim(p_titulo), codigo = nullif(btrim(p_codigo), ''), numero = p_numero,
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
declare v fa_documentos_versao; v_hash text; v_dono uuid; v_norteador boolean; v_config uuid;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'rascunho' then raise exception 'Esta revisão não está em rascunho.'; end if;
  if v.codigo is null then raise exception 'Informe o código do documento.'; end if;
  select norteador into v_norteador from fa_documentos where id = v.documento_id;
  if not v_norteador then
    select config_id into v_config from fa_documento_regras_vigentes(p_emp);
    if v_config is not null and v.config_id is distinct from v_config then
      raise exception 'As regras dos documentos mudaram: atualize o rascunho antes de enviar.';
    end if;
  end if;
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
  if v_dono is not null and v_dono <> v.documento_id and not (v_norteador and exists (
       -- O norteador recomeçado retoma o código do que foi cancelado sem vigorar.
       select 1 from fa_documentos where id = v_dono and norteador and situacao = 'cancelado')) then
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
  if v.situacao not in ('em_aprovacao', 'aguardando_assinatura') then raise exception 'Esta revisão não está em aprovação.'; end if;
  update fa_documentos_versao set situacao = 'rascunho', hash_conteudo = null where id = v.id;
  perform fa_documento_evento(p_emp, v.documento_id, v.id, 'retirado_da_aprovacao', null, p_usuario);
end $$;

create or replace function public.fa_documento_conferir_pessoa(p_emp uuid, p_usuario uuid)
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (
    select 1 from usuarios u where u.id = p_usuario and u.emp_proprietaria_id = p_emp
       and u.conta_funcao is not true and u.inativo is not true and u.deletado is not true
  ) then
    raise exception 'A decisão precisa ser de uma pessoa ativa desta entidade.';
  end if;
end $$;

-- A revisão entra em vigor e a anterior sai, na mesma transação.
create or replace function public.fa_documento_vigorar(p_emp uuid, p_versao uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao;
begin
  select * into v from fa_documentos_versao where id = p_versao and emp_proprietaria_id = p_emp;
  if v.id is null then raise exception 'Versão não encontrada.'; end if;
  update fa_documentos_versao set situacao = 'substituida', encerrada_em = now()
   where documento_id = v.documento_id and situacao = 'vigente';
  update fa_documentos_versao set situacao = 'vigente', vigente_desde = now() where id = v.id;
  update fa_documentos set documento = v.titulo, codigo = v.codigo, modified_at = now() where id = v.documento_id;
end $$;

-- A decisão. Quem pode decidir é resolvido pelo servidor (coordenação, cargo
-- máximo, substituto); aqui se garante que não é conta de função, que não é
-- autor (salvo se as regras em vigor permitem) e que o texto aprovado é o que
-- foi lido. Quem assinaria pode devolver em vez de assinar.
create or replace function public.fa_documento_decidir(
  p_emp uuid, p_versao uuid, p_usuario uuid, p_em_nome_de uuid, p_papel text, p_decisao text, p_motivo text, p_hash text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao; v_hash text; v_assina boolean;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'em_aprovacao' and not (v.situacao = 'aguardando_assinatura' and p_decisao = 'devolvida') then
    raise exception 'Esta revisão não está mais em aprovação.';
  end if;
  perform fa_documento_conferir_pessoa(p_emp, p_usuario);
  if v.situacao = 'em_aprovacao'
     and (p_usuario is not distinct from v.elaborado_por or p_usuario is not distinct from v.enviado_por
          or exists (select 1 from fa_documentos_autores where versao_id = v.id and usuario_id = p_usuario))
     and coalesce((select (regras #>> '{aprova,autor}')::boolean from fa_documento_regras_vigentes(p_emp)), false) is not true then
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
  select coalesce(c.regras -> 'assinatura', '[]'::jsonb) ? d.tipo into v_assina
    from fa_documentos d left join fa_documentos_config c on c.id = v.config_id where d.id = v.documento_id;
  perform fa_documento_evento(p_emp, v.documento_id, v.id, 'aprovado', p_motivo, p_usuario);
  if v_assina then
    update fa_documentos_versao set situacao = 'aguardando_assinatura' where id = v.id;
  else
    perform fa_documento_vigorar(p_emp, v.id);
  end if;
end $$;

-- Assinatura do cargo máximo em nome da entidade: põe a revisão em vigor.
create or replace function public.fa_documento_assinar(p_emp uuid, p_versao uuid, p_usuario uuid, p_em_nome_de uuid, p_cargo text, p_hash text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao; v_hash text;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'aguardando_assinatura' then raise exception 'Esta revisão não está aguardando assinatura.'; end if;
  perform fa_documento_conferir_pessoa(p_emp, p_usuario);
  v_hash := fa_documento_hash(p_emp, v.id);
  if v_hash is distinct from p_hash or v_hash is distinct from v.hash_conteudo then
    raise exception 'O texto mudou enquanto você conferia. Recarregue a página e confira de novo.';
  end if;
  insert into fa_documentos_assinaturas (emp_proprietaria_id, versao_id, usuario_id, em_nome_de, cargo, hash_conteudo)
  values (p_emp, v.id, p_usuario, nullif(p_em_nome_de, p_usuario), p_cargo, v_hash);
  perform fa_documento_evento(p_emp, v.documento_id, v.id, 'assinado', p_cargo, p_usuario);
  perform fa_documento_vigorar(p_emp, v.id);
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

-- 4. Comentários ----------------------------------------------------------------

comment on column public.fa_documentos.norteador is 'Procedimento com as regras da gestão documental, gerado da configuração. Um ativo por entidade.';
comment on column public.fa_documentos.formulario_padrao is 'Chave do formulário padrão criado pelo sistema (ficha_presenca). Um de cada por entidade.';
comment on column public.fa_documentos_versao.numero is 'Número sequencial usado no código, sem siglas nem zeros. Vazio quando o código veio de fora.';
comment on column public.fa_documentos_partes.travada is 'Texto gerado das regras: só muda quando as regras mudam.';
comment on column public.fa_documentos_config.motivo is 'Motivo da mudança das regras; vira o motivo da revisão do procedimento.';
comment on column public.fa_documentos_config.modelo is 'Versão do modelo de texto que gerou o procedimento.';
comment on column public.fa_documentos_config.regras is 'Siglas, código, partes, quem elabora e aprova, prazos e assinatura. Congeladas ao sair do rascunho. Não guarda pessoas.';
comment on table public.fa_documentos_contadores is 'Último número usado em cada sequência de códigos. [lgpd:nenhum]';
comment on table public.fa_documentos_assinaturas is 'Assinatura eletrônica do cargo máximo em nome da entidade, por revisão; só recebe acréscimo. [lgpd:identificacao|titulares:diretores]';
comment on column public.fa_documentos_assinaturas.usuario_id is 'Quem assinou. [lgpd:identificacao]';
comment on column public.fa_documentos_assinaturas.em_nome_de is 'Titular substituído, quando quem assinou foi o substituto. [lgpd:identificacao]';
comment on column public.fa_documentos_assinaturas.cargo is 'Cargo com que assinou, como nas regras da revisão.';
