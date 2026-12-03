-- POR QUÊ: Gestão (03/12/2026). Quem administra o sistema (usuários e
--   permissões, configurações, Gestão do sistema) mexe no acesso de todos, nas
--   chaves de API e nas contas de e-mail e de IA. A verificação em duas etapas
--   existia, mas só era exigida por uma chave do servidor, para todas as
--   entidades de uma vez (e está desligada). Cada entidade passa a poder exigir
--   o aplicativo autenticador dos seus administradores.
-- COMO:
--   acessos_seguranca_config (uma linha por entidade): exigir_2fa_admins
--   (padrão desligado — a entidade liga na Gestão › Usuários). Lida pelo proxy
--   com o cliente de serviço; sem dado pessoal além de quem mudou.
--   Idempotente.

create table if not exists public.acessos_seguranca_config (
  emp_proprietaria_id uuid primary key references public.empresa(id) on delete cascade,
  exigir_2fa_admins boolean not null default false,
  atualizado_por uuid references public.usuarios(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.acessos_seguranca_config enable row level security;
drop policy if exists tenant_isolation on public.acessos_seguranca_config;
create policy tenant_isolation on public.acessos_seguranca_config to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid)
  with check (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);
revoke all on table public.acessos_seguranca_config from public, anon;
grant select, insert, update, delete on table public.acessos_seguranca_config to authenticated;
grant all on table public.acessos_seguranca_config to service_role;
drop trigger if exists set_emp_from_jwt on public.acessos_seguranca_config;
create trigger set_emp_from_jwt before insert on public.acessos_seguranca_config
  for each row execute function public.set_emp_from_jwt();

comment on table public.acessos_seguranca_config is 'Segurança do acesso ao painel por entidade (Gestão, 03/12/2026): se os administradores precisam da verificação em duas etapas. [lgpd:nenhum]';
comment on column public.acessos_seguranca_config.exigir_2fa_admins is 'true = quem tem usuários e permissões, configurações ou Gestão do sistema só usa o painel depois de cadastrar o aplicativo autenticador.';
comment on column public.acessos_seguranca_config.atualizado_por is 'Quem mudou a configuração por último. [lgpd:identificacao]';
