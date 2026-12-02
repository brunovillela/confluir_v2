"use client"

import { useActionState } from "react"
import { Loader2, Send } from "lucide-react"

import { formVisualizacao } from "@/components/acao-visualizacao"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ErroNoCampo } from "@/components/ui/erro-no-campo"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { MOTIVOS_DESFILIACAO } from "@/lib/churn-constantes"
import type { EstadoForm } from "@/lib/contas"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

/**
 * Pedido de desfiliação pelo portal (revisão da Filiação, item 32): o motivo
 * vai em lista fechada — é o que alimenta a análise de saídas — e o pedido
 * chega estruturado à equipe, junto com o atendimento em que a conversa segue.
 * Falecimento não é motivo que a própria pessoa informe.
 */
export function PedidoDesfiliacaoForm({
  action,
  preview = false,
}: {
  action: (prev: EstadoForm, fd: FormData) => Promise<EstadoForm>
  preview?: boolean
}) {
  const [estado, formAction, pendente] = useActionState(action, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form {...formVisualizacao(preview, formAction)} {...(preview ? {} : envio)} className="grid max-w-xl gap-3">
      {estado.erro && !estado.campo && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <ErroNoCampo estado={estado} />
      <div className="grid gap-1.5">
        <Label htmlFor="motivo_desfiliacao">Por que você quer se desfiliar?</Label>
        <SelectNativo id="motivo_desfiliacao" name="motivo_desfiliacao" required defaultValue="">
          <option value="" disabled>
            Escolha o motivo
          </option>
          {MOTIVOS_DESFILIACAO.filter((m) => m.chave !== "falecimento").map((m) => (
            <option key={m.chave} value={m.chave}>
              {m.rotulo}
            </option>
          ))}
        </SelectNativo>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="detalhe">Quer contar mais? (opcional)</Label>
        <Textarea id="detalhe" name="detalhe" rows={3} maxLength={500} />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirmo" required className="mt-0.5 size-4 shrink-0" />
        <span>Confirmo que quero me desfiliar. A entidade vai comunicar a minha empresa para encerrar o desconto.</span>
      </label>
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Enviar o pedido de desfiliação
        </Button>
      </div>
    </form>
  )
}
