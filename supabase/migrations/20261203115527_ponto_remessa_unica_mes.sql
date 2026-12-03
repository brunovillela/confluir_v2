-- Ponto: uma remessa por mês e ano em cada entidade.
--
-- POR QUÊ: a tela já recusava criar a segunda remessa do mesmo mês, mas só
-- conferia antes de gravar: dois cliques ao mesmo tempo (ou outro caminho
-- de gravação) ainda criavam a duplicada, e a duplicada parte o saldo do
-- banco de horas em duas. Em 03/12/2026 não há nenhuma duplicada (39
-- remessas).
--
-- COMO:
--  • Índice único em (emp_proprietaria_id, mes_referencia_os,
--    ano_referencia_os). A tela traduz a recusa (23505) em "Já existe a
--    remessa de <mês>/<ano>".
--  Idempotente.

create unique index if not exists pessoal_registro_ponto_remessas_mes_unico
  on public.pessoal_registro_ponto_remessas (emp_proprietaria_id, mes_referencia_os, ano_referencia_os);
