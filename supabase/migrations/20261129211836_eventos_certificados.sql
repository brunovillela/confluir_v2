-- Certificado de participação nos eventos.
--
-- POR QUÊ: pedido de 29/11/2026. Os congressos já emitem certificado com
-- código conferível em /verificar; os eventos comuns (seminário, curso,
-- encontro) não tinham nenhum, e a entidade fazia um a um no editor de texto.
--
-- COMO:
--  • eventos.certificado (padrão: desligado): o evento emite certificado. Ligado,
--    depois que o evento termina, quem teve presença registrada baixa o seu
--    pela página da inscrição, e a gestão emite os de todos de uma vez.
--  • eventos_certificados: um por inscrição (o válido), com código público
--    ("E" + 7 caracteres), o nome como saiu e em quantos dias a pessoa esteve.
--    Revogar não apaga — o /verificar passa a dizer que foi revogado.
--  • RLS por tenant e trilha de auditoria, como os certificados dos congressos.
--  Idempotente.

alter table public.eventos
  add column if not exists certificado boolean not null default false;
comment on column public.eventos.certificado is 'O evento emite certificado de participação a quem teve presença registrada, depois do término. [lgpd:nenhum]';

create table if not exists public.eventos_certificados (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  evento_id uuid not null references public.eventos(id) on delete cascade,
  inscricao_id uuid not null references public.eventos_inscricoes(id) on delete cascade,
  codigo text not null unique,
  nome text not null,
  dias_presente integer not null default 1,
  total_dias integer not null default 1,
  emitido_em timestamptz not null default now(),
  emitido_por text,
  revogado_em timestamptz,
  revogado_motivo text
);
create unique index if not exists eventos_certificados_um_valido
  on public.eventos_certificados (evento_id, inscricao_id) where revogado_em is null;
create index if not exists eventos_certificados_evento
  on public.eventos_certificados (emp_proprietaria_id, evento_id);

alter table public.eventos_certificados enable row level security;
drop policy if exists tenant_isolation on public.eventos_certificados;
create policy tenant_isolation on public.eventos_certificados to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid)
  with check (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);
drop trigger if exists set_emp_from_jwt on public.eventos_certificados;
create trigger set_emp_from_jwt before insert on public.eventos_certificados
  for each row execute function public.set_emp_from_jwt();
drop trigger if exists auditoria_registrar on public.eventos_certificados;
create trigger auditoria_registrar after insert or update or delete on public.eventos_certificados
  for each row execute function public.registrar_auditoria();
revoke all on table public.eventos_certificados from public, anon;
grant all on table public.eventos_certificados to service_role;
-- Emitir e revogar (update); nunca apagar.
grant select, insert, update on table public.eventos_certificados to authenticated;

comment on table public.eventos_certificados is 'Certificados de participação em eventos: código conferível em /verificar, nome e dias de presença no momento da emissão. Revogar não apaga. [lgpd:identificacao|titulares:filiados e convidados]';
comment on column public.eventos_certificados.codigo is 'Código público do certificado (QR e /verificar). [lgpd:nenhum]';
comment on column public.eventos_certificados.nome is 'Nome como saiu no certificado. [lgpd:identificacao]';
comment on column public.eventos_certificados.dias_presente is 'Em quantos dias do evento a pessoa teve presença registrada, na emissão. [lgpd:nenhum]';
comment on column public.eventos_certificados.total_dias is 'Quantos dias o evento tinha, na emissão. [lgpd:nenhum]';
comment on column public.eventos_certificados.emitido_por is 'Quem emitiu (nome) ou "Página da inscrição", quando a própria pessoa baixou. [lgpd:identificacao]';
comment on column public.eventos_certificados.revogado_motivo is 'Por que o certificado foi revogado. [lgpd:nenhum]';
