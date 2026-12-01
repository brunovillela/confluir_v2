"use client"

import { useActionState, useState } from "react"
import { Check, Loader2, Plus, Save, Trash2, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"
import type { MotivoJustificativa } from "@/lib/ponto-ocorrencias"

import { decidirJustificativaAction, decidirJustificativasEmLoteAction, salvarMotivosAction } from "./actions"

function Retorno({ estado }: { estado: EstadoForm }) {
  if (estado.erro)
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  if (estado.ok) return <p className="text-success-fg text-sm">{estado.ok}</p>
  return null
}

/**
 * Aprovar ou recusar uma justificativa (a recusa pede a observação). Na
 * aprovação, o tratamento do dia (Onda C): corrigir os horários — já vêm os
 * propostos pelo funcionário —, abonar o dia sem batidas ou não mexer.
 */
export function DecidirJustificativaForm({
  id,
  marcacoesAtuais,
  propostas,
  podeAbonar,
  abonarPadrao,
}: {
  id: string
  marcacoesAtuais: string[]
  propostas: string[] | null
  /** Dia sem batidas: dá para abonar. */
  podeAbonar: boolean
  /** O motivo abona (atestado, consulta). */
  abonarPadrao: boolean
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(decidirJustificativaAction, {})
  const inicial = propostas?.length ? "corrigir" : podeAbonar && abonarPadrao ? "abonar" : "nada"
  const [tratar, setTratar] = useState<"nada" | "corrigir" | "abonar">(inicial)
  if (estado.ok) return <Retorno estado={estado} />
  return (
    <form action={formAction} className="grid gap-2">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={id} />
      <fieldset className="grid gap-1 rounded-md border p-2 text-sm">
        <legend className="px-1 text-xs font-medium">Ao aprovar</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="tratar" value="nada" checked={tratar === "nada"} onChange={() => setTratar("nada")} />
          Não mexer no dia (só registrar a justificativa)
        </label>
        <label className="flex flex-wrap items-center gap-2">
          <input type="radio" name="tratar" value="corrigir" checked={tratar === "corrigir"} onChange={() => setTratar("corrigir")} />
          Corrigir as marcações para
          <Input
            name="marcacoes"
            defaultValue={propostas?.join(" ") ?? marcacoesAtuais.join(" ")}
            className="h-8 w-64 text-sm"
            disabled={tratar !== "corrigir"}
            aria-label="Horários corretos do dia"
          />
        </label>
        {podeAbonar && (
          <label className="flex items-center gap-2">
            <input type="radio" name="tratar" value="abonar" checked={tratar === "abonar"} onChange={() => setTratar("abonar")} />
            Abonar o dia (a ausência não conta)
          </label>
        )}
        {tratar !== "nada" && (
          <label className="text-muted-foreground flex items-center gap-2 text-xs">
            <input type="checkbox" name="recalcular" defaultChecked />
            Recalcular as horas do mês (e o saldo das remessas seguintes)
          </label>
        )}
        <span className="text-muted-foreground text-xs">
          Hoje constam: {marcacoesAtuais.length ? marcacoesAtuais.join(" ") : "nenhuma marcação"}. A marcação original fica no histórico de
          ajustes. Recusar não apaga hora trabalhada (é devida mesmo sem autorização): fica registrado.
        </span>
      </fieldset>
      <Input name="obs" placeholder="Observação (obrigatória para recusar)" className="h-8 text-sm" maxLength={500} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decisao" value="aprovar" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Aprovar
        </Button>
        <Button type="submit" name="decisao" value="recusar" size="sm" variant="outline" disabled={pendente}>
          <X />
          Recusar
        </Button>
      </div>
    </form>
  )
}

type Linha = { chave: string; rotulo: string; anexo: boolean; saude: boolean; texto: boolean; abona: boolean; ativo: boolean }

/** O catálogo de motivos da entidade. */
export function MotivosForm({ motivos }: { motivos: MotivoJustificativa[] }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(salvarMotivosAction, {})
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    motivos.map((m) => ({ chave: m.chave, rotulo: m.rotulo, anexo: m.anexo, saude: m.saude === true, texto: m.texto === true, abona: m.abona === true, ativo: m.ativo }))
  )
  const muda = (i: number, p: Partial<Linha>) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)))
  return (
    <form action={formAction} className="grid gap-3">
      <Retorno estado={estado} />
      <input type="hidden" name="motivos" value={JSON.stringify(linhas)} />
      <div className="grid gap-2">
        {linhas.map((l, i) => (
          <div key={i} className="flex flex-wrap items-center gap-3 text-sm">
            <Input aria-label="Motivo" value={l.rotulo} onChange={(e) => muda(i, { rotulo: e.target.value })} className="min-w-56 flex-1" />
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={l.anexo} onChange={(e) => muda(i, { anexo: e.target.checked })} />
              pede comprovante
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={l.saude} onChange={(e) => muda(i, { saude: e.target.checked })} />
              saúde
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={l.texto} onChange={(e) => muda(i, { texto: e.target.checked })} />
              pede explicação
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={l.abona} onChange={(e) => muda(i, { abona: e.target.checked })} />
              abona a falta
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={l.ativo} onChange={(e) => muda(i, { ativo: e.target.checked })} />
              ativo
            </label>
            {l.chave !== "outro" && (
              <Button type="button" variant="ghost" size="icon" aria-label="Remover motivo" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            )}
          </div>
        ))}
      </div>
      <p className="text-muted-foreground text-xs">
        &quot;Saúde&quot;: o comprovante só a gestão do Pessoal abre; o coordenador vê apenas o motivo. &quot;Abona a falta&quot;: aprovada, a
        decisão já vem sugerindo abonar o dia sem batidas. Desativar esconde o motivo dos novos envios sem apagar as justificativas antigas.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setLinhas((ls) => [...ls, { chave: "", rotulo: "", anexo: false, saude: false, texto: false, abona: false, ativo: true }])}>
          <Plus />
          Motivo
        </Button>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar motivos
        </Button>
      </div>
    </form>
  )
}

export type ItemDoLote = { id: string; nome: string; rotulo: string; motivo: string; texto: string | null; itens: string[]; foraDoPrazo: boolean }

/**
 * Decidir várias justificativas de uma vez (30/11/2026), sem mexer nos dias.
 * As que trazem horários propostos ou pedem abono ficam de fora: são
 * decididas uma a uma, abaixo, com o tratamento do dia.
 */
export function DecidirEmLoteForm({ itens, deFora }: { itens: ItemDoLote[]; deFora: number }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(decidirJustificativasEmLoteAction, {})
  // Reinicia o formulário só no sucesso (no erro, o React 19 desmarcaria as caixas na tela).
  const envio = useEnvioFormulario(formAction, estado)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [visto, setVisto] = useState(estado)
  if (estado !== visto) {
    setVisto(estado)
    if (estado.ok) setMarcados(new Set())
  }
  const alternar = (id: string) =>
    setMarcados((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  // Depois de decidir, as decididas saem da lista: só contam as que ainda estão nela.
  const naLista = new Set(itens.map((i) => i.id))
  const qtd = [...marcados].filter((id) => naLista.has(id)).length
  const todos = qtd === itens.length
  return (
    <form action={formAction} {...envio} className="grid gap-3 rounded-lg border p-4">
      <Retorno estado={estado} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          Decidir várias de uma vez
          {deFora > 0 && (
            <span className="text-muted-foreground font-normal"> · {deFora} com horários propostos ou abono ficam para decidir uma a uma, abaixo</span>
          )}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => setMarcados(todos ? new Set() : new Set(itens.map((i) => i.id)))}>
          {todos ? "Desmarcar todas" : "Marcar todas"}
        </Button>
      </div>
      <ul className="grid max-h-96 gap-1 overflow-y-auto pr-1">
        {itens.map((i) => (
          <li key={i.id}>
            <label className="hover:bg-muted/50 flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-sm">
              <input type="checkbox" name="ids" value={i.id} checked={marcados.has(i.id)} onChange={() => alternar(i.id)} className="mt-1" />
              <span>
                <span className="font-medium">{i.nome}</span> · {i.rotulo}
                {i.foraDoPrazo && <span className="text-warning-fg text-xs"> · fora do prazo</span>}
                <span className="block">
                  {i.motivo}
                  {i.texto ? ` — ${i.texto}` : ""}
                </span>
                <span className="text-muted-foreground block text-xs">{i.itens.join("; ")}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <Input name="obs" placeholder="Observação (obrigatória para recusar; vai a todas as marcadas)" className="h-8 text-sm" maxLength={500} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decisao" value="aprovar" size="sm" disabled={pendente || qtd === 0}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Aprovar {qtd || ""}
        </Button>
        <Button type="submit" name="decisao" value="recusar" size="sm" variant="outline" disabled={pendente || qtd === 0}>
          <X />
          Recusar {qtd || ""}
        </Button>
      </div>
    </form>
  )
}
