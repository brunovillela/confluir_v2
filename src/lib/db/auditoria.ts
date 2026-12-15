import "server-only"

import { esquemaAusente } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/** Trilha genérica — ver supabase/auditoria.sql. */

export const TABELAS_AUDITADAS: { tabela: string; rotulo: string }[] = [
  { tabela: "permissoes", rotulo: "Permissões individuais" },
  { tabela: "perfis", rotulo: "Perfis de acesso" },
  { tabela: "perfil_permissoes", rotulo: "Permissões dos perfis" },
  { tabela: "usuario_perfis", rotulo: "Perfis por usuário" },
  { tabela: "usuarios", rotulo: "Usuários" },
  { tabela: "filiacoes", rotulo: "Filiações" },
  { tabela: "filiacao_vinculos", rotulo: "Vínculos de filiação" },
  { tabela: "filiacao_prontuario", rotulo: "Prontuário do filiado (alterações e exclusões)" },
  { tabela: "filiacao_recebe_remessa", rotulo: "Remessas das receitas" },
  { tabela: "filiacao_recebe_comprovacao", rotulo: "Depósitos das receitas" },
  { tabela: "filiacao_cobrancas", rotulo: "Cobranças Pix" },
  { tabela: "dados_bancarios", rotulo: "Dados bancários" },
  { tabela: "fornecedores", rotulo: "Fornecedores" },
  { tabela: "compras_fornecedores", rotulo: "Fornecedores (compras)" },
  { tabela: "ordens_pagamento", rotulo: "Ordens de pagamento" },
  { tabela: "contratos", rotulo: "Contratos" },
  { tabela: "auth_identidades", rotulo: "Identidades de acesso" },
  { tabela: "cessao_espacos", rotulo: "Espaços" },
  { tabela: "financeiro_config", rotulo: "Configuração financeira" },
  { tabela: "caixa_contas", rotulo: "Contas de caixa" },
  { tabela: "empresa", rotulo: "Organização / empresas" },
  { tabela: "plataforma_admins", rotulo: "Super-admins" },
  // Filiados › Área do associado: o cartão de cada parte leva para cá ("Ver histórico").
  { tabela: "portal_partes", rotulo: "Área do associado (partes do portal)" },
]

export function rotuloTabela(tabela: string): string {
  return TABELAS_AUDITADAS.find((t) => t.tabela === tabela)?.rotulo ?? tabela
}

export type LinhaAuditoria = {
  id: number
  tabela: string
  registroId: string | null
  operacao: "INSERT" | "UPDATE" | "DELETE"
  campos: string[]
  antes: Record<string, unknown> | null
  depois: Record<string, unknown> | null
  usuarioId: string | null
  usuarioNome: string | null
  papel: string | null
  momento: string
}

export type FiltrosAuditoria = {
  tabela?: string
  registro?: string
  usuarioId?: string
  de?: string
  ate?: string
}

export async function listarAuditoria(
  filtros: FiltrosAuditoria,
  pagina: number,
  porPagina: number
): Promise<{ linhas: LinhaAuditoria[]; total: number; disponivel: boolean }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let q = admin
    .from("auditoria")
    .select("id, tabela, registro_id, operacao, campos, antes, depois, usuario_id, papel, momento", { count: "exact" })
    .eq("emp_proprietaria_id", emp)
    .order("id", { ascending: false })
  if (filtros.tabela) q = q.eq("tabela", filtros.tabela)
  if (filtros.registro) q = q.eq("registro_id", filtros.registro.trim())
  if (filtros.usuarioId) q = q.eq("usuario_id", filtros.usuarioId)
  if (filtros.de) q = q.gte("momento", `${filtros.de}T00:00:00-03:00`)
  if (filtros.ate) q = q.lte("momento", `${filtros.ate}T23:59:59-03:00`)
  const de = (pagina - 1) * porPagina
  const { data, count, error } = await q.range(de, de + porPagina - 1)
  if (error) {
    if (esquemaAusente(error)) return { linhas: [], total: 0, disponivel: false }
    throw new Error(mensagemErro(error))
  }
  const ids = [...new Set((data ?? []).map((l) => l.usuario_id).filter(Boolean).map(String))]
  const nomes = await nomesDeUsuarios(ids)
  return {
    disponivel: true,
    total: count ?? 0,
    linhas: (data ?? []).map((l) => ({
      id: Number(l.id),
      tabela: String(l.tabela),
      registroId: l.registro_id ? String(l.registro_id) : null,
      operacao: l.operacao as LinhaAuditoria["operacao"],
      campos: (l.campos as string[] | null) ?? [],
      antes: (l.antes as Record<string, unknown> | null) ?? null,
      depois: (l.depois as Record<string, unknown> | null) ?? null,
      usuarioId: l.usuario_id ? String(l.usuario_id) : null,
      usuarioNome: l.usuario_id ? (nomes.get(String(l.usuario_id)) ?? null) : null,
      papel: l.papel ? String(l.papel) : null,
      momento: String(l.momento),
    })),
  }
}

/** Uma alteração recente de um registro, crua: quem lê transforma em frases. */
export type AlteracaoRecente = {
  operacao: LinhaAuditoria["operacao"]
  campos: string[]
  antes: Record<string, unknown> | null
  depois: Record<string, unknown> | null
  /** Quem gravou, pelo cabeçalho da requisição (pode faltar em gravação antiga ou do sistema). */
  usuarioId: string | null
  momento: string
}

/**
 * As últimas alterações de cada registro de uma tabela, para mostrar no
 * próprio cartão — hoje, as partes do portal em Filiados › Área do associado
 * (decisão de 15/12/2026: quem tem Gestão da filiação vê as últimas 5, sem
 * depender da Auditoria). A permissão é de quem chama; a leitura é a mesma da
 * Auditoria (só a entidade atual).
 *
 * Uma leitura só, das mais recentes da tabela (até `teto`), agrupada aqui:
 * cabe com folga numa tabela de poucas linhas, como a das partes. Se um
 * registro tiver centenas de mudanças recentes, os outros podem mostrar menos
 * que `porRegistro` — a Auditoria continua com a trilha inteira.
 *
 * `ignorarSo`: alteração que só mexeu nesses campos (além do carimbo de
 * data, que o gatilho já não registra) não conta — não é mudança de negócio.
 */
export async function ultimasAlteracoesDaTabela(
  tabela: string,
  { porRegistro = 5, teto = 300, ignorarSo = [] }: { porRegistro?: number; teto?: number; ignorarSo?: string[] } = {}
): Promise<Map<string, AlteracaoRecente[]>> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("auditoria")
    .select("registro_id, operacao, campos, antes, depois, usuario_id, momento")
    .eq("emp_proprietaria_id", emp)
    .eq("tabela", tabela)
    .order("id", { ascending: false })
    .limit(teto)
  if (error) {
    if (esquemaAusente(error)) return new Map()
    throw new Error(mensagemErro(error))
  }
  const ignorar = new Set(ignorarSo)
  const porId = new Map<string, AlteracaoRecente[]>()
  for (const l of data ?? []) {
    if (!l.registro_id) continue
    const campos = ((l.campos as string[] | null) ?? []).map(String)
    if (l.operacao === "UPDATE" && campos.every((c) => ignorar.has(c))) continue
    const id = String(l.registro_id)
    const lista = porId.get(id) ?? []
    if (lista.length >= porRegistro) continue
    lista.push({
      operacao: l.operacao as LinhaAuditoria["operacao"],
      campos,
      antes: (l.antes as Record<string, unknown> | null) ?? null,
      depois: (l.depois as Record<string, unknown> | null) ?? null,
      usuarioId: l.usuario_id ? String(l.usuario_id) : null,
      momento: String(l.momento),
    })
    porId.set(id, lista)
  }
  return porId
}

async function nomesDeUsuarios(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const admin = await createAdminClient()
  const { data } = await admin.from("usuarios").select("id, nome_completo, nome_guerra, email").in("id", ids)
  return new Map(
    (data ?? []).map((u) => [
      String(u.id),
      String(u.nome_completo ?? u.nome_guerra ?? u.email ?? u.id),
    ])
  )
}

/** Usuários do painel (quem tem linha em `permissoes`) para o filtro. */
export async function usuariosDoPainel(): Promise<{ id: string; nome: string }[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: perms } = await admin.from("permissoes").select("usuario_id").eq("emp_proprietaria_id", emp)
  const ids = [...new Set((perms ?? []).map((p) => p.usuario_id).filter(Boolean).map(String))]
  const nomes = await nomesDeUsuarios(ids)
  return ids
    .map((id) => ({ id, nome: nomes.get(id) ?? id }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}
