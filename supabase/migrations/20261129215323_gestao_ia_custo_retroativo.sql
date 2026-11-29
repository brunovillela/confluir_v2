-- POR QUÊ: Gestão (29/11/2026). Desde o commit 20ade892 o custo de cada
--   chamada de IA é estimado pelos preços oficiais da OpenAI quando a entidade
--   não informou preço próprio (src/lib/ia-precos-referencia.ts). As chamadas
--   gravadas antes disso ficaram sem custo (custo_estimado_usd nulo): na
--   entidade real, que nunca cadastrou preço, eram todas — e o uso por pessoa,
--   o inventário, a planilha e a sugestão de modelo mostravam só tokens.
-- COMO: preenche custo_estimado_usd das chamadas sem custo e com tokens,
--   com a mesma regra de precosDoModelo (src/lib/db/ia-config.ts):
--     1. preço próprio do modelo (ia_config.precos_modelos);
--     2. se for o modelo geral da entidade (ia_config.modelo, ou gpt-5.5, o
--        padrão da plataforma), os preços gerais (preco_*_usd_milhao);
--     3. senão, o preço de referência da OpenAI conferido em 29/11/2026
--        (nome do modelo sem o sufixo de data).
--   Custo = ((entrada − cache) × preço de entrada + cache × preço de cache
--   (ou o de entrada) + saída × preço de saída) ÷ 1.000.000 — a mesma conta de
--   custoEstimado em src/lib/ia.ts. Só toca linha com custo nulo: rodar de
--   novo não muda nada (idempotente). Chamada de modelo sem preço nenhum
--   continua sem custo.

with referencia(modelo, entrada, cache, saida) as (
  values
    ('gpt-5.5', 5::numeric, 0.5::numeric, 30::numeric),
    ('gpt-5.4-mini', 0.75, 0.075, 4.5),
    ('gpt-5.4-nano', 0.2, 0.02, 1.25)
),
alvo as (
  select
    u.id,
    u.tokens_entrada,
    coalesce(u.tokens_entrada_cache, 0) as cacheados,
    u.tokens_saida,
    -- 1. preço próprio do modelo
    case when (c.precos_modelos -> u.modelo ->> 'entrada') is not null and (c.precos_modelos -> u.modelo ->> 'saida') is not null
      then (c.precos_modelos -> u.modelo ->> 'entrada')::numeric end as p_entrada,
    case when (c.precos_modelos -> u.modelo ->> 'entrada') is not null and (c.precos_modelos -> u.modelo ->> 'saida') is not null
      then (c.precos_modelos -> u.modelo ->> 'cache')::numeric end as p_cache,
    case when (c.precos_modelos -> u.modelo ->> 'entrada') is not null and (c.precos_modelos -> u.modelo ->> 'saida') is not null
      then (c.precos_modelos -> u.modelo ->> 'saida')::numeric end as p_saida,
    -- 2. preços gerais, se for o modelo geral
    case when u.modelo = coalesce(nullif(c.modelo, ''), 'gpt-5.5') and c.preco_entrada_usd_milhao is not null and c.preco_saida_usd_milhao is not null
      then c.preco_entrada_usd_milhao end as g_entrada,
    case when u.modelo = coalesce(nullif(c.modelo, ''), 'gpt-5.5') and c.preco_entrada_usd_milhao is not null and c.preco_saida_usd_milhao is not null
      then c.preco_entrada_cache_usd_milhao end as g_cache,
    case when u.modelo = coalesce(nullif(c.modelo, ''), 'gpt-5.5') and c.preco_entrada_usd_milhao is not null and c.preco_saida_usd_milhao is not null
      then c.preco_saida_usd_milhao end as g_saida,
    -- 3. referência
    r.entrada as r_entrada,
    r.cache as r_cache,
    r.saida as r_saida
  from public.ia_uso u
  left join public.ia_config c on c.emp_proprietaria_id = u.emp_proprietaria_id
  left join referencia r on r.modelo = regexp_replace(lower(btrim(u.modelo)), '-\d{4}-\d{2}-\d{2}$', '')
  where u.custo_estimado_usd is null
    and (coalesce(u.tokens_entrada, 0) > 0 or coalesce(u.tokens_saida, 0) > 0)
),
preco as (
  select
    id, tokens_entrada, cacheados, tokens_saida,
    case when p_entrada is not null then p_entrada when g_entrada is not null then g_entrada else r_entrada end as entrada,
    case when p_entrada is not null then p_cache when g_entrada is not null then g_cache else r_cache end as cache,
    case when p_entrada is not null then p_saida when g_entrada is not null then g_saida else r_saida end as saida
  from alvo
)
update public.ia_uso u
   set custo_estimado_usd = round(
         ((coalesce(p.tokens_entrada, 0) - p.cacheados) * p.entrada
          + p.cacheados * coalesce(p.cache, p.entrada)
          + coalesce(p.tokens_saida, 0) * p.saida) / 1000000.0,
         6)
  from preco p
 where u.id = p.id
   and u.custo_estimado_usd is null
   and p.entrada is not null
   and p.saida is not null;
