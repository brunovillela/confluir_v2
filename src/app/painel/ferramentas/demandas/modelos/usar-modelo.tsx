"use client"

import { useActionState, useState } from "react"
import { LayoutTemplate, Loader2, Save } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { type EstadoForm } from "@/lib/contas"

import {
  aplicarModeloNaDemandaAction,
  aplicarModeloNoProjetoAction,
  salvarComoModeloAction,
} from "./actions"
import { SelectNativo } from "@/components/ui/select-nativo"

type Opcao = { id: string; nome: string }
const DATA = "[color-scheme:light] dark:[color-scheme:dark]"

/**
 * Aplicar um modelo numa demanda ou num projeto que já existe (a demanda nova
 * escolhe o modelo no próprio formulário). A data
 * de referência é o dia a partir do qual os prazos do modelo são contados.
 */
export function UsarModelo({
  modo,
  modelos,
  pessoas = [],
  alvoId,
}: {
  modo: "demanda" | "projeto"
  modelos: Opcao[]
  pessoas?: Opcao[]
  alvoId?: string
}) {
  const [aberto, setAberto] = useState(false)
  const acao = modo === "demanda" ? aplicarModeloNaDemandaAction : aplicarModeloNoProjetoAction
  const [estado, enviar, enviando] = useActionState<EstadoForm, FormData>(acao, {})
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <LayoutTemplate />
          Aplicar modelo
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Aplicar modelo</DialogTitle>
          <DialogDescription>
            {modo === "projeto"
              ? "Cria os marcos e as tarefas do modelo neste projeto, com os prazos contados a partir da data de referência."
              : "Cria as tarefas do modelo com os prazos contados a partir da data de referência (o dia do evento ou da entrega)."}
          </DialogDescription>
        </DialogHeader>
        {modelos.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Nenhum modelo {modo === "projeto" ? "de projeto" : "de demanda"} ainda. Crie em Demandas e tarefas → Modelos e pedidos.
          </p>
        ) : (
          <form action={enviar} className="grid gap-3">
            {modo === "demanda" && <input type="hidden" name="demanda_id" value={alvoId} />}
            {modo === "projeto" && <input type="hidden" name="projeto_id" value={alvoId} />}
            <div className="grid gap-1.5">
              <Label htmlFor={`modelo-${modo}`}>Modelo</Label>
              <SelectNativo id={`modelo-${modo}`} name="modelo_id" required defaultValue="">
                <option value="">Escolha…</option>
                {modelos.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome}
                  </option>
                ))}
              </SelectNativo>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={`referencia-${modo}`}>Data de referência</Label>
                <Input id={`referencia-${modo}`} name="referencia" type="date" required className={DATA} />
              </div>
              {modo !== "projeto" && (
                <div className="grid gap-1.5">
                  <Label htmlFor={`responsavel-${modo}`}>Responsável pelas tarefas</Label>
                  <SelectNativo id={`responsavel-${modo}`} name="responsavel_id" defaultValue="">
                    <option value="">Ninguém por enquanto</option>
                    {pessoas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </SelectNativo>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={enviando}>
                {enviando ? <Loader2 className="animate-spin" /> : <LayoutTemplate />}
                Aplicar
              </Button>
              {estado.erro && <span className="text-destructive text-sm">{estado.erro}</span>}
              {estado.ok && <span className="text-success-fg text-sm">{estado.ok}</span>}
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** "Salvar como modelo": as tarefas da demanda viram um modelo novo. */
export function SalvarComoModelo({ demandaId, nomeSugerido }: { demandaId: string; nomeSugerido: string }) {
  const [estado, enviar, enviando] = useActionState<EstadoForm, FormData>(salvarComoModeloAction, {})
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Save />
          Salvar como modelo
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Salvar como modelo</DialogTitle>
          <DialogDescription>
            As tarefas desta demanda viram um modelo, com o prazo de cada uma contado a partir do prazo da demanda (ou do último prazo
            das tarefas), o checklist e o procedimento.
          </DialogDescription>
        </DialogHeader>
        <form action={enviar} className="grid gap-3">
          <input type="hidden" name="demanda_id" value={demandaId} />
          <div className="grid gap-1.5">
            <Label htmlFor="nome-novo-modelo">Nome do modelo</Label>
            <Input id="nome-novo-modelo" name="nome" required maxLength={120} defaultValue={nomeSugerido} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={enviando}>
              {enviando ? <Loader2 className="animate-spin" /> : <Save />}
              Salvar modelo
            </Button>
            {estado.erro && <span className="text-destructive text-sm">{estado.erro}</span>}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
