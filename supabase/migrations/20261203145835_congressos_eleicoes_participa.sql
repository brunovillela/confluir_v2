-- Confluir — Congressos: eleições com urnas e paridade, e o modo "participa" (Fase 8B)
--
-- POR QUÊ: além da delegação para a etapa seguinte (Fase 6), congressos
-- elegem a direção e o conselho fiscal (Concut: chapas, voto secreto em urnas
-- com cédula, coordenador por urna, fiscal por chapa, composição proporcional
-- com paridade de gênero) e conferências elegem a delegação por segmento,
-- entre pares (Saúde: 4 usuários, 2 trabalhadores, 2 gestores). E o sindicato
-- que só participa de um evento externo precisa indicar a delegação, levar
-- as teses e receber o relato de cada delegado na volta.
--
-- COMO:
--   congresso_eleicoes            cada eleição do congresso (direção, conselho
--     fiscal, delegação por segmento…): vagas, candidatura (chapa ou
--     individual), apuração, cláusula de barreira, paridade, chapa única,
--     forma do voto, janela de inscrição, posse
--   congresso_chapas.eleicao_id   a chapa (ou candidatura individual, que é
--     uma chapa de uma pessoa) pertence a uma eleição; nula = delegação da
--     Fase 6. O número passa a ser único por eleição.
--   congresso_chapa_membros.cargo cargo na chapa (presidente, secretária…)
--   congresso_urnas (+ _votos)    urnas com coordenador, segmento, cédulas,
--     brancos, nulos e votos por chapa; a apuração soma as urnas
--   congresso_fiscais             fiscal de cada chapa, geral ou numa urna
--   congresso_eleicao_votantes    quem já votou (não em quem): uma vez por
--     eleição, em qualquer urna
--   congresso_teses               teses levadas a um evento externo e o
--     resultado lá (modo "participa")
--   congresso_relatos             relato de cada delegado na volta
--   congressos.relato_sintese     síntese do relato, pela coordenação
-- Idempotente.

create table if not exists public.congresso_eleicoes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  objeto text not null default 'direcao' check (objeto in ('direcao', 'conselho_fiscal', 'delegacao', 'outro')),
  candidatura text not null default 'chapa' check (candidatura in ('chapa', 'individual')),
  por_segmento boolean not null default false,
  vagas_segmento jsonb not null default '{}'::jsonb,
  vagas integer not null default 1 check (vagas between 1 and 500),
  suplentes integer not null default 0 check (suplentes between 0 and 500),
  apuracao text not null default 'majoritaria' check (apuracao in ('majoritaria', 'proporcional')),
  barreira numeric(5, 2) not null default 0 check (barreira between 0 and 100),
  paridade numeric(5, 2) not null default 0 check (paridade between 0 and 50),
  chapa_completa boolean not null default true,
  quem_compoe text not null default 'delegados_credenciados' check (quem_compoe in ('delegados_credenciados', 'credenciados', 'participantes')),
  chapa_unica text not null default 'aclamacao' check (chapa_unica in ('votacao', 'aclamacao')),
  forma_voto text not null default 'urna' check (forma_voto in ('urna', 'cracha')),
  inscricao_inicio timestamptz,
  inscricao_fim timestamptz,
  posse text not null default 'imediata' check (posse in ('imediata', 'data')),
  posse_em date,
  apurada_em timestamptz,
  aclamada_em timestamptz,
  aclamacao_obs text,
  brancos integer check (brancos is null or brancos >= 0),
  nulos integer check (nulos is null or nulos >= 0),
  ordem integer not null default 0,
  criada_por text,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists congresso_eleicoes_congresso on public.congresso_eleicoes (congresso_id, ordem);

alter table public.congresso_chapas
  add column if not exists eleicao_id uuid references public.congresso_eleicoes(id) on delete cascade;
drop index if exists public.congresso_chapas_numero;
create unique index if not exists congresso_chapas_numero_eleicao
  on public.congresso_chapas (congresso_id, coalesce(eleicao_id, '00000000-0000-0000-0000-000000000000'::uuid), numero);

alter table public.congresso_chapa_membros
  add column if not exists cargo text;

create table if not exists public.congresso_urnas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  eleicao_id uuid not null references public.congresso_eleicoes(id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  local text,
  unidade_id uuid references public.congresso_unidades(id) on delete set null,
  coordenador_id uuid references public.congresso_participantes(id) on delete set null,
  coordenador_nome text,
  situacao text not null default 'preparada' check (situacao in ('preparada', 'aberta', 'encerrada', 'apurada')),
  aberta_em timestamptz,
  encerrada_em timestamptz,
  apurada_em timestamptz,
  cedulas integer check (cedulas is null or cedulas >= 0),
  brancos integer check (brancos is null or brancos >= 0),
  nulos integer check (nulos is null or nulos >= 0),
  ocorrencias text,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists congresso_urnas_eleicao on public.congresso_urnas (eleicao_id);

create table if not exists public.congresso_urna_votos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  urna_id uuid not null references public.congresso_urnas(id) on delete cascade,
  chapa_id uuid not null references public.congresso_chapas(id) on delete cascade,
  votos integer not null default 0 check (votos >= 0),
  created_at timestamptz not null default now()
);
create unique index if not exists congresso_urna_votos_um on public.congresso_urna_votos (urna_id, chapa_id);

create table if not exists public.congresso_fiscais (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  eleicao_id uuid not null references public.congresso_eleicoes(id) on delete cascade,
  chapa_id uuid not null references public.congresso_chapas(id) on delete cascade,
  urna_id uuid references public.congresso_urnas(id) on delete cascade,
  participante_id uuid references public.congresso_participantes(id) on delete set null,
  nome text not null check (length(trim(nome)) > 0),
  created_at timestamptz not null default now()
);
create index if not exists congresso_fiscais_eleicao on public.congresso_fiscais (eleicao_id);

create table if not exists public.congresso_eleicao_votantes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  eleicao_id uuid not null references public.congresso_eleicoes(id) on delete cascade,
  participante_id uuid not null references public.congresso_participantes(id) on delete cascade,
  urna_id uuid references public.congresso_urnas(id) on delete set null,
  registrado_por text,
  created_at timestamptz not null default now()
);
create unique index if not exists congresso_eleicao_votantes_um on public.congresso_eleicao_votantes (eleicao_id, participante_id);
create index if not exists congresso_eleicao_votantes_urna on public.congresso_eleicao_votantes (urna_id);

create table if not exists public.congresso_teses (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  texto text not null check (length(trim(texto)) > 0),
  eixo text,
  ordem integer not null default 0,
  resultado text not null default 'pendente' check (resultado in ('pendente', 'aprovada', 'aprovada_alterada', 'rejeitada', 'nao_apreciada', 'retirada')),
  observacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists congresso_teses_congresso on public.congresso_teses (congresso_id, ordem);

create table if not exists public.congresso_relatos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  participante_id uuid not null references public.congresso_participantes(id) on delete cascade,
  texto text not null check (length(trim(texto)) > 0),
  enviado_em timestamptz not null default now(),
  updated_at timestamptz
);
create unique index if not exists congresso_relatos_um on public.congresso_relatos (congresso_id, participante_id);

alter table public.congressos
  add column if not exists relato_sintese text,
  add column if not exists relato_em timestamptz,
  add column if not exists relato_por text;

do $$
declare
  t text;
begin
  foreach t in array array['congresso_eleicoes', 'congresso_urnas', 'congresso_urna_votos', 'congresso_fiscais', 'congresso_eleicao_votantes', 'congresso_teses', 'congresso_relatos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid) with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)',
      t
    );
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    execute format('revoke all on table public.%I from public, anon', t);
    execute format('grant all on table public.%I to service_role', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('drop trigger if exists auditoria_registrar on public.%I', t);
    execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;

comment on table public.congresso_eleicoes is 'Eleições do congresso além da delegação da Fase 6 (direção, conselho fiscal, delegação por segmento…): vagas, chapa ou candidatura individual, apuração majoritária ou proporcional, cláusula de barreira, paridade de gênero, aclamação de chapa única, urnas ou crachá, posse. [lgpd:nenhum]';
comment on column public.congresso_eleicoes.vagas_segmento is 'Vagas por segmento (id da unidade do tipo segmento → número), na eleição entre pares. [lgpd:nenhum]';
comment on column public.congresso_eleicoes.paridade is 'Mínimo de cada gênero na composição eleita, em % (50 = paridade); 0 = sem regra. [lgpd:nenhum]';
comment on column public.congresso_eleicoes.barreira is 'Cláusula de barreira: % mínimo dos votos válidos para a chapa ter vaga na apuração proporcional. [lgpd:nenhum]';
comment on column public.congresso_eleicoes.aclamacao_obs is 'Registro da autorização da plenária para a aclamação da chapa única. [lgpd:nenhum]';
comment on column public.congresso_eleicoes.criada_por is 'Quem cadastrou a eleição. [lgpd:identificacao]';
comment on column public.congresso_chapas.eleicao_id is 'Eleição a que a chapa (ou candidatura individual) pertence; nula = eleição da delegação da Fase 6. [lgpd:nenhum]';
comment on column public.congresso_chapa_membros.cargo is 'Cargo que a pessoa ocupará se a chapa for eleita (presidente, secretária…). [lgpd:sensivel_sindical]';
comment on table public.congresso_urnas is 'Urnas da eleição: local, segmento, coordenador, abertura e encerramento, cédulas encontradas, brancos, nulos e ocorrências da apuração. [lgpd:identificacao]';
comment on column public.congresso_urnas.coordenador_nome is 'Coordenador ou mesário responsável pela urna. [lgpd:identificacao]';
comment on column public.congresso_urnas.ocorrencias is 'Ocorrências registradas na urna e na apuração (ata). [lgpd:nenhum]';
comment on table public.congresso_urna_votos is 'Votos de cada chapa ou candidatura em cada urna, lançados na apuração. [lgpd:nenhum]';
comment on table public.congresso_fiscais is 'Fiscais indicados por cada chapa, para a eleição toda ou para uma urna. [lgpd:sensivel_sindical|titulares:fiscais indicados pelas chapas]';
comment on column public.congresso_fiscais.nome is 'Nome do fiscal. [lgpd:identificacao]';
comment on table public.congresso_eleicao_votantes is 'Quem já votou em cada eleição (não em quem votou): impede votar duas vezes, em qualquer urna, e confere as cédulas da urna. [lgpd:sensivel_sindical|titulares:delegados votantes]';
comment on column public.congresso_eleicao_votantes.registrado_por is 'Mesário que registrou o voto na urna. [lgpd:identificacao]';
comment on table public.congresso_teses is 'Teses que a entidade leva a um evento externo (modo participa) e o resultado obtido lá. [lgpd:nenhum]';
comment on table public.congresso_relatos is 'Relato de cada delegado na volta de um evento externo, enviado pelo link pessoal. [lgpd:sensivel_sindical|titulares:delegados da entidade]';
comment on column public.congresso_relatos.texto is 'Texto do relato do delegado. [lgpd:sensivel_sindical]';
comment on column public.congressos.relato_sintese is 'Síntese do relato da participação, escrita pela coordenação. [lgpd:nenhum]';
comment on column public.congressos.relato_em is 'Quando a síntese do relato foi gravada. [lgpd:nenhum]';
comment on column public.congressos.relato_por is 'Quem gravou a síntese do relato. [lgpd:identificacao]';
