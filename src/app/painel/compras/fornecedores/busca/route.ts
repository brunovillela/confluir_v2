import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { sugerirFornecedores } from "@/lib/db/fornecedores"
import { podeAcessar } from "@/lib/permissoes"

/** Sugestões da busca rápida de fornecedores (3+ caracteres). */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoPainel()
  if (
    !sessao ||
    !podeAcessar(sessao.permissoes, "aquisicoes_fornecedores", ["aquisicoes_fornecedores_edicao", "aquisicoes_compras_edicao"])
  ) {
    return Response.json({ sugestoes: [] }, { status: 403 })
  }
  const q = new URL(request.url).searchParams.get("q") ?? ""
  const sugestoes = await sugerirFornecedores(q)
  return Response.json({ sugestoes })
}
