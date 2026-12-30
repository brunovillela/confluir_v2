import "server-only"

import { esquemaAusente } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * LIVRO DE EXPORTAÇÕES (achado M5 da RIPD da base multi-entidade,
 * docs/lgpd/ripd-base-multitenant.md): toda rota que entrega um arquivo com
 * dado pessoal em massa chama `registrarExportacao` antes de responder.
 * Grava pelo service_role com o tenant explícito; a entidade só lê
 * (policy tenant_isolation FOR SELECT), em Gestão › Auditoria.
 */

export type CategoriaExportada = "identificacao" | "cpf" | "sindical" | "saude" | "financeiro" | "trabalhista" | "voto"

export const RECURSOS_EXPORTACAO = {
  filiados: { rotulo: "Lista de filiados", categorias: ["identificacao", "cpf", "sindical"] },
  filiados_relatorio: { rotulo: "Relatório de filiados", categorias: ["identificacao", "cpf", "sindical"] },
  filiacao_inadimplentes: { rotulo: "Filiados inadimplentes", categorias: ["identificacao", "cpf", "sindical", "financeiro"] },
  filiacao_cobrancas: { rotulo: "Cobranças da contribuição", categorias: ["identificacao", "cpf", "sindical", "financeiro"] },
  filiacao_pendentes: { rotulo: "Cadastros pendentes", categorias: ["identificacao", "cpf", "sindical"] },
  filiacao_verificacao_lista: { rotulo: "Verificação de filiação por lista", categorias: ["identificacao", "cpf", "sindical"] },
  filiacao_relacao: { rotulo: "Relação de descontos de uma fonte", categorias: ["identificacao", "cpf", "sindical", "financeiro"] },
  etiquetas: { rotulo: "Etiquetas dos Correios", categorias: ["identificacao", "sindical"] },
  links_voto: { rotulo: "Links de voto dos aptos", categorias: ["identificacao", "cpf", "voto"] },
  apuracao_relatorio: { rotulo: "Relação de votantes (apuração)", categorias: ["identificacao", "cpf", "voto"] },
  aptos_rodada: { rotulo: "Relação de aptos da rodada", categorias: ["identificacao", "cpf", "voto"] },
  cat: { rotulo: "CATs", categorias: ["identificacao", "saude", "trabalhista"] },
  folha_movimento: { rotulo: "Movimento da folha (contabilidade)", categorias: ["identificacao", "cpf", "trabalhista", "financeiro"] },
  funcionarios_relatorio: { rotulo: "Relatório de funcionários", categorias: ["identificacao", "cpf", "trabalhista", "financeiro", "saude"] },
  ponto_remessa: { rotulo: "Remessa de controle de ponto", categorias: ["identificacao", "cpf", "trabalhista"] },
  ponto_relatorio: { rotulo: "Relatório do ponto e das horas extras", categorias: ["identificacao", "trabalhista", "financeiro"] },
  ponto_fiscalizacao: { rotulo: "Dossiê do ponto para fiscalização", categorias: ["identificacao", "trabalhista", "saude"] },
  ponto_funcionario: { rotulo: "Relatório do ponto de um funcionário", categorias: ["identificacao", "trabalhista", "saude"] },
  ponto_espelho: { rotulo: "Espelho de ponto (o próprio funcionário)", categorias: ["identificacao", "trabalhista", "saude"] },
  ponto_uso_fora: { rotulo: "Uso fora do expediente", categorias: ["identificacao", "trabalhista"] },
  remessa_cnab: { rotulo: "Remessa/retorno bancário (CNAB)", categorias: ["identificacao", "cpf", "financeiro"] },
  ordens: { rotulo: "Ordens de pagamento", categorias: ["identificacao", "financeiro"] },
  contabil: { rotulo: "Lançamentos contábeis", categorias: ["identificacao", "cpf", "financeiro"] },
  compras: { rotulo: "Compras", categorias: ["identificacao", "financeiro"] },
  contratos: { rotulo: "Contratos", categorias: ["identificacao", "financeiro"] },
  fornecedores: { rotulo: "Fornecedores", categorias: ["identificacao", "cpf", "financeiro"] },
  reembolsos: { rotulo: "Reembolsos a filiados", categorias: ["identificacao", "cpf", "sindical", "financeiro"] },
  custeios: { rotulo: "Custeios institucionais", categorias: ["identificacao", "financeiro"] },
  viagens: { rotulo: "Viagens", categorias: ["identificacao"] },
  juridico_processos: { rotulo: "Processos jurídicos", categorias: ["identificacao", "trabalhista"] },
  juridico_encaminhamentos: { rotulo: "Encaminhamentos a escritórios", categorias: ["identificacao", "sindical", "trabalhista"] },
  juridico_painel: { rotulo: "Painel político do Jurídico", categorias: ["trabalhista"] },
  juridico_homologacoes: { rotulo: "Homologações", categorias: ["identificacao", "trabalhista"] },
  patrimonio: { rotulo: "Patrimônio", categorias: ["identificacao"] },
  oposicao: { rotulo: "Oposições à contribuição", categorias: ["identificacao", "cpf", "sindical", "trabalhista"] },
  oposicao_empregador: { rotulo: "Relação de oposições ao empregador", categorias: ["identificacao", "cpf", "trabalhista"] },
  atas: { rotulo: "Atas de reunião", categorias: ["identificacao"] },
  deliberacoes: { rotulo: "Deliberações das atas", categorias: ["identificacao"] },
  oposicao_dossie: { rotulo: "Dossiê da oposição", categorias: ["identificacao", "cpf", "sindical", "trabalhista"] },
  eventos_confirmados: { rotulo: "Relação de confirmados do evento", categorias: ["identificacao", "cpf", "sindical"] },
  eventos_certificados: { rotulo: "Certificados de participação do evento", categorias: ["identificacao"] },
  ia_uso: { rotulo: "Uso da IA (Gestão)", categorias: ["identificacao"] },
  email_envios: { rotulo: "E-mails enviados (Gestão)", categorias: ["identificacao"] },
  email_bloqueios: { rotulo: "E-mails bloqueados (Gestão)", categorias: ["identificacao"] },
} as const satisfies Record<string, { rotulo: string; categorias: readonly CategoriaExportada[] }>

export type RecursoExportacao = keyof typeof RECURSOS_EXPORTACAO

export const ROTULO_CATEGORIA: Record<CategoriaExportada, string> = {
  identificacao: "identificação",
  cpf: "CPF",
  sindical: "filiação sindical",
  saude: "saúde",
  financeiro: "financeiro",
  trabalhista: "trabalhista",
  voto: "votação",
}

export function rotuloRecurso(recurso: string): string {
  return (RECURSOS_EXPORTACAO as Record<string, { rotulo: string }>)[recurso]?.rotulo ?? recurso
}

/** Categorias do registro: as informadas, limitadas às do recurso; sem elas, as do recurso. */
export function categoriasRegistradas(recurso: RecursoExportacao, informadas?: readonly CategoriaExportada[]): CategoriaExportada[] {
  const doRecurso: readonly CategoriaExportada[] = RECURSOS_EXPORTACAO[recurso].categorias
  if (!informadas) return [...doRecurso]
  return doRecurso.filter((c) => informadas.includes(c))
}

/** Parâmetros da URL (sem `formato`, que vira coluna própria). */
function filtrosDaUrl(url: URL): Record<string, string | string[]> {
  const f: Record<string, string | string[]> = {}
  for (const k of new Set(url.searchParams.keys())) {
    if (k === "formato") continue
    const v = url.searchParams.getAll(k).filter((x) => x !== "")
    if (v.length) f[k] = v.length === 1 ? v[0] : v
  }
  return f
}

/**
 * Registra o arquivo no livro. Não derruba a exportação se o registro
 * falhar (o erro vai ao console/Sentry): a rota já checou a permissão.
 */
export async function registrarExportacao(
  request: Request,
  dados: {
    usuarioId: string | null | undefined
    recurso: RecursoExportacao
    formato: "csv" | "xlsx" | "pdf" | "cnab"
    quantidade: number | null
    /** Recorte legível quando a URL não conta tudo (ex.: id da rodada vem do caminho). */
    filtros?: Record<string, unknown>
    /**
     * Categorias que o arquivo leva de fato, quando o usuário escolhe as colunas
     * (ex.: relatório de funcionários sem CPF). Só vale o que estiver dentro das
     * categorias do recurso; sem isso, vale a lista toda do recurso.
     */
    categorias?: readonly CategoriaExportada[]
  }
): Promise<void> {
  const url = new URL(request.url)
  try {
    // Fora de TABELAS_TENANT: o createAdminClient grava pelo service_role
    // (o tenant só tem SELECT nesta tabela).
    const { error } = await (await createAdminClient())
      .from("lgpd_exportacoes")
      .insert({
        emp_proprietaria_id: await tenantAtual(),
        usuario_id: dados.usuarioId ?? null,
        recurso: dados.recurso,
        rota: url.pathname,
        formato: dados.formato,
        filtros: { ...filtrosDaUrl(url), ...(dados.filtros ?? {}) },
        quantidade: dados.quantidade,
        categorias: categoriasRegistradas(dados.recurso, dados.categorias),
      })
    if (error) console.error("Falha ao registrar exportação no livro:", error.message)
  } catch (e) {
    console.error("Falha ao registrar exportação no livro:", e instanceof Error ? e.message : e)
  }
}

// ── Leitura (tela de auditoria) ─────────────────────────────────────────────

export type LinhaExportacao = {
  id: string
  recurso: string
  rota: string
  formato: string | null
  filtros: Record<string, unknown>
  quantidade: number | null
  categorias: string[]
  usuarioId: string | null
  momento: string
}

export async function listarExportacoes(
  filtros: { recurso?: string; usuarioId?: string; de?: string; ate?: string },
  pagina: number,
  porPagina: number
): Promise<{ linhas: LinhaExportacao[]; total: number; disponivel: boolean }> {
  const admin = await createAdminClient()
  let q = admin
    .from("lgpd_exportacoes")
    .select("id, recurso, rota, formato, filtros, quantidade, categorias, usuario_id, created_at", { count: "exact" })
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("created_at", { ascending: false })
  if (filtros.recurso) q = q.eq("recurso", filtros.recurso)
  if (filtros.usuarioId) q = q.eq("usuario_id", filtros.usuarioId)
  if (filtros.de) q = q.gte("created_at", `${filtros.de}T00:00:00-03:00`)
  if (filtros.ate) q = q.lte("created_at", `${filtros.ate}T23:59:59-03:00`)
  const de = (pagina - 1) * porPagina
  const { data, count, error } = await q.range(de, de + porPagina - 1)
  if (error) {
    if (esquemaAusente(error)) return { linhas: [], total: 0, disponivel: false }
    throw new Error(mensagemErro(error))
  }
  return {
    disponivel: true,
    total: count ?? 0,
    linhas: (data ?? []).map((l) => ({
      id: String(l.id),
      recurso: String(l.recurso),
      rota: String(l.rota),
      formato: l.formato ? String(l.formato) : null,
      filtros: (l.filtros as Record<string, unknown> | null) ?? {},
      quantidade: l.quantidade === null || l.quantidade === undefined ? null : Number(l.quantidade),
      categorias: (l.categorias as string[] | null) ?? [],
      usuarioId: l.usuario_id ? String(l.usuario_id) : null,
      momento: String(l.created_at),
    })),
  }
}
