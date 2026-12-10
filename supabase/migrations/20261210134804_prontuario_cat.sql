-- Confluir — Prontuário: nota da CAT ligada à própria CAT (10/12/2026)
--
-- POR QUÊ: a CAT passou a se ligar ao filiado (CPF ou nome + nascimento) e
-- vai para o prontuário dele. A nota precisa saber de qual CAT veio: quando
-- uma CAT ligada por engano é desvinculada, a nota sai do prontuário da
-- pessoa errada; e gravar de novo não duplica. É o mesmo arranjo de
-- homologacao_id e hospedagem_id.
--
-- COMO: coluna saude_cat_id → saude_cat (apagar a CAT apaga a nota, que
-- não tem sentido sem ela) e índice único parcial: uma nota por CAT.
-- Idempotente.

alter table public.filiacao_prontuario
  add column if not exists saude_cat_id uuid references public.saude_cat(id) on delete cascade;

create unique index if not exists filiacao_prontuario_saude_cat_unica
  on public.filiacao_prontuario (saude_cat_id)
  where saude_cat_id is not null;

comment on column public.filiacao_prontuario.saude_cat_id is
  'CAT (comunicação de acidente de trabalho) que originou a nota automática; uma nota por CAT. [lgpd:sensivel_saude]';
