"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { acompanharTreinamento, criarEspecificacao } from "@/lib/db/documentos-especificacao"
import { funcionariosParaSelecao } from "@/lib/db/pessoal"
import {
  alunoJaMatriculado,
  atualizarTurma,
  criarTurma,
  excluirTurma,
  incluirParticipantes,
  mudarTurma,
  notificarMatriculaTreinamento,
  retirarParticipante,
  type DadosDaTurma,
} from "@/lib/db/treinamentos"
import { podeAcessar } from "@/lib/permissoes"
import { CAMPOS_CONTEUDO } from "@/lib/treinamentos"
import { voltarNaLista } from "@/lib/lista-estado-servidor"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

async function exigirAcesso() {
  // Sem chave dedicada no Bubble para treinamentos — só a gestão.
  return requirePermissao("pessoal_gestao")
}

function revalidar(treinamentoId?: string) {
  revalidatePath("/painel/pessoal/treinamentos", "layout")
  if (treinamentoId) {
    revalidatePath(`/painel/pessoal/treinamentos/${treinamentoId}`)
  }
  revalidatePath("/painel/perfil/treinamentos")
}

/** A especificação (documento controlado) acompanha o cadastro. Devolve o que a tela precisa dizer. */
async function comEspecificacao(treinamentoId: string, usuarioId: string): Promise<"1" | "erro" | null> {
  const { mudou, erro } = await acompanharTreinamento(treinamentoId, usuarioId)
  if (erro) console.error("treinamentos: especificação não acompanhou:", treinamentoId, erro)
  if (mudou) revalidatePath("/painel/ferramentas/documentos", "layout")
  return erro ? "erro" : mudou ? "1" : null
}

// ── Treinamentos (catálogo) ────────────────────────────────────────────────

function lerCamposTreinamento(formData: FormData) {
  const treinamento = String(formData.get("treinamento") ?? "").trim()
  const cargaBruta = String(formData.get("carga_horaria") ?? "")
    .trim()
    .replace(",", ".")
  const vencimentoBruto = String(formData.get("vencimento_meses") ?? "").trim()

  if (!treinamento) return { erro: "Informe o nome do treinamento." }
  const carga_horaria = cargaBruta ? Number(cargaBruta) : null
  if (cargaBruta && (Number.isNaN(carga_horaria) || carga_horaria! <= 0)) {
    return { erro: "Carga horária inválida (ex.: 8)." }
  }
  const vencimento_meses = vencimentoBruto ? Number(vencimentoBruto) : null
  if (
    vencimentoBruto &&
    (!Number.isInteger(vencimento_meses) || vencimento_meses! <= 0)
  ) {
    return {
      erro: "Validade em meses deve ser um inteiro (em branco = não expira).",
    }
  }
  return { treinamento, carga_horaria, vencimento_meses }
}

export async function criarTreinamento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const dados = lerCamposTreinamento(formData)
  if ("erro" in dados) return dados

  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_treinamentos")
    .insert({ ...dados, emp_proprietaria_id: await tenantAtual() })
    .select("id")
    .single()
  if (error || !data) {
    return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
  }

  revalidar(data.id)
  redirect(`/painel/pessoal/treinamentos/${data.id}?salvo=1`)
}

export async function atualizarTreinamento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Treinamento inválido." }

  const dados = lerCamposTreinamento(formData)
  if ("erro" in dados) return dados

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("pessoal_treinamentos")
    .update(
      { ...dados, updated_at: new Date().toISOString() },
      { count: "exact" }
    )
    .eq("id", id)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Treinamento não encontrado." }

  const especificacao = await comEspecificacao(id, String(sessao.usuario.id))
  revalidar(id)
  // O formulário de edição fica no Catálogo: volta nele, na linha salva.
  redirect(
    await voltarNaLista("/painel/pessoal/treinamentos", { aba: "catalogo", salvo: "1", linha: id, ...(especificacao ? { especificacao } : {}) }, `registro-${id}`)
  )
}

export async function excluirTreinamento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Treinamento inválido." }

  const admin = await createAdminClient()
  const contar = (tabela: string) => admin.from(tabela).select("id", { count: "exact", head: true }).eq("treinamento_id", id)
  const [alunos, turmas, documentos] = await Promise.all([
    contar("pessoal_treinamentos_alunos"),
    contar("pessoal_treinamentos_turmas"),
    contar("fa_documentos"),
  ])
  const falha = alunos.error ?? turmas.error ?? documentos.error
  if (falha) return { erro: `Não foi possível excluir: ${mensagemErro(falha)}` }
  if (alunos.count) return { erro: `O treinamento tem ${alunos.count === 1 ? "1 registro" : `${alunos.count} registros`} de participação. Exclua os registros antes.` }
  if (turmas.count) return { erro: "O treinamento tem turmas. Exclua as turmas antes." }
  if (documentos.count) return { erro: "O treinamento tem uma especificação em Documentos, que fica guardada. Por isso ele não pode ser excluído." }

  const { error, count: excluidos } = await admin
    .from("pessoal_treinamentos")
    .delete({ count: "exact" })
    .eq("id", id)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  if (excluidos === 0) return { erro: "Treinamento não encontrado." }

  revalidar()
  redirect("/painel/pessoal/treinamentos?aba=catalogo&excluido=1")
}

// ── Alunos do treinamento ──────────────────────────────────────────────────

/** Upload opcional do certificado (PDF/JPG/PNG/WebP ≤5MB, bucket 'pessoal'). */
async function subirCertificado(
  formData: FormData,
  treinamentoId: string
): Promise<{ caminho: string | null } | { erro: string }> {
  const arquivo = formData.get("certificado")
  if (!(arquivo instanceof File) || arquivo.size === 0) return { caminho: null }

  const tipos: Record<string, string> = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  }
  const ext = tipos[arquivo.type]
  if (!ext) return { erro: "Envie PDF, JPG, PNG ou WebP." }
  if (arquivo.size > 5 * 1024 * 1024) {
    return { erro: "O arquivo deve ter no máximo 5 MB." }
  }

  const caminho = `treinamentos/${treinamentoId}/${Date.now()}.${ext}`
  const admin = await createAdminClient()
  const { error } = await admin.storage
    .from("pessoal")
    .upload(caminho, arquivo, { contentType: arquivo.type })
  if (error) return { erro: `Falha ao subir o certificado: ${mensagemErro(error)}` }
  return { caminho }
}

function lerCamposAluno(formData: FormData) {
  const aluno_id = String(formData.get("aluno_id") ?? "")
  const data_inicio = String(formData.get("data_inicio") ?? "")
  const data_termino = String(formData.get("data_termino") ?? "")
  if (!aluno_id) return { erro: "Escolha o funcionário." }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data_inicio)) {
    return { erro: "Informe a data de início do treinamento." }
  }
  if (data_termino && data_termino < data_inicio) {
    return { erro: "O término não pode ser antes do início." }
  }
  return {
    aluno_id,
    data_inicio,
    data_termino: data_termino || null,
  }
}

export async function criarAlunoTreinamento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const treinamentoId = String(formData.get("treinamento_id") ?? "")
  if (!treinamentoId) return { erro: "Treinamento inválido." }

  const dados = lerCamposAluno(formData)
  if ("erro" in dados) return dados

  if (await alunoJaMatriculado(treinamentoId, dados.aluno_id, dados.data_inicio)) {
    return { erro: "Este funcionário já tem um registro deste treinamento com o mesmo início." }
  }

  const certificado = await subirCertificado(formData, treinamentoId)
  if ("erro" in certificado) return certificado

  const admin = await createAdminClient()
  const { error } = await admin.from("pessoal_treinamentos_alunos").insert({
    treinamento_id: treinamentoId,
    ...dados,
    certificado_url: certificado.caminho,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) return { erro: `Não foi possível matricular: ${mensagemErro(error)}` }

  await notificarMatriculaTreinamento(dados.aluno_id, treinamentoId)
  revalidar(treinamentoId)
  return { ok: "Registro adicionado." }
}

export async function atualizarAlunoTreinamento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const treinamentoId = String(formData.get("treinamento_id") ?? "")
  const id = String(formData.get("id") ?? "")
  if (!treinamentoId || !id) return { erro: "Registro inválido." }

  const dados = lerCamposAluno(formData)
  if ("erro" in dados) return dados

  if (await alunoJaMatriculado(treinamentoId, dados.aluno_id, dados.data_inicio, id)) {
    return { erro: "Este funcionário já tem outro registro deste treinamento com o mesmo início." }
  }

  const certificado = await subirCertificado(formData, treinamentoId)
  if ("erro" in certificado) return certificado

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("pessoal_treinamentos_alunos")
    .update(
      {
        ...dados,
        ...(certificado.caminho !== null
          ? { certificado_url: certificado.caminho }
          : {}),
        updated_at: new Date().toISOString(),
      },
      { count: "exact" }
    )
    .eq("id", id)
    .eq("treinamento_id", treinamentoId)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Registro não encontrado." }

  revalidar(treinamentoId)
  // Volta na linha do aluno, mantendo o recorte (ex.: ?pessoa= da trilha do funcionário).
  redirect(
    await voltarNaLista(`/painel/pessoal/treinamentos/${treinamentoId}`, { salvo: "1", linha: id }, `registro-${id}`)
  )
}

export async function excluirAlunoTreinamento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const treinamentoId = String(formData.get("treinamento_id") ?? "")
  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Registro inválido." }

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("pessoal_treinamentos_alunos")
    .delete({ count: "exact" })
    .eq("id", id)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Registro não encontrado." }

  revalidar(treinamentoId)
  return { ok: "Registro excluído." }
}

// ── Conteúdo e especificação ───────────────────────────────────────────────

const campo = (fd: FormData, nome: string) => String(fd.get(nome) ?? "").trim()

export async function salvarConteudo(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await exigirAcesso()
  const id = campo(fd, "id")
  if (!id) return { erro: "Treinamento inválido." }
  const dados = Object.fromEntries(CAMPOS_CONTEUDO.map((c) => [c.nome, campo(fd, c.nome).slice(0, 20_000) || null]))
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_treinamentos")
    .update({ ...dados, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (!data?.length) return { erro: "Treinamento não encontrado." }
  const especificacao = await comEspecificacao(id, String(sessao.usuario.id))
  revalidar(id)
  return {
    ok:
      especificacao === "1"
        ? "Conteúdo salvo. O rascunho da especificação foi atualizado e precisa ser enviado para aprovação."
        : especificacao === "erro"
          ? "Conteúdo salvo, mas a especificação não foi atualizada. Tente em Atualizar especificação."
          : "Conteúdo salvo.",
  }
}

export async function criarEspecificacaoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAcesso()
  // Criar documento é da área de Documentos.
  const sessao = await requirePermissao("ferramentas_documentos_edicao")
  const treinamentoId = campo(fd, "treinamento_id")
  const { documentoId, erro } = await criarEspecificacao(
    treinamentoId,
    { departamentos: fd.getAll("departamento_id").map(String), gestao: podeAcessar(sessao.permissoes, "ferramentas_documentos_gestao") },
    String(sessao.usuario.id)
  )
  if (erro || !documentoId) return { erro: erro ?? "Não foi possível criar a especificação." }
  revalidar(treinamentoId)
  revalidatePath("/painel/ferramentas/documentos", "layout")
  redirect(`/painel/ferramentas/documentos/${documentoId}/rascunho`)
}

export async function atualizarEspecificacaoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await exigirAcesso()
  const treinamentoId = campo(fd, "treinamento_id")
  const { erro } = await acompanharTreinamento(treinamentoId, String(sessao.usuario.id))
  if (erro) return { erro }
  revalidar(treinamentoId)
  revalidatePath("/painel/ferramentas/documentos", "layout")
  return { ok: "Especificação atualizada." }
}

// ── Turmas ─────────────────────────────────────────────────────────────────

const DATA = /^\d{4}-\d{2}-\d{2}$/

function lerTurma(fd: FormData): DadosDaTurma | { erro: string } {
  const data_inicio = campo(fd, "data_inicio")
  const data_termino = campo(fd, "data_termino") || null
  if (!DATA.test(data_inicio)) return { erro: "Informe a data de início da turma." }
  if (data_termino && !DATA.test(data_termino)) return { erro: "Confira a data de término." }
  if (data_termino && data_termino < data_inicio) return { erro: "O término não pode ser antes do início." }
  const texto = (nome: string) => campo(fd, nome).slice(0, 200) || null
  return { data_inicio, data_termino, horario: texto("horario"), local: texto("local"), instrutor: texto("instrutor") }
}

export async function salvarTurma(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAcesso()
  const treinamentoId = campo(fd, "treinamento_id")
  const turmaId = campo(fd, "turma_id")
  const dados = lerTurma(fd)
  if ("erro" in dados) return dados
  if (turmaId) {
    const { erro } = await atualizarTurma(treinamentoId, turmaId, dados)
    if (erro) return { erro }
    revalidar(treinamentoId)
    redirect(`/painel/pessoal/treinamentos/${treinamentoId}/turmas/${turmaId}?salvo=1`)
  }
  const { id, erro } = await criarTurma(treinamentoId, dados)
  if (erro || !id) return { erro: erro ?? "Não foi possível criar a turma." }
  revalidar(treinamentoId)
  redirect(`/painel/pessoal/treinamentos/${treinamentoId}/turmas/${id}?salvo=1`)
}

export async function incluirParticipantesAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAcesso()
  const treinamentoId = campo(fd, "treinamento_id")
  const ativos = new Set((await funcionariosParaSelecao()).map((f) => f.usuarioId))
  const { incluidos, erro } = await incluirParticipantes(treinamentoId, campo(fd, "turma_id"), fd.getAll("usuario_id").map(String), ativos)
  if (erro) return { erro }
  revalidar(treinamentoId)
  return { ok: incluidos === 1 ? "1 participante incluído." : `${incluidos} participantes incluídos.` }
}

export async function retirarParticipanteAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAcesso()
  const { erro } = await retirarParticipante(campo(fd, "turma_id"), campo(fd, "id"))
  if (erro) return { erro }
  revalidar(campo(fd, "treinamento_id"))
  return { ok: "Participante retirado." }
}

export async function encerrarTurmaAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAcesso()
  const treinamentoId = campo(fd, "treinamento_id")
  const { concluiram, erro } = await mudarTurma(treinamentoId, campo(fd, "turma_id"), {
    tipo: "encerrar",
    presentes: fd.getAll("presente").map(String),
  })
  if (erro) return { erro }
  revalidar(treinamentoId)
  return { ok: `Turma encerrada: ${concluiram === 1 ? "1 pessoa concluiu" : `${concluiram ?? 0} pessoas concluíram`}.` }
}

export async function mudarTurmaAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAcesso()
  const treinamentoId = campo(fd, "treinamento_id")
  const tipo = campo(fd, "acao") === "cancelar" ? "cancelar" : "reabrir"
  const { erro } = await mudarTurma(treinamentoId, campo(fd, "turma_id"), { tipo })
  if (erro) return { erro }
  revalidar(treinamentoId)
  return { ok: tipo === "cancelar" ? "Turma cancelada." : "Turma reaberta." }
}

export async function excluirTurmaAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAcesso()
  const treinamentoId = campo(fd, "treinamento_id")
  const { erro } = await excluirTurma(campo(fd, "turma_id"))
  if (erro) return { erro }
  revalidar(treinamentoId)
  redirect(`/painel/pessoal/treinamentos/${treinamentoId}?turmaExcluida=1`)
}

/** Certificado de quem concluiu numa turma. */
export async function anexarCertificado(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await exigirAcesso()
  const treinamentoId = campo(fd, "treinamento_id")
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: registro } = await admin
    .from("pessoal_treinamentos_alunos")
    .select("id")
    .eq("id", campo(fd, "id"))
    .eq("treinamento_id", treinamentoId)
    .eq("emp_proprietaria_id", emp)
    .eq("concluido", true)
    .maybeSingle()
  if (!registro) return { erro: "Participante não encontrado." }
  const certificado = await subirCertificado(fd, treinamentoId)
  if ("erro" in certificado) return certificado
  if (!certificado.caminho) return { erro: "Escolha o arquivo do certificado." }
  const { error } = await admin
    .from("pessoal_treinamentos_alunos")
    .update({ certificado_url: certificado.caminho, updated_at: new Date().toISOString() })
    .eq("id", registro.id)
    .eq("emp_proprietaria_id", emp)
  if (error) return { erro: mensagemErro(error) }
  revalidar(treinamentoId)
  return { ok: "Certificado anexado." }
}
