-- Confluir — Filiação: e-mail informado na Oposição aguardando a confirmação
-- da equipe (pedido do portal do tipo "email")
--
-- POR QUÊ (análise da Área do associado de 10/12/2026, item 1; decisão do
-- dono de 15/12/2026): o filiado ativo sem e-mail no cadastro entra na
-- Oposição à contribuição informando nome, nascimento e um e-mail. Até aqui o
-- e-mail ia direto para a ficha — e, com ele, a Área do associado inteira, as
-- votações e os próximos códigos de acesso. Quem soubesse o nome e o
-- nascimento de um colega sem e-mail tomava a conta dele. Cada entidade passa
-- a escolher (Filiados › Área do associado › Contribuição assistencial) se o
-- e-mail entra direto no cadastro, como antes, ou se aguarda a equipe
-- confirmar — valendo, até lá, só para a Oposição.
--
-- COMO: o e-mail que aguarda vira um pedido do portal do tipo "email" (a
-- mesma fila de Pedidos do portal, com aviso à equipe e o cartão na ficha). O
-- pedido guarda o e-mail, a conta de acesso que provou a posse dele com o
-- código, como a identidade foi conferida e o nascimento informado; a ficha
-- só muda quando a equipe confirma. Só alarga a restrição do tipo: o código
-- de hoje não grava esse tipo enquanto a opção estiver no padrão.

alter table public.filiacao_solicitacoes_portal
  drop constraint if exists filiacao_solicitacoes_portal_tipo_check;
alter table public.filiacao_solicitacoes_portal
  add constraint filiacao_solicitacoes_portal_tipo_check
  check (tipo in ('desfiliacao', 'emprego', 'email'));

comment on table public.filiacao_solicitacoes_portal is 'Pedidos que o filiado faz pelo portal e a equipe trata: desfiliação (motivo), mudança de emprego (empresa, matrícula, lotação, admissão) e e-mail informado na Oposição à contribuição aguardando confirmação. [lgpd:sensivel_sindical,trabalhista,identificacao|titulares:filiados]';
comment on column public.filiacao_solicitacoes_portal.tipo is 'desfiliacao, emprego ou email (e-mail informado na Oposição, aguardando a equipe confirmar). [lgpd:sensivel_sindical]';
comment on column public.filiacao_solicitacoes_portal.dados is 'O que a pessoa informou: motivo e detalhe da desfiliação; empresa, matrícula, cargo, lotação, admissão e saída da anterior; ou o e-mail, a conta de acesso que confirmou o código, como a identidade foi conferida e o nascimento informado. [lgpd:sensivel_sindical,trabalhista,identificacao]';
