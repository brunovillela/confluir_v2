-- Confluir — Custeio institucional: fim do cadastro próprio de convidados
--
-- POR QUÊ: desde 21/12/2026 o convidado externo do custeio sai do cadastro de
-- fornecedores (pessoa física, com contatos e contas). O cadastro próprio
-- (institucional_custeio_convidados) e o vínculo institucional_custeios.
-- convidado_id ficaram sem uso: produção nunca teve convidado, e o único da
-- demo passou ao cadastro de fornecedores. O código que gravava convidado_id
-- saiu antes desta migração (bff08e83).
--
-- COMO:
--  1. Trava: se ainda houver convidado no cadastro antigo ou custeio ligado a
--     um, para sem apagar nada.
--  2. Tira a chave estrangeira e a coluna convidado_id dos custeios.
--  3. Apaga a tabela (sem CASCADE: dependência esquecida faz falhar, não sumir).
-- Idempotente.

do $$
begin
  if to_regclass('public.institucional_custeio_convidados') is not null then
    if exists (select 1 from public.institucional_custeio_convidados) then
      raise exception 'Ainda há convidados no cadastro antigo: passe-os ao cadastro de fornecedores antes.';
    end if;
  end if;
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'institucional_custeios' and column_name = 'convidado_id'
  ) then
    if exists (select 1 from public.institucional_custeios where convidado_id is not null) then
      raise exception 'Ainda há custeios ligados ao cadastro antigo de convidados.';
    end if;
  end if;
end $$;

alter table public.institucional_custeios
  drop constraint if exists institucional_custeios_convidado_id_fkey;
alter table public.institucional_custeios
  drop column if exists convidado_id;

drop table if exists public.institucional_custeio_convidados;
