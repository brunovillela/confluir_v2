import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Cadastros que LANÇAM num centro de custo (03/12/2026).
 *
 * POR QUÊ: projetos, contratos, configurações etc. guardam um centro e o passam
 * às ordens que geram. Marcar o centro como "não usável" só o tira das listas
 * de escolha — o cadastro continua lançando nele. Em produção, um projeto com a
 * conta sintética 52600 levou 8 compras e 21 reembolsos para ela em novembro.
 *
 * COMO: uma leitura por tabela, filtrada pelos centros pedidos. Só entram os
 * cadastros vivos (contrato ativo, finalidade ativa, conta bancária ativa…);
 * projeto finalizado entra marcado, pois compras e reembolsos ainda se ligam a
 * ele.
 */
export type CadastroNoCentro = {
  centroId: string
  tipo: string
  rotulo: string
  href: string
  /** Ex.: "finalizado". */
  detalhe: string | null
  /** false = não gera lançamento novo (aparece na ficha, não no alerta). */
  ativo: boolean
}

type Linha = Record<string, unknown>
const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null)

export async function cadastrosNosCentros(centroIds: string[]): Promise<CadastroNoCentro[]> {
  const ids = [...new Set(centroIds.filter(Boolean))]
  if (!ids.length) return []
  const admin = await createAdminClient()
  const emp = await tenantAtual()

  // Cada leitura falha sozinha (tabela ausente num ambiente) sem derrubar a tela.
  // Consulta montada com tabela e colunas variáveis: o tipo do cliente não a
  // acompanha, por isso o "any" aqui.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const ler = async (tabela: string, colunas: string, coluna: string, extra?: (q: any) => any): Promise<Linha[]> => {
    let q: any = admin.from(tabela).select(colunas).eq("emp_proprietaria_id", emp).in(coluna, ids)
    if (extra) q = extra(q)
    const { data, error } = await q.limit(2000)
    if (error) {
      console.error(`[centros-cadastros] ${tabela}:`, error)
      return []
    }
    return (data ?? []) as Linha[]
  }
  /* eslint-enable @typescript-eslint/no-explicit-any */

  const [projetos, contratos, alugueis, contas, financeiro, juridico, reembolsos, folha, diarias, finalidades, custeios, tributos] =
    await Promise.all([
      ler("projeto", "id, descricao_sumaria, finalizado, centro_custo_id", "centro_custo_id"),
      ler("contratos", "id, codigo, objeto, centro_custo_id", "centro_custo_id", (q) =>
        q.eq("ativo", true).not("deletado", "is", true)
      ),
      ler("veiculo_contratos_aluguel", "id, numero_contrato_locadora, finalidade, centro_custo_id", "centro_custo_id", (q) =>
        q.not("finalizado", "is", true)
      ),
      ler("financeiro_contas_bancarias", "id, apelido, centro_custo_id", "centro_custo_id", (q) => q.eq("ativa", true)),
      ler("financeiro_config", "centro_custo_caixa_id", "centro_custo_caixa_id"),
      ler("juridico_configuracoes", "centro_custo_id", "centro_custo_id"),
      ler("filiacao_reembolsos_config", "centro_custo_id", "centro_custo_id"),
      ler("pessoal_contracheques_config", "centro_custo_despesa_id", "centro_custo_despesa_id"),
      ler("pessoal_diarias_centros_custo", "id, quadro, centro_custo_id", "centro_custo_id"),
      ler("institucional_custeio_finalidades", "id, nome, centro_custo_despesa_id", "centro_custo_despesa_id", (q) =>
        q.not("ativa", "is", false)
      ),
      ler("institucional_custeios", "id, codigo, descricao, situacao, centro_custo_despesa_id", "centro_custo_despesa_id", (q) =>
        q.in("situacao", ["rascunho", "aguardando_autorizacao", "autorizado"])
      ),
      ler("financeiro_tributos", "id, nome, centro_custo_despesa_id", "centro_custo_despesa_id", (q) => q.not("ativo", "is", false)),
    ])

  const out: CadastroNoCentro[] = []
  const add = (centroId: unknown, tipo: string, rotulo: string, href: string, detalhe: string | null = null, ativo = true) => {
    const c = s(centroId)
    // Configurações com várias linhas iguais (contas das diárias por departamento) entram uma vez.
    if (c && !out.some((o) => o.centroId === c && o.href === href && o.rotulo === rotulo))
      out.push({ centroId: c, tipo, rotulo, href, detalhe, ativo })
  }

  for (const p of projetos)
    add(
      p.centro_custo_id,
      "Projeto",
      s(p.descricao_sumaria) ?? "(projeto sem título)",
      `/painel/ferramentas/projetos/${p.id}`,
      p.finalizado === true ? "finalizado" : null,
      p.finalizado !== true
    )
  for (const c of contratos)
    add(c.centro_custo_id, "Contrato", [s(c.codigo), s(c.objeto)].filter(Boolean).join(" — ") || "(contrato)", `/painel/compras/contratos/${c.id}`)
  for (const a of alugueis)
    add(
      a.centro_custo_id,
      "Locação de veículo",
      [s(a.numero_contrato_locadora), s(a.finalidade)].filter(Boolean).join(" — ") || "(locação)",
      `/painel/veiculos/contratos/${a.id}`
    )
  for (const c of contas) add(c.centro_custo_id, "Conta bancária de remessa", s(c.apelido) ?? "(conta)", "/painel/financeiro/remessas/contas")
  for (const f of financeiro) add(f.centro_custo_caixa_id, "Configuração", "Centro do caixa", "/painel/financeiro/caixas/configuracao")
  for (const j of juridico) add(j.centro_custo_id, "Configuração", "Reembolsos do Jurídico", "/painel/juridico/reembolsos")
  for (const r of reembolsos) add(r.centro_custo_id, "Configuração", "Reembolsos a filiados", "/painel/filiados/reembolsos/configuracao")
  for (const f of folha) add(f.centro_custo_despesa_id, "Configuração", "Contracheques (folha)", "/painel/pessoal/contracheques/configuracao")
  for (const d of diarias)
    add(d.centro_custo_id, "Configuração", `Contas das diárias${s(d.quadro) ? ` (${s(d.quadro)})` : ""}`, "/painel/pessoal/diarias/contas")
  for (const f of finalidades)
    add(
      f.centro_custo_despesa_id,
      "Finalidade de custeio",
      s(f.nome) ?? "(finalidade)",
      `/painel/institucional/custeios/finalidades?editar=${f.id}`
    )
  for (const c of custeios)
    add(
      c.centro_custo_despesa_id,
      "Custeio institucional",
      [s(c.codigo), s(c.descricao)].filter(Boolean).join(" — ") || "(custeio)",
      `/painel/institucional/custeios/${c.id}`
    )
  for (const t of tributos) add(t.centro_custo_despesa_id, "Tributo", s(t.nome) ?? "(tributo)", `/painel/financeiro/tributos/${t.id}`)

  return out
}

/** Cadastros vivos que ainda lançam em centros NÃO usáveis da entidade. */
export async function cadastrosEmCentrosNaoUsaveis(): Promise<CadastroNoCentro[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("centros_de_custo")
    .select("id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("usavel", false)
    .limit(2000)
  const lista = await cadastrosNosCentros(((data ?? []) as { id: string }[]).map((c) => c.id))
  return lista.filter((c) => c.ativo)
}
