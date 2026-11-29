-- Confluir — Veículos: vencimento do licenciamento e do IPVA (29/11/2026)
--
-- POR QUÊ: o seguro do carro tem vencimento e alerta; o licenciamento anual
-- (CRLV) e o IPVA, não. São as obrigações que mais pegam frota pequena de
-- surpresa: carro com licenciamento vencido é retido na blitz, e o IPVA em
-- atraso vira multa e juros e trava o licenciamento.
--
-- COMO: duas datas no cadastro do veículo, como `seguro_vencimento`:
-- - `licenciamento_vencimento`: prazo do licenciamento do ano (pelo calendário
--   do DETRAN, conforme o final da placa).
-- - `ipva_vencimento`: vencimento do IPVA (cota única ou a próxima parcela).
-- Pago, a gestão informa a data do ano seguinte. Carro de locação fica de fora
-- dos alertas: quem paga é a locadora. Idempotente.

alter table public.veiculos
  add column if not exists licenciamento_vencimento date,
  add column if not exists ipva_vencimento date;

comment on column public.veiculos.licenciamento_vencimento is 'Prazo do licenciamento anual (CRLV) do veículo, pelo calendário do DETRAN. [lgpd:nenhum]';
comment on column public.veiculos.ipva_vencimento is 'Vencimento do IPVA do veículo (cota única ou a próxima parcela). [lgpd:nenhum]';
