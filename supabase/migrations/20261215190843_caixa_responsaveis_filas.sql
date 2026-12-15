-- Confluir — Caixa de entrada por responsável (15/12/2026)
--
-- POR QUÊ: a Caixa de entrada e os avisos de pedido novo iam para todo mundo
-- que tem a permissão da fila, mesmo quem não executa (administração,
-- diretoria, quem cobre colega). A permissão diz quem PODE agir; faltava dizer
-- quem DEVE agir. Plano em docs/plano-caixa-entrada.md.
--
-- COMO (src/lib/caixa-filas.ts decide; src/lib/db/caixa-responsaveis.ts lê e grava):
--   plataforma_filas_responsaveis .. quem responde por uma área da Caixa
--                                    (alvo 'area:<id>') ou, como exceção, por
--                                    uma fila só ('fila:<chave>'). Nomeados
--                                    pela administração em Gestão → Quem
--                                    cuida de quê.
--   plataforma_filas_acompanhadas .. filas que a pessoa quer manter na Caixa
--                                    (e nos avisos) sem ser a responsável.
-- Sem nenhuma linha, tudo segue como antes (fila sem responsável vai a todos
-- com acesso). RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.plataforma_filas_responsaveis (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  alvo text not null,
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint plataforma_filas_responsaveis_alvo_check check (alvo ~ '^(area|fila):[a-z0-9_]+$'),
  constraint plataforma_filas_responsaveis_unico unique (emp_proprietaria_id, alvo, usuario_id)
);

create table if not exists public.plataforma_filas_acompanhadas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  fila text not null,
  created_at timestamptz not null default now(),
  constraint plataforma_filas_acompanhadas_fila_check check (fila ~ '^[a-z0-9_]+$'),
  constraint plataforma_filas_acompanhadas_unico unique (emp_proprietaria_id, usuario_id, fila)
);

create index if not exists plataforma_filas_acompanhadas_fila_idx
  on public.plataforma_filas_acompanhadas (emp_proprietaria_id, fila);

do $$
declare t text;
begin
  foreach t in array array['plataforma_filas_responsaveis', 'plataforma_filas_acompanhadas'] loop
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

comment on table public.plataforma_filas_responsaveis is
  'Quem responde por uma área (ou, como exceção, por uma fila) da Caixa de entrada: só essas pessoas recebem a fila na Caixa e os avisos de pedido novo. Nomeados pela administração. [lgpd:identificacao|titulares:usuários do painel (funcionários e diretores)]';
comment on column public.plataforma_filas_responsaveis.alvo is
  '''area:<id>'' (área inteira, ids em src/lib/caixa-filas.ts) ou ''fila:<chave>'' (uma fila da Caixa).';
comment on column public.plataforma_filas_responsaveis.usuario_id is
  'A pessoa responsável. [lgpd:identificacao]';
comment on column public.plataforma_filas_responsaveis.criado_por is
  'Quem nomeou. [lgpd:identificacao]';

comment on table public.plataforma_filas_acompanhadas is
  'Filas da Caixa de entrada que a pessoa escolheu acompanhar sem ser a responsável: continuam na Caixa dela e nos avisos. [lgpd:identificacao|titulares:usuários do painel (funcionários e diretores)]';
comment on column public.plataforma_filas_acompanhadas.usuario_id is
  'Quem acompanha. [lgpd:identificacao]';
comment on column public.plataforma_filas_acompanhadas.fila is
  'Chave da fila da Caixa (src/lib/caixa-filas.ts).';
