"use client"

import { useActionState, useState } from "react"
import Link from "next/link"
import { Loader2, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LiberarEmCampo } from "@/components/liberar-em-campo"

import {
  atualizarRemessaPonto,
  criarRemessaPonto,
  excluirRemessaPonto,
} from "./actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

const SELECT =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
]

export type RemessaPontoFormDados = {
  id: string
  mes_referencia_os: string | null
  ano_referencia_os: string | null
  finalizada: boolean | null
  liberar_em?: string | null
  liberada_automaticamente_em?: string | null
  itens: number
}

export function RemessaPontoForm({
  remessa,
  aConferir,
  pendenciasFechamento = [],
}: {
  remessa?: RemessaPontoFormDados
  /** Fila "Dias para conferir" da remessa aberta: avisa antes de finalizar. */
  aConferir?: { dias: number; incompletos: number }
  /** O que falta no fechamento (ciência, contestações, justificativas — Onda 4): avisa antes de finalizar. */
  pendenciasFechamento?: string[]
}) {
  const [finalizada, setFinalizada] = useState(remessa?.finalizada === true)
  const reabrindo = remessa?.finalizada === true && !finalizada
  const [estado, formAction, pendente] = useActionState(
    remessa ? atualizarRemessaPonto : criarRemessaPonto,
    {}
  )
  const envio = useEnvioFormulario(formAction, estado, {
    // Finalizar com dias por conferir: depois, as horas só mudam reabrindo a remessa.
    antes: (e) => {
      const finalizando = remessa?.finalizada !== true && new FormData(e.currentTarget).get("finalizada") === "on"
      if (!finalizando) return
      const faltas = [
        ...(aConferir?.dias
          ? [
              `${aConferir.dias} dia(s) com alerta nas marcações sem ajuste nem conferência` +
                (aConferir.incompletos ? ` (${aConferir.incompletos} com marcação incompleta)` : ""),
            ]
          : []),
        ...pendenciasFechamento,
      ]
      if (!faltas.length) return
      confirmarEnvio(e, {
        titulo: "Finalizar com pendências?",
        descricao: `Ainda falta: ${faltas.join("; ")}. Depois de finalizada, as horas só mudam reabrindo a remessa (com o motivo registrado). O que estava pendente fica no histórico do fechamento.`,
        confirmar: "Finalizar mesmo assim",
        cancelar: "Voltar",
      })
    },
  })
  const [estadoExcluir, excluirAction, excluindo] = useActionState(
    excluirRemessaPonto,
    {}
  )
  const { ref: refExcluir, onSubmit: enviarExcluir } = useEnvioFormulario(excluirAction, estadoExcluir)

  const erro = estado.erro ?? estadoExcluir.erro
  const voltar = remessa
    ? `/painel/pessoal/ponto/${remessa.id}`
    : "/painel/pessoal/ponto"

  return (
    <div className="grid gap-4">
      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      <form action={formAction} {...envio} className="grid gap-4">
        {remessa && <input type="hidden" name="id" value={remessa.id} />}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dados da remessa</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="mes_referencia_os">Mês de referência *</Label>
              <select
                id="mes_referencia_os"
                name="mes_referencia_os"
                required
                defaultValue={remessa?.mes_referencia_os ?? ""}
                className={SELECT}
              >
                <option value="" disabled>
                  Escolha o mês
                </option>
                {MESES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ano_referencia_os">Ano de referência *</Label>
              <Input
                id="ano_referencia_os"
                name="ano_referencia_os"
                inputMode="numeric"
                maxLength={4}
                placeholder="AAAA"
                defaultValue={remessa?.ano_referencia_os ?? ""}
                required
              />
            </div>
            <LiberarEmCampo remessa={remessa} itens="registros de ponto" />
            <div className="grid content-end pb-1">
              <label className="text-muted-foreground flex items-center gap-2 text-sm">
                <Checkbox name="finalizada" checked={finalizada} onCheckedChange={(v) => setFinalizada(v === true)} />
                Remessa finalizada
              </label>
            </div>
            {reabrindo && (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="motivo_reabertura">Motivo da reabertura *</Label>
                <Input
                  id="motivo_reabertura"
                  name="motivo_reabertura"
                  required
                  minLength={5}
                  maxLength={500}
                  placeholder="Ex.: contestação aceita do espelho da Ana (dia 12)"
                />
                <span className="text-muted-foreground text-xs">Fica registrado no histórico do fechamento, com quem reabriu e quando.</span>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" asChild>
            <Link href={voltar}>Cancelar</Link>
          </Button>
          <Button type="submit" disabled={pendente}>
            {pendente && <Loader2 className="animate-spin" />}
            {remessa ? "Salvar alterações" : "Criar remessa"}
          </Button>
        </div>
      </form>

      {remessa && (
        <form
          action={excluirAction}
          ref={refExcluir}
          onSubmit={(e) => {
            confirmarEnvio(
              e,
              remessa.itens > 0
                ? {
                    titulo: "Excluir a remessa inteira?",
                    descricao: `Saem junto: ${remessa.itens} registro(s) de ponto, os PDFs dos espelhos e a resenha da IA desta remessa. Os registros liberados somem do Meu perfil dos funcionários. Não dá para desfazer.`,
                    confirmar: "Excluir remessa e registros",
                    destrutivo: true,
                  }
                : "Excluir esta remessa?"
            )
            enviarExcluir(e)
          }}
          className="flex justify-end border-t pt-4"
        >
          <input type="hidden" name="id" value={remessa.id} />
          {remessa.itens > 0 && <input type="hidden" name="com_registros" value="1" />}
          <Button
            type="submit"
            variant="ghost"
            disabled={excluindo}
            className="text-destructive hover:text-destructive"
          >
            {excluindo ? <Loader2 className="animate-spin" /> : <Trash2 />}
            {remessa.itens > 0 ? `Excluir remessa e ${remessa.itens} registro(s)` : "Excluir remessa"}
          </Button>
        </form>
      )}
    </div>
  )
}
