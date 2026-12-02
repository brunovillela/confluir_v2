"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { cpfConfiavel, grafiasDoCpf } from "@/lib/cpf"
import { type EstadoForm } from "@/lib/contas"
import {
  enviarDocumentoDoVinculo,
  removerArquivos,
  removerDocumentoDoVinculo,
  type TipoDocumento,
} from "@/lib/db/filiacao-documentos"
import { MOTIVOS_DESFILIACAO, rotuloMotivoDesfiliacao } from "@/lib/churn-constantes"
import { anotarNoProntuario } from "@/lib/db/prontuario"
import { formatarData } from "@/lib/formato"
import { invalidarCacheChurn } from "@/lib/db/churn"
import { CONDICOES_NA_FONTE, REGIMES_TRABALHO } from "@/lib/filiacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { avisoIndisponivel } from "@/lib/mensagens-sistema"
import { mensagemErro as traduzirErro } from "@/lib/erro-amigavel"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATA = /^\d{4}-\d{2}-\d{2}$/

/** Campos editáveis do vínculo de filiação. */
function lerCampos(formData: FormData) {
  const texto = (campo: string) => {
    const v = String(formData.get(campo) ?? "").trim()
    return v === "" ? null : v
  }
  const data = (campo: string) => {
    const v = String(formData.get(campo) ?? "")
    return DATA.test(v) ? v : null
  }
  const fonte = String(formData.get("fonte_pagadora_id") ?? "")
  const opcao = <T extends string>(campo: string, lista: readonly T[]): T | null => {
    const v = texto(campo)
    return v && (lista as readonly string[]).includes(v) ? (v as T) : null
  }
  return {
    fonte_pagadora_id: UUID.test(fonte) ? fonte : null,
    cargo: texto("cargo"),
    lotacao: texto("lotacao"),
    matricula: texto("matricula"),
    data_entrada_admissao: data("data_entrada_admissao"),
    data_saida_demissao: data("data_saida_demissao"),
    data_filiacao: data("data_filiacao"),
    data_desfiliacao: data("data_desfiliacao"),
    condicao_na_fonte: opcao("condicao_na_fonte", CONDICOES_NA_FONTE),
    regime_trabalho: opcao("regime_trabalho", REGIMES_TRABALHO),
    desfiliacao_motivo: opcao(
      "desfiliacao_motivo",
      MOTIVOS_DESFILIACAO.map((m) => m.chave)
    ),
  }
}

// ── Nota no prontuário (revisão da Filiação, item 15) ────────────────────────
// Criar, alterar ou excluir vínculo e anexar ou remover ficha/carta deixam o
// que mudou no prontuário da pessoa: quem registrou a desfiliação numa fonte,
// e quando, passa a ter resposta na própria ficha.

type CamposVinculo = ReturnType<typeof lerCampos>
const ROTULOS: [keyof CamposVinculo, string][] = [
  ["fonte_pagadora_id", "fonte"],
  ["matricula", "matrícula na fonte"],
  ["cargo", "cargo"],
  ["lotacao", "lotação"],
  ["regime_trabalho", "regime"],
  ["condicao_na_fonte", "condição na fonte"],
  ["data_entrada_admissao", "admissão"],
  ["data_saida_demissao", "saída da fonte"],
  ["data_filiacao", "filiação"],
  ["data_desfiliacao", "desfiliação"],
  ["desfiliacao_motivo", "motivo da desfiliação"],
]
const SELECT_VINCULO = ROTULOS.map(([c]) => c).join(", ")

async function nomeDaFonte(id: string | null | undefined): Promise<string> {
  if (!id) return "sem fonte"
  const { data } = await (await createAdminClient())
    .from("empresa")
    .select("empresa, nome_fantasia, nome_razao")
    .eq("id", id)
    .maybeSingle()
  return String(data?.empresa || data?.nome_fantasia || data?.nome_razao || "fonte sem nome")
}

async function valorLegivel(campo: keyof CamposVinculo, v: unknown): Promise<string> {
  if (v === null || v === undefined || v === "") return "—"
  if (campo === "fonte_pagadora_id") return nomeDaFonte(String(v))
  if (campo === "desfiliacao_motivo") return rotuloMotivoDesfiliacao(String(v))
  if (String(campo).startsWith("data_")) return formatarData(String(v))
  return String(v)
}

async function resumoDoVinculo(v: Record<string, unknown>): Promise<string> {
  const partes: string[] = []
  for (const [campo, rotulo] of ROTULOS) {
    if (campo === "fonte_pagadora_id") continue
    const val = v[campo]
    if (val === null || val === undefined || val === "") continue
    partes.push(`${rotulo} ${await valorLegivel(campo, val)}`)
  }
  return partes.join(", ")
}

async function anotarDocumento(
  filiadoId: string,
  vinculoId: string,
  tipo: TipoDocumento,
  acao: "anexada" | "removida",
  usuarioId: string
) {
  if (!UUID.test(filiadoId)) return
  const { data } = await (await createAdminClient())
    .from("filiacao_vinculos")
    .select("fonte_pagadora_id")
    .eq("id", vinculoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  const papel = tipo === "ficha" ? "Ficha de filiação" : "Carta de desfiliação"
  await anotarNoProntuario({
    filiacaoId: filiadoId,
    tipo: tipo === "carta" ? "Desfiliação" : "Filiação",
    descricao: `${papel} ${acao} ${acao === "anexada" ? "ao" : "do"} vínculo com ${await nomeDaFonte(
      (data?.fonte_pagadora_id as string | null) ?? null
    )}.`,
    usuarioId,
  })
}

function mensagemErro(acao: string, error: { code?: string; message: string }): string {
  if (error.code === "42703" || error.code === "PGRST204") {
    // Falta aplicar supabase/vinculos-condicao-fonte-regime.sql.
    return avisoIndisponivel("A condição na fonte")
  }
  return `Não foi possível ${acao}: ${traduzirErro(error)}`
}

function validar(dados: ReturnType<typeof lerCampos>): string | null {
  if (!dados.fonte_pagadora_id) return "Selecione a fonte pagadora."
  if (
    dados.data_filiacao &&
    dados.data_desfiliacao &&
    dados.data_desfiliacao < dados.data_filiacao
  ) {
    return "A desfiliação não pode ser anterior à filiação."
  }
  if (
    dados.data_entrada_admissao &&
    dados.data_saida_demissao &&
    dados.data_saida_demissao < dados.data_entrada_admissao
  ) {
    return "A saída na fonte não pode ser anterior à admissão."
  }
  return null
}

export async function criarVinculo(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")

  const filiadoId = String(formData.get("filiado_id") ?? "")
  if (!UUID.test(filiadoId)) return { erro: "Filiado inválido." }

  const dados = lerCampos(formData)
  const erro = validar(dados)
  if (erro) return { erro }

  const admin = await createAdminClient()

  // O vínculo pertence ao registro de filiação — confere tenant.
  const { data: filiado } = await admin
    .from("filiacoes")
    .select("id")
    .eq("id", filiadoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!filiado) return { erro: "Filiado não encontrado." }

  if (dados.desfiliacao_motivo && !dados.data_desfiliacao) {
    return { erro: "Informe a data de desfiliação para registrar o motivo." }
  }

  const { error } = await admin.from("filiacao_vinculos").insert({
    ...dados,
    filiado_id: filiadoId,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) return { erro: mensagemErro("criar", error) }

  const resumo = await resumoDoVinculo(dados)
  await anotarNoProntuario({
    filiacaoId: filiadoId,
    tipo: "Atualização cadastral",
    descricao: `Vínculo criado: ${await nomeDaFonte(dados.fonte_pagadora_id)}${resumo ? ` (${resumo})` : ""}.`,
    usuarioId: sessao.usuario.id as string,
  })

  if (dados.desfiliacao_motivo) invalidarCacheChurn()
  invalidarCachesDaFiliacao()
  revalidatePath(`/painel/filiados/${filiadoId}`)
  redirect(`/painel/filiados/${filiadoId}?salvo=1`)
}

export async function atualizarVinculo(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")

  const filiadoId = String(formData.get("filiado_id") ?? "")
  const vinculoId = String(formData.get("vinculo_id") ?? "")
  if (!UUID.test(filiadoId) || !UUID.test(vinculoId)) {
    return { erro: "Vínculo inválido." }
  }

  const dados = lerCampos(formData)
  const erro = validar(dados)
  if (erro) return { erro }

  const admin = await createAdminClient()
  // Motivo só em vínculo encerrado — pela data do formulário ou pela de
  // saída do sistema antigo, que o formulário não edita.
  if (dados.desfiliacao_motivo && !dados.data_desfiliacao) {
    const { data: atual } = await admin
      .from("filiacao_vinculos")
      .select("filiacao_data_saida")
      .eq("id", vinculoId)
      .eq("emp_proprietaria_id", await tenantAtual())
      .maybeSingle()
    if (!atual?.filiacao_data_saida) {
      return { erro: "Informe a data de desfiliação para registrar o motivo." }
    }
  }
  const { data: antes } = await admin
    .from("filiacao_vinculos")
    .select(SELECT_VINCULO)
    .eq("id", vinculoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  const { error, count } = await admin
    .from("filiacao_vinculos")
    .update(dados, { count: "exact" })
    .eq("id", vinculoId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: mensagemErro("salvar", error) }
  if (count === 0) return { erro: "Vínculo não encontrado." }

  // Só o que mudou vai para o prontuário.
  if (antes) {
    const anterior = antes as unknown as Record<string, unknown>
    const mudancas: string[] = []
    for (const [campo, rotulo] of ROTULOS) {
      const a = anterior[campo] ?? null
      const d = dados[campo] ?? null
      if (String(a ?? "") === String(d ?? "")) continue
      mudancas.push(`${rotulo}: ${await valorLegivel(campo, a)} → ${await valorLegivel(campo, d)}`)
    }
    if (mudancas.length) {
      const desfiliou = !anterior.data_desfiliacao && Boolean(dados.data_desfiliacao)
      await anotarNoProntuario({
        filiacaoId: filiadoId,
        tipo: desfiliou ? "Desfiliação" : "Atualização cadastral",
        descricao: `Vínculo com ${await nomeDaFonte(dados.fonte_pagadora_id)} alterado: ${mudancas.join("; ")}.`,
        usuarioId: sessao.usuario.id as string,
      })
    }
  }

  invalidarCachesDaFiliacao()
  revalidatePath(`/painel/filiados/${filiadoId}`)
  // Fechou o último vínculo em aberto (item 20): a ficha pede a decisão.
  if (dados.data_desfiliacao && !(antes as unknown as Record<string, unknown> | null)?.data_desfiliacao) {
    // Os vínculos da pessoa (todos os cadastros vivos do CPF), como a ficha mostra.
    const { data: cad } = await admin
      .from("filiacoes")
      .select("cpf")
      .eq("id", filiadoId)
      .eq("emp_proprietaria_id", await tenantAtual())
      .maybeSingle()
    const cpfPessoa = cpfConfiavel(cad?.cpf ?? "")
    const { data: irmaos } = cpfPessoa
      ? await admin
          .from("filiacoes")
          .select("id")
          .eq("emp_proprietaria_id", await tenantAtual())
          .in("cpf", grafiasDoCpf(cpfPessoa))
          .not("filiacao_excluida", "is", true)
      : { data: [] as { id: string }[] }
    const { data: abertos } = await admin
      .from("filiacao_vinculos")
      .select("id")
      .in("filiado_id", [...new Set([filiadoId, ...(irmaos ?? []).map((i) => String(i.id))])])
      .eq("emp_proprietaria_id", await tenantAtual())
      .is("data_desfiliacao", null)
      .is("filiacao_data_saida", null)
      .limit(1)
    if (!abertos?.length) redirect(`/painel/filiados/${filiadoId}?salvo=1&ultimoVinculo=1#sem-vinculo`)
  }
  redirect(`/painel/filiados/${filiadoId}?salvo=1`)
}

export async function excluirVinculo(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")

  const filiadoId = String(formData.get("filiado_id") ?? "")
  const vinculoId = String(formData.get("vinculo_id") ?? "")
  if (!UUID.test(filiadoId) || !UUID.test(vinculoId)) {
    return { erro: "Vínculo inválido." }
  }

  const admin = await createAdminClient()
  const emp = await tenantAtual()

  const { data: antes } = await admin
    .from("filiacao_vinculos")
    .select(`${SELECT_VINCULO}, ficha_filiacao, carta_desfiliacao`)
    .eq("id", vinculoId)
    .eq("emp_proprietaria_id", emp)
    .eq("filiado_id", filiadoId)
    .maybeSingle()

  const { error } = await admin
    .from("filiacao_vinculos")
    .delete()
    .eq("id", vinculoId)
    .eq("emp_proprietaria_id", emp)
    .eq("filiado_id", filiadoId)
  if (error) {
    return {
      erro: "Não foi possível excluir este vínculo — há registros ligados a ele.",
    }
  }

  // Os PDFs anexados saem com o vínculo — só DEPOIS de a linha sair (item 21):
  // antes, uma exclusão recusada deixava o vínculo sem os arquivos.
  if (antes) {
    const v = antes as unknown as Record<string, unknown>
    await removerArquivos([v.ficha_filiacao as string | null, v.carta_desfiliacao as string | null])
  }

  if (antes) {
    const v = antes as unknown as Record<string, unknown>
    const resumo = await resumoDoVinculo(v)
    const papeis = [v.ficha_filiacao ? "ficha de filiação" : null, v.carta_desfiliacao ? "carta de desfiliação" : null].filter(Boolean)
    await anotarNoProntuario({
      filiacaoId: filiadoId,
      tipo: "Atualização cadastral",
      descricao: `Vínculo excluído: ${await nomeDaFonte((v.fonte_pagadora_id as string | null) ?? null)}${resumo ? ` (${resumo})` : ""}.${
        papeis.length ? ` Saíram junto: ${papeis.join(" e ")}.` : ""
      }`,
      usuarioId: sessao.usuario.id as string,
    })
  }

  // A lista de fichas pendentes deriva dos vínculos; sem isto ela mostraria
  // por até 10 minutos alguém que não existe mais.
  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados/cadastros-pendentes")
  revalidatePath(`/painel/filiados/${filiadoId}`)
  redirect(`/painel/filiados/${filiadoId}?salvo=1`)
}

/**
 * Ficha de filiação e carta de desfiliação do vínculo.
 *
 * Reusam as colunas `ficha_filiacao` e `carta_desfiliacao`, que já vinham do
 * Bubble — o que faltava era a tela para pôr e ver o papel.
 */
export async function enviarDocumentoAction(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")
  const filiadoId = String(fd.get("filiadoId") ?? "")
  const vinculoId = String(fd.get("vinculoId") ?? "")
  const tipo = String(fd.get("tipo") ?? "") as TipoDocumento
  if (!vinculoId || (tipo !== "ficha" && tipo !== "carta")) {
    return { erro: "Documento inválido." }
  }

  const arquivo = fd.get("arquivo")
  if (!(arquivo instanceof File)) return { erro: "Escolha o arquivo." }

  const { erro } = await enviarDocumentoDoVinculo(vinculoId, tipo, arquivo)
  if (erro) return { erro }
  await anotarDocumento(filiadoId, vinculoId, tipo, "anexada", sessao.usuario.id as string)

  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados/cadastros-pendentes")
  revalidatePath(`/painel/filiados/${filiadoId}`)
  revalidatePath(`/painel/filiados/${filiadoId}/vinculos/${vinculoId}`)
  return {
    ok:
      tipo === "ficha"
        ? "Ficha de filiação anexada."
        : "Carta de desfiliação anexada.",
  }
}

export async function removerDocumentoAction(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")
  const filiadoId = String(fd.get("filiadoId") ?? "")
  const vinculoId = String(fd.get("vinculoId") ?? "")
  const tipo = String(fd.get("tipo") ?? "") as TipoDocumento
  if (!vinculoId || (tipo !== "ficha" && tipo !== "carta")) {
    return { erro: "Documento inválido." }
  }

  const { erro } = await removerDocumentoDoVinculo(vinculoId, tipo)
  if (erro) return { erro }
  await anotarDocumento(filiadoId, vinculoId, tipo, "removida", sessao.usuario.id as string)

  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados/cadastros-pendentes")
  revalidatePath(`/painel/filiados/${filiadoId}`)
  revalidatePath(`/painel/filiados/${filiadoId}/vinculos/${vinculoId}`)
  return { ok: "Documento removido do vínculo." }
}
