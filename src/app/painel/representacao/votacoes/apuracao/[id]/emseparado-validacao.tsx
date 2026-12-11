"use client"

import { NomeFiliado } from "@/components/nome-filiado"
import { useActionState } from "react"
import { Check, Loader2, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { EmSeparadoLinha } from "@/lib/db/votacao-mesarios"
import { formatarCpf } from "@/lib/cpf"

import { validarEmSeparadoAction } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

const ROTULO = {
  pendente: "Pendente",
  deferido: "Deferido",
  indeferido: "Indeferido",
} as const

export function EmSeparadoValidacao({
  assembleiaId,
  registros,
  encerrada,
}: {
  assembleiaId: string
  registros: EmSeparadoLinha[]
  /** Apuração encerrada: decisões travadas e definitivas. */
  encerrada: boolean
}) {
  const [estado, formAction, pendente] = useActionState(
    validarEmSeparadoAction,
    {}
  )
  const envio = useEnvioFormulario(formAction, estado)

  return (
    <div className="grid gap-3">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {encerrada && (
        <Alert variant="info">
          <AlertDescription>
            A apuração está encerrada e o resultado oficial já foi gravado com estas decisões. No
            encerramento, os votos em separado deixaram de estar ligados aos eleitores: as decisões são
            definitivas, mesmo que a apuração seja reaberta.
          </AlertDescription>
        </Alert>
      )}
      {registros.map((s) => (
        <div
          key={s.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
        >
          <div className="min-w-0">
            <p className="font-medium"><NomeFiliado id={s.filiadoId} nome={s.nome} vazio="(sem nome)" /></p>
            <p className="text-muted-foreground text-xs">
              {`código ${s.codigo} · `}
              {s.cpf ? formatarCpf(s.cpf) : "sem CPF"}
              {s.dataNascimento ? ` · nasc. ${s.dataNascimento}` : ""}
              {s.urna ? ` · ${s.urna}` : ""}
              {!s.votou ? " · cadastrado, não chegou a votar" : ""}
              {s.definitivo ? " · decisão definitiva" : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className={
                s.status === "deferido"
                  ? "border-success/40 bg-success/10 text-success-fg"
                  : s.status === "indeferido"
                    ? "border-destructive/40"
                    : "text-muted-foreground"
              }
            >
              {ROTULO[s.status]}
            </Badge>
            <form action={formAction} {...envio} className="flex gap-1">
              <input type="hidden" name="assembleia_id" value={assembleiaId} />
              <input type="hidden" name="em_separado_id" value={s.id} />
              <Button
                type="submit"
                name="status"
                value="deferido"
                size="sm"
                variant="outline"
                disabled={encerrada || s.definitivo || pendente || s.status === "deferido"}
                className="border-success/40 bg-success/10 text-success-fg"
              >
                {pendente ? <Loader2 className="animate-spin" /> : <Check />}
                Deferir
              </Button>
              <Button
                type="submit"
                name="status"
                value="indeferido"
                size="sm"
                variant="outline"
                disabled={encerrada || s.definitivo || pendente || s.status === "indeferido"}
                className="border-destructive/40"
              >
                <X />
                Indeferir
              </Button>
            </form>
          </div>
        </div>
      ))}
    </div>
  )
}
