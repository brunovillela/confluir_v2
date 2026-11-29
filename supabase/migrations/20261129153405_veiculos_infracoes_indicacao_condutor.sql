-- Confluir — Veículos: prazo de indicação do condutor da multa (29/11/2026)
--
-- POR QUÊ: a notificação de autuação chega em nome do proprietário (o
-- sindicato, ou a locadora que repassa). Há uma data limite para indicar ao
-- órgão o condutor que dirigia; perdida, a multa fica com a entidade e, sendo
-- pessoa jurídica, vem a multa por não indicação (NIC) — multiplicada. O
-- sistema registrava a infração e o infrator, mas não o prazo nem se a
-- indicação foi feita.
--
-- COMO:
-- - `indicacao_prazo`: a data limite impressa na notificação de autuação.
-- - `indicacao_situacao`: pendente | indicado | nao_se_aplica (condutor já
--   identificado na abordagem, infração do proprietário). Nulo = infração
--   antiga, sem acompanhamento (o legado do Bubble).
-- - `indicacao_em` / `indicacao_por_id`: quando e quem registrou a indicação.
--   O documento protocolado continua em `identificacao_real_infrator` (a
--   coluna que já guardava esse arquivo no legado).
-- Idempotente.

alter table public.veiculos_infracoes
  add column if not exists indicacao_prazo date,
  add column if not exists indicacao_situacao text,
  add column if not exists indicacao_em date,
  add column if not exists indicacao_por_id uuid references public.usuarios(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'veiculos_infracoes_indicacao_situacao_check'
  ) then
    alter table public.veiculos_infracoes
      add constraint veiculos_infracoes_indicacao_situacao_check
      check (indicacao_situacao is null or indicacao_situacao in ('pendente', 'indicado', 'nao_se_aplica'));
  end if;
end $$;

create index if not exists idx_veiculos_infracoes_indicacao_pendente
  on public.veiculos_infracoes (indicacao_prazo)
  where indicacao_situacao = 'pendente';

comment on column public.veiculos_infracoes.indicacao_prazo is 'Data limite para indicar o condutor ao órgão autuador (impressa na notificação de autuação). [lgpd:nenhum]';
comment on column public.veiculos_infracoes.indicacao_situacao is 'Indicação do condutor ao órgão: pendente, indicado ou nao_se_aplica; nulo = infração antiga sem acompanhamento. [lgpd:nenhum]';
comment on column public.veiculos_infracoes.indicacao_em is 'Data em que a indicação do condutor foi feita ao órgão. [lgpd:nenhum]';
comment on column public.veiculos_infracoes.indicacao_por_id is 'Quem registrou a indicação do condutor (ou que ela não se aplica). [lgpd:identificacao]';
