"use client"

import { useActionState, useMemo, useState } from "react"
import { Loader2, Save } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { conferirResultadoReuniao } from "@/lib/assembleias-constantes"
import type { ApuracaoPergunta } from "@/lib/db/assembleias"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

import { salvarResultadoReuniaoAction } from "./actions"

/** Só dígitos; vazio continua vazio (conta como zero). */
function soNumero(v: string): string {
  return v.replace(/\D/g, "").slice(0, 7)
}

/**
 * Resultado da Reunião de trabalhadores (19/12/2026): a equipe lança, a partir
 * da ata, quantos estavam presentes e os votos de cada opção. A soma de cada
 * pergunta não passa dos presentes; a diferença aparece como "não votaram".
 * Abstenção que deve constar do resultado oficial precisa ser uma opção da
 * pergunta.
 */
export function ResultadoReuniaoForm({
  assembleiaId,
  perguntas,
  presentesInicial,
  encerrada,
}: {
  assembleiaId: string
  perguntas: ApuracaoPergunta[]
  presentesInicial: number | null
  encerrada: boolean
}) {
  const [estado, acao, salvando] = useActionState(salvarResultadoReuniaoAction, {})
  const envio = useEnvioFormulario(acao, estado, { manter: true })
  const [presentes, setPresentes] = useState(presentesInicial === null ? "" : String(presentesInicial))
  const [votos, setVotos] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      perguntas.flatMap((p) => p.opcoes.map((o) => [o.id, o.votos > 0 ? String(o.votos) : ""]))
    )
  )

  const conferencia = useMemo(
    () =>
      conferirResultadoReuniao({
        presentes: presentes === "" ? null : Number(presentes),
        perguntas: perguntas.map((p) => ({
          id: p.id,
          pergunta: p.pergunta,
          opcoes: p.opcoes.map((o) => ({ votos: Number(votos[o.id] || 0) })),
        })),
      }),
    [presentes, votos, perguntas]
  )

  if (perguntas.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        A rodada ainda não tem perguntas. Cadastre as perguntas e as opções na aba Perguntas da rodada.
      </p>
    )
  }

  return (
    <form action={acao} {...envio} className="grid gap-5">
      <input type="hidden" name="assembleia_id" value={assembleiaId} />
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {estado.ok && !estado.erro && (
        <Alert variant="success">
          <AlertDescription>{estado.ok}</AlertDescription>
        </Alert>
      )}

      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor="reuniao-presentes">Trabalhadores presentes *</Label>
        <Input
          id="reuniao-presentes"
          name="presentes"
          inputMode="numeric"
          value={presentes}
          disabled={encerrada}
          onChange={(e) => setPresentes(soNumero(e.target.value))}
          placeholder="Conforme a ata"
        />
      </div>

      {perguntas.map((p, i) => {
        const soma = p.opcoes.reduce((s, o) => s + Number(votos[o.id] || 0), 0)
        const total = presentes === "" ? null : Number(presentes)
        const passou = total !== null && soma > total
        return (
          <fieldset key={p.id} className="grid gap-2 rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">
              {i + 1}. {p.pergunta ?? "Pergunta"}
            </legend>
            {p.opcoes.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Esta pergunta não tem opções de resposta. Cadastre-as na aba Perguntas da rodada.
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {p.opcoes.map((o) => (
                  <div key={o.id} className="grid gap-1">
                    <Label htmlFor={`opcao-${o.id}`} className="text-xs font-normal">
                      {o.texto ?? "(opção)"}
                    </Label>
                    <Input
                      id={`opcao-${o.id}`}
                      name={`opcao:${o.id}`}
                      inputMode="numeric"
                      value={votos[o.id] ?? ""}
                      disabled={encerrada}
                      onChange={(e) => setVotos((v) => ({ ...v, [o.id]: soNumero(e.target.value) }))}
                      placeholder="0"
                    />
                  </div>
                ))}
              </div>
            )}
            <p className={passou ? "text-destructive text-xs" : "text-muted-foreground text-xs"}>
              Soma: {soma.toLocaleString("pt-BR")}
              {total !== null && (
                <>
                  {" "}
                  de {total.toLocaleString("pt-BR")} presente{total === 1 ? "" : "s"}
                  {passou
                    ? " — passa dos presentes."
                    : soma < total
                      ? ` · ${(total - soma).toLocaleString("pt-BR")} não votaram`
                      : ""}
                </>
              )}
            </p>
          </fieldset>
        )
      })}

      {!encerrada && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={salvando || conferencia.erros.length > 0}>
            {salvando ? <Loader2 className="animate-spin" /> : <Save />}
            Salvar resultado
          </Button>
          {conferencia.erros.length > 0 && (
            <span className="text-muted-foreground text-xs">{conferencia.erros[0]}</span>
          )}
        </div>
      )}
    </form>
  )
}
