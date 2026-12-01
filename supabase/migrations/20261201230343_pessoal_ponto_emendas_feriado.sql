-- Confluir — Pessoal: emendas de feriado e compensação (01/12/2026)
--
-- POR QUÊ: a entidade libera o dia útil "ilhado" entre um feriado (ou um
-- abono concedido) e o fim de semana — a emenda — e os funcionários
-- compensam trabalhando alguns minutos a mais por dia ao longo do período.
-- A conta (quantos dias úteis sobram, descontadas as férias, as próprias
-- emendas e os dias não úteis; quantos minutos por dia cada um compensa) era
-- feita à mão, uma vez por ano, e não chegava ao ponto: a emenda sem batida
-- virava falta para justificar.
--
-- COMO (src/lib/ponto-emendas.ts calcula; src/lib/db/ponto-emendas.ts lê e grava):
--   pessoal_ponto_emendas ....... o período de compensação (em geral o ano):
--                                 nome, início, fim, quantos dias corridos de
--                                 férias descontar (padrão 30), o modo de cálculo
--                                 e quais feriados entram na conta. Cada entidade
--                                 (e cada período) decide:
--                                   linear ...... uma conta por carga horária,
--                                                 igual para todos da mesma
--                                                 jornada (o feriado municipal
--                                                 quebraria a linearidade:
--                                                 por padrão fica de fora)
--                                   funcionario . a conta de cada pessoa: a
--                                                 jornada, a sede, o vínculo e
--                                                 as férias proporcionais
--   pessoal_ponto_emendas_dias .. os dias do período: 'emenda' (folga a
--                                 compensar) ou 'abono' (folga concedida, sem
--                                 compensação, que também cria emenda), com o
--                                 motivo e as sedes em que vale (nenhuma = todas)
-- No AFD do ponto, o dia de emenda entra como "Compensado" e o de abono como
-- "Abono": não viram falta. RLS tenant_isolation, set_emp_from_jwt e
-- auditoria. Idempotente.

create table if not exists public.pessoal_ponto_emendas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  nome text not null,
  inicio date not null,
  fim date not null,
  dias_ferias integer not null default 30,
  modo text not null default 'linear',
  feriados text[] not null default '{nacional,estadual}'::text[],
  observacao text,
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pessoal_ponto_emendas_nome_check check (length(trim(nome)) > 0),
  constraint pessoal_ponto_emendas_periodo_check check (fim >= inicio and fim <= inicio + 731),
  constraint pessoal_ponto_emendas_ferias_check check (dias_ferias between 0 and 60),
  constraint pessoal_ponto_emendas_modo_check check (modo in ('linear', 'funcionario')),
  constraint pessoal_ponto_emendas_feriados_check check (feriados <@ array['nacional', 'estadual', 'municipal']::text[])
);

create index if not exists pessoal_ponto_emendas_emp_idx on public.pessoal_ponto_emendas (emp_proprietaria_id, inicio);

create table if not exists public.pessoal_ponto_emendas_dias (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  emenda_id uuid not null references public.pessoal_ponto_emendas(id) on delete cascade,
  data date not null,
  tipo text not null default 'emenda',
  motivo text,
  sede_ids uuid[] not null default '{}'::uuid[],
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint pessoal_ponto_emendas_dias_tipo_check check (tipo in ('emenda', 'abono')),
  constraint pessoal_ponto_emendas_dias_unico unique (emenda_id, data)
);

create index if not exists pessoal_ponto_emendas_dias_emp_idx on public.pessoal_ponto_emendas_dias (emp_proprietaria_id, data);

do $$
declare t text;
begin
  foreach t in array array['pessoal_ponto_emendas', 'pessoal_ponto_emendas_dias'] loop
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

comment on table public.pessoal_ponto_emendas is 'Período de compensação das emendas de feriado (em geral o ano): os dias de emenda folgados e quantos dias de férias descontar no cálculo dos minutos a compensar por dia.';
comment on column public.pessoal_ponto_emendas.nome is 'Nome do período (ex.: Emendas de 2027).';
comment on column public.pessoal_ponto_emendas.inicio is 'Primeiro dia do período de compensação.';
comment on column public.pessoal_ponto_emendas.fim is 'Último dia do período de compensação.';
comment on column public.pessoal_ponto_emendas.dias_ferias is 'Dias corridos de férias descontados (no modo por funcionário, proporcionais ao tempo de vínculo no período).';
comment on column public.pessoal_ponto_emendas.modo is 'linear (uma conta por carga horária, igual para todos da mesma jornada) ou funcionario (a conta de cada pessoa: jornada, sede, vínculo, férias proporcionais).';
comment on column public.pessoal_ponto_emendas.feriados is 'Feriados que entram na conta e nas sugestões: nacional, estadual, municipal.';
comment on column public.pessoal_ponto_emendas.observacao is 'Observação livre (acordo, comunicado aos funcionários).';
comment on column public.pessoal_ponto_emendas.criado_por is 'Quem cadastrou. [lgpd:identificacao]';
comment on table public.pessoal_ponto_emendas_dias is 'Dia do período de emendas: emenda (folga a compensar) ou abono (folga concedida, sem compensação).';
comment on column public.pessoal_ponto_emendas_dias.emenda_id is 'Período de emendas (pessoal_ponto_emendas).';
comment on column public.pessoal_ponto_emendas_dias.data is 'O dia.';
comment on column public.pessoal_ponto_emendas_dias.tipo is 'emenda (compensada) ou abono (não compensado).';
comment on column public.pessoal_ponto_emendas_dias.motivo is 'Motivo (ex.: Emenda de Corpus Christi).';
comment on column public.pessoal_ponto_emendas_dias.sede_ids is 'Sedes (empresa_sede) em que vale; vazio = todas.';
comment on column public.pessoal_ponto_emendas_dias.criado_por is 'Quem lançou. [lgpd:identificacao]';
