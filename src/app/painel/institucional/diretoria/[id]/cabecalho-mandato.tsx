import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

/** Cabeçalho das páginas do mandato (Instâncias, Liberações, Atas). */
export function CabecalhoMandato({
  mandatoId,
  mandato,
  titulo,
  descricao,
  acoes,
}: {
  mandatoId: string
  mandato: string | null
  titulo: string
  descricao: string
  acoes?: React.ReactNode
}) {
  const nome = mandato ? `Mandato ${mandato}` : "Mandato"
  return (
    <>
      <RotuloTrilha
        valores={{ [mandatoId]: nome, instancias: "Instâncias", liberacoes: "Liberações", atas: "Atas" }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/painel/institucional/diretoria/${mandatoId}`}>
            <ArrowLeft />
            {nome}
          </Link>
        </Button>
        {acoes}
      </div>
      <CabecalhoPagina titulo={<>{titulo}</>}>{descricao}</CabecalhoPagina>
    </>
  )
}
