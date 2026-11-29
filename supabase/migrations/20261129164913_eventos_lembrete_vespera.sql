-- Aviso de véspera a todos os confirmados do evento.
--
-- POR QUÊ: pedido de 29/11/2026. O lembrete da véspera (A122) só alcançava os
-- filiados — o "já avisado" ficava no sino do portal, e convidado ou quem se
-- inscreveu pelo link público não tem sino. Quem mais precisa do lembrete (o
-- convidado, que não acompanha o portal) ficava sem. E não havia como
-- desligar o lembrete num evento só.
--
-- COMO:
--  • eventos.lembrete_vespera (padrão: ligado): o evento manda o lembrete na
--    véspera. Desligado, ninguém recebe — nem pelo portal.
--  • eventos_inscricoes.lembrete_vespera_para: o início do evento para o qual
--    a inscrição já foi lembrada. Guardar o início (e não "sim/não") faz o
--    lembrete sair de novo se o evento mudar de data.
--  Idempotente.

alter table public.eventos
  add column if not exists lembrete_vespera boolean not null default true;
comment on column public.eventos.lembrete_vespera is 'Manda aos confirmados, na véspera, o lembrete com data, local e o código de entrada. [lgpd:nenhum]';

alter table public.eventos_inscricoes
  add column if not exists lembrete_vespera_para timestamptz;
comment on column public.eventos_inscricoes.lembrete_vespera_para is 'Início do evento para o qual esta inscrição já recebeu o lembrete da véspera (outra data = lembrar de novo). [lgpd:nenhum]';
