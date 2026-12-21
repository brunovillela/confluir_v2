-- Confluir — Custeio institucional: ver todos os lançamentos × só os próprios
--
-- POR QUÊ: o custeio passa a ter dois níveis de acesso (pedido de 21/12/2026).
-- Quem lança sem o nível superior vê só os custeios que ele mesmo cadastrou;
-- quem tem o nível superior vê os lançamentos de todos. Os perfis são
-- grant-only, então o nível novo é o superior: a falta dele restringe.
--
-- COMO:
--  1. permissoes.custeio_institucional_todos. Na transição, quem já tinha
--     qualquer permissão de custeio (na linha própria ou num perfil) recebe a
--     nova, para ninguém deixar de ver o que via; a entidade tira de quem deve
--     ver só os próprios.
--  2. A mesma chave entra nos perfis que já tinham alguma chave de custeio.
-- Idempotente.

do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'permissoes' and column_name = 'custeio_institucional_todos'
  ) then
    alter table public.permissoes add column custeio_institucional_todos boolean default false;
    update public.permissoes
       set custeio_institucional_todos = true
     where custeio_institucional = true
        or custeio_institucional_edicao = true
        or custeio_institucional_autorizacao = true;
  end if;
end $$;
comment on column public.permissoes.custeio_institucional_todos is 'Custeio institucional: ver os lançamentos de todos. Sem ela, quem lança vê só os custeios que cadastrou. [lgpd:nenhum]';

insert into public.perfil_permissoes (perfil_id, emp_proprietaria_id, chave)
select distinct pp.perfil_id, pp.emp_proprietaria_id, 'custeio_institucional_todos'
  from public.perfil_permissoes pp
 where pp.chave in ('custeio_institucional', 'custeio_institucional_edicao', 'custeio_institucional_autorizacao')
   and not exists (
     select 1 from public.perfil_permissoes x
      where x.perfil_id = pp.perfil_id and x.chave = 'custeio_institucional_todos'
   );
