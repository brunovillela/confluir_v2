"use client"

import { useActionState, useState } from "react"
import { Loader2, Send } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { type EstadoForm } from "@/lib/contas"
import type { MotivoJustificativa } from "@/lib/ponto-ocorrencias"

import { enviarJustificativaAction } from "./justificativas-actions"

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
