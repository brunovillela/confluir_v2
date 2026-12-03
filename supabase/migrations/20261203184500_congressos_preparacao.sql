-- Confluir — Congressos: preparação (Fase 10)
--
-- POR QUÊ: o regimento chega à plenária como proposta da comissão, recebe
-- destaques e sai aprovado, às vezes com outra redação; depois, ainda pode ser
-- alterado por deliberação. Hoje o sistema só guarda "aprovado em" (uma
-- marcação sem texto, contagem nem destaques), e a próxima edição recomeça do
-- zero. A comissão organizadora também prepara o congresso fora do sistema,
-- numa planilha de tarefas que se perde de uma edição para outra.
--
-- COMO:
--   congresso_regimento_versoes   cada versão do regimento (proposta,
--     aprovada ou alteração), com o texto, de onde veio (comissão, edição
--     anterior), a versão da configuração em vigor naquele momento e a
--     decisão (forma, contagem, deliberação)
--   congresso_regimento_destaques os destaques à proposta apreciados na
--     plenária: artigo, redação proposta, autor e resultado com a contagem
--   congressos.cronograma_projeto_id o projeto (Ferramentas → Projetos) que
--     faz de cronograma da comissão organizadora: tarefas, prazos e marcos
--   congresso_cronograma_marcos   os marcos do projeto que nascem das datas
--     do congresso (inscrições, prazos, abertura), para mantê-los em dia
--     quando a configuração muda
-- Idempotente.

create table if not exists public.congresso_regimento_versoes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  numero integer not null check (numero > 0),
  tipo text not null check (tipo in ('proposta', 'aprovada', 'alteracao')),
  origem text not null default 'comissao' check (origem in ('comissao', 'edicao_anterior', 'plenaria', 'orgao')),
  texto text,
  arquivo_nome text,
  config_versao integer,
  forma text check (forma in ('sem_oposicao', 'visual', 'contagem', 'urna')),
  favor integer check (favor >= 0),
  contra integer check (contra >= 0),
  abstencoes integer check (abstencoes >= 0),
  explicacao text,
  deliberacao text,
  obs text,
  decidido_em timestamptz,
  registrado_por text,
  created_at timestamptz not null default now()
);
create unique index if not exists congresso_regimento_versoes_numero on public.congresso_regimento_versoes (congresso_id, numero);

create table if not exists public.congresso_regimento_destaques (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  versao_id uuid not null references public.congresso_regimento_versoes(id) on delete cascade,
  numero integer not null check (numero > 0),
  artigo text,
  texto_proposto text not null check (length(trim(texto_proposto)) > 0),
  autor text,
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aprovado', 'rejeitado', 'retirado')),
  forma text check (forma in ('sem_oposicao', 'visual', 'contagem', 'urna')),
  favor integer check (favor >= 0),
  contra integer check (contra >= 0),
  abstencoes integer check (abstencoes >= 0),
  explicacao text,
  decidido_em timestamptz,
  registrado_por text,
  created_at timestamptz not null default now()
);
create unique index if not exists congresso_regimento_destaques_numero on public.congresso_regimento_destaques (versao_id, numero);

alter table public.congressos
  add column if not exists cronograma_projeto_id uuid references public.projeto(id) on delete set null;

create table if not exists public.congresso_cronograma_marcos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  chave text not null,
  marco_id uuid not null references public.projeto_marcos(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index if not exists congresso_cronograma_marcos_chave on public.congresso_cronograma_marcos (congresso_id, chave);

do $$
declare
  t text;
begin
  foreach t in array array['congresso_regimento_versoes', 'congresso_regimento_destaques', 'congresso_cronograma_marcos'] loop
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

comment on table public.congresso_regimento_versoes is 'Versões do regimento do congresso: proposta da comissão, versão aprovada e alterações posteriores, com o texto, a versão da configuração em vigor e a decisão. [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.numero is 'Número da versão no congresso (1, 2, 3…). [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.tipo is 'proposta (da comissão, para apreciação), aprovada (pela plenária ou pelo órgão) ou alteracao (mudança depois de aprovado). [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.origem is 'De onde veio o texto: comissao, edicao_anterior (copiado ao criar a edição), plenaria ou orgao (outro órgão aprovou). [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.texto is 'Texto do regimento nesta versão. [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.arquivo_nome is 'Nome do arquivo de onde o texto foi lido, se veio de arquivo. [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.config_versao is 'Versão da configuração do congresso em vigor quando esta versão foi registrada (a aprovada congela as regras). [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.forma is 'Como foi votada: sem_oposicao, visual (crachá erguido), contagem ou urna. [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.explicacao is 'Resultado da votação explicado pela maioria exigida. [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.deliberacao is 'Deliberação que aprovou ou alterou o regimento (ata, resolução). [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.obs is 'Observações da comissão sobre a versão. [lgpd:nenhum]';
comment on column public.congresso_regimento_versoes.registrado_por is 'Quem registrou a versão no sistema. [lgpd:identificacao]';
comment on table public.congresso_regimento_destaques is 'Destaques à proposta de regimento apreciados na plenária: artigo, redação proposta, autor e resultado. [lgpd:sensivel_sindical|titulares:autores de destaques]';
comment on column public.congresso_regimento_destaques.numero is 'Número do destaque na versão (1, 2, 3…). [lgpd:nenhum]';
comment on column public.congresso_regimento_destaques.artigo is 'Artigo, parágrafo ou inciso destacado. [lgpd:nenhum]';
comment on column public.congresso_regimento_destaques.texto_proposto is 'Redação proposta pelo destaque (nova, supressão ou acréscimo). [lgpd:nenhum]';
comment on column public.congresso_regimento_destaques.autor is 'Quem apresentou o destaque (pessoa ou delegação). [lgpd:sensivel_sindical]';
comment on column public.congresso_regimento_destaques.situacao is 'pendente, aprovado, rejeitado ou retirado pelo autor. [lgpd:nenhum]';
comment on column public.congresso_regimento_destaques.explicacao is 'Resultado da votação explicado pela maioria exigida. [lgpd:nenhum]';
comment on column public.congresso_regimento_destaques.registrado_por is 'Quem registrou o destaque ou o resultado. [lgpd:identificacao]';
comment on column public.congressos.cronograma_projeto_id is 'Projeto (Ferramentas → Projetos) que é o cronograma da comissão organizadora: tarefas, prazos e marcos. [lgpd:nenhum]';
comment on table public.congresso_cronograma_marcos is 'Marcos do cronograma que vêm das datas do congresso (chave do ajuste ou do evento), para acompanhar mudanças de data. [lgpd:nenhum]';
comment on column public.congresso_cronograma_marcos.chave is 'Origem da data: a chave do ajuste da configuração (ex.: inscricao.abre) ou evento.inicio / evento.termino. [lgpd:nenhum]';
