"use client"

import { useState } from "react"
import Link from "next/link"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Switch } from "@/components/ui/switch"
import { type OpcaoPessoa } from "@/lib/db/nucleo"
import { prazoDoItem, rotuloDias } from "@/lib/ferramentas-regras"
import { formatarData } from "@/lib/formato"

export type ModeloParaDemanda = { id: string; nome: string; tarefas: { id: string; titulo: string; dias: number }[] }

/**
 * Nova demanda › "Criar a partir de um modelo": a chave abre a escolha do
 * modelo e mostra as tarefas que ele vai criar, com o prazo de cada uma.
 */
export function PartirDeModelo({ modelos, pessoas }: { modelos: ModeloParaDemanda[]; pessoas: OpcaoPessoa[] }) {
  const [ligado, setLigado] = useState(false)
  const [modeloId, setModeloId] = useState("")
  const [referencia, setReferencia] = useState("")
  const modelo = modelos.find((m) => m.id === modeloId)
  const comData = /^\d{4}-\d{2}-\d{2}$/.test(referencia)
  const tarefas = [...(modelo?.tarefas ?? [])].sort((a, b) => a.dias - b.dias)

  return (
    <div className="bg-muted/40 grid content-start gap-4 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Label htmlFor="usar-modelo">Criar a partir de um modelo</Label>
          <p className="text-muted-foreground mt-1 text-xs">
            {modelos.length === 0 ? (
              <>
                Nenhum modelo de demanda ainda. Crie em{" "}
                <Link href="/painel/ferramentas/demandas/modelos" className="underline underline-offset-2">
                  Modelos e pedidos
                </Link>
                .
              </>
            ) : (
              "A demanda já nasce com as tarefas do modelo escolhido."
            )}
          </p>
        </div>
        <Switch id="usar-modelo" checked={ligado} onCheckedChange={setLigado} disabled={modelos.length === 0} />
      </div>

      {ligado && (
        <>
          <input type="hidden" name="usar_modelo" value="1" />
          <div className="grid gap-1.5">
            <Label htmlFor="modelo_id">Modelo *</Label>
            <SelectNativo id="modelo_id" name="modelo_id" required value={modeloId} onChange={(e) => setModeloId(e.target.value)}>
              <option value="">Escolha…</option>
              {modelos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </SelectNativo>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="referencia">Data de referência *</Label>
            <Input
              id="referencia"
              name="referencia"
              type="date"
              required
              value={referencia}
              onChange={(e) => setReferencia(e.target.value)}
              className="[color-scheme:light] dark:[color-scheme:dark]"
            />
            <span className="text-muted-foreground text-xs">
              O dia do evento ou da entrega: os prazos das tarefas contam a partir dele. Sem Prazo preenchido, vale também como prazo da demanda.
            </span>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="responsavel_tarefas">Responsável pelas tarefas</Label>
            <SelectNativo id="responsavel_tarefas" name="responsavel_tarefas" defaultValue="">
              <option value="">Ninguém por enquanto</option>
              {pessoas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </SelectNativo>
          </div>
          {modelo && (
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">
                Tarefas do modelo <span className="text-muted-foreground font-normal">({tarefas.length})</span>
              </p>
              {tarefas.length === 0 ? (
                <p className="text-muted-foreground text-xs">Este modelo ainda não tem tarefas.</p>
              ) : (
                <ul className="grid max-h-64 divide-y overflow-y-auto text-sm">
                  {tarefas.map((t) => (
                    <li key={t.id} className="flex items-baseline justify-between gap-3 py-1.5">
                      <span className="min-w-0">{t.titulo}</span>
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                        {comData ? formatarData(prazoDoItem(referencia, t.dias)) : rotuloDias(t.dias)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
