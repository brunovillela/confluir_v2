-- Hospedagem: faturar a demanda garantida (03/12/2026).
--
-- POR QUÊ: as reservas garantidas não viram "reservas (serviços)", então a
-- Nova fatura do hotel ficava vazia e a ordem era lançada à mão no
-- Financeiro. Decisão de 03/12: o hotel fatura o mês pelas alocações, e o que
-- entra na conta é configurável por hotel (o padrão é pagar todos os quartos
-- dedicados de cada noite, ocupados ou não).
--
-- COMO:
--  - hospedagem_hotel.cobranca_garantida: 'dedicados' (todos os quartos
--    dedicados da noite, pela tarifa do quarto cheio), 'reservados' (quarto
--    com reserva naquela noite, pela tarifa da quantidade de hóspedes) ou
--    'usados' (quarto com hóspede com presença registrada, pela tarifa da
--    quantidade de presentes).
--  - hospedagem_fatura.garantida_mes / garantida_valor / garantida_detalhe:
--    a fatura de um mês da demanda garantida, com o valor e as linhas
--    (noite, quartos, valor) calculados na emissão. O painel recusa uma
--    segunda fatura do mesmo mês enquanto a ordem da primeira não estiver
--    cancelada.

alter table public.hospedagem_hotel
  add column if not exists cobranca_garantida text not null default 'dedicados';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'hospedagem_hotel_cobranca_garantida_check'
  ) then
    alter table public.hospedagem_hotel
      add constraint hospedagem_hotel_cobranca_garantida_check
      check (cobranca_garantida in ('dedicados', 'reservados', 'usados'));
  end if;
end $$;

alter table public.hospedagem_fatura
  add column if not exists garantida_mes date,
  add column if not exists garantida_valor numeric(12, 2),
  add column if not exists garantida_detalhe jsonb;

create index if not exists hospedagem_fatura_garantida_mes_idx
  on public.hospedagem_fatura (hotel_id, garantida_mes)
  where garantida_mes is not null;

comment on column public.hospedagem_hotel.cobranca_garantida is 'Demanda garantida: o que a fatura do mês cobra. dedicados = todos os quartos dedicados de cada noite pela tarifa do quarto cheio; reservados = quartos com reserva na noite, pela tarifa da quantidade de hóspedes; usados = quartos com hóspede com presença registrada, pela tarifa da quantidade de presentes. [lgpd:nenhum]';
comment on column public.hospedagem_fatura.garantida_mes is 'Primeiro dia do mês faturado pela demanda garantida; vazio na fatura de reservas (pagamento por uso). [lgpd:nenhum]';
comment on column public.hospedagem_fatura.garantida_valor is 'Valor da fatura da demanda garantida, calculado na emissão. [lgpd:nenhum]';
comment on column public.hospedagem_fatura.garantida_detalhe is 'Linhas do cálculo da fatura da demanda garantida: regra usada e, por noite, quartos cobrados, hóspedes e valor. Sem nomes. [lgpd:nenhum]';
