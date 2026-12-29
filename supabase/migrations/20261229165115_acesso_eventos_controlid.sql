-- Confluir — Eventos × catracas: envio dos confirmados ao Control iD (29/12/2026)
--
-- POR QUÊ: as sedes de Macaé e Campos usam Control iD e hoje a recepção
-- digita os inscritos no sistema das catracas um a um. O agente da recepção
-- (20261107183027) só conferia a conexão. Agora o evento se liga a uma ou mais
-- recepções e o agente cadastra e remove as pessoas sozinho.
--
-- COMO:
--  • acesso_agentes.conector ganha 'controlid_equipamento' (API pública dos
--    equipamentos Control iD) e a coluna `config` (grupo, foto, QR,
--    antecedência): cada recepção tem as suas regras. Endereço e senha dos
--    equipamentos NÃO vêm para cá: ficam no computador da sede.
--  • acesso_eventos: em quais recepções o evento cadastra os confirmados.
--    Sem linha = o evento não envia ninguém (padrão).
--  • acesso_pessoas: uma linha por inscrição e recepção, com o que falta fazer
--    (cadastrar/remover) e o resultado. Só ids: nome e foto são lidos da
--    inscrição na hora do envio. inscricao_id e evento_id viram nulos se a
--    inscrição sumir, e a linha fica para a remoção na catraca acontecer.
-- Idempotente.

alter table public.acesso_agentes drop constraint if exists acesso_agentes_conector_check;
alter table public.acesso_agentes add constraint acesso_agentes_conector_check
  check (conector in ('simulado', 'controlid_local', 'controlid_equipamento'));
alter table public.acesso_agentes add column if not exists config jsonb not null default '{}'::jsonb;

create table if not exists public.acesso_eventos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa (id) on delete cascade,
  evento_id uuid not null references public.eventos (id) on delete cascade,
  agente_id uuid not null references public.acesso_agentes (id) on delete cascade,
  criado_por uuid,
  created_at timestamptz not null default now(),
  unique (evento_id, agente_id)
);
create index if not exists acesso_eventos_agente_idx on public.acesso_eventos (agente_id);
create index if not exists acesso_eventos_emp_idx on public.acesso_eventos (emp_proprietaria_id);

create table if not exists public.acesso_pessoas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa (id) on delete cascade,
  agente_id uuid not null references public.acesso_agentes (id) on delete cascade,
  evento_id uuid references public.eventos (id) on delete set null,
  inscricao_id uuid references public.eventos_inscricoes (id) on delete set null,
  registro bigint generated always as identity,
  acao text not null default 'cadastrar' check (acao in ('cadastrar', 'remover')),
  situacao text not null default 'pendente' check (situacao in ('pendente', 'feito', 'erro')),
  assinatura text,
  mensagem text,
  tentativas integer not null default 0,
  proxima_tentativa_em timestamptz not null default now(),
  feito_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (agente_id, inscricao_id)
);
create index if not exists acesso_pessoas_fila_idx on public.acesso_pessoas (agente_id, proxima_tentativa_em) where situacao <> 'feito';
create index if not exists acesso_pessoas_evento_idx on public.acesso_pessoas (evento_id);
create index if not exists acesso_pessoas_inscricao_idx on public.acesso_pessoas (inscricao_id);
create index if not exists acesso_pessoas_emp_idx on public.acesso_pessoas (emp_proprietaria_id);

do $$
declare t text;
begin
  foreach t in array array['acesso_eventos', 'acesso_pessoas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format('create policy tenant_isolation on public.%I for all to authenticated using (emp_proprietaria_id = ((select auth.jwt()) ->> ''tenant_id'')::uuid) with check (emp_proprietaria_id = ((select auth.jwt()) ->> ''tenant_id'')::uuid)', t);
    execute format('revoke all on table public.%I from public, anon', t);
    execute format('grant all on table public.%I to service_role', t);
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
  end loop;
end $$;
grant select, insert, delete on table public.acesso_eventos to authenticated;
-- O painel lê e pede nova tentativa; quem cria e conclui é a rota do agente.
grant select, update on table public.acesso_pessoas to authenticated;
drop trigger if exists auditoria_registrar on public.acesso_eventos;
create trigger auditoria_registrar after insert or update or delete on public.acesso_eventos
  for each row execute function public.registrar_auditoria();

comment on column public.acesso_agentes.conector is 'Sistema de catracas com que o agente conversa: simulado (testes), controlid_equipamento (direto nas catracas e leitores Control iD) ou controlid_local (servidor iDSecure da sede; por ora só confere a conexão).';
comment on column public.acesso_agentes.config is 'Regras desta recepção: grupo no equipamento, enviar foto, enviar QR, antecedência do envio e folga antes e depois do evento. Sem senha. [lgpd:nenhum]';
comment on table public.acesso_eventos is 'Em quais recepções (agentes) o evento cadastra os confirmados nas catracas. Sem linha, não envia. [lgpd:nenhum]';
comment on column public.acesso_eventos.evento_id is 'Evento ligado. [lgpd:nenhum]';
comment on column public.acesso_eventos.agente_id is 'Recepção (acesso_agentes) que recebe os confirmados. [lgpd:nenhum]';
comment on column public.acesso_eventos.criado_por is 'Usuário que ligou o evento à recepção. [lgpd:nenhum]';
comment on table public.acesso_pessoas is 'Situação de cada inscrito nas catracas de cada recepção: o que falta fazer (cadastrar ou remover) e o resultado. Só ids; nome e foto são lidos da inscrição. [lgpd:identificacao|titulares:filiados e convidados]';
comment on column public.acesso_pessoas.registro is 'Número com que a pessoa é gravada no equipamento (matrícula "CF" + número), para achá-la e removê-la depois. [lgpd:identificacao]';
comment on column public.acesso_pessoas.acao is 'O que deve valer na catraca: cadastrar ou remover. [lgpd:nenhum]';
comment on column public.acesso_pessoas.situacao is 'pendente, feito (o agente confirmou) ou erro (tenta de novo sozinho). [lgpd:nenhum]';
comment on column public.acesso_pessoas.assinatura is 'Hash do que foi pedido (nome, período, foto, QR); mudou, envia de novo. [lgpd:nenhum]';
comment on column public.acesso_pessoas.mensagem is 'Retorno do agente: motivo do erro ou aviso (ex.: rosto não reconhecido na foto). [lgpd:nenhum]';
comment on column public.acesso_pessoas.inscricao_id is 'Inscrição no evento. [lgpd:identificacao]';
