import "server-only"

import { lerEmLotesPorIds, texto } from "@/lib/db/comum"
import { competenciaDaRemessa } from "@/lib/db/ponto-analise"
import { acertosPorFuncionario } from "@/lib/db/ponto-acertos-leitura"
import { planoDaCascata } from "@/lib/ponto-saldo"
import { horasDaLinha, registrarMudancaHoras } from "@/lib/db/ponto-horas-historico"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * SALDOS EM CADEIA ENTRE REMESSAS DE PONTO (30/10/2026).
 *
 * O "saldo da remessa anterior" de um registro é o saldo remanescente do mesmo
 * funcionário na remessa ANTERIOR em que ele aparece (pela competência — ver
 * saldosAnterioresPonto). Mudar um registro antigo deixa as remessas
 * seguintes com o saldo velho; aqui elas são refeitas, uma a uma, em ordem:
 * anterior = remanescente da anterior; remanescente = anterior + realizadas −
 * pagas. Só quando o gestor pede (o formulário pergunta).
 *
 * Remessa FINALIZADA está travada: a cadeia para nela, e as seguintes também
 * ficam como estão (dependem do saldo dela, que não muda).
 *
 * Marco de acerto (27/11/2026, lib/ponto-acertos): um acerto entre o registro
 * anterior e a remessa zera o saldo anterior dela nas faixas do acerto.
 *
 * O ajuste PARA no acerto (29/11/2026, pedido do usuário): o acerto zera o
 * banco, então um ajuste num mês até o acerto não mexe nos meses depois dele
 * (que começam do zero) — a cadeia para no primeiro acerto que zera as duas
 * faixas. O valor zerado registrado fica como foi; a página do acerto mostra
 * a diferença. Só lançar ou desfazer o próprio acerto atravessa
 * (atravessarAcertos).
 */

type RemessaCadeia = { id: string; competencia: string; nome: string; finalizada: boolean }

async function remessasDoTenant(): Promise<RemessaCadeia[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, nome_remessa, mes_referencia_os, ano_referencia_os, finalizada")
    .eq("emp_proprietaria_id", await tenantAtual())
  return ((data ?? []) as Record<string, unknown>[])
    .map((r) => ({
      id: String(r.id),
      competencia: competenciaDaRemessa(r) ?? "",
      nome: texto(r.nome_remessa) ?? "(sem nome)",
      finalizada: r.finalizada === true,
    }))
    .filter((r) => r.competencia)
    .sort((a, b) => a.competencia.localeCompare(b.competencia))
}

export type RemessaPosterior = { remessa: string; finalizada: boolean }

/**
 * Por funcionário: as remessas POSTERIORES a esta em que ele tem registro (em
 * ordem). O formulário usa para perguntar se recalcula.
 */
export async function posterioresPorFuncionario(remessaId: string): Promise<Record<string, RemessaPosterior[]>> {
  const remessas = await remessasDoTenant()
  const atual = remessas.find((r) => r.id === remessaId)
  if (!atual) return {}
  const depois = remessas.filter((r) => r.competencia > atual.competencia)
  if (!depois.length) return {}
  const admin = await createAdminClient()
  const regs = await lerEmLotesPorIds<{ remessa_id: string; funcionario_id: string | null }>(
    depois.map((r) => r.id),
    (fatia, de, ate) =>
      admin.from("pessoal_registro_ponto").select("id, remessa_id, funcionario_id").in("remessa_id", fatia).order("id").range(de, ate)
  )
  const porId = new Map(depois.map((r, i) => [r.id, { ...r, i }]))
  const saida: Record<string, (RemessaPosterior & { i: number })[]> = {}
  for (const r of regs) {
    const rem = porId.get(String(r.remessa_id))
    if (!r.funcionario_id || !rem) continue
    ;(saida[r.funcionario_id] ??= []).push({ remessa: rem.nome, finalizada: rem.finalizada, i: rem.i })
  }
  return Object.fromEntries(
    Object.entries(saida).map(([f, l]) => [f, l.sort((a, b) => a.i - b.i).map(({ remessa, finalizada }) => ({ remessa, finalizada }))])
  )
}

export type ResultadoCascata = {
  recalculadas: string[]
  paradaEm: string | null
  /** Competência do acerto em que a cadeia parou (o ajuste não passa do acerto). */
  paradaNoAcerto?: string | null
}

/**
 * Refaz o saldo anterior e o remanescente do funcionário nas remessas depois
 * desta, em ordem, até a primeira finalizada. Serve à edição, à inclusão e à
 * exclusão do registro desta remessa.
 */
export async function recalcularPosteriores(
  remessaId: string,
  funcionarioId: string,
  opcoes: { atravessarAcertos?: boolean; motivo?: string } = {}
): Promise<ResultadoCascata> {
  const remessas = await remessasDoTenant()
  const atual = remessas.find((r) => r.id === remessaId)
  if (!atual) return { recalculadas: [], paradaEm: null }
  const depois = remessas.filter((r) => r.competencia > atual.competencia)
  if (!depois.length) return { recalculadas: [], paradaEm: null }

  const admin = await createAdminClient()
  const { data: regs } = await admin
    .from("pessoal_registro_ponto")
    .select("id, remessa_id, horas_realizadas_70, horas_pagas_70, saldo_remanescente_70, horas_realizadas_100, horas_pagas_100, saldo_remanescente_100, saldo_remessa_anterior_70, saldo_remessa_anterior_100")
    .eq("funcionario_id", funcionarioId)
    .in("remessa_id", remessas.map((r) => r.id))
  const porRemessa = new Map(((regs ?? []) as Record<string, unknown>[]).map((r) => [String(r.remessa_id), r]))
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

  // O ponto de partida é o registro desta remessa; se ele foi EXCLUÍDO, o da
  // última remessa antes dela em que o funcionário aparece (sem nenhuma, nulo).
  const baseRemessa = porRemessa.has(atual.id)
    ? atual
    : ([...remessas].filter((r) => r.competencia < atual.competencia && porRemessa.has(r.id)).pop() ?? null)
  const base = baseRemessa ? porRemessa.get(baseRemessa.id) : undefined
  const acertos = (await acertosPorFuncionario([funcionarioId])).get(funcionarioId) ?? []
  // A conta e a ordem saem do módulo puro (lib/ponto-saldo, testado — Onda 4, 04/12/2026).
  const plano = planoDaCascata({
    depois,
    registros: new Map(
      [...porRemessa].map(([remessaId, r]) => [
        remessaId,
        {
          id: String(r.id),
          realizadas70: num(r.horas_realizadas_70),
          pagas70: num(r.horas_pagas_70),
          realizadas100: num(r.horas_realizadas_100),
          pagas100: num(r.horas_pagas_100),
        },
      ])
    ),
    competenciaBase: baseRemessa?.competencia ?? null,
    base: { saldo70: base ? num(base.saldo_remanescente_70) : null, saldo100: base ? num(base.saldo_remanescente_100) : null },
    acertos,
    atravessarAcertos: opcoes.atravessarAcertos,
  })
  const recalculadas: string[] = []
  for (const passo of plano.passos) {
    const reg = porRemessa.get(passo.remessa.id)!
    const novas = {
      saldo_remessa_anterior_70: passo.saldo_remessa_anterior_70,
      saldo_remessa_anterior_100: passo.saldo_remessa_anterior_100,
      saldo_remanescente_70: passo.saldo_remanescente_70,
      saldo_remanescente_100: passo.saldo_remanescente_100,
    }
    const { error } = await admin.from("pessoal_registro_ponto").update(novas).eq("id", passo.registroId)
    if (error) throw new Error(`Falha ao recalcular ${passo.remessa.nome}: ${mensagemErro(error)}`)
    await registrarMudancaHoras({
      registroId: passo.registroId,
      funcionarioId,
      origem: "cascata",
      // O acerto que pediu a cascata aparece no histórico (Onda 4, 04/12/2026).
      motivo: opcoes.motivo ?? `Saldo refeito a partir de ${atual.nome}`,
      antes: horasDaLinha(reg),
      depois: novas,
    })
    recalculadas.push(passo.remessa.nome)
  }
  if (plano.paradaEm) return { recalculadas, paradaEm: plano.paradaEm.nome }
  if (plano.paradaNoAcerto) return { recalculadas, paradaEm: null, paradaNoAcerto: plano.paradaNoAcerto }
  return { recalculadas, paradaEm: null }
}
