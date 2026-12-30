-- Jurídico: painel político (alcance e data do resultado dos processos)
--
-- POR QUÊ
--   O painel soma o que o sindicato conquistou na Justiça por período e por
--   empregador. O processo já guarda o valor obtido, mas não quando ele saiu,
--   nem quantas pessoas uma ação coletiva alcança: os filiados ligados ao
--   processo são só os que alguém incluiu um a um.
--
-- COMO
--   Duas colunas opcionais em juridico_processos. Nenhum registro muda.
--   Idempotente.

alter table public.juridico_processos
  add column if not exists trabalhadores_alcancados integer,
  add column if not exists data_resultado date;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'juridico_processos_alcancados_check'
                   and conrelid = 'public.juridico_processos'::regclass) then
    alter table public.juridico_processos
      add constraint juridico_processos_alcancados_check check (trabalhadores_alcancados > 0);
  end if;
end $$;

comment on column public.juridico_processos.trabalhadores_alcancados is
  'Quantos trabalhadores a ação alcança, informado pela equipe. Vazio: o painel usa a quantidade de filiados ligados.';
comment on column public.juridico_processos.data_resultado is
  'Data do acordo ou da decisão que deu o valor obtido. O painel político soma o valor pelo período desta data.';
