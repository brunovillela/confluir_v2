import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import { listarPedidosPortal, rotuloTipoPedidoCurto } from "@/lib/db/filiacao-pedidos-portal"
import { nomesDeEmpresas } from "@/lib/db/fontes"

import { PedidosPortal } from "../[id]/pedidos-portal"

export const metadata: Metadata = { title: "Pedidos do portal — Confluir" }

/**
 * Filiados › Pedidos do portal (revisão da Filiação, itens 32 e 34): os
 * pedidos de desfiliação e as mudanças de emprego que os filiados mandaram
 * pelo portal, os mais antigos primeiro. Tratados ficam na outra aba.
 */
export default async function PedidosPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string; pedido?: string }>
}) {
  await requirePermissao("filiacao_gestao")
  const { ver, pedido } = await searchParams
  const tratados = ver === "tratados"
  const pedidos = await listarPedidosPortal(tratados ? "tratados" : "pendente")
  const empresas = await nomesDeEmpresas(
    pedidos.map((p) => String((p.dados as { empresaId?: string | null }).empresaId ?? "")).filter(Boolean)
  ).catch(() => new Map<string, string>())

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/filiados">
            <ArrowLeft />
            Filiados
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Pedidos do portal</h1>
        <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
          Desfiliações e mudanças de emprego que os filiados pediram pelo portal, e e-mails informados na Oposição por
          filiados sem e-mail no cadastro. Inicie a desfiliação, abra o vínculo novo com os dados informados, confirme
          o e-mail depois de conferir com a pessoa, ou arquive o que não se aplica — tudo fica no prontuário.
        </p>
        <div className="mt-3 flex gap-2 text-sm">
          <Link href="/painel/filiados/pedidos-portal" className={tratados ? "underline" : "font-medium"}>
            Pendentes
          </Link>
          <span className="text-muted-foreground">·</span>
          <Link href="/painel/filiados/pedidos-portal?ver=tratados" className={tratados ? "font-medium" : "underline"}>
            Tratados
          </Link>
        </div>
      </div>
      {pedido && (
        <Alert
          variant={pedido.startsWith("erro:") ? "destructive" : pedido.startsWith("aviso:") ? "warning" : undefined}
          className={pedido.startsWith("erro:") || pedido.startsWith("aviso:") ? "" : "border-success/40 text-success-fg"}
        >
          <AlertDescription>
            {pedido.startsWith("erro:")
              ? decodeURIComponent(pedido.slice(5))
              : pedido.startsWith("aviso:")
                ? `E-mail confirmado e gravado na ficha. ${decodeURIComponent(pedido.slice(6))}`
                : pedido === "desfiliacao"
                ? "Desfiliação iniciada: informe a empresa e avance a etapa no Acompanhamento."
                : pedido === "email"
                  ? "E-mail confirmado e gravado na ficha. O nascimento informado e os outros e-mails arquivados, quando houve, ficaram no prontuário."
                  : pedido === "aplicado"
                  ? "Pedido marcado como tratado."
                  : "Pedido arquivado."}
          </AlertDescription>
        </Alert>
      )}
      {pedidos.length === 0 ? (
        <p className="text-muted-foreground text-sm">{tratados ? "Nenhum pedido tratado ainda." : "Nenhum pedido esperando."}</p>
      ) : tratados ? (
        <ul className="grid gap-1 text-sm">
          {pedidos.map((p) => (
            <li key={p.id}>
              <Link href={`/painel/filiados/${p.filiacaoId}#pedidos-portal`} className="underline">
                {p.nome ?? "(sem nome)"}
              </Link>{" "}
              — {rotuloTipoPedidoCurto(p.tipo)},{" "}
              {p.situacao === "aplicado" ? "tratado" : "arquivado"}
              {p.resolucao ? `: ${p.resolucao}` : ""}
            </li>
          ))}
        </ul>
      ) : (
        <PedidosPortal pedidos={pedidos} nomesEmpresas={empresas} podeEditar origem="lista" />
      )}
    </>
  )
}
