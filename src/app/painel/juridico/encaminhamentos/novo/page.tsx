import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { obterAtendimentoPara } from "@/lib/db/portal-atendimentos"

import { EncaminhamentoForm, type InicialEncaminhamento } from "../formularios"
import { opcoesDoFormulario } from "../opcoes"

export const metadata: Metadata = { title: "Novo encaminhamento — Confluir" }

export default async function NovoEncaminhamentoPage({ searchParams }: { searchParams: Promise<{ atendimento?: string }> }) {
  const sessao = await requirePermissao("juridico_geral", ["juridico_gestao", "juridico_homologacoes"])
  const { atendimento } = await searchParams
  const [opcoes, pedido] = await Promise.all([opcoesDoFormulario(), atendimento ? obterAtendimentoPara(sessao.permissoes, atendimento) : null])
  // Só a solicitação do Jurídico, e só para quem já pode lê-la em Filiados.
  const a = pedido?.atendimento.assunto === "juridico" ? pedido.atendimento : null
  const inicial: InicialEncaminhamento = a
    ? {
        atendimentoId: a.id,
        tipo: a.filiacaoId ? "filiado" : "nao_filiado",
        filiado: a.filiacaoId ? { id: a.filiacaoId, nome_completo: a.nome, cpf: a.cpf, matricula_sindical: null, filiacao_condicao: null } : null,
        nome: a.nome,
        cpf: a.filiacaoId ? null : a.cpf,
        email: a.email,
        assunto: a.titulo,
        relato: pedido?.mensagens.find((m) => m.autor === "filiado")?.texto ?? null,
      }
    : {}
  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/painel/juridico/encaminhamentos">
            <ArrowLeft />
            Encaminhamentos
          </Link>
        </Button>
        <CabecalhoPagina titulo="Novo encaminhamento">Nada é enviado ao abrir: primeiro a pessoa autoriza, depois você manda a carta</CabecalhoPagina>
      </div>
      {a && (
        <Alert>
          <AlertDescription>
            Preenchido com a solicitação do portal &quot;{a.titulo}&quot;. Revise o relato: ele vai na carta ao escritório.
          </AlertDescription>
        </Alert>
      )}
      {atendimento && !a && (
        <Alert variant="warning">
          <AlertDescription>A solicitação do portal não foi encontrada ou não é do Jurídico. O formulário começa em branco.</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardContent>
          <EncaminhamentoForm opcoes={opcoes} inicial={inicial} />
        </CardContent>
      </Card>
    </>
  )
}
