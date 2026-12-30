"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  atualizarProcesso,
  criarProcesso,
  type DadosProcesso,
} from "@/lib/db/juridico"
import { hojeSP } from "@/lib/db/comum"
import { buscarPublicacoesAgora } from "@/lib/db/juridico-acompanhamento"
import { digitosCnj, normalizarNumeroProcesso } from "@/lib/djen"
import { parseMoedaBR } from "@/lib/valores"
import { statusProcessoValido, tipoProcessoValido } from "@/lib/juridico-constantes"

const CHAVES: [string, string[]] = [
  "juridico_geral",
  ["juridico_gestao", "juridico_homologacoes"],
]

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function dataISO(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null
}

function revalidar(id?: string) {
  revalidatePath("/painel/juridico")
  revalidatePath("/painel/juridico/processos")
  revalidatePath("/painel/juridico/politico")
  if (id) revalidatePath(`/painel/juridico/processos/${id}`)
}

function lerDados(formData: FormData): { dados?: DadosProcesso; erro?: string } {
  const numeroBruto = texto(formData, "numero_processo")
  if (!numeroBruto) return { erro: "Informe o número do processo." }
  const { numero, erro: erroNumero } = normalizarNumeroProcesso(numeroBruto)
  if (!numero) return { erro: erroNumero ?? "Número do processo inválido." }

  const valores: Record<"valor_causa" | "valor_obtido", number | null> = { valor_causa: null, valor_obtido: null }
  for (const [campo, rotulo] of [["valor_causa", "Valor da causa"], ["valor_obtido", "Valor obtido"]] as const) {
    const bruto = texto(formData, campo)
    if (!bruto) continue
    const v = parseMoedaBR(bruto)
    if (v === null || v < 0) return { erro: `${rotulo}: informe um valor como 1.234,56.` }
    valores[campo] = v
  }

  const dataResultado = texto(formData, "data_resultado")
  if (dataResultado && !dataISO(dataResultado)) return { erro: "Data do acordo ou da decisão inválida." }
  if (dataResultado > hojeSP()) return { erro: "A data do acordo ou da decisão não pode ser futura." }

  const alcancadosBruto = texto(formData, "trabalhadores_alcancados").replace(/\./g, "")
  if (alcancadosBruto && !/^[1-9]\d{0,6}$/.test(alcancadosBruto)) {
    return { erro: "Trabalhadores alcançados: informe um número inteiro, como 350." }
  }

  const tipoBruto = texto(formData, "tipo")
  if (tipoBruto && !tipoProcessoValido(tipoBruto)) {
    return { erro: "Área do direito inválida." }
  }

  const statusBruto = texto(formData, "status_processo")
  if (statusBruto && !statusProcessoValido(statusBruto)) {
    return { erro: "Status inválido." }
  }

  const outrasPartes = texto(formData, "outras_partes")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)

  const filiadoIds = formData
    .getAll("filiado_id")
    .map((v) => String(v).trim())
    .filter(Boolean)

  return {
    dados: {
      numero_processo: numero,
      tipo: tipoBruto || null,
      coletivo: texto(formData, "coletivo") === "sim",
      status_processo: statusBruto || null,
      data_abertura: dataISO(texto(formData, "data_abertura")),
      parte_assessorada: texto(formData, "parte_assessorada") || null,
      outras_partes: outrasPartes,
      observacoes: texto(formData, "observacoes") || null,
      assessoria_id: texto(formData, "assessoria_id") || null,
      responsavel_id: texto(formData, "responsavel_id") || null,
      empregador_id: texto(formData, "empregador_id") || null,
      objeto: texto(formData, "objeto") || null,
      ...valores,
      data_resultado: dataResultado || null,
      trabalhadores_alcancados: alcancadosBruto ? Number(alcancadosBruto) : null,
      acompanhar_publicacoes: texto(formData, "acompanhar_publicacoes") === "sim",
      filiadoIds,
    },
  }
}

export async function criarProcessoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)

  const { dados, erro } = lerDados(formData)
  if (erro) return { erro }

  const criado = await criarProcesso(dados!, sessao.usuario.id)
  if (criado.erro) return { erro: criado.erro }

  // Traz o histórico já na abertura. Se o diário não responder, o processo
  // está salvo e a página dele mostra o aviso; a rotina diária tenta de novo.
  if (dados!.acompanhar_publicacoes && digitosCnj(dados!.numero_processo)) {
    await buscarPublicacoesAgora(criado.id!).catch((e) => console.error("[juridico] primeira busca:", e))
  }

  revalidar(criado.id)
  redirect(`/painel/juridico/processos/${criado.id}?salvo=1`)
}

export async function atualizarProcessoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)

  const id = texto(formData, "id")
  if (!id) return { erro: "Processo inválido." }

  const { dados, erro } = lerDados(formData)
  if (erro) return { erro }

  const atualizado = await atualizarProcesso(id, dados!, sessao.usuario.id)
  if (atualizado.erro) return { erro: atualizado.erro }

  revalidar(id)
  redirect(`/painel/juridico/processos/${id}?salvo=1`)
}
