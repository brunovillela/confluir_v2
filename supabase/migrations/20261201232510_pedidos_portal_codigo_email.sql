-- Confluir — Filiação: pedidos do portal (desfiliação, mudança de emprego) e
-- troca do e-mail de acesso com código
--
-- POR QUÊ (revisão do módulo Filiação, itens 32 e 34, 01/12/2026):
--  32. O pedido de desfiliação era texto livre num atendimento comum: o motivo
--      se perdia (985 vínculos encerrados sem motivo; o churn depende dele) e
--      nada iniciava a desfiliação — alguém tinha de notar o atendimento e
--      mudar a condição à mão.
--  34. O filiado não informava mudança de emprego pelo portal (a maior causa
--      de desconto perdido) nem trocava o e-mail de acesso: o portal mandava
--      pedir à secretaria, porque um e-mail digitado errado trancaria a pessoa
--      do lado de fora.
--
-- COMO:
--  a. filiacao_solicitacoes_portal: o pedido estruturado (tipo desfiliacao ou
--     emprego, os dados do formulário, o atendimento que acompanha) e a
--     resolução da equipe (aplicado ou arquivado, quem e quando). A equipe
--     trata pela ficha do filiado e pela lista de pedidos.
--  b. portal_codigos_email: o código de 6 dígitos (só o hash) enviado ao NOVO
--     e-mail; a troca só vale com ele — o e-mail errado não chega a ser gravado.
-- Leitura pelo tenant (RLS); escrita pelo service role. Idempotente.

-- ── a. Pedidos do portal ────────────────────────────────────────────────────
create table if not exists public.filiacao_solicitacoes_portal (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  filiacao_id uuid not null references public.filiacoes(id) on delete cascade,
  tipo text not null check (tipo in ('desfiliacao', 'emprego')),
  dados jsonb not null default '{}'::jsonb,
  atendimento_id uuid,
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aplicado', 'arquivado')),
  resolucao text,
  resolvido_em timestamptz,
  resolvido_por uuid,
  created_at timestamptz not null default now()
);
create index if not exists filiacao_solicitacoes_portal_pendentes_idx
  on public.filiacao_solicitacoes_portal (emp_proprietaria_id, situacao, created_at);
create index if not exists filiacao_solicitacoes_portal_filiacao_idx
  on public.filiacao_solicitacoes_portal (filiacao_id);

alter table public.filiacao_solicitacoes_portal enable row level security;
drop policy if exists tenant_isolation on public.filiacao_solicitacoes_portal;
create policy tenant_isolation on public.filiacao_solicitacoes_portal for select to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);
grant select on table public.filiacao_solicitacoes_portal to authenticated;
grant all on table public.filiacao_solicitacoes_portal to service_role;

comment on table public.filiacao_solicitacoes_portal is 'Pedidos que o filiado faz pelo portal e a equipe trata: desfiliação (motivo) e mudança de emprego (empresa, matrícula, lotação, admissão). [lgpd:sensivel_sindical|titulares:filiados]';
comment on column public.filiacao_solicitacoes_portal.tipo is 'desfiliacao ou emprego. [lgpd:sensivel_sindical]';
comment on column public.filiacao_solicitacoes_portal.dados is 'O que a pessoa informou: motivo e detalhe da desfiliação; ou empresa, matrícula, cargo, lotação, admissão e saída da anterior. [lgpd:sensivel_sindical|trabalhista]';
comment on column public.filiacao_solicitacoes_portal.atendimento_id is 'O atendimento do portal aberto junto, onde a conversa segue.';
comment on column public.filiacao_solicitacoes_portal.situacao is 'pendente, aplicado (a equipe fez a mudança) ou arquivado (não se aplica, ou a pessoa desistiu).';
comment on column public.filiacao_solicitacoes_portal.resolucao is 'O que a equipe fez ou por que arquivou. [lgpd:sensivel_sindical]';
comment on column public.filiacao_solicitacoes_portal.resolvido_por is 'Quem tratou. [lgpd:identificacao]';

-- ── b. Código da troca do e-mail de acesso ──────────────────────────────────
create table if not exists public.portal_codigos_email (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  filiacao_id uuid not null references public.filiacoes(id) on delete cascade,
  email text not null,
  codigo_hash text not null,
  expira_em timestamptz not null,
  tentativas integer not null default 0,
  usado_em timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists portal_codigos_email_filiacao_idx
  on public.portal_codigos_email (filiacao_id, created_at desc);

alter table public.portal_codigos_email enable row level security;
drop policy if exists tenant_isolation on public.portal_codigos_email;
create policy tenant_isolation on public.portal_codigos_email for select to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);
grant select on table public.portal_codigos_email to authenticated;
grant all on table public.portal_codigos_email to service_role;

comment on table public.portal_codigos_email is 'Códigos de confirmação da troca do e-mail de acesso no portal (o código vai ao e-mail novo; vale 15 minutos e 5 tentativas). [lgpd:identificacao|titulares:filiados]';
comment on column public.portal_codigos_email.email is 'O e-mail novo que a pessoa quer usar. [lgpd:identificacao]';
comment on column public.portal_codigos_email.codigo_hash is 'Hash do código enviado (o código em si não é guardado). [lgpd:credencial]';
comment on column public.portal_codigos_email.tentativas is 'Tentativas erradas (5 esgotam o código).';
comment on column public.portal_codigos_email.usado_em is 'Quando o código confirmou a troca.';
