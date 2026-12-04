-- Confluir — Congressos: papel como reserva (Fase 12)
--
-- POR QUÊ: o sistema nunca trava o evento (plano, seção 3.1): lista de
-- presença, folha de assinaturas de moção e boletim de urna em papel
-- continuam valendo e são lançados depois. Faltava guardar a prova — a foto
-- ou o PDF da folha — junto do que foi lançado, e poder lançar a lista de
-- presença de uma vez (e desfazer o lote, se marcou errado).
--
-- COMO:
--   bucket privado 'congressos'      fotos e PDFs das folhas; só o servidor lê,
--                                    com link assinado curto
--   congresso_anexos                 a folha anexada: a que se refere (sessão,
--                                    moção e versão, urna ou grupo), quem
--                                    enviou; retirar exige motivo (não apaga)
--   congresso_presenca_lotes         cada lista em papel lançada de uma vez
--   congresso_presencas.lote_id      presença que veio do lote (desfazer)
-- Idempotente.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('congressos', 'congressos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.congresso_anexos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  tipo text not null check (tipo in ('presenca', 'mocao', 'urna', 'grupo')),
  sessao_id uuid references public.congresso_sessoes(id) on delete cascade,
  mocao_id uuid references public.congresso_mocoes(id) on delete cascade,
  mocao_versao integer check (mocao_versao is null or mocao_versao > 0),
  urna_id uuid references public.congresso_urnas(id) on delete cascade,
  grupo_id uuid references public.congresso_grupos(id) on delete cascade,
  descricao text check (descricao is null or length(descricao) <= 300),
  caminho text not null,
  nome_arquivo text,
  tamanho integer,
  tipo_mime text,
  enviado_por text,
  enviado_por_id uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  retirado_em timestamptz,
  retirado_por text,
  motivo_retirada text,
  constraint congresso_anexos_alvo check (
    (tipo = 'presenca' and sessao_id is not null)
    or (tipo = 'mocao' and mocao_id is not null and mocao_versao is not null)
    or (tipo = 'urna' and urna_id is not null)
    or (tipo = 'grupo' and grupo_id is not null)
  ),
  constraint congresso_anexos_retirada check (retirado_em is null or length(trim(coalesce(motivo_retirada, ''))) > 0)
);
create index if not exists congresso_anexos_congresso on public.congresso_anexos (congresso_id, tipo);

create table if not exists public.congresso_presenca_lotes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  sessao_id uuid not null references public.congresso_sessoes(id) on delete cascade,
  entrada_em timestamptz not null,
  lancadas integer not null default 0,
  ja_presentes integer not null default 0,
  recusadas integer not null default 0,
  anexo_id uuid references public.congresso_anexos(id) on delete set null,
  lancado_por text,
  lancado_por_id uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  desfeito_em timestamptz,
  desfeito_por text
);
create index if not exists congresso_presenca_lotes_sessao on public.congresso_presenca_lotes (congresso_id, sessao_id);

alter table public.congresso_presencas add column if not exists lote_id uuid references public.congresso_presenca_lotes(id) on delete set null;
create index if not exists congresso_presencas_lote on public.congresso_presencas (lote_id) where lote_id is not null;

do $$
declare
  t text;
begin
  foreach t in array array['congresso_anexos', 'congresso_presenca_lotes'] loop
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
    execute format('drop trigger if exists auditoria_registrar on public.%I', t);
    execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;
grant select, insert, update on table public.congresso_anexos, public.congresso_presenca_lotes to authenticated;

comment on table public.congresso_anexos is 'Foto ou PDF da folha em papel do congresso (lista de presença da sessão, folha de assinaturas da moção numa versão, boletim da urna, relatório do grupo), guardada como prova do que foi lançado. A folha de moção mostra o nome de quem assinou (posição política). Só quem opera aquela parte vê; nunca vai ao link pessoal nem a página pública. Retirar exige motivo e não apaga. [lgpd:sensivel_sindical|titulares:participantes de congressos]';
comment on column public.congresso_anexos.caminho is 'Caminho no bucket privado congressos (tenant/congresso/tipo/...). [lgpd:nenhum]';
comment on column public.congresso_anexos.nome_arquivo is 'Nome do arquivo enviado. [lgpd:nenhum]';
comment on column public.congresso_anexos.enviado_por is 'Quem anexou a folha. [lgpd:identificacao]';
comment on column public.congresso_anexos.retirado_por is 'Quem retirou a folha (com o motivo). [lgpd:identificacao]';
comment on column public.congresso_anexos.descricao is 'Descrição livre da folha (ex.: página 2 de 3). [lgpd:nenhum]';
comment on table public.congresso_presenca_lotes is 'Lista de presença em papel lançada de uma vez numa sessão: hora de entrada, quantas presenças entraram, quantas já estavam e quantas foram recusadas, a foto da lista e quem lançou; desfazer apaga só as presenças que o lote criou. [lgpd:identificacao|titulares:usuários do sistema]';
comment on column public.congresso_presenca_lotes.lancado_por is 'Quem lançou a lista. [lgpd:identificacao]';
comment on column public.congresso_presenca_lotes.desfeito_por is 'Quem desfez o lote. [lgpd:identificacao]';
comment on column public.congresso_presencas.lote_id is 'Lista em papel lançada de uma vez que criou esta presença (nulo nas demais). [lgpd:nenhum]';
