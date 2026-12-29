-- Jurídico: acompanhamento dos processos (publicações, prazos e documentos)
--
-- POR QUÊ
--   O processo era só um cadastro: número, status e partes. Quem cuida não
--   tinha onde ver o que saiu publicado, as audiências, os prazos nem os
--   documentos, e nada ligava a ação ao empregador ou ao valor em disputa.
--
-- COMO
--   1. juridico_processos ganha empregador, objeto, valores e o controle da
--      busca no Diário de Justiça Eletrônico Nacional (DJEN, API pública do CNJ).
--   2. juridico_processo_publicacoes: o que o DJEN devolve para o número do
--      processo; uma linha por comunicação, sem repetir.
--   3. juridico_processo_eventos: andamentos, audiências e prazos anotados
--      pela equipe. O sistema nunca calcula prazo processual.
--   4. juridico_processo_documentos: arquivos no bucket privado `juridico`.
--   5. A busca da lista passa a achar pelo empregador e pelo objeto.
--   As ligações com o processo levam a entidade junto (chave composta), para
--   um registro nunca apontar para processo de outra. Idempotente.

-- 1. Processo -----------------------------------------------------------------

alter table public.juridico_processos
  add column if not exists empregador_id uuid references public.empresa(id),
  add column if not exists objeto text,
  add column if not exists valor_causa numeric(15,2),
  add column if not exists valor_obtido numeric(15,2),
  add column if not exists orgao_julgador text,
  add column if not exists classe text,
  add column if not exists acompanhar_publicacoes boolean not null default true,
  add column if not exists publicacoes_tentativa_em timestamptz,
  add column if not exists publicacoes_consultadas_em timestamptz,
  add column if not exists publicacoes_erro text;
create unique index if not exists juridico_processos_id_emp_uidx on public.juridico_processos (id, emp_proprietaria_id);
create index if not exists juridico_processos_empregador_idx on public.juridico_processos (empregador_id);

-- 2. Publicações ----------------------------------------------------------------

create table if not exists public.juridico_processo_publicacoes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  processo_id uuid not null,
  comunicacao_id bigint not null,
  disponibilizada_em date not null,
  tribunal text,
  orgao text,
  tipo_comunicacao text,
  tipo_documento text,
  classe text,
  texto text not null default '',
  link text,
  partes jsonb not null default '[]'::jsonb,
  advogados jsonb not null default '[]'::jsonb,
  cancelada boolean not null default false,
  explicacao text,
  created_at timestamptz not null default now(),
  constraint juridico_processo_publicacoes_unica unique (processo_id, comunicacao_id),
  constraint juridico_processo_publicacoes_processo_fkey foreign key (processo_id, emp_proprietaria_id)
    references public.juridico_processos (id, emp_proprietaria_id) on delete cascade
);
create index if not exists juridico_processo_publicacoes_data_idx
  on public.juridico_processo_publicacoes (emp_proprietaria_id, disponibilizada_em desc);

-- 3. Andamentos, audiências e prazos -----------------------------------------------

create table if not exists public.juridico_processo_eventos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  processo_id uuid not null,
  publicacao_id uuid references public.juridico_processo_publicacoes(id) on delete set null,
  tipo text not null,
  data date not null,
  hora time,
  titulo text not null,
  descricao text,
  local text,
  concluido_em timestamptz,
  concluido_por uuid references public.usuarios(id) on delete set null,
  registrado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint juridico_processo_eventos_tipo_check check (tipo in ('andamento', 'audiencia', 'prazo')),
  constraint juridico_processo_eventos_processo_fkey foreign key (processo_id, emp_proprietaria_id)
    references public.juridico_processos (id, emp_proprietaria_id) on delete cascade
);
create index if not exists juridico_processo_eventos_processo_idx on public.juridico_processo_eventos (processo_id, data desc);
create index if not exists juridico_processo_eventos_publicacao_idx on public.juridico_processo_eventos (publicacao_id);
create index if not exists juridico_processo_eventos_abertos_idx
  on public.juridico_processo_eventos (emp_proprietaria_id, data) where concluido_em is null and tipo <> 'andamento';

-- 4. Documentos -------------------------------------------------------------------

create table if not exists public.juridico_processo_documentos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  processo_id uuid not null,
  nome text not null,
  caminho text not null unique,
  enviado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint juridico_processo_documentos_processo_fkey foreign key (processo_id, emp_proprietaria_id)
    references public.juridico_processos (id, emp_proprietaria_id) on delete cascade
);
create index if not exists juridico_processo_documentos_processo_idx on public.juridico_processo_documentos (processo_id, created_at desc);

-- Acesso --------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['juridico_processo_publicacoes', 'juridico_processo_eventos', 'juridico_processo_documentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated
         using (emp_proprietaria_id = ((select auth.jwt()) ->> ''tenant_id'')::uuid)
         with check (emp_proprietaria_id = ((select auth.jwt()) ->> ''tenant_id'')::uuid)', t);
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

-- 5. Busca da lista ------------------------------------------------------------------

create or replace function public.juridico_processos_pagina(
  p_emp uuid,
  p_busca text default null,
  p_tipo text default null,
  p_status text default null,
  p_andamento text default null,
  p_natureza text default null,
  p_filiado uuid default null,
  p_ordem text default 'data',
  p_dir text default 'desc',
  p_limite integer default 30,
  p_deslocamento integer default 0
)
returns table (id uuid, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select p.id,
           coalesce(p.data_abertura::timestamptz, p.created_at) as data_ref,
           case p_ordem
             when 'numero' then lower(coalesce(p.numero_processo, ''))
             when 'status' then public.f_unaccent(lower(coalesce(p.status_processo, '')))
             when 'tipo' then public.f_unaccent(lower(coalesce(p.tipo, '')))
           end as chave,
           public.f_unaccent(lower(concat_ws(' ',
             p.numero_processo, p.tipo, p.status_processo, p.parte_assessorada,
             coalesce(nullif(btrim(u.nome_completo), ''), u.nome_guerra),
             array_to_string(p.outras_partes, ' '),
             e.nome_fantasia, e.nome_razao, p.objeto,
             fil.nomes))) as alvo,
           coalesce(fil.cpfs, '') as cpfs
      from public.juridico_processos p
      left join public.usuarios u on u.id = p.responsavel_id
      left join public.empresa e on e.id = p.empregador_id
      left join lateral (
        select string_agg(f.nome_completo, ' ') as nomes,
               string_agg(regexp_replace(coalesce(f.cpf, ''), '\D', '', 'g'), ' ') as cpfs
          from public.juridico_processos_filiados pf
          join public.filiacoes f on f.id = pf.filiado_id
         where pf.processo_id = p.id
      ) fil on true
     where p.emp_proprietaria_id = p_emp
       and (p_filiado is null or exists (
             select 1 from public.juridico_processos_filiados pf
              where pf.processo_id = p.id and pf.filiado_id = p_filiado))
       and (p_tipo is null or p.tipo = p_tipo)
       and (p_status is null or p.status_processo = p_status)
       and (coalesce(p_andamento, 'todos') = 'todos'
            or (p_andamento = 'abertos' and p.finalizado is not true)
            or (p_andamento = 'finalizados' and p.finalizado is true))
       and (coalesce(p_natureza, 'todas') = 'todas'
            or (p_natureza = 'coletivo' and p.coletivo is true)
            or (p_natureza = 'individual' and p.coletivo is not true))
  ),
  filtrada as (
    select b.*
      from base b
     where coalesce(p_busca, '') = ''
        or b.alvo like '%' || public.f_unaccent(lower(p_busca)) || '%'
        or (length(regexp_replace(p_busca, '\D', '', 'g')) >= 3
            and b.cpfs like '%' || regexp_replace(p_busca, '\D', '', 'g') || '%')
  )
  select x.id, count(*) over () as total
    from filtrada x
   order by
     case when p_dir = 'asc' then x.chave end asc nulls first,
     case when p_dir <> 'asc' then x.chave end desc nulls last,
     case when p_dir = 'asc' then x.data_ref end asc nulls first,
     case when p_dir <> 'asc' then x.data_ref end desc nulls last,
     case when p_dir = 'asc' then x.id end asc,
     case when p_dir <> 'asc' then x.id end desc
   limit greatest(p_limite, 0)
  offset greatest(p_deslocamento, 0)
$$;

-- Comentários --------------------------------------------------------------------------

comment on column public.juridico_processos.empregador_id is 'Empregador envolvido na ação (empresa), para a política sindical por empresa. [lgpd:nenhum]';
comment on column public.juridico_processos.objeto is 'O que se discute na ação, em texto livre. [lgpd:trabalhista]';
comment on column public.juridico_processos.valor_causa is 'Valor da causa. [lgpd:financeiro]';
comment on column public.juridico_processos.valor_obtido is 'Valor conquistado em acordo ou decisão. [lgpd:financeiro]';
comment on column public.juridico_processos.orgao_julgador is 'Vara ou turma da publicação mais recente. [lgpd:nenhum]';
comment on column public.juridico_processos.classe is 'Classe processual da publicação mais recente. [lgpd:nenhum]';
comment on column public.juridico_processos.acompanhar_publicacoes is 'Busca publicações no DJEN todo dia enquanto o processo estiver aberto. [lgpd:nenhum]';
comment on column public.juridico_processos.publicacoes_tentativa_em is 'Última tentativa de consulta ao DJEN. [lgpd:nenhum]';
comment on column public.juridico_processos.publicacoes_consultadas_em is 'Última consulta ao DJEN que deu certo; vazio = nunca. [lgpd:nenhum]';
comment on column public.juridico_processos.publicacoes_erro is 'Por que a última consulta falhou; vazio = deu certo. [lgpd:nenhum]';
comment on table public.juridico_processo_publicacoes is 'Publicações do processo no Diário de Justiça Eletrônico Nacional (fonte pública do CNJ). [lgpd:identificacao,trabalhista|titulares:partes e advogados dos processos]';
comment on column public.juridico_processo_publicacoes.comunicacao_id is 'Identificador da comunicação no DJEN.';
comment on column public.juridico_processo_publicacoes.disponibilizada_em is 'Dia em que saiu no diário. A publicação legal é no dia útil seguinte.';
comment on column public.juridico_processo_publicacoes.texto is 'Inteiro teor, sem marcação. [lgpd:identificacao]';
comment on column public.juridico_processo_publicacoes.partes is 'Destinatários: nome e polo. [lgpd:identificacao]';
comment on column public.juridico_processo_publicacoes.advogados is 'Advogados: nome e OAB. [lgpd:identificacao]';
comment on column public.juridico_processo_publicacoes.explicacao is 'Explicação em linguagem simples, feita por IA a pedido. [lgpd:trabalhista]';
comment on table public.juridico_processo_eventos is 'Andamentos, audiências e prazos do processo, anotados pela equipe. [lgpd:trabalhista|titulares:partes dos processos]';
comment on column public.juridico_processo_eventos.descricao is 'Texto livre; pode citar pessoas. [lgpd:identificacao]';
comment on column public.juridico_processo_eventos.titulo is 'Do que se trata, em texto livre; pode citar pessoas. [lgpd:identificacao]';
comment on column public.juridico_processo_eventos.local is 'Local ou link da audiência, em texto livre. [lgpd:nenhum]';
comment on column public.juridico_processo_eventos.concluido_por is 'Quem marcou como concluído. [lgpd:identificacao]';
comment on column public.juridico_processo_eventos.registrado_por is 'Quem anotou. [lgpd:identificacao]';
comment on column public.juridico_processo_eventos.concluido_em is 'Quando o prazo foi cumprido ou a audiência aconteceu.';
comment on table public.juridico_processo_documentos is 'Arquivos do processo (petições, sentenças, acordos). [lgpd:identificacao,trabalhista|titulares:partes dos processos]';
comment on column public.juridico_processo_documentos.nome is 'Nome dado ao arquivo, em texto livre; pode citar pessoas. [lgpd:identificacao]';
comment on column public.juridico_processo_documentos.enviado_por is 'Quem enviou. [lgpd:identificacao]';
comment on column public.juridico_processo_documentos.caminho is 'Caminho no bucket privado juridico; o link sai assinado na hora de abrir.';
