-- Confluir — Pessoal: histórico das horas do ponto e correções lançadas no sistema do relógio (01/12/2026)
--
-- POR QUÊ (primeiro fechamento do ponto pelo AFD, novembro/2026):
--   1. Recalcular as horas de um registro (pelas marcações, em cascata nas
--      remessas seguintes ou à mão) sobrescrevia as horas extras e o saldo
--      sem rastro: a correção da marcação ficava registrada, o número de
--      horas de antes não.
--   2. Na transição, o espelho oficial continua no sistema do relógio
--      (Secullum): o Pessoal lança lá as correções aprovadas no Confluir e
--      precisa marcar o que já lançou — e saber se o dia mudou depois.
--
-- COMO:
--   pessoal_ponto_horas_historico ........ cada mudança nas horas de um
--                                          registro: antes e depois (horas
--                                          realizadas, pagas, saldo anterior
--                                          e remanescente das duas faixas),
--                                          a origem, o motivo e quem; só se
--                                          acrescenta
--   pessoal_ponto_lancamentos_externos ... o dia corrigido no Confluir que o
--                                          Pessoal lançou no sistema do
--                                          relógio: como o dia estava quando
--                                          foi lançado (se mudar depois, pede
--                                          novo lançamento), quem e quando
-- RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.pessoal_ponto_horas_historico (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  registro_id uuid not null references public.pessoal_registro_ponto(id) on delete cascade,
  funcionario_id uuid references public.usuarios(id) on delete set null,
  origem text not null,
  motivo text,
  antes jsonb not null default '{}'::jsonb,
  depois jsonb not null default '{}'::jsonb,
  feito_por uuid references public.usuarios(id) on delete set null,
  feito_em timestamptz not null default now(),
  constraint pessoal_ponto_horas_historico_origem_check check (origem in ('recalculo', 'cascata', 'edicao', 'afd', 'justificativa'))
);

create index if not exists pessoal_ponto_horas_historico_registro_idx on public.pessoal_ponto_horas_historico (registro_id, feito_em desc);

create table if not exists public.pessoal_ponto_lancamentos_externos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  registro_id uuid not null references public.pessoal_registro_ponto(id) on delete cascade,
  data date not null,
  sistema text not null default 'secullum',
  dia jsonb not null,
  lancado_por uuid references public.usuarios(id) on delete set null,
  lancado_em timestamptz not null default now(),
  constraint pessoal_ponto_lancamentos_externos_unico unique (registro_id, data, sistema)
);

do $$
declare t text;
begin
  foreach t in array array['pessoal_ponto_horas_historico', 'pessoal_ponto_lancamentos_externos'] loop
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

comment on table public.pessoal_ponto_horas_historico is 'Cada mudança nas horas de um registro de ponto (horas extras realizadas e pagas, saldo do banco): antes, depois, origem, motivo e quem. Só se acrescenta. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_ponto_horas_historico.registro_id is 'Registro de ponto (pessoal_registro_ponto) cujas horas mudaram.';
comment on column public.pessoal_ponto_horas_historico.funcionario_id is 'Dono do registro. [lgpd:identificacao]';
comment on column public.pessoal_ponto_horas_historico.origem is 'recalculo (pelas marcações, a pedido), cascata (saldo refeito por mudança numa remessa anterior), edicao (horas digitadas), afd (aplicar o AFD) ou justificativa (aprovação que corrigiu o dia).';
comment on column public.pessoal_ponto_horas_historico.motivo is 'O que levou à mudança (ex.: a remessa de origem da cascata). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_horas_historico.antes is 'Horas antes: { horas_realizadas_70, horas_realizadas_100, horas_pagas_70, horas_pagas_100, saldo_remessa_anterior_70/100, saldo_remanescente_70/100 }. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_horas_historico.depois is 'Horas depois, nos mesmos campos. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_horas_historico.feito_por is 'Quem fez a mudança (nulo quando automática, sem sessão). [lgpd:identificacao]';
comment on column public.pessoal_ponto_horas_historico.feito_em is 'Quando.';
comment on table public.pessoal_ponto_lancamentos_externos is 'Dia do ponto corrigido no Confluir que o Pessoal lançou no sistema do relógio (Secullum), para o espelho oficial: como o dia estava ao ser lançado, quem e quando. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_ponto_lancamentos_externos.registro_id is 'Registro de ponto do dia.';
comment on column public.pessoal_ponto_lancamentos_externos.data is 'Dia lançado.';
comment on column public.pessoal_ponto_lancamentos_externos.sistema is 'Sistema em que foi lançado (secullum).';
comment on column public.pessoal_ponto_lancamentos_externos.dia is 'O dia no momento do lançamento: { marcacoes, ocorrencia }. Se o dia mudar depois, o lançamento fica desatualizado. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_lancamentos_externos.lancado_por is 'Quem lançou. [lgpd:identificacao]';
comment on column public.pessoal_ponto_lancamentos_externos.lancado_em is 'Quando marcou como lançado.';
