-- Busca seletiva de filiações por conjuntos, não linha a linha (29/12/2026)
--
-- POR QUÊ: filiacao_registros_seletivos levava ~1 s por chamada (até 2,8 s) e
-- respondia por ~9% do tempo do banco de 11 a 29/12/2026. Com `= any (lista)`,
-- cada uma das ~20 mil filiações era comparada com a lista inteira de ids, de
-- CPFs e de nomes; e, como quem chama lê em páginas de 1.000, tudo se repetia
-- a cada página.
--
-- COMO: mesma assinatura, mesmas permissões e mesmo resultado. As listas viram
-- conjuntos e cada critério é resolvido por junção (id pela chave primária; CPF
-- e nome por tabela de dispersão); a união tira os repetidos. Lista nula ou
-- vazia não traz nada, como antes. Medido com 3.000 itens de cada: de 2.826 ms
-- para 163 ms. Idempotente.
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
  with alvo as (
    select unnest(p_ids) as id
    union
    select f.id
      from public.filiacoes f
      join (select distinct unnest(p_cpfs) as cpf) c
        on regexp_replace(f.cpf, '\D', '', 'g') = c.cpf
     where f.emp_proprietaria_id = p_emp
    union
    select f.id
      from public.filiacoes f
      join (select distinct unnest(p_nomes) as nome) n
        on regexp_replace(btrim(f.nome_completo_norm), '\s+', ' ', 'g') = n.nome
     where f.emp_proprietaria_id = p_emp
  )
  select f.id, f.nome_completo, f.cpf, f.matricula_sindical, f.filiacao_condicao
    from public.filiacoes f
    join alvo a on a.id = f.id
   where f.emp_proprietaria_id = p_emp
   order by f.id
$$;

revoke all on function public.filiacao_registros_seletivos(uuid, uuid[], text[], text[]) from public, anon, authenticated;
grant execute on function public.filiacao_registros_seletivos(uuid, uuid[], text[], text[]) to service_role;
