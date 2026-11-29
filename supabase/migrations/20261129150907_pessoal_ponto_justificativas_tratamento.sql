-- Confluir — Pessoal: a decisão da justificativa trata o dia (29/11/2026)
--
-- POR QUÊ (ondas da operação do ponto, Onda C): até a Onda B, aprovar uma
-- justificativa só registrava a resposta. Agora o funcionário pode propor os
-- horários certos do dia (a batida que esqueceu) e quem decide, ao aprovar,
-- corrige as marcações ou abona o dia sem batidas (atestado). A correção vira
-- um ajuste rastreado nas marcações (a original fica no histórico) e as
-- horas do mês são recalculadas. Recusar não apaga hora trabalhada.
--
-- COMO (src/lib/ponto-ocorrencias.ts → tratamentoDoDia; src/lib/db/ponto-justificativas.ts):
--   pessoal_ponto_justificativas.marcacoes_propostas ... os horários que o
--                                    funcionário propôs (HH:MM, em pares)
--   pessoal_ponto_justificativas.tratamento ........... o que a aprovação
--                                    fez: {tipo: correcao|abono, marcacoes,
--                                    ocorrencia, recalculado}
-- Idempotente.

alter table public.pessoal_ponto_justificativas add column if not exists marcacoes_propostas jsonb;
alter table public.pessoal_ponto_justificativas add column if not exists tratamento jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pessoal_ponto_justificativas_propostas_check') then
    alter table public.pessoal_ponto_justificativas
      add constraint pessoal_ponto_justificativas_propostas_check check (marcacoes_propostas is null or jsonb_typeof(marcacoes_propostas) = 'array');
  end if;
end $$;

comment on column public.pessoal_ponto_justificativas.marcacoes_propostas is 'Horários do dia propostos pelo funcionário (HH:MM, entrada e saída em pares). [lgpd:trabalhista]';
comment on column public.pessoal_ponto_justificativas.tratamento is 'O que a aprovação fez no dia: {tipo: correcao|abono, marcacoes, ocorrencia, recalculado}. [lgpd:trabalhista]';
