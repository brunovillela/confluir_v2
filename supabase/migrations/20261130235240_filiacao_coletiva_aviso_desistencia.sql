-- Confluir — Filiação coletiva: o e-mail com o caminho da desistência (30/11/2026)
--
-- POR QUÊ (revisão do módulo Filiação, item 28): o portal mandava o
-- trabalhador da filiação coletiva usar "o link de desistência do e-mail",
-- mas esse e-mail nunca era enviado — o link só existia para a gestão copiar.
-- O prazo legal de desistência corria sem o trabalhador saber como sair.
--
-- COMO: ao aplicar o lote, cada pessoa que entrou "Em processo de filiação
-- coletiva" recebe o e-mail com o link de desistência e o prazo
-- (lib/db/desistencia-coletiva.ts). filiacao_coletiva_itens.aviso_desistencia_em
-- guarda quando o e-mail saiu: a tela do lote mostra quem recebeu e o botão
-- "Enviar aos que faltam" não repete. Idempotente.

alter table public.filiacao_coletiva_itens
  add column if not exists aviso_desistencia_em timestamptz;

comment on column public.filiacao_coletiva_itens.aviso_desistencia_em is
  'Quando saiu o e-mail com o link e o prazo de desistência para esta pessoa (null = ainda não saiu: sem e-mail, falha no envio ou lote anterior a 30/11/2026). [lgpd:nenhum]';
