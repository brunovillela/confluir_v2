-- Confluir — Conferência automática conhece a Reunião de trabalhadores (19/12/2026)
--
-- POR QUÊ: a migração 20261219132006_votacao_reuniao_resultado criou o
-- resultado lançado das reuniões (voto_reuniao_contagem), que o encerramento
-- congela em voto_resultado_final. A verificação C5 de votacao_conferencia
-- ("resultado congelado = votos atuais") só somava votos digitais e urnas
-- físicas: toda reunião encerrada sairia como divergente no livro da apuração.
--
-- COMO: recria votacao_conferencia igual à de 20261019083424_votacao_integridade,
-- com um CTE "reuniao" somado ao "atual" da C5. Nada mais muda. Idempotente.

create or replace function public.votacao_conferencia(p_assembleia_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_emp uuid;
  v_rodada uuid;
  v_ass uuid[];
  v_votantes integer;
  v_part integer;
  v_c2 integer;
  v_com_eleitor integer;
  v_com_hora integer;
  v_sep_ligado integer;
  v_cpf_duplo integer;
  v_compr_rep integer;
  v_encerradas integer;
  v_c5 integer;
  v_hash_total integer;
  v_hash_dif integer;
  v_lista jsonb := '[]'::jsonb;
begin
  select a.emp_proprietaria_id, a.rod_assembleia_id into v_emp, v_rodada
    from public.voto_assembleias a where a.id = p_assembleia_id;
  if v_emp is null then
    return null;
  end if;
  -- Escopo: as assembleias da rodada (ou só esta, no legado sem rodada).
  select array_agg(a.id) into v_ass
    from public.voto_assembleias a
   where a.emp_proprietaria_id = v_emp
     and (a.id = p_assembleia_id or (v_rodada is not null and a.rod_assembleia_id = v_rodada));

  -- C1. Participação × votos: votantes pelos votos = soma, por assembleia, da
  -- pergunta mais votada menos os votos em separado (que não estão na lista).
  if v_rodada is not null then
    select coalesce(sum(greatest(pa.mx - coalesce(s.n, 0), 0)), 0)::int into v_votantes
      from (select assembleia_id, max(n) mx
              from (select v.assembleia_id, v.pergunta_id, count(*) n
                      from public.voto_online v
                     where v.assembleia_id = any (v_ass) and v.bubble_id is null
                     group by 1, 2) pp
             group by 1) pa
      left join (select s.assembleia_id, count(*) n
                   from public.voto_em_separado s
                  where s.assembleia_id = any (v_ass) and s.votou_em is not null
                  group by 1) s on s.assembleia_id = pa.assembleia_id;
    select count(*)::int into v_part
      from public.voto_assembleias_aptos ap
     where ap.rod_assembleia_id = v_rodada
       and ap.hora_voto is not null and ap.presenca_em is null;
    v_lista := v_lista || jsonb_build_object('id', 'C1', 'nome', 'Participação × votos',
      'ok', v_votantes = v_part,
      'detalhe', format('votantes pelos votos %s; participações registradas %s', v_votantes, v_part));
  else
    v_lista := v_lista || jsonb_build_object('id', 'C1', 'nome', 'Participação × votos',
      'ok', true, 'detalhe', 'assembleia sem rodada: não se aplica');
  end if;

  -- C2. Toda pergunta da mesma assembleia com o mesmo total.
  select count(*)::int into v_c2
    from (select assembleia_id
            from (select v.assembleia_id, v.pergunta_id, count(*) n
                    from public.voto_online v
                   where v.assembleia_id = any (v_ass) and v.bubble_id is null
                   group by 1, 2) pp
           group by 1 having min(n) <> max(n)) d;
  v_lista := v_lista || jsonb_build_object('id', 'C2', 'nome', 'Perguntas com o mesmo total',
    'ok', v_c2 = 0, 'detalhe', format('%s assembleia(s) com perguntas desiguais', v_c2));

  -- C3. Sigilo.
  select count(*) filter (where v.eleitor_id is not null)::int,
         count(*) filter (where v.created_at <> date_trunc('month', v.created_at)
                             or v.updated_at is distinct from v.created_at)::int,
         count(*) filter (where v.em_separado_id is not null and a.apuracao_encerrada is true)::int
    into v_com_eleitor, v_com_hora, v_sep_ligado
    from public.voto_online v
    join public.voto_assembleias a on a.id = v.assembleia_id
   where v.assembleia_id = any (v_ass);
  v_lista := v_lista || jsonb_build_object('id', 'C3', 'nome', 'Sigilo: voto sem pessoa e sem hora',
    'ok', v_com_eleitor + v_com_hora + v_sep_ligado = 0,
    'detalhe', format('com eleitor %s; com hora %s; em separado ligado após encerrar %s',
                      v_com_eleitor, v_com_hora, v_sep_ligado));

  -- C4. Unicidade.
  select count(*)::int into v_cpf_duplo
    from (select regexp_replace(ap.cpf, '\D', '', 'g')
            from public.voto_assembleias_aptos ap
           where ap.hora_voto is not null and ap.cpf is not null
             and regexp_replace(ap.cpf, '\D', '', 'g') <> ''
             and (ap.rod_assembleia_id = v_rodada
                  or (v_rodada is null and ap.assembleia_id = p_assembleia_id))
           group by 1 having count(*) > 1) d;
  select count(*)::int into v_compr_rep
    from (select ap.comprovante_codigo
            from public.voto_assembleias_aptos ap
           where ap.comprovante_codigo is not null
             and (ap.rod_assembleia_id = v_rodada
                  or (v_rodada is null and ap.assembleia_id = p_assembleia_id))
           group by 1 having count(*) > 1) d;
  v_lista := v_lista || jsonb_build_object('id', 'C4', 'nome', 'Unicidade: um voto por CPF',
    'ok', v_cpf_duplo + v_compr_rep = 0,
    'detalhe', format('CPF com duas participações %s; comprovante repetido %s', v_cpf_duplo, v_compr_rep));

  -- C5. Resultado congelado = contagem atual (digital válido + urnas físicas
  -- + resultado lançado das reuniões de trabalhadores).
  select count(*)::int into v_encerradas
    from public.voto_assembleias a
   where a.id = any (v_ass) and a.apuracao_encerrada is true
     and exists (select 1 from public.voto_resultado_final r where r.assembleia_id = a.id);
  with encerradas as (
    select a.id from public.voto_assembleias a
     where a.id = any (v_ass) and a.apuracao_encerrada is true
       and exists (select 1 from public.voto_resultado_final r where r.assembleia_id = a.id)),
  congelado as (
    select r.assembleia_id, r.pergunta_id, r.opcao_id, sum(r.quantidade)::int q
      from public.voto_resultado_final r join encerradas e on e.id = r.assembleia_id
     where r.tipo = 'opcao' group by 1, 2, 3),
  digital as (
    select v.assembleia_id, v.pergunta_id, v.resposta_id opcao_id, count(*)::int q
      from public.voto_online v join encerradas e on e.id = v.assembleia_id
     where coalesce(v.valido, true) group by 1, 2, 3),
  fisico as (
    select u.assembleia_id, c.pergunta_id, c.opcao_id, sum(c.quantidade)::int q
      from public.voto_apuracao_contagem c
      join public.voto_apuracao_urna au on au.id = c.apuracao_urna_id
      join public.voto_urnas u on u.id = au.urna_id
      join encerradas e on e.id = u.assembleia_id
     where c.tipo = 'opcao' group by 1, 2, 3),
  reuniao as (
    select c.assembleia_id, c.pergunta_id, c.opcao_id, sum(c.quantidade)::int q
      from public.voto_reuniao_contagem c join encerradas e on e.id = c.assembleia_id
     group by 1, 2, 3),
  atual as (
    select assembleia_id, pergunta_id, opcao_id, sum(q)::int q
      from (select * from digital union all select * from fisico union all select * from reuniao) t group by 1, 2, 3)
  select count(*)::int into v_c5
    from congelado c
    full join atual a on a.assembleia_id = c.assembleia_id and a.pergunta_id = c.pergunta_id
                     and a.opcao_id is not distinct from c.opcao_id
   where coalesce(c.q, 0) <> coalesce(a.q, 0);
  v_lista := v_lista || jsonb_build_object('id', 'C5', 'nome', 'Resultado congelado = votos atuais',
    'ok', v_c5 = 0,
    'detalhe', format('%s assembleia(s) encerrada(s) com resultado; %s opção(ões) divergente(s)', v_encerradas, v_c5));

  -- C6. Hash publicado = hash do resultado congelado.
  select count(*)::int,
         count(*) filter (where a.resultado_hash is distinct from
           encode(sha256(convert_to(public.voto_resultado_texto(a.id), 'UTF8')), 'hex'))::int
    into v_hash_total, v_hash_dif
    from public.voto_assembleias a
   where a.id = any (v_ass) and a.apuracao_encerrada is true and a.resultado_hash is not null;
  v_lista := v_lista || jsonb_build_object('id', 'C6', 'nome', 'Hash publicado confere',
    'ok', v_hash_dif = 0,
    'detalhe', format('%s assembleia(s) com hash; %s divergente(s)', v_hash_total, v_hash_dif));

  return jsonb_build_object(
    'gerado_em', now(),
    'rodada_id', v_rodada,
    'ok', not exists (select 1 from jsonb_array_elements(v_lista) e where (e ->> 'ok')::boolean is false),
    'verificacoes', v_lista);
end
$$;
comment on function public.votacao_conferencia(uuid) is
  'Conferência da votação no escopo da rodada da assembleia (dossiê C-5): C1 participação × votos, C2 perguntas com o mesmo total, C3 sigilo, C4 unicidade, C5 resultado congelado = votos atuais (digitais, urnas físicas e reuniões), C6 hash publicado confere. Só números. Mesmas regras de scripts/auditar-votacao.mjs, que continua sendo a conferência independente.';
revoke all on function public.votacao_conferencia(uuid) from public, anon;
grant execute on function public.votacao_conferencia(uuid) to authenticated, service_role;
