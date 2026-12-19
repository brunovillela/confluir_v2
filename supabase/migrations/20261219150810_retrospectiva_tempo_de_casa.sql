-- Confluir — Retrospectiva: tempo de casa nos cards (19/12/2026)
--
-- POR QUÊ: a regra da Retrospectiva foi revista para que ninguém receba
-- cards sem nada seu. Entrou um card de tempo de casa (anos completados no
-- ano, calculados da admissão do vínculo de trabalho ativo). O resumo
-- guarda só o número de anos, nunca a data. O comentário da coluna passa a
-- citar esse conteúdo, para o dicionário de dados e o ROPA ficarem exatos.
--
-- COMO: só `comment on` (idempotente; nada muda na estrutura nem no RLS).

comment on column public.retrospectiva_resumos.cards is
  'Conteúdo dos cards: tempo de casa (anos, sem a data de admissão), números da entidade, métricas pessoais, curiosidades (mês, primeiro dia, módulo), marco e perfil. [lgpd:trabalhista]';
