import "server-only"

import { nomesDosUsuarios, texto } from "@/lib/db/comum"
import { recalcularPosteriores } from "@/lib/db/ponto-cascata"
import { horasDaLinha, registrarMudancaHoras } from "@/lib/db/ponto-horas-historico"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * DESFAZER A APLICAÇÃO DO AFD OU DO RELATÓRIO EM PDF (04/12/2026, Onda 2 da
 * varredura do ponto). Antes, aplicar não tinha volta: um AFD da remessa
 * errada ou um relatório com a leitura ruim ficavam nas marcações e nas horas.
 *
 * Ao aplicar, cada registro guarda (coluna `desfazer`) como estava antes —
 * marcações, horas e saldos — ou que foi criado ali. Desfazer volta a esse
 * estado, ou apaga o registro criado, e refaz o saldo dos meses seguintes.
 * Um nível só: a aplicação seguinte substitui. Só vale enquanto ninguém mexeu
 * depois (marcações e horas iguais às que a aplicação deixou), com a remessa
 * aberta e o registro ainda não liberado ao funcionário.
 */

export type OrigemAplicacao = "afd" | "relatorio"

/** As colunas que a aplicação muda e o desfazer devolve. */
export const COLUNAS_DESFAZER = [
  "marcacoes",
  "marcacoes_erro",
  "marcacoes_lidas_em",
  "arquivo",
  "liberado",
  "horas_realizadas_70",
  "horas_realizadas_100",
  "horas_pagas_70",
  "horas_pagas_100",
  "saldo_remessa_anterior_70",
  "saldo_remessa_anterior_100",
  "saldo_remanescente_70",
  "saldo_remanescente_100",
] as const

type Desfazer = {
  origem: OrigemAplicacao
  /** Uma aplicação (todos os registros de um "Aplicar"). */
  lote: string
  /** A importação do PDF (origem relatório). */
  importacaoId?: string | null
  /** AFD: os arquivos que esta aplicação marcou como aplicados pela primeira vez. */
  arquivos?: string[]
  em: string
  por: string | null
  /** Marcações e horas que a aplicação deixou: se mudaram, não desfaz. */
  versao: number
  horasDepois: Record<string, number | null>
  /** null: o registro foi criado pela aplicação. */
  antes: Record<string, unknown> | null
}

const COMPARAR = ["horas_realizadas_70", "horas_realizadas_100", "horas_pagas_70", "horas_pagas_100"] as const

/** Só as colunas de COLUNAS_DESFAZER de uma linha (o estado de antes). */
export function estadoParaDesfazer(linha: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!linha) return null
  return Object.fromEntries(COLUNAS_DESFAZER.map((c) => [c, linha[c] ?? null]))
}

/** Grava, no registro já aplicado, o que é preciso para desfazer. Best-effort. */
export async function guardarDesfazer(
  registroId: string,
  d: { origem: OrigemAplicacao; lote: string; importacaoId?: string | null; arquivos?: string[]; por: string | null; antes: Record<string, unknown> | null }
): Promise<void> {
  try {
    const admin = await createAdminClient()
    const { data: reg } = await admin
      .from("pessoal_registro_ponto")
      .select(`marcacoes_versao, ${COMPARAR.join(", ")}`)
      .eq("id", registroId)
      .maybeSingle()
    if (!reg) return
    const linha = reg as unknown as Record<string, unknown>
    const desfazer: Desfazer = {
      ...d,
      em: new Date().toISOString(),
      versao: Number(linha.marcacoes_versao ?? 0),
      horasDepois: Object.fromEntries(COMPARAR.map((c) => [c, linha[c] === null || linha[c] === undefined ? null : Number(linha[c])])),
    }
    await admin.from("pessoal_registro_ponto").update({ desfazer }).eq("id", registroId)
  } catch (e) {
    console.error("[ponto] guardar o desfazer", e)
  }
}

export type AplicacaoDesfazivel = { lote: string; em: string; por: string | null; registros: number; criados: number }

/** A última aplicação desta origem na remessa (e desta importação, se dada), se ainda há o que desfazer. */
export async function ultimaAplicacao(
  remessaId: string,
  origem: OrigemAplicacao,
  importacaoId?: string
): Promise<AplicacaoDesfazivel | null> {
  const admin = await createAdminClient()
  let q = admin.from("pessoal_registro_ponto").select("id, desfazer").eq("remessa_id", remessaId).eq("desfazer->>origem", origem)
  if (importacaoId) q = q.eq("desfazer->>importacaoId", importacaoId)
  const { data, error } = await q
  if (error || !data?.length) return null
  const ds = data.map((r) => r.desfazer as Desfazer)
  const ultima = ds.reduce((a, b) => (b.em > a.em ? b : a))
  const doLote = ds.filter((d) => d.lote === ultima.lote)
  const nomes = ultima.por ? await nomesDosUsuarios([ultima.por]) : new Map<string, string>()
  return {
    lote: ultima.lote,
    em: ultima.em,
    por: ultima.por ? (nomes.get(ultima.por) ?? null) : null,
    registros: doLote.length,
    criados: doLote.filter((d) => d.antes === null).length,
  }
}

export async function desfazerAplicacao(
  remessaId: string,
  lote: string
): Promise<{ erro?: string; ok?: string; avisos?: string[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: rem } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, finalizada")
    .eq("id", remessaId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!rem) return { erro: "Remessa não encontrada." }
  if (rem.finalizada === true) return { erro: "A remessa está finalizada: reabra-a para desfazer." }
  const { data: regs, error } = await admin
    .from("pessoal_registro_ponto")
    .select(`id, funcionario_id, marcacoes_versao, desfazer, ${COLUNAS_DESFAZER.join(", ")}`)
    .eq("remessa_id", remessaId)
    .eq("desfazer->>lote", lote)
  if (error) return { erro: `Não foi possível ler os registros: ${mensagemErro(error)}` }
  if (!regs?.length) return { erro: "Não há mais o que desfazer nesta aplicação." }

  const linhas = regs as unknown as Record<string, unknown>[]
  const nomes = await nomesDosUsuarios(linhas.map((r) => String(r.funcionario_id)))
  const avisos: string[] = []
  const refazer: string[] = []
  let voltaram = 0
  let apagados = 0
  let origem: OrigemAplicacao | null = null
  let importacaoId: string | null = null
  const arquivos = new Set<string>()
  for (const r of linhas) {
    const d = r.desfazer as Desfazer
    origem = d.origem
    importacaoId = d.importacaoId ?? importacaoId
    for (const a of d.arquivos ?? []) arquivos.add(a)
    const nome = nomes.get(String(r.funcionario_id)) ?? "(sem nome)"
    if (r.liberado === true) {
      avisos.push(`${nome}: já liberado ao funcionário; bloqueie o registro antes de desfazer.`)
      continue
    }
    const mexido =
      Number(r.marcacoes_versao ?? 0) !== d.versao ||
      COMPARAR.some((c) => (r[c] === null || r[c] === undefined ? null : Number(r[c])) !== (d.horasDepois[c] ?? null))
    if (mexido) {
      avisos.push(`${nome}: as marcações ou as horas mudaram depois da aplicação; ajuste no registro.`)
      continue
    }
    if (d.antes === null) {
      const { error: e } = await admin.from("pessoal_registro_ponto").delete().eq("id", String(r.id))
      if (e) {
        avisos.push(`${nome}: ${mensagemErro(e)}`)
        continue
      }
      apagados++
    } else {
      // Só o que a aplicação muda; o desfazer some (um nível).
      const { data: feito, error: e } = await admin
        .from("pessoal_registro_ponto")
        .update({ ...d.antes, desfazer: null })
        .eq("id", String(r.id))
        .eq("marcacoes_versao", d.versao)
        .select("id")
      if (e || !feito?.length) {
        avisos.push(`${nome}: ${e ? mensagemErro(e) : "as marcações mudaram agora mesmo; tente de novo."}`)
        continue
      }
      await registrarMudancaHoras({
        registroId: String(r.id),
        funcionarioId: String(r.funcionario_id),
        origem: "edicao",
        motivo: d.origem === "afd" ? "Aplicação do AFD desfeita" : "Aplicação do relatório de ponto desfeita",
        antes: horasDaLinha(r),
        depois: horasDaLinha(d.antes),
      })
      voltaram++
    }
    refazer.push(String(r.funcionario_id))
  }

  // O saldo dos meses seguintes partia do que a aplicação deixou.
  for (const f of refazer) {
    try {
      await recalcularPosteriores(remessaId, f)
    } catch (e) {
      console.error("[ponto] desfazer: cascata", e)
      avisos.push(`${nomes.get(f) ?? "(sem nome)"}: saldo dos meses seguintes NÃO refeito; recalcule as remessas seguintes.`)
    }
  }
  // Relatório em PDF: os funcionários voltam a "lido", prontos para aplicar de novo.
  if (origem === "relatorio" && importacaoId && refazer.length) {
    await admin
      .from("pessoal_ponto_importacao_itens")
      .update({ situacao: "lido", registro_id: null, aplicado_em: null, aplicado_por: null })
      .eq("importacao_id", importacaoId)
      .in("funcionario_id", refazer)
      .eq("situacao", "aplicado")
  }
  // AFD desfeito por inteiro: os arquivos que ESTA aplicação marcou pela primeira
  // vez voltam a "não aplicado" (e podem ser excluídos). Os que já estavam
  // aplicados antes continuam: uma aplicação anterior ainda está nos registros.
  if (origem === "afd" && !avisos.length && arquivos.size) {
    await admin.from("pessoal_ponto_afd_arquivos").update({ aplicado_em: null }).in("id", [...arquivos]).eq("emp_proprietaria_id", emp)
  }
  if (!voltaram && !apagados) return { erro: `Nada foi desfeito. ${avisos.join(" · ")}` }
  const partes = [`${voltaram} registro(s) de volta ao que eram`, `${apagados} criado(s) pela aplicação apagado(s)`]
  return { ok: `Aplicação desfeita: ${partes.join(", ")}.`, avisos }
}

/** Para a tela: o texto da última aplicação. */
export function rotuloAplicacao(a: AplicacaoDesfazivel): string {
  const quando = new Date(a.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })
  return `${a.registros} registro(s) em ${quando}${a.por ? ` por ${texto(a.por) ?? a.por}` : ""}${a.criados ? `, ${a.criados} criado(s) por ela` : ""}`
}
