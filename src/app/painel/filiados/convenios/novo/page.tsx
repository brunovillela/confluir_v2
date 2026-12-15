import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import {
  listarCategoriasConvenio,
  listarConveniadores,
} from "@/lib/db/filiacao-convenios-edicao"
import { configDaParte } from "@/lib/db/portal-partes"

import { ConvenioForm } from "../convenio-form"

export const metadata: Metadata = { title: "Novo convênio — Confluir" }

export default async function NovoConvenioPage() {
  await requirePermissao("filiacao_convenios", ["filiacao_gestao"])
  const [categorias, conveniadores, parte] = await Promise.all([
    listarCategoriasConvenio(),
    listarConveniadores(),
    configDaParte("convenios").catch(() => null),
  ])
  // Convênios desabilitada na Área do associado: o convênio criado vigente
  // não aparece e o aviso "Novo convênio" é descartado, sem sair na volta (só
  // sai quando o convênio passa a valer). Avisa antes de criar; suspensa
  // mantém a lista e, na dúvida (leitura falhou), não avisa.
  const avisoPortal =
    parte?.estado === "desabilitada"
      ? "Convênios está desabilitada no portal: o associado não vê este convênio e não recebe o aviso “Novo convênio”, nem quando a parte voltar. Quem tem Gestão da filiação muda isso em Filiados › Área do associado."
      : null

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
          <Link href="/painel/filiados/convenios">
            <ArrowLeft />
            Convênios
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Novo convênio</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Depois de criar, você adiciona as unidades de atendimento e anexa o contrato.
        </p>
      </div>
      <ConvenioForm categorias={categorias} conveniadores={conveniadores} avisoPortal={avisoPortal} />
    </>
  )
}
