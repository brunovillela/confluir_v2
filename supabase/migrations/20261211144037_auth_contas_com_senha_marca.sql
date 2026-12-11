-- Confluir — Portal do associado: a senha criada por último vale na entrada por CPF (11/12/2026)
--
-- POR QUÊ: cada e-mail do cadastro é uma conta de acesso com a sua senha, e a
-- entrada por CPF e senha confere UMA delas (20261211105351): a do e-mail de
-- sempre, se tiver senha. Quem esqueceu a senha e criou outra pelo código do
-- e-mail da empresa ("Esqueci minha senha") gravava a nova na conta da
-- empresa — e a entrada seguia conferindo a senha antiga do e-mail de sempre.
-- Agora o servidor guarda, POR CPF no tenant, a conta em que a senha foi
-- gravada por último, e a entrada confere essa conta. A marca é do CPF, não
-- da conta: um e-mail dividido entre dois cadastros não leva a entrada de um
-- para a conta do outro, e a marca não se perde quando o vínculo do CPF
-- (auth_identidades) passa para outra conta numa entrada pelo código.
--
-- COMO:
--  1. auth_senhas_portal (emp, cpf) → conta e quando. Uma linha por pessoa.
--     RLS ligado sem policy: só o servidor grava (service role) e só a função
--     abaixo lê. Sem FK para auth.users (como auth_identidades): conta
--     apagada só deixa a linha sem efeito.
--  2. auth_contas_com_senha ganha o tenant e o CPF (opcionais: sem eles, a
--     marca vem falsa — é como o código anterior chama) e a coluna
--     senha_do_cpf. As colunas de retorno mudam: drop + create, e privilégios
--     e comentário refeitos (função nova nasce executável por public).
--     Continua só para o service_role, só contas com senha, confirmadas e não
--     banidas, e no máximo dez e-mails.
--  3. auth_cadastros_do_email: as fichas do tenant com um e-mail, achadas
--     pelo "esqueleto" (só letras, números e @) — a correção de digitação do
--     envio (lib/email-cadastro.ts: espaço, ponto repetido, pontuação nas
--     pontas) não muda o esqueleto, então ninguém fica de fora; a conferência
--     exata é no servidor. Para saber de que CPF é a senha gravada (e se o
--     e-mail é dividido). Só service_role; no máximo 200 fichas.
--  4. anonimizar_filiacao apaga também a linha do CPF anonimizado (mesmo
--     corpo da linha de base, com o bloco novo; create or replace mantém os
--     privilégios).
-- Idempotente.

-- 1. A conta da última senha, por CPF ----------------------------------------
create table if not exists public.auth_senhas_portal (
  emp_proprietaria_id uuid not null references public.empresa(id),
  cpf text not null check (cpf ~ '^[0-9]{11}$'),
  auth_user_id uuid not null,
  gravada_em timestamptz not null default now(),
  primary key (emp_proprietaria_id, cpf)
);

alter table public.auth_senhas_portal enable row level security;
revoke all on table public.auth_senhas_portal from public, anon, authenticated;
grant select, insert, update, delete on table public.auth_senhas_portal to service_role;

comment on table public.auth_senhas_portal is
  'A conta de acesso em que o filiado gravou a senha por último (portal ou link de senha), por CPF no tenant: a entrada por CPF e senha confere essa conta. Só o servidor grava; só a função auth_contas_com_senha lê. [lgpd:identificacao|titulares:filiados]';
comment on column public.auth_senhas_portal.cpf is '[lgpd:identificacao]';
comment on column public.auth_senhas_portal.auth_user_id is 'Conta de acesso (e-mail) que recebeu a senha.';
comment on column public.auth_senhas_portal.gravada_em is 'Quando a senha foi gravada.';

-- 2. A consulta da entrada --------------------------------------------------
drop function if exists public.auth_contas_com_senha(text[]);
drop function if exists public.auth_contas_com_senha(text[], uuid);
drop function if exists public.auth_contas_com_senha(text[], uuid, text);

create function public.auth_contas_com_senha(p_emails text[], p_emp uuid default null, p_cpf text default null)
returns table (email text, auth_user_id uuid, senha_do_cpf boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    lower(u.email)::text,
    u.id,
    coalesce(s.auth_user_id = u.id, false)
  from auth.users u
  left join public.auth_senhas_portal s
    on p_emp is not null
   and s.emp_proprietaria_id = p_emp
   and s.cpf = regexp_replace(coalesce(p_cpf, ''), '[^0-9]', '', 'g')
  where cardinality(p_emails) <= 10
    and lower(u.email) in (select lower(trim(e)) from unnest(p_emails) as e)
    and coalesce(u.encrypted_password, '') <> ''
    and u.deleted_at is null
    and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= now())
$$;

revoke all on function public.auth_contas_com_senha(text[], uuid, text) from public, anon, authenticated;
grant execute on function public.auth_contas_com_senha(text[], uuid, text) to service_role;

comment on function public.auth_contas_com_senha(text[], uuid, text) is
  'Entrada do portal por CPF e senha: dos e-mails do cadastro do filiado (até 10), os que têm conta de acesso com senha, confirmada e não banida, e se é a conta em que este CPF gravou a senha por último no tenant (p_emp, p_cpf). Só service_role.';

-- 3. As fichas de um e-mail ---------------------------------------------------
create or replace function public.auth_cadastros_do_email(p_emp uuid, p_email text)
returns table (cpf text, email_pessoal text, email_corporativo text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with alvo as (
    select regexp_replace(lower(coalesce(p_email, '')), '[^a-z0-9@]', '', 'g') as esqueleto
  )
  select f.cpf::text, f.email_pessoal::text, f.email_corporativo::text
  from public.filiacoes f, alvo
  where p_emp is not null
    and f.emp_proprietaria_id = p_emp
    and f.filiacao_excluida is not true
    and length(alvo.esqueleto) >= 3
    and position('@' in alvo.esqueleto) > 0
    and (
      regexp_replace(lower(coalesce(f.email_pessoal, '')), '[^a-z0-9@]', '', 'g') = alvo.esqueleto
      or regexp_replace(lower(coalesce(f.email_corporativo, '')), '[^a-z0-9@]', '', 'g') = alvo.esqueleto
    )
  limit 200
$$;

revoke all on function public.auth_cadastros_do_email(uuid, text) from public, anon, authenticated;
grant execute on function public.auth_cadastros_do_email(uuid, text) to service_role;

comment on function public.auth_cadastros_do_email(uuid, text) is
  'Portal: as fichas de filiação do tenant cujo e-mail (pessoal ou corporativo) tem o mesmo esqueleto (letras, números e @) do e-mail dado — superconjunto da régua de envio do código; o servidor confere a grafia exata. Para registrar de que CPF é a senha gravada. Só service_role.';

-- 4. Anonimização apaga a linha do CPF ---------------------------------------
create or replace function public.anonimizar_filiacao(p_filiacao_id uuid, p_emp uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  v_cpf      text;
  v_digitos  text;
  v_ids      uuid[];
  n_fil      integer := 0;
  n_tel      integer := 0;
  n_end      integer := 0;
  n_banc     integer := 0;
  n_cont     integer := 0;
  n_ident    integer := 0;
  n_saude    integer := 0;
  n_aceites  integer := 0;
  n_senha    integer := 0;
begin
  select cpf into v_cpf
    from filiacoes
   where id = p_filiacao_id and emp_proprietaria_id = p_emp;
  if not found then
    raise exception 'Filiação % não encontrada no tenant', p_filiacao_id;
  end if;
  v_digitos := nullif(regexp_replace(coalesce(v_cpf, ''), '\D', '', 'g'), '');

  -- Todos os registros da MESMA pessoa (mesmo CPF, qualquer grafia) no tenant.
  if v_digitos is null then
    v_ids := array[p_filiacao_id];
  else
    select coalesce(array_agg(id), array[p_filiacao_id]) into v_ids
      from filiacoes
     where emp_proprietaria_id = p_emp
       and regexp_replace(coalesce(cpf, ''), '\D', '', 'g') = v_digitos;
  end if;

  update filiacoes set
    nome_completo = 'Titular anonimizado',
    nome_social = null,
    nome_completo_norm = null,
    foto = null,
    sexo = null,
    nascimento_data = null,
    nascimento_dia = null,
    nascimento_mes = null,
    telefone_1 = null,
    telefone_1_whatsapp = null,
    telefone_2 = null,
    telefone_2_whatsapp = null,
    email_pessoal = null,
    email_corporativo = null,
    endereco_cep = null,
    endereco_logradouro = null,
    endereco_numero = null,
    endereco_complemento = null,
    endereco_bairro = null,
    endereco_cidade = null,
    endereco_estado = null,
    codigo_verificacao = null,
    slug = null,
    cpf = null,
    recebe_mensagens = false,
    comunicados_optout_em = coalesce(comunicados_optout_em, now()),
    comunicados_optout_origem = coalesce(comunicados_optout_origem, 'secretaria'),
    anonimizada_em = now()
  where id = any (v_ids);
  get diagnostics n_fil = row_count;

  delete from telefones where filiado_id = any (v_ids);
  get diagnostics n_tel = row_count;
  delete from enderecos where filiado_id = any (v_ids);
  get diagnostics n_end = row_count;
  delete from dados_bancarios where filiado_id = any (v_ids);
  get diagnostics n_banc = row_count;
  if to_regclass('public.filiacao_contatos_emergencia') is not null then
    delete from filiacao_contatos_emergencia where filiado_id = any (v_ids);
    get diagnostics n_cont = row_count;
  end if;
  if v_digitos is not null and to_regclass('public.auth_identidades') is not null then
    delete from auth_identidades where emp_proprietaria_id = p_emp and cpf = v_digitos;
    get diagnostics n_ident = row_count;
  end if;
  -- A conta da última senha do portal (20261211144037): sai com a identidade.
  if v_digitos is not null and to_regclass('public.auth_senhas_portal') is not null then
    delete from auth_senhas_portal where emp_proprietaria_id = p_emp and cpf = v_digitos;
    get diagnostics n_senha = row_count;
    n_ident := n_ident + n_senha;
  end if;
  if to_regclass('public.filiacao_tl_aceites') is not null then
    update filiacao_tl_aceites set cpf = null, ip = null, user_agent = null
     where emp_proprietaria_id = p_emp and (filiacao_id = any (v_ids) or (v_digitos is not null and cpf = v_digitos));
    get diagnostics n_aceites = row_count;
  end if;
  -- Acervo de saúde: fica retido com identidade própria (cifrada pela
  -- aplicação antes desta chamada); o vínculo com o cadastro é cortado.
  if to_regclass('public.saude_assistidos') is not null then
    update saude_assistidos set filiado_id = null where filiado_id = any (v_ids);
    get diagnostics n_saude = row_count;
  end if;

  return jsonb_build_object(
    'ids', to_jsonb(v_ids),
    'filiacoes', n_fil,
    'telefones', n_tel,
    'enderecos', n_end,
    'dados_bancarios', n_banc,
    'contatos_emergencia', n_cont,
    'identidades_acesso', n_ident,
    'aceites', n_aceites,
    'saude_desvinculados', n_saude
  );
end;
$$;
