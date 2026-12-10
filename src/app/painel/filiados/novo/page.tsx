import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, FileSpreadsheet, UserPlus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { regrasFiliacao } from "@/lib/db/organizacao"

import { ImportarFiliados } from "../importar/importar-filiados"
import { proximaMatriculaSindical } from "@/lib/db/filiacao-identidade"

import { NovaFiliacaoForm } from "./nova-filiacao-form"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { Alternador } from "@/components/alternador"

export const metadata: Metadata = { title: "Nova filiação — Confluir" }

/**
 * Nova filiação com dois modos: inclusão INDIVIDUAL (formulário) ou EM MASSA
 * (planilha, o antigo "Importar filiados").
 */
export default async function NovaFiliacaoPage({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string }>
}) {
  await requirePermissao("filiacao_gestao")
  const { modo } = await searchParams
  const massa = modo === "massa"

  const { exigeFonte } = await regrasFiliacao()
  const fontes = (await listarFontesPagadoras())
    .filter((f) => f.inativa !== true)
    .map((f) => ({
      id: f.id,
      nome: f.nome_fantasia ?? f.nome_razao ?? "(sem nome)",
    }))

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/filiados">
            <ArrowLeft />
            Filiados
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <CabecalhoPagina titulo="Nova filiação">
            {massa
              ? "Sobe uma planilha CSV de filiados já vinculados a uma fonte pagadora."
              : "Registra um novo filiado — CPF é a identidade e não pode repetir."}
          </CabecalhoPagina>
          <Alternador
            rotulo="Modo de inclusão"
            itens={[
              { href: "/painel/filiados/novo", rotulo: "Inclusão individual", icone: UserPlus, ativo: !massa },
              { href: "/painel/filiados/novo?modo=massa", rotulo: "Inclusão em massa", icone: FileSpreadsheet, ativo: massa },
            ]}
          />
        </div>
      </div>

      {massa ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Planilha de filiados</CardTitle>
          </CardHeader>
          <CardContent>
            <ImportarFiliados fontes={fontes} />
          </CardContent>
        </Card>
      ) : (
        <NovaFiliacaoForm
          fontes={fontes}
          proximaMatricula={await proximaMatriculaSindical()}
          exigeFonte={exigeFonte}
        />
      )}
    </>
  )
}
