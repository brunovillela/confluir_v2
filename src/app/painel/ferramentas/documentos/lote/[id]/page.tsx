import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { TrilhaPropria } from "@/components/layout/trilha-rotulos"
import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import { listarCategoriasDocumentos } from "@/lib/db/documentos"
import { controleAtivo } from "@/lib/db/documentos-controlados"
import { destinosDoLote, obterLote } from "@/lib/db/documentos-lote"
import { DIAS_DO_LOTE } from "@/lib/documentos-guarda"
import { formatarDataHora } from "@/lib/formato"

import { Conferencia } from "./conferencia"

export const metadata: Metadata = { title: "Conferir envio — Confluir" }

const BASE = "/painel/ferramentas/documentos"

export default async function ConferirLotePage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("ferramentas_documentos_edicao")
  const usuarioId = String(sessao.usuario.id)
  const lote = await obterLote((await params).id, usuarioId)
  if (!lote) notFound()
  const [categorias, destinos, controle] = await Promise.all([listarCategoriasDocumentos(), destinosDoLote(usuarioId), controleAtivo()])
  return (
    <>
      <TrilhaPropria
        degraus={[
          { titulo: "Ferramentas", href: "/painel/ferramentas" },
          { titulo: "Documentos", href: BASE },
          { titulo: "Enviar vários", href: `${BASE}/lote` },
          { titulo: "Conferir envio", href: `${BASE}/lote/${lote.id}` },
        ]}
      />
      <div>
        <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
          <Link href={`${BASE}/lote`}>
            <ArrowLeft />
            Enviar vários documentos
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Conferir envio</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Enviado em {formatarDataHora(lote.em)}. {lote.comIA ? "A IA sugere, e você confere: nada" : "Nada"} é guardado em Documentos antes da sua confirmação. O
          que sobrar é apagado em {DIAS_DO_LOTE} dias.
        </p>
      </div>
      <Conferencia loteId={lote.id} itens={lote.itens} categorias={categorias} destinos={destinos} controle={controle} />
    </>
  )
}
