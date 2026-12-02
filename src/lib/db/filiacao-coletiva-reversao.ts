import "server-only"

import { contatosDaFolhaDe } from "@/lib/db/repasse-cobranca"
import { unidadesDeRepasse } from "@/lib/db/repasse"
import { enviarEmail } from "@/lib/email"
import { escaparHtml, paragrafo, tituloEmail } from "@/lib/email-layout"
import { formatarData } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { hojeSP } from "@/lib/db/comum"

/**
 * Aviso à empresa quando a filiação coletiva é revertida depois do prazo
 * (02/12/2026): ela pode já ter começado o desconto. Vai aos contatos da
 * folha, sem nomes (filiação sindical é dado sensível, e a campanha pode ter
 * várias empresas): a equipe manda a relação quando a empresa pedir.
 */

export type EmpresaDaReversao = { id: string; nome: string; contatos: { nome: string; email: string }[] }

/** As empresas da rodada (as fontes da campanha; sem elas, as do acordo). */
export async function empresasDaReversao(processo: {
  rodadaId: string | null
  acordoId: string | null
}): Promise<EmpresaDaReversao[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let ids: string[] = []
  if (processo.rodadaId) {
    const { data: rodada } = await admin
      .from("voto_rod_assembleias")
      .select("campanha_id")
      .eq("id", processo.rodadaId)
      .eq("emp_proprietaria_id", emp)
      .maybeSingle()
    if (rodada?.campanha_id) {
      const { data } = await admin
        .from("voto_campanha_fontes")
        .select("empresa_id")
        .eq("campanha_id", rodada.campanha_id)
      ids = (data ?? []).flatMap((f) => (f.empresa_id ? [String(f.empresa_id)] : []))
    }
  }
  if (ids.length === 0 && processo.acordoId) {
    const { data } = await admin
      .from("acordo_fontes")
      .select("empresa_id")
      .eq("acordo_id", processo.acordoId)
      .eq("emp_proprietaria_id", emp)
    ids = (data ?? []).flatMap((f) => (f.empresa_id ? [String(f.empresa_id)] : []))
  }
  if (ids.length === 0) return []
  // No grupo com contribuição centralizada, quem desconta é a pagadora.
  const { unidades, unidadeDaFonte } = await unidadesDeRepasse()
  const destino = [...new Set(ids.map((id) => unidadeDaFonte.get(id) ?? id))]
  const contatos = await contatosDaFolhaDe(destino)
  const nomes = new Map(unidades.map((u) => [u.id, u.nome]))
  const semNome = destino.filter((id) => !nomes.has(id))
  if (semNome.length) {
    const { data } = await admin.from("empresa").select("id, nome_fantasia, nome_razao").in("id", semNome)
    for (const e of data ?? []) nomes.set(String(e.id), e.nome_fantasia ?? e.nome_razao ?? "(sem nome)")
  }
  return destino.map((id) => ({
    id,
    nome: nomes.get(id) ?? "(sem nome)",
    contatos: (contatos.get(id) ?? []).flatMap((c) => (c.email?.trim() ? [{ nome: c.nome, email: c.email.trim() }] : [])),
  }))
}

/** Manda o aviso. Devolve quais empresas receberam e quais não. */
export async function avisarEmpresasDaReversao(
  empresas: EmpresaDaReversao[],
  dados: { titulo: string | null; rodada: string | null; pessoas: number }
): Promise<{ avisadas: string[]; naoAvisadas: string[] }> {
  const avisadas: string[] = []
  const naoAvisadas: string[] = []
  // Com mais de uma empresa, não se sabe quantas pessoas são de cada uma.
  const quantas =
    empresas.length === 1
      ? ` Ela alcança ${dados.pessoas === 1 ? "1 trabalhador" : `${dados.pessoas.toLocaleString("pt-BR")} trabalhadores`} que já haviam passado do prazo de desistência.`
      : ""
  for (const e of empresas) {
    const corpo =
      tituloEmail("Filiação coletiva desfeita") +
      paragrafo(`Prezados(as) da ${escaparHtml(e.nome)},`) +
      paragrafo(
        `A {ENTIDADE} desfez em ${formatarData(hojeSP())} a filiação coletiva <strong>${escaparHtml(dados.titulo ?? dados.rodada ?? "")}</strong>${
          dados.rodada && dados.rodada !== dados.titulo ? `, da assembleia ${escaparHtml(dados.rodada)}` : ""
        }.${quantas}`
      ) +
      paragrafo(
        "Pedimos que o desconto da contribuição associativa decorrente desta filiação coletiva não seja iniciado e, se já começou, seja encerrado. Por segurança, os nomes não seguem por e-mail: responda a esta mensagem para receber a relação."
      ) +
      paragrafo("Quem já era filiado antes desta filiação coletiva continua com o desconto normal.")
    let saiu = false
    for (const c of e.contatos) {
      const ok = await enviarEmail({
        processo: "filiados.coletiva_revertida",
        email: c.email,
        nome: c.nome,
        assunto: "Filiação coletiva desfeita: encerrar o desconto — {ENTIDADE}",
        html: corpo,
      }).catch(() => false)
      if (ok) saiu = true
    }
    ;(saiu ? avisadas : naoAvisadas).push(e.nome)
  }
  return { avisadas, naoAvisadas }
}
