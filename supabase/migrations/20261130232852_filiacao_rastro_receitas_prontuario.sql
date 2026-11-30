-- Confluir — Filiação: rastro do dinheiro e do prontuário (30/11/2026)
--
-- POR QUÊ (revisão do módulo Filiação, itens 9 e 16):
--   9. As receitas não guardavam QUEM lançou, editou valor, apagou lançamento,
--      apagou a relação de uma fonte, moveu para outra remessa, registrou ou
--      apagou depósito, criou, fechou ou excluiu remessa.
--  16. As notas automáticas do prontuário (as que o sistema escreve: etapa
--      avançada, mesclagem, troca de CPF…) podiam ser editadas ou apagadas na
--      tela como se fossem anotação de alguém — inclusive a cópia do vínculo
--      guardada na mesclagem, única forma de refazer uma união errada.
--
-- COMO:
--  a. filiacao_recebe_historico: uma linha por AÇÃO, legível na tela da
--     remessa. Nos lançamentos (filiacao_recebe), gatilhos por COMANDO com
--     tabelas de transição: importar 3.000 linhas vira UMA linha "lançou
--     3.000 (R$ x)"; com até 50 linhas, o detalhe guarda quem e quanto (dá
--     para refazer um apagado por engano). Remessa e depósito: por linha.
--     Quem agiu vem do cabeçalho x-confluir-usuario, como na auditoria.
--     Os gatilhos nunca derrubam a operação: erro vira warning.
--  b. A trilha genérica (auditoria) passa a cobrir remessas, depósitos e as
--     alterações e exclusões do prontuário.
--  c. filiacao_prontuario.origem: manual (escrita por alguém na tela),
--     sistema (escrita pelo sistema) ou bubble (veio do sistema antigo). Só a
--     manual se edita ou apaga na tela. Marcação das existentes: manual é a
--     nota criada pelo formulário (data ao meio-dia de São Paulo, que só o
--     formulário grava) que não é a do reembolso.
-- Idempotente.

-- ── a. Histórico das receitas ───────────────────────────────────────────────
create table if not exists public.filiacao_recebe_historico (
  id                   bigserial primary key,
  emp_proprietaria_id  uuid not null references public.empresa(id) on delete cascade,
  remessa_id           uuid,
  fonte_pg_id          uuid,
  grupo_empresarial_id uuid,
  acao                 text not null,
  qtd                  integer not null default 1,
  valor_antes          numeric,
  valor_depois         numeric,
  detalhe              jsonb,
  usuario_id           uuid,
  momento              timestamptz not null default now(),
  constraint filiacao_recebe_historico_acao_check check (acao in (
    'lancou', 'apagou', 'alterou_valor', 'moveu',
    'registrou_deposito', 'alterou_deposito', 'moveu_deposito', 'excluiu_deposito',
    'criou_remessa', 'alterou_remessa', 'fechou_remessa', 'reabriu_remessa', 'excluiu_remessa'
  ))
);
create index if not exists filiacao_recebe_historico_emp_idx
  on public.filiacao_recebe_historico (emp_proprietaria_id, momento desc);
create index if not exists filiacao_recebe_historico_remessa_idx
  on public.filiacao_recebe_historico (remessa_id, momento desc);

alter table public.filiacao_recebe_historico enable row level security;
drop policy if exists tenant_isolation on public.filiacao_recebe_historico;
create policy tenant_isolation on public.filiacao_recebe_historico for select to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);
revoke all on table public.filiacao_recebe_historico from public, anon, authenticated;
grant select on table public.filiacao_recebe_historico to authenticated;
grant all on table public.filiacao_recebe_historico to service_role;
grant usage on sequence public.filiacao_recebe_historico_id_seq to service_role;

comment on table public.filiacao_recebe_historico is 'Histórico das receitas da filiação: quem lançou, alterou, apagou ou moveu lançamentos e depósitos, e quem criou, fechou ou excluiu remessas (30/11/2026). Escrita só pelos gatilhos. [lgpd:financeiro|titulares:filiados]';
comment on column public.filiacao_recebe_historico.remessa_id is 'A remessa afetada (sem chave estrangeira: a linha sobrevive à exclusão da remessa).';
comment on column public.filiacao_recebe_historico.fonte_pg_id is 'A fonte pagadora dos lançamentos ou do depósito (null = sem fonte).';
comment on column public.filiacao_recebe_historico.grupo_empresarial_id is 'O grupo empresarial, quando a relação veio pelo grupo.';
comment on column public.filiacao_recebe_historico.acao is 'lancou, apagou, alterou_valor, moveu, registrou_deposito, alterou_deposito, moveu_deposito, excluiu_deposito, criou_remessa, alterou_remessa, fechou_remessa, reabriu_remessa ou excluiu_remessa.';
comment on column public.filiacao_recebe_historico.qtd is 'Quantos lançamentos a ação alcançou (1 para remessa e depósito).';
comment on column public.filiacao_recebe_historico.valor_antes is 'Soma dos valores antes (apagados, movidos ou alterados). [lgpd:financeiro]';
comment on column public.filiacao_recebe_historico.valor_depois is 'Soma dos valores depois (lançados ou alterados). [lgpd:financeiro]';
comment on column public.filiacao_recebe_historico.detalhe is 'Detalhe da ação: até 50 linhas (nome, CPF, valor), a remessa de origem ou destino, os dados da remessa ou do depósito. [lgpd:identificacao|financeiro]';
comment on column public.filiacao_recebe_historico.usuario_id is 'Quem agiu (cabeçalho x-confluir-usuario; null = sistema ou rotina automática). [lgpd:identificacao]';
comment on column public.filiacao_recebe_historico.momento is 'Quando.';

-- Quem age: o mesmo cabeçalho que a auditoria lê.
create or replace function public.filiacao_historico_usuario()
returns uuid
language plpgsql
stable
set search_path = public
as $$
begin
  return nullif(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-confluir-usuario', '')::uuid;
exception when others then
  return null;
end;
$$;
revoke all on function public.filiacao_historico_usuario() from public, anon, authenticated;

-- Lançamentos: por comando, agrupado por remessa × fonte × grupo.
create or replace function public.filiacao_recebe_historico_recebe()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := public.filiacao_historico_usuario();
begin
  if tg_op = 'INSERT' then
    insert into public.filiacao_recebe_historico
      (emp_proprietaria_id, remessa_id, fonte_pg_id, grupo_empresarial_id, acao, qtd, valor_depois, detalhe, usuario_id)
    select n.emp_proprietaria_id, n.remessa_id, n.fonte_pg_id, n.grupo_empresarial_id, 'lancou',
           count(*), sum(coalesce(n.valor, 0)),
           case when count(*) <= 50 then jsonb_build_object('linhas',
             jsonb_agg(jsonb_build_object('nome', n.nome, 'cpf', n.cpf, 'valor', n.valor) order by n.nome)) end,
           v_usuario
      from novos n
     where n.emp_proprietaria_id is not null
     group by n.emp_proprietaria_id, n.remessa_id, n.fonte_pg_id, n.grupo_empresarial_id;

  elsif tg_op = 'DELETE' then
    insert into public.filiacao_recebe_historico
      (emp_proprietaria_id, remessa_id, fonte_pg_id, grupo_empresarial_id, acao, qtd, valor_antes, detalhe, usuario_id)
    select o.emp_proprietaria_id, o.remessa_id, o.fonte_pg_id, o.grupo_empresarial_id, 'apagou',
           count(*), sum(coalesce(o.valor, 0)),
           case when count(*) <= 50 then jsonb_build_object('linhas',
             jsonb_agg(jsonb_build_object('nome', o.nome, 'cpf', o.cpf, 'valor', o.valor) order by o.nome)) end,
           v_usuario
      from antigos o
     where o.emp_proprietaria_id is not null
     group by o.emp_proprietaria_id, o.remessa_id, o.fonte_pg_id, o.grupo_empresarial_id;

  else
    -- Movidos para outra remessa: uma linha na origem (para) e uma no destino (de).
    insert into public.filiacao_recebe_historico
      (emp_proprietaria_id, remessa_id, fonte_pg_id, grupo_empresarial_id, acao, qtd, valor_antes, detalhe, usuario_id)
    select o.emp_proprietaria_id, o.remessa_id, o.fonte_pg_id, o.grupo_empresarial_id, 'moveu',
           count(*), sum(coalesce(o.valor, 0)), jsonb_build_object('para', n.remessa_id), v_usuario
      from antigos o join novos n on n.id = o.id
     where n.remessa_id is distinct from o.remessa_id and o.emp_proprietaria_id is not null
     group by o.emp_proprietaria_id, o.remessa_id, o.fonte_pg_id, o.grupo_empresarial_id, n.remessa_id
    union all
    select n.emp_proprietaria_id, n.remessa_id, n.fonte_pg_id, n.grupo_empresarial_id, 'moveu',
           count(*), sum(coalesce(n.valor, 0)), jsonb_build_object('de', o.remessa_id), v_usuario
      from antigos o join novos n on n.id = o.id
     where n.remessa_id is distinct from o.remessa_id and n.emp_proprietaria_id is not null
     group by n.emp_proprietaria_id, n.remessa_id, n.fonte_pg_id, n.grupo_empresarial_id, o.remessa_id;

    -- Valor alterado.
    insert into public.filiacao_recebe_historico
      (emp_proprietaria_id, remessa_id, fonte_pg_id, grupo_empresarial_id, acao, qtd, valor_antes, valor_depois, detalhe, usuario_id)
    select n.emp_proprietaria_id, n.remessa_id, n.fonte_pg_id, n.grupo_empresarial_id, 'alterou_valor',
           count(*), sum(coalesce(o.valor, 0)), sum(coalesce(n.valor, 0)),
           case when count(*) <= 50 then jsonb_build_object('linhas',
             jsonb_agg(jsonb_build_object('nome', n.nome, 'cpf', n.cpf, 'antes', o.valor, 'valor', n.valor) order by n.nome)) end,
           v_usuario
      from antigos o join novos n on n.id = o.id
     where n.valor is distinct from o.valor and n.emp_proprietaria_id is not null
     group by n.emp_proprietaria_id, n.remessa_id, n.fonte_pg_id, n.grupo_empresarial_id;
  end if;
  return null;
exception when others then
  raise warning 'filiacao_recebe_historico (lançamentos, %): %', tg_op, sqlerrm;
  return null;
end;
$$;
revoke all on function public.filiacao_recebe_historico_recebe() from public, anon, authenticated;

drop trigger if exists filiacao_recebe_historico_ins on public.filiacao_recebe;
drop trigger if exists filiacao_recebe_historico_upd on public.filiacao_recebe;
drop trigger if exists filiacao_recebe_historico_del on public.filiacao_recebe;
create trigger filiacao_recebe_historico_ins after insert on public.filiacao_recebe
  referencing new table as novos for each statement execute function public.filiacao_recebe_historico_recebe();
create trigger filiacao_recebe_historico_upd after update on public.filiacao_recebe
  referencing old table as antigos new table as novos for each statement execute function public.filiacao_recebe_historico_recebe();
create trigger filiacao_recebe_historico_del after delete on public.filiacao_recebe
  referencing old table as antigos for each statement execute function public.filiacao_recebe_historico_recebe();

-- Depósitos (comprovação): por linha.
create or replace function public.filiacao_recebe_historico_deposito()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := public.filiacao_historico_usuario();
begin
  if tg_op = 'INSERT' then
    insert into public.filiacao_recebe_historico
      (emp_proprietaria_id, remessa_id, fonte_pg_id, acao, valor_depois, detalhe, usuario_id)
    values (new.emp_proprietaria_id, new.remessa_id, new.fonte_pg_id, 'registrou_deposito', new.valor,
            jsonb_build_object('data', new.data, 'conciliado', new.banco_lancamento_id is not null), v_usuario);
  elsif tg_op = 'DELETE' then
    insert into public.filiacao_recebe_historico
      (emp_proprietaria_id, remessa_id, fonte_pg_id, acao, valor_antes, detalhe, usuario_id)
    values (old.emp_proprietaria_id, old.remessa_id, old.fonte_pg_id, 'excluiu_deposito', old.valor,
            jsonb_build_object('data', old.data, 'conciliado', old.banco_lancamento_id is not null), v_usuario);
  else
    if new.remessa_id is distinct from old.remessa_id then
      insert into public.filiacao_recebe_historico
        (emp_proprietaria_id, remessa_id, fonte_pg_id, acao, valor_antes, detalhe, usuario_id)
      values (old.emp_proprietaria_id, old.remessa_id, old.fonte_pg_id, 'moveu_deposito', old.valor,
              jsonb_build_object('para', new.remessa_id), v_usuario),
             (new.emp_proprietaria_id, new.remessa_id, new.fonte_pg_id, 'moveu_deposito', new.valor,
              jsonb_build_object('de', old.remessa_id), v_usuario);
    end if;
    if new.valor is distinct from old.valor or new.data is distinct from old.data then
      insert into public.filiacao_recebe_historico
        (emp_proprietaria_id, remessa_id, fonte_pg_id, acao, valor_antes, valor_depois, detalhe, usuario_id)
      values (new.emp_proprietaria_id, new.remessa_id, new.fonte_pg_id, 'alterou_deposito', old.valor, new.valor,
              jsonb_build_object('data_antes', old.data, 'data', new.data), v_usuario);
    end if;
  end if;
  return null;
exception when others then
  raise warning 'filiacao_recebe_historico (depósito, %): %', tg_op, sqlerrm;
  return null;
end;
$$;
revoke all on function public.filiacao_recebe_historico_deposito() from public, anon, authenticated;

drop trigger if exists filiacao_recebe_historico on public.filiacao_recebe_comprovacao;
create trigger filiacao_recebe_historico after insert or update or delete on public.filiacao_recebe_comprovacao
  for each row execute function public.filiacao_recebe_historico_deposito();

-- Remessas: por linha.
create or replace function public.filiacao_recebe_historico_remessa()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_usuario uuid := public.filiacao_historico_usuario();
  v_dados   jsonb;
begin
  if tg_op = 'DELETE' then
    v_dados := jsonb_build_object('tipo', old.tipo, 'ano', old.ano, 'mes', old.mes);
    insert into public.filiacao_recebe_historico (emp_proprietaria_id, remessa_id, acao, detalhe, usuario_id)
    values (old.emp_proprietaria_id, old.id, 'excluiu_remessa', v_dados, v_usuario);
    return null;
  end if;
  v_dados := jsonb_build_object('tipo', new.tipo, 'ano', new.ano, 'mes', new.mes);
  if tg_op = 'INSERT' then
    insert into public.filiacao_recebe_historico (emp_proprietaria_id, remessa_id, acao, detalhe, usuario_id)
    values (new.emp_proprietaria_id, new.id, 'criou_remessa',
            v_dados || jsonb_build_object('automatica', coalesce(new.criada_automaticamente, false)), v_usuario);
  else
    if new.aberto is distinct from old.aberto then
      insert into public.filiacao_recebe_historico (emp_proprietaria_id, remessa_id, acao, detalhe, usuario_id)
      values (new.emp_proprietaria_id, new.id,
              case when new.aberto then 'reabriu_remessa' else 'fechou_remessa' end, v_dados, v_usuario);
    end if;
    if (new.tipo, new.ano, new.mes, new.ordem) is distinct from (old.tipo, old.ano, old.mes, old.ordem) then
      insert into public.filiacao_recebe_historico (emp_proprietaria_id, remessa_id, acao, detalhe, usuario_id)
      values (new.emp_proprietaria_id, new.id, 'alterou_remessa',
              v_dados || jsonb_build_object('antes', jsonb_build_object('tipo', old.tipo, 'ano', old.ano, 'mes', old.mes)),
              v_usuario);
    end if;
  end if;
  return null;
exception when others then
  raise warning 'filiacao_recebe_historico (remessa, %): %', tg_op, sqlerrm;
  return null;
end;
$$;
revoke all on function public.filiacao_recebe_historico_remessa() from public, anon, authenticated;

drop trigger if exists filiacao_recebe_historico on public.filiacao_recebe_remessa;
create trigger filiacao_recebe_historico after insert or update or delete on public.filiacao_recebe_remessa
  for each row execute function public.filiacao_recebe_historico_remessa();

-- ── b. Trilha genérica ──────────────────────────────────────────────────────
drop trigger if exists auditoria_registrar on public.filiacao_recebe_remessa;
create trigger auditoria_registrar after insert or update or delete on public.filiacao_recebe_remessa
  for each row execute function public.registrar_auditoria();
drop trigger if exists auditoria_registrar on public.filiacao_recebe_comprovacao;
create trigger auditoria_registrar after insert or update or delete on public.filiacao_recebe_comprovacao
  for each row execute function public.registrar_auditoria();
-- Prontuário: só alteração e exclusão (a criação já é a própria nota).
drop trigger if exists auditoria_registrar on public.filiacao_prontuario;
create trigger auditoria_registrar after update or delete on public.filiacao_prontuario
  for each row execute function public.registrar_auditoria();

-- ── c. Origem da nota do prontuário ─────────────────────────────────────────
alter table public.filiacao_prontuario add column if not exists origem text not null default 'sistema';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'filiacao_prontuario_origem_check') then
    alter table public.filiacao_prontuario add constraint filiacao_prontuario_origem_check
      check (origem in ('manual', 'sistema', 'bubble'));
  end if;
end $$;
comment on column public.filiacao_prontuario.origem is 'manual (escrita por alguém no formulário: edita e apaga na tela), sistema (escrita pelo sistema) ou bubble (veio do sistema antigo). Notas de sistema e do Bubble não se editam nem se apagam na tela. [lgpd:nenhum]';

update public.filiacao_prontuario set origem = 'bubble'
 where bubble_id is not null and origem <> 'bubble';
update public.filiacao_prontuario set origem = 'manual'
 where bubble_id is null and origem = 'sistema'
   and to_char(data at time zone 'UTC', 'HH24:MI:SS.US') = '15:00:00.000000'
   and coalesce(tipo, '') <> 'Reembolso';
