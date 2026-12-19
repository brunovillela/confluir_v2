-- Confluir — Resultado da Reunião de trabalhadores (19/12/2026)
--
-- POR QUÊ: na modalidade "reunião" (assembleia na base, sem cédula no
-- sistema) não havia onde lançar os votos: a aba Apuração só contava voto
-- individual (voto_online) e urna física (voto_apuracao_contagem), e encerrar
-- congelava um resultado vazio (achado 1 de docs/manual-auditoria-2026-11.md).
-- Plano: docs/plano-votacoes-cadastro-guiado.md, Onda 0.3.
--
-- COMO:
--   voto_reuniao_contagem ......... votos por pergunta e opção, lançados pela
--                                   equipe a partir da ata. dadosApuracao soma
--                                   no resultado; encerrar congela em
--                                   voto_resultado_final (hash e livro, como
--                                   nas outras modalidades).
--   voto_assembleias.reuniao_presentes .. trabalhadores presentes; a soma dos
--                                   votos de cada pergunta não passa dele.
-- Com a apuração encerrada, o banco recusa mexer na contagem (mesma regra do
-- resultado congelado). Agregado: não liga voto a pessoa. RLS tenant_isolation,
-- set_emp_from_jwt e auditoria. Idempotente.

alter table public.voto_assembleias
  add column if not exists reuniao_presentes integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'voto_assembleias_reuniao_presentes_check'
  ) then
    alter table public.voto_assembleias
      add constraint voto_assembleias_reuniao_presentes_check
      check (reuniao_presentes is null or reuniao_presentes >= 0);
  end if;
end $$;

comment on column public.voto_assembleias.reuniao_presentes is
  'Reunião de trabalhadores: quantos estavam presentes (lançado pela equipe a partir da ata). A soma dos votos de cada pergunta não passa disso.';

create table if not exists public.voto_reuniao_contagem (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  assembleia_id uuid not null references public.voto_assembleias(id) on delete cascade,
  pergunta_id uuid not null references public.voto_assembleias_perguntas(id) on delete cascade,
  opcao_id uuid not null references public.voto_opcoes_resposta(id) on delete cascade,
  quantidade integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint voto_reuniao_contagem_quantidade_check check (quantidade >= 0),
  constraint voto_reuniao_contagem_unica unique (assembleia_id, opcao_id)
);

create index if not exists voto_reuniao_contagem_assembleia_idx
  on public.voto_reuniao_contagem (emp_proprietaria_id, assembleia_id);

do $$
declare t text := 'voto_reuniao_contagem';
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

-- Contagem da reunião: só muda com a apuração aberta (como o resultado congelado).
create or replace function public.voto_reuniao_contagem_congelada()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'A contagem das reuniões não pode ser apagada em massa.'
      using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.voto_assembleias a
     where a.apuracao_encerrada is true
       and a.id in (
         case when tg_op = 'INSERT' then null else old.assembleia_id end,
         case when tg_op = 'DELETE' then null else new.assembleia_id end)
  ) then
    raise exception 'A apuração desta reunião está encerrada: o resultado não muda. Reabra a apuração (com motivo) para corrigir.'
      using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
comment on function public.voto_reuniao_contagem_congelada() is
  'Recusa gravar, alterar ou apagar voto_reuniao_contagem de assembleia com a apuração encerrada; atualiza updated_at.';
revoke all on function public.voto_reuniao_contagem_congelada() from public, anon, authenticated, service_role;

drop trigger if exists voto_reuniao_contagem_congelada on public.voto_reuniao_contagem;
create trigger voto_reuniao_contagem_congelada
  before insert or update or delete on public.voto_reuniao_contagem
  for each row execute function public.voto_reuniao_contagem_congelada();

drop trigger if exists voto_reuniao_contagem_congelada_truncate on public.voto_reuniao_contagem;
create trigger voto_reuniao_contagem_congelada_truncate
  before truncate on public.voto_reuniao_contagem
  for each statement execute function public.voto_reuniao_contagem_congelada();

comment on table public.voto_reuniao_contagem is
  'Reunião de trabalhadores: votos por pergunta e opção, lançados pela equipe a partir da ata. Somados na apuração e congelados em voto_resultado_final ao encerrar. Agregado, não liga voto a pessoa. [lgpd:nenhum]';
comment on column public.voto_reuniao_contagem.quantidade is
  'Votos na opção, conforme a ata.';
