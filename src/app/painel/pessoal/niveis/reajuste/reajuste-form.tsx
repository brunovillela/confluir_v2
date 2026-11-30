"use client"

import { useActionState } from "react"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { gerarTabelaComReajuste } from "../actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

/**
 * O reajuste gera uma nova tabela e guarda a atual (30/11/2026: o "Ajustar a
 * tabela atual" saiu — repetido ou interrompido, reajustava em dobro e não
 * guardava os valores anteriores).
 */
export function ReajusteConfirmarForm({
  percentualTexto,
  tabelaId,
}: {
  /** Percentual como digitado (pt-BR), repassado à action. */
  percentualTexto: string
  degraus: number
  /** Tabela vigente, copiada ao gerar uma nova. */
  tabelaId: string
}) {
  const [estadoNova, acaoNova, pendenteNova] = useActionState(gerarTabelaComReajuste, {})
  const envioNova = useEnvioFormulario(acaoNova, estadoNova)

  return (
    <div className="grid gap-4 md:max-w-xl">
      <form action={acaoNova} {...envioNova} className="grid content-between gap-3 rounded-lg border p-4">
        <div className="grid gap-1">
          <h3 className="text-sm font-medium">Gerar nova tabela</h3>
          <p className="text-muted-foreground text-xs">
            Copia a tabela vigente com o percentual e guarda a atual. Nenhum salário muda até você tornar a nova tabela vigente.
          </p>
        </div>
        {estadoNova.erro && (
          <Alert variant="destructive">
            <AlertDescription>{estadoNova.erro}</AlertDescription>
          </Alert>
        )}
        <input type="hidden" name="percentual" value={percentualTexto} />
        <input type="hidden" name="tabela_id" value={tabelaId} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="data_inicio">Início da vigência *</Label>
            <Input id="data_inicio" name="data_inicio" type="date" required className="[color-scheme:light] dark:[color-scheme:dark]" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="data_fim">Término da vigência *</Label>
            <Input id="data_fim" name="data_fim" type="date" required className="[color-scheme:light] dark:[color-scheme:dark]" />
          </div>
        </div>
        <Button type="submit" disabled={pendenteNova || !tabelaId} className="justify-self-end">
          {pendenteNova && <Loader2 className="animate-spin" />}
          Gerar tabela com {percentualTexto}%
        </Button>
      </form>
    </div>
  )
}
