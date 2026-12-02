import "server-only"

import { esquemaAusente, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { lidoOriginal, type MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * CORREÇÕES PARA LANÇAR NO SISTEMA DO RELÓGIO (01/12/2026). Na transição, o
 * espelho oficial continua no Secullum (programa de tratamento certificado):
 * o funcionário justifica e a chefia decide no Confluir, e o Pessoal lança lá
 * só o que mudou o dia — horários corrigidos, dia incluído ou retirado,
 * abono. Esta é a lista, por remessa, com a marca de "lançado": o dia que
 * muda depois de lançado volta a pedir lançamento.
 */

export type DiaSimples = { ocorrencia: string | null; marcacoes: string[] }

export type CorrecaoExterna = {
  registroId: string
  funcionarioId: string
  nome: string
  data: string
  /** Como o relógio trouxe (null = o dia não existia). */
  original: DiaSimples | null
  /** Como está agora no Confluir (null = retirado). */
  atual: DiaSimples | null
  motivo: string | null
  porNome: string | null
  em: string
  situacao: "a_lancar" | "lancado" | "mudou"
  lancadoPor: string | null
  lancadoEm: string | null
}

const igual = (a: DiaSimples | null, b: DiaSimples | null) =>
  (a?.ocorrencia ?? null) === (b?.ocorrencia ?? null) && (a?.marcacoes ?? []).join(" ") === (b?.marcacoes ?? []).join(" ")
const simples = (d: { ocorrencia?: string | null; marcacoes?: string[] } | null | undefined): DiaSimples | null =>
  d ? { ocorrencia: d.ocorrencia ?? null, marcacoes: [...(d.marcacoes ?? [])] } : null

async function ctx() {
  return { admin: await createAdminClient(), emp: await tenantAtual() }
}

/** As correções da remessa (dia que ficou diferente do que o relógio trouxe) e o que já foi lançado. */
export async function correcoesDaRemessa(remessaId: string): Promise<{ disponivel: boolean; remessa: string | null; correcoes: CorrecaoExterna[] }> {
  const { admin, emp } = await ctx()
  const { data: rem } = await admin.from("pessoal_registro_ponto_remessas").select("id, nome_remessa").eq("id", remessaId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!rem) return { disponivel: true, remessa: null, correcoes: [] }
  const { data: regs } = await admin.from("pessoal_registro_ponto").select("id, funcionario_id, marcacoes").eq("remessa_id", remessaId).range(0, 1999)
  const comAjuste = ((regs ?? []) as Record<string, unknown>[]).filter((r) => texto(r.funcionario_id) && ((r.marcacoes as MarcacoesEspelho | null)?.ajustes ?? []).length)
  const { data: lancs, error } = comAjuste.length
    ? await admin
        .from("pessoal_ponto_lancamentos_externos")
        .select("registro_id, data, dia, lancado_por, lancado_em")
        .eq("emp_proprietaria_id", emp)
        .in("registro_id", comAjuste.map((r) => String(r.id)))
    : { data: [], error: null }
  if (error) return { disponivel: !esquemaAusente(error), remessa: texto(rem.nome_remessa), correcoes: [] }
  const lancDe = new Map(((lancs ?? []) as Record<string, unknown>[]).map((l) => [`${l.registro_id}|${l.data}`, l]))
  const nomes = await nomesDosUsuarios([
    ...new Set([
      ...comAjuste.map((r) => String(r.funcionario_id)),
      ...((lancs ?? []) as Record<string, unknown>[]).map((l) => texto(l.lancado_por)).filter((x): x is string => Boolean(x)),
    ]),
  ])
  const correcoes: CorrecaoExterna[] = []
  for (const r of comAjuste) {
    const m = r.marcacoes as MarcacoesEspelho
    const datas = [...new Set((m.ajustes ?? []).filter((a) => a.tipo !== "conferido").map((a) => a.data))]
    for (const data of datas) {
      const original = lidoOriginal(m, data)
      if (original === undefined) continue
      const atual = simples(m.dias.find((d) => d.data === data))
      if (igual(simples(original), atual)) continue
      const ultimo = [...(m.ajustes ?? [])].reverse().find((a) => a.data === data && a.tipo !== "conferido")!
      const l = lancDe.get(`${r.id}|${data}`)
      const situacao = !l ? "a_lancar" : igual(simples(l.dia as DiaSimples), atual) ? "lancado" : "mudou"
      correcoes.push({
        registroId: String(r.id),
        funcionarioId: String(r.funcionario_id),
        nome: nomes.get(String(r.funcionario_id)) ?? "(sem nome)",
        data,
        original: simples(original),
        atual,
        motivo: ultimo.motivo,
        porNome: ultimo.porNome,
        em: ultimo.em,
        situacao,
        lancadoPor: l && texto(l.lancado_por) ? (nomes.get(String(l.lancado_por)) ?? null) : null,
        lancadoEm: l ? texto(l.lancado_em) : null,
      })
    }
  }
  correcoes.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.data.localeCompare(b.data))
  return { disponivel: true, remessa: texto(rem.nome_remessa), correcoes }
}

/** Marca (ou desmarca) o dia como lançado no sistema do relógio, guardando como o dia estava. */
export async function marcarLancamentoExterno(registroId: string, data: string, lancado: boolean, usuarioId: string): Promise<{ erro?: string }> {
  const { admin, emp } = await ctx()
  const { data: reg } = await admin.from("pessoal_registro_ponto").select("id, remessa_id, marcacoes").eq("id", registroId).maybeSingle()
  if (!reg) return { erro: "Registro não encontrado." }
  const { data: rem } = await admin.from("pessoal_registro_ponto_remessas").select("id").eq("id", String(reg.remessa_id)).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!rem) return { erro: "Registro não encontrado." }
  if (!lancado) {
    const { error } = await admin.from("pessoal_ponto_lancamentos_externos").delete().eq("emp_proprietaria_id", emp).eq("registro_id", registroId).eq("data", data).eq("sistema", "secullum")
    return error ? { erro: `Não foi possível desmarcar: ${mensagemErro(error)}` } : {}
  }
  const m = (reg.marcacoes ?? null) as MarcacoesEspelho | null
  const dia = simples(m?.dias.find((d) => d.data === data)) ?? { ocorrencia: null, marcacoes: [] }
  const { error } = await admin.from("pessoal_ponto_lancamentos_externos").upsert(
    { emp_proprietaria_id: emp, registro_id: registroId, data, sistema: "secullum", dia, lancado_por: usuarioId, lancado_em: new Date().toISOString() },
    { onConflict: "registro_id,data,sistema" }
  )
  return error ? { erro: `Não foi possível marcar: ${mensagemErro(error)}` } : {}
}
