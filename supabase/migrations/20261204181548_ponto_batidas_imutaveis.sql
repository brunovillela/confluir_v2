-- PONTO: BATIDAS DO AFD IMUTÁVEIS (04/12/2026, item 22 da varredura).
--
-- POR QUÊ
--   A batida do relógio é a marcação original sobre a qual se justifica, se
--   fiscaliza (dossiê) e se monta o espelho. Ela era imutável só por convenção:
--   nada no banco impedia mudar a hora, o dia ou o PIS de uma batida, nem
--   apagá-la solta.
--
-- COMO
--   Gatilho BEFORE UPDATE OR DELETE em pessoal_ponto_batidas:
--   - UPDATE: só o dono (funcionario_id) pode mudar — é o "ligar PIS →
--     funcionário" (o código mantém com quem estavam as batidas dos meses com
--     remessa finalizada). Qualquer outra coluna mudada é recusada.
--   - DELETE: só em cascata, ao excluir o arquivo AFD inteiro (o código só
--     exclui arquivo não aplicado, em remessa aberta). Apagar a batida solta é
--     recusado. O RI da cascata roda num gatilho, então pg_trigger_depth() > 1.
--   Idempotente (create or replace + drop trigger if exists).

create or replace function public.pessoal_ponto_batidas_imutavel()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() <= 1 then
      raise exception 'A batida do relógio não pode ser apagada: exclua o arquivo AFD inteiro.';
    end if;
    return old;
  end if;
  if (new.id, new.emp_proprietaria_id, new.arquivo_id, new.identificador, new.tipo_identificador, new.data, new.hora, new.nsr, new.rep)
     is distinct from
     (old.id, old.emp_proprietaria_id, old.arquivo_id, old.identificador, old.tipo_identificador, old.data, old.hora, old.nsr, old.rep) then
    raise exception 'A batida do relógio não pode ser alterada: só o funcionário ligado ao PIS muda.';
  end if;
  return new;
end;
$$;

comment on function public.pessoal_ponto_batidas_imutavel() is 'Batida do AFD imutável: só o funcionário ligado muda; apagar só em cascata do arquivo (item 22, 04/12/2026).';

drop trigger if exists pessoal_ponto_batidas_imutavel on public.pessoal_ponto_batidas;
create trigger pessoal_ponto_batidas_imutavel
  before update or delete on public.pessoal_ponto_batidas
  for each row execute function public.pessoal_ponto_batidas_imutavel();
