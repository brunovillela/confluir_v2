-- E-mails do cadastro sempre em minúsculas e sem espaço nas pontas (10/12/2026).
--
-- POR QUÊ: o bloqueio de envio (email_bloqueios), o registro dos envios e as
-- contas de acesso guardam o endereço em minúsculas, mas ~390 fichas de
-- filiado e ~490 vínculos tinham o e-mail com maiúscula ou espaço sobrando.
-- A Gestão › E-mail procura o endereço exato (a busca solta custa ~1,5 s a
-- cada 50 endereços) e não achava esses cadastros; o mesmo endereço também
-- aparecia com duas grafias.
--
-- COMO: gatilhos BEFORE INSERT/UPDATE que gravam lower(trim(e-mail)) — vazio
-- vira null — em filiacoes (email_pessoal, email_corporativo),
-- vinculos_trabalhistas (email_corporativo) e emails (email). Não corrige
-- digitação nem adivinha endereço: só caixa e espaços. Depois, acerta o que já
-- existe; nas fichas o carimbo updated_at é preservado (a mudança não é uma
-- atualização cadastral da pessoa) e a auditoria registra cada linha.
-- Idempotente.

create or replace function public.normalizar_email_texto(v text)
returns text
language sql
immutable
set search_path = ''
as $$ select nullif(lower(btrim(v)), '') $$;

create or replace function public.filiacoes_normalizar_emails()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email_pessoal := public.normalizar_email_texto(new.email_pessoal);
  new.email_corporativo := public.normalizar_email_texto(new.email_corporativo);
  return new;
end
$$;

create or replace function public.vinculos_normalizar_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email_corporativo := public.normalizar_email_texto(new.email_corporativo);
  return new;
end
$$;

create or replace function public.emails_normalizar_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := public.normalizar_email_texto(new.email);
  return new;
end
$$;

drop trigger if exists filiacoes_normalizar_emails on public.filiacoes;
create trigger filiacoes_normalizar_emails
  before insert or update of email_pessoal, email_corporativo on public.filiacoes
  for each row execute function public.filiacoes_normalizar_emails();

drop trigger if exists vinculos_normalizar_email on public.vinculos_trabalhistas;
create trigger vinculos_normalizar_email
  before insert or update of email_corporativo on public.vinculos_trabalhistas
  for each row execute function public.vinculos_normalizar_email();

drop trigger if exists emails_normalizar_email on public.emails;
create trigger emails_normalizar_email
  before insert or update of email on public.emails
  for each row execute function public.emails_normalizar_email();

-- O que já existe. Nas fichas, sem mexer no updated_at.
alter table public.filiacoes disable trigger trg_filiacoes_updated_at;
update public.filiacoes
   set email_pessoal = public.normalizar_email_texto(email_pessoal),
       email_corporativo = public.normalizar_email_texto(email_corporativo)
 where email_pessoal is distinct from public.normalizar_email_texto(email_pessoal)
    or email_corporativo is distinct from public.normalizar_email_texto(email_corporativo);
alter table public.filiacoes enable trigger trg_filiacoes_updated_at;

update public.vinculos_trabalhistas
   set email_corporativo = public.normalizar_email_texto(email_corporativo)
 where email_corporativo is distinct from public.normalizar_email_texto(email_corporativo);

update public.emails
   set email = public.normalizar_email_texto(email)
 where email is distinct from public.normalizar_email_texto(email);

comment on function public.normalizar_email_texto(text) is 'E-mail como o sistema compara: minúsculas, sem espaço nas pontas; vazio vira null.';
