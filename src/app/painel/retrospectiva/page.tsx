import type { Metadata } from "next"
import Link from "next/link"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { Button } from "@/components/ui/button"
import { requireSessaoPainel } from "@/lib/auth"
import { ANO_RETROSPECTIVA, meuResumo } from "@/lib/db/retrospectiva"
import { nomeEntidade, obterOrganizacao } from "@/lib/db/organizacao"

import { Stories } from "./stories"

export const metadata: Metadata = { title: `Retrospectiva ${ANO_RETROSPECTIVA} — Confluir` }

/**
 * A Retrospectiva da PRÓPRIA pessoa. Lê só o resumo gravado, pelo cliente
 * com a claim da sessão (o RLS devolve a linha dela e só com a edição
 * liberada). Não há rota para ver a de outra pessoa.
 */
export default async function RetrospectivaPage() {
  await requireSessaoPainel()
  const resumo = await meuResumo()
  if (!resumo) {
    return (
      <>
        <CabecalhoPagina titulo={`Retrospectiva ${ANO_RETROSPECTIVA}`}>
          Sua retrospectiva ainda não está disponível. Quando ela for liberada, você recebe um aviso no sino.
        </CabecalhoPagina>
        <Button asChild variant="outline" className="mt-4">
          <Link href="/painel">Voltar ao painel</Link>
        </Button>
      </>
    )
  }
  const [entidade, organizacao] = await Promise.all([nomeEntidade(), obterOrganizacao()])
  return <Stories resumo={resumo} entidade={entidade} logoUrl={organizacao?.logoUrl ?? null} />
}
