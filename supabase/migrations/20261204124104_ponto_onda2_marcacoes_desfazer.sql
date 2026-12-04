-- Ponto, Onda 2 da varredura de 04/12/2026: trava das marcações, registro
-- único por remessa, PDF repetido, leitura em duas abas, desfazer a
-- aplicação e o período do AFD 671.
--
-- POR QUÊ:
--  • Marcações gravadas por cima: um ajuste do gestor feito durante um
--    "Aplicar AFD" (ou a leitura do espelho pela IA) se perdia.
--  • Dois cliques ou duas abas criavam dois registros do mesmo funcionário na
--    mesma remessa; a cascata ficava com um só.
--  • O mesmo PDF de relatório podia ser importado de novo (a IA lia tudo outra
--    vez) e a leitura em lote, em duas abas, lia o mesmo item duas vezes.
--  • Não havia como desfazer a aplicação de um AFD ou de um relatório em PDF.
--  • O AFD no layout 671 entrava sem período (as datas do cabeçalho não eram
--    lidas) e só servia à remessa em que entrou.
--
-- COMO:
--  • pessoal_registro_ponto.marcacoes_versao: o gatilho soma 1 a cada mudança
--    das marcações; quem grava confere a versão que leu (trava otimista).
--  • Índice único (remessa_id, funcionario_id) para os registros criados pelo
--    sistema (bubble_id nulo): os 15 repetidos de 2023–2025 vieram do Bubble.
--  • pessoal_registro_ponto.desfazer: o estado anterior à última aplicação
--    (AFD ou relatório), para desfazê-la enquanto nada mudou depois.
--  • pessoal_ponto_importacoes.hash: o mesmo PDF na mesma remessa reabre a
--    importação que já existe.
--  • pessoal_ponto_importacao_itens.lendo_desde: o item em leitura fica reservado
--    (por 10 minutos, se a leitura cair no meio).
--  • Período dos arquivos 671 já importados: o do cabeçalho; sem ele, a
--    primeira e a última batida.
--  Idempotente.

alter table public.pessoal_registro_ponto
  add column if not exists marcacoes_versao integer not null default 0,
  add column if not exists desfazer jsonb;

comment on column public.pessoal_registro_ponto.marcacoes_versao is 'Versão das marcações: o gatilho soma 1 a cada mudança; quem grava confere a versão lida (trava otimista). [lgpd:nenhum]';
comment on column public.pessoal_registro_ponto.desfazer is 'Estado do registro antes da última aplicação do AFD ou do relatório em PDF (marcações, horas e saldos), para desfazê-la enquanto nada mudou depois. [lgpd:trabalhista]';

create or replace function public.pessoal_registro_ponto_versao_marcacoes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.marcacoes is distinct from old.marcacoes then
    new.marcacoes_versao := old.marcacoes_versao + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists pessoal_registro_ponto_versao_marcacoes on public.pessoal_registro_ponto;
create trigger pessoal_registro_ponto_versao_marcacoes
  before update of marcacoes on public.pessoal_registro_ponto
  for each row execute function public.pessoal_registro_ponto_versao_marcacoes();

create unique index if not exists pessoal_registro_ponto_remessa_funcionario_uk
  on public.pessoal_registro_ponto (remessa_id, funcionario_id)
  where bubble_id is null;

alter table public.pessoal_ponto_importacoes
  add column if not exists hash text;
comment on column public.pessoal_ponto_importacoes.hash is 'SHA-256 do PDF enviado: o mesmo arquivo na mesma remessa reabre a importação que já existe. [lgpd:nenhum]';
create index if not exists pessoal_ponto_importacoes_hash_ix
  on public.pessoal_ponto_importacoes (emp_proprietaria_id, remessa_id, hash)
  where hash is not null;

alter table public.pessoal_ponto_importacao_itens
  add column if not exists lendo_desde timestamptz;
comment on column public.pessoal_ponto_importacao_itens.lendo_desde is 'Quando a leitura pela IA começou: o item fica reservado para não ser lido duas vezes (duas abas). [lgpd:nenhum]';

-- Período dos AFD 671 já importados (o cabeçalho tem as datas; sem elas, as batidas).
update public.pessoal_ponto_afd_arquivos a
   set periodo_inicio = coalesce(
         (regexp_match(split_part(a.conteudo, E'\n', 1), '[0-9]{17}([0-9]{4}-[0-9]{2}-[0-9]{2})[0-9]{4}-[0-9]{2}-[0-9]{2}[0-9]{4}-[0-9]{2}-[0-9]{2}T'))[1]::date,
         (select min(b.data) from public.pessoal_ponto_batidas b where b.arquivo_id = a.id)),
       periodo_fim = coalesce(
         (regexp_match(split_part(a.conteudo, E'\n', 1), '[0-9]{17}[0-9]{4}-[0-9]{2}-[0-9]{2}([0-9]{4}-[0-9]{2}-[0-9]{2})[0-9]{4}-[0-9]{2}-[0-9]{2}T'))[1]::date,
         (select max(b.data) from public.pessoal_ponto_batidas b where b.arquivo_id = a.id))
 where a.layout = '671'
   and (a.periodo_inicio is null or a.periodo_fim is null);
