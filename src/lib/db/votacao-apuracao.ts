import "server-only"

import { RESSALVA_LACRE_MIN } from "@/lib/assembleias-constantes"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { tenantAtual } from "@/lib/tenant"

import { situacaoAssembleiaPorId } from "./assembleias"
import {
  codigoEnvelope,
  estadoDiaUrna,
  listarLacres,
  type LacreLinha,
} from "./votacao-mesarios"
import { perguntasDaAssembleia, type PerguntaVoto } from "./votacao-portal"
import { mensagemErro } from "@/lib/erro-amigavel"

// Apurador: papel próprio (nome/CPF/e-mail), ambiente /apurador. O admin atribui
// urnas (voto_urnas.apurador_id). O apurador abre a urna, atesta a integridade
// dos lacres e apura por OPÇÃO cadastrada na rodada + BRANCO + NULO.

function txt(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null
}

export type ApuradorLinha = {
  id: string
  rodadaId: string | null
  nome: string | null
  cpf: string | null
  email: string | null
  ativo: boolean
}

// ── Painel: CRUD de apuradores ──────────────────────────────────────────────

export async function listarApuradores(
  rodadaId: string
): Promise<ApuradorLinha[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("voto_apuradores")
    .select("id, rod_assembleia_id, nome_completo, cpf, email, ativo")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("rod_assembleia_id", rodadaId)
    .order("nome_completo", { ascending: true })
  return (data ?? []).map((m) => ({
    id: String(m.id),
    rodadaId: txt(m.rod_assembleia_id),
    nome: txt(m.nome_completo),
    cpf: txt(m.cpf),
    email: txt(m.email),
    ativo: m.ativo !== false,
  }))
}

export async function criarApurador(
  rodadaId: string,
  dados: { nome: string; cpf: string | null; email: string }
): Promise<{ erro?: string; ok?: boolean }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("voto_apuradores").insert({
    emp_proprietaria_id: await tenantAtual(),
    rod_assembleia_id: rodadaId,
    nome_completo: dados.nome,
    cpf: dados.cpf,
    email: dados.email.toLowerCase(),
    ativo: true,
  })
  if (error) return { erro: `Não foi possível cadastrar: ${mensagemErro(error)}` }
  return { ok: true }
}

export async function atualizarApurador(
  id: string,
  dados: { nome: string; cpf: string | null; email: string; ativo: boolean }
): Promise<{ erro?: string; ok?: boolean }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("voto_apuradores")
    .update({
      nome_completo: dados.nome,
      cpf: dados.cpf,
      email: dados.email.toLowerCase(),
      ativo: dados.ativo,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  return { ok: true }
}

export async function removerApurador(
  id: string
): Promise<{ erro?: string; ok?: boolean }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("voto_apuradores")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  return { ok: true }
}

/** Atribui (ou tira) uma urna a um apurador. */
export async function atribuirUrnaApurador(
  urnaId: string,
  apuradorId: string | null
): Promise<{ erro?: string; ok?: boolean }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("voto_urnas")
    .update({ apurador_id: apuradorId, updated_at: new Date().toISOString() })
    .eq("id", urnaId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível atribuir: ${mensagemErro(error)}` }
  return { ok: true }
}

// ── Ambiente do apurador (/apurador) ────────────────────────────────────────

async function emailSessao(): Promise<string | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.email ? user.email.toLowerCase() : null
}

export async function emailEhApurador(email: string): Promise<boolean> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("voto_apuradores")
    .select("id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("ativo", true)
    .ilike("email", email.trim().toLowerCase())
    .limit(1)
  return (data ?? []).length > 0
}

export async function apuradoresDaSessao(): Promise<ApuradorLinha[]> {
  const email = await emailSessao()
  if (!email) return []
  const admin = await createAdminClient()
  const { data } = await admin
    .from("voto_apuradores")
    .select("id, rod_assembleia_id, nome_completo, cpf, email, ativo")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("ativo", true)
    .ilike("email", email)
    .order("nome_completo", { ascending: true })
  return (data ?? []).map((m) => ({
    id: String(m.id),
    rodadaId: txt(m.rod_assembleia_id),
    nome: txt(m.nome_completo),
    cpf: txt(m.cpf),
    email: txt(m.email),
    ativo: true,
  }))
}

export type UrnaDoApurador = {
  id: string
  nome: string | null
  tipo: "fisica" | "digital"
  assembleiaId: string
  assembleiaNome: string | null
  apuracaoStatus: "nao_iniciada" | "em_andamento" | "concluida"
}

export async function urnasDoApurador(): Promise<{
  email: string | null
  urnas: UrnaDoApurador[]
}> {
  const email = await emailSessao()
  const apuradores = await apuradoresDaSessao()
  if (apuradores.length === 0) return { email, urnas: [] }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const ids = apuradores.map((ap) => ap.id)

  const { data: urnas } = await admin
    .from("voto_urnas")
    .select("id, nome, tipo, assembleia_id")
    .eq("emp_proprietaria_id", emp)
    .in("apurador_id", ids)
    .order("created_at", { ascending: true })
  const lista = urnas ?? []
  const assembleiaIds = [...new Set(lista.map((u) => String(u.assembleia_id)))]
  const urnaIds = lista.map((u) => String(u.id))

  const [{ data: assembleias }, { data: sessoes }] = await Promise.all([
    assembleiaIds.length
      ? admin
          .from("voto_assembleias")
          .select("id, nome_assembleia")
          .in("id", assembleiaIds)
      : Promise.resolve({ data: [] }),
    urnaIds.length
      ? admin
          .from("voto_apuracao_urna")
          .select("urna_id, status")
          .eq("emp_proprietaria_id", emp)
          .in("urna_id", urnaIds)
      : Promise.resolve({ data: [] }),
  ])
  const nomeAss = new Map(
    (assembleias ?? []).map((a) => [String(a.id), txt(a.nome_assembleia)])
  )
  const statusUrna = new Map(
    (sessoes ?? []).map((s) => [String(s.urna_id), String(s.status)])
  )

  return {
    email,
    urnas: lista.map((u) => {
      const st = statusUrna.get(String(u.id))
      return {
        id: String(u.id),
        nome: txt(u.nome),
        tipo: u.tipo === "fisica" ? "fisica" : "digital",
        assembleiaId: String(u.assembleia_id),
        assembleiaNome: nomeAss.get(String(u.assembleia_id)) ?? null,
        apuracaoStatus:
          st === "concluida"
            ? "concluida"
            : st === "em_andamento"
              ? "em_andamento"
              : "nao_iniciada",
      }
    }),
  }
}

/** Garante que a urna é de um apurador logado; devolve emp + dados básicos. */
async function urnaDoApurador(urnaId: string): Promise<{
  emp: string
  urna: { id: string; nome: string | null; tipo: string; assembleiaId: string }
} | null> {
  const apuradores = await apuradoresDaSessao()
  if (apuradores.length === 0) return null
  const ids = new Set(apuradores.map((ap) => ap.id))
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: u } = await admin
    .from("voto_urnas")
    .select("id, nome, tipo, assembleia_id, apurador_id")
    .eq("id", urnaId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!u || !ids.has(txt(u.apurador_id) ?? "")) return null
  return {
    emp,
    urna: {
      id: String(u.id),
      nome: txt(u.nome),
      tipo: String(u.tipo),
      assembleiaId: String(u.assembleia_id),
    },
  }
}

export type ContagemLinha = {
  perguntaId: string
  opcaoId: string | null
  tipo: "opcao" | "branco" | "nulo"
  quantidade: number
}

export type ApuracaoUrnaDados = {
  urnaId: string
  nome: string | null
  tipo: "fisica" | "digital"
  assembleiaNome: string | null
  perguntas: PerguntaVoto[]
  lacres: LacreLinha[]
  sessao: {
    id: string | null
    lacresOk: boolean | null
    lacresObservacao: string | null
    status: "nao_iniciada" | "em_andamento" | "concluida"
  }
  contagem: ContagemLinha[]
  /**
   * Envelopes de voto em separado desta urna (física): os deferidos entram na
   * contagem, os pendentes esperam a decisão na apuração, os indeferidos são
   * descartados sem abrir (16/10/2026). Os deferidos vêm pelo CÓDIGO do
   * envelope, nunca pelo nome: o apurador não precisa saber quem votou em
   * separado (RIPD da votação, V1).
   */
  emSeparado: { deferidos: string[]; pendentes: number; indeferidos: number }
}

export async function dadosApuracaoUrna(
  urnaId: string
): Promise<ApuracaoUrnaDados | null> {
  const auth = await urnaDoApurador(urnaId)
  if (!auth) return null
  const { emp, urna } = auth
  const admin = await createAdminClient()

  const [assembleiaNome, perguntas, lacres, { data: sessao }, { data: separados }] =
    await Promise.all([
      admin
        .from("voto_assembleias")
        .select("nome_assembleia")
        .eq("id", urna.assembleiaId)
        .maybeSingle()
        .then((r) => txt(r.data?.nome_assembleia)),
      perguntasDaAssembleia(urna.assembleiaId),
      listarLacres(urnaId),
      admin
        .from("voto_apuracao_urna")
        .select("id, lacres_ok, lacres_observacao, status")
        .eq("emp_proprietaria_id", emp)
        .eq("urna_id", urnaId)
        .maybeSingle(),
      admin
        .from("voto_em_separado")
        .select("id, status")
        .eq("emp_proprietaria_id", emp)
        .eq("urna_id", urnaId)
        .not("votou_em", "is", null)
        .order("id"),
    ])
  const emSeparado = { deferidos: [] as string[], pendentes: 0, indeferidos: 0 }
  for (const s of separados ?? []) {
    if (s.status === "deferido") emSeparado.deferidos.push(codigoEnvelope(String(s.id)))
    else if (s.status === "indeferido") emSeparado.indeferidos++
    else emSeparado.pendentes++
  }

  let contagem: ContagemLinha[] = []
  if (sessao?.id) {
    const { data: c } = await admin
      .from("voto_apuracao_contagem")
      .select("pergunta_id, opcao_id, tipo, quantidade")
      .eq("emp_proprietaria_id", emp)
      .eq("apuracao_urna_id", sessao.id)
    contagem = (c ?? []).map((x) => ({
      perguntaId: String(x.pergunta_id),
      opcaoId: txt(x.opcao_id),
      tipo: x.tipo === "branco" ? "branco" : x.tipo === "nulo" ? "nulo" : "opcao",
      quantidade: typeof x.quantidade === "number" ? x.quantidade : 0,
    }))
  }

  return {
    urnaId,
    nome: urna.nome,
    tipo: urna.tipo === "fisica" ? "fisica" : "digital",
    assembleiaNome,
    perguntas,
    lacres,
    sessao: {
      id: sessao?.id ? String(sessao.id) : null,
      lacresOk: typeof sessao?.lacres_ok === "boolean" ? sessao.lacres_ok : null,
      lacresObservacao: txt(sessao?.lacres_observacao),
      status:
        sessao?.status === "concluida"
          ? "concluida"
          : sessao?.status === "em_andamento"
            ? "em_andamento"
            : "nao_iniciada",
    },
    contagem,
    emSeparado,
  }
}

/**
 * O apurador abre a urna e atesta a integridade dos lacres recebidos (R-6):
 * só depois que a votação na urna acabou (o mesário a encerrou ou a janela
 * da assembleia terminou) e, sem o atestado, com ressalva por escrito.
 */
export async function iniciarApuracaoUrna(
  urnaId: string,
  dados: { lacresOk: boolean; lacresObservacao: string | null }
): Promise<{ erro?: string; ok?: boolean }> {
  const auth = await urnaDoApurador(urnaId)
  if (!auth) return { erro: "Urna não autorizada." }
  const { emp, urna } = auth
  if (urna.tipo !== "fisica") return { erro: URNA_DIGITAL }
  if (!dados.lacresOk && (dados.lacresObservacao ?? "").trim().length < RESSALVA_LACRE_MIN) {
    return {
      erro: `Sem atestar os lacres, descreva a ressalva (ao menos ${RESSALVA_LACRE_MIN} caracteres): ela fica registrada no livro da apuração.`,
    }
  }
  const [estado, janela] = await Promise.all([
    estadoDiaUrna(urnaId),
    situacaoAssembleiaPorId(urna.assembleiaId),
  ])
  if (!estado.encerrada && janela?.situacao !== "encerrada") {
    return {
      erro: "A votação nesta urna ainda não terminou: a apuração começa depois que o mesário encerra a urna ou quando a votação da assembleia acaba.",
    }
  }
  const apuradores = await apuradoresDaSessao()
  const apuradorId = apuradores[0]?.id ?? null
  const admin = await createAdminClient()

  const { data: existente } = await admin
    .from("voto_apuracao_urna")
    .select("id, status")
    .eq("emp_proprietaria_id", emp)
    .eq("urna_id", urnaId)
    .maybeSingle()

  if (existente?.status === "concluida") {
    return { erro: "A apuração desta urna já foi concluída." }
  }
  if (existente?.id) {
    const { error } = await admin
      .from("voto_apuracao_urna")
      .update({
        lacres_ok: dados.lacresOk,
        lacres_observacao: dados.lacresObservacao,
        status: "em_andamento",
      })
      .eq("id", existente.id)
      .eq("emp_proprietaria_id", emp)
    if (error) return { erro: `Não foi possível iniciar: ${mensagemErro(error)}` }
    return { ok: true }
  }
  const { error } = await admin.from("voto_apuracao_urna").insert({
    emp_proprietaria_id: emp,
    urna_id: urnaId,
    apurador_id: apuradorId,
    lacres_ok: dados.lacresOk,
    lacres_observacao: dados.lacresObservacao,
    status: "em_andamento",
  })
  if (error) return { erro: `Não foi possível iniciar: ${mensagemErro(error)}` }
  return { ok: true }
}

/** A urna digital não se conta à mão: o número não entraria no resultado. */
const URNA_DIGITAL =
  "Urna digital não tem contagem à mão: os votos dela já são somados pelo sistema."

/** Salva a contagem (por opção/branco/nulo) da urna. Substitui a anterior. */
export async function salvarContagemUrna(
  urnaId: string,
  contagens: ContagemLinha[]
): Promise<{ erro?: string; ok?: boolean }> {
  const auth = await urnaDoApurador(urnaId)
  if (!auth) return { erro: "Urna não autorizada." }
  const { emp, urna } = auth
  if (urna.tipo !== "fisica") return { erro: URNA_DIGITAL }
  const admin = await createAdminClient()
  const { data: sessao } = await admin
    .from("voto_apuracao_urna")
    .select("id, status")
    .eq("emp_proprietaria_id", emp)
    .eq("urna_id", urnaId)
    .maybeSingle()
  if (!sessao?.id) return { erro: "Inicie a apuração da urna primeiro." }
  if (sessao.status === "concluida") {
    return { erro: "A apuração desta urna já foi concluída: a contagem não muda mais." }
  }

  const linhas = contagens
    .filter((c) => Number.isFinite(c.quantidade) && c.quantidade >= 0)
    .map((c) => ({
      emp_proprietaria_id: emp,
      apuracao_urna_id: sessao.id,
      pergunta_id: c.perguntaId,
      opcao_id: c.tipo === "opcao" ? c.opcaoId : null,
      tipo: c.tipo,
      quantidade: Math.floor(c.quantidade),
      updated_at: new Date().toISOString(),
    }))
  // Regrava do zero (idempotente para a urna). O banco recusa mexer na
  // contagem de urna concluída ou com lacre sem atestado nem ressalva.
  const { error: erroApagar } = await admin
    .from("voto_apuracao_contagem")
    .delete()
    .eq("emp_proprietaria_id", emp)
    .eq("apuracao_urna_id", sessao.id)
  if (erroApagar) return { erro: `Não foi possível salvar: ${mensagemErro(erroApagar)}` }
  if (linhas.length) {
    const { error } = await admin.from("voto_apuracao_contagem").insert(linhas)
    if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  }
  return { ok: true }
}

export async function concluirApuracaoUrna(
  urnaId: string
): Promise<{ erro?: string; ok?: boolean }> {
  const auth = await urnaDoApurador(urnaId)
  if (!auth) return { erro: "Urna não autorizada." }
  const { emp, urna } = auth
  if (urna.tipo !== "fisica") return { erro: URNA_DIGITAL }
  const admin = await createAdminClient()
  // Sem contagem salva, concluir fecharia a urna vazia, e não tem volta.
  const { data: sessao, error: erroSessao } = await admin
    .from("voto_apuracao_urna")
    .select("id")
    .eq("emp_proprietaria_id", emp)
    .eq("urna_id", urnaId)
    .eq("status", "em_andamento")
    .maybeSingle()
  if (erroSessao) return { erro: `Não foi possível concluir: ${mensagemErro(erroSessao)}` }
  if (!sessao) return { erro: "A apuração desta urna não está em andamento." }
  const [contagem, separados] = await Promise.all([
    admin
      .from("voto_apuracao_contagem")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", emp)
      .eq("apuracao_urna_id", sessao.id),
    // Envelope deferido depois da conclusão não teria mais como ser somado.
    admin
      .from("voto_em_separado")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", emp)
      .eq("urna_id", urnaId)
      .eq("status", "pendente")
      .not("votou_em", "is", null),
  ])
  const falha = contagem.error ?? separados.error
  if (falha) return { erro: `Não foi possível concluir: ${mensagemErro(falha)}` }
  if (!contagem.count) {
    return {
      erro: "Salve a contagem antes de concluir. Se a urna não teve votos, salve com zero em tudo.",
    }
  }
  if (separados.count) {
    return {
      erro:
        separados.count === 1
          ? "Há 1 envelope de voto em separado sem decisão nesta urna. Espere a comissão decidir, some o deferido e só então conclua."
          : `Há ${separados.count} envelopes de voto em separado sem decisão nesta urna. Espere a comissão decidir, some os deferidos e só então conclua.`,
    }
  }
  // Concluída, a sessão e a contagem travam no banco (R-6).
  const { data, error } = await admin
    .from("voto_apuracao_urna")
    .update({ status: "concluida", concluida_em: new Date().toISOString() })
    .eq("emp_proprietaria_id", emp)
    .eq("urna_id", urnaId)
    .eq("status", "em_andamento")
    .select("id")
  if (error) return { erro: `Não foi possível concluir: ${mensagemErro(error)}` }
  if (!data?.length) return { erro: "A apuração desta urna não está em andamento." }
  return { ok: true }
}
