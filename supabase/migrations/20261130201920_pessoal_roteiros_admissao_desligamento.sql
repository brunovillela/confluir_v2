-- Confluir — Pessoal: roteiro de admissão e de desligamento (30/11/2026)
--
-- POR QUÊ: a entrada e a saída do funcionário dependiam da memória de quem
-- faz (ASO, jornada, PIS no relógio, plano de saúde, acerto do banco, carro,
-- patrimônio, acesso ao sistema…). Não havia tela para admitir (os vínculos
-- vieram do Bubble), nem motivo do desligamento, nem controle do contrato de
-- experiência.
--
-- COMO (src/lib/pessoal-roteiro.ts decide; src/lib/db/pessoal-roteiro.ts grava):
--   vinculos_trabalhistas ... + desligamento_motivo, desligamento_aviso e os
--                             prazos da experiência (experiencia_dias_1/_2;
--                             nulo = sem contrato de experiência)
--   pessoal_roteiros ........ um por vínculo e tipo (admissao|desligamento):
--                             a data de referência, as marcas dos itens
--                             feitos à mão ou dispensados (jsonb por chave)
--                             e a conclusão. Os itens conferidos pelo sistema
--                             não são gravados: saem dos dados.
--   pessoal_folha_config .... + roteiro_itens_admissao/_desligamento: itens
--                             próprios da entidade, além da lista padrão
-- RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

alter table public.vinculos_trabalhistas add column if not exists desligamento_motivo text;
alter table public.vinculos_trabalhistas add column if not exists desligamento_aviso text;
alter table public.vinculos_trabalhistas add column if not exists experiencia_dias_1 smallint;
alter table public.vinculos_trabalhistas add column if not exists experiencia_dias_2 smallint;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'vinculos_trabalhistas_desligamento_motivo_check') then
    alter table public.vinculos_trabalhistas add constraint vinculos_trabalhistas_desligamento_motivo_check check (
      desligamento_motivo is null or desligamento_motivo in (
        'sem_justa_causa', 'pedido_demissao', 'justa_causa', 'fim_experiencia', 'antecipacao_experiencia',
        'fim_contrato', 'acordo', 'aposentadoria', 'falecimento', 'outro'
      )
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vinculos_trabalhistas_desligamento_aviso_check') then
    alter table public.vinculos_trabalhistas add constraint vinculos_trabalhistas_desligamento_aviso_check check (
      desligamento_aviso is null or desligamento_aviso in ('trabalhado', 'indenizado', 'dispensado', 'nao_se_aplica')
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vinculos_trabalhistas_experiencia_check') then
    alter table public.vinculos_trabalhistas add constraint vinculos_trabalhistas_experiencia_check check (
      (experiencia_dias_1 is null or experiencia_dias_1 between 1 and 90)
      and (experiencia_dias_2 is null or (experiencia_dias_1 is not null and experiencia_dias_1 + experiencia_dias_2 <= 90))
    );
  end if;
end $$;

create table if not exists public.pessoal_roteiros (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  funcionario_id uuid not null references public.usuarios(id),
  vinculo_id uuid not null references public.vinculos_trabalhistas(id) on delete cascade,
  tipo text not null,
  data_referencia date not null,
  marcas jsonb not null default '{}'::jsonb,
  concluido_em timestamptz,
  concluido_por uuid references public.usuarios(id) on delete set null,
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pessoal_roteiros_tipo_check check (tipo in ('admissao', 'desligamento')),
  constraint pessoal_roteiros_unico unique (vinculo_id, tipo)
);

create index if not exists pessoal_roteiros_abertos_idx on public.pessoal_roteiros (emp_proprietaria_id, concluido_em, tipo);
create index if not exists pessoal_roteiros_funcionario_idx on public.pessoal_roteiros (funcionario_id);

alter table public.pessoal_folha_config add column if not exists roteiro_itens_admissao text[];
alter table public.pessoal_folha_config add column if not exists roteiro_itens_desligamento text[];

do $$
declare t text := 'pessoal_roteiros';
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

comment on column public.vinculos_trabalhistas.desligamento_motivo is 'Motivo do desligamento: sem_justa_causa, pedido_demissao, justa_causa, fim_experiencia, antecipacao_experiencia, fim_contrato, acordo, aposentadoria, falecimento ou outro. [lgpd:trabalhista]';
comment on column public.vinculos_trabalhistas.desligamento_aviso is 'Aviso prévio: trabalhado, indenizado, dispensado ou nao_se_aplica. [lgpd:trabalhista]';
comment on column public.vinculos_trabalhistas.experiencia_dias_1 is 'Contrato de experiência: dias do primeiro período a partir da admissão (nulo = sem experiência). [lgpd:trabalhista]';
comment on column public.vinculos_trabalhistas.experiencia_dias_2 is 'Contrato de experiência: dias da prorrogação (nulo = sem prorrogação); a soma não passa de 90. [lgpd:trabalhista]';
comment on table public.pessoal_roteiros is 'Roteiro de admissão ou de desligamento do funcionário: os itens feitos à mão ou dispensados (com quem e quando) e a conclusão; os itens que o sistema confere saem dos dados. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_roteiros.funcionario_id is 'O funcionário admitido ou desligado. [lgpd:identificacao]';
comment on column public.pessoal_roteiros.vinculo_id is 'O vínculo trabalhista do roteiro.';
comment on column public.pessoal_roteiros.tipo is 'admissao ou desligamento.';
comment on column public.pessoal_roteiros.data_referencia is 'Data da admissão ou do desligamento.';
comment on column public.pessoal_roteiros.marcas is 'Por chave do item: { situacao: feito|dispensado, por, em, obs }. [lgpd:trabalhista]';
comment on column public.pessoal_roteiros.concluido_em is 'Quando o roteiro foi concluído.';
comment on column public.pessoal_roteiros.concluido_por is 'Quem concluiu o roteiro. [lgpd:identificacao]';
comment on column public.pessoal_roteiros.criado_por is 'Quem abriu o roteiro. [lgpd:identificacao]';
comment on column public.pessoal_folha_config.roteiro_itens_admissao is 'Itens próprios da entidade no roteiro de admissão, além da lista padrão.';
comment on column public.pessoal_folha_config.roteiro_itens_desligamento is 'Itens próprios da entidade no roteiro de desligamento, além da lista padrão.';
