import "server-only"

import { enderecoBloqueado, registrarEventoEmail } from "@/lib/db/email-controles"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { anotarNoProntuario } from "@/lib/db/prontuario"
import { emailValido } from "@/lib/email-cadastro"
import { normEmail, ordenarOrigens, origemEditavel, rotuloOrigem, type OrigemEmail } from "@/lib/email-bloqueios-origem"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * ONDE ESTÁ O E-MAIL BLOQUEADO (Gestão › E-mail, 10/12/2026). Procura cada
 * endereço bloqueado nos cadastros (lib/email-bloqueios-origem.ts explica
 * quais e por quê) e corrige ou exclui o endereço onde a Gestão pode.
 *
 * A ficha do filiado tem ~2% dos e-mails com maiúscula ou espaço sobrando.
 * A busca solta (ilike) acha esses, mas custa ~1,5 s a cada 50 endereços na
 * base real (sem índice no e-mail): só vale para a correção de um endereço
 * (`solto`). A tela e a planilha comparam exato, em minúsculas.
 * Falha de leitura lança erro: melhor "não deu para conferir" que um
 * "não encontrado" falso.
 */

const FATIA = 50
type Linha = Record<string, unknown>

const fatias = <T,>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null)
/** Endereço seguro para entrar num filtro `or` do PostgREST. */
const seguroNoFiltro = (e: string) => !/[,()"*\\]/.test(e)

function conferir<T extends { error: unknown }>(r: T, onde: string): T {
  if (r.error) {
    console.error("origens do e-mail bloqueado:", onde, r.error)
    throw new Error("Não foi possível conferir os cadastros agora. Tente de novo em instantes.")
  }
  return r
}

export async function origensDosEnderecos(enderecos: string[], solto = false): Promise<Map<string, OrigemEmail[]>> {
  const alvo = [...new Set(enderecos.map(normEmail).filter(Boolean))]
  const mapa = new Map<string, OrigemEmail[]>(alvo.map((e) => [e, []]))
  if (alvo.length === 0) return mapa
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const pegar = (endereco: unknown, o: OrigemEmail) => {
    const lista = mapa.get(normEmail(endereco))
    if (lista && !lista.some((x) => x.tipo === o.tipo && x.id === o.id)) lista.push(o)
  }

  for (const fatia of fatias(alvo, FATIA)) {
    const fichaSelect = "id, nome_completo, email_pessoal, email_corporativo"
    const soltos = fatia.filter(seguroNoFiltro)
    const filtroSolto = soltos.flatMap((e) => [`email_pessoal.ilike.*${e}*`, `email_corporativo.ilike.*${e}*`]).join(",")
    const [fichasP, fichasC, extras, vinculos, usuarios, aptosC, aptosE, opositores, eventos, naoFiliados] = await Promise.all([
      solto && filtroSolto
        ? admin.from("filiacoes").select(fichaSelect).eq("emp_proprietaria_id", emp).or(filtroSolto).limit(2000)
        : admin.from("filiacoes").select(fichaSelect).eq("emp_proprietaria_id", emp).in("email_pessoal", fatia).limit(2000),
      solto ? Promise.resolve({ data: [] as Linha[], error: null }) : admin.from("filiacoes").select(fichaSelect).eq("emp_proprietaria_id", emp).in("email_corporativo", fatia).limit(2000),
      admin.from("emails").select("id, email, filiado_id, usuario_id").eq("emp_proprietaria_id", emp).in("email", fatia).limit(2000),
      admin.from("vinculos_trabalhistas").select("id, filiado_id, trabalhador_id, email_corporativo").eq("emp_proprietaria_id", emp).in("email_corporativo", fatia).limit(2000),
      admin.from("usuarios").select("id, nome_completo, email").eq("emp_proprietaria_id", emp).in("email", fatia).limit(2000),
      admin.from("voto_assembleias_aptos").select("id, nome_completo, email_corporativo").eq("emp_proprietaria_id", emp).in("email_corporativo", fatia).limit(2000),
      admin.from("voto_assembleias_aptos").select("id, nome_completo, email_contato").eq("emp_proprietaria_id", emp).in("email_contato", fatia).limit(2000),
      admin.from("oposicao_opositor").select("id, nome_completo, email").eq("emp_proprietaria_id", emp).in("email", fatia).limit(2000),
      admin.from("eventos_inscricoes").select("id, nome, email, evento_id").eq("emp_proprietaria_id", emp).in("email", fatia).limit(2000),
      admin.from("portal_nao_filiado").select("id, nome, email").eq("emp_proprietaria_id", emp).in("email", fatia).limit(2000),
    ])

    const nomes = ["fichas", "fichas", "outros e-mails", "vínculos", "usuários", "votação", "votação", "oposição", "eventos", "portal"]
    ;[fichasP, fichasC, extras, vinculos, usuarios, aptosC, aptosE, opositores, eventos, naoFiliados].forEach((r, i) => conferir(r, nomes[i]))
    for (const f of [...(fichasP.data ?? []), ...(fichasC.data ?? [])] as Linha[]) {
      const id = String(f.id)
      const base = { id, nome: str(f.nome_completo), href: `/painel/filiados/${id}`, filiacaoId: id }
      pegar(f.email_pessoal, { ...base, tipo: "filiado_pessoal" })
      pegar(f.email_corporativo, { ...base, tipo: "filiado_corporativo" })
    }

    // Nomes dos filiados e usuários que só aparecem pelos e-mails extras ou pelo vínculo.
    const extrasL = (extras.data ?? []) as Linha[]
    const vinculosL = (vinculos.data ?? []) as Linha[]
    const idsFiliado = [...new Set([...extrasL, ...vinculosL].map((l) => str(l.filiado_id)).filter((x): x is string => !!x))]
    const idsUsuario = [...new Set([...extrasL.map((l) => str(l.usuario_id)), ...vinculosL.map((l) => str(l.trabalhador_id))].filter((x): x is string => !!x))]
    const [nomesF, nomesU] = await Promise.all([
      idsFiliado.length ? admin.from("filiacoes").select("id, nome_completo").in("id", idsFiliado) : Promise.resolve({ data: [] as Linha[], error: null }),
      idsUsuario.length ? admin.from("usuarios").select("id, nome_completo").in("id", idsUsuario) : Promise.resolve({ data: [] as Linha[], error: null }),
    ])
    conferir(nomesF, "nomes dos filiados")
    conferir(nomesU, "nomes dos usuários")
    const nomeF = new Map(((nomesF.data ?? []) as Linha[]).map((l) => [String(l.id), str(l.nome_completo)]))
    const nomeU = new Map(((nomesU.data ?? []) as Linha[]).map((l) => [String(l.id), str(l.nome_completo)]))

    for (const e of extrasL) {
      const fil = str(e.filiado_id)
      const usu = str(e.usuario_id)
      if (fil) pegar(e.email, { tipo: "filiado_contato", id: String(e.id), nome: nomeF.get(fil) ?? null, href: `/painel/filiados/${fil}`, filiacaoId: fil })
      else if (usu) pegar(e.email, { tipo: "usuario_contato", id: String(e.id), nome: nomeU.get(usu) ?? null, href: `/painel/gestao/usuarios/${usu}` })
    }
    for (const v of vinculosL) {
      // Vínculo de filiado (ficha do filiado) ou de funcionário da entidade (Pessoal).
      const fil = str(v.filiado_id)
      const trab = str(v.trabalhador_id)
      const nome = fil ? (nomeF.get(fil) ?? null) : trab ? (nomeU.get(trab) ?? null) : null
      const href = fil ? `/painel/filiados/${fil}` : trab ? `/painel/pessoal/${trab}` : null
      pegar(v.email_corporativo, { tipo: "vinculo", id: String(v.id), nome, href, filiacaoId: fil })
    }
    for (const u of (usuarios.data ?? []) as Linha[]) {
      pegar(u.email, { tipo: "usuario", id: String(u.id), nome: str(u.nome_completo), href: `/painel/gestao/usuarios/${String(u.id)}` })
    }
    for (const a of (aptosC.data ?? []) as Linha[]) pegar(a.email_corporativo, { tipo: "apto", id: String(a.id), nome: str(a.nome_completo), href: null })
    for (const a of (aptosE.data ?? []) as Linha[]) pegar(a.email_contato, { tipo: "apto", id: String(a.id), nome: str(a.nome_completo), href: null })
    for (const o of (opositores.data ?? []) as Linha[]) pegar(o.email, { tipo: "opositor", id: String(o.id), nome: str(o.nome_completo), href: null })
    for (const i of (eventos.data ?? []) as Linha[]) {
      pegar(i.email, { tipo: "evento", id: String(i.id), nome: str(i.nome), href: i.evento_id ? `/painel/eventos/${String(i.evento_id)}` : null })
    }
    for (const n of (naoFiliados.data ?? []) as Linha[]) pegar(n.email, { tipo: "portal_nao_filiado", id: String(n.id), nome: str(n.nome), href: null })
  }

  // A mesma pessoa votou em várias assembleias: uma linha por nome basta.
  for (const [e, lista] of mapa) {
    const vistos = new Set<string>()
    const limpa = lista.filter((o) => {
      if (o.tipo !== "apto") return true
      const k = (o.nome ?? o.id).toLowerCase()
      if (vistos.has(k)) return false
      vistos.add(k)
      return true
    })
    mapa.set(e, ordenarOrigens(limpa))
  }
  return mapa
}

/**
 * Troca (`novo`) ou exclui (`novo` null) o endereço em todos os cadastros
 * editáveis onde ele aparece. O bloqueio do endereço antigo continua.
 */
export async function corrigirEmailBloqueado(endereco: string, novo: string | null, usuarioId: string): Promise<{ erro?: string; ok?: string }> {
  const antigo = normEmail(endereco)
  const novoN = novo === null ? null : normEmail(novo)
  if (!antigo) return { erro: "Endereço inválido." }
  if (novoN !== null) {
    if (!emailValido(novoN)) return { erro: "O novo e-mail não parece válido. Confira e tente de novo." }
    if (novoN === antigo) return { erro: "O novo e-mail é igual ao bloqueado." }
  }
  const emp = await tenantAtual()
  const admin = await createAdminClient()

  if (novoN !== null) {
    if (await enderecoBloqueado(emp, novoN)) return { erro: "O novo e-mail também está bloqueado. Use outro endereço ou libere-o antes." }
  }

  let todas: OrigemEmail[]
  try {
    todas = (await origensDosEnderecos([antigo], true)).get(antigo) ?? []
  } catch (e) {
    return { erro: mensagemErro(e) }
  }
  const origens = todas.filter((o) => origemEditavel(o.tipo))
  if (origens.length === 0) return { erro: "Esse endereço não está em nenhum cadastro que dê para corrigir daqui." }

  const notas = new Map<string, string[]>()
  const anotar = (fil: string | null | undefined, txt: string) => {
    if (!fil) return
    notas.set(fil, [...(notas.get(fil) ?? []), txt])
  }
  let feitos = 0
  for (const o of origens) {
    let error: { message: string } | null = null
    let count: number | null = null
    if (o.tipo === "filiado_pessoal" || o.tipo === "filiado_corporativo") {
      const col = o.tipo === "filiado_pessoal" ? "email_pessoal" : "email_corporativo"
      ;({ error, count } = await admin.from("filiacoes").update({ [col]: novoN }, { count: "exact" }).eq("id", o.id).eq("emp_proprietaria_id", emp))
    } else if (o.tipo === "vinculo") {
      ;({ error, count } = await admin.from("vinculos_trabalhistas").update({ email_corporativo: novoN }, { count: "exact" }).eq("id", o.id).eq("emp_proprietaria_id", emp))
    } else if (o.tipo === "filiado_contato" || o.tipo === "usuario_contato") {
      ;({ error, count } =
        novoN === null
          ? await admin.from("emails").delete({ count: "exact" }).eq("id", o.id).eq("emp_proprietaria_id", emp)
          : await admin.from("emails").update({ email: novoN }, { count: "exact" }).eq("id", o.id).eq("emp_proprietaria_id", emp))
    }
    if (error) {
      console.error("corrigir e-mail bloqueado:", o.tipo, error)
      return { erro: `Parte da correção não foi gravada (${rotuloOrigem(o.tipo)}): ${mensagemErro(error)}${feitos ? ` Os ${feitos} cadastros anteriores já foram corrigidos.` : ""}` }
    }
    if (!count) continue // nada mudou (já corrigido por outra pessoa, ou sem acesso): não conta nem anota
    feitos++
    anotar(o.filiacaoId, `${rotuloOrigem(o.tipo)}: ${antigo} → ${novoN ?? "excluído"}`)
  }

  if (feitos === 0) return { erro: "Nada foi alterado: o endereço já não estava nesses cadastros. Recarregue a página." }
  for (const [fil, linhas] of notas) {
    await anotarNoProntuario({
      filiacaoId: fil,
      tipo: "Atualização cadastral",
      descricao: `E-mail bloqueado para envios ${novoN ? "corrigido" : "excluído"} pela Gestão › E-mail. ${linhas.join("; ")}.`,
      usuarioId,
    })
  }
  await registrarEventoEmail(emp, novoN ? "email_corrigido" : "email_removido", `${antigo} → ${novoN ?? "excluído"} (${feitos} ${feitos === 1 ? "cadastro" : "cadastros"})`, usuarioId)
  invalidarCachesDaFiliacao()
  const lugares = feitos === 1 ? "1 cadastro" : `${feitos} cadastros`
  return { ok: novoN ? `Trocado por ${novoN} em ${lugares}.` : `Excluído de ${lugares}.` }
}
