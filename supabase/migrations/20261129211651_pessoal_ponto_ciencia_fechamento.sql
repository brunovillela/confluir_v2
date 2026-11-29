-- Confluir — Pessoal: ciência do espelho e fechamento do mês (29/11/2026)
--
-- POR QUÊ (ondas da operação do ponto, Onda 4): o espelho chegava ao
-- funcionário sem a voz dele. O espelho com a ciência do empregado é o que
-- vale como prova (Súmula 338 do TST); e o fechamento do mês precisa de
-- rastro: quem finalizou, com que pendências, e quem reabriu e por quê.
--
-- COMO (src/lib/ponto-ciencia.ts decide; src/lib/db/ponto-ciencia.ts grava):
--   pessoal_ponto_ciencias ............... cada resposta do funcionário ao
--                                          espelho liberado: concordo ou
--                                          contesto (com o motivo), o código
--                                          (hash) do espelho naquele momento,
--                                          IP e navegador; a contestação
--                                          recebe a resposta do Pessoal
--                                          (aceita ou mantida). Só se
--                                          acrescenta: espelho que muda pede
--                                          nova ciência.
--   pessoal_ponto_remessa_fechamentos .... finalizar e reabrir a remessa:
--                                          quem, quando, o motivo da
--                                          reabertura e o que estava
--                                          pendente ao finalizar
-- RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.pessoal_ponto_ciencias (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  registro_id uuid not null references public.pessoal_registro_ponto(id) on delete cascade,
  remessa_id uuid references public.pessoal_registro_ponto_remessas(id) on delete cascade,
  funcionario_id uuid not null references public.usuarios(id),
  resposta text not null,
  motivo text,
  hash text not null,
  ip text,
  navegador text,
  respondido_em timestamptz not null default now(),
  decisao text,
  resposta_gestao text,
  decidido_por uuid references public.usuarios(id) on delete set null,
  decidido_em timestamptz,
  constraint pessoal_ponto_ciencias_resposta_check check (resposta in ('concordo', 'contesto')),
  constraint pessoal_ponto_ciencias_decisao_check check (decisao is null or decisao in ('aceita', 'mantida', 'substituida')),
  constraint pessoal_ponto_ciencias_motivo_check check (resposta = 'concordo' or length(trim(coalesce(motivo, ''))) > 0)
);

create index if not exists pessoal_ponto_ciencias_registro_idx on public.pessoal_ponto_ciencias (registro_id, respondido_em desc);
create index if not exists pessoal_ponto_ciencias_abertas_idx on public.pessoal_ponto_ciencias (emp_proprietaria_id, resposta, decisao);

create table if not exists public.pessoal_ponto_remessa_fechamentos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  remessa_id uuid not null references public.pessoal_registro_ponto_remessas(id) on delete cascade,
  acao text not null,
  motivo text,
  pendencias jsonb not null default '{}'::jsonb,
  feito_por uuid references public.usuarios(id) on delete set null,
  feito_em timestamptz not null default now(),
  constraint pessoal_ponto_remessa_fechamentos_acao_check check (acao in ('finalizada', 'reaberta'))
);

create index if not exists pessoal_ponto_remessa_fechamentos_remessa_idx on public.pessoal_ponto_remessa_fechamentos (remessa_id, feito_em desc);

do $$
declare t text;
begin
  foreach t in array array['pessoal_ponto_ciencias', 'pessoal_ponto_remessa_fechamentos'] loop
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

comment on table public.pessoal_ponto_ciencias is 'Ciência do funcionário no espelho de ponto liberado: concordo ou contesto, com o código do espelho naquele momento; a contestação recebe a resposta do Pessoal. Só se acrescenta. [lgpd:trabalhista|titulares:funcionarios]';
comment on column public.pessoal_ponto_ciencias.registro_id is 'Espelho (pessoal_registro_ponto) respondido.';
comment on column public.pessoal_ponto_ciencias.remessa_id is 'Remessa do espelho.';
comment on column public.pessoal_ponto_ciencias.funcionario_id is 'Quem respondeu (o dono do espelho). [lgpd:identificacao]';
comment on column public.pessoal_ponto_ciencias.resposta is 'concordo ou contesto.';
comment on column public.pessoal_ponto_ciencias.motivo is 'Motivo da contestação (obrigatório ao contestar). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_ciencias.hash is 'SHA-256 do espelho (marcações e horas realizadas) no momento da resposta: se o espelho muda, a ciência perde a validade.';
comment on column public.pessoal_ponto_ciencias.ip is 'IP de onde respondeu. [lgpd:identificacao]';
comment on column public.pessoal_ponto_ciencias.navegador is 'Navegador (user agent) de onde respondeu. [lgpd:identificacao]';
comment on column public.pessoal_ponto_ciencias.respondido_em is 'Quando respondeu.';
comment on column public.pessoal_ponto_ciencias.decisao is 'Resposta do Pessoal à contestação: aceita (o espelho será corrigido e volta para nova ciência), mantida, ou substituida (o funcionário respondeu de novo).';
comment on column public.pessoal_ponto_ciencias.resposta_gestao is 'O que o Pessoal respondeu ao funcionário. [lgpd:trabalhista]';
comment on column public.pessoal_ponto_ciencias.decidido_por is 'Quem respondeu pelo Pessoal. [lgpd:identificacao]';
comment on column public.pessoal_ponto_ciencias.decidido_em is 'Quando o Pessoal respondeu.';
comment on table public.pessoal_ponto_remessa_fechamentos is 'Finalizar e reabrir a remessa de ponto: quem, quando, o motivo da reabertura e o que estava pendente ao finalizar. [lgpd:identificacao|titulares:funcionarios]';
comment on column public.pessoal_ponto_remessa_fechamentos.acao is 'finalizada ou reaberta.';
comment on column public.pessoal_ponto_remessa_fechamentos.motivo is 'Motivo da reabertura (obrigatório ao reabrir).';
comment on column public.pessoal_ponto_remessa_fechamentos.pendencias is 'Ao finalizar: { liberados, comCiencia, semCiencia, contestacoesAbertas, justificativasADecidir }.';
comment on column public.pessoal_ponto_remessa_fechamentos.feito_por is 'Quem finalizou ou reabriu. [lgpd:identificacao]';
