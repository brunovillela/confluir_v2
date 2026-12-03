-- Ponto: o histórico das horas também registra o contracheque e o relatório.
--
-- POR QUÊ: o histórico das horas (01/12/2026) guardava o recálculo, a
-- cascata, as horas digitadas, o AFD e a justificativa. Dois caminhos ainda
-- mudavam as horas sem rastro: gravar as horas pagas lidas do contracheque e
-- aplicar o relatório de ponto importado em PDF.
--
-- COMO:
--  • A checagem de origem aceita 'contracheque' e 'relatorio'.
--  Idempotente.

alter table public.pessoal_ponto_horas_historico
  drop constraint if exists pessoal_ponto_horas_historico_origem_check;
alter table public.pessoal_ponto_horas_historico
  add constraint pessoal_ponto_horas_historico_origem_check
  check (origem in ('recalculo', 'cascata', 'edicao', 'afd', 'justificativa', 'contracheque', 'relatorio'));

comment on column public.pessoal_ponto_horas_historico.origem is 'recalculo (pelas marcações, a pedido), cascata (saldo refeito por mudança numa remessa anterior), edicao (horas digitadas), afd (aplicar o AFD), justificativa (aprovação que corrigiu o dia), contracheque (horas pagas lidas do contracheque) ou relatorio (relatório de ponto importado).';
