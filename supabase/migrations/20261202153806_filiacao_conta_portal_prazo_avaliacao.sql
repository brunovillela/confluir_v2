-- Confluir — Conta bancária pedida pelo filiado no portal e prazo da avaliação
--
-- POR QUÊ (revisão da Filiação, itens 31 e 34): (a) o filiado não tinha como
-- cadastrar a conta do reembolso pelo portal; o funcionário e o diretor já
-- fazem isso no Meu perfil, com a confirmação do Financeiro. O pedido só
-- aceitava dono usuário, e o filiado do portal não é usuário do painel.
-- (b) a ficha de filiação em avaliação não tinha prazo, então ninguém sabia
-- qual estava atrasada.
--
-- COMO: (a) financeiro_dados_bancarios_alteracoes ganha filiado_id, e
-- usuario_id deixa de ser obrigatório: o pedido tem um dono, um ou outro.
-- (b) empresa.filiacao_prazo_avaliacao_dias (dias corridos, padrão 5).

alter table public.financeiro_dados_bancarios_alteracoes
  add column if not exists filiado_id uuid references public.filiacoes(id) on delete cascade;
alter table public.financeiro_dados_bancarios_alteracoes
  alter column usuario_id drop not null;
alter table public.financeiro_dados_bancarios_alteracoes
  drop constraint if exists financeiro_dados_bancarios_alteracoes_dono_check;
alter table public.financeiro_dados_bancarios_alteracoes
  add constraint financeiro_dados_bancarios_alteracoes_dono_check check (num_nonnulls(usuario_id, filiado_id) = 1);
create index if not exists financeiro_dados_bancarios_alteracoes_filiado_idx
  on public.financeiro_dados_bancarios_alteracoes (filiado_id, created_at desc) where filiado_id is not null;

comment on table public.financeiro_dados_bancarios_alteracoes is 'Inclusões, alterações e exclusões de conta bancária pedidas pelo próprio funcionário ou diretor no Meu perfil, ou pelo filiado no portal: só valem depois que o Financeiro confirma (selo "Financeiro ciente"); ficam como histórico. [lgpd:identificacao,financeiro|titulares:funcionários, diretores e filiados]';
comment on column public.financeiro_dados_bancarios_alteracoes.usuario_id is 'Quem pediu, o dono da conta, quando é funcionário ou diretor. [lgpd:identificacao]';
comment on column public.financeiro_dados_bancarios_alteracoes.filiado_id is 'Quem pediu, o dono da conta, quando é filiado pelo portal. [lgpd:identificacao,sensivel_sindical]';

alter table public.empresa
  add column if not exists filiacao_prazo_avaliacao_dias integer not null default 5;
alter table public.empresa
  drop constraint if exists empresa_filiacao_prazo_avaliacao_check;
alter table public.empresa
  add constraint empresa_filiacao_prazo_avaliacao_check check (filiacao_prazo_avaliacao_dias between 1 and 60);
comment on column public.empresa.filiacao_prazo_avaliacao_dias is 'Dias corridos que a entidade se dá para avaliar a ficha de filiação enviada; passado o prazo, a ficha conta como atrasada.';
