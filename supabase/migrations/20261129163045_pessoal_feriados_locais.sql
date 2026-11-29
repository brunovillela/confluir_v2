-- Confluir — Pessoal: feriados estaduais e municipais por sede (29/11/2026)
--
-- POR QUÊ: o sistema só conhecia os feriados nacionais (src/lib/feriados.ts).
-- Num feriado municipal ou estadual sem batida, o AFD montava o dia vazio e
-- ele virava falta para justificar; o uso fora do expediente contava o dia
-- como de trabalho; e o início das férias não olhava a véspera desses
-- feriados. Entidade com sedes em cidades diferentes (Macaé e Campos) tem
-- feriados diferentes por sede.
--
-- COMO (src/lib/feriados-locais.ts decide; src/lib/db/feriados.ts lê e grava):
--   pessoal_feriados ......... o feriado: dia, nome, estadual ou municipal,
--                              se repete todo ano e em quais sedes vale
--                              (nenhuma marcada = todas)
--   pessoal_funcionario_sede . onde cada funcionário trabalha (uma sede por
--                              pessoa); sem ela, valem só os feriados de
--                              todas as sedes (ou os da única sede)
-- RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.pessoal_feriados (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  data date not null,
  nome text not null,
  abrangencia text not null default 'municipal',
  recorrente boolean not null default true,
  sede_ids uuid[] not null default '{}'::uuid[],
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint pessoal_feriados_abrangencia_check check (abrangencia in ('estadual', 'municipal')),
  constraint pessoal_feriados_nome_check check (length(trim(nome)) > 0)
);

create index if not exists pessoal_feriados_emp_idx on public.pessoal_feriados (emp_proprietaria_id, data);

create table if not exists public.pessoal_funcionario_sede (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  funcionario_id uuid not null references public.usuarios(id) on delete cascade,
  sede_id uuid not null references public.empresa_sede(id) on delete cascade,
  atualizado_por uuid references public.usuarios(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint pessoal_funcionario_sede_unico unique (emp_proprietaria_id, funcionario_id)
);

do $$
declare t text;
begin
  foreach t in array array['pessoal_feriados', 'pessoal_funcionario_sede'] loop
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
  end loop;
end $$;

comment on table public.pessoal_feriados is 'Feriado estadual ou municipal da entidade (os nacionais o sistema já conhece), por sede: entra no ponto, no uso fora do expediente e no início das férias.';
comment on column public.pessoal_feriados.data is 'Dia do feriado (se recorrente, vale o dia e o mês em todo ano a partir deste).';
comment on column public.pessoal_feriados.nome is 'Nome do feriado (ex.: Aniversário de Macaé).';
comment on column public.pessoal_feriados.abrangencia is 'estadual ou municipal.';
comment on column public.pessoal_feriados.recorrente is 'Repete todo ano no mesmo dia e mês.';
comment on column public.pessoal_feriados.sede_ids is 'Sedes (empresa_sede) em que vale; vazio = todas.';
comment on column public.pessoal_feriados.criado_por is 'Quem cadastrou. [lgpd:identificacao]';
comment on table public.pessoal_funcionario_sede is 'Sede em que cada funcionário trabalha (uma por pessoa): decide os feriados locais que valem para ele. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_funcionario_sede.funcionario_id is 'Funcionário. [lgpd:identificacao]';
comment on column public.pessoal_funcionario_sede.sede_id is 'Sede (empresa_sede) onde trabalha. [lgpd:trabalhista]';
comment on column public.pessoal_funcionario_sede.atualizado_por is 'Quem definiu. [lgpd:identificacao]';
