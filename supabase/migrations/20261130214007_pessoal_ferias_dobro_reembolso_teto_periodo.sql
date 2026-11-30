-- Confluir — Pessoal: férias em dobro e teto do reembolso por período (30/11/2026)
--
-- POR QUÊ (auditoria do Pessoal, 30/11/2026):
--   1. O gozo fora do período concessivo era recusado: as férias vencidas não
--      tinham como ser lançadas, e o pagamento em dobro (CLT art. 137) não
--      aparecia em lugar nenhum — nem para a folha.
--   2. O teto do reembolso do ACT valia por pedido: a mesma despesa dividida
--      em dois pedidos reembolsava mais que num pedido só.
--
-- COMO:
--   pessoal_ferias_gozo.dias_em_dobro ........ dias do gozo depois do fim do
--                                              período concessivo (a gestão
--                                              lança com confirmação); vai ao
--                                              movimento da folha
--   pessoal_reembolsos_act_tipos.teto_periodo  pedido (como era), mes ou ano:
--                                              o teto vale para a soma dos
--                                              aprovados do funcionário no
--                                              tipo e no período
-- Idempotente.

alter table public.pessoal_ferias_gozo add column if not exists dias_em_dobro smallint;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pessoal_ferias_gozo_dias_em_dobro_check') then
    alter table public.pessoal_ferias_gozo add constraint pessoal_ferias_gozo_dias_em_dobro_check check (dias_em_dobro is null or dias_em_dobro >= 0);
  end if;
end $$;

alter table public.pessoal_reembolsos_act_tipos add column if not exists teto_periodo text not null default 'pedido';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pessoal_reembolsos_act_tipos_teto_periodo_check') then
    alter table public.pessoal_reembolsos_act_tipos add constraint pessoal_reembolsos_act_tipos_teto_periodo_check check (teto_periodo in ('pedido', 'mes', 'ano'));
  end if;
end $$;

comment on column public.pessoal_ferias_gozo.dias_em_dobro is 'Dias do gozo depois do fim do período concessivo: pagos em dobro (CLT art. 137). Nulo ou 0 = dentro do prazo. [lgpd:trabalhista]';
comment on column public.pessoal_reembolsos_act_tipos.teto_periodo is 'A que o teto (valor_limite) se aplica: pedido (cada pedido), mes ou ano (a soma dos aprovados do funcionário no tipo, pelo mês ou ano da despesa).';
