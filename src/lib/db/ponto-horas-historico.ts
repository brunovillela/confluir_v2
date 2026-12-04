import "server-only"

import { getSessaoPainel } from "@/lib/auth"
import { esquemaAusente, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * HISTÓRICO DAS HORAS DO PONTO (01/12/2026): cada mudança nas horas de um
 * registro (recálculo pelas marcações, cascata do saldo, horas digitadas,
 * aplicar o AFD, aprovação que corrigiu o dia) guarda o antes e o depois,
 * a origem, o motivo e quem. Antes, o recálculo sobrescrevia sem rastro.
 * Gravar é best-effort: a falta do histórico não desfaz a mudança.
 */

export const CAMPOS_HORAS = [
  "horas_realizadas_70",
  "horas_realizadas_100",
  "horas_pagas_70",
  "horas_pagas_100",
  "saldo_remessa_anterior_70",
  "saldo_remessa_anterior_100",
  "saldo_remanescente_70",
  "saldo_remanescente_100",
] as const

export type CampoHoras = (typeof CAMPOS_HORAS)[number]
export type HorasRegistro = Partial<Record<CampoHoras, number | null>>
export type OrigemHoras = "recalculo" | "cascata" | "edicao" | "afd" | "justificativa" | "contracheque" | "relatorio"

export const ROTULO_ORIGEM_HORAS: Record<OrigemHoras, string> = {
  recalculo: "Recálculo pelas marcações",
  cascata: "Saldo refeito (mudança numa remessa anterior)",
  edicao: "Horas digitadas",
  afd: "Aplicação do AFD do relógio",
  justificativa: "Justificativa aprovada (dia corrigido)",
  contracheque: "Horas pagas lidas do contracheque",
  relatorio: "Relatório de ponto importado",
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Math.round(Number(v) * 100) / 100)

/** Só os campos de horas de uma linha do registro. */
export function horasDaLinha(l: Record<string, unknown> | null | undefined): HorasRegistro {
  const h: HorasRegistro = {}
  for (const c of CAMPOS_HORAS) if (l && c in l) h[c] = num(l[c])
  return h
}

/** Grava a mudança, se houve alguma, nos campos presentes em `depois`. */
export async function registrarMudancaHoras(m: {
  registroId: string
  funcionarioId: string | null
  origem: OrigemHoras
  motivo?: string | null
  antes: HorasRegistro
  depois: HorasRegistro
  /** Grava mesmo sem mudança nas horas (ex.: o registro mudou de remessa). */
  sempre?: boolean
}): Promise<void> {
  try {
    const campos = CAMPOS_HORAS.filter((c) => c in m.depois)
    const mudou = campos.filter((c) => (m.antes[c] ?? null) !== (m.depois[c] ?? null))
    if (!mudou.length && !m.sempre) return
    const antes: HorasRegistro = {}
    const depois: HorasRegistro = {}
    for (const c of campos) {
      antes[c] = m.antes[c] ?? null
      depois[c] = m.depois[c] ?? null
    }
    const sessao = await getSessaoPainel().catch(() => null)
    const admin = await createAdminClient()
    const { error } = await admin.from("pessoal_ponto_horas_historico").insert({
      emp_proprietaria_id: await tenantAtual(),
      registro_id: m.registroId,
      funcionario_id: m.funcionarioId,
      origem: m.origem,
      motivo: m.motivo?.slice(0, 300) ?? null,
      antes,
      depois,
      feito_por: sessao ? String(sessao.usuario.id) : null,
    })
    // Best-effort, mas não em silêncio (Onda 4, 04/12/2026): a falha vai ao log.
    if (error) console.error("[ponto] histórico das horas não gravado", m.registroId, error)
  } catch (e) {
    /* best-effort: o histórico não desfaz a mudança */
    console.error("[ponto] histórico das horas não gravado", m.registroId, e)
  }
}

export type MudancaHoras = {
  id: string
  origem: OrigemHoras
  motivo: string | null
  antes: HorasRegistro
  depois: HorasRegistro
  feitoPor: string | null
  feitoEm: string
}

/** O histórico das horas de um registro, do mais recente ao mais antigo. */
export async function historicoDasHoras(registroId: string): Promise<{ disponivel: boolean; mudancas: MudancaHoras[] }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_ponto_horas_historico")
    .select("id, origem, motivo, antes, depois, feito_por, feito_em")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("registro_id", registroId)
    .order("feito_em", { ascending: false })
    .limit(200)
  if (error) return { disponivel: !esquemaAusente(error), mudancas: [] }
  const linhas = (data ?? []) as Record<string, unknown>[]
  const nomes = await nomesDosUsuarios([...new Set(linhas.map((l) => texto(l.feito_por)).filter((x): x is string => Boolean(x)))])
  return {
    disponivel: true,
    mudancas: linhas.map((l) => ({
      id: String(l.id),
      origem: l.origem as OrigemHoras,
      motivo: texto(l.motivo),
      antes: (l.antes ?? {}) as HorasRegistro,
      depois: (l.depois ?? {}) as HorasRegistro,
      feitoPor: texto(l.feito_por) ? (nomes.get(String(l.feito_por)) ?? null) : null,
      feitoEm: String(l.feito_em),
    })),
  }
}
