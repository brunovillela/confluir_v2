-- Confluir — Ferramentas › Documentos: Base de informações e assistente de redação (28/12/2026)
--
-- POR QUÊ
--   Quem escreve um documento controlado precisa respeitar o que a entidade já
--   decidiu (estatuto, regimentos, acordos coletivos, deliberações, documentos
--   em vigor). Hoje isso é procurado à mão, e o documento não registra em que
--   se apoiou.
--
-- COMO
--   1. fa_documentos_fontes: o que a gestão pôs na Base. É só a ligação com o
--      documento, o acordo ou a deliberação; nada é copiado. Se a fonte pode
--      ou não ser usada é conferido na hora do uso (vigência, sigilo).
--   2. fa_documentos_fonte_paginas: texto lido do PDF de uma versão, por
--      página. Só vale depois de conferido por uma pessoa.
--   3. fa_documentos_citacoes: em que cada parte do documento se apoia. Guarda
--      o rótulo, para continuar legível se a origem sair; congela com a revisão.
--      A lei ou norma confirmada entra aqui (tipo lei), com quem conferiu.
--   4. fa_documento_salvar_parte grava o texto e as referências juntos.
--   5. O envio também recusa "[CONFERIR: ...]" (referência legal que ninguém
--      confirmou), e a revisão nova leva as referências da vigente.
--   Só acréscimo: o código anterior continua funcionando. Idempotente.

-- 1. Tabelas --------------------------------------------------------------------

create unique index if not exists acordo_coletivo_id_emp_uidx on public.acordo_coletivo (id, emp_proprietaria_id);
create unique index if not exists reuniao_deliberacao_id_emp_uidx on public.reuniao_deliberacao (id, emp_proprietaria_id);

create table if not exists public.fa_documentos_fontes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  tipo text not null,
  documento_id uuid,
  acordo_id uuid,
  deliberacao_id uuid,
  incluido_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_fontes_tipo_check check (
    (tipo in ('estatuto', 'regimento', 'outro') and documento_id is not null and acordo_id is null and deliberacao_id is null)
    or (tipo = 'acordo' and acordo_id is not null and documento_id is null and deliberacao_id is null)
    or (tipo = 'deliberacao' and deliberacao_id is not null and documento_id is null and acordo_id is null)
  ),
  constraint fa_documentos_fontes_documento_uk unique (documento_id),
  constraint fa_documentos_fontes_acordo_uk unique (acordo_id),
  constraint fa_documentos_fontes_deliberacao_uk unique (deliberacao_id),
  constraint fa_documentos_fontes_documento_fkey foreign key (documento_id, emp_proprietaria_id)
    references public.fa_documentos (id, emp_proprietaria_id) on delete cascade,
  constraint fa_documentos_fontes_acordo_fkey foreign key (acordo_id, emp_proprietaria_id)
    references public.acordo_coletivo (id, emp_proprietaria_id) on delete cascade,
  constraint fa_documentos_fontes_deliberacao_fkey foreign key (deliberacao_id, emp_proprietaria_id)
    references public.reuniao_deliberacao (id, emp_proprietaria_id) on delete cascade
);
create index if not exists fa_documentos_fontes_emp_idx on public.fa_documentos_fontes (emp_proprietaria_id);

create table if not exists public.fa_documentos_fonte_paginas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  versao_id uuid not null,
  pagina integer not null,
  texto text,
  lida_por_ia boolean not null default false,
  conferida_por uuid references public.usuarios(id) on delete set null,
  conferida_em timestamptz,
  updated_at timestamptz not null default now(),
  constraint fa_documentos_fonte_paginas_uk unique (versao_id, pagina),
  constraint fa_documentos_fonte_paginas_conferida_check check (conferida_em is null or texto is not null),
  constraint fa_documentos_fonte_paginas_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id) on delete cascade
);

create table if not exists public.fa_documentos_citacoes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  versao_id uuid not null,
  parte_chave text not null,
  tipo text not null,
  rotulo text not null,
  fonte_versao_id uuid,
  acordo_id uuid,
  deliberacao_id uuid,
  incluido_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  constraint fa_documentos_citacoes_tipo_check check (tipo in ('estatuto', 'regimento', 'outro', 'acordo', 'deliberacao', 'controlado', 'lei')),
  constraint fa_documentos_citacoes_rotulo_uk unique (versao_id, parte_chave, rotulo),
  constraint fa_documentos_citacoes_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id),
  -- A parte que sai do rascunho leva as referências dela.
  constraint fa_documentos_citacoes_parte_fkey foreign key (versao_id, parte_chave)
    references public.fa_documentos_partes (versao_id, chave) on delete cascade,
  constraint fa_documentos_citacoes_fonte_fkey foreign key (fonte_versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id) on delete set null (fonte_versao_id),
  constraint fa_documentos_citacoes_acordo_fkey foreign key (acordo_id, emp_proprietaria_id)
    references public.acordo_coletivo (id, emp_proprietaria_id) on delete set null (acordo_id),
  constraint fa_documentos_citacoes_deliberacao_fkey foreign key (deliberacao_id, emp_proprietaria_id)
    references public.reuniao_deliberacao (id, emp_proprietaria_id) on delete set null (deliberacao_id)
);
create index if not exists fa_documentos_citacoes_fonte_idx on public.fa_documentos_citacoes (fonte_versao_id) where fonte_versao_id is not null;
create index if not exists fa_documentos_citacoes_acordo_idx on public.fa_documentos_citacoes (acordo_id) where acordo_id is not null;
create index if not exists fa_documentos_citacoes_deliberacao_idx on public.fa_documentos_citacoes (deliberacao_id) where deliberacao_id is not null;

do $$
declare t text;
begin
  foreach t in array array['fa_documentos_fontes', 'fa_documentos_fonte_paginas', 'fa_documentos_citacoes'] loop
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
end $$;
grant select, insert, update, delete on table public.fa_documentos_fontes, public.fa_documentos_fonte_paginas to authenticated;
-- As referências só mudam pela função que salva a parte.
grant select on table public.fa_documentos_citacoes to authenticated;
drop trigger if exists auditoria_registrar on public.fa_documentos_fontes;
create trigger auditoria_registrar after insert or update or delete on public.fa_documentos_fontes
  for each row execute function public.registrar_auditoria();

-- 2. Gatilhos -------------------------------------------------------------------

-- As referências mudam só no rascunho. A ligação com a origem pode se perder
-- (origem apagada) e a pessoa pode ser unificada; o rótulo fica.
create or replace function public.fa_documentos_citacoes_congelar()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  livres text[] := array['fonte_versao_id', 'acordo_id', 'deliberacao_id', 'incluido_por'];
  v_situacao text;
begin
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres)
       or (new.fonte_versao_id is not null and new.fonte_versao_id is distinct from old.fonte_versao_id)
       or (new.acordo_id is not null and new.acordo_id is distinct from old.acordo_id)
       or (new.deliberacao_id is not null and new.deliberacao_id is distinct from old.deliberacao_id) then
      raise exception 'A referência do documento não pode ser alterada.';
    end if;
    return new;
  end if;
  select situacao into v_situacao from fa_documentos_versao
   where id = case when tg_op = 'DELETE' then old.versao_id else new.versao_id end for share;
  if v_situacao is distinct from 'rascunho' then
    raise exception 'Esta revisão não está em rascunho e não pode ser alterada.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists citacoes_congelar on public.fa_documentos_citacoes;
create trigger citacoes_congelar before insert or update or delete on public.fa_documentos_citacoes
  for each row execute function public.fa_documentos_citacoes_congelar();

-- 3. Funções --------------------------------------------------------------------

-- Texto e referências da parte, juntos. p_manter: as que ficam; p_novas: as que
-- entram, já conferidas pelo servidor. Devolve falso se outra pessoa salvou antes.
create or replace function public.fa_documento_salvar_parte(
  p_emp uuid, p_versao uuid, p_usuario uuid, p_chave text, p_texto text, p_omitida boolean, p_carimbo timestamptz,
  p_ia boolean, p_manter uuid[], p_novas jsonb)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update fa_documentos_partes
     set texto = nullif(p_texto, ''), omitida = p_omitida, atualizado_por = p_usuario, updated_at = clock_timestamp(),
         origem = case when p_ia or (origem = 'ia' and nullif(p_texto, '') is not null) then 'ia' else 'pessoa' end
   where emp_proprietaria_id = p_emp and versao_id = p_versao and chave = p_chave and not travada and updated_at = p_carimbo;
  if not found then return false; end if;
  delete from fa_documentos_citacoes
   where emp_proprietaria_id = p_emp and versao_id = p_versao and parte_chave = p_chave
     and (p_omitida or nullif(p_texto, '') is null or not (id = any (coalesce(p_manter, '{}'::uuid[]))));
  if not p_omitida and nullif(p_texto, '') is not null then
    insert into fa_documentos_citacoes (emp_proprietaria_id, versao_id, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, incluido_por)
    select p_emp, p_versao, p_chave, x ->> 'tipo', x ->> 'rotulo', (x ->> 'fonte_versao_id')::uuid, (x ->> 'acordo_id')::uuid, (x ->> 'deliberacao_id')::uuid, p_usuario
      from jsonb_array_elements(coalesce(p_novas, '[]'::jsonb)) with ordinality as j(x, n) order by n
    on conflict (versao_id, parte_chave, rotulo) do nothing;
  end if;
  return true;
end $$;

-- Envio: a referência legal a conferir também impede.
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
              and (btrim(coalesce(texto, '')) = '' or texto ~* '\[(PREENCHER|CONFERIR)')) then
    raise exception 'Há partes sem texto, com dado a preencher ou com referência a conferir.';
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

-- Revisão nova: as referências acompanham o texto da vigente.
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
  insert into fa_documentos_citacoes (emp_proprietaria_id, versao_id, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, incluido_por)
  select p_emp, v_nova, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, incluido_por
    from fa_documentos_citacoes where versao_id = v.id order by created_at, id;
  if p_partes is not null then
    perform fa_documento_aplicar_regras(p_emp, v_nova, p_usuario, p_codigo, p_numero, p_partes);
  end if;
  perform fa_documento_autor(p_emp, v_nova, p_usuario);
  perform fa_documento_evento(p_emp, d.id, v_nova, 'revisao_aberta', p_motivo, p_usuario);
  return v_nova;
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

comment on table public.fa_documentos_fontes is 'Base de informações: documentos, acordos e deliberações que a gestão escolheu para o assistente de redação consultar. Só a ligação, sem cópia. [lgpd:identificacao|titulares:usuarios]';
comment on column public.fa_documentos_fontes.incluido_por is 'Quem incluiu na Base. [lgpd:identificacao]';
comment on table public.fa_documentos_fonte_paginas is 'Texto lido do PDF de uma versão, por página, para a Base de informações. Só é usado depois de conferido. [lgpd:identificacao|titulares:usuarios]';
comment on column public.fa_documentos_fonte_paginas.texto is 'Texto da página. Vazio (nulo) = ainda não lida; pode citar pessoas que o documento cita. [lgpd:identificacao]';
comment on column public.fa_documentos_fonte_paginas.lida_por_ia is 'Página escaneada, lida pela IA.';
comment on column public.fa_documentos_fonte_paginas.conferida_por is 'Quem conferiu o texto com o PDF. [lgpd:identificacao]';
comment on table public.fa_documentos_citacoes is 'Em que cada parte da revisão se apoia. Congela com a revisão. [lgpd:identificacao|titulares:usuarios]';
comment on column public.fa_documentos_citacoes.rotulo is 'Nome da fonte e o ponto citado, como estavam quando a referência entrou. Da deliberação, só o número e a data da ata.';
comment on column public.fa_documentos_citacoes.incluido_por is 'Quem salvou a parte com a referência; na lei ou norma, quem a conferiu. [lgpd:identificacao]';
