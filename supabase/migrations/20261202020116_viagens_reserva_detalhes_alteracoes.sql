-- Viagens: dados estruturados da reserva, lembrete antes da viagem e pedidos
-- de alteração ou cancelamento de quem viaja.
--
-- POR QUÊ (revisão de 01/12/2026, blocos 3 e 4):
--   • horário reservado do voo/ônibus e endereço do hotel ficavam só no texto
--     livre "Detalhes da reserva" — sem eles não dá para gerar o arquivo de
--     calendário (.ics) nem lembrar a pessoa com o horário certo;
--   • ninguém era lembrado da viagem na véspera;
--   • depois que a equipe começa a atender, quem viaja não tinha como pedir
--     alteração ou cancelamento pelo sistema (só por fora).
--
-- COMO:
--   • viagens_itens ganha reserva_partida / reserva_chegada (hora),
--     reserva_chegada_data (chegada em outro dia) e reserva_endereco (hotel);
--   • viagens_solicitacoes.lembrete_em marca o lembrete já enviado;
--   • viagens_alteracoes guarda cada pedido de alteração/cancelamento e a
--     resposta da equipe (histórico da viagem).
-- Idempotente.

alter table public.viagens_itens
  add column if not exists reserva_partida time,
  add column if not exists reserva_chegada time,
  add column if not exists reserva_chegada_data date,
  add column if not exists reserva_endereco text;

comment on column public.viagens_itens.reserva_partida is
  'Passagem: horário de saída reservado (o pedido fica em saida_hora).';
comment on column public.viagens_itens.reserva_chegada is
  'Passagem: horário de chegada reservado.';
comment on column public.viagens_itens.reserva_chegada_data is
  'Passagem: data da chegada quando cai em outro dia (ônibus ou voo noturno); nula = mesmo dia.';
comment on column public.viagens_itens.reserva_endereco is
  'Hospedagem: nome e endereço do hotel reservado.';

alter table public.viagens_solicitacoes
  add column if not exists lembrete_em timestamptz;

comment on column public.viagens_solicitacoes.lembrete_em is
  'Quando saiu o lembrete da véspera a quem viaja (rotina diária); nulo = ainda não saiu.';

create table if not exists public.viagens_alteracoes (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  solicitacao_id uuid not null references public.viagens_solicitacoes(id) on delete cascade,
  tipo text not null check (tipo in ('alteracao', 'cancelamento')),
  texto text not null check (char_length(texto) between 1 and 2000),
  pedido_por uuid references public.usuarios(id),
  created_at timestamptz not null default now(),
  resolvido_em timestamptz,
  resolvido_por uuid references public.usuarios(id),
  resposta text check (resposta is null or char_length(resposta) <= 2000)
);

comment on table public.viagens_alteracoes is
  'Pedidos de alteração ou cancelamento feitos por quem viaja (ou por quem pediu) depois que o atendimento começou, com a resposta da equipe de viagens.';
comment on column public.viagens_alteracoes.texto is
  'O que a pessoa quer mudar, em texto livre. [lgpd:identificacao]';
comment on column public.viagens_alteracoes.resposta is
  'Resposta da equipe ao marcar como resolvido; vai no aviso a quem pediu.';

create index if not exists idx_viagens_alteracoes_solicitacao
  on public.viagens_alteracoes (solicitacao_id);
create index if not exists idx_viagens_alteracoes_abertas
  on public.viagens_alteracoes (emp_proprietaria_id)
  where resolvido_em is null;

alter table public.viagens_alteracoes enable row level security;

drop policy if exists tenant_isolation on public.viagens_alteracoes;
create policy tenant_isolation on public.viagens_alteracoes
  to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid)
  with check (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);

grant all on table public.viagens_alteracoes to authenticated;
grant all on table public.viagens_alteracoes to service_role;
