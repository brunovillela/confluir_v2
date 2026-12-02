-- Viagens: quartos divididos, montados no atendimento.
--
-- POR QUÊ: Fase 2 do docs/plano-viagens-quartos.md (10/11/2026). Um quarto
-- duplo ou triplo era uma hospedagem solta por pessoa: a mesma reserva
-- digitada várias vezes e o valor dividido à mão.
--
-- COMO:
--   • viagens_quartos guarda a reserva única (agência, número, hotel, voucher,
--     valor total e critério de divisão); viagens_itens.quarto_id diz quem
--     dorme no quarto;
--   • a reserva e a parte de cada um são copiadas para a hospedagem da pessoa:
--     fatura, rateio e relatórios continuam lendo o item, sem mudança;
--   • viagens_quartos_gravar monta, move e separa numa transação só (mexe em
--     várias viagens ao mesmo tempo) e recusa hospedagem já faturada ou que
--     outra pessoa acabou de mover. Só para o service role.
-- Depende de 20261202020116 (reserva_endereco). Idempotente.

create table if not exists public.viagens_quartos (
  id uuid primary key default gen_random_uuid(),
  emp_proprietaria_id uuid not null references public.empresa(id),
  cidade text,
  checkin date,
  checkout date,
  fornecedor_id uuid references public.empresa(id),
  localizador text,
  reserva_descricao text,
  reserva_endereco text,
  voucher text,
  valor_total numeric(14,2) check (valor_total is null or valor_total >= 0),
  divisao text not null default 'igual' check (divisao in ('igual', 'noites', 'manual')),
  criado_por uuid references public.usuarios(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.viagens_quartos is
  'Quarto de hotel dividido: a reserva e o valor total, registrados uma vez. Os ocupantes são as hospedagens (viagens_itens.quarto_id), cada uma com a sua parte em viagens_itens.valor. [lgpd:identificacao|titulares:diretores, funcionários e convidados que viajam]';
comment on column public.viagens_quartos.localizador is
  'Número da reserva do quarto. [lgpd:identificacao]';
comment on column public.viagens_quartos.reserva_descricao is
  'Detalhes da reserva, em texto livre. [lgpd:identificacao]';
comment on column public.viagens_quartos.voucher is
  'Caminho do voucher no bucket compras (traz o nome dos hóspedes). [lgpd:identificacao]';
comment on column public.viagens_quartos.divisao is
  'Como o valor total se divide entre os ocupantes: igual, noites (proporcional) ou manual.';

alter table public.viagens_itens
  add column if not exists quarto_id uuid references public.viagens_quartos(id) on delete set null;

comment on column public.viagens_itens.quarto_id is
  'Hospedagem: quarto dividido em que a pessoa está; nulo = quarto só dela.';

create index if not exists idx_viagens_itens_quarto
  on public.viagens_itens (quarto_id) where quarto_id is not null;
create index if not exists idx_viagens_quartos_emp
  on public.viagens_quartos (emp_proprietaria_id);
create index if not exists idx_viagens_quartos_fornecedor
  on public.viagens_quartos (fornecedor_id);

alter table public.viagens_quartos enable row level security;

drop policy if exists tenant_isolation on public.viagens_quartos;
create policy tenant_isolation on public.viagens_quartos
  to authenticated
  using (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid)
  with check (emp_proprietaria_id = ((auth.jwt() ->> 'tenant_id'))::uuid);

grant all on table public.viagens_quartos to authenticated;
grant all on table public.viagens_quartos to service_role;

-- p_quartos: [{ id|null, reservado, cidade, checkin, checkout, fornecedor_id,
--   localizador, reserva_descricao, reserva_endereco, voucher, valor_total,
--   divisao, itens: [{ id, de, valor }] }]
-- p_soltos:  [{ id, de, limpar, valor }] — saem do quarto; limpar apaga a
--   reserva (era a do quarto); sem limpar, valor (se vier) substitui o do item.
-- "de" = quarto em que a tela viu a hospedagem (nulo = nenhum).
-- Devolve os ids dos quartos, na ordem de p_quartos.
create or replace function public.viagens_quartos_gravar(
  p_emp uuid,
  p_usuario uuid,
  p_quartos jsonb,
  p_soltos jsonb
)
returns uuid[]
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_q jsonb;
  v_i jsonb;
  v_id uuid;
  v_ids uuid[] := '{}';
  v_item viagens_itens%rowtype;
begin
  -- Trava todas as hospedagens envolvidas, em ordem, e confere cada uma.
  perform 1 from viagens_itens
   where emp_proprietaria_id = p_emp
     and id in (
       select (i ->> 'id')::uuid
         from jsonb_array_elements(p_quartos) q, jsonb_array_elements(q -> 'itens') i
       union
       select (s ->> 'id')::uuid from jsonb_array_elements(p_soltos) s
     )
   order by id
     for update;

  for v_i in
    select i from jsonb_array_elements(p_quartos) q, jsonb_array_elements(q -> 'itens') i
    union all
    select s from jsonb_array_elements(p_soltos) s
  loop
    select * into v_item from viagens_itens
     where id = (v_i ->> 'id')::uuid and emp_proprietaria_id = p_emp and tipo = 'hospedagem';
    if not found then
      raise exception using errcode = 'P0001', message = 'Uma das hospedagens não existe mais — recarregue a página.';
    end if;
    if v_item.fatura_id is not null then
      raise exception using errcode = 'P0001', message = 'Uma das hospedagens já está numa fatura — desfaça a fatura para mudar o quarto.';
    end if;
    if v_item.quarto_id is distinct from (v_i ->> 'de')::uuid then
      raise exception using errcode = 'P0001', message = 'Outra pessoa acabou de mudar este quarto — recarregue a página.';
    end if;
  end loop;

  for v_q in select q from jsonb_array_elements(p_quartos) with ordinality t(q, n) order by n loop
    v_id := (v_q ->> 'id')::uuid;
    if v_id is null then
      insert into viagens_quartos (emp_proprietaria_id, criado_por) values (p_emp, p_usuario)
      returning id into v_id;
    end if;
    update viagens_quartos set
      cidade = v_q ->> 'cidade',
      checkin = (v_q ->> 'checkin')::date,
      checkout = (v_q ->> 'checkout')::date,
      fornecedor_id = (v_q ->> 'fornecedor_id')::uuid,
      localizador = v_q ->> 'localizador',
      reserva_descricao = v_q ->> 'reserva_descricao',
      reserva_endereco = v_q ->> 'reserva_endereco',
      voucher = v_q ->> 'voucher',
      valor_total = (v_q ->> 'valor_total')::numeric,
      divisao = coalesce(v_q ->> 'divisao', 'igual'),
      updated_at = now()
     where id = v_id and emp_proprietaria_id = p_emp;
    if not found then
      raise exception using errcode = 'P0001', message = 'Este quarto não existe mais — recarregue a página.';
    end if;

    for v_i in select i from jsonb_array_elements(v_q -> 'itens') i loop
      if (v_q ->> 'reservado')::boolean then
        update viagens_itens set
          quarto_id = v_id,
          fornecedor_id = (v_q ->> 'fornecedor_id')::uuid,
          localizador = v_q ->> 'localizador',
          reserva_descricao = v_q ->> 'reserva_descricao',
          reserva_endereco = v_q ->> 'reserva_endereco',
          voucher = v_q ->> 'voucher',
          valor = (v_i ->> 'valor')::numeric,
          updated_at = now()
         where id = (v_i ->> 'id')::uuid and emp_proprietaria_id = p_emp;
      else
        update viagens_itens set quarto_id = v_id, updated_at = now()
         where id = (v_i ->> 'id')::uuid and emp_proprietaria_id = p_emp;
      end if;
    end loop;
    v_ids := v_ids || v_id;
  end loop;

  for v_i in select s from jsonb_array_elements(p_soltos) s loop
    if (v_i ->> 'limpar')::boolean then
      update viagens_itens set
        quarto_id = null, fornecedor_id = null, localizador = null,
        reserva_descricao = null, reserva_endereco = null, voucher = null,
        valor = null, updated_at = now()
       where id = (v_i ->> 'id')::uuid and emp_proprietaria_id = p_emp;
    else
      update viagens_itens set
        quarto_id = null,
        valor = coalesce((v_i ->> 'valor')::numeric, valor),
        updated_at = now()
       where id = (v_i ->> 'id')::uuid and emp_proprietaria_id = p_emp;
    end if;
  end loop;

  -- Quarto que ficou sem ninguém não serve para nada.
  delete from viagens_quartos q
   where q.emp_proprietaria_id = p_emp
     and not exists (select 1 from viagens_itens i where i.quarto_id = q.id);

  return v_ids;
end;
$$;

revoke all on function public.viagens_quartos_gravar(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.viagens_quartos_gravar(uuid, uuid, jsonb, jsonb) to service_role;
