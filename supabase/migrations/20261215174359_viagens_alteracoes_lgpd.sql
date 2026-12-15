-- Etiqueta LGPD dos pedidos de alteração ou cancelamento de viagem
-- (viagens_alteracoes, 20261202020116): a tabela ficou sem a marca e não
-- entrava no ROPA; a resposta da equipe também cita a viagem e a pessoa.

comment on table public.viagens_alteracoes is
  'Pedidos de alteração ou cancelamento feitos por quem viaja (ou por quem pediu) depois que o atendimento começou, com a resposta da equipe de viagens. [lgpd:identificacao|titulares:diretores, funcionários e convidados que viajam]';

comment on column public.viagens_alteracoes.resposta is
  'Resposta da equipe ao marcar como resolvido; vai no aviso a quem pediu. [lgpd:identificacao]';
