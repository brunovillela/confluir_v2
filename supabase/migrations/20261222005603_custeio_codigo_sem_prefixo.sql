-- POR QUÊ: o código dos custeios nascia com o prefixo "CUST-", e as ordens
-- geradas pelo custeio herdavam o prefixo ("CUST-2026.1002.1610.1692-1").
-- Nenhuma outra origem de pagamento tem prefixo; o custeio se distingue só
-- pelo sufixo das parcelas. A aplicação já gera o código sem o prefixo; esta
-- migração tira o prefixo dos custeios e das ordens que já existem.
--
-- COMO: corta os 5 primeiros caracteres de quem começa com "CUST-", no
-- custeio e nas ordens ligadas a um custeio. Não mexe onde o código sem
-- prefixo já existir na mesma entidade (nunca cria repetido). Idempotente:
-- rodar de novo não acha mais nada com o prefixo. Textos já gravados
-- (histórico, avisos) continuam citando o código antigo.

update public.institucional_custeios c
   set codigo = substr(c.codigo, 6)
 where c.codigo like 'CUST-%'
   and not exists (
     select 1 from public.institucional_custeios o
      where o.emp_proprietaria_id = c.emp_proprietaria_id
        and o.codigo = substr(c.codigo, 6)
   );

update public.ordens_pagamento p
   set codigo = substr(p.codigo, 6)
 where p.codigo like 'CUST-%'
   and p.custeio_id is not null
   and not exists (
     select 1 from public.ordens_pagamento o
      where o.emp_proprietaria_id = p.emp_proprietaria_id
        and o.codigo = substr(p.codigo, 6)
   );
