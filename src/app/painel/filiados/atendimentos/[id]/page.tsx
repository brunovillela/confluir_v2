import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Send } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ENTRADA_ATENDIMENTOS } from "@/lib/atendimento-constantes"
import { requirePermissao } from "@/lib/auth"
import { encaminhamentoDoAtendimento } from "@/lib/db/juridico-encaminhamentos"
import { obterAtendimentoPara } from "@/lib/db/portal-atendimentos"
import { podeAcessar } from "@/lib/permissoes"

import { AtendimentoPainel } from "../atendimento-painel"

export const metadata: Metadata = { title: "Solicitação do filiado — Confluir" }

export default async function AtendimentoPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao(ENTRADA_ATENDIMENTOS[0], [...ENTRADA_ATENDIMENTOS[1]])
  const { id } = await params
  // Pedido de saúde para quem não é da saúde (R2): como se não existisse.
  const dados = await obterAtendimentoPara(sessao.permissoes, id)
  if (!dados) notFound()
  // Pedido do Jurídico pode virar encaminhamento a escritório, por quem abre as duas áreas.
  const juridico =
    dados.atendimento.assunto === "juridico" && podeAcessar(sessao.permissoes, "juridico_geral", ["juridico_gestao", "juridico_homologacoes"])
  const encaminhamento = juridico ? await encaminhamentoDoAtendimento(id) : null

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/painel/filiados/atendimentos?aba=portal">
            <ArrowLeft />
            Atendimentos
          </Link>
        </Button>
        {juridico && (
          <Button variant="outline" size="sm" asChild>
            <Link href={encaminhamento ? `/painel/juridico/encaminhamentos/${encaminhamento}` : `/painel/juridico/encaminhamentos/novo?atendimento=${id}`}>
              <Send />
              {encaminhamento ? "Ver encaminhamento" : "Encaminhar a escritório"}
            </Link>
          </Button>
        )}
      </div>
      <AtendimentoPainel atendimento={dados.atendimento} mensagens={dados.mensagens} />
    </>
  )
}
