import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { obterHomologacao } from "@/lib/db/juridico"
import { listarIrregularidades } from "@/lib/db/juridico-homologacao"
import { rotuloIrregularidade } from "@/lib/juridico-homologacao"
import { obterAtendimentoPara } from "@/lib/db/portal-atendimentos"

import { EncaminhamentoForm, type InicialEncaminhamento } from "../formularios"
import { opcoesDoFormulario } from "../opcoes"

export const metadata: Metadata = { title: "Novo encaminhamento — Confluir" }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Pessoa, empregador, irregularidades em aberto e ressalvas da homologação. */
async function daHomologacao(id: string): Promise<InicialEncaminhamento> {
  const [h, irregularidades] = await Promise.all([obterHomologacao(id), listarIrregularidades(id)])
  if (!h) return {}
  const abertas = irregularidades
    .filter((i) => i.situacao === "aberta")
    .map((i) => `- ${[rotuloIrregularidade(i.tipo) ?? i.tipo, i.detalhe].filter(Boolean).join(": ")}`)
  const relato = [
    abertas.length ? `Irregularidades na rescisão:\n${abertas.join("\n")}` : null,
    h.ressalvas ? `${h.resultado === "recusada" ? "Por que não foi homologada" : "Ressalvas"}: ${h.ressalvas}` : null,
  ]
    .filter(Boolean)
    .join("\n\n")
  return {
    tipo: h.filiado_id ? "filiado" : "nao_filiado",
    filiado: h.filiado_id ? { id: h.filiado_id, nome_completo: h.trabalhador, cpf: h.cpf, matricula_sindical: null, filiacao_condicao: null } : null,
    nome: h.trabalhador,
    cpf: h.filiado_id ? null : h.cpf,
    empregadorId: h.fonte_pg_id,
    area: "Trabalhista",
    assunto: "Rescisão do contrato de trabalho",
    relato: relato || null,
  }
}

export default async function NovoEncaminhamentoPage({ searchParams }: { searchParams: Promise<{ atendimento?: string; homologacao?: string }> }) {
  const sessao = await requirePermissao("juridico_geral", ["juridico_gestao", "juridico_homologacoes"])
  const { atendimento, homologacao } = await searchParams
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
    : homologacao && UUID.test(homologacao)
      ? await daHomologacao(homologacao)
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
      {!a && inicial.assunto && (
        <Alert>
          <AlertDescription>Preenchido com os dados da homologação. Revise o relato: ele vai na carta ao escritório.</AlertDescription>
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
