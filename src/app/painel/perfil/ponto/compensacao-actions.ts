"use server"

import { revalidatePath } from "next/cache"

import { requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { cancelarMinhaCompensacao, pedirCompensacao } from "@/lib/db/ponto-compensacoes"

function revalidar() {
  revalidatePath("/painel/perfil/ponto")
  revalidatePath("/painel/pessoal/ponto/compensacoes")
  revalidatePath("/painel")
}

/** O funcionário pede para compensar o banco de horas (19/12/2026). */
export async function pedirCompensacaoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const diaInteiro = f.get("periodo") !== "parte"
  const r = await pedirCompensacao(sessao, {
    data: String(f.get("data") ?? ""),
    diaInteiro,
    horaInicio: diaInteiro ? null : String(f.get("hora_inicio") ?? ""),
    horaFim: diaInteiro ? null : String(f.get("hora_fim") ?? ""),
    observacao: String(f.get("observacao") ?? ""),
  })
  if (r.erro) return { erro: r.erro, campo: r.campo }
  revalidar()
  return {
    ok:
      r.aviso === "informada_depois"
        ? "Pedido enviado, com o aviso de que foi informado depois do início da compensação. Quem decide é o coordenador do seu departamento ou o Pessoal."
        : "Pedido enviado. Quem decide é o coordenador do seu departamento ou o Pessoal.",
  }
}

export async function cancelarCompensacaoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const r = await cancelarMinhaCompensacao(String(f.get("id") ?? ""), String(sessao.usuario.id))
  if (r.erro) return { erro: r.erro }
  revalidar()
  return { ok: "Pedido cancelado." }
}
