-- Confluir — receitas: remessa fechada não muda, mover não soma, valores atípicos
--
-- POR QUÊ (revisão do módulo Filiação, itens 10 e 11, 01/12/2026):
--  10. "Fechada" era só um rótulo: a relação de uma remessa fechada continuava
--      aceitando lançamento, exclusão e troca de valor. E "Trocar de remessa"
--      movia os lançamentos da fonte para o destino mesmo quando o destino já
--      tinha lançamentos dela: os dois somavam e a receita dobrava.
--  11. Nenhum caminho avisava de valor fora do normal (estorno, ou alguém
--      pagando o triplo do que costuma).
--
-- COMO:
--  a. Gatilho BEFORE em filiacao_recebe: com a remessa (antes ou depois)
--     fechada, recusa inserir, apagar ou mudar valor, remessa, fonte, forma ou
--     grupo. Ficam livres: Pix (baixa da cobrança individual e o desfazer da
--     conciliação, dinheiro que chega quando chega) e os ajustes de cadastro
--     (filiado, CPF, matrícula, nome — mesclagem, anonimização).
--  b. filiacao_recebe_mover_fonte: move os lançamentos e os depósitos de uma
--     fonte entre remessas numa transação, e recusa se o destino já tem
--     lançamentos da fonte ou se alguma das duas está fechada.
--  c. filiacao_recebe_valores_atipicos: na relação de uma fonte numa remessa,
--     os valores negativos e os que passam do dobro ou ficam abaixo da metade
--     do que a pessoa pagou (mediana) nas 6 remessas anteriores do mesmo tipo
--     — com ao menos 2 pagamentos e diferença de R$ 20.
-- Funções só para o service role. Idempotente.

-- ── a. Remessa fechada ──────────────────────────────────────────────────────
create or replace function public.filiacao_recebe_remessa_fechada()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_msg constant text := 'Remessa fechada: para mudar os lançamentos, reabra a remessa em Editar.';
begin
  if tg_op = 'INSERT' then
    if new.forma_recebimento = 'pix' then return new; end if;
    if exists (select 1 from filiacao_recebe_remessa where id = new.remessa_id and aberto is false) then
      raise exception using errcode = 'P0001', message = v_msg;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.forma_recebimento = 'pix' then return old; end if;
    if exists (select 1 from filiacao_recebe_remessa where id = old.remessa_id and aberto is false) then
      raise exception using errcode = 'P0001', message = v_msg;
    end if;
    return old;
  end if;
  -- UPDATE: só o que mexe no dinheiro da relação.
  if (new.valor, new.remessa_id, new.fonte_pg_id, new.forma_recebimento, new.grupo_empresarial_id)
     is not distinct from (old.valor, old.remessa_id, old.fonte_pg_id, old.forma_recebimento, old.grupo_empresarial_id) then
    return new;
  end if;
  if old.forma_recebimento = 'pix' and new.forma_recebimento = 'pix' then return new; end if;
  if exists (select 1 from filiacao_recebe_remessa where id in (old.remessa_id, new.remessa_id) and aberto is false) then
    raise exception using errcode = 'P0001', message = v_msg;
  end if;
  return new;
end;
$$;

drop trigger if exists filiacao_recebe_remessa_fechada on public.filiacao_recebe;
create trigger filiacao_recebe_remessa_fechada
  before insert or update or delete on public.filiacao_recebe
  for each row execute function public.filiacao_recebe_remessa_fechada();

-- ── b. Mover uma fonte de remessa ───────────────────────────────────────────
create or replace function public.filiacao_recebe_mover_fonte(p_emp uuid, p_origem uuid, p_destino uuid, p_fonte uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  if p_origem = p_destino then
    return jsonb_build_object('erro', 'A remessa de destino é a mesma remessa atual.');
  end if;
  if (select count(*) from filiacao_recebe_remessa where id in (p_origem, p_destino) and emp_proprietaria_id = p_emp) < 2 then
    return jsonb_build_object('erro', 'Remessa não encontrada.');
  end if;
  if exists (select 1 from filiacao_recebe_remessa where id in (p_origem, p_destino) and aberto is false) then
    return jsonb_build_object('erro', 'Uma das duas remessas está fechada. Reabra-a em Editar antes de mover.');
  end if;
  -- Dois movimentos para o mesmo destino entram em fila.
  perform pg_advisory_xact_lock(hashtext('filiacao_recebe_mover:' || p_destino::text || ':' || p_fonte::text));
  select count(*) into v_n from filiacao_recebe
   where remessa_id = p_destino and fonte_pg_id = p_fonte and emp_proprietaria_id = p_emp;
  if v_n > 0 then
    return jsonb_build_object('erro', format(
      'A remessa de destino já tem %s lançamento(s) desta fonte; mover somaria os dois. Exclua os lançamentos de lá antes, ou importe a relação de novo lá com "Substituir".',
      v_n));
  end if;
  update filiacao_recebe set remessa_id = p_destino
   where remessa_id = p_origem and fonte_pg_id = p_fonte and emp_proprietaria_id = p_emp;
  get diagnostics v_n = row_count;
  update filiacao_recebe_comprovacao set remessa_id = p_destino
   where remessa_id = p_origem and fonte_pg_id = p_fonte and emp_proprietaria_id = p_emp;
  return jsonb_build_object('movidos', v_n);
end;
$$;

-- ── c. Valores atípicos da relação de uma fonte ─────────────────────────────
create or replace function public.filiacao_recebe_valores_atipicos(p_emp uuid, p_remessa uuid, p_fonte uuid)
returns table (lancamento_id uuid, cpf text, nome text, filiado_id uuid, valor numeric, usual numeric, motivo text)
language sql
stable
security definer
set search_path = public
as $$
  with r as (
    select tipo, ordem from filiacao_recebe_remessa where id = p_remessa and emp_proprietaria_id = p_emp
  ),
  anteriores as (
    select x.id from filiacao_recebe_remessa x, r
     where x.emp_proprietaria_id = p_emp and x.tipo is not distinct from r.tipo and x.ordem < r.ordem
     order by x.ordem desc
     limit 6
  ),
  atual as (
    select f.id, f.cpf, f.nome, f.filiado_id, f.valor, coalesce(f.filiado_id::text, f.cpf) as chave
      from filiacao_recebe f
     where f.remessa_id = p_remessa and f.fonte_pg_id = p_fonte and f.emp_proprietaria_id = p_emp
  ),
  hist as (
    select coalesce(f.filiado_id::text, f.cpf) as chave,
           percentile_cont(0.5) within group (order by f.valor)::numeric as usual,
           count(*) as n
      from filiacao_recebe f
     where f.remessa_id in (select id from anteriores)
       and f.fonte_pg_id = p_fonte
       and f.valor > 0
       and coalesce(f.filiado_id::text, f.cpf) in (select chave from atual)
     group by 1
  ),
  marcados as (
    select a.id, a.cpf, a.nome, a.filiado_id, a.valor, h.usual,
           case
             when a.valor < 0 then 'negativo'
             when h.n >= 2 and a.valor > 2 * h.usual and a.valor - h.usual >= 20 then 'acima'
             when h.n >= 2 and a.valor > 0 and a.valor < h.usual / 2 and h.usual - a.valor >= 20 then 'abaixo'
           end as motivo
      from atual a
      left join hist h on h.chave = a.chave
  )
  select id, cpf, nome, filiado_id, valor, round(usual, 2), motivo
    from marcados
   where motivo is not null
   order by abs(valor - coalesce(usual, 0)) desc
   limit 300;
$$;

revoke all on function public.filiacao_recebe_mover_fonte(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.filiacao_recebe_valores_atipicos(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.filiacao_recebe_mover_fonte(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.filiacao_recebe_valores_atipicos(uuid, uuid, uuid) to service_role;
