-- Confluir — Pessoal: "Marcar como visto" no uso fora do expediente
--
-- POR QUÊ: o aviso "Uso fora do expediente para olhar", da caixa de entrada,
-- é recalculado com o uso do mês e só sumia na virada do mês. Quem já tinha
-- olhado o caso continuava com o aviso aceso (pedido de 22/12/2026).
--
-- COMO: a gestão do Pessoal marca o funcionário como visto no mês, com uma
-- observação opcional. A linha guarda o retrato do que foi visto (minutos a
-- considerar e os dias de uso em férias ou afastamento): o aviso volta quando
-- surge um dia de afastamento que não estava no retrato, ou quando o tempo
-- passa do limite pela primeira vez ou cresce mais um limite inteiro. Uma linha
-- por pessoa e mês; marcar de novo atualiza o retrato, e a auditoria guarda o
-- anterior. RLS por entidade, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.pessoal_uso_vistos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  competencia text not null,
  considerado_min integer not null default 0,
  dias_afastamento date[] not null default '{}',
  observacao text,
  visto_por uuid references public.usuarios(id) on delete set null,
  visto_em timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint pessoal_uso_vistos_competencia check (competencia ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  constraint pessoal_uso_vistos_considerado check (considerado_min >= 0),
  constraint pessoal_uso_vistos_observacao_curta check (observacao is null or length(observacao) <= 300),
  constraint pessoal_uso_vistos_um_por_mes unique (emp_proprietaria_id, usuario_id, competencia)
);

create index if not exists pessoal_uso_vistos_competencia_idx on public.pessoal_uso_vistos (emp_proprietaria_id, competencia);

do $$
declare t text := 'pessoal_uso_vistos';
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists tenant_isolation on public.%I', t);
  execute format(
    'create policy tenant_isolation on public.%I to authenticated
       using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)
       with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)', t);
  execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
  execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
  execute format('revoke all on table public.%I from public, anon', t);
  execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
  execute format('grant all on table public.%I to service_role', t);
  execute format('drop trigger if exists auditoria_registrar on public.%I', t);
  execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
end $$;

comment on table public.pessoal_uso_vistos is 'Uso do painel fora do expediente que a gestão do Pessoal marcou como visto, por funcionário e mês, com o retrato do que foi visto (22/12/2026). [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_uso_vistos.usuario_id is 'Funcionário cujo uso foi visto. [lgpd:identificacao]';
comment on column public.pessoal_uso_vistos.competencia is 'Mês (AAAA-MM) a que o visto se refere.';
comment on column public.pessoal_uso_vistos.considerado_min is 'Minutos fora do expediente a considerar no mês quando foi visto. [lgpd:trabalhista]';
comment on column public.pessoal_uso_vistos.dias_afastamento is 'Dias de férias ou afastamento com uso do painel quando foi visto. [lgpd:trabalhista]';
comment on column public.pessoal_uso_vistos.observacao is 'Observação livre de quem viu (até 300 caracteres). [lgpd:trabalhista]';
comment on column public.pessoal_uso_vistos.visto_por is 'Quem marcou como visto. [lgpd:identificacao]';
comment on column public.pessoal_uso_vistos.visto_em is 'Quando foi marcado como visto.';
