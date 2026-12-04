-- Confluir — Congressos: logística e custos (Fase 13)
--
-- POR QUÊ: hospedagem, transporte e o dinheiro do congresso corriam em
-- planilha à parte. A comissão precisa saber quem precisa de quarto e de
-- passagem, mandar isso à equipe de Viagens sem redigitar, comparar o
-- orçamento com o que o projeto já gastou e, quando as entidades dividem as
-- despesas, fechar quanto cada uma deve, com a base do cálculo guardada.
--
-- COMO:
--   congresso_logistica              o que cada participante precisa
--                                    (hospedagem, transporte, alimentação) e
--                                    o pedido de viagem gerado; a situação do
--                                    atendimento é lida da própria viagem
--   congresso_orcamento              linhas do orçamento por categoria, com o
--                                    previsto e se entram no rateio
--   congresso_rateios                cada fechamento do rateio das despesas:
--                                    base, total, as linhas do orçamento como
--                                    estavam, quem fechou; reabrir exige
--                                    motivo (o fechamento antigo fica)
--   congresso_rateio_entidades       o valor de cada entidade no fechamento e
--                                    o pagamento registrado
-- O rateio das despesas é separado da taxa de inscrição (Fase 8A): nunca
-- bloqueia o credenciamento.
-- Idempotente.

create table if not exists public.congresso_logistica (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  participante_id uuid not null references public.congresso_participantes(id) on delete cascade,
  nao_precisa boolean not null default false,
  hospedagem boolean not null default false,
  chegada date,
  saida date,
  quarto text check (quarto is null or quarto in ('individual', 'coletivo', 'tanto_faz')),
  dividir_com text,
  transporte boolean not null default false,
  cidade_origem text,
  modal text check (modal is null or modal in ('aerea', 'rodoviaria', 'tanto_faz')),
  alimentacao text,
  observacoes text,
  informado_por text not null default 'participante' check (informado_por in ('participante', 'comissao', 'entidade')),
  atualizado_em timestamptz not null default now(),
  viagem_id uuid references public.viagens_solicitacoes(id) on delete set null,
  encaminhado_em timestamptz,
  encaminhado_por text,
  encaminhado_por_id uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint congresso_logistica_datas check (chegada is null or saida is null or saida >= chegada)
);
create unique index if not exists congresso_logistica_participante on public.congresso_logistica (participante_id);
create index if not exists congresso_logistica_congresso on public.congresso_logistica (congresso_id);
create index if not exists congresso_logistica_viagem on public.congresso_logistica (viagem_id) where viagem_id is not null;

create table if not exists public.congresso_orcamento (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  categoria text not null check (categoria in ('hospedagem', 'transporte', 'alimentacao', 'local', 'material', 'outros')),
  descricao text not null check (length(trim(descricao)) > 0),
  previsto numeric(14, 2) not null default 0 check (previsto >= 0),
  ratear boolean not null default true,
  ordem integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists congresso_orcamento_congresso on public.congresso_orcamento (congresso_id, ordem);

create table if not exists public.congresso_rateios (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  base text not null check (base in ('inscritos', 'credenciados', 'partes_iguais')),
  origem text not null check (origem in ('previsto', 'informado')),
  total numeric(14, 2) not null check (total >= 0),
  linhas jsonb not null default '[]'::jsonb,
  fechado_por text,
  fechado_por_id uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  reaberto_em timestamptz,
  reaberto_por text,
  motivo_reabertura text,
  constraint congresso_rateios_reabertura check (reaberto_em is null or length(trim(coalesce(motivo_reabertura, ''))) > 0)
);
-- Um só fechamento em vigor por congresso.
create unique index if not exists congresso_rateios_vigente on public.congresso_rateios (congresso_id) where reaberto_em is null;

create table if not exists public.congresso_rateio_entidades (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id) on delete cascade,
  congresso_id uuid not null references public.congressos(id) on delete cascade,
  rateio_id uuid not null references public.congresso_rateios(id) on delete cascade,
  unidade_id uuid references public.congresso_unidades(id) on delete set null,
  entidade text not null,
  quantidade integer not null default 0,
  valor numeric(14, 2) not null check (valor >= 0),
  pago_em date,
  pago_valor numeric(14, 2) check (pago_valor is null or pago_valor >= 0),
  pago_obs text,
  created_at timestamptz not null default now()
);
create index if not exists congresso_rateio_entidades_rateio on public.congresso_rateio_entidades (rateio_id);
create index if not exists congresso_rateio_entidades_unidade on public.congresso_rateio_entidades (unidade_id) where unidade_id is not null;

do $$
declare
  t text;
begin
  foreach t in array array['congresso_logistica', 'congresso_orcamento', 'congresso_rateios', 'congresso_rateio_entidades'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on public.%I', t);
    execute format(
      'create policy tenant_isolation on public.%I to authenticated
         using (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)
         with check (emp_proprietaria_id = ((auth.jwt() ->> ''tenant_id''))::uuid)', t);
    execute format('drop trigger if exists set_emp_from_jwt on public.%I', t);
    execute format('create trigger set_emp_from_jwt before insert on public.%I for each row execute function public.set_emp_from_jwt()', t);
    execute format('revoke all on table public.%I from public, anon', t);
    execute format('grant all on table public.%I to service_role', t);
    execute format('drop trigger if exists auditoria_registrar on public.%I', t);
    execute format('create trigger auditoria_registrar after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;
grant select, insert, update, delete on table public.congresso_logistica, public.congresso_orcamento to authenticated;
grant select, insert, update, delete on table public.congresso_rateios, public.congresso_rateio_entidades to authenticated;

comment on table public.congresso_logistica is 'O que cada participante do congresso precisa de hospedagem e transporte (datas, cidade de origem, quarto individual ou coletivo, alimentação) e o pedido de viagem gerado a partir disso; a situação do atendimento é a da viagem. A restrição alimentar pode revelar saúde ou religião: só quem organiza vê. [lgpd:identificacao|titulares:participantes de congressos]';
comment on column public.congresso_logistica.nao_precisa is 'A pessoa informou que não precisa de hospedagem nem de transporte. [lgpd:nenhum]';
comment on column public.congresso_logistica.hospedagem is 'Precisa de hospedagem. [lgpd:nenhum]';
comment on column public.congresso_logistica.chegada is 'Data de chegada (entrada no hotel). [lgpd:nenhum]';
comment on column public.congresso_logistica.saida is 'Data de saída (do hotel). [lgpd:nenhum]';
comment on column public.congresso_logistica.quarto is 'Quarto individual, coletivo ou tanto faz. [lgpd:nenhum]';
comment on column public.congresso_logistica.dividir_com is 'Com quem prefere dividir o quarto (texto livre). [lgpd:identificacao]';
comment on column public.congresso_logistica.transporte is 'Precisa de passagem. [lgpd:nenhum]';
comment on column public.congresso_logistica.cidade_origem is 'Cidade de onde sai. [lgpd:identificacao]';
comment on column public.congresso_logistica.modal is 'Meio de transporte preferido. [lgpd:nenhum]';
comment on column public.congresso_logistica.alimentacao is 'Restrição alimentar informada pela pessoa. Pode revelar saúde ou religião: mostrar só a quem organiza, nunca à entidade. [lgpd:sensivel_saude]';
comment on column public.congresso_logistica.observacoes is 'Observações sobre a logística. [lgpd:identificacao]';
comment on column public.congresso_logistica.informado_por is 'Quem informou a necessidade: a própria pessoa, a comissão ou a entidade. [lgpd:nenhum]';
comment on column public.congresso_logistica.viagem_id is 'Pedido de viagem gerado no módulo Viagens. [lgpd:nenhum]';
comment on column public.congresso_logistica.encaminhado_por is 'Quem encaminhou à equipe de Viagens. [lgpd:identificacao]';
comment on table public.congresso_orcamento is 'Linhas do orçamento do congresso por categoria, com o valor previsto e se entram no rateio entre as entidades. [lgpd:nenhum]';
comment on column public.congresso_orcamento.descricao is 'Descrição da linha do orçamento. [lgpd:nenhum]';
comment on table public.congresso_rateios is 'Fechamento do rateio das despesas do congresso entre as entidades: a base (inscritos, credenciados ou partes iguais), de onde veio o total (previsto no orçamento ou informado) e quem fechou; reabrir exige motivo e o fechamento antigo fica. [lgpd:identificacao|titulares:usuários do sistema]';
comment on column public.congresso_rateios.linhas is 'Linhas do orçamento que entraram no total, como estavam no fechamento (categoria, descrição, previsto): o demonstrativo não muda se o orçamento for editado depois. [lgpd:nenhum]';
comment on column public.congresso_rateios.fechado_por is 'Quem fechou o rateio. [lgpd:identificacao]';
comment on column public.congresso_rateios.reaberto_por is 'Quem reabriu o rateio. [lgpd:identificacao]';
comment on column public.congresso_rateios.motivo_reabertura is 'Por que o rateio foi reaberto. [lgpd:nenhum]';
comment on table public.congresso_rateio_entidades is 'Quanto cada entidade deve no fechamento do rateio das despesas (com a quantidade que serviu de base) e o pagamento registrado. Não bloqueia o credenciamento. [lgpd:nenhum]';
comment on column public.congresso_rateio_entidades.entidade is 'Nome da entidade no instante do fechamento. [lgpd:nenhum]';
comment on column public.congresso_rateio_entidades.pago_obs is 'Observação do pagamento (ex.: comprovante, forma). [lgpd:nenhum]';
