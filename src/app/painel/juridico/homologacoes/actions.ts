"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { limparCpf, validarCpf } from "@/lib/cpf"
import {
  atualizarHomologacao,
  criarHomologacao,
  gravarParecer,
  obterHomologacao,
  type DadosHomologacao,
} from "@/lib/db/juridico"
import { anotarNoProntuario } from "@/lib/db/prontuario"
import { createAdminClient } from "@/lib/supabase/admin"
import { motivoValido } from "@/lib/juridico-constantes"
import { aplicarRegraAutomatica } from "@/lib/db/juridico-homologacao"
import { resultadoValido } from "@/lib/juridico-homologacao"

const CHAVES: [string, string[]] = [
  "juridico_homologacoes",
  ["juridico_geral", "juridico_gestao"],
]

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function dataISO(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null
}

function revalidar(id?: string) {
  revalidatePath("/painel/filiados/homologacoes")
  revalidatePath("/painel/juridico")
  revalidatePath("/painel/juridico/homologacoes")
  if (id) revalidatePath(`/painel/juridico/homologacoes/${id}`)
}

/** Lê e valida os campos comuns de criação/edição. */
function lerDados(
  formData: FormData
): { dados?: DadosHomologacao; erro?: string } {
  const data = dataISO(texto(formData, "data"))
  if (!data) return { erro: "Informe a data da homologação." }

  const motivoBruto = texto(formData, "motivo")
  const motivo = motivoBruto === "" ? null : motivoBruto
  if (motivo && !motivoValido(motivo)) return { erro: "Motivo inválido." }

  const filiadoId = texto(formData, "filiado_id") || null

  let trabalhadorNome: string | null = null
  let trabalhadorCpf: string | null = null
  if (!filiadoId) {
    trabalhadorNome = texto(formData, "trabalhador_nome") || null
    if (!trabalhadorNome) {
      return {
        erro: "Escolha um filiado ou informe o nome do trabalhador não-filiado.",
      }
    }
    const cpfBruto = texto(formData, "trabalhador_cpf")
    if (cpfBruto) {
      if (!validarCpf(cpfBruto)) return { erro: "CPF do trabalhador inválido." }
      trabalhadorCpf = limparCpf(cpfBruto)
    }
  }

  const resultado = texto(formData, "resultado") || null
  if (resultado && !resultadoValido(resultado)) return { erro: "Resultado inválido." }
  const ressalvas = resultado === "com_ressalvas" || resultado === "recusada" ? texto(formData, "ressalvas").slice(0, 8000) || null : null
  if (resultado === "com_ressalvas" && !ressalvas) return { erro: "Escreva quais foram as ressalvas." }

  return {
    dados: {
      data,
      data_demissao: dataISO(texto(formData, "data_demissao")),
      motivo,
      fonte_pg_id: texto(formData, "fonte_pg_id") || null,
      filiado_id: filiadoId,
      trabalhador_nome: trabalhadorNome,
      trabalhador_cpf: trabalhadorCpf,
      observacoes: texto(formData, "observacoes") || null,
      resultado,
      ressalvas,
      data_pagamento: dataISO(texto(formData, "data_pagamento")),
      data_entrega_documentos: dataISO(texto(formData, "data_entrega_documentos")),
    },
  }
}

/**
 * Homologação de filiado vai ao prontuário dele, ligada ao registro do
 * Jurídico (o histórico do Bubble já era assim; o sistema novo não anotava).
 */
async function anotarHomologacao(
  id: string,
  dados: DadosHomologacao,
  usuarioId: string,
  como: "registrada" | "ligada a este filiado"
): Promise<void> {
  if (!dados.filiado_id) return
  let empregador: string | null = null
  if (dados.fonte_pg_id) {
    const { data } = await (await createAdminClient())
      .from("empresa")
      .select("empresa, nome_fantasia, nome_razao")
      .eq("id", dados.fonte_pg_id)
      .maybeSingle()
    empregador = String(data?.empresa || data?.nome_fantasia || data?.nome_razao || "") || null
  }
  const dia = (d: string | null) => (d ? d.split("-").reverse().join("/") : null)
  await anotarNoProntuario({
    filiacaoId: dados.filiado_id,
    tipo: "Homologação",
    descricao: [
      `Homologação de ${dia(dados.data)} ${como} no Jurídico`,
      empregador ? `empregador: ${empregador}` : null,
      dados.motivo ? `motivo: ${dados.motivo}` : null,
      dados.data_demissao ? `demissão em ${dia(dados.data_demissao)}` : null,
    ]
      .filter(Boolean)
      .join("; ") + ".",
    usuarioId,
    homologacaoId: id,
  })
}

/** Sobe o parecer, se veio um PDF no formulário. */
async function subirParecer(
  formData: FormData,
  id: string
): Promise<{ erro?: string }> {
  const arquivo = formData.get("parecer")
  if (arquivo instanceof File && arquivo.size > 0) {
    return gravarParecer(id, arquivo)
  }
  return {}
}

export async function criarHomologacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)

  const { dados, erro } = lerDados(formData)
  if (erro) return { erro }

  const criada = await criarHomologacao(dados!, sessao.usuario.id)
  if (criada.erro) return { erro: criada.erro }
  await anotarHomologacao(criada.id!, dados!, sessao.usuario.id, "registrada")

  // A homologação já foi gravada: se o parecer não subiu, vai para a página
  // dela (com o aviso) em vez de voltar ao formulário — reenviar duplicaria.
  const up = await subirParecer(formData, criada.id!)
  const regra = await aplicarRegraAutomatica(criada.id!, sessao.usuario.id)
  revalidar(criada.id)
  redirect(
    `/painel/juridico/homologacoes/${criada.id}?${up.erro ? "parecer=falhou" : "salvo=1"}${regra ? `&desfiliacao=${regra}` : ""}`
  )
}

export async function atualizarHomologacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)

  const id = texto(formData, "id")
  if (!id) return { erro: "Homologação inválida." }

  const { dados, erro } = lerDados(formData)
  if (erro) return { erro }

  const antes = await obterHomologacao(id)
  if (!antes) return { erro: "Homologação não encontrada." }
  // A desfiliação já feita se apoia nestes três dados.
  if (
    antes.desfiliacao_situacao === "efetivada" &&
    (antes.filiado_id !== dados!.filiado_id || antes.fonte_pg_id !== dados!.fonte_pg_id || antes.data_demissao !== dados!.data_demissao)
  ) {
    return { erro: "Esta homologação já encerrou um vínculo. Para trocar o trabalhador, o empregador ou a data da demissão, desfaça a desfiliação antes." }
  }
  const atualizada = await atualizarHomologacao(id, dados!)
  if (atualizada.erro) return { erro: atualizada.erro }
  // Só quando o filiado passou a ser este (correção do trabalhador): quem já
  // tinha a nota não ganha outra a cada edição.
  if (dados!.filiado_id && antes.filiado_id !== dados!.filiado_id) {
    await anotarHomologacao(id, dados!, sessao.usuario.id, "ligada a este filiado")
  }

  const up = await subirParecer(formData, id)
  const regra = await aplicarRegraAutomatica(id, sessao.usuario.id)
  revalidar(id)
  if (up.erro) return { erro: up.erro }
  redirect(`/painel/juridico/homologacoes/${id}?salvo=1${regra ? `&desfiliacao=${regra}` : ""}`)
}
