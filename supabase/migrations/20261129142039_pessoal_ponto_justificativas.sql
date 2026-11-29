-- Confluir — Pessoal: justificativa do funcionário nas ocorrências do ponto (29/11/2026)
--
-- POR QUÊ (ondas da operação do ponto, Onda B): cada dia do espelho com
-- ocorrência — hora extra sem autorização prévia, condição inaceitável
-- (intervalo, descanso, limite diário, jornada máxima), marcação ímpar,
-- jornada a menos, falta sem registro — pede a justificativa do próprio
-- funcionário, no prazo da entidade, e a decisão do coordenador do
-- departamento ou da gestão do Pessoal. Hoje o ponto chega pronto, sem a voz
-- do funcionário nem prova do porquê de cada alteração.
--
-- COMO: as ocorrências NÃO são gravadas — saem das marcações a cada leitura
-- (src/lib/ponto-ocorrencias.ts), e a correção de uma marcação reflete na
-- hora. Aqui fica só o que a pessoa respondeu e o que foi decidido:
--   pessoal_ponto_justificativas ... uma por pessoa e dia: as ocorrências do
--                                    dia no momento da resposta, o motivo
--                                    (catálogo da entidade), o texto, o
--                                    anexo, a decisão e o histórico das
--                                    tentativas anteriores (recusadas)
--   pessoal_folha_config.ponto_motivos ... catálogo de motivos da entidade
--                                    (null = o padrão do sistema)
--   pessoal_registro_ponto.liberado_em ... a justificativa vale do registro
--                                    liberado ao funcionário; o prazo conta dali
-- RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.pessoal_ponto_justificativas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  funcionario_id uuid not null references public.usuarios(id),
  data date not null,
  registro_id uuid references public.pessoal_registro_ponto(id) on delete set null,
  ocorrencias jsonb not null default '[]'::jsonb,
  motivo text not null,
  texto text,
  anexo text,
  situacao text not null default 'enviada',
  enviada_em timestamptz not null default now(),
  enviada_por uuid references public.usuarios(id) on delete set null,
  fora_do_prazo boolean not null default false,
  decidida_por uuid references public.usuarios(id) on delete set null,
  decidida_em timestamptz,
  decisao_obs text,
  historico jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint pessoal_ponto_justificativas_unica unique (funcionario_id, data),
  constraint pessoal_ponto_justificativas_situacao_check check (situacao in ('enviada', 'aprovada', 'recusada')),
  constraint pessoal_ponto_justificativas_ocorrencias_check check (jsonb_typeof(ocorrencias) = 'array'),
  constraint pessoal_ponto_justificativas_historico_check check (jsonb_typeof(historico) = 'array')
);

create index if not exists pessoal_ponto_justificativas_emp_idx on public.pessoal_ponto_justificativas (emp_proprietaria_id, situacao, data);

do $$
declare t text := 'pessoal_ponto_justificativas';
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

alter table public.pessoal_folha_config add column if not exists ponto_motivos jsonb;

-- Quando o registro foi liberado ao funcionário: a justificativa vale a partir
-- da liberação (antes dela a gestão confere) e o prazo conta dela. Sem
-- preencher os antigos: registros liberados antes desta onda ficam de fora.
alter table public.pessoal_registro_ponto add column if not exists liberado_em timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pessoal_folha_config_ponto_motivos_check') then
    alter table public.pessoal_folha_config
      add constraint pessoal_folha_config_ponto_motivos_check check (ponto_motivos is null or jsonb_typeof(ponto_motivos) = 'array');
  end if;
end $$;

comment on table public.pessoal_ponto_justificativas is 'Justificativa do funcionário para um dia do ponto com ocorrência (hora extra sem autorização, condição inaceitável, marcação ímpar, jornada a menos, falta) e a decisão do coordenador ou do Pessoal. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_ponto_justificativas.funcionario_id is 'Funcionário que justifica. [lgpd:identificacao]';
comment on column public.pessoal_ponto_justificativas.data is 'Dia justificado.';
comment on column public.pessoal_ponto_justificativas.registro_id is 'Registro de ponto (remessa do mês) de onde vieram as marcações.';
comment on column public.pessoal_ponto_justificativas.ocorrencias is 'As ocorrências do dia quando a justificativa foi enviada: [{chave, texto}]. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_justificativas.motivo is 'Motivo do catálogo da entidade (esqueci de marcar, serviço externo, atestado…).';
comment on column public.pessoal_ponto_justificativas.texto is 'O que o funcionário explicou. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_justificativas.anexo is 'Comprovante (bucket pessoal). Atestado: só a gestão do Pessoal abre. [lgpd:sensivel_saude]';
comment on column public.pessoal_ponto_justificativas.situacao is 'enviada (a decidir), aprovada ou recusada.';
comment on column public.pessoal_ponto_justificativas.enviada_por is 'Quem enviou (o funcionário, ou o Pessoal por ele). [lgpd:identificacao]';
comment on column public.pessoal_ponto_justificativas.fora_do_prazo is 'Enviada depois do prazo da entidade.';
comment on column public.pessoal_ponto_justificativas.decidida_por is 'Quem decidiu (coordenador do departamento ou Pessoal). [lgpd:identificacao]';
comment on column public.pessoal_ponto_justificativas.decisao_obs is 'Observação da decisão (obrigatória na recusa). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_justificativas.historico is 'Tentativas anteriores (recusadas): motivo, texto, decisão. [lgpd:trabalhista]';
comment on column public.pessoal_registro_ponto.liberado_em is 'Quando o registro foi liberado ao funcionário (a justificativa das ocorrências conta o prazo daqui).';
comment on column public.pessoal_folha_config.ponto_motivos is 'Catálogo de motivos de justificativa do ponto: [{chave, rotulo, anexo, ativo}]. Null = o padrão do sistema.';
