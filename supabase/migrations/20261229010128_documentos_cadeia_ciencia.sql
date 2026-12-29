-- Confluir — Ferramentas › Documentos: revisão em cadeia e ciência de leitura (28/12/2026)
--
-- POR QUÊ
--   Quando as regras dos documentos mudam, os documentos atingidos precisam ser
--   revisados. Até aqui o sistema só avisava o prazo: abrir a revisão de cada um
--   era trabalho manual. E não havia registro de quem leu a revisão em vigor.
--
-- COMO
--   1. fa_documentos_cadeias / fa_documentos_cadeia_itens: a revisão do
--      procedimento, ao entrar em vigor, registra na mesma transação um item por
--      documento controlado (fa_documento_vigorar). Uma tarefa em segundo plano
--      reserva os itens aos poucos, por tempo limitado, e grava cada etapa: dá
--      para interromper e retomar sem repetir nem duplicar.
--   2. fa_documentos_cadeia_aplicar abre (ou reaproveita) o rascunho e aplica a
--      parte mecânica. O código que já é de outro documento fica em branco.
--      A revisão em aprovação que a mudança atinge volta a rascunho.
--   3. Enquanto o item não foi conferido, o documento não pode ser aprovado
--      pelas regras antigas.
--   4. fa_documentos_mecanicas diz se a revisão só muda código e partes que as
--      regras retiraram. Só essas podem ser aprovadas em lote
--      (fa_documentos_aprovacoes.lote); a decisão continua uma por documento.
--   5. fa_documentos_ciencias: quem confirmou a leitura de qual revisão. Uma
--      revisão que só troca o código não pede nova leitura (leitura_versao_id).
--   6. Parte que volta às regras retoma o texto da revisão em vigor; sugestão da
--      IA que ninguém editou sai com a parte que deixou as regras.
--   O código anterior continua funcionando. Idempotente.

-- 1. Tabelas e colunas ----------------------------------------------------------

create table if not exists public.fa_documentos_cadeias (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  config_id uuid not null,
  norteador_versao_id uuid not null,
  situacao text not null default 'aberta',
  created_at timestamptz not null default now(),
  encerrada_em timestamptz,
  constraint fa_documentos_cadeias_situacao_check check (situacao in ('aberta', 'concluida', 'encerrada')),
  constraint fa_documentos_cadeias_config_fkey foreign key (config_id, emp_proprietaria_id)
    references public.fa_documentos_config (id, emp_proprietaria_id),
  constraint fa_documentos_cadeias_norteador_fkey foreign key (norteador_versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id)
);
create unique index if not exists fa_documentos_cadeias_id_emp_uidx on public.fa_documentos_cadeias (id, emp_proprietaria_id);
create unique index if not exists fa_documentos_cadeias_aberta_uidx on public.fa_documentos_cadeias (emp_proprietaria_id) where situacao = 'aberta';

create table if not exists public.fa_documentos_cadeia_itens (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  cadeia_id uuid not null,
  documento_id uuid not null,
  versao_id uuid,
  estado text not null default 'pendente',
  tentativas integer not null default 0,
  proxima_em timestamptz,
  reserva uuid,
  reservado_ate timestamptz,
  rascunho_em timestamptz,
  partes_novas text[] not null default '{}',
  partes_mantidas text[] not null default '{}',
  aviso text,
  erro text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fa_documentos_cadeia_itens_estado_check check (estado in ('pendente', 'pronto', 'nao_atingido', 'atencao', 'encerrado')),
  constraint fa_documentos_cadeia_itens_uk unique (cadeia_id, documento_id),
  constraint fa_documentos_cadeia_itens_cadeia_fkey foreign key (cadeia_id, emp_proprietaria_id)
    references public.fa_documentos_cadeias (id, emp_proprietaria_id),
  constraint fa_documentos_cadeia_itens_documento_fkey foreign key (documento_id, emp_proprietaria_id)
    references public.fa_documentos (id, emp_proprietaria_id),
  constraint fa_documentos_cadeia_itens_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id)
);
create index if not exists fa_documentos_cadeia_itens_fila_idx on public.fa_documentos_cadeia_itens (emp_proprietaria_id, estado) where estado in ('pendente', 'atencao');
create index if not exists fa_documentos_cadeia_itens_documento_idx on public.fa_documentos_cadeia_itens (documento_id);
create index if not exists fa_documentos_cadeia_itens_versao_idx on public.fa_documentos_cadeia_itens (versao_id) where versao_id is not null;

create table if not exists public.fa_documentos_ciencias (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  versao_id uuid not null,
  usuario_id uuid references public.usuarios(id) on delete set null,
  hash_conteudo text not null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_ciencias_uk unique (versao_id, usuario_id),
  constraint fa_documentos_ciencias_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id)
);
create index if not exists fa_documentos_ciencias_usuario_idx on public.fa_documentos_ciencias (usuario_id);

alter table public.fa_documentos add column if not exists exige_ciencia boolean not null default false;
alter table public.fa_documentos_aprovacoes add column if not exists lote uuid;
alter table public.fa_documentos_versao add column if not exists leitura_versao_id uuid;
alter table public.fa_documentos_versao drop constraint if exists fa_documentos_versao_leitura_fkey;
alter table public.fa_documentos_versao add constraint fa_documentos_versao_leitura_fkey
  foreign key (leitura_versao_id, emp_proprietaria_id) references public.fa_documentos_versao (id, emp_proprietaria_id);

do $$
declare t text;
begin
  foreach t in array array['fa_documentos_cadeias', 'fa_documentos_cadeia_itens', 'fa_documentos_ciencias'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated
         using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)
         with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)', t);
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    -- A escrita é só pelas funções abaixo.
    execute format('grant select on table public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

drop trigger if exists so_acrescimo on public.fa_documentos_ciencias;
create trigger so_acrescimo before update or delete on public.fa_documentos_ciencias
  for each row execute function public.fa_documentos_so_acrescimo();

-- 2. Funções que mudam ----------------------------------------------------------

create or replace function public.fa_documentos_versao_proteger()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  livres text[] := array['situacao', 'enviado_por', 'enviado_em', 'elaborado_por', 'vigente_desde', 'encerrada_em', 'hash_conteudo', 'modified_at', 'leitura_versao_id'];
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

create or replace function public.fa_documento_aplicar_regras(p_emp uuid, p_versao uuid, p_usuario uuid, p_codigo text, p_numero integer, p_partes jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao; r record; v_vigente uuid; v_entraram text[];
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'rascunho' then raise exception 'Esta revisão não está em rascunho e não pode ser alterada.'; end if;
  if exists (select 1 from fa_documentos where id = v.documento_id and norteador) then
    raise exception 'O procedimento de documentos muda pelas regras.';
  end if;
  select * into r from fa_documento_regras_vigentes(p_emp);
  if r.config_id is null then raise exception 'A entidade ainda não tem regras em vigor.'; end if;
  select id into v_vigente from fa_documentos_versao where documento_id = v.documento_id and situacao = 'vigente';
  update fa_documentos_versao set config_id = r.config_id, norteador_versao_id = r.norteador_versao_id,
         codigo = nullif(btrim(p_codigo), ''), numero = p_numero, modified_at = now() where id = v.id;
  -- Sai a parte fora das regras em que ninguém escreveu.
  delete from fa_documentos_partes p where p.versao_id = v.id
     and p.chave not in (select x ->> 'chave' from jsonb_array_elements(p_partes) x)
     and (p.omitida or btrim(coalesce(p.texto, '')) = '' or (p.origem = 'ia' and p.atualizado_por is null) or exists (
       select 1 from fa_documentos_partes a where a.versao_id = v_vigente and a.chave = p.chave and a.texto is not distinct from p.texto));
  -- A que volta às regras retoma o texto e as referências da revisão em vigor.
  with ins as (
    insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, texto, omitida, origem)
    select p_emp, v.id, e.x ->> 'chave', e.x ->> 'titulo', e.n::int, a.texto, coalesce(a.omitida, false), 'sistema'
      from jsonb_array_elements(p_partes) with ordinality as e(x, n)
      left join fa_documentos_partes a on a.versao_id = v_vigente and a.chave = e.x ->> 'chave'
    on conflict (versao_id, chave) do update set titulo = excluded.titulo, ordem = excluded.ordem
      where (fa_documentos_partes.titulo, fa_documentos_partes.ordem) is distinct from (excluded.titulo, excluded.ordem)
    returning chave, xmax = 0 as entrou)
  select array_agg(chave) filter (where entrou) into v_entraram from ins;
  insert into fa_documentos_citacoes (emp_proprietaria_id, versao_id, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, incluido_por)
  select p_emp, v.id, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, incluido_por
    from fa_documentos_citacoes where versao_id = v_vigente and parte_chave = any (v_entraram) order by created_at, id
  on conflict (versao_id, parte_chave, rotulo) do nothing;
end $$;

-- A revisão só muda o que o sistema muda sozinho (código com o mesmo número e
-- partes retiradas das regras)? Compara com a que está em vigor.
create or replace function public.fa_documentos_mecanicas(p_emp uuid, p_versoes uuid[])
returns table (versao_id uuid, mecanica boolean, codigo_antes text, retiradas text[])
language sql stable security definer set search_path = public, pg_temp as $$
  select v.id,
    not d.norteador and a.id is not null
    and v.titulo is not distinct from a.titulo and v.numero is not distinct from a.numero
    and not exists (
      (select x.departamento_id from fa_documentos_versao_departamentos x where x.versao_id = v.id
       except select x.departamento_id from fa_documentos_versao_departamentos x where x.versao_id = a.id)
      union all
      (select x.departamento_id from fa_documentos_versao_departamentos x where x.versao_id = a.id
       except select x.departamento_id from fa_documentos_versao_departamentos x where x.versao_id = v.id))
    and not exists (
      select 1 from fa_documentos_partes n
        left join fa_documentos_partes o on o.versao_id = a.id and o.chave = n.chave
       where n.versao_id = v.id
         and (o.id is null or o.omitida <> n.omitida or coalesce(o.texto, '') <> coalesce(n.texto, '')))
    and not exists (
      (select c.parte_chave, c.rotulo from fa_documentos_citacoes c where c.versao_id = v.id
       except select c.parte_chave, c.rotulo from fa_documentos_citacoes c where c.versao_id = a.id)
      union all
      (select c.parte_chave, c.rotulo from fa_documentos_citacoes c
         join fa_documentos_partes n on n.versao_id = v.id and n.chave = c.parte_chave where c.versao_id = a.id
       except select c.parte_chave, c.rotulo from fa_documentos_citacoes c where c.versao_id = v.id)),
    a.codigo,
    coalesce((select array_agg(o.titulo order by o.ordem) from fa_documentos_partes o
      where o.versao_id = a.id and not o.omitida and btrim(coalesce(o.texto, '')) <> ''
        and not exists (select 1 from fa_documentos_partes n where n.versao_id = v.id and n.chave = o.chave)), '{}')
  from fa_documentos_versao v
  join fa_documentos d on d.id = v.documento_id
  left join fa_documentos_versao a on a.documento_id = v.documento_id and a.situacao = 'vigente' and a.id <> v.id
  where v.emp_proprietaria_id = p_emp and v.id = any (p_versoes)
$$;

-- A mudança das regras ainda não foi conferida neste documento.
create or replace function public.fa_documento_conferir_cadeia(p_emp uuid, p_documento uuid)
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from fa_documentos_cadeia_itens
              where emp_proprietaria_id = p_emp and documento_id = p_documento and estado in ('pendente', 'atencao') and rascunho_em is null) then
    raise exception 'As regras dos documentos mudaram, e o sistema ainda confere se a mudança atinge este documento. Tente de novo em alguns minutos.';
  end if;
end $$;

-- A revisão entra em vigor e a anterior sai, na mesma transação. A do
-- procedimento registra, junto, os documentos a conferir.
create or replace function public.fa_documento_vigorar(p_emp uuid, p_versao uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao; a fa_documentos_versao; v_norteador boolean; v_leitura uuid; v_cadeia uuid;
begin
  select * into v from fa_documentos_versao where id = p_versao and emp_proprietaria_id = p_emp;
  if v.id is null then raise exception 'Versão não encontrada.'; end if;
  select norteador into v_norteador from fa_documentos where id = v.documento_id;
  if not v_norteador then perform fa_documento_conferir_cadeia(p_emp, v.documento_id); end if;
  select * into a from fa_documentos_versao where documento_id = v.documento_id and situacao = 'vigente';
  -- Quem já leu não precisa ler de novo se o texto é o mesmo.
  select case when m.mecanica and m.retiradas = '{}' then coalesce(a.leitura_versao_id, a.id) else v.id end
    into v_leitura from fa_documentos_mecanicas(p_emp, array[v.id]) m;
  update fa_documentos_versao set situacao = 'substituida', encerrada_em = now()
   where documento_id = v.documento_id and situacao = 'vigente';
  update fa_documentos_versao set situacao = 'vigente', vigente_desde = now(), leitura_versao_id = v_leitura where id = v.id;
  update fa_documentos set documento = v.titulo, codigo = v.codigo, modified_at = now() where id = v.documento_id;
  if v_norteador and a.id is not null and v.config_id is distinct from a.config_id then
    update fa_documentos_cadeia_itens set estado = 'encerrado', reserva = null, reservado_ate = null, updated_at = now()
     where emp_proprietaria_id = p_emp and estado in ('pendente', 'atencao');
    update fa_documentos_cadeias set situacao = 'encerrada', encerrada_em = now() where emp_proprietaria_id = p_emp and situacao = 'aberta';
    insert into fa_documentos_cadeias (emp_proprietaria_id, config_id, norteador_versao_id) values (p_emp, v.config_id, v.id) returning id into v_cadeia;
    insert into fa_documentos_cadeia_itens (emp_proprietaria_id, cadeia_id, documento_id)
    select p_emp, v_cadeia, d.id from fa_documentos d
     where d.emp_proprietaria_id = p_emp and d.controlado and not d.norteador and d.situacao = 'ativo'
       and exists (select 1 from fa_documentos_versao x where x.documento_id = d.id
                    and x.situacao in ('vigente', 'rascunho', 'em_aprovacao', 'aguardando_assinatura'));
    perform fa_documentos_cadeia_fechar(p_emp, v_cadeia);
  end if;
end $$;

drop function if exists public.fa_documento_decidir(uuid, uuid, uuid, uuid, text, text, text, text);
create or replace function public.fa_documento_decidir(
  p_emp uuid, p_versao uuid, p_usuario uuid, p_em_nome_de uuid, p_papel text, p_decisao text, p_motivo text, p_hash text, p_lote uuid default null)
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
  if p_decisao = 'aprovada' then perform fa_documento_conferir_cadeia(p_emp, v.documento_id); end if;
  if p_lote is not null and (p_decisao <> 'aprovada' or not coalesce((select mecanica from fa_documentos_mecanicas(p_emp, array[v.id])), false)) then
    raise exception 'Esta revisão muda o texto do documento e precisa ser lida e decidida uma a uma.';
  end if;
  v_hash := fa_documento_hash(p_emp, v.id);
  if v_hash is distinct from p_hash or v_hash is distinct from v.hash_conteudo then
    raise exception 'O texto mudou enquanto você conferia. Recarregue a página e confira de novo.';
  end if;
  insert into fa_documentos_aprovacoes (emp_proprietaria_id, versao_id, usuario_id, em_nome_de, papel, decisao, motivo, hash_conteudo, lote)
  values (p_emp, v.id, p_usuario, nullif(p_em_nome_de, p_usuario), p_papel, p_decisao, nullif(btrim(p_motivo), ''), v_hash, p_lote);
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

-- 3. A cadeia -------------------------------------------------------------------

create or replace function public.fa_documentos_cadeia_fechar(p_emp uuid, p_cadeia uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  update fa_documentos_cadeias set situacao = 'concluida', encerrada_em = now()
   where id = p_cadeia and emp_proprietaria_id = p_emp and situacao = 'aberta'
     and not exists (select 1 from fa_documentos_cadeia_itens where cadeia_id = p_cadeia and estado in ('pendente', 'atencao'))
$$;

-- Reserva os próximos itens por alguns minutos. Se quem reservou cair, a
-- reserva vence e outro continua; a tentativa conta mesmo assim.
create or replace function public.fa_documentos_cadeia_reservar(p_emp uuid, p_limite integer, p_minutos integer)
returns setof public.fa_documentos_cadeia_itens language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update fa_documentos_cadeia_itens set estado = 'atencao', reserva = null, reservado_ate = null, updated_at = now(),
         erro = coalesce(erro, 'O processamento foi interrompido várias vezes.')
   where emp_proprietaria_id = p_emp and estado = 'pendente' and tentativas >= 5 and (reservado_ate is null or reservado_ate < now());
  return query
  update fa_documentos_cadeia_itens i
     set reserva = gen_random_uuid(), reservado_ate = now() + make_interval(mins => p_minutos), tentativas = i.tentativas + 1, updated_at = now()
   where i.id in (
     select x.id from fa_documentos_cadeia_itens x join fa_documentos_cadeias c on c.id = x.cadeia_id and c.situacao = 'aberta'
      where x.emp_proprietaria_id = p_emp and x.estado = 'pendente'
        and (x.proxima_em is null or x.proxima_em <= now()) and (x.reservado_ate is null or x.reservado_ate < now())
      order by x.created_at, x.id limit p_limite for update of x skip locked)
  returning i.*;
end $$;

-- Rascunho e parte mecânica de um item, numa transação. O servidor compara as
-- regras e diz se o documento é atingido (p_atingido) e se a revisão em
-- aprovação precisa voltar (p_devolver); p_aberta é a revisão que ele viu.
create or replace function public.fa_documentos_cadeia_aplicar(
  p_emp uuid, p_item uuid, p_reserva uuid, p_config uuid, p_aberta uuid, p_atingido boolean, p_devolver boolean,
  p_codigo text, p_numero integer, p_partes jsonb, p_motivo text)
returns public.fa_documentos_cadeia_itens language plpgsql security definer set search_path = public, pg_temp as $$
declare
  i fa_documentos_cadeia_itens; d fa_documentos; v fa_documentos_versao; v_vigente uuid; v_codigo text := nullif(btrim(p_codigo), '');
  v_versao uuid; v_aviso text; v_novas text[] := '{}'; v_mantidas text[] := '{}'; v_mexeu boolean := false; v_antes uuid;
begin
  select * into i from fa_documentos_cadeia_itens where id = p_item and emp_proprietaria_id = p_emp for update;
  if i.id is null or i.estado <> 'pendente' or i.reserva is distinct from p_reserva then raise exception 'Este item já está com outro processamento.'; end if;
  if i.rascunho_em is not null then return i; end if;
  if (select config_id from fa_documento_regras_vigentes(p_emp)) is distinct from p_config then raise exception 'As regras mudaram durante o processamento.'; end if;
  select * into d from fa_documentos where id = i.documento_id and emp_proprietaria_id = p_emp for update;
  if d.situacao <> 'ativo' then
    update fa_documentos_cadeia_itens set estado = 'encerrado', reserva = null, reservado_ate = null, updated_at = now() where id = i.id returning * into i;
    perform fa_documentos_cadeia_fechar(p_emp, i.cadeia_id);
    return i;
  end if;
  select * into v from fa_documentos_versao where documento_id = d.id and situacao in ('rascunho', 'em_aprovacao', 'aguardando_assinatura');
  if v.id is distinct from p_aberta then raise exception 'O documento mudou durante o processamento.'; end if;
  select id into v_vigente from fa_documentos_versao where documento_id = d.id and situacao = 'vigente';
  v_antes := v.config_id;

  -- Um por vez na entidade, para dois documentos não receberem o mesmo código.
  perform pg_advisory_xact_lock(hashtextextended('fa_documentos_cadeia:' || p_emp, 0));
  if v_codigo is not null and (
       exists (select 1 from fa_documentos_codigos where emp_proprietaria_id = p_emp and upper(codigo) = upper(v_codigo) and documento_id <> d.id)
       or exists (select 1 from fa_documentos_versao where emp_proprietaria_id = p_emp and upper(codigo) = upper(v_codigo)
                   and documento_id <> d.id and situacao <> 'descartada')) then
    v_aviso := format('O código %s já é de outro documento. Defina outro número.', v_codigo);
    v_codigo := null;
  end if;

  if v.id is null then
    if p_atingido then
      v_versao := fa_documento_abrir_revisao(p_emp, d.id, null, p_motivo, v_codigo, case when v_codigo is null then null else p_numero end, p_partes);
      v_mexeu := true;
    end if;
  elsif v.situacao = 'rascunho' or p_devolver then
    if v.situacao <> 'rascunho' then
      update fa_documentos_versao set situacao = 'rascunho', hash_conteudo = null where id = v.id;
      perform fa_documento_evento(p_emp, d.id, v.id, 'retirado_da_aprovacao', p_motivo, null);
    end if;
    if v_antes is distinct from p_config then
      perform fa_documento_aplicar_regras(p_emp, v.id, null, v_codigo, case when v_codigo is null then null else p_numero end, p_partes);
      perform fa_documento_evento(p_emp, d.id, v.id, 'regras_atualizadas', p_motivo, null);
    end if;
    v_versao := v.id;
    v_mexeu := true;
  elsif p_atingido then
    v_versao := v.id; -- já em aprovação por regras que a mudança não altera
  end if;

  if v_mexeu then
    if v_codigo is null and v_aviso is null then v_aviso := 'Defina o número do documento.'; end if;
    select coalesce(array_agg(p.titulo order by p.ordem), '{}') into v_mantidas from fa_documentos_partes p
     where p.versao_id = v_versao and p.chave not in (select x ->> 'chave' from jsonb_array_elements(p_partes) x);
    -- Parte nova em documento que já vigora: a IA sugere o texto.
    if v_vigente is not null and p_atingido then
      select coalesce(array_agg(p.chave order by p.ordem), '{}') into v_novas from fa_documentos_partes p
       where p.versao_id = v_versao and not p.omitida and btrim(coalesce(p.texto, '')) = '' and p.atualizado_por is null
         and p.chave in (select x ->> 'chave' from jsonb_array_elements(p_partes) x);
    end if;
  else
    v_aviso := null;
  end if;

  update fa_documentos_cadeia_itens
     set versao_id = v_versao, rascunho_em = now(), partes_novas = v_novas, partes_mantidas = v_mantidas, aviso = v_aviso, erro = null, updated_at = now(),
         estado = case when cardinality(v_novas) > 0 then 'pendente' when p_atingido then 'pronto' else 'nao_atingido' end,
         reserva = case when cardinality(v_novas) > 0 then reserva end,
         reservado_ate = case when cardinality(v_novas) > 0 then reservado_ate end
   where id = i.id returning * into i;
  perform fa_documentos_cadeia_fechar(p_emp, i.cadeia_id);
  return i;
end $$;

-- Termina a volta de um item: sem erro, fica pronto; com erro, tenta de novo
-- mais tarde e, depois da quinta vez, espera uma pessoa. Interrompido porque o
-- tempo da execução acabou (p_interrompido): continua na próxima, sem contar.
create or replace function public.fa_documentos_cadeia_concluir(p_emp uuid, p_item uuid, p_reserva uuid, p_erro text default null, p_aviso text default null, p_interrompido boolean default false)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare i fa_documentos_cadeia_itens;
begin
  update fa_documentos_cadeia_itens
     set estado = case when p_interrompido then 'pendente' when p_erro is null then 'pronto' when tentativas >= 5 then 'atencao' else 'pendente' end,
         tentativas = case when p_interrompido then greatest(tentativas - 1, 0) else tentativas end,
         erro = p_erro, reserva = null, reservado_ate = null, updated_at = now(),
         aviso = nullif(concat_ws(' ', aviso, nullif(p_aviso, '')), ''),
         proxima_em = case when p_erro is not null then now() + (array[2, 10, 30, 120, 120])[least(greatest(tentativas, 1), 5)] * interval '1 minute' end
   where id = p_item and emp_proprietaria_id = p_emp and estado = 'pendente' and reserva = p_reserva
  returning * into i;
  if i.id is null then return false; end if;
  perform fa_documentos_cadeia_fechar(p_emp, i.cadeia_id);
  return true;
end $$;

create or replace function public.fa_documentos_cadeia_repetir(p_emp uuid, p_item uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update fa_documentos_cadeia_itens set estado = 'pendente', tentativas = 0, proxima_em = null, erro = null, updated_at = now()
   where id = p_item and emp_proprietaria_id = p_emp and estado = 'atencao';
  if not found then raise exception 'Este documento não espera uma nova tentativa. Recarregue a página.'; end if;
end $$;

-- 4. Ciência de leitura ---------------------------------------------------------

create or replace function public.fa_documento_ciencia(p_emp uuid, p_versao uuid, p_usuario uuid, p_hash text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v fa_documentos_versao;
begin
  v := fa_documento_travar(p_emp, p_versao);
  if v.situacao <> 'vigente' then raise exception 'Esta revisão não está mais em vigor. Abra a revisão atual.'; end if;
  if not exists (select 1 from fa_documentos where id = v.documento_id and controlado) then raise exception 'Documento não encontrado.'; end if;
  if not exists (select 1 from usuarios u where u.id = p_usuario and u.emp_proprietaria_id = p_emp
                  and u.conta_funcao is not true and u.inativo is not true and u.deletado is not true) then
    raise exception 'A leitura precisa ser confirmada por uma pessoa ativa desta entidade.';
  end if;
  if fa_documento_hash(p_emp, v.id) is distinct from p_hash then raise exception 'O documento mudou enquanto você lia. Recarregue a página.'; end if;
  insert into fa_documentos_ciencias (emp_proprietaria_id, versao_id, usuario_id, hash_conteudo)
  values (p_emp, v.id, p_usuario, p_hash) on conflict (versao_id, usuario_id) do nothing;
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

-- 5. Comentários ----------------------------------------------------------------

comment on table public.fa_documentos_cadeias is 'Revisão em cadeia: uma por mudança das regras dos documentos. [lgpd:nenhum]';
comment on table public.fa_documentos_cadeia_itens is 'Andamento da revisão em cadeia em cada documento. [lgpd:nenhum]';
comment on column public.fa_documentos_cadeia_itens.versao_id is 'Rascunho criado ou reaproveitado.';
comment on column public.fa_documentos_cadeia_itens.rascunho_em is 'Quando a parte mecânica ficou pronta; preenchido, ela não se repete.';
comment on column public.fa_documentos_cadeia_itens.partes_novas is 'Partes que entraram nas regras e cujo texto a IA sugere.';
comment on column public.fa_documentos_cadeia_itens.partes_mantidas is 'Partes que saíram das regras, mas têm texto de uma pessoa.';
comment on column public.fa_documentos_cadeia_itens.reserva is 'Identifica quem está processando; vence em reservado_ate.';
comment on column public.fa_documentos_cadeia_itens.aviso is 'O que a pessoa precisa resolver no rascunho.';
comment on column public.fa_documentos_cadeia_itens.erro is 'Por que a última tentativa falhou.';
comment on table public.fa_documentos_ciencias is 'Ciência de leitura: quem confirmou ter lido cada revisão. Só recebe acréscimo. [lgpd:identificacao|titulares:usuarios]';
comment on column public.fa_documentos_ciencias.usuario_id is 'Quem leu. [lgpd:identificacao]';
comment on column public.fa_documentos_ciencias.hash_conteudo is 'Resumo do texto lido, para comprovar qual era.';
comment on column public.fa_documentos.exige_ciencia is 'Pede a confirmação de leitura deste documento, além dos tipos marcados nas regras.';
comment on column public.fa_documentos_aprovacoes.lote is 'Aprovações dadas no mesmo clique (só mudança mecânica). A decisão continua uma por documento.';
comment on column public.fa_documentos_versao.leitura_versao_id is 'Revisão cuja leitura vale para esta: a própria ou, se só o código mudou, a anterior com o mesmo texto.';
