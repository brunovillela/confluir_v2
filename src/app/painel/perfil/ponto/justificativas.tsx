"use client"

import { useActionState, useState } from "react"
import { Loader2, Send } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"
import type { MotivoJustificativa } from "@/lib/ponto-ocorrencias"

import { enviarJustificativaAction, enviarJustificativasEmLoteAction } from "./justificativas-actions"

/**
 * Formulário da justificativa de um dia do ponto (Onda B — 29/11/2026): o
 * motivo do catálogo da entidade, a explicação e o comprovante.
 */
export function JustificarDiaForm({
  data,
  motivos,
  inicial,
  marcacoesAtuais,
}: {
  data: string
  motivos: MotivoJustificativa[]
  inicial?: { motivo: string; texto: string | null; temAnexo: boolean; propostas?: string[] | null }
  /** As marcações do dia como constam hoje (Onda C: o funcionário pode propor as certas). */
  marcacoesAtuais: string[]
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(enviarJustificativaAction, {})
  const ativos = motivos.filter((m) => m.ativo)
  const [motivo, setMotivo] = useState(inicial?.motivo && ativos.some((m) => m.chave === inicial.motivo) ? inicial.motivo : "")
  const escolhido = ativos.find((m) => m.chave === motivo)
  if (estado.ok) return <p className="text-success-fg text-sm">{estado.ok}</p>
  return (
    <form action={formAction} className="grid gap-3">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="data" value={data} />
      <div className="grid gap-1.5">
        <Label htmlFor={`mot-${data}`}>Motivo</Label>
        <SelectNativo id={`mot-${data}`} name="motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} required>
          <option value="">Escolha…</option>
          {ativos.map((m) => (
            <option key={m.chave} value={m.chave}>
              {m.rotulo}
            </option>
          ))}
        </SelectNativo>
        {/* Compensação do banco (19/12/2026): aqui ela chega depois do dia. */}
        {motivo === "compensacao" && (
          <span className="text-warning-fg text-xs">
            Sem pedido de compensação autorizado antes, a justificativa vai com o alerta de &quot;informada depois da compensação&quot;. Da próxima
            vez, peça antes em Compensação do banco de horas, nesta página.
          </span>
        )}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`txt-${data}`}>O que aconteceu{escolhido?.texto ? "" : " (opcional)"}</Label>
        <Textarea id={`txt-${data}`} name="texto" rows={2} maxLength={1000} defaultValue={inicial?.texto ?? ""} required={Boolean(escolhido?.texto)} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`hor-${data}`}>Horários certos do dia (se a marcação estiver errada ou faltando)</Label>
        <Input
          id={`hor-${data}`}
          name="marcacoes"
          defaultValue={inicial?.propostas?.join(" ") ?? ""}
          placeholder={marcacoesAtuais.length ? marcacoesAtuais.join(" ") : "08:00 12:00 13:00 17:00"}
          inputMode="numeric"
        />
        <span className="text-muted-foreground text-xs">
          Hoje constam: {marcacoesAtuais.length ? marcacoesAtuais.join(" ") : "nenhuma marcação"}. Informe todas as do dia, em pares
          (entrada e saída). Quem decide pode aplicar a correção; a marcação original fica registrada.
        </span>
      </div>
      {(escolhido?.anexo || inicial?.temAnexo) && (
        <div className="grid gap-1.5">
          <Label htmlFor={`anx-${data}`}>Comprovante (PDF ou foto){escolhido?.anexo ? "" : " (opcional)"}</Label>
          <input id={`anx-${data}`} type="file" name="anexo" accept="application/pdf,image/jpeg,image/png,image/webp" className="text-sm" />
          {inicial?.temAnexo && <span className="text-muted-foreground text-xs">Já há um comprovante enviado; mande outro só para trocar.</span>}
          {escolhido?.saude && (
            <span className="text-muted-foreground text-xs">Comprovante de saúde: só o Pessoal abre; o coordenador vê apenas o motivo.</span>
          )}
        </div>
      )}
      <div>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Enviar justificativa
        </Button>
      </div>
    </form>
  )
}

export type DiaDoLote = { data: string; rotulo: string; itens: string[]; recusada: boolean; prazo: string; vencida: boolean }

/**
 * Justificar vários dias de uma vez (30/11/2026): marca os dias, escolhe um
 * motivo e explica uma vez (ex.: "Hora extra pedida pela chefia" em 8 dias;
 * um atestado de 3 dias). Horários certos de um dia: no formulário do dia.
 */
export function JustificarVariosDiasForm({ dias, motivos }: { dias: DiaDoLote[]; motivos: MotivoJustificativa[] }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(enviarJustificativasEmLoteAction, {})
  // Reinicia o formulário só no sucesso (no erro, o React 19 desmarcaria as caixas na tela).
  const envio = useEnvioFormulario(formAction, estado)
  const ativos = motivos.filter((m) => m.ativo)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [motivo, setMotivo] = useState("")
  const [visto, setVisto] = useState(estado)
  if (estado !== visto) {
    setVisto(estado)
    if (estado.ok) {
      setMarcados(new Set())
      setMotivo("")
    }
  }
  const escolhido = ativos.find((m) => m.chave === motivo)
  const alternar = (d: string) =>
    setMarcados((s) => {
      const n = new Set(s)
      if (n.has(d)) n.delete(d)
      else n.add(d)
      return n
    })
  // Depois de enviar, os dias enviados saem da lista: só contam os que ainda estão nela.
  const naLista = new Set(dias.map((d) => d.data))
  const qtd = [...marcados].filter((d) => naLista.has(d)).length
  const todos = qtd === dias.length
  return (
    <form action={formAction} {...envio} className="grid gap-3 rounded-lg border p-3">
      {estado.ok && <p className="text-success-fg text-sm">{estado.ok}</p>}
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Marque os dias com o mesmo motivo</span>
        <Button type="button" variant="ghost" size="sm" onClick={() => setMarcados(todos ? new Set() : new Set(dias.map((d) => d.data)))}>
          {todos ? "Desmarcar todos" : "Marcar todos"}
        </Button>
      </div>
      <ul className="grid max-h-80 gap-1 overflow-y-auto pr-1">
        {dias.map((d) => (
          <li key={d.data}>
            <label className="hover:bg-muted/50 flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-sm">
              <input type="checkbox" name="datas" value={d.data} checked={marcados.has(d.data)} onChange={() => alternar(d.data)} className="mt-1" />
              <span>
                <span className="font-medium">{d.rotulo}</span>
                {d.recusada && <span className="text-warning-fg text-xs"> · recusada, justificar de novo</span>}
                <span className={`text-xs ${d.vencida ? "text-destructive" : "text-muted-foreground"}`}>
                  {" "}
                  · {d.vencida ? "prazo vencido em" : "até"} {d.prazo.split("-").reverse().join("/")}
                </span>
                <span className="text-muted-foreground block text-xs">{d.itens.join("; ")}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="grid gap-1.5">
        <Label htmlFor="mot-lote">Motivo</Label>
        <SelectNativo id="mot-lote" name="motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} required>
          <option value="">Escolha…</option>
          {ativos.map((m) => (
            <option key={m.chave} value={m.chave}>
              {m.rotulo}
            </option>
          ))}
        </SelectNativo>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="txt-lote">O que aconteceu{escolhido?.texto ? "" : " (opcional)"}</Label>
        <Textarea id="txt-lote" name="texto" rows={2} maxLength={1000} required={Boolean(escolhido?.texto)} />
      </div>
      {escolhido?.anexo && (
        <div className="grid gap-1.5">
          <Label htmlFor="anx-lote">Comprovante (PDF ou foto): um arquivo vale para todos os dias marcados</Label>
          <input id="anx-lote" type="file" name="anexo" accept="application/pdf,image/jpeg,image/png,image/webp" className="text-sm" />
          {escolhido.saude && <span className="text-muted-foreground text-xs">Comprovante de saúde: só o Pessoal abre; o coordenador vê apenas o motivo.</span>}
        </div>
      )}
      <div>
        <Button type="submit" size="sm" disabled={pendente || qtd === 0}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Justificar {qtd || ""} dia(s)
        </Button>
      </div>
    </form>
  )
}
