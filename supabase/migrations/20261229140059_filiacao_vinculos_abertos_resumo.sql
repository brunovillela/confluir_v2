-- Vínculos em aberto de filiados ativos, contados no banco (29/12/2026)
--
-- POR QUÊ: o painel de Filiados mostra quantos vínculos há por regime de
-- trabalho e por condição na fonte. Para contar, lia todos os vínculos em
-- aberto (~10 mil linhas, 11 páginas de ~140 ms) a cada abertura: era a leitura
-- mais cara dos vínculos, cerca de 7% do tempo do banco de 11 a 29/12/2026.
--
-- COMO: a mesma regra de resumoFiliados (src/lib/db/filiados.ts), numa consulta
-- só: vínculo sem data de desfiliação nem de saída, de filiado com
-- filiacao_condicao = 'Ativo'. Uma linha por combinação de regime e condição
-- (nulos inclusive: a tela os chama de "Não informado"). Só para o service
-- role, como filiacao_ativos_por_fonte. Idempotente.
create or replace function public.filiacao_vinculos_abertos_resumo(p_emp uuid)
returns table (regime_trabalho text, condicao_na_fonte text, total integer)
language sql
stable
security definer
set search_path = public
as $$
  select v.regime_trabalho::text, v.condicao_na_fonte::text, count(*)::integer
    from public.filiacao_vinculos v
    join public.filiacoes f on f.id = v.filiado_id and f.emp_proprietaria_id = p_emp
   where v.emp_proprietaria_id = p_emp
     and f.filiacao_condicao = 'Ativo'
     and v.data_desfiliacao is null
     and v.filiacao_data_saida is null
   group by v.regime_trabalho, v.condicao_na_fonte
$$;

revoke all on function public.filiacao_vinculos_abertos_resumo(uuid) from public, anon, authenticated;
grant execute on function public.filiacao_vinculos_abertos_resumo(uuid) to service_role;
