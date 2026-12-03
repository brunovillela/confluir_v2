-- Diretoria: o integrante sem conta é ligado à conta da pessoa pelo CPF,
-- qualquer que seja o caminho que criou a conta.
--
-- POR QUÊ: o integrante da diretoria é ligado ao usuário pelo CPF ao salvar o
-- integrante. Conta criada depois ficava solta: o painel chamava a ligação só
-- em Nova pessoa e Conceder acesso. Ficha pública, portal, importações e o
-- CPF preenchido depois na ficha não ligavam, e a pessoa não conseguia pedir
-- viagem, diária etc. como diretor.
--
-- COMO:
--  • Gatilho AFTER INSERT/UPDATE (cpf, auth_user_id, deletado,
--    unificado_em_id) em usuarios: com CPF de 11 dígitos e algum integrante
--    da mesma entidade, sem conta, com esse CPF, escolhe a conta preferida
--    como em src/lib/db/usuarios-duplicados.ts (com login; sem login, com
--    acesso; senão a mais antiga) e grava em diretoria_integrantes.usuario_id.
--  • Só preenche integrante sem conta: não troca ligação existente.
--  • Acerta de uma vez os que já estão soltos (em 03/12/2026, nenhum).
--  Idempotente.

create or replace function public.diretoria_conta_preferida_por_cpf(p_emp uuid, p_cpf text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
    from public.usuarios u
   where u.emp_proprietaria_id = p_emp
     and regexp_replace(coalesce(u.cpf, ''), '\D', '', 'g') = p_cpf
     and u.deletado is not true
     and u.unificado_em_id is null
   order by (u.auth_user_id is not null) desc,
            exists (select 1 from public.permissoes p where p.usuario_id = u.id) desc,
            u.created_at asc nulls last
   limit 1
$$;

comment on function public.diretoria_conta_preferida_por_cpf(uuid, text) is
  'Conta (usuarios) preferida de um CPF na entidade: com login; sem login, com acesso; senão a mais antiga. Mesma regra de usuarios-duplicados.ts.';

revoke all on function public.diretoria_conta_preferida_por_cpf(uuid, text) from public, anon, authenticated;

create or replace function public.diretoria_ligar_integrantes_pelo_cpf()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cpf text := regexp_replace(coalesce(new.cpf, ''), '\D', '', 'g');
  v_conta uuid;
begin
  if length(v_cpf) <> 11 or new.emp_proprietaria_id is null then
    return null;
  end if;
  if new.deletado is true or new.unificado_em_id is not null then
    return null;
  end if;
  if not exists (
    select 1
      from public.diretoria_integrantes i
     where i.emp_proprietaria_id = new.emp_proprietaria_id
       and i.usuario_id is null
       and regexp_replace(coalesce(i.cpf, ''), '\D', '', 'g') = v_cpf
  ) then
    return null;
  end if;

  v_conta := public.diretoria_conta_preferida_por_cpf(new.emp_proprietaria_id, v_cpf);
  if v_conta is null then
    return null;
  end if;

  update public.diretoria_integrantes i
     set usuario_id = v_conta,
         updated_at = now()
   where i.emp_proprietaria_id = new.emp_proprietaria_id
     and i.usuario_id is null
     and regexp_replace(coalesce(i.cpf, ''), '\D', '', 'g') = v_cpf;
  return null;
end
$$;

comment on function public.diretoria_ligar_integrantes_pelo_cpf() is
  'Gatilho de usuarios: liga ao usuário os integrantes da diretoria sem conta que têm o mesmo CPF.';

revoke all on function public.diretoria_ligar_integrantes_pelo_cpf() from public, anon, authenticated;

drop trigger if exists diretoria_ligar_integrantes_pelo_cpf on public.usuarios;
create trigger diretoria_ligar_integrantes_pelo_cpf
  after insert or update of cpf, auth_user_id, deletado, unificado_em_id on public.usuarios
  for each row execute function public.diretoria_ligar_integrantes_pelo_cpf();

-- Os que já estão soltos.
update public.diretoria_integrantes i
   set usuario_id = public.diretoria_conta_preferida_por_cpf(i.emp_proprietaria_id, regexp_replace(i.cpf, '\D', '', 'g')),
       updated_at = now()
 where i.usuario_id is null
   and length(regexp_replace(coalesce(i.cpf, ''), '\D', '', 'g')) = 11
   and public.diretoria_conta_preferida_por_cpf(i.emp_proprietaria_id, regexp_replace(i.cpf, '\D', '', 'g')) is not null;
