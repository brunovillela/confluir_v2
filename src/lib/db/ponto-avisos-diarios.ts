import "server-only"

import { avisar, type Destinatario } from "@/lib/db/avisos"
import { hojeSP, lerEmLotesPorIds, texto } from "@/lib/db/comum"
import { cienciasDaRemessa } from "@/lib/db/ponto-ciencia"
import { diasParaJustificar, type DiaParaJustificar } from "@/lib/db/ponto-justificativas"
import { ehDiaUtil } from "@/lib/feriados"
import { somarDiasUteis } from "@/lib/ponto-ocorrencias"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { contextoFixado } from "@/lib/tenant-contexto"

/**
 * AVISOS DIÁRIOS DO PONTO (Onda 3 da varredura, 04/12/2026). Roda na rotina
 * diária da liberação (/api/pessoal/liberacao/tick), dentro de `comTenant`:
 *   1. Dia aprovado que ganhou ocorrência nova: grava quando foi notado (o
 *      prazo conta daí) e avisa o funcionário.
 *   2. Lembrete do prazo: 2 dias úteis antes de vencer, quem ainda tem dia sem
 *      justificativa (ou recusado) é avisado — uma vez por remessa e prazo.
 *   3. Espelho que mudou depois da ciência: o funcionário é avisado para
 *      conferir e responder de novo — uma vez por resposta.
 * Sino sempre; e-mail, Telegram e celular conforme Meu perfil → Avisos.
 */

const LINK = "/painel/perfil/ponto#justificativas"
const LINK_CIENCIA = "/painel/perfil/ponto#ciencia"
const dataBR = (d: string) => d.split("-").reverse().join("/")

export async function rodarAvisosDiariosDoPonto(): Promise<{ reabertas: number; lembretes: number; ciencias: number; erros: string[] }> {
  // Sem a entidade fixada, tenantAtual() cairia no tenant do .env: nunca roda assim.
  if (!contextoFixado()?.tenantId) return { reabertas: 0, lembretes: 0, ciencias: 0, erros: ["fora de comTenant"] }
  const erros: string[] = []
  let reabertas = 0
  let lembretes = 0
  let ciencias = 0
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const hoje = hojeSP()

  let dias: DiaParaJustificar[] = []
  try {
    dias = (await diasParaJustificar()).dias
  } catch (e) {
    erros.push(`dias para justificar: ${e instanceof Error ? e.message : String(e)}`)
  }

  // Destinatários (com o e-mail) de uma vez.
  const destinos = new Map<string, Destinatario>()
  const carregar = async (ids: string[]) => {
    const faltam = ids.filter((i) => !destinos.has(i))
    if (!faltam.length) return
    const us = await lerEmLotesPorIds<Record<string, unknown>>(faltam, (fatia, de, ate) =>
      admin.from("usuarios").select("id, nome_completo, nome_guerra, email").in("id", fatia).order("id").range(de, ate)
    )
    for (const u of us) destinos.set(String(u.id), { id: String(u.id), nome: texto(u.nome_completo) ?? texto(u.nome_guerra), email: texto(u.email), permissoes: {} })
  }

  // 1. Dia aprovado com ocorrência nova.
  const novas = dias.filter((d) => d.reaberta && d.justificativa && !d.justificativa.reabertaEm)
  await carregar([...new Set(novas.map((d) => d.funcionarioId))])
  for (const d of novas) {
    const { data: marcada } = await admin
      .from("pessoal_ponto_justificativas")
      .update({ reaberta_em: new Date().toISOString() })
      .eq("emp_proprietaria_id", emp)
      .eq("id", d.justificativa!.id)
      .is("reaberta_em", null)
      .select("id")
    if (!marcada?.length) continue
    const dest = destinos.get(d.funcionarioId)
    if (!dest) continue
    await avisar([dest], {
      texto: `Seu ponto de ${dataBR(d.data)} voltou a pedir justificativa: apareceu uma ocorrência que a justificativa aprovada não cobria. Veja em Meu perfil → Ponto.`,
      link: LINK,
      evento: "ponto_justificativa",
    })
    reabertas++
  }

  // 2. Lembrete do prazo (só em dia útil: o mesmo prazo não é lembrado duas vezes).
  if (ehDiaUtil(hoje)) {
    const limite = somarDiasUteis(hoje, 2)
    const grupos = new Map<string, { f: string; remessa: string; prazo: string }>()
    for (const d of dias) {
      if ((d.situacao !== "pendente" && d.situacao !== "recusada") || d.vencida || d.prazo < hoje || d.prazo > limite) continue
      grupos.set(`${d.funcionarioId}|${d.remessa}|${d.prazo}`, { f: d.funcionarioId, remessa: d.remessa, prazo: d.prazo })
    }
    await carregar([...new Set([...grupos.values()].map((g) => g.f))])
    for (const [chave, g] of grupos) {
      const dest = destinos.get(g.f)
      if (!dest) continue
      // Texto estável + chave: o mesmo lembrete não se repete (nem no sino).
      lembretes += await avisar([dest], {
        texto: `Lembrete: o prazo para justificar dias do seu ponto de ${g.remessa} termina em ${dataBR(g.prazo)}. Veja em Meu perfil → Ponto.`,
        link: LINK,
        evento: "ponto_justificativa",
        chaveEntrega: `ponto-lembrete:${chave}`,
      })
    }
  }

  // 3. Espelho que mudou depois da resposta da ciência.
  try {
    // Só as remessas abertas que têm alguma resposta de ciência (as outras não têm o que avisar).
    const { data: rems } = await admin
      .from("pessoal_registro_ponto_remessas")
      .select("id")
      .eq("emp_proprietaria_id", emp)
      .or("finalizada.is.null,finalizada.eq.false")
    const abertas = (rems ?? []).map((x) => String(x.id))
    const comCiencia = new Set<string>()
    for (const id of abertas) {
      const { data: c } = await admin.from("pessoal_ponto_ciencias").select("id").eq("emp_proprietaria_id", emp).eq("remessa_id", id).limit(1)
      if (c?.length) comCiencia.add(id)
    }
    for (const r of abertas.filter((id) => comCiencia.has(id)).map((id) => ({ id }))) {
      const c = await cienciasDaRemessa(String(r.id))
      // O pedido de nova ciência (contestação aceita) já avisou na hora.
      const mudaram = c.espelhos.filter((e) => e.situacao === "espelho_mudou" && e.ultima && !e.ultima.reabertaEm)
      if (!mudaram.length) continue
      await carregar([...new Set(mudaram.map((e) => e.funcionarioId))])
      for (const e of mudaram) {
        const dest = destinos.get(e.funcionarioId)
        if (!dest) continue
        const resposta = dataBR(e.ultima!.respondidoEm.slice(0, 10))
        ciencias += await avisar([dest], {
          texto: `O Pessoal atualizou o seu espelho de ponto de ${e.remessaNome} depois da sua resposta de ${resposta}: confira e responda de novo em Meu perfil → Ponto.`,
          link: LINK_CIENCIA,
          evento: "ponto_justificativa",
          chaveEntrega: `ponto-ciencia:${e.registroId}:${e.ultima!.id}`,
        })
      }
    }
  } catch (e) {
    erros.push(`ciência: ${e instanceof Error ? e.message : String(e)}`)
  }
  return { reabertas, lembretes, ciencias, erros }
}
