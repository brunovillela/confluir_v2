-- Confluir — receitas: gravação de dinheiro sem metade gravada nem dobra
--
-- POR QUÊ (revisão do módulo Filiação, 30/11/2026):
--  1. A relação de pagamentos era gravada em blocos de 300 sem transação e sem
--     olhar o que a fonte já tinha na remessa: reenviar o arquivo dobrava a
--     receita, e uma falha no meio deixava metade gravada.
--  2. Desfazer a conciliação de um crédito só devolvia o crédito a "pendente":
--     o depósito que a conciliação criou e a cobrança Pix que ela baixou
--     continuavam — o mesmo dinheiro podia ser conciliado (e contado) de novo.
--  3. Só cabia UM depósito por remessa × fonte: quem paga em duas
--     transferências ficava "divergente" para sempre.
--  5. A baixa da cobrança Pix lançava o recebimento e DEPOIS marcava a cobrança
--     paga: uma falha ou dois cliques no meio geravam dois lançamentos.
--
-- COMO:
--  a. filiacao_recebe_comprovacao.banco_lancamento_id: o crédito do extrato que
--     criou o depósito (null = registrado à mão). created_at ganha default.
--  b. filiacao_recebe_gravar_lote: grava a relação inteira numa transação; com
--     p_substituir, apaga antes os lançamentos do mesmo escopo (a fonte, sem
--     grupo; ou o grupo empresarial) naquela remessa.
--  c. filiacao_cobranca_baixar: marca a cobrança paga SÓ se ainda aberta e só
--     então lança o recebimento — tudo junto; a segunda chamada devolve o
--     lançamento da primeira.
--  d. filiacao_desfazer_conciliacao_credito: devolve o crédito a pendente e
--     desfaz o que a conciliação criou: o depósito (se nasceu deste crédito) e
--     a baixa da cobrança (recebimento apagado, cobrança reaberta).
-- Só o service role executa. Idempotente.

alter table public.filiacao_recebe_comprovacao
  add column if not exists banco_lancamento_id uuid references public.banco_lancamentos(id) on delete set null;
alter table public.filiacao_recebe_comprovacao alter column created_at set default now();
create index if not exists filiacao_recebe_comprovacao_remessa_fonte_idx
  on public.filiacao_recebe_comprovacao (remessa_id, fonte_pg_id);
comment on column public.filiacao_recebe_comprovacao.banco_lancamento_id is 'Crédito do extrato bancário que criou este depósito na conciliação (null = registrado à mão). Desfazer a conciliação apaga o depósito. [lgpd:nenhum]';

-- ── b. Relação de pagamentos numa transação ─────────────────────────────────
create or replace function public.filiacao_recebe_gravar_lote(
  p_emp uuid,
  p_remessa uuid,
  p_fonte uuid,
  p_grupo uuid,
  p_substituir boolean,
  p_linhas jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_removidos integer := 0;
  v_inseridos integer := 0;
begin
  if not exists (select 1 from filiacao_recebe_remessa where id = p_remessa and emp_proprietaria_id = p_emp) then
    raise exception 'Remessa não encontrada.';
  end if;

  if p_substituir then
    delete from filiacao_recebe r
     where r.remessa_id = p_remessa
       and r.emp_proprietaria_id = p_emp
       and case
             when p_grupo is not null then r.grupo_empresarial_id = p_grupo
             else r.grupo_empresarial_id is null and r.fonte_pg_id is not distinct from p_fonte
           end;
    get diagnostics v_removidos = row_count;
  end if;

  insert into filiacao_recebe
    (emp_proprietaria_id, remessa_id, fonte_pg_id, filiado_id, cpf, fonte_pg_matricula, nome, valor,
     forma_recebimento, grupo_empresarial_id, created_at)
  select p_emp, p_remessa, l.fonte_pg_id, l.filiado_id, l.cpf, l.fonte_pg_matricula, l.nome, l.valor,
         l.forma_recebimento, p_grupo, now()
    from jsonb_to_recordset(p_linhas) as l(
      fonte_pg_id uuid, filiado_id uuid, cpf text, fonte_pg_matricula text, nome text, valor numeric,
      forma_recebimento text
    );
  get diagnostics v_inseridos = row_count;

  return jsonb_build_object('removidos', v_removidos, 'inseridos', v_inseridos);
end;
$$;

-- ── c. Baixa da cobrança Pix numa transação ─────────────────────────────────
create or replace function public.filiacao_cobranca_baixar(
  p_emp uuid,
  p_cobranca uuid,
  p_remessa uuid,
  p_data date,
  p_valor numeric,
  p_banco_lancamento uuid,
  p_cpf text,
  p_matricula text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_cobranca filiacao_cobrancas%rowtype;
  v_lancamento uuid;
begin
  -- Trava a cobrança: duas baixas simultâneas entram em fila.
  select * into v_cobranca from filiacao_cobrancas
   where id = p_cobranca and emp_proprietaria_id = p_emp
   for update;
  if not found then
    return jsonb_build_object('erro', 'Cobrança não encontrada.');
  end if;
  if v_cobranca.situacao = 'paga' then
    return jsonb_build_object('lancamento_id', v_cobranca.lancamento_id, 'ja_paga', true);
  end if;
  if v_cobranca.situacao <> 'aberta' then
    return jsonb_build_object('erro', 'Cobrança cancelada.');
  end if;

  insert into filiacao_recebe
    (emp_proprietaria_id, remessa_id, filiado_id, cpf, matricula_sindical, fonte_pg_id, valor, forma_recebimento, created_at)
  values (p_emp, p_remessa, v_cobranca.filiacao_id, coalesce(p_cpf, v_cobranca.cpf), p_matricula, null, p_valor, 'pix', now())
  returning id into v_lancamento;

  update filiacao_cobrancas
     set situacao = 'paga', pago_em = p_data, valor_pago = p_valor, lancamento_id = v_lancamento,
         banco_lancamento_id = p_banco_lancamento, updated_at = now()
   where id = p_cobranca;

  return jsonb_build_object('lancamento_id', v_lancamento, 'ja_paga', false);
end;
$$;

-- ── d. Desfazer a conciliação de um lançamento do extrato ───────────────────
create or replace function public.filiacao_desfazer_conciliacao_credito(p_emp uuid, p_lancamento uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_l banco_lancamentos%rowtype;
  v_deposito_apagado boolean := false;
  v_cobranca_reaberta boolean := false;
  v_remessa uuid;
  v_lanc_recebe uuid;
begin
  select * into v_l from banco_lancamentos
   where id = p_lancamento and emp_proprietaria_id = p_emp
   for update;
  if not found then
    return jsonb_build_object('erro', 'Lançamento não encontrado.');
  end if;
  if v_l.situacao = 'pendente' then
    return jsonb_build_object('erro', 'Este lançamento já está pendente.');
  end if;

  update banco_lancamentos
     set situacao = 'pendente', ordem_id = null, comprovacao_id = null, cobranca_id = null, automatico = false,
         observacao = null, conciliado_em = null, conciliado_por = null
   where id = p_lancamento;

  -- O depósito que ESTE crédito criou some junto (o registrado à mão fica).
  if v_l.comprovacao_id is not null then
    delete from filiacao_recebe_comprovacao
     where id = v_l.comprovacao_id and emp_proprietaria_id = p_emp and banco_lancamento_id = p_lancamento
    returning remessa_id into v_remessa;
    v_deposito_apagado := found;
  end if;

  -- A cobrança que ESTE crédito pagou volta a aberta, sem o recebimento.
  if v_l.cobranca_id is not null then
    select lancamento_id into v_lanc_recebe from filiacao_cobrancas
     where id = v_l.cobranca_id and emp_proprietaria_id = p_emp
       and situacao = 'paga' and banco_lancamento_id = p_lancamento
     for update;
    v_cobranca_reaberta := found;
    if v_cobranca_reaberta then
      update filiacao_cobrancas
         set situacao = 'aberta', pago_em = null, valor_pago = null, lancamento_id = null,
             banco_lancamento_id = null, updated_at = now()
       where id = v_l.cobranca_id;
    end if;
    if v_cobranca_reaberta and v_lanc_recebe is not null then
      delete from filiacao_recebe where id = v_lanc_recebe and emp_proprietaria_id = p_emp
      returning remessa_id into v_remessa;
    end if;
  end if;

  return jsonb_build_object(
    'deposito_apagado', v_deposito_apagado,
    'cobranca_reaberta', v_cobranca_reaberta,
    'remessa_id', v_remessa
  );
end;
$$;

revoke all on function public.filiacao_recebe_gravar_lote(uuid, uuid, uuid, uuid, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.filiacao_cobranca_baixar(uuid, uuid, uuid, date, numeric, uuid, text, text) from public, anon, authenticated;
revoke all on function public.filiacao_desfazer_conciliacao_credito(uuid, uuid) from public, anon, authenticated;
grant execute on function public.filiacao_recebe_gravar_lote(uuid, uuid, uuid, uuid, boolean, jsonb) to service_role;
grant execute on function public.filiacao_cobranca_baixar(uuid, uuid, uuid, date, numeric, uuid, text, text) to service_role;
grant execute on function public.filiacao_desfazer_conciliacao_credito(uuid, uuid) to service_role;

comment on function public.filiacao_recebe_gravar_lote(uuid, uuid, uuid, uuid, boolean, jsonb) is 'Grava a relação de pagamentos de uma fonte (ou grupo) numa remessa numa transação; p_substituir apaga antes o que o escopo já tinha. 30/11/2026.';
comment on function public.filiacao_cobranca_baixar(uuid, uuid, uuid, date, numeric, uuid, text, text) is 'Baixa da cobrança Pix: marca paga (se aberta) e lança o recebimento numa transação; idempotente. 30/11/2026.';
comment on function public.filiacao_desfazer_conciliacao_credito(uuid, uuid) is 'Desfaz a conciliação de um lançamento do extrato e o que ela criou (depósito da fonte, baixa da cobrança Pix). 30/11/2026.';
