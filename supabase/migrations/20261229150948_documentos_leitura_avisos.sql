-- Confluir — Documentos: avisos, cobrança e prazo da confirmação de leitura (29/12/2026)
--
-- POR QUÊ
--   A confirmação de leitura já existia, mas ninguém era avisado quando o
--   documento entrava em vigor, e a gestão só via quem faltava, sem poder
--   cobrar nem saber desde quando a pessoa devia ter lido.
--
-- COMO
--   1. fa_documentos_leitura_avisos: um registro por aviso enviado a cada
--      pessoa. Tipos: 'pedido' (a leitura passou a ser pedida; uma vez só),
--      'cobranca' (a gestão cobrou) e 'atraso' (lembrete depois do prazo),
--      estes no máximo um por dia. Só recebe acréscimo.
--   2. leitura_id é a revisão cuja leitura vale: revisão que só troca o código
--      aproveita o pedido anterior e não avisa de novo.
--   3. prazo é gravado no pedido: quem entra depois no departamento tem o
--      prazo contado do próprio aviso. O número de dias fica nas regras
--      (ciencia.prazoDias), sem prazo por padrão.
--   4. fa_documento_leitura_registrar grava e devolve só o que era novo; quem
--      chama avisa apenas essas pessoas, mesmo com duas execuções juntas.
--   Sem preenchimento: nada muda até haver leitura pendente. Idempotente.

create table if not exists public.fa_documentos_leitura_avisos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  versao_id uuid not null,
  leitura_id uuid not null,
  usuario_id uuid references public.usuarios(id) on delete set null,
  tipo text not null check (tipo in ('pedido', 'cobranca', 'atraso')),
  prazo date,
  enviado_por uuid references public.usuarios(id) on delete set null,
  dia date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  created_at timestamptz not null default now(),
  constraint fa_documentos_leitura_avisos_versao_fkey foreign key (versao_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id),
  constraint fa_documentos_leitura_avisos_leitura_fkey foreign key (leitura_id, emp_proprietaria_id)
    references public.fa_documentos_versao (id, emp_proprietaria_id)
);
create unique index if not exists fa_documentos_leitura_avisos_pedido_uidx
  on public.fa_documentos_leitura_avisos (leitura_id, usuario_id) where tipo = 'pedido';
create unique index if not exists fa_documentos_leitura_avisos_dia_uidx
  on public.fa_documentos_leitura_avisos (leitura_id, usuario_id, tipo, dia) where tipo <> 'pedido';
create index if not exists fa_documentos_leitura_avisos_usuario_idx on public.fa_documentos_leitura_avisos (usuario_id);
create index if not exists fa_documentos_leitura_avisos_versao_idx on public.fa_documentos_leitura_avisos (versao_id);

alter table public.fa_documentos_leitura_avisos enable row level security;
drop policy if exists tenant_isolation on public.fa_documentos_leitura_avisos;
create policy tenant_isolation on public.fa_documentos_leitura_avisos to authenticated
  using (emp_proprietaria_id = ((select auth.jwt()) ->> 'tenant_id')::uuid)
  with check (emp_proprietaria_id = ((select auth.jwt()) ->> 'tenant_id')::uuid);
drop trigger if exists set_emp_from_jwt on public.fa_documentos_leitura_avisos;
create trigger set_emp_from_jwt before insert on public.fa_documentos_leitura_avisos
  for each row execute function public.set_emp_from_jwt();
revoke all on table public.fa_documentos_leitura_avisos from public, anon, authenticated;
-- A escrita é só pela função abaixo.
grant select on table public.fa_documentos_leitura_avisos to authenticated;
grant all on table public.fa_documentos_leitura_avisos to service_role;

-- Só acréscimo; a referência à pessoa pode ser unificada ou sair com a conta.
create or replace function public.fa_documentos_leitura_avisos_proteger()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare pessoas text[] := array['usuario_id', 'enviado_por'];
begin
  if tg_op = 'DELETE' then raise exception 'O histórico do documento não pode ser apagado.'; end if;
  if (to_jsonb(new) - pessoas) is distinct from (to_jsonb(old) - pessoas) then
    raise exception 'O histórico do documento não pode ser alterado.';
  end if;
  return new;
end $$;
drop trigger if exists so_acrescimo on public.fa_documentos_leitura_avisos;
create trigger so_acrescimo before update or delete on public.fa_documentos_leitura_avisos
  for each row execute function public.fa_documentos_leitura_avisos_proteger();

-- p_itens: [{"versao": uuid, "usuario": uuid}]. Devolve o que entrou agora.
create or replace function public.fa_documento_leitura_registrar(p_emp uuid, p_tipo text, p_itens jsonb, p_prazo date default null, p_por uuid default null)
returns table (versao_id uuid, usuario_id uuid) language plpgsql set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  return query
  insert into fa_documentos_leitura_avisos as a (emp_proprietaria_id, versao_id, leitura_id, usuario_id, tipo, prazo, enviado_por)
  select distinct p_emp, v.id, coalesce(v.leitura_versao_id, v.id), u.id, p_tipo, case when p_tipo = 'pedido' then p_prazo end, p_por
    from jsonb_to_recordset(p_itens) as i(versao uuid, usuario uuid)
    join fa_documentos_versao v on v.id = i.versao and v.emp_proprietaria_id = p_emp and v.situacao = 'vigente'
    join usuarios u on u.id = i.usuario and u.emp_proprietaria_id = p_emp
     and u.conta_funcao is not true and u.inativo is not true and u.deletado is not true
  on conflict do nothing
  returning a.versao_id, a.usuario_id;
end $$;
revoke all on function public.fa_documento_leitura_registrar(uuid, text, jsonb, date, uuid) from public, anon, authenticated;
grant execute on function public.fa_documento_leitura_registrar(uuid, text, jsonb, date, uuid) to service_role;
revoke all on function public.fa_documentos_leitura_avisos_proteger() from public, anon, authenticated;

comment on table public.fa_documentos_leitura_avisos is 'Avisos da confirmação de leitura: pedido, cobrança e lembrete de atraso enviados a cada pessoa. Só recebe acréscimo. [lgpd:identificacao|titulares:usuarios]';
comment on column public.fa_documentos_leitura_avisos.versao_id is 'Revisão em vigor quando o aviso saiu.';
comment on column public.fa_documentos_leitura_avisos.leitura_id is 'Revisão cuja leitura vale (a mesma quando só o código muda).';
comment on column public.fa_documentos_leitura_avisos.usuario_id is 'Quem foi avisado. [lgpd:identificacao]';
comment on column public.fa_documentos_leitura_avisos.enviado_por is 'Quem cobrou (vazio = o sistema). [lgpd:identificacao]';
comment on column public.fa_documentos_leitura_avisos.prazo is 'Até quando a pessoa devia ler; gravado no pedido.';
comment on column public.fa_documentos_leitura_avisos.dia is 'Dia do aviso (horário de Brasília); limita cobrança e lembrete a um por dia.';
