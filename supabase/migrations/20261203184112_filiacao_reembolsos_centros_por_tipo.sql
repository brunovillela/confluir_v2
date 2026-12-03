-- Reembolsos a filiados: centro de custo sugerido por tipo.
--
-- POR QUÊ: o reembolso sem projeto ia para um único centro fixo da
-- configuração, mas o histórico mostra uns 40 centros diferentes (só
-- "despesa em atividade sindical" passou por Aposentados, Seminários,
-- Deslocamento de diretores, Campanha…). Decisão do usuário em 03/12/2026:
-- quem lança escolhe o centro (obrigatório sem projeto; com projeto, o do
-- projeto, travado), e a configuração guarda um centro SUGERIDO por tipo, que
-- já vem marcado no formulário.
--
-- COMO: coluna jsonb { "<tipo>": "<centro_custo_id>" } em
-- filiacao_reembolsos_config. O centro_custo_id que já existe passa a ser a
-- sugestão dos tipos sem centro próprio. Idempotente.

alter table public.filiacao_reembolsos_config
  add column if not exists centros_por_tipo jsonb not null default '{}'::jsonb;

comment on column public.filiacao_reembolsos_config.centros_por_tipo is
  'Centro de custo sugerido por tipo de reembolso: { "<tipo>": "<centro_custo_id>" }. Sem entrada, vale centro_custo_id. Só sugestão: quem lança escolhe. [lgpd:nenhum]';
