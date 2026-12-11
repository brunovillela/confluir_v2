-- Confluir — Pessoal: contatos de emergência do funcionário (11/12/2026)
--
-- POR QUÊ: o relatório de funcionários não tinha de onde tirar "quem avisar"
-- em caso de acidente ou mal súbito no trabalho. Os contatos de emergência
-- existentes são do filiado (filiacao_contatos_emergencia, pela filiação e
-- pelo CPF, com etiqueta sindical) e da ficha da diretoria; funcionário não
-- tinha onde cadastrar.
--
-- COMO (src/lib/db/pessoal-contatos-emergencia.ts lê e grava):
--   pessoal_contatos_emergencia ... um por contato do funcionário (usuarios):
--                                   nome, telefone (só dígitos), vínculo
--                                   (parentesco) e a origem — 'painel' (a
--                                   gestão do Pessoal, na ficha) ou 'perfil'
--                                   (o próprio funcionário, em Meu perfil).
-- Até 5 por pessoa (conferido no código, como no filiado).
-- RLS tenant_isolation, set_emp_from_jwt e auditoria. Idempotente.

create table if not exists public.pessoal_contatos_emergencia (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  funcionario_id uuid not null references public.usuarios(id) on delete cascade,
  nome text not null,
  telefone text not null,
  vinculo text,
  origem text not null default 'painel',
  atualizado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint pessoal_contatos_emergencia_origem_check check (origem in ('painel', 'perfil')),
  constraint pessoal_contatos_emergencia_nome_check check (char_length(nome) between 2 and 120),
  constraint pessoal_contatos_emergencia_telefone_check check (telefone ~ '^[0-9]{10,11}$')
);

create index if not exists pessoal_contatos_emergencia_funcionario_idx
  on public.pessoal_contatos_emergencia (emp_proprietaria_id, funcionario_id);

do $$
declare t text := 'pessoal_contatos_emergencia';
begin
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists tenant_isolation on public.%I', t);
  execute format(
    'create policy tenant_isolation on public.%I to authenticated
       using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)
       with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)', t);
  execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
  execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
  execute format('revoke all on table public.%I from public, anon', t);
  execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
  execute format('grant all on table public.%I to service_role', t);
  execute format('drop trigger if exists auditoria_registrar on public.%I', t);
  execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
end $$;

comment on table public.pessoal_contatos_emergencia is 'Contatos de emergência do funcionário (nome, telefone e parentesco): quem avisar em caso de acidente ou urgência no trabalho. Cadastrados pela gestão do Pessoal ou pelo próprio funcionário em Meu perfil. [lgpd:identificacao|titulares:funcionarios e terceiros indicados (familiares)]';
comment on column public.pessoal_contatos_emergencia.funcionario_id is 'O funcionário dono do contato. [lgpd:identificacao]';
comment on column public.pessoal_contatos_emergencia.nome is 'Nome do contato (terceiro indicado pelo funcionário). [lgpd:identificacao]';
comment on column public.pessoal_contatos_emergencia.telefone is 'Telefone do contato, só dígitos, com DDD. [lgpd:identificacao]';
comment on column public.pessoal_contatos_emergencia.vinculo is 'Parentesco ou relação com o funcionário. [lgpd:identificacao]';
comment on column public.pessoal_contatos_emergencia.origem is 'Quem cadastrou: painel (gestão do Pessoal) ou perfil (o próprio funcionário).';
comment on column public.pessoal_contatos_emergencia.atualizado_por is 'Quem gravou por último. [lgpd:identificacao]';
