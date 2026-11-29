-- Confluir — Pessoal: o AFD original guardado no banco (29/11/2026)
--
-- POR QUÊ: a onda do AFD (20261129153817) guardaria o arquivo original no
-- bucket "pessoal", mas o bucket só aceita PDF e imagem (20261115012846) — e
-- abrir para texto qualquer não é desejável. O AFD é pequeno (dezenas de KB
-- por relógio e mês) e precisa ficar imutável junto com o hash: vai numa
-- coluna da própria tabela.
--
-- COMO: pessoal_ponto_afd_arquivos.conteudo (texto do arquivo, como veio).
-- Idempotente.

alter table public.pessoal_ponto_afd_arquivos add column if not exists conteudo text;

comment on column public.pessoal_ponto_afd_arquivos.conteudo is 'O AFD original, como veio do relógio (texto; o hash confere). [lgpd:trabalhista]';
