import "server-only"

import { esquemaAusente, texto } from "@/lib/db/comum"
import { mensagemErro } from "@/lib/erro-amigavel"
import { MAX_CONTATOS_EMERGENCIA, VINCULOS_EMERGENCIA } from "@/lib/filiacao"
import { AVISO_INDISPONIVEL } from "@/lib/mensagens-sistema"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Contatos de emergência do FUNCIONÁRIO (11/12/2026) — quem avisar em caso
 * de acidente ou urgência no trabalho. Editados pela gestão do Pessoal (ficha
 * do funcionário) e pelo próprio funcionário (Meu perfil). Separados dos do
 * filiado (filiacao_contatos_emergencia), que são da filiação.
 * Migração: 20261211153216_pessoal_contatos_emergencia.
 */

export type ContatoEmergenciaFuncionario = {
  id: string
  nome: string
  telefone: string
  vinculo: string | null
  origem: "painel" | "perfil"
}

const TABELA = "pessoal_contatos_emergencia"

const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "")

function deLinha(c: Record<string, unknown>): ContatoEmergenciaFuncionario {
  return {
    id: String(c.id),
    nome: texto(c.nome) ?? "",
    telefone: texto(c.telefone) ?? "",
    vinculo: texto(c.vinculo),
    origem: c.origem === "perfil" ? "perfil" : "painel",
  }
}

export async function listarContatosEmergenciaFuncionario(
  funcionarioId: string
): Promise<{ disponivel: boolean; contatos: ContatoEmergenciaFuncionario[] }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from(TABELA)
    .select("id, nome, telefone, vinculo, origem")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("funcionario_id", funcionarioId)
    .order("created_at", { ascending: true })
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, contatos: [] }
    throw new Error(`Falha ao listar contatos de emergência: ${mensagemErro(error)}`)
  }
  return { disponivel: true, contatos: (data ?? []).map((c) => deLinha(c as Record<string, unknown>)) }
}

/**
 * Os contatos de várias pessoas de uma vez (relatório de funcionários).
 * Tabela ausente → mapa vazio e `disponivel: false` (o relatório segue).
 */
export async function contatosEmergenciaPorFuncionario(
  funcionarioIds: string[]
): Promise<{ disponivel: boolean; porFuncionario: Map<string, ContatoEmergenciaFuncionario[]> }> {
  const porFuncionario = new Map<string, ContatoEmergenciaFuncionario[]>()
  if (!funcionarioIds.length) return { disponivel: true, porFuncionario }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from(TABELA)
    .select("id, funcionario_id, nome, telefone, vinculo, origem")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("funcionario_id", funcionarioIds)
    .order("created_at", { ascending: true })
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, porFuncionario }
    throw new Error(`Falha ao ler os contatos de emergência: ${mensagemErro(error)}`)
  }
  for (const c of (data ?? []) as Record<string, unknown>[]) {
    const k = String(c.funcionario_id)
    porFuncionario.set(k, [...(porFuncionario.get(k) ?? []), deLinha(c)])
  }
  return { disponivel: true, porFuncionario }
}

/** Valida o formulário; devolve os dados limpos ou a mensagem de erro. */
export function lerContatoEmergenciaFuncionario(
  formData: FormData
): { erro: string } | { dados: { nome: string; telefone: string; vinculo: string } } {
  const nome = String(formData.get("nome") ?? "").replace(/\s+/g, " ").trim()
  const telefone = digitos(String(formData.get("telefone") ?? ""))
  const vinculo = String(formData.get("vinculo") ?? "").trim()
  if (nome.length < 2) return { erro: "Informe o nome do contato." }
  if (nome.length > 120) return { erro: "O nome ficou longo demais." }
  if (telefone.length < 10 || telefone.length > 11) {
    return { erro: "Informe o telefone com DDD, ex.: (22) 99999-9999." }
  }
  if (!(VINCULOS_EMERGENCIA as readonly string[]).includes(vinculo)) {
    return { erro: "Escolha o vínculo com o funcionário." }
  }
  return { dados: { nome, telefone, vinculo } }
}

/** Cria (sem `id`) ou atualiza um contato do funcionário. */
export async function salvarContatoEmergenciaFuncionario(p: {
  funcionarioId: string
  id?: string | null
  dados: { nome: string; telefone: string; vinculo: string }
  origem: "painel" | "perfil"
  usuarioId: string
}): Promise<{ erro?: string }> {
  const { contatos, disponivel } = await listarContatosEmergenciaFuncionario(p.funcionarioId)
  if (!disponivel) return { erro: AVISO_INDISPONIVEL }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  if (p.id) {
    // Só atualiza contato desta mesma pessoa (o id veio do formulário).
    if (!contatos.some((c) => c.id === p.id)) return { erro: "Contato não encontrado." }
    const { error } = await admin
      .from(TABELA)
      .update({ ...p.dados, origem: p.origem, atualizado_por: p.usuarioId, updated_at: new Date().toISOString() })
      .eq("id", p.id)
      .eq("funcionario_id", p.funcionarioId)
      .eq("emp_proprietaria_id", emp)
    if (error) return { erro: `Falha ao salvar o contato: ${mensagemErro(error)}` }
    return {}
  }
  if (contatos.length >= MAX_CONTATOS_EMERGENCIA) {
    return { erro: `Cada funcionário pode ter até ${MAX_CONTATOS_EMERGENCIA} contatos de emergência.` }
  }
  const { error } = await admin.from(TABELA).insert({
    ...p.dados,
    emp_proprietaria_id: emp,
    funcionario_id: p.funcionarioId,
    origem: p.origem,
    atualizado_por: p.usuarioId,
  })
  if (error) return { erro: `Falha ao adicionar o contato: ${mensagemErro(error)}` }
  return {}
}

export async function excluirContatoEmergenciaFuncionario(funcionarioId: string, id: string): Promise<{ erro?: string }> {
  const { contatos, disponivel } = await listarContatosEmergenciaFuncionario(funcionarioId)
  if (!disponivel) return { erro: AVISO_INDISPONIVEL }
  if (!contatos.some((c) => c.id === id)) return { erro: "Contato não encontrado." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from(TABELA)
    .delete()
    .eq("id", id)
    .eq("funcionario_id", funcionarioId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Falha ao excluir o contato: ${mensagemErro(error)}` }
  return {}
}
