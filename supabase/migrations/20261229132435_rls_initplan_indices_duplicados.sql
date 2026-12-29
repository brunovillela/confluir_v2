-- Desempenho das políticas de RLS + índices repetidos (linter do Supabase, 29/12/2026)
--
-- POR QUÊ:
--  1. auth_rls_initplan: as políticas chamavam auth.jwt() direto, e o Postgres
--     pode recalcular a função a cada linha lida. Dentro de um subselect,
--     `(select auth.jwt())`, ela é calculada uma vez por consulta.
--  2. duplicate_index: dados_bancarios, enderecos e filiacao_convenios tinham
--     dois índices únicos iguais em bubble_id. Ficam os `*_bubble_id_key`
--     (constraints); saem os `ux_*` soltos.
--  3. multiple_permissive_policies: em notificacoes, `own_notifications`
--     comparava com auth.uid(), mas o app lê com um JWT de `sub` aleatório
--     (src/lib/supabase/admin.ts): nunca liberava nada. Fica a
--     tenant_isolation_pai.
--
-- COMO: percorre pg_policies (só o schema public) e troca apenas a chamada, com
-- ALTER POLICY; nome, comando, papéis e condição ficam iguais. O catálogo guarda
-- a forma nova como `( SELECT auth.jwt() AS jwt)`: política que já a tem é
-- pulada, então rodar de novo não faz nada. lock_timeout de 5 s: se alguma
-- tabela estiver ocupada, falha e desfaz tudo, sem enfileirar a produção.

do $$
declare
  r record;
  novo_using text;
  novo_check text;
  restantes int;
begin
  perform set_config('lock_timeout', '5s', true);

  drop policy if exists own_notifications on public.notificacoes;

  for r in
    select tablename, policyname, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and concat_ws(' ', qual, with_check) ~ 'auth\.(jwt|uid|role)\(\)'
       and concat_ws(' ', qual, with_check) !~* 'select\s+auth\.(jwt|uid|role)\(\)'
     order by tablename, policyname
  loop
    novo_using := regexp_replace(r.qual, 'auth\.(jwt|uid|role)\(\)', '(select auth.\1())', 'g');
    novo_check := regexp_replace(r.with_check, 'auth\.(jwt|uid|role)\(\)', '(select auth.\1())', 'g');
    execute format('alter policy %I on public.%I', r.policyname, r.tablename)
      || coalesce(' using (' || novo_using || ')', '')
      || coalesce(' with check (' || novo_check || ')', '');
  end loop;

  -- Nenhuma chamada solta pode sobrar (tira as já embrulhadas e procura o resto).
  select count(*) into restantes
    from pg_policies
   where schemaname = 'public'
     and regexp_replace(concat_ws(' ', qual, with_check),
           'select\s+auth\.(jwt|uid|role)\(\)', '', 'gi') ~ 'auth\.(jwt|uid|role)\(\)';
  if restantes > 0 then
    raise exception 'Ainda há % política(s) com auth.*() fora de subselect.', restantes;
  end if;

  drop index if exists public.ux_dados_bancarios_bubble;
  drop index if exists public.ux_enderecos_bubble;
  drop index if exists public.ux_filiacao_convenios_bubble;
end $$;
