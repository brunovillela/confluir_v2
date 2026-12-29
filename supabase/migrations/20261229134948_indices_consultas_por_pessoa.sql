-- Índices para buscas por pessoa e por rodada (medição de 29/12/2026)
--
-- POR QUÊ: o linter do Supabase lista mais de mil chaves estrangeiras sem
-- índice. Indexar todas encareceria cada gravação sem ganho: quase todas estão
-- em tabelas pequenas ou em colunas de autoria ("criado por") que nada filtra.
-- Estas 9 são as que as consultas do sistema de fato filtram, em tabelas de 12
-- a 25 mil linhas, e que liam a tabela inteira para devolver poucas linhas
-- (pg_stat_statements e pg_stat_user_tables, 11 a 29/12/2026).
--
-- COMO: create index if not exists, num bloco só. Parciais (where ... is not
-- null) onde a coluna fica vazia em boa parte das linhas; o filtro por
-- igualdade ou `in` usa o índice do mesmo jeito. Sem CONCURRENTLY, que não roda
-- em transação: com esse porte, cada um leva milésimos de segundo.
-- lock_timeout de 5 s: tabela ocupada faz falhar e desfaz tudo, sem enfileirar
-- a produção.

do $$
begin
  perform set_config('lock_timeout', '5s', true);

  create index if not exists telefones_filiado_idx
    on public.telefones (filiado_id) where filiado_id is not null;
  create index if not exists telefones_usuario_idx
    on public.telefones (usuario_id) where usuario_id is not null;

  create index if not exists emails_filiado_idx
    on public.emails (filiado_id) where filiado_id is not null;
  create index if not exists emails_usuario_idx
    on public.emails (usuario_id) where usuario_id is not null;

  create index if not exists enderecos_filiado_idx
    on public.enderecos (filiado_id) where filiado_id is not null;
  create index if not exists enderecos_usuario_idx
    on public.enderecos (usuario_id) where usuario_id is not null;

  create index if not exists filiacao_prontuario_filiacao_idx
    on public.filiacao_prontuario (filiacao_id);

  create index if not exists voto_online_rodada_idx
    on public.voto_online (rod_assembleia_id);

  create index if not exists ordens_pagamento_beneficiario_usuario_idx
    on public.ordens_pagamento (beneficiario_usuario_id) where beneficiario_usuario_id is not null;
end $$;
