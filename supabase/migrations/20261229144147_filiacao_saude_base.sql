-- Dados da Saúde dos cadastros numa leitura só (29/12/2026)
--
-- POR QUÊ: cadastrosPendentes (src/lib/db/filiacao-cadastros-pendentes.ts) lia,
-- em páginas de 1.000 uma atrás da outra, os filiados ativos, TODOS os vínculos
-- e a identidade de TODOS os cadastros: 54 páginas, 16 MB e 3,5 s a cada cache
-- vencido, com 1,3 s de banco. Cada página refazia a varredura do começo.
--
-- COMO: um json só, com três listas:
--   cadastros   filiados ativos, não excluídos nem anonimizados, por id;
--   vinculos    os desses filiados, por id (dos demais nada era usado);
--   identidades [cpf, matrícula sindical] de todo cadastro não excluído, para
--               achar repetição com cadastro antigo da mesma pessoa.
-- As regras de pendência continuam no sistema: aqui só se lê. Escalar em json
-- não esbarra no teto de 1.000 linhas da API. Só para o service role, como
-- filiacao_ativos_por_fonte. Idempotente.
create or replace function public.filiacao_saude_base(p_emp uuid)
returns json
language sql
stable
security definer
set search_path = public
as $$
  with ativo as materialized (
    select f.id, f.nome_completo, f.cpf, f.matricula_sindical, f.tl_lgpd_id, f.tl_desconto_id,
           f.nascimento_data, f.email_pessoal, f.email_corporativo
      from public.filiacoes f
     where f.emp_proprietaria_id = p_emp
       and f.filiacao_condicao = 'Ativo'
       and f.filiacao_excluida is not true
       and f.anonimizada_em is null
  )
  select json_build_object(
    'cadastros', (select coalesce(json_agg(a order by a.id), '[]') from ativo a),
    'vinculos', (
      select coalesce(json_agg(x order by x.id), '[]')
        from (
          select v.id, v.filiado_id, v.fonte_pagadora_id, v.matricula, v.cargo, v.lotacao,
                 v.data_entrada_admissao, v.data_filiacao, v.filiacao_data_adesao, v.data_desfiliacao,
                 v.filiacao_data_saida, v.ficha_filiacao, v.condicao_na_fonte, v.regime_trabalho,
                 v.desfiliacao_motivo
            from public.filiacao_vinculos v
            join ativo a on a.id = v.filiado_id
           where v.emp_proprietaria_id = p_emp
        ) x
    ),
    'identidades', (
      select coalesce(json_agg(json_build_array(f.cpf, f.matricula_sindical)), '[]')
        from public.filiacoes f
       where f.emp_proprietaria_id = p_emp
         and f.filiacao_excluida is not true
    )
  )
$$;

revoke all on function public.filiacao_saude_base(uuid) from public, anon, authenticated;
grant execute on function public.filiacao_saude_base(uuid) to service_role;
