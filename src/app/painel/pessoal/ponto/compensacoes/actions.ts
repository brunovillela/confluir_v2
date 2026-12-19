"use server"

import { revalidatePath } from "next/cache"

import { requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { decidirCompensacao, desfazerCompensacao } from "@/lib/db/ponto-compensacoes"

/**
 * Decisão dos pedidos de compensação do banco de horas (19/12/2026). A
 * autoridade (coordenador do departamento da pessoa ou gestão do Pessoal) é
 * conferida em lib/db/ponto-compensacoes.
 */
export async function decidirCompensacaoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const autorizar = f.get("decisao") === "autorizar"
  const r = await decidirCompensacao(sessao, String(f.get("id") ?? ""), autorizar, String(f.get("obs") ?? ""))
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/pessoal/ponto/compensacoes")
  revalidatePath("/painel/pessoal/ponto/justificativas")
  revalidatePath("/painel/perfil/ponto")
  revalidatePath("/painel")
  return { ok: autorizar ? "Autorizada. A pessoa foi avisada." : "Recusada. A pessoa foi avisada." }
}

/** A gestão do Pessoal desfaz uma compensação autorizada (19/12/2026). */
export async function desfazerCompensacaoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const r = await desfazerCompensacao(sessao, String(f.get("id") ?? ""), String(f.get("motivo") ?? ""))
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/pessoal/ponto/compensacoes")
  revalidatePath("/painel/pessoal/ponto/justificativas")
  revalidatePath("/painel/perfil/ponto")
  revalidatePath("/painel")
  return { ok: "Compensação desfeita. A pessoa foi avisada, e o dia volta a contar no ponto como qualquer outro." }
}
