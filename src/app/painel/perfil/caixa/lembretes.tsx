"use client"

import { useActionState, useState } from "react"
import { Check, Loader2, Pencil, Plus, Trash2, Undo2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { confirmarEnvio } from "@/components/ui/confirmacao"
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
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { contaDaGaveta, haQuantosDias, type LembreteCaixa } from "@/lib/caixa-lembretes"
import type { EstadoForm } from "@/lib/contas"
import { formatarData, formatarMoeda } from "@/lib/formato"

import { agirNoLembrete, salvarLembrete } from "./lembretes-actions"

/** Quem está com dinheiro: lembrete só do responsável, fora do saldo. */
export function QuemEstaComDinheiro({
  abertos,
  devolvidos,
  saldo,
  hoje,
}: {
  abertos: LembreteCaixa[]
  devolvidos: LembreteCaixa[]
  saldo: number
  hoje: string
}) {
  return (
    <Card id="lembretes" className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="text-base">Quem está com dinheiro</CardTitle>
        <CardDescription>
          Lembrete para quem pegou dinheiro com você. Só você vê, e não muda o saldo nem a prestação de contas.
        </CardDescription>
        <CardAction>
          <JanelaLembrete hoje={hoje} />
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-3">
        {abertos.length === 0 ? (
          <p className="text-muted-foreground text-sm">Ninguém no momento.</p>
        ) : (
          <>
            <ul className="divide-y rounded-lg border">
              {abertos.map((l) => (
                <li key={l.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-3">
                  <Descricao lembrete={l} quando={`${formatarData(l.entregueEm)} · ${haQuantosDias(l.entregueEm, hoje)}`} />
                  <div className="flex flex-wrap items-center gap-1">
                    <BotaoLinha lembrete={l} acao="devolveu" />
                    <JanelaLembrete hoje={hoje} lembrete={l} />
                    <BotaoLinha lembrete={l} acao="excluir" />
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-sm">{contaDaGaveta(abertos, saldo)}</p>
          </>
        )}
        {devolvidos.length > 0 && (
          <details>
            <summary className="text-muted-foreground cursor-pointer text-sm">Ver devolvidos ({devolvidos.length})</summary>
            <ul className="mt-2 divide-y rounded-lg border">
              {devolvidos.map((l) => (
                <li key={l.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-3">
                  <Descricao
                    lembrete={l}
                    quando={`pegou em ${formatarData(l.entregueEm)} · devolveu em ${formatarData(l.devolvidoEm)}`}
                  />
                  <div className="flex flex-wrap items-center gap-1">
                    <BotaoLinha lembrete={l} acao="desfazer" />
                    <BotaoLinha lembrete={l} acao="excluir" />
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  )
}

function Descricao({ lembrete, quando }: { lembrete: LembreteCaixa; quando: string }) {
  return (
    <div className="min-w-0 flex-1 basis-56">
      <p className="text-sm font-medium break-words">
        {lembrete.nome} · <span className="tabular-nums">{formatarMoeda(lembrete.valor)}</span>
      </p>
      <p className="text-muted-foreground mt-0.5 text-xs break-words">
        {quando}
        {lembrete.observacao ? ` · ${lembrete.observacao}` : ""}
      </p>
    </div>
  )
}

const BOTOES = {
  devolveu: { rotulo: "Devolveu", Icone: Check },
  desfazer: { rotulo: "Desfazer", Icone: Undo2 },
  excluir: { rotulo: "Excluir", Icone: Trash2 },
} as const

function BotaoLinha({ lembrete, acao }: { lembrete: LembreteCaixa; acao: keyof typeof BOTOES }) {
  const [estado, formAction, pendente] = useActionState(agirNoLembrete, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
      if (acao === "excluir") {
        confirmarEnvio(e, `Excluir a anotação de ${lembrete.nome} (${formatarMoeda(lembrete.valor)})? Não dá para desfazer.`)
      }
    },
  })
  const { rotulo, Icone } = BOTOES[acao]
  return (
    <form action={formAction} {...envio} className="flex items-center gap-2">
      <input type="hidden" name="id" value={lembrete.id} />
      <input type="hidden" name="acao" value={acao} />
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
      <Button
        type="submit"
        size={acao === "excluir" ? "icon-sm" : "sm"}
        variant={acao === "excluir" ? "ghost" : "outline"}
        disabled={pendente}
        aria-label={`${rotulo}: ${lembrete.nome}`}
      >
        {pendente ? <Loader2 className="animate-spin" /> : <Icone />}
        {acao !== "excluir" && rotulo}
      </Button>
    </form>
  )
}

/** Anotar (sem `lembrete`) ou editar. Fecha quando salva. */
function JanelaLembrete({ hoje, lembrete }: { hoje: string; lembrete?: LembreteCaixa }) {
  const [aberta, setAberta] = useState(false)
  return (
    <Dialog open={aberta} onOpenChange={setAberta}>
      <DialogTrigger asChild>
        {lembrete ? (
          <Button size="icon-sm" variant="ghost" aria-label={`Editar: ${lembrete.nome}`}>
            <Pencil />
          </Button>
        ) : (
          <Button size="sm" variant="outline">
            <Plus />
            Anotar
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{lembrete ? "Editar anotação" : "Anotar quem pegou dinheiro"}</DialogTitle>
          <DialogDescription>
            {lembrete
              ? "Se devolveu só uma parte, deixe aqui o valor que ainda falta."
              : "A pessoa não precisa ter cadastro. O saldo do caixa não muda."}
          </DialogDescription>
        </DialogHeader>
        <FormularioLembrete hoje={hoje} lembrete={lembrete} aoSalvar={() => setAberta(false)} />
      </DialogContent>
    </Dialog>
  )
}

function FormularioLembrete({
  hoje,
  lembrete,
  aoSalvar,
}: {
  hoje: string
  lembrete?: LembreteCaixa
  aoSalvar: () => void
}) {
  const [estado, formAction, pendente] = useActionState(async (anterior: EstadoForm, dados: FormData) => {
    const r = await salvarLembrete(anterior, dados)
    if (!r.erro) aoSalvar()
    return r
  }, {})
  const envio = useEnvioFormulario(formAction, estado)
  const pre = `lembrete-${lembrete?.id ?? "novo"}`
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      {lembrete && <input type="hidden" name="id" value={lembrete.id} />}
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`${pre}-nome`}>Quem pegou *</Label>
        <Input id={`${pre}-nome`} name="nome" required maxLength={120} defaultValue={lembrete?.nome} placeholder="José" autoComplete="off" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${pre}-valor`}>Valor *</Label>
          <Input
            id={`${pre}-valor`}
            name="valor"
            required
            inputMode="decimal"
            defaultValue={lembrete ? lembrete.valor.toFixed(2).replace(".", ",") : undefined}
            placeholder="0,00"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${pre}-data`}>Quando *</Label>
          <Input id={`${pre}-data`} name="entregue_em" type="date" required max={hoje} defaultValue={lembrete?.entregueEm ?? hoje} />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${pre}-obs`}>Observação</Label>
        <Input id={`${pre}-obs`} name="observacao" maxLength={300} defaultValue={lembrete?.observacao ?? undefined} placeholder="Para quê, quando devolve…" />
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Salvar
        </Button>
      </div>
    </form>
  )
}
