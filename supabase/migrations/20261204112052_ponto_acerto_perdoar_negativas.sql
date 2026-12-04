-- Ponto: o acerto do banco pode perdoar as horas negativas zeradas.
--
-- POR QUÊ: até aqui o saldo negativo zerado num acerto era sempre descontado
-- em folha. Para o zeramento de 31/12/2026 a entidade precisa poder escolher
-- entre descontar e perdoar (abonar) o que cada um ficou devendo. O positivo
-- continua seguindo o motivo (pago, compensado, vencido…).
--
-- COMO:
--  • pessoal_ponto_acertos.negativas: 'descontar' (padrão, o comportamento de
--    antes) ou 'perdoar'. Os acertos já lançados ficam como 'descontar'.
--  Idempotente.

alter table public.pessoal_ponto_acertos
  add column if not exists negativas text not null default 'descontar';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pessoal_ponto_acertos_negativas_check') then
    alter table public.pessoal_ponto_acertos
      add constraint pessoal_ponto_acertos_negativas_check check (negativas in ('descontar', 'perdoar'));
  end if;
end $$;

comment on column public.pessoal_ponto_acertos.negativas is 'O que acontece com o saldo NEGATIVO zerado no acerto: descontar em folha (padrão) ou perdoar (abonar, nada a lançar). [lgpd:trabalhista]';
