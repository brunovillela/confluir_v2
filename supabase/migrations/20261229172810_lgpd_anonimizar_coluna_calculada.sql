-- Confluir — LGPD: a anonimização de filiado voltou a funcionar (29/12/2026)
--
-- POR QUÊ: anonimizar_filiacao gravava nulo em filiacoes.nome_completo_norm,
-- que é coluna calculada a partir do nome: o Postgres recusa (428C9) e nenhum
-- cadastro era anonimizado. Achado ao testar os encaminhamentos do Jurídico.
--
-- COMO: a mesma função, sem essa linha. O banco recalcula a coluna quando o
-- nome vira "Titular anonimizado". Nada mais muda; os privilégios ficam.
-- Idempotente.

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
