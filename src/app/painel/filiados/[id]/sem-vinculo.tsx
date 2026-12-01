import { Unlink } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { rotuloMotivoDesfiliacao } from "@/lib/churn-constantes"
import { formatarData } from "@/lib/formato"

import { concluirDesfiliacaoAction, continuaFiliadoAction, iniciarDesfiliacaoAction } from "./sem-vinculo-actions"

/**
 * Ativo com todos os vínculos encerrados (revisão da Filiação, item 20): a
 * pessoa seguia Ativa — votando e sendo cobrada — sem ninguém decidir nada.
 * O cartão aparece enquanto a situação durar e oferece as três saídas.
 */
export function SemVinculoAberto({
  filiadoId,
  ultimo,
}: {
  filiadoId: string
  ultimo: { fonte: string | null; saida: string | null; motivo: string | null } | null
}) {
  return (
    <Card id="sem-vinculo" className="border-warning/50 mb-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Unlink className="size-4" />
          Ativo sem nenhum vínculo em aberto
        </CardTitle>
        <CardDescription>
          Todos os vínculos estão encerrados
          {ultimo
            ? ` — o último, ${ultimo.fonte ?? "sem fonte"}${ultimo.saida ? `, em ${formatarData(ultimo.saida)}` : ""}${
                ultimo.motivo ? ` (${rotuloMotivoDesfiliacao(ultimo.motivo).toLowerCase()})` : ""
              }`
            : ""}
          , mas o cadastro continua Ativo: vota, recebe cobrança e conta como filiado. Decida o que vale:
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-3">
        <form action={concluirDesfiliacaoAction} className="grid content-between gap-2 rounded-md border p-3">
          <input type="hidden" name="filiado_id" value={filiadoId} />
          <p className="text-sm">
            <strong>A desfiliação já está acertada.</strong>{" "}
            <span className="text-muted-foreground">Fica Inativo na data da última saída.</span>
          </p>
          <Button type="submit" size="sm" variant="outline">
            Concluir a desfiliação
          </Button>
        </form>
        <form action={iniciarDesfiliacaoAction} className="grid content-between gap-2 rounded-md border p-3">
          <input type="hidden" name="filiado_id" value={filiadoId} />
          <p className="text-sm">
            <strong>A empresa ainda precisa ser avisada.</strong>{" "}
            <span className="text-muted-foreground">Entra em Desfiliação não informada à fonte.</span>
          </p>
          <Button type="submit" size="sm" variant="outline">
            Iniciar a desfiliação
          </Button>
        </form>
        <form action={continuaFiliadoAction} className="grid content-between gap-2 rounded-md border p-3">
          <input type="hidden" name="filiado_id" value={filiadoId} />
          <p className="text-sm">
            <strong>Continua filiado sem empresa</strong>{" "}
            <span className="text-muted-foreground">(aposentado, por exemplo), pagando direto:</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="forma" value="pix" size="sm" variant="outline">
              Pix
            </Button>
            <Button type="submit" name="forma" value="boleto" size="sm" variant="outline">
              Boleto
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
