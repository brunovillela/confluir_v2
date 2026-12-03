-- Confluir — Congressos: entidades e cadeia de etapas (Fase 8A)
--
-- POR QUÊ: em conferências e congressos de federação, cada entidade indica
-- a sua delegação com ficha assinada pelo representante legal, paga taxa ou
-- rateio, e as propostas chegam de etapas anteriores com o percentual que
-- obtiveram lá (o Concut só aceitava as que tiveram 20% numa estadual).
-- Hoje isso corre por formulário do Google, PDF por e-mail e planilha.
--
-- COMO:
--   congresso_unidades: link da entidade (só o hash), representante legal,
--     assinatura da indicação (hash da lista, IP, navegador), taxa devida e
--     pagamento registrado
--   congresso_propostas.percentual_origem   % a favor na etapa de origem
--   congresso_propostas.origem_proposta_id  a proposta de origem (rastro)
--   congresso_criancas                      creche: crianças dos participantes
-- Idempotente.

alter table public.congresso_unidades
  add column if not exists token_hash text,
  add column if not exists link_gerado_em timestamptz,
  add column if not exists representante_nome text,
  add column if not exists representante_cpf text,
  add column if not exists representante_cargo text,
  add column if not exists indicacao_assinada_em timestamptz,
  add column if not exists indicacao_hash text,
  add column if not exists indicacao_ip text,
  add column if not exists indicacao_navegador text,
  add column if not exists taxa_paga_em date,
  add column if not exists taxa_paga_valor numeric(12, 2),
  add column if not exists taxa_obs text;
create unique index if not exists congresso_unidades_token on public.congresso_unidades (token_hash) where token_hash is not null;

alter table public.congresso_propostas
  add column if not exists percentual_origem numeric(5, 2),
  add column if not exists origem_proposta_id uuid references public.congresso_propostas(id) on delete set null;
create unique index if not exists congresso_propostas_origem_unica
  on public.congresso_propostas (congresso_id, origem_proposta_id) where origem_proposta_id is not null;

create table if not exists public.congresso_criancas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  participante_id uuid not null references public.congresso_participantes(id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  nascimento date not null,
  cuidados text,
  autorizados text,
  situacao text not null default 'inscrita' check (situacao in ('inscrita', 'confirmada', 'lista_espera', 'cancelada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists congresso_criancas_congresso on public.congresso_criancas (congresso_id, situacao);

do $$
begin
  alter table public.congresso_criancas enable row level security;
  drop policy if exists tenant_isolation on public.congresso_criancas;
  create policy tenant_isolation on public.congresso_criancas to authenticated
    using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid)
    with check (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);
  drop trigger if exists set_emp_from_jwt on public.congresso_criancas;
  create trigger set_emp_from_jwt before insert on public.congresso_criancas for each row execute function public.set_emp_from_jwt();
  revoke all on table public.congresso_criancas from public, anon;
  grant all on table public.congresso_criancas to service_role;
  grant select, insert, update on table public.congresso_criancas to authenticated;
  drop trigger if exists auditoria_registrar on public.congresso_criancas;
  create trigger auditoria_registrar after insert or update or delete on public.congresso_criancas for each row execute function public.registrar_auditoria();
end $$;

comment on column public.congresso_unidades.token_hash is 'SHA-256 do link da entidade (o link em claro só existe na mensagem enviada); gerar de novo invalida o anterior. [lgpd:credencial]';
comment on column public.congresso_unidades.link_gerado_em is 'Quando o link da entidade foi gerado. [lgpd:nenhum]';
comment on column public.congresso_unidades.representante_nome is 'Representante legal que assinou a indicação da delegação. [lgpd:identificacao]';
comment on column public.congresso_unidades.representante_cpf is 'CPF do representante legal que assinou a indicação. [lgpd:identificacao]';
comment on column public.congresso_unidades.representante_cargo is 'Cargo do representante legal na entidade. [lgpd:identificacao]';
comment on column public.congresso_unidades.indicacao_assinada_em is 'Quando o representante assinou a indicação. [lgpd:nenhum]';
comment on column public.congresso_unidades.indicacao_hash is 'SHA-256 da lista indicada no momento da assinatura: se a lista mudar, a assinatura deixa de valer. [lgpd:nenhum]';
comment on column public.congresso_unidades.indicacao_ip is 'IP de onde a indicação foi assinada (prova da assinatura eletrônica). [lgpd:identificacao]';
comment on column public.congresso_unidades.indicacao_navegador is 'Navegador usado na assinatura da indicação. [lgpd:identificacao]';
comment on column public.congresso_unidades.taxa_paga_em is 'Data do pagamento da taxa ou do rateio pela entidade. [lgpd:nenhum]';
comment on column public.congresso_unidades.taxa_paga_valor is 'Valor pago pela entidade. [lgpd:nenhum]';
comment on column public.congresso_unidades.taxa_obs is 'Observação sobre o pagamento (comprovante, isenção). [lgpd:nenhum]';
comment on column public.congresso_propostas.percentual_origem is 'Percentual a favor que a proposta obteve na etapa de origem (quando veio de outra etapa). [lgpd:nenhum]';
comment on column public.congresso_propostas.origem_proposta_id is 'Proposta da etapa anterior de onde esta veio (rastro entre etapas). [lgpd:nenhum]';
comment on table public.congresso_criancas is 'Creche do congresso: crianças dos participantes, idade, cuidados (alergia, medicação) e quem pode buscar. [lgpd:identificacao,sensivel_saude|titulares:crianças filhas de participantes]';
comment on column public.congresso_criancas.nome is 'Nome da criança. [lgpd:identificacao]';
comment on column public.congresso_criancas.nascimento is 'Data de nascimento da criança (idade aceita pela creche). [lgpd:identificacao]';
comment on column public.congresso_criancas.cuidados is 'Cuidados informados pelo responsável: alergia, medicação, necessidade especial. [lgpd:sensivel_saude]';
comment on column public.congresso_criancas.autorizados is 'Quem, além do responsável, pode buscar a criança. [lgpd:identificacao]';
