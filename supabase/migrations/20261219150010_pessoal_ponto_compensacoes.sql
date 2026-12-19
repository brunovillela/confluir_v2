-- Confluir — Pessoal: pedido de compensação do banco de horas (19/12/2026)
--
-- POR QUÊ: o funcionário não tinha como avisar, ANTES, que ia deixar de vir
-- (ou chegar mais tarde, sair mais cedo) para abater o saldo positivo do
-- banco de horas, nem de pedir a autorização disso. Só dava para escolher o
-- motivo "Compensação do banco de horas" na justificativa do mês, depois do
-- dia, sem registro de que o combinado foi prévio.
--
-- COMO (src/lib/db/ponto-compensacoes.ts lê e grava):
--   pessoal_ponto_compensacoes ... um pedido por dia: o dia inteiro ou um
--                                  intervalo (hora_inicio–hora_fim), a
--                                  observação, a situação (aguardando,
--                                  autorizada, recusada, cancelada) e quem
--                                  decidiu (coordenador do departamento ou a
--                                  gestão do Pessoal; nunca o próprio).
--   informada_depois ............. gravado no envio: o pedido chegou depois
--                                  do início da compensação (lançamento
--                                  posterior) — quem autoriza vê o alerta.
--   saldo_referencia ............. o último saldo do banco que o sistema
--                                  conhecia no envio (o banco é controlado
--                                  fora; só referência, não bloqueia).
--   pessoal_ausencias.compensacao_id: o dia inteiro autorizado vira a
--                                  ausência "Compensação de banco de horas"
--                                  (coluna do dia, prazo do ponto); o
--                                  intervalo não vira ausência.
-- RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.pessoal_ponto_compensacoes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  funcionario_id uuid not null references public.usuarios(id) on delete cascade,
  data date not null,
  dia_inteiro boolean not null default true,
  hora_inicio time,
  hora_fim time,
  observacao text,
  situacao text not null default 'aguardando',
  informada_depois boolean not null default false,
  saldo_referencia jsonb,
  solicitado_por uuid references public.usuarios(id) on delete set null,
  solicitado_em timestamptz not null default now(),
  decidido_por uuid references public.usuarios(id) on delete set null,
  decidido_em timestamptz,
  decisao_obs text,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint pessoal_ponto_compensacoes_situacao_check check (situacao in ('aguardando', 'autorizada', 'recusada', 'cancelada')),
  constraint pessoal_ponto_compensacoes_horas_check check (
    (dia_inteiro and hora_inicio is null and hora_fim is null)
    or (not dia_inteiro and hora_inicio is not null and hora_fim is not null and hora_fim > hora_inicio)
  )
);

create index if not exists pessoal_ponto_compensacoes_funcionario_idx
  on public.pessoal_ponto_compensacoes (emp_proprietaria_id, funcionario_id, data);
create index if not exists pessoal_ponto_compensacoes_situacao_idx
  on public.pessoal_ponto_compensacoes (emp_proprietaria_id, situacao);

do $$
declare t text := 'pessoal_ponto_compensacoes';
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

alter table public.pessoal_ausencias
  add column if not exists compensacao_id uuid references public.pessoal_ponto_compensacoes(id) on delete set null;

comment on table public.pessoal_ponto_compensacoes is 'Pedido do funcionário para compensar o banco de horas (não vir o dia inteiro ou parte dele, abatendo o saldo positivo) e a autorização do coordenador ou do Pessoal. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_ponto_compensacoes.funcionario_id is 'Funcionário que compensa. [lgpd:identificacao]';
comment on column public.pessoal_ponto_compensacoes.data is 'Dia da compensação. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_compensacoes.dia_inteiro is 'Compensa o dia inteiro (sem horário) ou só um intervalo.';
comment on column public.pessoal_ponto_compensacoes.hora_inicio is 'Início do intervalo compensado (parte do dia). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_compensacoes.hora_fim is 'Fim do intervalo compensado (parte do dia). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_compensacoes.observacao is 'O que o funcionário explicou. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_compensacoes.situacao is 'aguardando, autorizada, recusada ou cancelada.';
comment on column public.pessoal_ponto_compensacoes.informada_depois is 'O pedido chegou depois do início da compensação (lançamento posterior). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_compensacoes.saldo_referencia is 'O último saldo do banco de horas conhecido no envio ({competencia, faixa1Min, faixa2Min}); só referência. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_compensacoes.solicitado_por is 'Quem lançou o pedido (o funcionário ou o Pessoal). [lgpd:identificacao]';
comment on column public.pessoal_ponto_compensacoes.decidido_por is 'Quem autorizou ou recusou. [lgpd:identificacao]';
comment on column public.pessoal_ponto_compensacoes.decisao_obs is 'Observação de quem decidiu (motivo da recusa). [lgpd:trabalhista]';
comment on column public.pessoal_ausencias.compensacao_id is 'Pedido de compensação do banco de horas que gerou a ausência (dia inteiro autorizado).';
