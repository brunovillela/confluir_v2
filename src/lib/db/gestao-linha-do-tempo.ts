import "server-only"

import { nomesDosUsuarios, texto } from "@/lib/db/comum"
import {
  descreverAvisoEmail,
  descreverMudancaPermissoes,
  ordenarLinhaDoTempo,
  rotuloAcaoGestao,
  type AreaLinhaDoTempo,
  type ItemLinhaDoTempo,
} from "@/lib/gestao-linha-do-tempo"
import { ROTULO_PERMISSAO } from "@/lib/permissoes-catalogo"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * LINHA DO TEMPO DA GESTÃO (29/11/2026). Junta, do mais recente para o mais
 * antigo, o que mudou na Gestão — de quem foi e quando:
 *  - IA e e-mail: gestao_eventos (chave, teto, modelos, controles, conta…);
 *  - avisos automáticos do e-mail (email_avisos);
 *  - acessos: a trilha de auditoria de `permissoes`, `usuario_perfis`,
 *    `perfis` e `perfil_permissoes` (o que cada pessoa ganhou ou perdeu);
 *  - chaves de API criadas e revogadas (api_chaves);
 *  - revisão de acessos: ciclos abertos e encerrados, decisões e tratamentos.
 * Cada fonte é lida com o mesmo limite e o resultado é cortado nele: a lista
 * mostra os N fatos mais recentes do período. Fonte que falha (tabela
 * ausente) só fica de fora.
 */

type Linha = Record<string, unknown>
type Db = Awaited<ReturnType<typeof createAdminClient>>

export type FiltroLinhaDoTempo = { area: AreaLinhaDoTempo | null; de: Date; ate: Date; limite: number }

const iso = (v: unknown) => new Date(String(v)).toISOString()

async function linhas(p: PromiseLike<{ data: unknown; error: unknown }>): Promise<Linha[]> {
  try {
    const { data, error } = await p
    return error ? [] : ((data ?? []) as Linha[])
  } catch {
    return []
  }
}

export async function linhaDoTempoGestao(f: FiltroLinhaDoTempo): Promise<{ itens: ItemLinhaDoTempo[]; cortado: boolean }> {
  const db: Db = await createAdminClient()
  const emp = await tenantAtual()
  const de = f.de.toISOString()
  const ate = f.ate.toISOString()
  const quer = (a: AreaLinhaDoTempo) => !f.area || f.area === a
  const n = f.limite

  const [eventos, avisos, auditoria, chaves, ciclos, itens] = await Promise.all([
    quer("ia") || quer("email") || quer("revisao") || quer("acessos")
      ? linhas(
          (() => {
            let q = db
              .from("gestao_eventos")
              .select("id, criado_em, usuario_id, area, acao, detalhe")
              .eq("emp_proprietaria_id", emp)
              .gte("criado_em", de)
              .lt("criado_em", ate)
              .order("criado_em", { ascending: false })
              .limit(n)
            if (f.area) q = q.eq("area", f.area)
            return q
          })()
        )
      : [],
    quer("email")
      ? linhas(
          db
            .from("email_avisos")
            .select("id, chave, criado_em")
            .eq("emp_proprietaria_id", emp)
            .gte("criado_em", de)
            .lt("criado_em", ate)
            .order("criado_em", { ascending: false })
            .limit(n)
        )
      : [],
    quer("acessos")
      ? linhas(
          db
            .from("auditoria")
            .select("id, tabela, registro_id, operacao, antes, depois, usuario_id, momento")
            .eq("emp_proprietaria_id", emp)
            .in("tabela", ["permissoes", "usuario_perfis", "perfis", "perfil_permissoes"])
            .gte("momento", de)
            .lt("momento", ate)
            .order("id", { ascending: false })
            .limit(n * 2) // parte das linhas de `permissoes` não muda permissão nenhuma e sai
        )
      : [],
    quer("api")
      ? linhas(
          db
            .from("api_chaves")
            .select("id, nome, prefixo, criada_por, created_at, revogada_em")
            .eq("emp_proprietaria_id", emp)
            .or(`and(created_at.gte.${de},created_at.lt.${ate}),and(revogada_em.gte.${de},revogada_em.lt.${ate})`)
            .limit(n)
        )
      : [],
    quer("revisao")
      ? linhas(
          db
            .from("acessos_revisao_ciclos")
            .select("id, titulo, aberto_em, aberto_por, encerrado_em, encerrado_por")
            .eq("emp_proprietaria_id", emp)
            .or(`and(aberto_em.gte.${de},aberto_em.lt.${ate}),and(encerrado_em.gte.${de},encerrado_em.lt.${ate})`)
            .limit(n)
        )
      : [],
    quer("revisao")
      ? linhas(
          db
            .from("acessos_revisao_itens")
            .select("id, ciclo_id, usuario_id, decisao, observacao, decidido_em, decidido_por, tratado_em, tratado_por, tratamento")
            .eq("emp_proprietaria_id", emp)
            .or(`and(decidido_em.gte.${de},decidido_em.lt.${ate}),and(tratado_em.gte.${de},tratado_em.lt.${ate})`)
            .limit(n)
        )
      : [],
  ])

  // Perfis citados (nome) e pessoas (quem fez e quem foi afetado).
  const perfilIds = new Set<string>()
  const pessoas = new Set<string>()
  const add = (v: unknown) => {
    if (v) pessoas.add(String(v))
  }
  for (const l of eventos) add(l.usuario_id)
  // Na alteração, a trilha guarda só os campos mudados: o dono da linha de
  // `permissoes` sai do registro_id (o id da linha).
  const semDono = new Set<string>()
  for (const l of auditoria) {
    add(l.usuario_id)
    const r = (l.depois ?? l.antes ?? {}) as Linha
    add(r.usuario_id)
    if (r.perfil_id) perfilIds.add(String(r.perfil_id))
    if (l.tabela === "permissoes" && !r.usuario_id && l.registro_id) semDono.add(String(l.registro_id))
  }
  const donos = new Map<string, string>()
  if (semDono.size) {
    for (const p of await linhas(db.from("permissoes").select("id, usuario_id").in("id", [...semDono].slice(0, 500)))) {
      if (p.usuario_id) {
        donos.set(String(p.id), String(p.usuario_id))
        add(p.usuario_id)
      }
    }
  }
  // Unificação de cadastros repetidos: a linha de permissões do repetido é
  // apagada e a do cadastro que ficou recebe as permissões — duas linhas na
  // trilha para um fato só. O par vira uma linha (usuarios.unificado_em_id).
  const donoDe = (l: Linha) => {
    const r = (l.depois ?? l.antes ?? {}) as Linha
    return String(r.usuario_id ?? (l.registro_id ? (donos.get(String(l.registro_id)) ?? "") : ""))
  }
  const apagados = [
    ...new Set(auditoria.filter((l) => l.tabela === "permissoes" && l.operacao === "DELETE").map(donoDe).filter(Boolean)),
  ]
  const unificadoEm = new Map<string, string>()
  if (apagados.length) {
    for (const u of await linhas(db.from("usuarios").select("id, unificado_em_id").in("id", apagados.slice(0, 500)))) {
      if (u.unificado_em_id) {
        unificadoEm.set(String(u.id), String(u.unificado_em_id))
        add(u.unificado_em_id)
      }
    }
  }
  /** id da linha apagada → a mudança do cadastro que ficou (gravada no mesmo minuto). */
  const parDaUnificacao = new Map<string, Linha | null>()
  const consumidas = new Set<string>()
  for (const l of auditoria) {
    if (l.tabela !== "permissoes" || l.operacao !== "DELETE") continue
    const ficou = unificadoEm.get(donoDe(l))
    if (!ficou) continue
    const t = new Date(String(l.momento)).getTime()
    const par =
      auditoria.find(
        (x) =>
          x !== l &&
          x.tabela === "permissoes" &&
          x.operacao !== "DELETE" &&
          !consumidas.has(String(x.id)) &&
          donoDe(x) === ficou &&
          Math.abs(new Date(String(x.momento)).getTime() - t) < 120_000
      ) ?? null
    if (par) consumidas.add(String(par.id))
    parDaUnificacao.set(String(l.id), par)
  }
  for (const l of chaves) add(l.criada_por)
  for (const l of ciclos) {
    add(l.aberto_por)
    add(l.encerrado_por)
  }
  for (const l of itens) {
    add(l.usuario_id)
    add(l.decidido_por)
    add(l.tratado_por)
  }
  const [nomes, perfis] = await Promise.all([
    nomesDosUsuarios([...pessoas]),
    perfilIds.size
      ? linhas(db.from("perfis").select("id, nome").in("id", [...perfilIds]))
      : Promise.resolve([] as Linha[]),
  ])
  const nome = (v: unknown) => (v ? (nomes.get(String(v)) ?? "Pessoa sem nome") : null)
  const nomePerfil = new Map(perfis.map((p) => [String(p.id), String(p.nome ?? "perfil")]))

  const saida: ItemLinhaDoTempo[] = []
  const no = (m: unknown) => {
    const t = iso(m)
    return t >= de && t < ate
  }

  for (const l of eventos) {
    const area = l.area === "email" ? "email" : l.area === "revisao" ? "revisao" : l.area === "acessos" ? "acessos" : "ia"
    saida.push({
      id: `ev:${l.id}`,
      momento: iso(l.criado_em),
      area,
      titulo: rotuloAcaoGestao(String(l.acao)),
      detalhe: texto(l.detalhe),
      pessoa: nome(l.usuario_id),
      automatico: false,
      link:
        area === "email"
          ? "/painel/gestao/email"
          : area === "revisao"
            ? "/painel/gestao/usuarios/revisao#periodica"
            : area === "acessos"
              ? "/painel/gestao/usuarios#duas-etapas"
              : "/painel/gestao/ia",
    })
  }

  for (const l of avisos) {
    saida.push({
      id: `av:${l.id}`,
      momento: iso(l.criado_em),
      area: "email",
      titulo: descreverAvisoEmail(String(l.chave)),
      detalhe: "Aviso mandado a quem tem a Gestão do sistema.",
      pessoa: null,
      automatico: true,
      link: "/painel/gestao/email",
    })
  }

  for (const l of auditoria) {
    const tabela = String(l.tabela)
    const op = String(l.operacao)
    const antes = (l.antes ?? null) as Linha | null
    const depois = (l.depois ?? null) as Linha | null
    const r = { ...((depois ?? antes ?? {}) as Linha) }
    if (!r.usuario_id && l.registro_id) r.usuario_id = donos.get(String(l.registro_id)) ?? null
    // Sem autor na trilha: mudança por script ou migração (não é aviso automático).
    const base = { id: `au:${l.id}`, momento: iso(l.momento), area: "acessos" as const, pessoa: nome(l.usuario_id), automatico: false }
    if (tabela === "permissoes" && consumidas.has(String(l.id))) continue
    if (tabela === "permissoes" && parDaUnificacao.has(String(l.id))) {
      const repetido = donoDe(l)
      const ficou = unificadoEm.get(repetido)!
      const par = parDaUnificacao.get(String(l.id))
      const mudanca = par ? descreverMudancaPermissoes(String(par.operacao), (par.antes ?? null) as Linha | null, (par.depois ?? null) as Linha | null) : null
      saida.push({
        ...base,
        titulo: `Unificou o cadastro repetido de ${nome(repetido) ?? "uma pessoa"} em ${nome(ficou) ?? "outro cadastro"}`,
        detalhe:
          mudanca && (mudanca.deu.length || mudanca.tirou.length)
            ? `O acesso passou para o cadastro que ficou (${mudanca.texto}).`
            : "O acesso passou para o cadastro que ficou.",
        link: `/painel/gestao/usuarios/${ficou}`,
      })
      continue
    }
    if (tabela === "permissoes") {
      const m = descreverMudancaPermissoes(op, antes, depois)
      if (op === "UPDATE" && !m.deu.length && !m.tirou.length) continue
      saida.push({ ...base, titulo: `Acesso de ${nome(r.usuario_id) ?? "uma pessoa"}`, detalhe: m.texto, link: r.usuario_id ? `/painel/gestao/usuarios/${r.usuario_id}` : null })
    } else if (tabela === "usuario_perfis") {
      const perfil = nomePerfil.get(String(r.perfil_id)) ?? "um perfil"
      const quem = nome(r.usuario_id) ?? "uma pessoa"
      saida.push({
        ...base,
        titulo: op === "DELETE" ? `Tirou o perfil ${perfil} de ${quem}` : `Deu o perfil ${perfil} a ${quem}`,
        detalhe: null,
        link: r.usuario_id ? `/painel/gestao/usuarios/${r.usuario_id}` : null,
      })
    } else if (tabela === "perfis") {
      const nomeP = String(r.nome ?? "sem nome")
      saida.push({
        ...base,
        titulo: op === "INSERT" ? `Criou o perfil ${nomeP}` : op === "DELETE" ? `Apagou o perfil ${nomeP}` : `Alterou o perfil ${nomeP}`,
        detalhe: null,
        link: "/painel/gestao/usuarios/perfis",
      })
    } else {
      const perfil = nomePerfil.get(String(r.perfil_id)) ?? "um perfil"
      const permissao = ROTULO_PERMISSAO[String(r.chave)] ?? String(r.chave ?? "uma permissão")
      saida.push({
        ...base,
        titulo: `Perfil ${perfil}`,
        detalhe: op === "DELETE" ? `Deixou de dar ${permissao}` : `Passou a dar ${permissao}`,
        link: "/painel/gestao/usuarios/perfis",
      })
    }
  }

  for (const l of chaves) {
    const rotulo = `${String(l.nome ?? "sem nome")}${l.prefixo ? ` (${String(l.prefixo)}…)` : ""}`
    if (l.created_at && no(l.created_at)) {
      saida.push({ id: `api:${l.id}:c`, momento: iso(l.created_at), area: "api", titulo: `Criou a chave de API ${rotulo}`, detalhe: null, pessoa: nome(l.criada_por), automatico: false, link: "/painel/gestao/api" })
    }
    if (l.revogada_em && no(l.revogada_em)) {
      saida.push({ id: `api:${l.id}:r`, momento: iso(l.revogada_em), area: "api", titulo: `Revogou a chave de API ${rotulo}`, detalhe: null, pessoa: null, automatico: false, link: "/painel/gestao/api" })
    }
  }

  const LINK_REVISAO = "/painel/gestao/usuarios/revisao"
  for (const l of ciclos) {
    const t = String(l.titulo ?? "Revisão de acessos")
    if (l.aberto_em && no(l.aberto_em)) {
      saida.push({ id: `rc:${l.id}:a`, momento: iso(l.aberto_em), area: "revisao", titulo: `Abriu a revisão de acessos "${t}"`, detalhe: null, pessoa: nome(l.aberto_por), automatico: !l.aberto_por, link: LINK_REVISAO })
    }
    if (l.encerrado_em && no(l.encerrado_em)) {
      saida.push({ id: `rc:${l.id}:e`, momento: iso(l.encerrado_em), area: "revisao", titulo: `Encerrou a revisão de acessos "${t}"`, detalhe: null, pessoa: nome(l.encerrado_por), automatico: !l.encerrado_por, link: LINK_REVISAO })
    }
  }

  const DECISAO: Record<string, string> = { manter: "manter o acesso", retirar: "retirar o acesso", ajustar: "ajustar o acesso" }
  for (const l of itens) {
    const quem = nome(l.usuario_id) ?? "uma pessoa"
    if (l.decidido_em && no(l.decidido_em)) {
      saida.push({
        id: `ri:${l.id}:d`,
        momento: iso(l.decidido_em),
        area: "revisao",
        titulo: `Revisão: ${DECISAO[String(l.decisao)] ?? String(l.decisao)} de ${quem}`,
        detalhe: texto(l.observacao),
        pessoa: nome(l.decidido_por),
        automatico: false,
        link: LINK_REVISAO,
      })
    }
    if (l.tratado_em && no(l.tratado_em)) {
      saida.push({ id: `ri:${l.id}:t`, momento: iso(l.tratado_em), area: "revisao", titulo: `Resolveu a revisão de ${quem}`, detalhe: texto(l.tratamento), pessoa: nome(l.tratado_por), automatico: false, link: LINK_REVISAO })
    }
  }

  return { itens: ordenarLinhaDoTempo(saida, n), cortado: saida.length > n }
}
