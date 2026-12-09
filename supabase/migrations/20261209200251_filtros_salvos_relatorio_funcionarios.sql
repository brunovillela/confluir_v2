-- Modelos salvos do relatório de funcionários (09/12/2026).
--
-- POR QUÊ: o relatório de funcionários (Pessoal → Funcionários → Relatório)
-- ganha "modelos salvos": um recorte (filtros, colunas e ordem) guardado com
-- nome para abrir com um clique, só para a pessoa ou para a equipe. É o mesmo
-- mecanismo dos atalhos de Tarefas e Demandas, então reaproveita a tabela
-- demandas_filtros_salvos em vez de criar outra. Duas travas impediam:
-- a lista fixa de páginas aceitas e o teto de 500 caracteres da consulta (a
-- lista de colunas do relatório, com até 30 chaves, passa disso).
--
-- COMO: recria a checagem de página incluindo 'funcionarios_relatorio' e
-- sobe o teto da consulta para 1.000 caracteres. A consulta do relatório não
-- guarda a busca livre (só filtros de lista, datas, idade, ordem e colunas),
-- então continua sem dado pessoal. Idempotente.

alter table public.demandas_filtros_salvos
  drop constraint if exists demandas_filtros_salvos_pagina_check;
alter table public.demandas_filtros_salvos
  add constraint demandas_filtros_salvos_pagina_check
  check (pagina in ('tarefas', 'demandas', 'funcionarios_relatorio'));

alter table public.demandas_filtros_salvos
  drop constraint if exists demandas_filtros_salvos_consulta_check;
alter table public.demandas_filtros_salvos
  add constraint demandas_filtros_salvos_consulta_check
  check (char_length(consulta) <= 1000);

comment on table public.demandas_filtros_salvos is 'Atalhos de filtro salvos com nome, da pessoa ou compartilhados com a equipe: Tarefas, Demandas e o relatório de funcionários (pagina). [lgpd:identificacao|titulares:funcionarios,diretores]';
comment on column public.demandas_filtros_salvos.consulta is 'A consulta da página (parâmetros da URL, como responsavel=… e status=…), sem texto livre além da busca; no relatório de funcionários, sem a busca. [lgpd:nenhum]';
