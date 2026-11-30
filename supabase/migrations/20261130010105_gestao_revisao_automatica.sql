-- POR QUÊ: Gestão (29/11/2026). A revisão periódica de acessos (20/11) só
--   acontecia quando alguém da Gestão lembrava de abrir o ciclo — e o
--   coordenador que não respondia só era cobrado à mão. A entidade passa a
--   poder deixar a revisão abrir sozinha a cada trimestre (o tick diário da
--   Gestão abre o ciclo do trimestre e lembra quem não respondeu).
-- COMO:
--   acessos_revisao_config (uma linha por entidade): automatica (abre sozinha
--   no início de cada trimestre; padrão desligado — a entidade liga na tela),
--   prazo_dias (prazo de resposta do ciclo aberto sozinho). Sem dado pessoal
--   além de quem mudou.
--   Idempotente.

create table if not exists public.acessos_revisao_config (
  emp_proprietaria_id uuid primary key references public.empresa(id) on delete cascade,
  automatica boolean not null default false,
  prazo_dias integer not null default 15,
  atualizado_por uuid references public.usuarios(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint acessos_revisao_config_prazo_valido check (prazo_dias between 3 and 60)
);

alter table public.acessos_revisao_config enable row level security;
drop policy if exists tenant_isolation on public.acessos_revisao_config;
create policy tenant_isolation on public.acessos_revisao_config to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid)
  with check (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);
revoke all on table public.acessos_revisao_config from public, anon;
grant select, insert, update, delete on table public.acessos_revisao_config to authenticated;
grant all on table public.acessos_revisao_config to service_role;
drop trigger if exists set_emp_from_jwt on public.acessos_revisao_config;
create trigger set_emp_from_jwt before insert on public.acessos_revisao_config
  for each row execute function public.set_emp_from_jwt();

comment on table public.acessos_revisao_config is 'Revisão periódica de acessos automática (Gestão, 29/11/2026): se o ciclo abre sozinho a cada trimestre e o prazo de resposta. [lgpd:nenhum]';
comment on column public.acessos_revisao_config.automatica is 'true = o tick diário abre o ciclo do trimestre quando ainda não houve revisão nele (e não há outra aberta).';
comment on column public.acessos_revisao_config.prazo_dias is 'Dias de prazo para responder, contados da abertura automática.';
comment on column public.acessos_revisao_config.atualizado_por is 'Quem mudou a configuração por último. [lgpd:identificacao]';
