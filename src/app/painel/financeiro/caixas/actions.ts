"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { faltaParaDesativar, podeAcertarEDesativar } from "@/lib/caixa-desativar"
import { registroDaDiferenca } from "@/lib/caixa-diferenca"
import { detalheContaCaixa, estadoParaDesativar, saldoDaConta } from "@/lib/db/caixa"
import { reconhecimentosEmAberto } from "@/lib/db/caixa-reconhecimento"
import { createAdminClient } from "@/lib/supabase/admin"
import { parseValorBR } from "@/lib/valores"
import { mensagemErro } from "@/lib/erro-amigavel"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function revalidarCaixa(contaId?: string): void {
  revalidatePath("/painel/financeiro/caixas")
  if (contaId) revalidatePath(`/painel/financeiro/caixas/${contaId}`)
  revalidatePath("/painel/perfil/caixa")
  revalidatePath("/painel")
}

/** A conta ativa da pessoa, fora a `exceto`: cada uma tem no máximo uma (Meu caixa só abre uma). */
async function outraContaAtiva(responsavelId: string, exceto?: string) {
  const admin = await createAdminClient()
  let q = admin
    .from("caixa_contas")
    .select("id, nome")
    .eq("responsavel_usuario_id", responsavelId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("ativa", true)
  if (exceto) q = q.neq("id", exceto)
  return q.limit(1).maybeSingle()
}

/** Autoriza uma pessoa a ter conta de caixa (permissão do Financeiro). */
export async function criarContaCaixa(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("financeiro_caixa", [
    "financeiro_caixa_admin",
  ])

  const responsavel = String(formData.get("responsavel_usuario_id") ?? "")
  if (!UUID.test(responsavel)) return { erro: "Escolha a pessoa responsável." }
  const nome = String(formData.get("nome") ?? "").trim()
  if (!nome) return { erro: "Dê um nome à conta (ex.: “Caixa da recepção”)." }

  const admin = await createAdminClient()

  const { data: existente } = await outraContaAtiva(responsavel)
  if (existente) {
    return { erro: "Esta pessoa já tem uma conta de caixa ativa." }
  }

  const { data: criada, error } = await admin
    .from("caixa_contas")
    .insert({
      responsavel_usuario_id: responsavel,
      nome,
      criada_por_usuario_id: sessao.usuario.id,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error || !criada) {
    if (error?.code === "PGRST205" || error?.code === "42P01") {
      return {
        // Falta supabase/caixa.sql.
        erro: "O caixa ainda não está ativado nesta instalação. Avise o suporte do Confluir.",
      }
    }
    return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
  }

  revalidarCaixa(criada.id)
  redirect(`/painel/financeiro/caixas/${criada.id}?criada=1`)
}

/** Lança um aporte — fica pendente até o responsável confirmar. */
export async function lancarAporte(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("financeiro_caixa", [
    "financeiro_caixa_admin",
  ])

  const contaId = String(formData.get("conta_id") ?? "")
  if (!UUID.test(contaId)) return { erro: "Conta inválida." }
  const valor = parseValorBR(String(formData.get("valor") ?? ""))
  if (valor === null || valor <= 0) return { erro: "Informe o valor do aporte." }
  const descricao = String(formData.get("descricao") ?? "").trim() || null

  const admin = await createAdminClient()
  const { data: conta } = await admin
    .from("caixa_contas")
    .select("id, ativa, situacao")
    .eq("id", contaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!conta) return { erro: "Conta não encontrada." }
  if (!conta.ativa) return { erro: "A conta está desativada." }
  if (conta.situacao === "prestacao_pendente") {
    return { erro: "A conta está em prestação de contas — decida a prestação antes de um novo aporte." }
  }

  const { error } = await admin.from("caixa_movimentacoes").insert({
    conta_id: contaId,
    tipo: "aporte",
    situacao: "pendente",
    valor,
    descricao,
    criada_por_usuario_id: sessao.usuario.id,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) return { erro: `Não foi possível lançar: ${mensagemErro(error)}` }

  revalidarCaixa(contaId)
  redirect(`/painel/financeiro/caixas/${contaId}?salvo=1`)
}

/**
 * Aprova a prestação: acerto zera o saldo e a conta FECHA. Se o dinheiro
 * declarado não bate com o saldo, a observação é obrigatória e a diferença
 * fica escrita no acerto e na prestação.
 */
export async function aprovarPrestacao(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("financeiro_caixa", [
    "financeiro_caixa_admin",
  ])

  const contaId = String(formData.get("conta_id") ?? "")
  const prestacaoId = String(formData.get("prestacao_id") ?? "")
  if (!UUID.test(contaId) || !UUID.test(prestacaoId)) {
    return { erro: "Prestação inválida." }
  }
  const observacao =
    String(formData.get("observacao_financeiro") ?? "").trim() || null
  // Não fecha a conta com despesa ainda a reconhecer (a não reconhecida já
  // saiu do saldo e espera a transferência de quem lançou).
  const abertos = await reconhecimentosEmAberto(contaId)
  if (abertos.pendentes) {
    return {
      erro: `A conta tem ${abertos.pendentes} despesa(s) esperando o reconhecimento do responsável — ele precisa avaliar antes de fechar.`,
    }
  }

  const admin = await createAdminClient()
  const { data: prestacao } = await admin
    .from("caixa_prestacoes")
    .select("id, situacao, saldo_declarado")
    .eq("id", prestacaoId)
    .eq("conta_id", contaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!prestacao || prestacao.situacao !== "aguardando") {
    return { erro: "Prestação não encontrada ou já decidida." }
  }

  // Todas as movimentações (paginado): o acerto zera o saldo real da conta.
  const saldo = await saldoDaConta(contaId).catch(() => null)
  if (saldo === null) {
    return { erro: "Não foi possível calcular o saldo da conta. Tente de novo." }
  }

  const diferenca = registroDaDiferenca(
    prestacao.saldo_declarado === null ? null : Number(prestacao.saldo_declarado),
    saldo
  )
  if (diferenca && !observacao) {
    return {
      erro: `${diferenca}. Explique na observação da conferência antes de aprovar, ou rejeite a prestação.`,
      campo: "observacao_financeiro",
    }
  }

  const agora = new Date().toISOString()

  // Toma a prestação ANTES do acerto: dois cliques, ou o responsável desfazendo
  // o envio na mesma hora, não geram dois acertos nem fecham conta reaberta.
  const { data: tomada, error: erroTomar } = await admin
    .from("caixa_prestacoes")
    .update({
      situacao: "aprovada",
      observacao_financeiro: [diferenca, observacao].filter(Boolean).join(". ") || null,
      decidida_por_usuario_id: sessao.usuario.id,
      decidida_em: agora,
    })
    .eq("id", prestacaoId)
    .eq("situacao", "aguardando")
    .select("id")
  if (erroTomar) return { erro: `Não foi possível aprovar: ${mensagemErro(erroTomar)}` }
  if (!tomada?.length) return { erro: "Prestação não encontrada ou já decidida." }

  // Acerto de fechamento: devolve o saldo remanescente ao financeiro
  if (saldo !== 0) {
    const { error: erroAcerto } = await admin
      .from("caixa_movimentacoes")
      .insert({
        conta_id: contaId,
        tipo: "acerto",
        situacao: "confirmada",
        valor: saldo,
        descricao: diferenca
          ? `Acerto de fechamento da prestação de contas. ${diferenca}. ${observacao}`
          : "Acerto de fechamento da prestação de contas",
        criada_por_usuario_id: sessao.usuario.id,
        confirmada_em: agora,
        emp_proprietaria_id: await tenantAtual(),
      })
    if (erroAcerto) {
      // Sem o acerto a conta não fecha: a prestação volta para a fila.
      await admin
        .from("caixa_prestacoes")
        .update({
          situacao: "aguardando",
          observacao_financeiro: null,
          decidida_por_usuario_id: null,
          decidida_em: null,
        })
        .eq("id", prestacaoId)
        .eq("situacao", "aprovada")
      return { erro: `Não foi possível lançar o acerto: ${mensagemErro(erroAcerto)}` }
    }
  }

  const { error: erroConta } = await admin
    .from("caixa_contas")
    .update({ situacao: "fechada", updated_at: agora })
    .eq("id", contaId)
  if (erroConta) {
    return { erro: `A prestação foi aprovada, mas a conta não fechou: ${mensagemErro(erroConta)}` }
  }

  revalidarCaixa(contaId)
  redirect(`/painel/financeiro/caixas/${contaId}?salvo=1`)
}

/** Rejeita a prestação: a conta volta a ficar aberta para correções. */
export async function rejeitarPrestacao(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("financeiro_caixa", [
    "financeiro_caixa_admin",
  ])

  const contaId = String(formData.get("conta_id") ?? "")
  const prestacaoId = String(formData.get("prestacao_id") ?? "")
  if (!UUID.test(contaId) || !UUID.test(prestacaoId)) {
    return { erro: "Prestação inválida." }
  }
  const observacao =
    String(formData.get("observacao_financeiro") ?? "").trim()
  if (!observacao) {
    return { erro: "Explique o motivo da rejeição para o responsável." }
  }

  const agora = new Date().toISOString()
  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("caixa_prestacoes")
    .update(
      {
        situacao: "rejeitada",
        observacao_financeiro: observacao,
        decidida_por_usuario_id: sessao.usuario.id,
        decidida_em: agora,
      },
      { count: "exact" }
    )
    .eq("id", prestacaoId)
    .eq("conta_id", contaId)
    .eq("situacao", "aguardando")
  if (error) return { erro: `Não foi possível rejeitar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Prestação não encontrada ou já decidida." }

  await admin
    .from("caixa_contas")
    .update({ situacao: "aberta", updated_at: agora })
    .eq("id", contaId)

  revalidarCaixa(contaId)
  redirect(`/painel/financeiro/caixas/${contaId}?salvo=1`)
}

/** Atualiza uma ocorrência (investigação/resolução, com ajuste opcional). */
export async function atualizarOcorrencia(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("financeiro_caixa", [
    "financeiro_caixa_admin",
  ])

  const contaId = String(formData.get("conta_id") ?? "")
  const ocorrenciaId = String(formData.get("ocorrencia_id") ?? "")
  if (!UUID.test(contaId) || !UUID.test(ocorrenciaId)) {
    return { erro: "Ocorrência inválida." }
  }
  const situacao = String(formData.get("situacao") ?? "")
  if (!["em_investigacao", "resolvida"].includes(situacao)) {
    return { erro: "Situação inválida." }
  }
  const resolucao = String(formData.get("resolucao") ?? "").trim() || null
  const ajuste = parseValorBR(String(formData.get("ajuste_perda") ?? ""))

  const agora = new Date().toISOString()
  const admin = await createAdminClient()

  const { error, count } = await admin
    .from("caixa_ocorrencias")
    .update(
      {
        situacao,
        resolucao,
        ...(situacao === "resolvida"
          ? { resolvida_por_usuario_id: sessao.usuario.id, resolvida_em: agora }
          : {}),
      },
      { count: "exact" }
    )
    .eq("id", ocorrenciaId)
    .eq("conta_id", contaId)
  if (error) return { erro: `Não foi possível atualizar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Ocorrência não encontrada." }

  // Ajuste de perda confirmado na resolução (debita a conta)
  if (situacao === "resolvida" && ajuste !== null && ajuste > 0) {
    await admin.from("caixa_movimentacoes").insert({
      conta_id: contaId,
      tipo: "perda",
      situacao: "confirmada",
      valor: ajuste,
      descricao: `Perda apurada na ocorrência${resolucao ? ` — ${resolucao}` : ""}`,
      criada_por_usuario_id: sessao.usuario.id,
      confirmada_em: agora,
      emp_proprietaria_id: await tenantAtual(),
    })
  }

  revalidarCaixa(contaId)
  redirect(`/painel/financeiro/caixas/${contaId}?salvo=1`)
}

/**
 * Desativa/reativa uma conta de caixa. Com dinheiro ou pendência, só desativa
 * com `acertar=1` e motivo (responsável que não pode prestar contas): o saldo
 * vira acerto e o aporte não confirmado é cancelado.
 */
export async function alternarContaAtiva(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("financeiro_caixa", ["financeiro_caixa_admin"])

  const contaId = String(formData.get("conta_id") ?? "")
  if (!UUID.test(contaId)) return { erro: "Conta inválida." }
  const ativar = formData.get("ativar") === "1"

  const admin = await createAdminClient()
  if (ativar) {
    const { data: conta } = await admin
      .from("caixa_contas")
      .select("responsavel_usuario_id")
      .eq("id", contaId)
      .eq("emp_proprietaria_id", await tenantAtual())
      .maybeSingle()
    if (!conta) return { erro: "Não foi possível conferir a conta. Tente de novo." }
    const { data: outra, error: erroOutra } = await outraContaAtiva(conta.responsavel_usuario_id, contaId)
    if (erroOutra) return { erro: "Não foi possível conferir a conta. Tente de novo." }
    if (outra) {
      return { erro: `A pessoa responsável já tem outra conta de caixa ativa ("${outra.nome}"). Desative-a antes de reativar esta.` }
    }
  }
  if (!ativar) {
    const detalhe = await detalheContaCaixa(contaId).catch(() => null)
    if (!detalhe) return { erro: "Não foi possível conferir a conta. Tente de novo." }
    const estado = estadoParaDesativar(detalhe)
    const falta = faltaParaDesativar(estado)
    if (falta.length > 0) {
      if (formData.get("acertar") !== "1" || !podeAcertarEDesativar(estado)) {
        return { erro: `Antes de desativar, falta ${falta.join("; ")}.` }
      }
      const motivo = String(formData.get("motivo") ?? "").trim()
      if (motivo.length < 5) {
        return { erro: "Explique o que foi feito com o dinheiro e por que o responsável não presta contas.", campo: "motivo" }
      }
      const { erro } = await acertarEDesativar(contaId, sessao.usuario.id, motivo)
      if (erro) return { erro }
      revalidarCaixa(contaId)
      redirect(`/painel/financeiro/caixas/${contaId}?salvo=1`)
    }
  }
  const { error } = await admin
    .from("caixa_contas")
    .update({ ativa: ativar, updated_at: new Date().toISOString() })
    .eq("id", contaId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível atualizar: ${mensagemErro(error)}` }

  revalidarCaixa(contaId)
  redirect(`/painel/financeiro/caixas/${contaId}?salvo=1`)
}

/**
 * Desativa PRIMEIRO (conta desativada não recebe compra nem confirma aporte) e
 * só então soma o saldo: nada entra entre a conta e o acerto. Falhou o acerto,
 * a conta volta a ficar ativa.
 */
async function acertarEDesativar(contaId: string, usuarioId: string, motivo: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const agora = new Date().toISOString()
  const { data: tomada, error } = await admin
    .from("caixa_contas")
    .update({ ativa: false, updated_at: agora })
    .eq("id", contaId)
    .eq("emp_proprietaria_id", emp)
    .eq("ativa", true)
    .neq("situacao", "prestacao_pendente")
    .select("id")
  if (error) return { erro: `Não foi possível desativar: ${mensagemErro(error)}` }
  if (!tomada?.length) return { erro: "A conta mudou enquanto você decidia. Atualize a página." }

  const reativar = () => admin.from("caixa_contas").update({ ativa: true }).eq("id", contaId).eq("emp_proprietaria_id", emp)
  const saldo = await saldoDaConta(contaId).catch(() => null)
  if (saldo === null) {
    await reativar()
    return { erro: "Não foi possível calcular o saldo da conta. Tente de novo." }
  }
  if (saldo !== 0) {
    const { error: erroAcerto } = await admin.from("caixa_movimentacoes").insert({
      conta_id: contaId,
      tipo: "acerto",
      situacao: "confirmada",
      valor: saldo,
      descricao: `Acerto na desativação da conta, sem prestação do responsável. ${motivo}`,
      criada_por_usuario_id: usuarioId,
      confirmada_em: agora,
      emp_proprietaria_id: emp,
    })
    if (erroAcerto) {
      await reativar()
      return { erro: `Não foi possível lançar o acerto: ${mensagemErro(erroAcerto)}` }
    }
  }
  // O dinheiro já está acertado: daqui em diante, falha só vai para o log.
  const { error: erroAporte } = await admin
    .from("caixa_movimentacoes")
    .update({ situacao: "cancelada" })
    .eq("conta_id", contaId)
    .eq("tipo", "aporte")
    .eq("situacao", "pendente")
  if (erroAporte) console.error("[caixa] cancelar aporte pendente:", erroAporte)
  const { error: erroFechar } = await admin.from("caixa_contas").update({ situacao: "fechada" }).eq("id", contaId)
  if (erroFechar) console.error("[caixa] fechar conta desativada:", erroFechar)
  return {}
}
