"use server"

import { lerAutorizacao, responderAutorizacao } from "@/lib/db/juridico-encaminhamentos"

export type EstadoAutorizacao = {
  erro?: string
  /** Depois do CPF certo: o texto a decidir. O CPF volta para acompanhar a resposta. */
  leitura?: { texto: string; hash: string; cpf: string }
  resposta?: "autorizou" | "recusou"
}

/** Página pública, sem login: o CPF abre o texto e acompanha a resposta. */
export async function autorizacaoAction(prev: EstadoAutorizacao, fd: FormData): Promise<EstadoAutorizacao> {
  const token = String(fd.get("token") ?? "")
  const cpf = String(fd.get("cpf") ?? "")
  const decisao = String(fd.get("decisao") ?? "")
  if (!decisao) {
    const { texto, hash, erro } = await lerAutorizacao(token, cpf)
    return texto && hash ? { leitura: { texto, hash, cpf } } : { erro }
  }
  if (decisao !== "autorizo" && decisao !== "nao_autorizo") return { ...prev, erro: "Escolha uma das respostas." }
  const { erro } = await responderAutorizacao(token, cpf, String(fd.get("hash") ?? ""), decisao === "autorizo")
  return erro ? { ...prev, erro } : { resposta: decisao === "autorizo" ? "autorizou" : "recusou" }
}
