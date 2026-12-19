-- Confluir — verificar filiação por lista (19/12/2026)
--
-- POR QUÊ: a equipe recebe listas de pessoas (presença em assembleia,
-- relação de uma empresa, inscritos num evento, convidados) em PDF, foto,
-- planilha, CSV ou Word e precisa saber quem é filiado. A IA lê o arquivo e o
-- sistema confere cada linha contra os cadastros (CPF, matrícula, nome e
-- nascimento). A leitura de uma lista grande leva minutos: roda depois da
-- resposta e a tela acompanha; o resultado fica guardado para voltar a ele.
--
-- COMO:
--  1. `filiacao_verificacoes_lista`: uma verificação. Nasce 'lendo' (com o
--     caminho do arquivo e o progresso), vira 'pronta' (com o resultado linha
--     a linha) ou 'erro'. O arquivo é apagado ao fim da leitura; a
--     verificação pode ser apagada pela equipe.
--  2. O bucket `listas-trabalhadores` passa a aceitar documentos de texto:
--     Word (.docx e .doc), OpenDocument (.odt) e RTF.
-- Idempotente.

create table if not exists public.filiacao_verificacoes_lista (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  arquivo_nome text not null,
  arquivo_caminho text,
  situacao text not null default 'lendo' check (situacao in ('lendo', 'pronta', 'erro')),
  progresso jsonb,
  erro text,
  linhas jsonb not null default '[]',
  avisos jsonb not null default '[]',
  criado_por uuid,
  criado_por_nome text,
  created_at timestamptz not null default now(),
  concluida_em timestamptz
);

create index if not exists filiacao_verificacoes_lista_emp_idx
  on public.filiacao_verificacoes_lista (emp_proprietaria_id, created_at desc);

alter table public.filiacao_verificacoes_lista enable row level security;
drop policy if exists tenant_isolation on public.filiacao_verificacoes_lista;
create policy tenant_isolation on public.filiacao_verificacoes_lista to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid)
  with check (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);
drop trigger if exists set_emp_from_jwt on public.filiacao_verificacoes_lista;
create trigger set_emp_from_jwt before insert on public.filiacao_verificacoes_lista
  for each row execute function public.set_emp_from_jwt();
revoke all on table public.filiacao_verificacoes_lista from public, anon;
grant select, insert, update, delete on table public.filiacao_verificacoes_lista to authenticated;
grant all on table public.filiacao_verificacoes_lista to service_role;

comment on table public.filiacao_verificacoes_lista is 'Verificação de filiação por lista: um arquivo de pessoas (lido por IA) conferido linha a linha contra os cadastros. [lgpd:identificacao|titulares:filiados,terceiros]';
comment on column public.filiacao_verificacoes_lista.arquivo_nome is 'Nome do arquivo enviado (o arquivo em si é apagado ao fim da leitura). [lgpd:nenhum]';
comment on column public.filiacao_verificacoes_lista.arquivo_caminho is 'Caminho do arquivo no bucket listas-trabalhadores enquanto é lido; volta a null quando o arquivo é apagado. [lgpd:nenhum]';
comment on column public.filiacao_verificacoes_lista.situacao is 'lendo, pronta ou erro. [lgpd:nenhum]';
comment on column public.filiacao_verificacoes_lista.progresso is 'Trechos lidos / total durante a leitura. [lgpd:nenhum]';
comment on column public.filiacao_verificacoes_lista.erro is 'Mensagem da falha de leitura. [lgpd:nenhum]';
comment on column public.filiacao_verificacoes_lista.linhas is 'Resultado linha a linha: nome, CPF, matrícula e nascimento lidos e o cadastro achado (ou não). [lgpd:identificacao]';
comment on column public.filiacao_verificacoes_lista.avisos is 'Avisos da leitura (ex.: trecho em que a IA leu menos linhas que o arquivo tem). [lgpd:nenhum]';
comment on column public.filiacao_verificacoes_lista.criado_por_nome is 'Quem enviou a lista. [lgpd:identificacao]';

update storage.buckets
   set allowed_mime_types = array[
     'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
     'application/vnd.ms-excel',
     'application/vnd.oasis.opendocument.spreadsheet',
     'text/csv',
     'text/plain',
     'application/pdf',
     'image/jpeg',
     'image/png',
     'image/webp',
     'image/gif',
     'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
     'application/msword',
     'application/vnd.oasis.opendocument.text',
     'application/rtf',
     'text/rtf'
   ]
 where id = 'listas-trabalhadores';
