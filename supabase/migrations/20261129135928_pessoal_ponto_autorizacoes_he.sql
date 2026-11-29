-- Confluir — Pessoal: autorização prévia de hora extra (29/11/2026)
--
-- POR QUÊ (ondas da operação do ponto, Onda A): o coordenador do
-- departamento ou a gestão do Pessoal informa ANTES que um funcionário (ou um
-- grupo) deve fazer hora extra num dia ou período. A hora extra coberta
-- dispensa a justificativa do funcionário (Onda B), salvo condições
-- inaceitáveis: intervalo intrajornada abaixo do mínimo (art. 71 CLT),
-- interjornada abaixo de 11 h (art. 66), hora extra acima do limite diário
-- (art. 59), jornada acima do máximo, DSR/feriado não previsto, horas além
-- das autorizadas. Os limites são da entidade (multitenant).
--
-- COMO (src/lib/ponto-autorizacoes.ts avalia; src/lib/db/ponto-autorizacoes.ts grava):
--   pessoal_ponto_autorizacoes_he ... uma linha por pessoa autorizada (o lote
--                                     amarra as de um mesmo pedido): período,
--                                     limite diário, DSR/feriado, motivo,
--                                     quem autorizou e o cancelamento
--   pessoal_folha_config ............ limites das condições inaceitáveis e o
--                                     prazo da justificativa (Onda B)
-- RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.pessoal_ponto_autorizacoes_he (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  lote_id uuid not null,
  funcionario_id uuid not null references public.usuarios(id),
  inicio date not null,
  fim date not null,
  limite_diario_min smallint,
  dsr_feriado boolean not null default false,
  motivo text not null,
  autorizado_por uuid references public.usuarios(id) on delete set null,
  papel text not null default 'pessoal',
  created_at timestamptz not null default now(),
  cancelada_em timestamptz,
  cancelada_por uuid references public.usuarios(id) on delete set null,
  motivo_cancelamento text,
  constraint pessoal_ponto_autorizacoes_he_periodo_check check (fim >= inicio),
  constraint pessoal_ponto_autorizacoes_he_limite_check check (limite_diario_min is null or limite_diario_min between 1 and 720),
  constraint pessoal_ponto_autorizacoes_he_papel_check check (papel in ('pessoal', 'coordenador')),
  constraint pessoal_ponto_autorizacoes_he_motivo_check check (length(trim(motivo)) > 0)
);

create index if not exists pessoal_ponto_autorizacoes_he_func_idx on public.pessoal_ponto_autorizacoes_he (emp_proprietaria_id, funcionario_id, inicio);
create index if not exists pessoal_ponto_autorizacoes_he_lote_idx on public.pessoal_ponto_autorizacoes_he (lote_id);

do $$
declare t text := 'pessoal_ponto_autorizacoes_he';
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists tenant_isolation on public.%I', t);
  execute format(
    'create policy tenant_isolation on public.%I to authenticated
       using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)
       with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)', t);
  execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
  execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
  execute format('drop trigger if exists auditoria_registrar on public.%I', t);
  execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  execute format('revoke all on table public.%I from public, anon', t);
  execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
  execute format('grant all on table public.%I to service_role', t);
end $$;

-- Limites das condições inaceitáveis e prazo da justificativa (por entidade).
alter table public.pessoal_folha_config add column if not exists ponto_he_limite_diario_min smallint not null default 120;
alter table public.pessoal_folha_config add column if not exists ponto_intervalo_min smallint not null default 60;
alter table public.pessoal_folha_config add column if not exists ponto_interjornada_min smallint not null default 660;
alter table public.pessoal_folha_config add column if not exists ponto_jornada_max_min smallint not null default 600;
alter table public.pessoal_folha_config add column if not exists ponto_prazo_justificativa_dias smallint not null default 3;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pessoal_folha_config_ponto_limites_check') then
    alter table public.pessoal_folha_config
      add constraint pessoal_folha_config_ponto_limites_check check (
        ponto_he_limite_diario_min between 1 and 720
        and ponto_intervalo_min between 0 and 240
        and ponto_interjornada_min between 0 and 1440
        and ponto_jornada_max_min between 60 and 1440
        and ponto_prazo_justificativa_dias between 1 and 60
      );
  end if;
end $$;

comment on table public.pessoal_ponto_autorizacoes_he is 'Autorização prévia de hora extra: quem, em que período, até quantas horas por dia e por quê. Dispensa a justificativa do funcionário, salvo condições inaceitáveis. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_ponto_autorizacoes_he.lote_id is 'Amarra as autorizações criadas num mesmo pedido (várias pessoas).';
comment on column public.pessoal_ponto_autorizacoes_he.funcionario_id is 'Funcionário autorizado. [lgpd:identificacao]';
comment on column public.pessoal_ponto_autorizacoes_he.inicio is 'Primeiro dia autorizado.';
comment on column public.pessoal_ponto_autorizacoes_he.fim is 'Último dia autorizado (igual ao início para um dia só).';
comment on column public.pessoal_ponto_autorizacoes_he.limite_diario_min is 'Hora extra autorizada por dia, em minutos (null = o limite diário da entidade). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_autorizacoes_he.dsr_feriado is 'Vale também em domingo, folga e feriado.';
comment on column public.pessoal_ponto_autorizacoes_he.motivo is 'Por que a hora extra é necessária (evento, plantão, assembleia…). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_autorizacoes_he.autorizado_por is 'Quem autorizou. [lgpd:identificacao]';
comment on column public.pessoal_ponto_autorizacoes_he.papel is 'Como autorizou: pessoal (gestão do Pessoal) ou coordenador (do departamento da pessoa).';
comment on column public.pessoal_ponto_autorizacoes_he.cancelada_em is 'Cancelada (deixa de valer dali em diante; o histórico fica).';
comment on column public.pessoal_ponto_autorizacoes_he.cancelada_por is 'Quem cancelou. [lgpd:identificacao]';
comment on column public.pessoal_ponto_autorizacoes_he.motivo_cancelamento is 'Por que foi cancelada.';
comment on column public.pessoal_folha_config.ponto_he_limite_diario_min is 'Limite diário de hora extra (minutos; CLT art. 59: 120). Acima dele, a hora extra exige justificativa mesmo autorizada.';
comment on column public.pessoal_folha_config.ponto_intervalo_min is 'Intervalo intrajornada mínimo em jornada acima de 6 h (minutos; CLT art. 71: 60).';
comment on column public.pessoal_folha_config.ponto_interjornada_min is 'Descanso mínimo entre jornadas (minutos; CLT art. 66: 660 = 11 h).';
comment on column public.pessoal_folha_config.ponto_jornada_max_min is 'Jornada máxima no dia (minutos; padrão 600 = 10 h).';
comment on column public.pessoal_folha_config.ponto_prazo_justificativa_dias is 'Dias úteis para o funcionário justificar uma ocorrência do ponto.';
