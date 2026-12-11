-- Confluir — Portal do associado: qual conta do filiado tem senha (11/12/2026)
--
-- POR QUÊ: cada e-mail do cadastro é uma conta de acesso própria, e desde
-- 27/11 o código de acesso vai para até três e-mails (o pessoal e o da
-- empresa). Quem cria a senha depois de entrar pelo código do e-mail da
-- empresa grava a senha na conta DESSE e-mail; a entrada por CPF e senha
-- tentava sempre o primeiro e-mail do cadastro e respondia "CPF ou senha
-- incorretos" (e ainda contava para o bloqueio). A entrada só pode tentar UMA
-- conta por envio (o token do captcha é de uso único), então precisa saber,
-- antes, em qual delas a senha está. A API do Auth não diz isso.
--
-- COMO: função de leitura, só para o service_role, que recebe os e-mails do
-- cadastro (no máximo dez) e devolve os que têm conta com senha, com o id da
-- conta. Conta banida (a que saiu de uma unificação de usuários) não conta:
-- o Auth recusaria a entrada nela. Conta com e-mail não confirmado também não:
-- o sistema só cria contas confirmadas, e uma sem confirmação não prova que
-- o e-mail é de quem a criou (nem pode tomar o lugar da conta de verdade).
-- Não devolve nada além disso (nem o hash).
-- Idempotente.

create or replace function public.auth_contas_com_senha(p_emails text[])
returns table (email text, auth_user_id uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select lower(u.email)::text, u.id
  from auth.users u
  where cardinality(p_emails) <= 10
    and lower(u.email) in (select lower(trim(e)) from unnest(p_emails) as e)
    and coalesce(u.encrypted_password, '') <> ''
    and u.deleted_at is null
    and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= now())
$$;

revoke all on function public.auth_contas_com_senha(text[]) from public, anon, authenticated;
grant execute on function public.auth_contas_com_senha(text[]) to service_role;

comment on function public.auth_contas_com_senha(text[]) is
  'Entrada do portal por CPF e senha: dos e-mails do cadastro do filiado (até 10), os que têm conta de acesso com senha, confirmada e não banida. Só service_role.';
