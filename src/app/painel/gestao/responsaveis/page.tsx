import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import { AREAS_CAIXA } from "@/lib/caixa-filas"
import { areaSemResponsavel, situacaoDosResponsaveis } from "@/lib/db/caixa-responsaveis-saude"
import { AVISO_INDISPONIVEL } from "@/lib/mensagens-sistema"

import { CartaoAreaResponsaveis } from "./responsaveis-forms"

export const metadata: Metadata = { title: "Quem cuida de quê — Confluir" }

export default async function ResponsaveisPage() {
  await requirePermissao("permissoes", ["gestao_sistema"])
  const { disponivel, areas } = await situacaoDosResponsaveis()
  const semResponsavel = areas.filter(areaSemResponsavel)

  return (
    <>
      <Button variant="ghost" size="sm" asChild>
        <Link href="/painel/gestao">
          <ArrowLeft />
          Gestão
        </Link>
      </Button>
      <CabecalhoPagina titulo="Quem cuida de quê">
        Quem responde por cada fila da Caixa de entrada. A fila com responsável vai só para ele (e para quem escolher
        acompanhá-la), na Caixa e nos avisos de pedido novo; quem só tem acesso a vê recolhida em &quot;Outras filas&quot;.
        Fila sem responsável continua indo para todos com acesso.
      </CabecalhoPagina>
      {!disponivel ? (
        <p className="text-muted-foreground mt-4 text-sm">{AVISO_INDISPONIVEL}</p>
      ) : (
        <>
          {semResponsavel.length > 0 && (
            <p className="border-warning/40 bg-warning/10 text-warning-fg mt-4 rounded-md border px-3 py-2 text-sm">
              {semResponsavel.length === AREAS_CAIXA.length
                ? "Nenhuma área tem responsável ainda: todas as filas vão para todos com acesso."
                : `${semResponsavel.length} ${semResponsavel.length === 1 ? "área sem responsável" : "áreas sem responsável"}: ${semResponsavel.map((a) => a.area.nome).join("; ")}.`}
            </p>
          )}
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {areas.map((a) => (
              <CartaoAreaResponsaveis
                key={a.area.id}
                areaId={a.area.id}
                nome={a.area.nome}
                descricao={a.area.descricao}
                pessoas={a.pessoas}
                daArea={a.daArea}
                filas={a.filas}
                semAcesso={a.semAcesso}
              />
            ))}
          </div>
        </>
      )}
    </>
  )
}
