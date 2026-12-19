import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { lerEmLotes } from "@/lib/db/comum"
import type { Acao, Pessoa } from "@/lib/retrospectiva/calculo"
import { FONTES, VINCULOS_DO_PUBLICO, type Fonte, type FonteId, type Publico } from "@/lib/retrospectiva/config"

/**
 * Leitura das fontes da Retrospectiva (regras em lib/retrospectiva/config.ts).
 * Uma consulta paginada por fonte, só da entidade e do ano, trazendo só autor,
 * data e filiado. O horário é descartado AQUI: a ação vira o DIA em São Paulo
 * (timestamptz) ou fica como está (date). Leitura leve e sequencial.
 */

const DIA_SP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })

/** Instante → dia em São Paulo; date → como está. */
export function diaDaAcao(valor: unknown, tipo: Fonte["data"]["tipo"]): string | null {
  if (typeof valor !== "string" || valor.length < 10) return null
  if (tipo === "date") return valor.slice(0, 10)
  const t = Date.parse(valor)
  return Number.isNaN(t) ? null : DIA_SP.format(new Date(t))
}

async function lerFonte(client: SupabaseClient, empId: string, ano: number, id: FonteId): Promise<Acao[]> {
  const f = FONTES[id]
  const colunas = [...new Set(["id", f.autor, f.data.coluna, ...(f.filiado ? [f.filiado] : [])])].join(", ")
  const [de, ate] =
    f.data.tipo === "date"
      ? [`${ano}-01-01`, `${ano}-12-31`]
      : [`${ano}-01-01T00:00:00-03:00`, `${ano}-12-31T23:59:59.999-03:00`]
  const linhas = await lerEmLotes<Record<string, unknown>>((ini, fim) => {
    let q = client
      .from(f.tabela)
      .select(colunas)
      .eq("emp_proprietaria_id", empId)
      .gte(f.data.coluna, de)
      .lte(f.data.coluna, ate)
    for (const filtro of f.filtros ?? []) {
      if (filtro.op === "in") q = q.in(filtro.coluna, [...filtro.valores])
      else if (filtro.op === "nao_in")
        q = q.or(`${filtro.coluna}.is.null,${filtro.coluna}.not.in.(${filtro.valores.map((v) => `"${v}"`).join(",")})`)
      else if (filtro.op === "nulo") q = q.is(filtro.coluna, null)
      else q = q.not(filtro.coluna, "is", true)
    }
    return q.order("id").range(ini, fim)
  })
  const acoes: Acao[] = []
  for (const l of linhas) {
    const dia = diaDaAcao(l[f.data.coluna], f.data.tipo)
    if (!dia) continue
    acoes.push({
      usuarioId: typeof l[f.autor] === "string" ? (l[f.autor] as string) : null,
      dia,
      fonte: id,
      filiadoId: f.filiado && typeof l[f.filiado] === "string" ? (l[f.filiado] as string) : null,
    })
  }
  return acoes
}

/** Todas as ações do ano da entidade, de todas as fontes (qualquer autor). */
export async function lerAcoesDoAno(client: SupabaseClient, empId: string, ano: number): Promise<Acao[]> {
  const todas: Acao[] = []
  for (const id of Object.keys(FONTES) as FonteId[]) {
    todas.push(...(await lerFonte(client, empId, ano, id)))
  }
  return todas
}

/** O público da edição: pessoas ativas com o vínculo do público. */
export async function lerPublico(client: SupabaseClient, empId: string, publico: Publico): Promise<Pessoa[]> {
  const vinculos = VINCULOS_DO_PUBLICO[publico]
  if (vinculos.length === 0) return []
  const linhas = await lerEmLotes<{ id: string; nome_guerra: string | null; nome_completo: string | null }>((de, ate) =>
    client
      .from("usuarios")
      .select("id, nome_guerra, nome_completo")
      .eq("emp_proprietaria_id", empId)
      .in("vinculo_instituicao", [...vinculos])
      .not("inativo", "is", true)
      .not("deletado", "is", true)
      .order("id")
      .range(de, ate)
  )
  // Tempo de casa: a admissão mais antiga entre os vínculos de trabalho ativos
  // com a entidade (só a data; nada do contrato vai para o resumo além dos anos).
  const contratos = await lerEmLotes<{ trabalhador_id: string | null; contrato_admissao: string | null }>((de, ate) =>
    client
      .from("vinculos_trabalhistas")
      .select("trabalhador_id, contrato_admissao")
      .eq("empregador_id", empId)
      .is("contrato_demissao", null)
      .not("contrato_admissao", "is", null)
      .order("id")
      .range(de, ate)
  )
  const admissao = new Map<string, string>()
  for (const v of contratos) {
    if (!v.trabalhador_id || !v.contrato_admissao) continue
    const dia = v.contrato_admissao.slice(0, 10)
    const atual = admissao.get(v.trabalhador_id)
    if (!atual || dia < atual) admissao.set(v.trabalhador_id, dia)
  }
  return linhas.map((u) => ({
    id: u.id,
    nome: u.nome_guerra?.trim() || u.nome_completo?.trim().split(/\s+/)[0] || "",
    admissao: admissao.get(u.id) ?? null,
  }))
}
