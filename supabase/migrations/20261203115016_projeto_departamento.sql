-- Departamento responsável pelo projeto.
--
-- POR QUÊ: pedido de 03/12/2026. O formulário do projeto não tinha
-- departamento: o centro de custo vinha de uma lista com todos os centros, e o
-- projeto não dizia qual departamento responde por ele (os "Departamentos" da
-- página vinham só do sistema antigo, em departamentos_assoc_raw). Agora o
-- departamento é escolhido primeiro e filtra o centro de custo, como em Ajudas
-- e Contratos.
--
-- COMO:
--  • projeto.departamento_id (opcional, set null).
--  • Preenche o dos projetos que já têm centro com o departamento do centro
--    (em 03/12, 120 de 125 projetos; todos os centros deles têm departamento).
--  Idempotente.

alter table public.projeto
  add column if not exists departamento_id uuid references public.empresa_departamentos(id) on delete set null;
create index if not exists projeto_departamento_idx
  on public.projeto (emp_proprietaria_id, departamento_id) where departamento_id is not null;
comment on column public.projeto.departamento_id is 'Departamento responsável pelo projeto; filtra o centro de custo no formulário (o centro é do departamento). [lgpd:nenhum]';

update public.projeto p
   set departamento_id = c.departamento_id
  from public.centros_de_custo c
 where p.departamento_id is null
   and p.centro_custo_id = c.id
   and c.departamento_id is not null;
