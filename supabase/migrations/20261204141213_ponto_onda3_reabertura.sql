-- PONTO, ONDA 3 DA VARREDURA (04/12/2026): reabertura da justificativa e da ciência.
--
-- POR QUÊ
--   - Item 26: a aprovação valia por pessoa + dia. Se o dia ganhava depois uma
--     ocorrência nova (outra marcação, outro motivo), herdava o "Aprovada" e
--     ninguém justificava a ocorrência nova. Agora o dia volta a pedir
--     justificativa; a rotina diária grava QUANDO isso foi notado e avisa o
--     funcionário — o prazo conta dessa data (sem ela, nasceria vencido).
--   - Item 31: a contestação aceita esperava o espelho mudar para voltar à
--     ciência. Corrigido fora do espelho (horas pagas, ausência), o espelho não
--     mudava e a ciência ficava parada para sempre. O Pessoal passa a poder
--     pedir a nova ciência à mão.
--
-- COMO
--   - pessoal_ponto_justificativas.reaberta_em: quando a rotina notou a
--     ocorrência nova no dia já aprovado (volta a null quando a pessoa reenvia).
--   - pessoal_ponto_ciencias.reaberta_em / reaberta_por: o Pessoal pediu nova
--     ciência depois de aceitar a contestação.
--   Idempotente (add column if not exists).

alter table public.pessoal_ponto_justificativas add column if not exists reaberta_em timestamptz;
comment on column public.pessoal_ponto_justificativas.reaberta_em is
  'Quando o dia já aprovado ganhou uma ocorrência nova e voltou a pedir justificativa (o prazo conta daqui); null ao reenviar. [lgpd:nenhum]';

alter table public.pessoal_ponto_ciencias add column if not exists reaberta_em timestamptz;
comment on column public.pessoal_ponto_ciencias.reaberta_em is
  'Quando o Pessoal, depois de aceitar a contestação e corrigir fora do espelho, pediu a nova ciência do funcionário. [lgpd:nenhum]';

alter table public.pessoal_ponto_ciencias add column if not exists reaberta_por uuid references public.usuarios (id) on delete set null;
comment on column public.pessoal_ponto_ciencias.reaberta_por is
  'Quem do Pessoal pediu a nova ciência. [lgpd:nenhum]';
