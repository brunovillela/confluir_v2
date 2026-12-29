-- Confluir — Treinamentos com turmas e integrações dos documentos controlados (28/12/2026)
--
-- POR QUÊ
--   Cada pessoa só podia ser registrada uma vez em cada treinamento, o que barra
--   a reciclagem, e não havia turma: quem ia participar já contava como quem
--   participou. O conteúdo do treinamento também não tinha onde ficar, e a
--   especificação de treinamento (documento controlado) sai dele.
--   Além disso, treinamentos vindos do sistema antigo estavam sem a entidade
--   preenchida: pela separação entre entidades, ninguém os via.
--
-- COMO
--   1. pessoal_treinamentos recebe a entidade de quem fez o treinamento (só
--      quando todos os registros são da mesma) e os campos de conteúdo.
--   2. pessoal_treinamentos_turmas; o registro do aluno ganha turma_id e
--      concluido. Registro antigo ou avulso continua valendo como concluído; o
--      da turma só conclui quando ela é encerrada com a presença. Datas e
--      treinamento do registro de turma vêm sempre dela (gatilho).
--   3. fa_documentos.treinamento_id liga a especificação ao treinamento. As
--      partes derivadas ficam travadas; fa_documento_sincronizar_especificacao
--      as regrava, e a revisão em aprovação volta a rascunho.
--   4. fa_documentos_citacoes guarda qual trecho foi citado e o resumo do texto
--      dele, para avisar quando a fonte mudar; fa_documentos_fontes_conferidas
--      registra que uma pessoa conferiu a mudança.
--   5. pessoal_atividade_documentos: documentos que orientam uma atividade.
--   O código anterior continua funcionando. Idempotente.

-- 1. Treinamentos ---------------------------------------------------------------

update public.pessoal_treinamentos t
   set emp_proprietaria_id = x.emp
  from (select treinamento_id, min(emp_proprietaria_id::text)::uuid as emp
          from public.pessoal_treinamentos_alunos
         where treinamento_id is not null and emp_proprietaria_id is not null
         group by treinamento_id having count(distinct emp_proprietaria_id) = 1) x
 where x.treinamento_id = t.id and t.emp_proprietaria_id is null;

alter table public.pessoal_treinamentos
  add column if not exists publico_alvo text,
  add column if not exists objetivos text,
  add column if not exists conteudo text,
  add column if not exists metodologia text,
  add column if not exists avaliacao text;
create unique index if not exists pessoal_treinamentos_id_emp_uidx on public.pessoal_treinamentos (id, emp_proprietaria_id);
create unique index if not exists pessoal_atividades_id_emp_uidx on public.pessoal_atividades (id, emp_proprietaria_id);

create table if not exists public.pessoal_treinamentos_turmas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  treinamento_id uuid not null,
  data_inicio date not null,
  data_termino date,
  horario text,
  local text,
  instrutor text,
  situacao text not null default 'prevista',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pessoal_treinamentos_turmas_situacao_check check (situacao in ('prevista', 'realizada', 'cancelada')),
  constraint pessoal_treinamentos_turmas_datas_check check (data_termino is null or data_termino >= data_inicio),
  constraint pessoal_treinamentos_turmas_treinamento_fkey foreign key (treinamento_id, emp_proprietaria_id)
    references public.pessoal_treinamentos (id, emp_proprietaria_id)
);
create unique index if not exists pessoal_treinamentos_turmas_id_emp_uidx on public.pessoal_treinamentos_turmas (id, emp_proprietaria_id);
create index if not exists pessoal_treinamentos_turmas_treinamento_idx on public.pessoal_treinamentos_turmas (treinamento_id, data_inicio desc);

-- A entidade do registro vem de quem está usando o sistema, nunca de um valor fixo.
alter table public.pessoal_treinamentos_alunos alter column emp_proprietaria_id drop default;
alter table public.pessoal_treinamentos_alunos
  add column if not exists turma_id uuid,
  add column if not exists concluido boolean not null default true;
alter table public.pessoal_treinamentos_alunos drop constraint if exists pessoal_treinamentos_alunos_turma_fkey;
alter table public.pessoal_treinamentos_alunos add constraint pessoal_treinamentos_alunos_turma_fkey
  foreign key (turma_id, emp_proprietaria_id) references public.pessoal_treinamentos_turmas (id, emp_proprietaria_id);
create unique index if not exists pessoal_treinamentos_alunos_turma_uidx on public.pessoal_treinamentos_alunos (turma_id, aluno_id) where turma_id is not null;

create table if not exists public.pessoal_atividade_documentos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  atividade_id uuid not null,
  documento_id uuid not null,
  created_at timestamptz not null default now(),
  constraint pessoal_atividade_documentos_uk unique (atividade_id, documento_id),
  constraint pessoal_atividade_documentos_atividade_fkey foreign key (atividade_id, emp_proprietaria_id)
    references public.pessoal_atividades (id, emp_proprietaria_id) on delete cascade,
  constraint pessoal_atividade_documentos_documento_fkey foreign key (documento_id, emp_proprietaria_id)
    references public.fa_documentos (id, emp_proprietaria_id) on delete cascade
);
create index if not exists pessoal_atividade_documentos_documento_idx on public.pessoal_atividade_documentos (documento_id);

-- 2. Documentos -----------------------------------------------------------------

alter table public.fa_documentos add column if not exists treinamento_id uuid;
alter table public.fa_documentos drop constraint if exists fa_documentos_treinamento_fkey;
alter table public.fa_documentos add constraint fa_documentos_treinamento_fkey
  foreign key (treinamento_id, emp_proprietaria_id) references public.pessoal_treinamentos (id, emp_proprietaria_id);
create unique index if not exists fa_documentos_treinamento_uidx on public.fa_documentos (treinamento_id)
  where treinamento_id is not null and situacao = 'ativo';

alter table public.fa_documentos_citacoes
  add column if not exists trecho text,
  add column if not exists marca text;

create table if not exists public.fa_documentos_fontes_conferidas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  documento_id uuid not null,
  trecho text not null,
  estado text not null,
  usuario_id uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint fa_documentos_fontes_conferidas_uk unique (documento_id, trecho, estado),
  constraint fa_documentos_fontes_conferidas_documento_fkey foreign key (documento_id, emp_proprietaria_id)
    references public.fa_documentos (id, emp_proprietaria_id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['pessoal_treinamentos_turmas', 'pessoal_atividade_documentos', 'fa_documentos_fontes_conferidas'] loop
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
grant select, insert, update, delete on table public.pessoal_treinamentos_turmas, public.pessoal_atividade_documentos to authenticated;
grant select on table public.fa_documentos_fontes_conferidas to authenticated;

-- 3. Turmas: gatilhos e funções -------------------------------------------------

-- Situação da turma só muda pelas funções abaixo; encerrada ou cancelada não se altera.
create or replace function public.pessoal_turma_proteger()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.situacao <> 'prevista' then raise exception 'A turma começa como prevista.'; end if;
    return new;
  end if;
  if coalesce(current_setting('confluir.turma', true), '') = '1' then return new; end if;
  if new.situacao is distinct from old.situacao then raise exception 'A situação da turma muda ao encerrar, cancelar ou reabrir.'; end if;
  if new.treinamento_id is distinct from old.treinamento_id then raise exception 'A turma não muda de treinamento.'; end if;
  if old.situacao <> 'prevista' then raise exception 'Reabra a turma antes de alterá-la.'; end if;
  return new;
end $$;
drop trigger if exists turma_proteger on public.pessoal_treinamentos_turmas;
create trigger turma_proteger before insert or update on public.pessoal_treinamentos_turmas
  for each row execute function public.pessoal_turma_proteger();

-- O registro de turma tem sempre o treinamento e as datas dela.
create or replace function public.pessoal_turma_aluno_preparar()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare t pessoal_treinamentos_turmas; v_livre boolean := coalesce(current_setting('confluir.turma', true), '') = '1';
begin
  if tg_op = 'DELETE' then
    if old.turma_id is not null and not v_livre
       and exists (select 1 from pessoal_treinamentos_turmas where id = old.turma_id and situacao <> 'prevista') then
      raise exception 'Reabra a turma antes de retirar participantes.';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and new.turma_id is distinct from old.turma_id then raise exception 'O registro não muda de turma.'; end if;
  if new.turma_id is null then return new; end if;
  select * into t from pessoal_treinamentos_turmas where id = new.turma_id for share;
  if t.id is null or t.emp_proprietaria_id is distinct from new.emp_proprietaria_id then raise exception 'Turma não encontrada.'; end if;
  new.treinamento_id := t.treinamento_id;
  new.data_inicio := t.data_inicio;
  new.data_termino := coalesce(t.data_termino, t.data_inicio);
  if tg_op = 'INSERT' then
    if t.situacao <> 'prevista' then raise exception 'Reabra a turma antes de incluir participantes.'; end if;
    new.concluido := false;
  elsif new.concluido is distinct from old.concluido and not v_livre then
    raise exception 'A conclusão é registrada ao encerrar a turma.';
  end if;
  return new;
end $$;
drop trigger if exists turma_aluno_preparar on public.pessoal_treinamentos_alunos;
-- Depois do que preenche a entidade (ordem alfabética dos gatilhos).
create trigger turma_aluno_preparar before insert or update or delete on public.pessoal_treinamentos_alunos
  for each row execute function public.pessoal_turma_aluno_preparar();

create or replace function public.pessoal_turma_datas()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (new.data_inicio, new.data_termino) is distinct from (old.data_inicio, old.data_termino) then
    update pessoal_treinamentos_alunos set updated_at = now() where turma_id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists turma_datas on public.pessoal_treinamentos_turmas;
create trigger turma_datas after update on public.pessoal_treinamentos_turmas
  for each row execute function public.pessoal_turma_datas();

create or replace function public.pessoal_turma_encerrar(p_emp uuid, p_turma uuid, p_presentes uuid[])
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare t pessoal_treinamentos_turmas; n integer;
begin
  select * into t from pessoal_treinamentos_turmas where id = p_turma and emp_proprietaria_id = p_emp for update;
  if t.id is null then raise exception 'Turma não encontrada.'; end if;
  if t.situacao <> 'prevista' then raise exception 'Esta turma já foi encerrada ou cancelada.'; end if;
  if coalesce(t.data_termino, t.data_inicio) > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A turma só pode ser encerrada a partir do último dia dela.';
  end if;
  if not exists (select 1 from pessoal_treinamentos_alunos where turma_id = t.id) then raise exception 'A turma não tem participantes.'; end if;
  if exists (select 1 from unnest(coalesce(p_presentes, '{}'::uuid[])) x
              where not exists (select 1 from pessoal_treinamentos_alunos a where a.id = x and a.turma_id = t.id)) then
    raise exception 'Os participantes mudaram. Recarregue a página e confira a presença.';
  end if;
  perform set_config('confluir.turma', '1', true);
  update pessoal_treinamentos_alunos set concluido = (id = any (coalesce(p_presentes, '{}'::uuid[]))), updated_at = now() where turma_id = t.id;
  update pessoal_treinamentos_turmas set situacao = 'realizada', updated_at = now() where id = t.id;
  perform set_config('confluir.turma', '', true);
  select count(*) into n from pessoal_treinamentos_alunos where turma_id = t.id and concluido;
  return n;
end $$;

create or replace function public.pessoal_turma_cancelar(p_emp uuid, p_turma uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform set_config('confluir.turma', '1', true);
  update pessoal_treinamentos_turmas set situacao = 'cancelada', updated_at = now()
   where id = p_turma and emp_proprietaria_id = p_emp and situacao = 'prevista';
  if not found then raise exception 'Só a turma prevista pode ser cancelada.'; end if;
  perform set_config('confluir.turma', '', true);
end $$;

create or replace function public.pessoal_turma_reabrir(p_emp uuid, p_turma uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform set_config('confluir.turma', '1', true);
  update pessoal_treinamentos_turmas set situacao = 'prevista', updated_at = now()
   where id = p_turma and emp_proprietaria_id = p_emp and situacao <> 'prevista';
  if not found then raise exception 'Esta turma já está aberta.'; end if;
  update pessoal_treinamentos_alunos set concluido = false, updated_at = now() where turma_id = p_turma;
  perform set_config('confluir.turma', '', true);
end $$;

-- 4. Especificação de treinamento -----------------------------------------------

-- O texto escrito pelo sistema (regras ou treinamento) só muda pelas funções dele.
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
      raise exception 'Este texto é escrito pelo sistema: altere a origem dele para mudá-lo.';
    end if;
  end if;
  select situacao into v_situacao from fa_documentos_versao where id = v for share;
  if v_situacao is distinct from 'rascunho' then
    raise exception 'Esta revisão não está em rascunho e não pode ser alterada.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace function public.fa_documento_criar_especificacao(
  p_emp uuid, p_usuario uuid, p_treinamento uuid, p_titulo text, p_codigo text, p_numero integer, p_departamentos uuid[], p_partes jsonb, p_textos jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_doc uuid;
begin
  perform 1 from pessoal_treinamentos where id = p_treinamento and emp_proprietaria_id = p_emp for update;
  if not found then raise exception 'Treinamento não encontrado.'; end if;
  if exists (select 1 from fa_documentos where treinamento_id = p_treinamento and situacao = 'ativo') then
    raise exception 'Este treinamento já tem especificação.';
  end if;
  v_doc := fa_documento_criar_controlado(p_emp, p_usuario, p_titulo, 'especificacao_treinamento', p_codigo, false, p_departamentos, p_partes, p_numero, null);
  update fa_documentos set treinamento_id = p_treinamento where id = v_doc;
  perform fa_documento_sincronizar_especificacao(p_emp, v_doc, p_usuario, p_titulo, p_textos, null);
  return v_doc;
end $$;

-- Leva o treinamento ao rascunho. p_textos: [{chave, texto}] das partes
-- derivadas; a que as regras não usam é ignorada. Em aprovação, volta a
-- rascunho. Sem revisão aberta devolve 'sem_rascunho': quem chama abre uma.
-- p_motivo nulo = primeira escrita, sem registro no histórico.
create or replace function public.fa_documento_sincronizar_especificacao(
  p_emp uuid, p_documento uuid, p_usuario uuid, p_titulo text, p_textos jsonb, p_motivo text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare d fa_documentos; v fa_documentos_versao;
begin
  select * into d from fa_documentos where id = p_documento and emp_proprietaria_id = p_emp for update;
  if d.id is null or d.treinamento_id is null then raise exception 'Especificação não encontrada.'; end if;
  if d.situacao <> 'ativo' then return 'fora_de_uso'; end if;
  if btrim(coalesce(p_titulo, '')) = '' then raise exception 'Informe o nome do treinamento.'; end if;
  select * into v from fa_documentos_versao where documento_id = d.id and situacao in ('rascunho', 'em_aprovacao', 'aguardando_assinatura') for update;
  if v.id is null then return 'sem_rascunho'; end if;
  if v.titulo is not distinct from btrim(p_titulo) and not exists (
       select 1 from fa_documentos_partes p join jsonb_array_elements(p_textos) x on x ->> 'chave' = p.chave
        where p.versao_id = v.id and (p.texto is distinct from (x ->> 'texto') or p.omitida or not p.travada)) then
    return 'igual';
  end if;
  if v.situacao <> 'rascunho' then
    update fa_documentos_versao set situacao = 'rascunho', hash_conteudo = null where id = v.id;
    perform fa_documento_evento(p_emp, d.id, v.id, 'retirado_da_aprovacao', p_motivo, p_usuario);
  end if;
  perform set_config('confluir.gera_procedimento', '1', true);
  update fa_documentos_partes p
     set texto = x ->> 'texto', omitida = false, travada = true, origem = 'sistema', atualizado_por = p_usuario, updated_at = clock_timestamp()
    from jsonb_array_elements(p_textos) x
   where p.versao_id = v.id and p.chave = x ->> 'chave' and (p.texto is distinct from (x ->> 'texto') or p.omitida or not p.travada);
  perform set_config('confluir.gera_procedimento', '', true);
  -- O texto vem do treinamento: o que alguém citou na parte deixa de valer.
  delete from fa_documentos_citacoes c using jsonb_array_elements(p_textos) x where c.versao_id = v.id and c.parte_chave = x ->> 'chave';
  update fa_documentos_versao set titulo = btrim(p_titulo), modified_at = now() where id = v.id and titulo is distinct from btrim(p_titulo);
  if not exists (select 1 from fa_documentos_versao where documento_id = d.id and situacao = 'vigente') then
    update fa_documentos set documento = btrim(p_titulo) where id = d.id and documento is distinct from btrim(p_titulo);
  end if;
  perform fa_documento_autor(p_emp, v.id, p_usuario);
  if p_motivo is not null then perform fa_documento_evento(p_emp, d.id, v.id, 'treinamento_atualizado', p_motivo, p_usuario); end if;
  return 'atualizada';
end $$;

-- Igual à da revisão em cadeia, e também: a parte travada acompanha as regras, e
-- as referências levam o trecho citado e o resumo dele.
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
  perform set_config('confluir.gera_procedimento', '1', true);
  -- Sai a parte fora das regras em que ninguém escreveu.
  delete from fa_documentos_partes p where p.versao_id = v.id
     and p.chave not in (select x ->> 'chave' from jsonb_array_elements(p_partes) x)
     and (p.omitida or p.travada or btrim(coalesce(p.texto, '')) = '' or (p.origem = 'ia' and p.atualizado_por is null) or exists (
       select 1 from fa_documentos_partes a where a.versao_id = v_vigente and a.chave = p.chave and a.texto is not distinct from p.texto));
  -- A que volta às regras retoma o texto e as referências da revisão em vigor.
  with ins as (
    insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, texto, omitida, travada, origem)
    select p_emp, v.id, e.x ->> 'chave', e.x ->> 'titulo', e.n::int, a.texto, coalesce(a.omitida, false), coalesce(a.travada, false), 'sistema'
      from jsonb_array_elements(p_partes) with ordinality as e(x, n)
      left join fa_documentos_partes a on a.versao_id = v_vigente and a.chave = e.x ->> 'chave'
    on conflict (versao_id, chave) do update set titulo = excluded.titulo, ordem = excluded.ordem
      where (fa_documentos_partes.titulo, fa_documentos_partes.ordem) is distinct from (excluded.titulo, excluded.ordem)
    returning chave, xmax = 0 as entrou)
  select array_agg(chave) filter (where entrou) into v_entraram from ins;
  perform set_config('confluir.gera_procedimento', '', true);
  insert into fa_documentos_citacoes (emp_proprietaria_id, versao_id, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, trecho, marca, incluido_por)
  select p_emp, v.id, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, trecho, marca, incluido_por
    from fa_documentos_citacoes where versao_id = v_vigente and parte_chave = any (v_entraram) order by created_at, id
  on conflict (versao_id, parte_chave, rotulo) do nothing;
end $$;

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
  insert into fa_documentos_partes (emp_proprietaria_id, versao_id, chave, titulo, ordem, texto, omitida, travada, origem)
  select p_emp, v_nova, chave, titulo, ordem, texto, omitida, travada, 'sistema' from fa_documentos_partes where versao_id = v.id;
  insert into fa_documentos_citacoes (emp_proprietaria_id, versao_id, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, trecho, marca, incluido_por)
  select p_emp, v_nova, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, trecho, marca, incluido_por
    from fa_documentos_citacoes where versao_id = v.id order by created_at, id;
  if p_partes is not null then
    perform fa_documento_aplicar_regras(p_emp, v_nova, p_usuario, p_codigo, p_numero, p_partes);
  end if;
  perform fa_documento_autor(p_emp, v_nova, p_usuario);
  perform fa_documento_evento(p_emp, d.id, v_nova, 'revisao_aberta', p_motivo, p_usuario);
  return v_nova;
end $$;

-- 5. Fonte alterada -------------------------------------------------------------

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
    -- Citar de novo a mesma fonte troca a referência pela de agora (a gravada não se altera). A lei fica: guarda quem a conferiu.
    delete from fa_documentos_citacoes c using jsonb_array_elements(coalesce(p_novas, '[]'::jsonb)) as j(x)
     where c.emp_proprietaria_id = p_emp and c.versao_id = p_versao and c.parte_chave = p_chave
       and c.rotulo = x ->> 'rotulo' and x ->> 'tipo' <> 'lei';
    insert into fa_documentos_citacoes (emp_proprietaria_id, versao_id, parte_chave, tipo, rotulo, fonte_versao_id, acordo_id, deliberacao_id, trecho, marca, incluido_por)
    select distinct on (x ->> 'rotulo') p_emp, p_versao, p_chave, x ->> 'tipo', x ->> 'rotulo', (x ->> 'fonte_versao_id')::uuid, (x ->> 'acordo_id')::uuid, (x ->> 'deliberacao_id')::uuid,
           x ->> 'trecho', x ->> 'marca', p_usuario
      from jsonb_array_elements(coalesce(p_novas, '[]'::jsonb)) with ordinality as j(x, n) order by x ->> 'rotulo', n
    on conflict (versao_id, parte_chave, rotulo) do nothing;
  end if;
  return true;
end $$;

-- Uma pessoa conferiu a mudança da fonte e o texto do documento continua valendo.
create or replace function public.fa_documento_conferir_fonte(p_emp uuid, p_documento uuid, p_usuario uuid, p_trecho text, p_estado text, p_rotulo text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from fa_documentos where id = p_documento and emp_proprietaria_id = p_emp and controlado for update;
  if not found then raise exception 'Documento não encontrado.'; end if;
  insert into fa_documentos_fontes_conferidas (emp_proprietaria_id, documento_id, trecho, estado, usuario_id)
  values (p_emp, p_documento, p_trecho, p_estado, p_usuario) on conflict (documento_id, trecho, estado) do nothing;
  if found then perform fa_documento_evento(p_emp, p_documento, null, 'fonte_conferida', p_rotulo, p_usuario); end if;
end $$;

-- Só o servidor chama: as funções recebem a entidade como parâmetro.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and (p.proname like 'fa\_documento\_%' or p.proname like 'fa\_documentos\_%' or p.proname like 'pessoal\_turma\_%')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- 6. Comentários ----------------------------------------------------------------

comment on column public.pessoal_treinamentos.publico_alvo is 'Para quem é o treinamento. Vai para a especificação de treinamento.';
comment on column public.pessoal_treinamentos.objetivos is 'O que a pessoa deve saber fazer ao final.';
comment on column public.pessoal_treinamentos.conteudo is 'Conteúdo programático.';
comment on column public.pessoal_treinamentos.metodologia is 'Como o treinamento é dado.';
comment on column public.pessoal_treinamentos.avaliacao is 'Como a pessoa é avaliada e o que precisa para receber o certificado.';
comment on table public.pessoal_treinamentos_turmas is 'Turmas dos treinamentos: datas, local, instrutor e situação. [lgpd:identificacao|titulares:usuarios]';
comment on column public.pessoal_treinamentos_turmas.instrutor is 'Nome de quem dá o treinamento (texto livre). [lgpd:identificacao]';
comment on column public.pessoal_treinamentos_alunos.turma_id is 'Turma do registro; vazio = registro avulso.';
comment on column public.pessoal_treinamentos_alunos.concluido is 'Fez o treinamento. Na turma, só depois de encerrada e com a presença marcada.';
comment on table public.pessoal_atividade_documentos is 'Documentos que orientam uma atividade das atribuições. [lgpd:nenhum]';
comment on column public.fa_documentos.treinamento_id is 'Treinamento de Pessoal de onde sai a especificação.';
comment on column public.fa_documentos_citacoes.trecho is 'Qual trecho da fonte foi citado (página, cláusula, parte ou deliberação).';
comment on column public.fa_documentos_citacoes.marca is 'Resumo do texto do trecho quando foi citado, para perceber que mudou.';
comment on table public.fa_documentos_fontes_conferidas is 'Mudança de fonte que uma pessoa conferiu e que não altera o documento. [lgpd:identificacao|titulares:usuarios]';
comment on column public.fa_documentos_fontes_conferidas.estado is 'Como a fonte estava quando foi conferida; se mudar de novo, o aviso volta.';
comment on column public.fa_documentos_fontes_conferidas.usuario_id is 'Quem conferiu. [lgpd:identificacao]';
