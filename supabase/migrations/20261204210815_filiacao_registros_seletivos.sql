-- Filiações lidas só quando interessam (lentidão de 04/12/2026, etapa 3).
--
-- POR QUÊ: o relatório da empresa na remessa, o casamento da relação de
-- desconto importada e a lista geral de prontuários liam TODAS as filiações
-- da entidade (~21 páginas de 1.000 linhas) para depois olhar só algumas: as
-- dos lançamentos e vínculos (por id) ou as que batem com o CPF ou o nome das
-- linhas da relação. Essa leitura completa, em avalanche, saturou o banco.
--
-- COMO: devolve as filiações da entidade cujo id está em p_ids, cujo CPF (só
-- dígitos) está em p_cpfs ou cujo nome normalizado (sem acento, minúsculo,
-- espaços simples) está em p_nomes. É um FILTRO AMPLO: quem chama refaz o
-- casamento com a própria regra (chaveNome, limparCpf), então a decisão — e a
-- detecção de nome ambíguo, já que vêm todos os cadastros com aquele nome —
-- continua igual. Ordem por id, como a leitura antiga (o primeiro CPF vence).
-- Só para o service role, como filiacao_repasse_resumo. Idempotente.
create or replace function public.filiacao_registros_seletivos(
  p_emp uuid,
  p_ids uuid[] default null,
  p_cpfs text[] default null,
  p_nomes text[] default null
)
returns table (
  id uuid,
  nome_completo text,
  cpf text,
  matricula_sindical text,
  filiacao_condicao text
)
language sql
stable
security definer
set search_path = public
as $$
  select f.id, f.nome_completo, f.cpf, f.matricula_sindical, f.filiacao_condicao
    from public.filiacoes f
   where f.emp_proprietaria_id = p_emp
     and (
       f.id = any (coalesce(p_ids, '{}'))
       or (p_cpfs is not null
           and regexp_replace(f.cpf, '\D', '', 'g') = any (p_cpfs))
       or (p_nomes is not null
           and regexp_replace(btrim(f.nome_completo_norm), '\s+', ' ', 'g') = any (p_nomes))
     )
   order by f.id
$$;

revoke all on function public.filiacao_registros_seletivos(uuid, uuid[], text[], text[]) from public, anon, authenticated;
grant execute on function public.filiacao_registros_seletivos(uuid, uuid[], text[], text[]) to service_role;
