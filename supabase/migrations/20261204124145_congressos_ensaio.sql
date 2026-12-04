-- Confluir — Congressos: ensaio geral (Fase 14)
--
-- POR QUÊ: o plano pede um ensaio com a mesa e a relatoria um mês antes do
-- congresso. Ensaiar no congresso de verdade suja a presença, as moções e a
-- memória; ensaiar em papel não treina ninguém no sistema. O ensaio é um
-- congresso de treino copiado do real, com participantes fictícios, que se
-- apaga inteiro quando acaba.
--
-- COMO (colunas em congressos):
--   ensaio            marca o congresso de treino; nunca muda depois de criado
--   ensaio_de         o congresso real de onde veio a cópia
--   ensaio_inicio /   o dia do ensaio: o congresso real tem as datas pelo
--   ensaio_termino    evento ligado, e o ensaio não liga evento (os prazos e
--                     as sessões andam para esse dia)
--   ensaio_semente    gera os links pessoais dos participantes fictícios, para
--                     reimprimir as fichas com QR (só o hash do link fica no
--                     participante, como sempre)
-- Travas no banco, não só na tela:
--   - só um ensaio pode ser apagado (fora a exclusão do tenant inteiro; é o único caminho de exclusão de
--     congresso; tudo do ensaio sai em cascata);
--   - ensaio não liga evento, não abre inscrição pública e não vira etapa de
--     congresso real;
--   - participante de ensaio não tem e-mail, CPF, telefone, ficha de filiado
--     nem login: dado de gente de verdade não entra no treino.
-- Idempotente.

alter table public.congressos add column if not exists ensaio boolean not null default false;
alter table public.congressos add column if not exists ensaio_de uuid references public.congressos(id) on delete set null;
alter table public.congressos add column if not exists ensaio_inicio timestamptz;
alter table public.congressos add column if not exists ensaio_termino timestamptz;
alter table public.congressos add column if not exists ensaio_semente text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'congressos_ensaio_coerente') then
    alter table public.congressos add constraint congressos_ensaio_coerente check (
      (ensaio and evento_id is null and not inscricao_publica)
      or (not ensaio and ensaio_de is null and ensaio_inicio is null and ensaio_termino is null and ensaio_semente is null)
    );
  end if;
  if not exists (select 1 from pg_constraint where conname = 'congressos_ensaio_periodo') then
    alter table public.congressos add constraint congressos_ensaio_periodo check (ensaio_termino is null or ensaio_inicio is null or ensaio_termino >= ensaio_inicio);
  end if;
end $$;

create index if not exists congressos_ensaio_de_idx on public.congressos (ensaio_de) where ensaio_de is not null;

-- Só ensaio se apaga; a marca não muda; congresso real não aponta para ensaio.
create or replace function public.congressos_trava_ensaio() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    -- A exclusão do tenant inteiro (cascata de empresa) continua possível.
    if not old.ensaio and exists (select 1 from public.empresa e where e.id = old.emp_proprietaria_id) then
      raise exception 'Só um ensaio pode ser apagado.';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and new.ensaio is distinct from old.ensaio then
    raise exception 'Um congresso não vira ensaio nem deixa de ser ensaio.';
  end if;
  if not new.ensaio and exists (
    select 1 from public.congressos e
    where e.ensaio and e.id in (new.etapa_anterior_id, new.etapa_seguinte_id)
  ) then
    raise exception 'Um ensaio não pode ser etapa de um congresso de verdade.';
  end if;
  return new;
end;
$$;

drop trigger if exists congressos_trava_ensaio on public.congressos;
create trigger congressos_trava_ensaio
  before insert or update or delete on public.congressos
  for each row execute function public.congressos_trava_ensaio();

-- Participante de ensaio é fictício.
create or replace function public.congresso_participantes_ensaio_ficticio() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (new.email is not null or new.cpf is not null or new.telefone is not null or new.filiacao_id is not null or new.usuario_id is not null)
     and exists (select 1 from public.congressos c where c.id = new.congresso_id and c.ensaio) then
    raise exception 'No ensaio só entram participantes fictícios: sem e-mail, CPF, telefone, ficha ou login.';
  end if;
  return new;
end;
$$;

drop trigger if exists congresso_participantes_ensaio_ficticio on public.congresso_participantes;
create trigger congresso_participantes_ensaio_ficticio
  before insert or update on public.congresso_participantes
  for each row execute function public.congresso_participantes_ensaio_ficticio();

revoke all on function public.congressos_trava_ensaio() from public, anon, authenticated;
revoke all on function public.congresso_participantes_ensaio_ficticio() from public, anon, authenticated;

comment on column public.congressos.ensaio is 'Congresso de treino (ensaio geral), com participantes fictícios; não muda depois de criado e é o único congresso que pode ser apagado. [lgpd:nenhum]';
comment on column public.congressos.ensaio_de is 'Congresso real de onde o ensaio foi copiado. [lgpd:nenhum]';
comment on column public.congressos.ensaio_inicio is 'Início do ensaio (o congresso real tem as datas pelo evento; o ensaio não liga evento). [lgpd:nenhum]';
comment on column public.congressos.ensaio_termino is 'Fim do ensaio. [lgpd:nenhum]';
comment on column public.congressos.ensaio_semente is 'Semente dos links pessoais dos participantes fictícios do ensaio, para reimprimir as fichas com QR (participantes fictícios; segredo, nunca exportar). [lgpd:credencial]';
