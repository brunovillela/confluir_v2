-- Confluir — Congressos: verificação de poderes e mesa diretora (Fase 9)
--
-- POR QUÊ: antes de a plenária se instalar, a comissão de verificação de
-- poderes julga impugnações de credenciais (alguém que não é filiado, que veio
-- pela base errada, que não foi eleito), recursos de quem teve a inscrição
-- recusada ou ficou na lista de espera e pedidos de exceção (demitido sub
-- judice), e lê um parecer com quem está credenciado e com que direito. Hoje
-- isso é papel solto, sem prazo nem registro do que mudou. E a plenária
-- instala uma mesa diretora (indicada, eleita ou referendada), que pode mudar
-- de sessão em sessão e precisa constar da ata e do relatório.
--
-- COMO:
--   congresso_poderes_casos   cada caso da comissão: impugnação, recurso ou
--     pedido de exceção sobre um participante, quem apresentou e por onde
--     (mesa ou link pessoal), o pedido (descredenciar, credenciar, confirmar
--     a inscrição, trocar o papel), a decisão fundamentada, o efeito aplicado
--     (com o estado anterior, para a plenária poder reformar) e o recurso à
--     plenária com a contagem
--   congresso_mesas           composição da mesa do congresso (sessao_id
--     nulo) ou de uma sessão: forma, situação e decisão da plenária
--   congresso_mesa_membros    quem compõe a mesa, com o cargo; quem sai e
--     quem entra no lugar ficam registrados
--   congressos.poderes_*      membros da comissão, texto do parecer e
--     quando foi lido na plenária
-- Idempotente.

create table if not exists public.congresso_poderes_casos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  numero integer not null check (numero > 0),
  tipo text not null check (tipo in ('impugnacao', 'recurso', 'excecao')),
  participante_id uuid not null references public.congresso_participantes(id) on delete cascade,
  pedido text not null default 'outro' check (pedido in ('descredenciar', 'credenciar', 'confirmar', 'trocar_papel', 'outro')),
  papel_pedido_id uuid references public.congresso_papeis(id) on delete set null,
  motivo text not null check (length(trim(motivo)) > 0),
  autor_nome text,
  autor_participante_id uuid references public.congresso_participantes(id) on delete set null,
  canal text not null default 'mesa' check (canal in ('mesa', 'link')),
  registrado_por text,
  situacao text not null default 'aberto' check (situacao in ('aberto', 'deferido', 'indeferido', 'retirado')),
  decisao text,
  decidido_por text,
  decidido_em timestamptz,
  efeito jsonb,
  plenaria text check (plenaria in ('pendente', 'mantida', 'reformada')),
  plenaria_obs text,
  plenaria_favor integer check (plenaria_favor >= 0),
  plenaria_contra integer check (plenaria_contra >= 0),
  plenaria_abstencoes integer check (plenaria_abstencoes >= 0),
  plenaria_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create unique index if not exists congresso_poderes_casos_numero on public.congresso_poderes_casos (congresso_id, numero);
create index if not exists congresso_poderes_casos_participante on public.congresso_poderes_casos (participante_id);

create table if not exists public.congresso_mesas (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  sessao_id uuid references public.congresso_sessoes(id) on delete cascade,
  forma text not null default 'referendada' check (forma in ('indicada', 'eleita', 'referendada', 'aclamada')),
  situacao text not null default 'proposta' check (situacao in ('proposta', 'instalada', 'rejeitada')),
  indicada_por text,
  favor integer check (favor >= 0),
  contra integer check (contra >= 0),
  abstencoes integer check (abstencoes >= 0),
  decidida_em timestamptz,
  obs text,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
-- Uma composição em vigor (proposta ou instalada) por congresso e por sessão; as rejeitadas ficam no histórico.
create unique index if not exists congresso_mesas_vigente
  on public.congresso_mesas (congresso_id, coalesce(sessao_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where situacao <> 'rejeitada';

create table if not exists public.congresso_mesa_membros (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  mesa_id uuid not null references public.congresso_mesas(id) on delete cascade,
  participante_id uuid references public.congresso_participantes(id) on delete set null,
  nome text not null check (length(trim(nome)) > 0),
  cargo text not null check (length(trim(cargo)) > 0),
  ordem integer not null default 0,
  entrou_em timestamptz not null default now(),
  saiu_em timestamptz,
  saida_motivo text,
  substituiu_id uuid references public.congresso_mesa_membros(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists congresso_mesa_membros_mesa on public.congresso_mesa_membros (mesa_id, ordem);

alter table public.congressos
  add column if not exists poderes_comissao text,
  add column if not exists poderes_parecer text,
  add column if not exists poderes_lido_em timestamptz,
  add column if not exists poderes_lido_por text;

do $$
declare
  t text;
begin
  foreach t in array array['congresso_poderes_casos', 'congresso_mesas', 'congresso_mesa_membros'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid) with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)',
      t
    );
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    execute format('revoke all on table public.%I from public, anon', t);
    execute format('grant all on table public.%I to service_role', t);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format('drop trigger if exists auditoria_registrar on public.%I', t);
    execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;

comment on table public.congresso_poderes_casos is 'Casos da comissão de verificação de poderes: impugnação de credencial, recurso contra recusa ou lista de espera e pedido de exceção, com a decisão, o efeito aplicado e o recurso à plenária. [lgpd:sensivel_sindical|titulares:participantes do congresso]';
comment on column public.congresso_poderes_casos.numero is 'Número do caso no congresso (1, 2, 3…), para citar na plenária e na ata. [lgpd:nenhum]';
comment on column public.congresso_poderes_casos.tipo is 'impugnacao (contesta a credencial de alguém), recurso (de quem teve a inscrição ou a credencial negada) ou excecao (pede exceção à regra). [lgpd:nenhum]';
comment on column public.congresso_poderes_casos.pedido is 'O que se pede: descredenciar, credenciar, confirmar a inscrição, trocar o papel ou outro (sem efeito automático). [lgpd:nenhum]';
comment on column public.congresso_poderes_casos.motivo is 'Razões de quem apresentou o caso. [lgpd:sensivel_sindical]';
comment on column public.congresso_poderes_casos.autor_nome is 'Quem apresentou o caso (pessoa, delegação ou chapa). [lgpd:identificacao]';
comment on column public.congresso_poderes_casos.registrado_por is 'Quem registrou o caso no sistema. [lgpd:identificacao]';
comment on column public.congresso_poderes_casos.decisao is 'Fundamentação da decisão da comissão. [lgpd:sensivel_sindical]';
comment on column public.congresso_poderes_casos.decidido_por is 'Quem registrou a decisão. [lgpd:identificacao]';
comment on column public.congresso_poderes_casos.efeito is 'O que a decisão mudou no participante (situação, credencial, papel) e o estado anterior, para a plenária poder reformar. [lgpd:nenhum]';
comment on column public.congresso_poderes_casos.plenaria is 'Recurso à plenária: pendente, mantida (a decisão da comissão vale) ou reformada (desfeita). [lgpd:nenhum]';
comment on column public.congresso_poderes_casos.plenaria_obs is 'Registro da deliberação da plenária sobre o recurso. [lgpd:nenhum]';
comment on table public.congresso_mesas is 'Composição da mesa diretora do congresso (sessão nula) ou de uma sessão: forma (indicada, eleita, referendada, aclamada), situação e a decisão da plenária. [lgpd:nenhum]';
comment on column public.congresso_mesas.indicada_por is 'Quem indicou a composição (comissão organizadora, direção…). [lgpd:nenhum]';
comment on column public.congresso_mesas.obs is 'Registro da decisão da plenária sobre a mesa (ata). [lgpd:nenhum]';
comment on table public.congresso_mesa_membros is 'Quem compõe a mesa diretora, com o cargo; saída e substituição registradas. [lgpd:sensivel_sindical|titulares:membros da mesa diretora]';
comment on column public.congresso_mesa_membros.nome is 'Nome do membro da mesa (participante ou convidado). [lgpd:identificacao]';
comment on column public.congresso_mesa_membros.cargo is 'Função na mesa (coordenação, secretaria, relatoria…). [lgpd:sensivel_sindical]';
comment on column public.congresso_mesa_membros.saida_motivo is 'Por que o membro deixou a mesa. [lgpd:nenhum]';
comment on column public.congressos.poderes_comissao is 'Membros da comissão de verificação de poderes, um por linha. [lgpd:identificacao]';
comment on column public.congressos.poderes_parecer is 'Texto do parecer da comissão de verificação de poderes. [lgpd:nenhum]';
comment on column public.congressos.poderes_lido_em is 'Quando o parecer foi lido na plenária. [lgpd:nenhum]';
comment on column public.congressos.poderes_lido_por is 'Quem registrou a leitura do parecer. [lgpd:identificacao]';
