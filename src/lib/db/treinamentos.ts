import "server-only"
import { hojeSP, lerEmLotes, nomesDosUsuarios, texto as textoOuNull } from "@/lib/db/comum"

import { criarNotificacao } from "@/lib/db/notificacoes"
import { enviarPushTelegram } from "@/lib/db/telegram"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"
import { formatarData } from "@/lib/formato"
import { tenantAtual } from "@/lib/tenant"
import { vencidosRenovados, type ConteudoTreinamento, type SituacaoTurma } from "@/lib/treinamentos"

/**
 * Treinamentos — catálogo (`pessoal_treinamentos`: nome, carga horária,
 * validade em meses e conteúdo), turmas (`pessoal_treinamentos_turmas`) e
 * quem fez (`pessoal_treinamentos_alunos`: pessoa, período, certificado). A
 * mesma pessoa pode fazer o mesmo treinamento mais de uma vez. Só conta como
 * feito o registro com `concluido`: o avulso já nasce assim; o da turma, quando
 * ela é encerrada com a presença. Validade do certificado = data_termino +
 * vencimento_meses (sem vencimento_meses o treinamento não expira).
 *
 * Certificados novos vão ao bucket privado 'pessoal'
 * (treinamentos/<treinamento>/); legados são URLs //cdn do Bubble.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Treinamento = {
  id: string
  treinamento: string | null
  carga_horaria: number | null
  vencimento_meses: number | null
  created_at: string | null
  /** Quantas vezes foi feito (só concluídos). */
  alunos: number
}

export type TreinamentoCompleto = Treinamento & ConteudoTreinamento

export type AlunoTreinamento = {
  id: string
  aluno_id: string | null
  alunoNome: string | null
  treinamento_id: string | null
  data_inicio: string | null
  data_termino: string | null
  certificado_url: string | null
  turma_id: string | null
  /** Validade do certificado (null = não expira). */
  valido_ate: string | null
  /** Venceu e a pessoa não refez. */
  vencido: boolean
  /** Venceu, mas há outro registro mais recente da pessoa. */
  renovado: boolean
  created_at: string | null
}

/** data ISO + n meses (fim de mês seguro: 31/01 + 1 mês → 28/02 ou 29/02). */
export function somarMeses(iso: string, meses: number): string {
  const [ano, mes, dia] = iso.split("-").map(Number)
  const d = new Date(Date.UTC(ano, mes - 1 + meses, dia))
  if (d.getUTCDate() !== dia) d.setUTCDate(0)
  return d.toISOString().slice(0, 10)
}

/**
 * Avisa o funcionário matriculado: notificação in-app (sino) + push do Telegram.
 * Treinamentos não tinham aviso; entrou junto com o push (sem e-mail — não havia).
 * Best-effort: nunca derruba a matrícula.
 */
export async function notificarMatriculaTreinamento(
  alunoId: string,
  treinamentoId: string,
  /** Aviso sobre uma turma: troca o texto. */
  turma?: { inicio: string; aviso: "incluido" | "cancelada" | "alterada" }
): Promise<void> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_treinamentos")
    .select("treinamento")
    .eq("id", treinamentoId)
    .maybeSingle()
  const nome = typeof data?.treinamento === "string" ? data.treinamento : null
  const curso = nome ? `do treinamento ${nome}` : "de um treinamento"
  const dia = turma ? formatarData(turma.inicio) : ""
  const texto = !turma
    ? `Você foi matriculado ${nome ? `no treinamento ${nome}` : "em um treinamento"}`
    : turma.aviso === "incluido"
      ? `Você está na turma ${curso} que começa em ${dia}`
      : turma.aviso === "cancelada"
        ? `A turma ${curso} de ${dia} foi cancelada`
        : `A turma ${curso} em que você está mudou: começa em ${dia}`
  const mensagem = `${texto}. Veja em Meu perfil → Treinamentos.`
  try {
    await criarNotificacao({ usuarioId: alunoId, texto: mensagem })
  } catch (e) {
    console.error("Falha ao notificar treinamento:", e)
  }
  await enviarPushTelegram(alunoId, mensagem, "treinamento")
}

export async function listarTreinamentos(): Promise<Treinamento[]> {
  const admin = await createAdminClient()
  const [treinamentos, alunos] = await Promise.all([
    admin
      .from("pessoal_treinamentos")
      .select("id, treinamento, carga_horaria, vencimento_meses, created_at")
      .order("treinamento", { ascending: true, nullsFirst: false }),
    // PostgREST corta em 1.000 linhas — a contagem por curso lê em lotes.
    lerEmLotes<{ id: string; treinamento_id: string | null }>((de, ate) =>
      admin
        .from("pessoal_treinamentos_alunos")
        .select("id, treinamento_id")
        .eq("concluido", true)
        .order("id")
        .range(de, ate)
    ).catch((e: Error) => {
      throw new Error(`Falha ao contar alunos: ${mensagemErro(e)}`)
    }),
  ])
  if (treinamentos.error) {
    throw new Error(`Falha ao listar treinamentos: ${mensagemErro(treinamentos.error)}`)
  }
  const porTreinamento = new Map<string, number>()
  for (const a of alunos) {
    if (a.treinamento_id) {
      porTreinamento.set(
        a.treinamento_id,
        (porTreinamento.get(a.treinamento_id) ?? 0) + 1
      )
    }
  }
  return (treinamentos.data ?? []).map((t) => ({
    ...t,
    alunos: porTreinamento.get(t.id) ?? 0,
  }))
}

export async function buscarTreinamento(id: string): Promise<TreinamentoCompleto | null> {
  if (!UUID.test(id)) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [{ data, error }, { count, error: erroContagem }] = await Promise.all([
    admin
      .from("pessoal_treinamentos")
      .select("id, treinamento, carga_horaria, vencimento_meses, created_at, publico_alvo, objetivos, conteudo, metodologia, avaliacao")
      .eq("id", id)
      .eq("emp_proprietaria_id", emp)
      .maybeSingle(),
    admin
      .from("pessoal_treinamentos_alunos")
      .select("id", { count: "exact", head: true })
      .eq("treinamento_id", id)
      .eq("emp_proprietaria_id", emp)
      .eq("concluido", true),
  ])
  if (error ?? erroContagem) throw new Error(`Falha ao abrir o treinamento: ${mensagemErro(error ?? erroContagem)}`)
  return data ? ({ ...data, alunos: count ?? 0 } as TreinamentoCompleto) : null
}

function normalizarAluno(
  a: {
    id: string
    aluno_id: string | null
    treinamento_id: string | null
    data_inicio: string | null
    data_termino: string | null
    certificado_url: string | null
    turma_id: string | null
    created_at: string | null
  },
  vencimentoMeses: number | null,
  nomes: Map<string, string>
): AlunoTreinamento {
  const validoAte =
    a.data_termino && vencimentoMeses
      ? somarMeses(a.data_termino, vencimentoMeses)
      : null
  return {
    ...a,
    alunoNome: a.aluno_id ? (nomes.get(a.aluno_id) ?? null) : null,
    valido_ate: validoAte,
    vencido: Boolean(validoAte && validoAte < hojeSP()),
    renovado: false,
  }
}

/** Do mesmo treinamento feito mais de uma vez, só o registro mais recente conta como vencido. */
function semRenovados<T extends AlunoTreinamento>(linhas: T[]): T[] {
  const renovados = vencidosRenovados(
    linhas.map((a) => ({ id: a.id, chave: `${a.aluno_id}:${a.treinamento_id}`, validoAte: a.valido_ate, vencido: a.vencido }))
  )
  return linhas.map((a) => (renovados.has(a.id) ? { ...a, vencido: false, renovado: true } : a))
}

export async function alunosDoTreinamento(
  treinamento: Treinamento
): Promise<AlunoTreinamento[]> {
  const admin = await createAdminClient()
  type Linha = Parameters<typeof normalizarAluno>[0]
  // PostgREST corta em 1.000 linhas — turmas grandes leem em lotes.
  let linhas: Linha[]
  try {
    linhas = await lerEmLotes<Linha>((de, ate) =>
      admin
        .from("pessoal_treinamentos_alunos")
        .select(
          "id, aluno_id, treinamento_id, data_inicio, data_termino, certificado_url, turma_id, created_at"
        )
        .eq("treinamento_id", treinamento.id)
        .eq("concluido", true)
        .order("data_inicio", { ascending: false, nullsFirst: false })
        .order("id")
        .range(de, ate)
    )
  } catch (e) {
    throw new Error(`Falha ao listar alunos: ${mensagemErro(e)}`)
  }
  const nomes = await nomesDosUsuarios([
    ...new Set(linhas.map((a) => a.aluno_id).filter((v): v is string => !!v)),
  ])
  return semRenovados(linhas.map((a) => normalizarAluno(a, treinamento.vencimento_meses, nomes)))
    .sort((a, b) =>
      (a.alunoNome ?? "￿").localeCompare(b.alunoNome ?? "￿", "pt-BR")
    )
}

export type MeuTreinamento = AlunoTreinamento & {
  treinamentoNome: string | null
  carga_horaria: number | null
}

/** Treinamentos do próprio funcionário (autosserviço, somente leitura). */
export async function meusTreinamentos(
  usuarioId: string
): Promise<MeuTreinamento[]> {
  const admin = await createAdminClient()
  const [{ data, error }, treinamentos] = await Promise.all([
    admin
      .from("pessoal_treinamentos_alunos")
      .select(
        "id, aluno_id, treinamento_id, data_inicio, data_termino, certificado_url, turma_id, created_at"
      )
      .eq("aluno_id", usuarioId)
      .eq("concluido", true)
      .order("data_inicio", { ascending: false, nullsFirst: false }),
    listarTreinamentos(),
  ])
  if (error) {
    throw new Error(`Falha ao listar seus treinamentos: ${mensagemErro(error)}`)
  }
  const porId = new Map(treinamentos.map((t) => [t.id, t]))
  return semRenovados((data ?? []).map((a) => {
    const t = a.treinamento_id ? porId.get(a.treinamento_id) : undefined
    return {
      ...normalizarAluno(a, t?.vencimento_meses ?? null, new Map()),
      treinamentoNome: t?.treinamento ?? null,
      carga_horaria: t?.carga_horaria ?? null,
    }
  }))
}

/** A pessoa já tem registro deste treinamento começando no mesmo dia (evita o lançamento em dobro). */
export async function alunoJaMatriculado(
  treinamentoId: string,
  alunoId: string,
  inicio: string,
  ignorarId?: string
): Promise<boolean> {
  const admin = await createAdminClient()
  let query = admin
    .from("pessoal_treinamentos_alunos")
    .select("id")
    .eq("treinamento_id", treinamentoId)
    .eq("aluno_id", alunoId)
    .eq("data_inicio", inicio)
    .limit(1)
  if (ignorarId) query = query.neq("id", ignorarId)
  const { data } = await query
  return (data ?? []).length > 0
}

// ── Turmas ───────────────────────────────────────────────────────────────────

export type Turma = {
  id: string
  treinamentoId: string
  inicio: string
  termino: string | null
  horario: string | null
  local: string | null
  instrutor: string | null
  situacao: SituacaoTurma
}
export type TurmaDaLista = Turma & { participantes: number; concluiram: number }

const COLUNAS_TURMA = "id, treinamento_id, data_inicio, data_termino, horario, local, instrutor, situacao"
const lerTurma = (t: Record<string, unknown>): Turma => ({
  id: String(t.id),
  treinamentoId: String(t.treinamento_id),
  inicio: String(t.data_inicio),
  termino: textoOuNull(t.data_termino),
  horario: textoOuNull(t.horario),
  local: textoOuNull(t.local),
  instrutor: textoOuNull(t.instrutor),
  situacao: t.situacao as SituacaoTurma,
})

/** Turmas de um treinamento, da mais recente para a mais antiga. */
export async function turmasDoTreinamento(treinamentoId: string): Promise<TurmaDaLista[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [turmas, registros] = await Promise.all([
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("pessoal_treinamentos_turmas")
        .select(COLUNAS_TURMA)
        .eq("emp_proprietaria_id", emp)
        .eq("treinamento_id", treinamentoId)
        .order("data_inicio", { ascending: false })
        .order("id")
        .range(de, ate)
    ),
    lerEmLotes<{ id: string; turma_id: string; concluido: boolean }>((de, ate) =>
      admin
        .from("pessoal_treinamentos_alunos")
        .select("id, turma_id, concluido")
        .eq("emp_proprietaria_id", emp)
        .eq("treinamento_id", treinamentoId)
        .not("turma_id", "is", null)
        .order("id")
        .range(de, ate)
    ),
  ])
  return turmas.map((t) => {
    const dela = registros.filter((r) => r.turma_id === t.id)
    return { ...lerTurma(t), participantes: dela.length, concluiram: dela.filter((r) => r.concluido).length }
  })
}

export type Participante = { id: string; usuarioId: string | null; nome: string; concluido: boolean; certificado: string | null }

export async function buscarTurma(treinamentoId: string, turmaId: string): Promise<{ turma: Turma; participantes: Participante[] } | null> {
  if (!UUID.test(treinamentoId) || !UUID.test(turmaId)) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: t, error } = await admin
    .from("pessoal_treinamentos_turmas")
    .select(COLUNAS_TURMA)
    .eq("id", turmaId)
    .eq("treinamento_id", treinamentoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (error) throw error
  if (!t) return null
  const linhas = await lerEmLotes<Record<string, unknown>>((de, ate) =>
    admin
      .from("pessoal_treinamentos_alunos")
      .select("id, aluno_id, concluido, certificado_url")
      .eq("emp_proprietaria_id", emp)
      .eq("turma_id", turmaId)
      .order("id")
      .range(de, ate)
  )
  const nomes = await nomesDosUsuarios(linhas.map((l) => String(l.aluno_id ?? "")))
  return {
    turma: lerTurma(t),
    participantes: linhas
      .map((l) => ({
        id: String(l.id),
        usuarioId: textoOuNull(l.aluno_id),
        nome: nomes.get(String(l.aluno_id)) ?? "(sem nome)",
        concluido: l.concluido === true,
        certificado: textoOuNull(l.certificado_url),
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
  }
}

export type DadosDaTurma = { data_inicio: string; data_termino: string | null; horario: string | null; local: string | null; instrutor: string | null }

export async function criarTurma(treinamentoId: string, d: DadosDaTurma): Promise<{ id?: string; erro?: string }> {
  if (!UUID.test(treinamentoId)) return { erro: "Treinamento não encontrado." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_treinamentos_turmas")
    .insert({ ...d, treinamento_id: treinamentoId, emp_proprietaria_id: await tenantAtual() })
    .select("id")
    .single()
  return error ? { erro: mensagemErro(error) } : { id: String(data.id) }
}

/** Altera a turma prevista; se as datas mudaram, avisa quem está nela. */
export async function atualizarTurma(treinamentoId: string, turmaId: string, d: DadosDaTurma): Promise<{ erro?: string }> {
  const antes = await buscarTurma(treinamentoId, turmaId)
  if (!antes) return { erro: "Turma não encontrada." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_treinamentos_turmas")
    .update({ ...d, updated_at: new Date().toISOString() })
    .eq("id", turmaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  if (!data?.length) return { erro: "Turma não encontrada." }
  if (antes.turma.inicio !== d.data_inicio) await avisarTurma(antes.participantes, treinamentoId, { inicio: d.data_inicio, aviso: "alterada" })
  return {}
}

async function avisarTurma(pessoas: { usuarioId: string | null }[], treinamentoId: string, turma: { inicio: string; aviso: "incluido" | "cancelada" | "alterada" }) {
  const ids = pessoas.flatMap((p) => (p.usuarioId ? [p.usuarioId] : []))
  for (let i = 0; i < ids.length; i += 10)
    await Promise.all(
      ids.slice(i, i + 10).map((id) => notificarMatriculaTreinamento(id, treinamentoId, turma).catch((e) => console.error("treinamentos: aviso da turma:", e)))
    )
}

/** Inclui funcionários ativos na turma; quem já está é ignorado. */
export async function incluirParticipantes(
  treinamentoId: string,
  turmaId: string,
  usuarios: string[],
  ativos: ReadonlySet<string>
): Promise<{ incluidos?: number; erro?: string }> {
  const atual = await buscarTurma(treinamentoId, turmaId)
  if (!atual) return { erro: "Turma não encontrada." }
  const tem = new Set(atual.participantes.map((p) => p.usuarioId))
  const novos = [...new Set(usuarios)].filter((u) => ativos.has(u) && !tem.has(u))
  if (novos.length === 0) return { erro: "Marque pelo menos um funcionário." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { error } = await admin
    .from("pessoal_treinamentos_alunos")
    // Treinamento, datas e conclusão são preenchidos pelo banco, a partir da turma.
    .insert(novos.map((aluno_id) => ({ aluno_id, turma_id: turmaId, treinamento_id: treinamentoId, emp_proprietaria_id: emp })))
  if (error) return { erro: error.code === "23505" ? "Um dos funcionários acabou de entrar na turma. Recarregue a página." : mensagemErro(error) }
  if (atual.turma.inicio >= hojeSP()) await avisarTurma(novos.map((usuarioId) => ({ usuarioId })), treinamentoId, { inicio: atual.turma.inicio, aviso: "incluido" })
  return { incluidos: novos.length }
}

export async function retirarParticipante(turmaId: string, id: string): Promise<{ erro?: string }> {
  if (!UUID.test(turmaId) || !UUID.test(id)) return { erro: "Participante não encontrado." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_treinamentos_alunos")
    .delete()
    .eq("id", id)
    .eq("turma_id", turmaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  return data?.length ? {} : { erro: "Participante não encontrado." }
}

/** Encerrar com a presença, cancelar ou reabrir. */
export async function mudarTurma(
  treinamentoId: string,
  turmaId: string,
  acao: { tipo: "encerrar"; presentes: string[] } | { tipo: "cancelar" } | { tipo: "reabrir" }
): Promise<{ concluiram?: number; erro?: string }> {
  const atual = await buscarTurma(treinamentoId, turmaId)
  if (!atual) return { erro: "Turma não encontrada." }
  const admin = await createAdminClient()
  const base = { p_emp: await tenantAtual(), p_turma: turmaId }
  const { data, error } =
    acao.tipo === "encerrar"
      ? await admin.rpc("pessoal_turma_encerrar", { ...base, p_presentes: acao.presentes.filter((p) => UUID.test(p)) })
      : await admin.rpc(acao.tipo === "cancelar" ? "pessoal_turma_cancelar" : "pessoal_turma_reabrir", base)
  if (error) return { erro: mensagemErro(error) }
  if (acao.tipo === "cancelar" && atual.turma.inicio >= hojeSP())
    await avisarTurma(atual.participantes, treinamentoId, { inicio: atual.turma.inicio, aviso: "cancelada" })
  return { concluiram: typeof data === "number" ? data : undefined }
}

/** Só a turma sem participantes. */
export async function excluirTurma(turmaId: string): Promise<{ erro?: string }> {
  if (!UUID.test(turmaId)) return { erro: "Turma não encontrada." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_treinamentos_turmas")
    .delete()
    .eq("id", turmaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: error.code === "23503" ? "A turma tem participantes. Cancele-a, em vez de excluir." : mensagemErro(error) }
  return data?.length ? {} : { erro: "Turma não encontrada." }
}

export type MinhaTurma = Turma & { treinamento: string }

/** Turmas previstas em que a pessoa está. */
export async function minhasTurmas(usuarioId: string): Promise<MinhaTurma[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_treinamentos_alunos")
    .select(`id, turma:pessoal_treinamentos_turmas!inner(${COLUNAS_TURMA}, curso:pessoal_treinamentos!pessoal_treinamentos_turmas_treinamento_fkey(treinamento))`)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("aluno_id", usuarioId)
    .eq("turma.situacao", "prevista")
  if (error) throw error
  const um = (v: unknown) => (Array.isArray(v) ? v[0] : v) as Record<string, unknown> | null
  return (data ?? [])
    .flatMap((l) => {
      const t = um(l.turma)
      return t ? [{ ...lerTurma(t), treinamento: textoOuNull(um(t.curso)?.treinamento) ?? "(sem nome)" }] : []
    })
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
}
