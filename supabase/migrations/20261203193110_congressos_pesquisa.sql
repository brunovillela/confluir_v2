-- Confluir — Congressos: pesquisa de avaliação (Fase 11)
--
-- POR QUÊ: a avaliação do congresso hoje é feita em papel ou num formulário
-- solto, sem saber quem já respondeu e sem comparar com a edição anterior.
-- Agora cada credenciado responde pelo link pessoal, uma vez, e o resultado
-- aparece no encerramento ao lado dos outros indicadores.
--
-- Anonimato (mesmo desenho do voto secreto, ADR 0021): quem respondeu fica
-- separado do que respondeu. A resposta não tem pessoa nem hora e não passa
-- pela auditoria (que gravaria a hora e permitiria religar). Uma pessoa, uma
-- resposta: a participação é única por congresso e a função
-- congresso_responder_pesquisa grava as duas na mesma transação.
--
-- COMO:
--   congresso_pesquisa_perguntas      perguntas da edição (nota de 1 a 5,
--                                     escolha, sim/não, texto livre)
--   congresso_pesquisa_participacoes  quem já respondeu (para não repetir)
--   congresso_pesquisa_respostas      as respostas, sem pessoa e sem hora
--   função congresso_responder_pesquisa  grava participação + resposta
-- Idempotente.

create table if not exists public.congresso_pesquisa_perguntas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  ordem integer not null default 0,
  texto text not null check (length(trim(texto)) between 1 and 300),
  tipo text not null default 'nota' check (tipo in ('nota', 'escolha', 'sim_nao', 'texto')),
  opcoes text[] not null default '{}',
  obrigatoria boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists congresso_pesquisa_perguntas_congresso on public.congresso_pesquisa_perguntas (congresso_id, ordem);

create table if not exists public.congresso_pesquisa_participacoes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  participante_id uuid not null references public.congresso_participantes(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists congresso_pesquisa_participacoes_uma
  on public.congresso_pesquisa_participacoes (congresso_id, participante_id);

create table if not exists public.congresso_pesquisa_respostas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  respostas jsonb not null default '{}'::jsonb
);
create index if not exists congresso_pesquisa_respostas_congresso on public.congresso_pesquisa_respostas (congresso_id);

create or replace function public.congresso_responder_pesquisa(
  p_emp uuid,
  p_congresso uuid,
  p_participante uuid,
  p_respostas jsonb
) returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.congresso_participantes
     where id = p_participante and congresso_id = p_congresso and emp_proprietaria_id = p_emp
  ) then
    return 'nao_encontrado';
  end if;
  begin
    insert into public.congresso_pesquisa_participacoes (emp_proprietaria_id, congresso_id, participante_id)
    values (p_emp, p_congresso, p_participante);
  exception when unique_violation then
    return 'ja_respondeu';
  end;
  insert into public.congresso_pesquisa_respostas (emp_proprietaria_id, congresso_id, respostas)
  values (p_emp, p_congresso, coalesce(p_respostas, '{}'::jsonb));
  return 'ok';
end;
$$;
revoke all on function public.congresso_responder_pesquisa(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.congresso_responder_pesquisa(uuid, uuid, uuid, jsonb) to service_role;

do $$
declare
  t text;
begin
  foreach t in array array['congresso_pesquisa_perguntas', 'congresso_pesquisa_participacoes', 'congresso_pesquisa_respostas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated
         using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)
         with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)', t);
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    execute format('revoke all on table public.%I from public, anon', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
  -- Auditoria nas perguntas e na participação; nunca nas respostas.
  foreach t in array array['congresso_pesquisa_perguntas', 'congresso_pesquisa_participacoes'] loop
    execute format('drop trigger if exists auditoria_registrar on public.%I', t);
    execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  end loop;
  drop trigger if exists auditoria_registrar on public.congresso_pesquisa_respostas;
end $$;
grant select, insert, update, delete on table public.congresso_pesquisa_perguntas to authenticated;
grant select on table public.congresso_pesquisa_participacoes, public.congresso_pesquisa_respostas to authenticated;

comment on table public.congresso_pesquisa_perguntas is 'Perguntas da pesquisa de avaliação de cada edição do congresso: texto, tipo (nota de 1 a 5, escolha, sim/não, texto livre), opções e ordem. [lgpd:nenhum]';
comment on table public.congresso_pesquisa_participacoes is 'Quem já respondeu à pesquisa de avaliação do congresso, separado da resposta, para cada pessoa responder uma vez. [lgpd:identificacao|titulares:participantes de congressos]';
comment on table public.congresso_pesquisa_respostas is 'Respostas da pesquisa de avaliação do congresso, sem pessoa e sem hora; a tabela não passa pela auditoria (mesmo desenho do voto secreto, ADR 0021). O texto livre pode conter opinião de quem respondeu. [lgpd:identificacao|titulares:participantes de congressos (respostas anônimas)]';
comment on column public.congresso_pesquisa_respostas.respostas is 'Resposta a cada pergunta (pergunta → nota, opção ou texto), sem identificar quem respondeu. [lgpd:identificacao]';
comment on function public.congresso_responder_pesquisa(uuid, uuid, uuid, jsonb) is 'Grava quem respondeu e a resposta anônima na mesma transação; uma resposta por pessoa e congresso.';
