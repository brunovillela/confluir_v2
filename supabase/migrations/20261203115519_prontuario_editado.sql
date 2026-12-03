-- Prontuário do filiado: quem editou o apontamento e quando.
--
-- POR QUÊ: o apontamento escrito à mão pode ser editado, mas a linha do tempo
-- só mostrava o autor original. Quem lia não sabia que o texto tinha mudado
-- nem quem mudou (manual de 01/12/2026, item "editado por X em DD/MM").
-- modified_at não serve: o sistema antigo e outras rotinas também o gravam.
--
-- COMO:
--  • filiacao_prontuario.editado_em e editado_por, gravados só pela edição
--    do apontamento no painel. Nulos nos que nunca foram editados.
--  Idempotente.

alter table public.filiacao_prontuario
  add column if not exists editado_em timestamptz,
  add column if not exists editado_por uuid references public.usuarios(id) on delete set null;

comment on column public.filiacao_prontuario.editado_em is 'Última edição do apontamento pelo painel (nulo se nunca editado).';
comment on column public.filiacao_prontuario.editado_por is 'Quem fez a última edição do apontamento. [lgpd:identificacao]';
