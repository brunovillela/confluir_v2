-- Confluir — caixa: lembrete de quem pegou dinheiro (22/12/2026)
--
-- POR QUÊ: o responsável por um caixa às vezes entrega dinheiro a alguém
-- (R$ 100 para o José) e não tinha onde anotar. É lembrete pessoal: não mexe
-- no saldo, no extrato nem na prestação de contas, e o Financeiro não vê.
-- A pessoa pode não ter cadastro: só o nome, em texto livre.
--
-- COMO: `caixa_lembretes`, do usuário que anotou. Em aberto enquanto
-- `devolvido_em` é null. O recorte por usuário é feito no servidor
-- (src/lib/db/caixa-lembretes.ts); a política isola a entidade.
-- Idempotente.

create table if not exists public.caixa_lembretes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  nome text not null,
  valor numeric(15, 2) not null check (valor > 0),
  entregue_em date not null,
  observacao text,
  devolvido_em timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists caixa_lembretes_usuario_idx
  on public.caixa_lembretes (usuario_id, entregue_em desc);

alter table public.caixa_lembretes enable row level security;
drop policy if exists tenant_isolation on public.caixa_lembretes;
create policy tenant_isolation on public.caixa_lembretes to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid)
  with check (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);
drop trigger if exists set_emp_from_jwt on public.caixa_lembretes;
create trigger set_emp_from_jwt before insert on public.caixa_lembretes
  for each row execute function public.set_emp_from_jwt();
revoke all on table public.caixa_lembretes from public, anon;
grant select, insert, update, delete on table public.caixa_lembretes to authenticated;
grant all on table public.caixa_lembretes to service_role;

comment on table public.caixa_lembretes is 'Lembrete pessoal do responsável por um caixa: a quem entregou dinheiro. Não entra no saldo nem na prestação de contas. [lgpd:identificacao,financeiro|titulares:terceiros]';
comment on column public.caixa_lembretes.usuario_id is 'Quem anotou; só ele vê. [lgpd:nenhum]';
comment on column public.caixa_lembretes.nome is 'Quem pegou o dinheiro, em texto livre (pode não ter cadastro). [lgpd:identificacao]';
comment on column public.caixa_lembretes.valor is 'Quanto está com a pessoa. [lgpd:financeiro]';
comment on column public.caixa_lembretes.entregue_em is 'Dia em que o dinheiro foi entregue. [lgpd:nenhum]';
comment on column public.caixa_lembretes.observacao is 'Anotação livre. [lgpd:identificacao]';
comment on column public.caixa_lembretes.devolvido_em is 'Quando foi marcado como devolvido; null = em aberto. [lgpd:nenhum]';
