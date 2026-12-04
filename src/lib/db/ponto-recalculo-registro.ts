import "server-only"
import { saldoRemanescente } from "@/lib/ponto-saldo"

import { saldosAnterioresPonto } from "@/lib/db/ponto-analise"
import { posterioresPorFuncionario, recalcularPosteriores } from "@/lib/db/ponto-cascata"
import { regrasApuracaoPonto } from "@/lib/db/ponto-config"
import { horasDaLinha, registrarMudancaHoras, type OrigemHoras } from "@/lib/db/ponto-horas-historico"
import { jornadaDoFuncionario } from "@/lib/db/pessoal-sst"
import { feriadosPorPessoa } from "@/lib/db/feriados"
import { duasCasas } from "@/lib/horas"
import { apurarMes } from "@/lib/ponto-apuracao"
import { afastamentosDoPeriodo } from "@/lib/db/uso-fora-expediente"
import { comAfastamentos } from "@/lib/ponto-afastamentos"
import type { MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import { escolherJornada, leituraDasMarcacoes } from "@/lib/ponto-recalculo"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * RECALCULAR AS HORAS DE UM REGISTRO PELAS MARCAÇÕES (16/11/2026; separado
 * das ações da tela em 29/11/2026 para a Onda C — a decisão da justificativa
 * aplica a correção e recalcula). Mesmas regras da apuração pelas batidas.
 */

export type PreviaRecalculo = {
  faixa1: number
  faixa2: number
  atual1: number
  atual2: number
  jornada: string
  alertas: string[]
  /** Dias com número ímpar de batidas: contam a menos se aplicar assim. */
  incompletos: string[]
  /** Remessas depois desta em que o funcionário aparece (o saldo é refeito em cascata). */
  posteriores: { remessa: string; finalizada: boolean }[]
}

/** As horas realizadas que as marcações (com os ajustes) dão, sem gravar. */
export async function apurarRegistroPelasMarcacoes(
  registroId: string
): Promise<{ erro: string } | { previa: PreviaRecalculo; reg: Record<string, unknown> }> {
  const admin = await createAdminClient()
  const { data: reg } = await admin
    .from("pessoal_registro_ponto")
    .select(
      "id, funcionario_id, remessa_id, marcacoes, horas_realizadas_70, horas_realizadas_100, horas_pagas_70, horas_pagas_100, saldo_remessa_anterior_70, saldo_remessa_anterior_100, saldo_remanescente_70, saldo_remanescente_100"
    )
    .eq("id", registroId)
    .maybeSingle()
  if (!reg) return { erro: "Registro não encontrado." }
  const { data: rem } = await admin.from("pessoal_registro_ponto_remessas").select("emp_proprietaria_id").eq("id", String(reg.remessa_id)).maybeSingle()
  if (!rem || String(rem.emp_proprietaria_id) !== (await tenantAtual())) return { erro: "Registro não encontrado." }
  const lido = (reg.marcacoes ?? null) as MarcacoesEspelho | null
  if (!lido?.dias.length) return { erro: "O registro não tem marcações: inclua os dias ou leia o espelho antes." }
  const funcionarioId = String(reg.funcionario_id)
  // Ausências cadastradas (atestado, falta justificada, férias…), inclusive as lançadas depois das marcações (01/12/2026).
  const datas = lido.dias.map((d) => d.data).sort()
  // Falha ao ler as ausências ou as regras para tudo (04/12/2026): antes virava
  // lista vazia / regra padrão e gravava atestado e férias como falta.
  // Os feriados da pessoa (04/12/2026, item 19): o cadastrado depois do AFD e o
  // "Fer" cortado no espelho do Secullum contam como feriado (faixa 2).
  let afast: Map<string, Map<string, string>>
  let regras: Awaited<ReturnType<typeof regrasApuracaoPonto>>
  let feriados: Map<string, Map<string, string>>
  try {
    ;[afast, regras, feriados] = await Promise.all([
      afastamentosDoPeriodo([funcionarioId], { de: datas[0], ate: datas[datas.length - 1] }, { estrito: true }),
      regrasApuracaoPonto({ estrito: true }),
      feriadosPorPessoa([funcionarioId], datas[0], datas[datas.length - 1]),
    ])
  } catch (e) {
    console.error("[ponto] recálculo sem ausências/regras/feriados", e)
    return { erro: "Não foi possível ler as ausências cadastradas, os feriados ou as regras do ponto. Nada foi gravado: tente de novo." }
  }
  const m = comAfastamentos(lido, afast.get(funcionarioId))
  const [vinculada, posteriores] = await Promise.all([
    jornadaDoFuncionario(funcionarioId),
    posterioresPorFuncionario(String(reg.remessa_id)),
  ])
  const jornada = escolherJornada(m, vinculada ? { nome: vinculada.nome, dias: vinculada.dias } : null)
  if (!jornada) {
    return { erro: "Sem jornada prevista: vincule uma jornada ao funcionário (Atribuições e SST → Jornadas) para recalcular." }
  }
  const a = apurarMes(leituraDasMarcacoes(m, jornada.dias), regras, feriados.get(funcionarioId))
  if (a.semBatidas) return { erro: "As marcações não têm batidas no mês: informe as horas à mão, se houver." }
  return {
    reg: reg as Record<string, unknown>,
    previa: {
      faixa1: duasCasas(a.realizadasFaixa1Min / 60),
      faixa2: duasCasas(a.realizadasFaixa2Min / 60),
      atual1: Number(reg.horas_realizadas_70 ?? 0),
      atual2: Number(reg.horas_realizadas_100 ?? 0),
      jornada: jornada.descricao,
      alertas: a.alertas,
      incompletos: a.incompletos,
      posteriores: posteriores[funcionarioId] ?? [],
    },
  }
}

/** Grava as realizadas que as marcações dão, refaz o saldo e, se pedido, as remessas seguintes. */
export async function recalcularRegistroPelasMarcacoes(
  registroId: string,
  cascata: boolean,
  /** De onde veio o recálculo e por quê (vai ao histórico das horas). */
  historico: { origem: OrigemHoras; motivo?: string | null } = { origem: "recalculo" }
): Promise<{ erro?: string; ok?: string }> {
  const r = await apurarRegistroPelasMarcacoes(registroId)
  if ("erro" in r) return { erro: r.erro }
  const { reg, previa } = r
  const remessaId = String(reg.remessa_id)
  const admin = await createAdminClient()
  const { data: rem } = await admin.from("pessoal_registro_ponto_remessas").select("finalizada").eq("id", remessaId).maybeSingle()
  if (rem?.finalizada === true) return { erro: "A remessa está finalizada — reabra a remessa para mexer nas horas." }
  const num = (v: unknown) => Number(v ?? 0)
  // Registro sem saldo anterior (criado pelo AFD ou pelo espelho sem batidas
  // antes de 04/12/2026): busca o do mês anterior, senão o banco recomeçava do zero.
  const anterior: { saldo_remessa_anterior_70?: number | null; saldo_remessa_anterior_100?: number | null } = {}
  if (reg.saldo_remessa_anterior_70 == null && reg.saldo_remessa_anterior_100 == null) {
    let s: Awaited<ReturnType<typeof saldosAnterioresPonto>>[string] | undefined
    try {
      s = (await saldosAnterioresPonto(remessaId))[String(reg.funcionario_id)]
    } catch (e) {
      console.error("[ponto] recálculo: saldo anterior", e)
      return { erro: "Não foi possível ler o saldo do mês anterior. Nada foi gravado: tente de novo." }
    }
    if (s) {
      anterior.saldo_remessa_anterior_70 = s.saldo70
      anterior.saldo_remessa_anterior_100 = s.saldo100
    }
  }
  const ant70 = "saldo_remessa_anterior_70" in anterior ? anterior.saldo_remessa_anterior_70 : reg.saldo_remessa_anterior_70
  const ant100 = "saldo_remessa_anterior_100" in anterior ? anterior.saldo_remessa_anterior_100 : reg.saldo_remessa_anterior_100
  const novas = {
    ...anterior,
    horas_realizadas_70: previa.faixa1,
    horas_realizadas_100: previa.faixa2,
    saldo_remanescente_70: saldoRemanescente(num(ant70), previa.faixa1, num(reg.horas_pagas_70)),
    saldo_remanescente_100: saldoRemanescente(num(ant100), previa.faixa2, num(reg.horas_pagas_100)),
  }
  const { error } = await admin.from("pessoal_registro_ponto").update(novas).eq("id", registroId).eq("remessa_id", remessaId)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  await registrarMudancaHoras({
    registroId,
    funcionarioId: String(reg.funcionario_id),
    origem: historico.origem,
    motivo: historico.motivo ?? null,
    antes: horasDaLinha(reg),
    depois: novas,
  })
  let extra = ""
  if (cascata && previa.posteriores.length) {
    try {
      const c = await recalcularPosteriores(remessaId, String(reg.funcionario_id))
      if (c.recalculadas.length) extra += ` Saldo refeito em ${c.recalculadas.join(", ")}.`
      if (c.paradaEm) extra += ` Parou em ${c.paradaEm}, que está finalizada.`
      if (c.paradaNoAcerto) extra += ` Parou no acerto do banco de ${c.paradaNoAcerto.slice(5, 7)}/${c.paradaNoAcerto.slice(0, 4)}: os meses depois dele começam do zero e não mudam (o valor zerado fica como foi registrado).`
    } catch (e) {
      extra = ` As remessas seguintes não foram refeitas: ${mensagemErro(e)}`
    }
  }
  return { ok: `Horas recalculadas pelas marcações.${extra}` }
}
