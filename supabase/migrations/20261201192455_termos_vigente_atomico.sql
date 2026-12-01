-- Confluir — termos da filiação: sempre UM vigente por tipo, trocado de uma vez
--
-- POR QUÊ (revisão do módulo Filiação, itens 29 e 30, 01/12/2026):
--   Publicar uma versão nova ou marcar outra como vigente eram dois comandos
--   soltos: desmarcar todas e depois marcar uma. Uma falha entre os dois
--   deixava a entidade sem termo vigente, e a ficha online concluía com um
--   texto genérico e o aceite sem versão registrada. Duas trocas ao mesmo
--   tempo podiam deixar dois vigentes.
--
-- COMO:
--   a. Índice único parcial: no máximo um em_vigor por entidade em cada tabela.
--   b. filiacao_termo_tornar_vigente(p_emp, p_tipo, p_id): desmarca o anterior
--      e marca o novo na mesma transação. Só o service role executa.

create unique index if not exists filiacao_tl_lgpd_um_vigente
  on public.filiacao_tl_lgpd (emp_proprietaria_id) where em_vigor;
create unique index if not exists filiacao_tl_desconto_um_vigente
  on public.filiacao_tl_desconto (emp_proprietaria_id) where em_vigor;

create or replace function public.filiacao_termo_tornar_vigente(p_emp uuid, p_tipo text, p_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  -- Duas trocas simultâneas da mesma entidade entram em fila.
  perform pg_advisory_xact_lock(hashtext('filiacao_termo:' || p_tipo || ':' || p_emp::text));
  if p_tipo = 'lgpd' then
    if not exists (select 1 from filiacao_tl_lgpd where id = p_id and emp_proprietaria_id = p_emp) then
      return false;
    end if;
    update filiacao_tl_lgpd set em_vigor = false
     where emp_proprietaria_id = p_emp and em_vigor and id <> p_id;
    update filiacao_tl_lgpd set em_vigor = true where id = p_id and emp_proprietaria_id = p_emp;
  elsif p_tipo = 'desconto' then
    if not exists (select 1 from filiacao_tl_desconto where id = p_id and emp_proprietaria_id = p_emp) then
      return false;
    end if;
    update filiacao_tl_desconto set em_vigor = false
     where emp_proprietaria_id = p_emp and em_vigor and id <> p_id;
    update filiacao_tl_desconto set em_vigor = true where id = p_id and emp_proprietaria_id = p_emp;
  else
    raise exception 'tipo de termo inválido: %', p_tipo;
  end if;
  return true;
end;
$$;

revoke all on function public.filiacao_termo_tornar_vigente(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.filiacao_termo_tornar_vigente(uuid, text, uuid) to service_role;
