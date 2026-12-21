import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import {
  listarAssessoriasParaCusteio,
  listarDiretoresParaCusteio,
  listarFinalidades,
} from "@/lib/db/custeio"
import { contasAbertasParaCompras } from "@/lib/db/caixa"
import { centrosParaEscolha, listarCentrosCusto } from "@/lib/db/financeiro"
import { projetosAbertosParaTransferencia } from "@/lib/db/projetos"

import { CusteioForm } from "../custeio-form"

export const metadata: Metadata = { title: "Novo custeio — Confluir" }

export default async function NovoCusteioPage({
  searchParams,
}: {
  searchParams: Promise<{ convidado?: string; cadastro?: string }>
}) {
  await requirePermissao("custeio_institucional_edicao")
  const sp = await searchParams

  const [finalidades, centros, diretores, caixas, assessorias, projetos] = await Promise.all([
    listarFinalidades(),
    listarCentrosCusto(),
    listarDiretoresParaCusteio(),
    contasAbertasParaCompras(),
    listarAssessoriasParaCusteio(),
    projetosAbertosParaTransferencia(),
  ])
  // Volta do "Cadastrar convidado": o convidado já vem escolhido.
  const convidado = sp.convidado ? assessorias.find((f) => f.id === sp.convidado) : undefined

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/institucional/custeios">
            <ArrowLeft />
            Custeio institucional
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Novo custeio</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Cadastra em rascunho. Depois de submeter, um autorizador libera e as
          ordens seguem para o Financeiro.
        </p>
      </div>

      {convidado && (
        <Alert>
          <AlertDescription>
            {sp.cadastro === "existente"
              ? `${convidado.nome} já estava no cadastro de fornecedores: o custeio usa esse cadastro.`
              : sp.cadastro === "conta"
                ? `${convidado.nome} foi cadastrado, mas a conta não foi aceita. Informe a conta ou a chave Pix na forma de pagamento.`
                : `${convidado.nome} foi cadastrado e já está escolhido como convidado.`}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Dados do custeio</CardTitle>
        </CardHeader>
        <CardContent>
          <CusteioForm
            caixas={caixas}
            projetos={projetos.map((p) => ({ id: p.id, nome: p.titulo }))}
            finalidades={finalidades.map((f) => ({
              id: f.id,
              nome: f.nome,
              tipo_beneficiario_sugerido: f.tipo_beneficiario_sugerido,
            }))}
            centrosCusto={centrosParaEscolha(centros)}
            diretores={diretores.map((d) => ({
              id: d.id,
              nome: d.nome,
              detalhe: d.detalhe,
            }))}
            fornecedores={assessorias}
            escolhaInicial={convidado ? { tipo: "convidado", id: convidado.id, nome: convidado.nome } : undefined}
            aoCancelarHref="/painel/institucional/custeios"
          />
        </CardContent>
      </Card>
    </>
  )
}
