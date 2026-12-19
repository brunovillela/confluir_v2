-- Confluir — Retrospectiva do ano (19/12/2026)
--
-- POR QUÊ: a Retrospectiva 2026 mostra a cada funcionário, em formato de
-- stories, o seu ano no sindicato. O cálculo junta ações de vários módulos
-- e é caro; a tela lê só o resumo já calculado. O resumo é PRIVADO: só a
-- própria pessoa o lê, garantido aqui pelo RLS e não só pela interface.
--
-- COMO (src/lib/retrospectiva/ calcula; src/lib/db/retrospectiva.ts lê e grava):
--   retrospectiva_edicoes .. uma por entidade, ano e público: quando foi
--                            calculada, liberada e avisada, e por quem.
--                            Nada aparece antes de liberada.
--   retrospectiva_marcos ... marcos sindicais do ano (título e período),
--                            cadastrados pela Gestão; o card "Você estava lá"
--                            usa o que cruza a semana mais intensa da pessoa.
--   retrospectiva_resumos .. o resumo de cada pessoa (JSON dos cards: só
--                            chaves, números e dias, nunca horário). Uma
--                            linha por entidade, ano, público e pessoa:
--                            recalcular regrava a mesma linha (upsert).
--
-- PRIVACIDADE de retrospectiva_resumos:
--   • a ÚNICA política é de leitura e exige a claim `confluir_usuario_id` do
--     JWT igual a `usuario_id` (o servidor a assina só a partir da sessão da
--     própria pessoa) e a edição liberada. O token só da entidade lê nada;
--   • sem política de escrita: grava só o servidor (service role);
--   • SEM o gatilho de auditoria, para o conteúdo não aparecer na Gestão.
--
-- Público: 'funcionario' em 2026; 'diretor' e 'filiado' (com filiacao_id)
-- ficam previstos para 2027. Idempotente.

create table if not exists public.retrospectiva_edicoes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  ano integer not null,
  publico text not null default 'funcionario',
  calculada_em timestamptz,
  calculada_por uuid references public.usuarios(id) on delete set null,
  calculada_ate date,
  total_pessoas integer,
  total_abaixo_do_piso integer,
  liberada_em timestamptz,
  liberada_por uuid references public.usuarios(id) on delete set null,
  aviso_em timestamptz,
  aviso_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint retrospectiva_edicoes_publico_check check (publico in ('funcionario', 'diretor', 'filiado')),
  constraint retrospectiva_edicoes_ano_check check (ano between 2020 and 2100),
  constraint retrospectiva_edicoes_unica unique (emp_proprietaria_id, ano, publico)
);

create table if not exists public.retrospectiva_marcos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  ano integer not null,
  titulo text not null,
  inicio date not null,
  fim date not null,
  criado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint retrospectiva_marcos_titulo_check check (length(btrim(titulo)) between 3 and 120),
  constraint retrospectiva_marcos_periodo_check check (fim >= inicio and extract(year from inicio) = ano)
);

create index if not exists retrospectiva_marcos_ano_idx
  on public.retrospectiva_marcos (emp_proprietaria_id, ano);

create table if not exists public.retrospectiva_resumos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  ano integer not null,
  publico text not null default 'funcionario',
  usuario_id uuid references public.usuarios(id) on delete cascade,
  filiacao_id uuid references public.filiacoes(id) on delete cascade,
  cards jsonb not null,
  calculado_em timestamptz not null default now(),
  constraint retrospectiva_resumos_publico_check check (publico in ('funcionario', 'diretor', 'filiado')),
  constraint retrospectiva_resumos_titular_check check (usuario_id is not null or filiacao_id is not null),
  constraint retrospectiva_resumos_unico unique (emp_proprietaria_id, ano, publico, usuario_id)
);

-- Edições e marcos: o padrão da casa (entidade lê e grava as suas; auditoria).
do $$
declare t text;
begin
  foreach t in array array['retrospectiva_edicoes', 'retrospectiva_marcos'] loop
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

-- Resumos: só a própria pessoa lê, e só com a edição liberada.
alter table public.retrospectiva_resumos enable row level security;
drop policy if exists tenant_isolation on public.retrospectiva_resumos;
drop policy if exists retrospectiva_resumos_propria on public.retrospectiva_resumos;
create policy retrospectiva_resumos_propria on public.retrospectiva_resumos
  for select to authenticated
  using (
    emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid
    and usuario_id = ((auth.jwt() ->> 'confluir_usuario_id'))::uuid
    and exists (
      select 1 from public.retrospectiva_edicoes e
       where e.emp_proprietaria_id = retrospectiva_resumos.emp_proprietaria_id
         and e.ano = retrospectiva_resumos.ano
         and e.publico = retrospectiva_resumos.publico
         and e.liberada_em is not null
    )
  );
revoke all on table public.retrospectiva_resumos from public, anon, authenticated;
grant select on table public.retrospectiva_resumos to authenticated;
grant all on table public.retrospectiva_resumos to service_role;
drop trigger if exists auditoria_registrar on public.retrospectiva_resumos;

comment on table public.retrospectiva_edicoes is
  'Edição da Retrospectiva do ano por entidade e público: quando foi calculada, liberada e avisada, e por quem. Nada aparece antes de liberada. [lgpd:identificacao|titulares:usuários do painel que operaram a edição]';
comment on column public.retrospectiva_edicoes.publico is
  'funcionario (2026); diretor e filiado previstos para 2027.';
comment on column public.retrospectiva_edicoes.calculada_ate is
  'Último dia considerado no cálculo: ações depois dele não contam.';
comment on column public.retrospectiva_edicoes.total_pessoas is
  'Totais do último cálculo (pessoas e quantas abaixo do piso): o que a Gestão vê, nunca o resumo de alguém.';
comment on column public.retrospectiva_edicoes.calculada_por is 'Quem calculou. [lgpd:identificacao]';
comment on column public.retrospectiva_edicoes.liberada_por is 'Quem liberou. [lgpd:identificacao]';
comment on column public.retrospectiva_edicoes.aviso_por is 'Quem enviou o aviso de lançamento. [lgpd:identificacao]';

comment on table public.retrospectiva_marcos is
  'Marcos sindicais do ano (título e período) para o card "Você estava lá" da Retrospectiva. Cadastrados pela Gestão. [lgpd:identificacao|titulares:usuários do painel que cadastraram]';
comment on column public.retrospectiva_marcos.criado_por is 'Quem cadastrou. [lgpd:identificacao]';

comment on table public.retrospectiva_resumos is
  'Resumo da Retrospectiva de cada pessoa (JSON dos cards: contagens, dias e perfil do ano, sem horário). Lido só pela própria pessoa (RLS pela claim confluir_usuario_id); gravado só pelo servidor; sem auditoria. [lgpd:identificacao,trabalhista|titulares:funcionários (2026); diretores e filiados previstos]';
comment on column public.retrospectiva_resumos.usuario_id is 'A pessoa (funcionário ou diretor). [lgpd:identificacao]';
comment on column public.retrospectiva_resumos.filiacao_id is 'O filiado (previsto para 2027). [lgpd:identificacao]';
comment on column public.retrospectiva_resumos.cards is
  'Conteúdo dos cards: números da entidade, métricas pessoais, curiosidades (mês, primeiro dia, módulo), marco e perfil. [lgpd:trabalhista]';
