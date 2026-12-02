-- Confluir — Ficha de filiação assinada dentro do Confluir
--
-- POR QUÊ (revisão da Filiação, item 33): a ficha só podia ser assinada fora,
-- no Assinador gov.br, e é ali que muita gente para. A carta de oposição, o
-- ofício e o RPA já são assinados aqui, com código por e-mail e certificado.
--
-- COMO: (a) o envelope de assinatura passa a aceitar o tipo 'filiacao'
-- (documento_id = filiacao_solicitacoes.id); (b) a entidade escolhe o que
-- aceita. O padrão é só o gov.br: nada muda até alguém ligar.

alter table public.documento_assinaturas drop constraint if exists ck_doc_assinaturas_tipo;
alter table public.documento_assinaturas
  add constraint ck_doc_assinaturas_tipo check (
    documento_tipo is null
    or documento_tipo = any (array['oficio'::text, 'cessao'::text, 'minuta'::text, 'rpa'::text, 'ferias'::text, 'oposicao'::text, 'filiacao'::text])
  ) not valid;

comment on column public.documento_assinaturas.documento_tipo is
  'oficio | cessao | minuta | rpa | ferias | oposicao | filiacao — define de onde sai o conteúdo assinado (documento_id) e o que acontece ao assinar. ferias: documento_id = pessoal_ferias_gozo.id (aviso de férias assinado pelo funcionário). oposicao: documento_id = oposicao_opositor.id (carta de oposição assinada pelo trabalhador no portal). filiacao: documento_id = filiacao_solicitacoes.id (ficha de filiação assinada pelo trabalhador na página da ficha).';

alter table public.empresa
  add column if not exists filiacao_assinatura_ficha text not null default 'govbr';
alter table public.empresa
  drop constraint if exists empresa_filiacao_assinatura_ficha_check;
alter table public.empresa
  add constraint empresa_filiacao_assinatura_ficha_check check (filiacao_assinatura_ficha in ('govbr', 'govbr_ou_confluir'));
comment on column public.empresa.filiacao_assinatura_ficha is
  'Como a ficha de filiação online pode ser assinada: govbr (só o PDF assinado no gov.br) ou govbr_ou_confluir (também na própria página, com código por e-mail).';
