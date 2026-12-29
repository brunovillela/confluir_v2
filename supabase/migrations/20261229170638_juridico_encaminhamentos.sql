-- Jurídico: encaminhamentos de pessoas a escritórios de advocacia
--
-- POR QUÊ
--   A entidade manda filiados, dependentes e outros trabalhadores a
--   escritórios de advocacia, mas nada registrava quem foi, para onde, por
--   qual assunto, se a pessoa autorizou passar os dados dela nem no que deu.
--
-- COMO
--   1. juridico_encaminhamentos: a pessoa (filiado, dependente de um filiado
--      ou não filiado), o escritório, o assunto, a situação e o desfecho. A
--      autorização para compartilhar os dados fica na própria linha: o texto
--      apresentado, quando, como (pelo link ou em papel) e quem registrou.
--      Sem autorização, a situação não passa de "aberto" (regra do banco).
--   2. juridico_encaminhamento_eventos: o histórico, do sistema e da equipe.
--   3. juridico_encaminhamentos_pagina e _resumo: lista e números por
--      escritório, empregador e desfecho.
--   As ligações com processo e solicitação do portal levam a entidade junto
--   (chave composta). Idempotente.

create unique index if not exists juridico_processos_id_emp_uidx on public.juridico_processos (id, emp_proprietaria_id);
create unique index if not exists portal_atendimentos_id_emp_uidx on public.portal_atendimentos (id, emp_proprietaria_id);

-- 1. Encaminhamentos -------------------------------------------------------------

create table if not exists public.juridico_encaminhamentos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  pessoa_tipo text not null,
  filiado_id uuid references public.filiacoes(id),
  pessoa_nome text,
  pessoa_cpf text,
  pessoa_email text,
  pessoa_telefone text,
  parentesco text,
  escritorio_id uuid references public.empresa(id),
  empregador_id uuid references public.empresa(id),
  area text,
  assunto text not null,
  relato text,
  situacao text not null default 'aberto',
  desfecho text,
  desfecho_obs text,
  encerrado_em timestamptz,
  encaminhado_em timestamptz,
  cobrar_retorno_em date,
  carta_caminho text,
  responsavel_id uuid references public.usuarios(id) on delete set null,
  registrado_por uuid references public.usuarios(id) on delete set null,
  atendimento_id uuid,
  processo_id uuid,
  autorizacao_token uuid unique,
  autorizacao_expira_em timestamptz,
  autorizacao_tentativas integer not null default 0,
  autorizacao_texto text,
  autorizado_em timestamptz,
  autorizacao_forma text,
  autorizacao_documento text,
  autorizacao_registrada_por uuid references public.usuarios(id) on delete set null,
  autorizacao_recusada_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint juridico_encaminhamentos_tipo_check check (pessoa_tipo in ('filiado', 'dependente', 'nao_filiado')),
  constraint juridico_encaminhamentos_pessoa_check check (
    (pessoa_tipo = 'filiado' and filiado_id is not null)
    or (pessoa_tipo = 'dependente' and filiado_id is not null and pessoa_nome is not null and parentesco is not null)
    or (pessoa_tipo = 'nao_filiado' and filiado_id is null and pessoa_nome is not null)),
  constraint juridico_encaminhamentos_situacao_check check (situacao in ('aberto', 'encaminhado', 'em_atendimento', 'concluido', 'cancelado')),
  constraint juridico_encaminhamentos_forma_check check (autorizacao_forma in ('link', 'presencial')),
  -- Nada vai ao escritório sem a autorização da pessoa e sem escritório.
  constraint juridico_encaminhamentos_autorizado_check check (
    situacao in ('aberto', 'cancelado')
    or (autorizado_em is not null and autorizacao_texto is not null and escritorio_id is not null and encaminhado_em is not null)),
  constraint juridico_encaminhamentos_desfecho_check check (situacao <> 'concluido' or desfecho is not null),
  constraint juridico_encaminhamentos_processo_fkey foreign key (processo_id, emp_proprietaria_id)
    references public.juridico_processos (id, emp_proprietaria_id) on delete set null (processo_id),
  constraint juridico_encaminhamentos_atendimento_fkey foreign key (atendimento_id, emp_proprietaria_id)
    references public.portal_atendimentos (id, emp_proprietaria_id) on delete set null (atendimento_id)
);
create unique index if not exists juridico_encaminhamentos_id_emp_uidx on public.juridico_encaminhamentos (id, emp_proprietaria_id);
create index if not exists juridico_encaminhamentos_emp_idx on public.juridico_encaminhamentos (emp_proprietaria_id, created_at desc);
create index if not exists juridico_encaminhamentos_filiado_idx on public.juridico_encaminhamentos (filiado_id);
create index if not exists juridico_encaminhamentos_escritorio_idx on public.juridico_encaminhamentos (escritorio_id);
create index if not exists juridico_encaminhamentos_empregador_idx on public.juridico_encaminhamentos (empregador_id);
create index if not exists juridico_encaminhamentos_processo_idx on public.juridico_encaminhamentos (processo_id);
create index if not exists juridico_encaminhamentos_atendimento_idx on public.juridico_encaminhamentos (atendimento_id);
create index if not exists juridico_encaminhamentos_retorno_idx
  on public.juridico_encaminhamentos (emp_proprietaria_id, cobrar_retorno_em) where situacao in ('encaminhado', 'em_atendimento');

-- 2. Histórico ---------------------------------------------------------------------

create table if not exists public.juridico_encaminhamento_eventos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  encaminhamento_id uuid not null,
  tipo text not null default 'anotacao',
  texto text not null,
  registrado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint juridico_encaminhamento_eventos_tipo_check check (tipo in ('sistema', 'anotacao', 'retorno')),
  constraint juridico_encaminhamento_eventos_enc_fkey foreign key (encaminhamento_id, emp_proprietaria_id)
    references public.juridico_encaminhamentos (id, emp_proprietaria_id) on delete cascade
);
create index if not exists juridico_encaminhamento_eventos_enc_idx
  on public.juridico_encaminhamento_eventos (encaminhamento_id, created_at desc);

-- Acesso --------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['juridico_encaminhamentos', 'juridico_encaminhamento_eventos'] loop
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

-- 3. Lista e números -----------------------------------------------------------------

create or replace function public.juridico_encaminhamentos_pagina(
  p_emp uuid,
  p_hoje date,
  p_busca text default null,
  p_situacao text default null,
  p_escritorio uuid default null,
  p_empregador uuid default null,
  p_filiado uuid default null,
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
    select e.id, e.created_at,
           public.f_unaccent(lower(concat_ws(' ', f.nome_completo, e.pessoa_nome, e.assunto, e.area,
             esc.nome_fantasia, esc.nome_razao, emp.nome_fantasia, emp.nome_razao))) as alvo,
           regexp_replace(concat_ws(' ', e.pessoa_cpf, f.cpf), '[^0-9 ]', '', 'g') as cpfs
      from public.juridico_encaminhamentos e
      left join public.filiacoes f on f.id = e.filiado_id
      left join public.empresa esc on esc.id = e.escritorio_id
      left join public.empresa emp on emp.id = e.empregador_id
     where e.emp_proprietaria_id = p_emp
       and (p_escritorio is null or e.escritorio_id = p_escritorio)
       and (p_empregador is null or e.empregador_id = p_empregador)
       and (p_filiado is null or e.filiado_id = p_filiado)
       and case coalesce(p_situacao, '')
             when '' then true
             when 'sem_autorizacao' then e.situacao = 'aberto' and e.autorizado_em is null
             when 'a_enviar' then e.situacao = 'aberto' and e.autorizado_em is not null
             when 'sem_retorno' then e.situacao in ('encaminhado', 'em_atendimento') and e.cobrar_retorno_em <= p_hoje
             else e.situacao = p_situacao
           end
  )
  select b.id, count(*) over () as total
    from base b
   where coalesce(p_busca, '') = ''
      or b.alvo like '%' || public.f_unaccent(lower(p_busca)) || '%'
      or (length(regexp_replace(p_busca, '[^0-9]', '', 'g')) >= 3
          and b.cpfs like '%' || regexp_replace(p_busca, '[^0-9]', '', 'g') || '%')
   order by b.created_at desc, b.id
   limit greatest(p_limite, 0)
  offset greatest(p_deslocamento, 0)
$$;

create or replace function public.juridico_encaminhamentos_resumo(p_emp uuid, p_hoje date)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with e as (
    select * from public.juridico_encaminhamentos where emp_proprietaria_id = p_emp
  ),
  por_escritorio as (
    select e.escritorio_id as id, max(coalesce(nullif(btrim(x.nome_fantasia), ''), x.nome_razao)) as nome,
           count(*) as total,
           count(*) filter (where e.situacao in ('encaminhado', 'em_atendimento')) as abertos,
           count(*) filter (where e.desfecho in ('exito', 'acordo')) as favoraveis,
           count(*) filter (where e.situacao = 'concluido') as concluidos
      from e join public.empresa x on x.id = e.escritorio_id
     where e.encaminhado_em is not null
     group by 1 order by 3 desc, 2 limit 10
  ),
  por_empregador as (
    select e.empregador_id as id, max(coalesce(nullif(btrim(x.nome_fantasia), ''), x.nome_razao)) as nome, count(*) as total
      from e join public.empresa x on x.id = e.empregador_id
     where e.situacao <> 'cancelado'
     group by 1 order by 3 desc, 2 limit 10
  )
  select jsonb_build_object(
    'total', (select count(*) from e),
    'sem_autorizacao', (select count(*) from e where situacao = 'aberto' and autorizado_em is null),
    'a_enviar', (select count(*) from e where situacao = 'aberto' and autorizado_em is not null),
    'em_curso', (select count(*) from e where situacao in ('encaminhado', 'em_atendimento')),
    'sem_retorno', (select count(*) from e where situacao in ('encaminhado', 'em_atendimento') and cobrar_retorno_em <= p_hoje),
    'por_escritorio', (select coalesce(jsonb_agg(to_jsonb(a) order by a.total desc, a.nome), '[]'::jsonb) from por_escritorio a),
    'por_empregador', (select coalesce(jsonb_agg(to_jsonb(b) order by b.total desc, b.nome), '[]'::jsonb) from por_empregador b)
  )
$$;

revoke all on function public.juridico_encaminhamentos_pagina(uuid, date, text, text, uuid, uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.juridico_encaminhamentos_pagina(uuid, date, text, text, uuid, uuid, uuid, integer, integer) to service_role;
revoke all on function public.juridico_encaminhamentos_resumo(uuid, date) from public, anon, authenticated;
grant execute on function public.juridico_encaminhamentos_resumo(uuid, date) to service_role;

-- Comentários --------------------------------------------------------------------------

comment on table public.juridico_encaminhamentos is 'Pessoas encaminhadas a escritórios de advocacia, com a autorização para compartilhar os dados e o desfecho. [lgpd:identificacao,trabalhista,sensivel_sindical|titulares:filiados, dependentes e trabalhadores não filiados]';
comment on column public.juridico_encaminhamentos.pessoa_tipo is 'filiado, dependente (de um filiado) ou nao_filiado. [lgpd:sensivel_sindical]';
comment on column public.juridico_encaminhamentos.filiado_id is 'O filiado encaminhado ou, no dependente, o titular. [lgpd:sensivel_sindical]';
comment on column public.juridico_encaminhamentos.pessoa_nome is 'Nome do dependente ou do não filiado. [lgpd:identificacao]';
comment on column public.juridico_encaminhamentos.pessoa_cpf is 'CPF do dependente ou do não filiado, só dígitos. [lgpd:identificacao]';
comment on column public.juridico_encaminhamentos.pessoa_email is 'E-mail informado neste encaminhamento; vazio no filiado = o do cadastro. [lgpd:identificacao]';
comment on column public.juridico_encaminhamentos.pessoa_telefone is 'Telefone informado neste encaminhamento; vazio no filiado = o do cadastro. [lgpd:identificacao]';
comment on column public.juridico_encaminhamentos.parentesco is 'Relação do dependente com o filiado, em texto livre. [lgpd:identificacao]';
comment on column public.juridico_encaminhamentos.escritorio_id is 'Escritório de advocacia (fornecedor). [lgpd:nenhum]';
comment on column public.juridico_encaminhamentos.empregador_id is 'Empregador envolvido no assunto. [lgpd:trabalhista]';
comment on column public.juridico_encaminhamentos.area is 'Área do direito. [lgpd:nenhum]';
comment on column public.juridico_encaminhamentos.assunto is 'Do que se trata, em poucas palavras; vai na carta. [lgpd:trabalhista]';
comment on column public.juridico_encaminhamentos.relato is 'Relato da pessoa, em texto livre; vai na carta só se a autorização o incluir. [lgpd:trabalhista]';
comment on column public.juridico_encaminhamentos.situacao is 'aberto, encaminhado, em_atendimento, concluido ou cancelado.';
comment on column public.juridico_encaminhamentos.desfecho is 'No que deu, de lista fechada. [lgpd:trabalhista]';
comment on column public.juridico_encaminhamentos.desfecho_obs is 'Detalhe do desfecho, em texto livre. [lgpd:trabalhista]';
comment on column public.juridico_encaminhamentos.cobrar_retorno_em is 'Dia em que a equipe é lembrada de cobrar retorno do escritório.';
comment on column public.juridico_encaminhamentos.carta_caminho is 'Carta entregue ao escritório, no bucket privado juridico.';
comment on column public.juridico_encaminhamentos.responsavel_id is 'Quem acompanha na entidade. [lgpd:identificacao]';
comment on column public.juridico_encaminhamentos.registrado_por is 'Quem cadastrou. [lgpd:identificacao]';
comment on column public.juridico_encaminhamentos.atendimento_id is 'Solicitação do portal que deu origem, se houver.';
comment on column public.juridico_encaminhamentos.processo_id is 'Processo judicial que nasceu do encaminhamento, se houver.';
comment on column public.juridico_encaminhamentos.autorizacao_token is 'Segredo do link de autorização; vazio = nenhum link valendo. [lgpd:credencial]';
comment on column public.juridico_encaminhamentos.autorizacao_tentativas is 'Conferências de CPF erradas no link; o limite invalida o link.';
comment on column public.juridico_encaminhamentos.autorizacao_texto is 'Texto exato apresentado à pessoa: a quem, quais dados e para quê. [lgpd:identificacao]';
comment on column public.juridico_encaminhamentos.autorizado_em is 'Quando a pessoa autorizou; vazio = ainda não.';
comment on column public.juridico_encaminhamentos.autorizacao_forma is 'link (a própria pessoa, pelo endereço recebido) ou presencial (termo assinado).';
comment on column public.juridico_encaminhamentos.autorizacao_documento is 'Termo assinado digitalizado, no bucket privado juridico.';
comment on column public.juridico_encaminhamentos.autorizacao_registrada_por is 'Quem registrou o termo em papel. [lgpd:identificacao]';
comment on column public.juridico_encaminhamentos.autorizacao_recusada_em is 'Quando a pessoa recusou pelo link.';
comment on table public.juridico_encaminhamento_eventos is 'Histórico do encaminhamento: o que o sistema fez, as anotações da equipe e os retornos do escritório. [lgpd:trabalhista|titulares:pessoas encaminhadas a escritórios]';
comment on column public.juridico_encaminhamento_eventos.texto is 'Texto livre; pode citar pessoas. [lgpd:identificacao]';
comment on column public.juridico_encaminhamento_eventos.registrado_por is 'Quem anotou; vazio = a própria pessoa, pelo link. [lgpd:identificacao]';
