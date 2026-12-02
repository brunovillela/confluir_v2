"use client"

import { useActionState, useState } from "react"
import { Calculator, Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"
import type { FaixasHE } from "@/lib/faixas-he"
import { hhmm } from "@/lib/horas"
import type { LinhaRecalculo } from "@/lib/db/ponto-recalculo-remessa"

import { aplicarRecalculoRemessaAction } from "./actions"

const h = (v: number) => hhmm(v)

/** Duas linhas (faixa 1 e faixa 2), com a que mudou em destaque. */
function Par({ faixas, a, b, antes }: { faixas: FaixasHE; a: number; b: number; antes?: { a: number; b: number } }) {
  const muda = (x: number, y?: number) => (y !== undefined && x !== y ? "font-semibold" : "")
  return (
    <>
      <span className={`${muda(a, antes?.a)} ${a < 0 ? "text-destructive" : ""}`}>
        {faixas["70"]}: {h(a)}
      </span>
      <br />
      <span className={`${muda(b, antes?.b)} ${b < 0 ? "text-destructive" : ""}`}>
        {faixas["100"]}: {h(b)}
      </span>
    </>
  )
}

export function AplicarRecalculoForm({
  remessaId,
  linhas,
  faixas,
  bloqueada,
}: {
  remessaId: string
  linhas: LinhaRecalculo[]
  faixas: FaixasHE
  bloqueada: boolean
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(aplicarRecalculoRemessaAction, {})
  const aplicaveis = linhas.filter((l) => l.novo && !l.proprio)
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(aplicaveis.filter((l) => l.diferente).map((l) => l.registroId)))
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(
        e,
        `Recalcular ${marcados.size} registro(s) pelas marcações? As horas realizadas gravadas hoje são substituídas pelas da prévia; o antes e o depois ficam no histórico das horas.`
      ),
  })
  const alterna = (id: string) =>
    setMarcados((m) => {
      const n = new Set(m)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <form action={formAction} {...envio} className="grid gap-3">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="remessa_id" value={remessaId} />
      {[...marcados].map((id) => (
        <input key={id} type="hidden" name="registro" value={id} />
      ))}
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="w-8">
                <input
                  type="checkbox"
                  aria-label="Marcar todos"
                  disabled={bloqueada || !aplicaveis.length}
                  checked={aplicaveis.length > 0 && aplicaveis.every((l) => marcados.has(l.registroId))}
                  onChange={(e) => setMarcados(new Set(e.target.checked ? aplicaveis.map((l) => l.registroId) : []))}
                />
              </TableHead>
              <TableHead>Funcionário</TableHead>
              <TableHead className="text-right">Realizadas hoje</TableHead>
              <TableHead className="text-right">Pelas marcações</TableHead>
              <TableHead className="text-right">Saldo hoje</TableHead>
              <TableHead className="text-right">Saldo novo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {linhas.map((l) => {
              const ativa = !!l.novo && !l.proprio && l.diferente
              return (
                <TableRow key={l.registroId} className={ativa ? "" : "text-muted-foreground"}>
                  <TableCell>
                    <input
                      type="checkbox"
                      aria-label={`Recalcular ${l.nome}`}
                      disabled={bloqueada || !l.novo || l.proprio}
                      checked={marcados.has(l.registroId)}
                      onChange={() => alterna(l.registroId)}
                    />
                  </TableCell>
                  <TableCell className="text-sm">
                    <div className="font-medium">{l.nome}</div>
                    {l.jornada && <div className="text-muted-foreground text-xs">{l.jornada}</div>}
                    {l.erro && (
                      <Badge variant="warning" className="mt-1 whitespace-normal">
                        {l.erro}
                      </Badge>
                    )}
                    {l.proprio && <div className="text-xs">É o seu registro: outra pessoa do Pessoal recalcula.</div>}
                    {l.novo && !l.diferente && <div className="text-xs">já está igual</div>}
                    {l.alertas.map((a, i) => (
                      <div key={i} className="text-warning-fg text-xs">
                        {a}
                      </div>
                    ))}
                  </TableCell>
                  <TableCell className="text-right text-sm whitespace-nowrap">
                    <Par faixas={faixas} a={l.atual.r1} b={l.atual.r2} />
                  </TableCell>
                  <TableCell className="text-right text-sm whitespace-nowrap">
                    {l.novo ? <Par faixas={faixas} a={l.novo.r1} b={l.novo.r2} antes={{ a: l.atual.r1, b: l.atual.r2 }} /> : "—"}
                  </TableCell>
                  <TableCell className="text-right text-sm whitespace-nowrap">
                    <Par faixas={faixas} a={l.atual.s1} b={l.atual.s2} />
                  </TableCell>
                  <TableCell className="text-right text-sm whitespace-nowrap">
                    {l.novo ? <Par faixas={faixas} a={l.novo.s1} b={l.novo.s2} antes={{ a: l.atual.s1, b: l.atual.s2 }} /> : "—"}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      {!bloqueada && (
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="cascata" defaultChecked />
            Refazer o saldo das remessas seguintes
          </label>
          <Button type="submit" disabled={pendente || !marcados.size}>
            {pendente ? <Loader2 className="animate-spin" /> : <Calculator />}
            Recalcular {marcados.size} registro(s)
          </Button>
        </div>
      )}
    </form>
  )
}
