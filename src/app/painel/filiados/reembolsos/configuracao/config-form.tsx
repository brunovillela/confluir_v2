"use client"

import { useActionState } from "react"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import type { ConfigReembolsoCompleta } from "@/lib/db/filiacao-reembolsos-edicao"
import { TIPOS_REEMBOLSO } from "@/lib/reembolsos-tipos"

import { salvarConfigAction } from "../actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

export type OpcaoCentroCusto = { id: string; nome: string; usavel: boolean }

/**
 * Centro SUGERIDO por tipo (03/12/2026): o formulário de reembolso já traz o
 * centro marcado pelo tipo, e quem lança confere ou troca. Com projeto, vale o
 * centro do projeto. O "geral" é a sugestão dos tipos sem centro próprio.
 */
export function ConfigForm({
  config,
  centros,
}: {
  config: ConfigReembolsoCompleta
  centros: OpcaoCentroCusto[]
}) {
  const [estado, formAction, pendente] = useActionState(salvarConfigAction, {})
  const envio = useEnvioFormulario(formAction, estado)

  // Usáveis, mais os já gravados (um centro pode ter deixado de ser usável).
  const gravados = new Set([config.centroCustoId, ...Object.values(config.centrosPorTipo)].filter(Boolean))
  const opcoes = centros.filter((c) => c.usavel || gravados.has(c.id))
  const lista = (vazio: string) => (
    <>
      <option value="sem_centro">{vazio}</option>
      {opcoes.map((c) => (
        <option key={c.id} value={c.id}>
          {c.nome}
          {c.usavel ? "" : " (não usável — troque)"}
        </option>
      ))}
    </>
  )

  return (
    <form action={formAction} {...envio} className="grid gap-4">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {estado.ok && (
        <Alert>
          <AlertDescription>{estado.ok}</AlertDescription>
        </Alert>
      )}

      <p className="text-muted-foreground text-sm">
        Reembolso ligado a um projeto com centro de custo vai sempre para o centro do projeto. Sem projeto, quem lança
        escolhe o centro; o sugerido abaixo já vem marcado conforme o tipo e pode ser trocado.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {TIPOS_REEMBOLSO.map((t) => (
          <div key={t.valor} className="grid gap-1.5">
            <Label htmlFor={`centro_tipo_${t.valor}`}>{t.rotulo}</Label>
            <SelectNativo
              id={`centro_tipo_${t.valor}`}
              name={`centro_tipo_${t.valor}`}
              defaultValue={config.centrosPorTipo[t.valor] ?? "sem_centro"}
            >
              {lista("Usar o sugerido geral")}
            </SelectNativo>
          </div>
        ))}
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="centro_custo_id">Sugerido geral</Label>
          <SelectNativo id="centro_custo_id" name="centro_custo_id" defaultValue={config.centroCustoId ?? "sem_centro"}>
            {lista("Sem sugestão (quem lança escolhe)")}
          </SelectNativo>
          <p className="text-muted-foreground text-xs">Para os tipos sem centro próprio acima.</p>
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Salvar configuração
        </Button>
      </div>
    </form>
  )
}
