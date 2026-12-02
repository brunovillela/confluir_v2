-- PONTO: TERCEIRA REGRA DAS HORAS NEGATIVAS (02/12/2026)
--
-- POR QUÊ: no Sindipetro-NF a falta desconta da faixa 1; zerada a faixa 1,
-- consome as horas positivas da faixa 2 (fim de semana/dia não útil) até
-- zerá-la; o que ainda sobrar volta negativo para a faixa 1. A faixa 2 nunca
-- fica negativa no espelho. As duas regras que já existiam ficam como estão.
--
-- COMO: amplia o check de he_negativas com 'faixa2_ate_zerar' e atualiza o
-- comentário. Idempotente.

alter table public.pessoal_folha_config drop constraint if exists pessoal_folha_config_he_negativas_check;
alter table public.pessoal_folha_config add constraint pessoal_folha_config_he_negativas_check
  check (he_negativas in ('faixa1', 'faixa1_depois_faixa2', 'faixa2_ate_zerar'));

comment on column public.pessoal_folha_config.he_negativas is 'Apuração do ponto: horas negativas descontam só da faixa 1 (faixa1, pode ficar negativa); da faixa 1 até zerar e o resto da faixa 2 (faixa1_depois_faixa2, a faixa 2 pode ficar negativa); ou da faixa 1 até zerar, depois da faixa 2 até zerar e o resto negativo na faixa 1 (faixa2_ate_zerar).';
