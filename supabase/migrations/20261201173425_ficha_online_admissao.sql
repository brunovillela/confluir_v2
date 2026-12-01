-- Ficha de filiação online: a data de admissão na empresa. O passo "Seu
-- trabalho" pedia empresa, matrícula, cargo e lotação, mas não a admissão; na
-- aprovação ela vai para o vínculo (filiacao_vinculos.data_entrada_admissao).
alter table public.filiacao_solicitacoes add column if not exists admissao date;

comment on column public.filiacao_solicitacoes.admissao is 'Data de admissão na empresa informada na ficha online. [lgpd:trabalhista]';
