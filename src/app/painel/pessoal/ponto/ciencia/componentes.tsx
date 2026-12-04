"use client"

import Link from "next/link"
import { useActionState } from "react"
import { Check, Loader2, MessageSquareReply, RotateCcw } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { type EstadoForm } from "@/lib/contas"

import { pedirNovaCienciaAction, responderContestacaoAction } from "./actions"

export type ContestacaoTela = {
  cienciaId: string
  remessaId: string | null
  remessaNome: string
  registroId: string
  nome: string
  funcionarioId: string
  motivo: string
  respondidoEm: string
  espelhoMudou: boolean
}

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })

export function ContestacaoCartao({ c, mostrarRemessa }: { c: ContestacaoTela; mostrarRemessa?: boolean }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(responderContestacaoAction, {})
  if (estado.ok)
    return (
      <Alert className="border-success/40 text-success-fg">
        <AlertDescription>
          {c.nome}: {estado.ok}
        </AlertDescription>
      </Alert>
    )
  return (
    <div className="grid gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="font-medium">{c.nome}</span>
          {mostrarRemessa && <span className="text-muted-foreground text-sm"> · {c.remessaNome}</span>}
        </div>
        <span className="text-muted-foreground text-xs">contestou em {dataHora(c.respondidoEm)}</span>
      </div>
      <blockquote className="border-l-2 pl-3 text-sm whitespace-pre-wrap">{c.motivo}</blockquote>
      {c.espelhoMudou && <p className="text-muted-foreground text-xs">O espelho já mudou depois da contestação: ao responder, ele volta para nova ciência.</p>}
      <Link href={`/painel/pessoal/ponto/funcionario/${c.funcionarioId}/${c.registroId}`} className="text-xs underline underline-offset-4">
        Abrir o espelho (marcações dia a dia) para conferir ou corrigir
      </Link>
      <form action={formAction} className="grid gap-2">
        {estado.erro && (
          <Alert variant="destructive">
            <AlertDescription>{estado.erro}</AlertDescription>
          </Alert>
        )}
        <input type="hidden" name="ciencia_id" value={c.cienciaId} />
        <input type="hidden" name="remessa_id" value={c.remessaId ?? ""} />
        <Textarea name="resposta" required minLength={3} maxLength={2000} rows={2} placeholder="Resposta ao funcionário (ele recebe no sino e no Meu perfil)" aria-label={`Resposta a ${c.nome}`} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="decisao" value="aceita" size="sm" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <Check />}
            Aceitar (vou corrigir o espelho)
          </Button>
          <Button type="submit" name="decisao" value="mantida" size="sm" variant="outline" disabled={pendente}>
            <MessageSquareReply />
            Manter o espelho
          </Button>
        </div>
      </form>
    </div>
  )
}

/**
 * Contestação aceita e corrigida fora do espelho (horas pagas, ausência): o
 * espelho não muda, então a ciência não volta sozinha. Onda 3, 04/12/2026.
 */
export function PedirNovaCienciaBotao({ cienciaId, remessaId }: { cienciaId: string; remessaId: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(pedirNovaCienciaAction, {})
  if (estado.ok) return <p className="text-success-fg mt-1 text-xs">{estado.ok}</p>
  return (
    <form action={formAction} className="mt-1 grid gap-1">
      <input type="hidden" name="ciencia_id" value={cienciaId} />
      <input type="hidden" name="remessa_id" value={remessaId} />
      <Button type="submit" size="sm" variant="outline" className="h-7 w-fit" disabled={pendente} title="Corrigido fora do espelho (horas, ausência): o funcionário confere e responde de novo">
        {pendente ? <Loader2 className="animate-spin" /> : <RotateCcw />}
        Corrigido: pedir nova ciência
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}
