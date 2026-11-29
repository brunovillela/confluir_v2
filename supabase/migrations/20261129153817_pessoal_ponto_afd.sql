-- Confluir — Pessoal: AFD do relógio de ponto (29/11/2026)
--
-- POR QUÊ (ondas da operação do ponto, onda do AFD): as marcações vinham do
-- espelho em PDF lido por IA. O relógio (REP) gera o AFD — Arquivo Fonte de
-- Dados da Portaria 1510/671 —, com cada batida como foi registrada. Importar
-- o AFD dá as marcações sem IA e guarda a batida ORIGINAL, imutável: a base
-- sobre a qual o funcionário justifica e a gestão trata (Ondas B e C).
--
-- COMO (src/lib/ponto-afd.ts lê; src/lib/db/ponto-afd.ts grava):
--   pessoal_ponto_afd_arquivos ...... cada arquivo importado: o relógio, o
--                                     período, o hash (o mesmo arquivo não
--                                     entra duas vezes) e o original no bucket
--   pessoal_ponto_batidas ........... cada batida do arquivo, como veio (NSR,
--                                     dia, hora, PIS ou CPF); só ganha a
--                                     pessoa quando o PIS é reconhecido
--   pessoal_ponto_identificadores ... PIS (ou CPF) do relógio → funcionário,
--                                     ligado uma vez e reaproveitado
-- RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.pessoal_ponto_afd_arquivos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  nome_arquivo text,
  hash text not null,
  layout text not null,
  cnpj text,
  rep text,
  periodo_inicio date,
  periodo_fim date,
  gerado_em timestamp,
  total_batidas integer not null default 0,
  sem_identificador jsonb not null default '[]'::jsonb,
  arquivo text,
  remessa_id uuid references public.pessoal_registro_ponto_remessas(id) on delete set null,
  importado_por uuid references public.usuarios(id) on delete set null,
  aplicado_em timestamptz,
  created_at timestamptz not null default now(),
  constraint pessoal_ponto_afd_arquivos_unico unique (emp_proprietaria_id, hash),
  constraint pessoal_ponto_afd_arquivos_layout_check check (layout in ('1510', '671')),
  constraint pessoal_ponto_afd_arquivos_sem_id_check check (jsonb_typeof(sem_identificador) = 'array')
);

create table if not exists public.pessoal_ponto_batidas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  arquivo_id uuid not null references public.pessoal_ponto_afd_arquivos(id) on delete cascade,
  identificador text not null,
  tipo_identificador text not null default 'pis',
  funcionario_id uuid references public.usuarios(id),
  data date not null,
  hora text not null,
  nsr bigint,
  rep text,
  created_at timestamptz not null default now(),
  constraint pessoal_ponto_batidas_tipo_check check (tipo_identificador in ('pis', 'cpf')),
  constraint pessoal_ponto_batidas_hora_check check (hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

create index if not exists pessoal_ponto_batidas_func_idx on public.pessoal_ponto_batidas (emp_proprietaria_id, funcionario_id, data);
create index if not exists pessoal_ponto_batidas_id_idx on public.pessoal_ponto_batidas (emp_proprietaria_id, identificador, data);
create index if not exists pessoal_ponto_batidas_arquivo_idx on public.pessoal_ponto_batidas (arquivo_id);

create table if not exists public.pessoal_ponto_identificadores (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  identificador text not null,
  tipo text not null default 'pis',
  funcionario_id uuid not null references public.usuarios(id),
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint pessoal_ponto_identificadores_unico unique (emp_proprietaria_id, identificador),
  constraint pessoal_ponto_identificadores_tipo_check check (tipo in ('pis', 'cpf'))
);

do $$
declare t text;
begin
  foreach t in array array['pessoal_ponto_afd_arquivos', 'pessoal_ponto_batidas', 'pessoal_ponto_identificadores'] loop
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
  end loop;
  -- Auditoria nos arquivos e nas ligações (as batidas são muitas e imutáveis: o arquivo já é o rastro).
  foreach t in array array['pessoal_ponto_afd_arquivos', 'pessoal_ponto_identificadores'] loop
    execute format('drop trigger if exists auditoria_registrar on public.%I', t);
    execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;

comment on table public.pessoal_ponto_afd_arquivos is 'AFD (Arquivo Fonte de Dados) importado do relógio de ponto: o relógio, o período, o hash e o original guardado. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_ponto_afd_arquivos.nome_arquivo is 'Nome do arquivo enviado.';
comment on column public.pessoal_ponto_afd_arquivos.hash is 'SHA-256 do conteúdo: o mesmo arquivo não entra duas vezes.';
comment on column public.pessoal_ponto_afd_arquivos.layout is '1510 (PIS) ou 671 (CPF).';
comment on column public.pessoal_ponto_afd_arquivos.cnpj is 'CNPJ do empregador no cabeçalho do AFD.';
comment on column public.pessoal_ponto_afd_arquivos.rep is 'Número de fabricação do relógio (REP).';
comment on column public.pessoal_ponto_afd_arquivos.periodo_inicio is 'Primeiro dia do período do arquivo.';
comment on column public.pessoal_ponto_afd_arquivos.periodo_fim is 'Último dia do período do arquivo.';
comment on column public.pessoal_ponto_afd_arquivos.gerado_em is 'Quando o arquivo foi gerado (cabeçalho).';
comment on column public.pessoal_ponto_afd_arquivos.total_batidas is 'Batidas atribuíveis (com PIS ou CPF).';
comment on column public.pessoal_ponto_afd_arquivos.sem_identificador is 'Batidas sem PIS/CPF (inclusão manual exportada zerada): [{data, hora}]. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_afd_arquivos.arquivo is 'O arquivo original no bucket pessoal. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_afd_arquivos.remessa_id is 'Remessa de ponto em que foi importado.';
comment on column public.pessoal_ponto_afd_arquivos.importado_por is 'Quem importou. [lgpd:identificacao]';
comment on column public.pessoal_ponto_afd_arquivos.aplicado_em is 'Quando as batidas viraram as marcações da remessa.';
comment on table public.pessoal_ponto_batidas is 'Batida do relógio como veio no AFD (imutável): a marcação original sobre a qual se justifica e se trata. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_ponto_batidas.arquivo_id is 'AFD de onde veio.';
comment on column public.pessoal_ponto_batidas.identificador is 'PIS (layout 1510) ou CPF (671), 11 dígitos. [lgpd:identificacao]';
comment on column public.pessoal_ponto_batidas.tipo_identificador is 'pis ou cpf.';
comment on column public.pessoal_ponto_batidas.funcionario_id is 'Funcionário (quando o identificador é reconhecido). [lgpd:identificacao]';
comment on column public.pessoal_ponto_batidas.data is 'Dia da batida. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_batidas.hora is 'Hora da batida (HH:MM). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_batidas.nsr is 'Número sequencial do registro no relógio.';
comment on column public.pessoal_ponto_batidas.rep is 'Relógio de onde veio.';
comment on table public.pessoal_ponto_identificadores is 'PIS (ou CPF) que o relógio usa → funcionário: ligado uma vez, reaproveitado nas importações. [lgpd:identificacao|titulares:funcionarios]';
comment on column public.pessoal_ponto_identificadores.identificador is 'PIS ou CPF, 11 dígitos. [lgpd:identificacao]';
comment on column public.pessoal_ponto_identificadores.tipo is 'pis ou cpf.';
comment on column public.pessoal_ponto_identificadores.funcionario_id is 'Funcionário dono do identificador. [lgpd:identificacao]';
comment on column public.pessoal_ponto_identificadores.criado_por is 'Quem ligou. [lgpd:identificacao]';
