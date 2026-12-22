"use client"

import { useActionState, useEffect, useState, useTransition } from "react"
import { Check, CircleAlert, HandCoins, Link2, Loader2, Search, Undo2, X } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import type { OcorrenciaCaixa } from "@/lib/db/caixa"
import type { OrdemVinculavel } from "@/lib/db/caixa-vincular"
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { cn } from "@/lib/utils"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import {
  buscarOrdensCaixa,
  confirmarAporte,
  desfazerPrestacao,
  prestarContas,
  recusarAporte,
  relatarPerda,
  vincularOrdemCaixa,
} from "./actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { Textarea } from "@/components/ui/textarea"

export function ConfirmarAporte({
  movimentacaoId,
  valor,
}: {
  movimentacaoId: string
  valor: string
}) {
  const [estado, formAction, pendente] = useActionState(confirmarAporte, {})
  const envio3 = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
        confirmarEnvio(e, `Confirmar que você recebeu ${valor} em espécie? A verba fica liberada e a conta abre.`)
      },
  })
  // A recusa fica fora do <form>: o submit do diálogo (portal) borbulharia
  // pela árvore React até o onSubmit da confirmação.
  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        action={formAction} {...envio3}
        className="flex flex-wrap items-center gap-2"
      >
        <input type="hidden" name="movimentacao_id" value={movimentacaoId} />
        {estado.erro && (
          <span className="text-destructive text-xs">{estado.erro}</span>
        )}
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Confirmar recebimento de {valor}
        </Button>
      </form>
      <RecusarAporte movimentacaoId={movimentacaoId} valor={valor} />
    </div>
  )
}

/** Recusa o aporte com motivo — o Financeiro (quem lançou) é avisado. */
function RecusarAporte({ movimentacaoId, valor }: { movimentacaoId: string; valor: string }) {
  const [estado, formAction, pendente] = useActionState(recusarAporte, {})
  const envio1 = useEnvioFormulario(formAction, estado)
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="text-destructive">
          <X />
          Recusar
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Recusar o aporte de {valor}</DialogTitle>
          <DialogDescription>
            O aporte fica fora do saldo e quem o lançou é avisado com o seu motivo.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} {...envio1} className="grid gap-3">
          <input type="hidden" name="movimentacao_id" value={movimentacaoId} />
          {estado.erro && (
            <Alert variant="destructive">
              <AlertDescription>{estado.erro}</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor={`motivo-recusa-${movimentacaoId}`}>Motivo *</Label>
            <Textarea
              id={`motivo-recusa-${movimentacaoId}`}
              name="motivo"
              required
              minLength={5}
              rows={3}

              placeholder="Não recebi o dinheiro, valor diferente do combinado…"
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm" variant="destructive" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <X />}
              Recusar aporte
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * `bloqueio`: despesas sem reconhecimento resolvido — a prestação espera.
 * `comOutros`: lembrete de quem está com dinheiro (só avisa).
 */
export function PrestarContas({
  bloqueio = null,
  comOutros = null,
}: {
  bloqueio?: string | null
  comOutros?: string | null
}) {
  const [estado, formAction, pendente] = useActionState(prestarContas, {})
  const envio4 = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
        confirmarEnvio(e, "Prestar contas agora? A conta fica travada para novas compras até a decisão do Financeiro.")
      },
  })
  return (
    <form
      action={formAction} {...envio4}
      className="grid gap-3"
    >
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {bloqueio && !estado.erro && (
        <Alert variant="warning">
          <AlertDescription>{bloqueio}</AlertDescription>
        </Alert>
      )}
      {comOutros && (
        <Alert variant="info">
          <AlertDescription>Pelas suas anotações, há dinheiro com outras pessoas: {comOutros}.</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <div className="grid gap-1.5">
          <Label htmlFor="saldo_declarado">Dinheiro em mãos *</Label>
          <Input
            id="saldo_declarado"
            name="saldo_declarado"
            required
            inputMode="decimal"
            placeholder="0,00"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="observacao-prestacao">Observações</Label>
          <Input
            id="observacao-prestacao"
            name="observacao"
            placeholder="Notas fiscais entregues ao financeiro…"
          />
          <p className="text-muted-foreground text-xs">
            Obrigatória se o dinheiro contado for diferente do saldo.
          </p>
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pendente || Boolean(bloqueio)}>
          {pendente ? <Loader2 className="animate-spin" /> : <HandCoins />}
          Prestar contas
        </Button>
      </div>
    </form>
  )
}

/** Desfaz o envio da prestação enquanto ela aguarda o gestor dos caixas. */
export function DesfazerPrestacao({ prestacaoId }: { prestacaoId: string }) {
  const [estado, formAction, pendente] = useActionState(desfazerPrestacao, {})
  const envio5 = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
        confirmarEnvio(e, "Desfazer o envio da prestação de contas? Ela sai da fila do gestor e a conta volta a abrir para compras.")
      },
  })
  return (
    <form
      action={formAction} {...envio5}
      className="flex flex-wrap items-center gap-2"
    >
      <input type="hidden" name="prestacao_id" value={prestacaoId} />
      {estado.erro && (
        <span className="text-destructive text-xs">{estado.erro}</span>
      )}
      <Button type="submit" size="sm" variant="outline" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Undo2 />}
        Desfazer envio
      </Button>
    </form>
  )
}

export function RelatarPerda() {
  const [estado, formAction, pendente] = useActionState(relatarPerda, {})
  const envio2 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio2} className="grid gap-3">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="descricao-perda">O que aconteceu *</Label>
        <Textarea
          id="descricao-perda"
          name="descricao"
          required
          rows={3}

          placeholder="Descreva a perda, extravio ou diferença encontrada…"
        />
      </div>
      <div className="grid gap-1.5 sm:max-w-48">
        <Label htmlFor="valor-perda">Valor envolvido</Label>
        <Input
          id="valor-perda"
          name="valor"
          inputMode="decimal"
          placeholder="0,00"
        />
      </div>
      <p className="text-muted-foreground text-xs">
        O relato abre uma ocorrência para investigação do Financeiro — o
        saldo só é ajustado depois da apuração.
      </p>
      <div className="flex justify-end">
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <CircleAlert />}
          Relatar problema
        </Button>
      </div>
    </form>
  )
}

/**
 * Vincular ordem de pagamento (substitui o "Registrar compra"): busca por
 * beneficiário ou código, escolhe a ordem e liga ao caixa — a forma vira
 * Dinheiro, com este caixa.
 */
export function VincularOrdem() {
  const [termo, setTermo] = useState("")
  const [ordens, setOrdens] = useState<OrdemVinculavel[]>([])
  const [buscou, setBuscou] = useState(false)
  const [erroBusca, setErroBusca] = useState<string | null>(null)
  const [escolhida, setEscolhida] = useState<OrdemVinculavel | null>(null)
  const [buscando, buscar] = useTransition()
  const [estado, formAction, pendente] = useActionState(vincularOrdemCaixa, {})
  const envio6 = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(
        e,
        escolhida
          ? `Vincular a ordem ${escolhida.codigo ?? ""} (${formatarMoeda(escolhida.valor)}) ao seu caixa? A forma de pagamento passa a Dinheiro, com este caixa${escolhida.situacao === "Paga" ? "" : ", e a ordem fica Paga"}, e o valor sai do saldo.`
          : "Escolha uma ordem."
      ),
  })

  // Busca com espera curta depois da digitação.
  useEffect(() => {
    const t = termo.trim()
    if (t.length < 2) return
    const timer = setTimeout(() => {
      buscar(async () => {
        const r = await buscarOrdensCaixa(t)
        setErroBusca(r.erro ?? null)
        setOrdens(r.ordens)
        setBuscou(true)
        setEscolhida((atual) => (atual && r.ordens.some((o) => o.id === atual.id) ? atual : null))
      })
    }, 350)
    return () => clearTimeout(timer)
  }, [termo])

  const curto = termo.trim().length < 2
  const lista = curto ? [] : ordens

  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="busca-ordem">Beneficiário ou código da ordem</Label>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
          <Input
            id="busca-ordem"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="Ex.: Atacadão, 2026.0923.1001…"
            className="pl-8"
            autoComplete="off"
          />
          {buscando && <Loader2 className="text-muted-foreground absolute top-2.5 right-2.5 size-4 animate-spin" />}
        </div>
        <p className="text-muted-foreground text-xs">
          Aparecem ordens autorizadas (A pagar, Processando) ou pagas que ainda não estão em nenhum caixa.
        </p>
      </div>

      {erroBusca && (
        <Alert variant="destructive">
          <AlertDescription>{erroBusca}</AlertDescription>
        </Alert>
      )}
      {!curto && buscou && !buscando && lista.length === 0 && !erroBusca && (
        <p className="text-muted-foreground text-sm">Nenhuma ordem encontrada para “{termo.trim()}”.</p>
      )}
      {lista.length > 0 && (
        <ul className="grid max-h-72 gap-1.5 overflow-y-auto">
          {lista.map((o) => (
            <li key={o.id}>
              {/* eslint-disable-next-line no-restricted-syntax -- cartão inteiro clicável para escolher a ordem (opção de lista): não parece botão */}
              <button
                type="button"
                onClick={() => setEscolhida(o)}
                className={cn(
                  "hover:bg-muted/50 grid w-full gap-0.5 rounded-lg border px-3 py-2 text-left text-sm",
                  escolhida?.id === o.id && "border-primary bg-primary/5"
                )}
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{o.beneficiario ?? "Sem beneficiário"}</span>
                  <span className="tabular-nums">{formatarMoeda(o.valor)}</span>
                </span>
                <span className="text-muted-foreground text-xs">
                  {o.codigo ?? "—"} · {o.situacao}
                  {o.forma ? ` · ${o.forma}` : ""}
                  {o.data ? ` · ${formatarData(o.data)}` : ""}
                </span>
                {o.descricao && <span className="text-muted-foreground truncate text-xs">{o.descricao}</span>}
                {o.parecidas.length > 0 && (
                  <span className={cn("text-xs font-medium", o.segundoPagamento ? "text-destructive" : "text-warning-fg")}>
                    {o.segundoPagamento ? "Possível segundo pagamento" : "Possível duplicidade"}: {o.parecidas.join(", ")}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <form
        action={formAction} {...envio6}
        className="flex flex-wrap items-center justify-end gap-2"
      >
        <input type="hidden" name="ordem_id" value={escolhida?.id ?? ""} />
        {escolhida && escolhida.parecidas.length > 0 && (
          <label
            className={cn(
              "mr-auto flex items-start gap-2 rounded-md border p-2 text-xs",
              escolhida.segundoPagamento ? "border-destructive/50 bg-destructive/10" : "border-warning/50 bg-warning/10"
            )}
          >
            <input key={escolhida.id} type="checkbox" name="nao_duplicada" value="1" required className="mt-0.5 size-4" />
            <span>Conferi: esta ordem não é a mesma cobrança de {escolhida.parecidas.join(", ")}.</span>
          </label>
        )}
        <Button type="submit" size="sm" disabled={!escolhida || pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Link2 />}
          Vincular ao meu caixa
        </Button>
      </form>
    </div>
  )
}

function ListaOcorrencias({ ocorrencias }: { ocorrencias: OcorrenciaCaixa[] }) {
  if (ocorrencias.length === 0) return null
  return (
    <ul className="grid gap-2 border-t pt-3">
      {ocorrencias.map((o) => (
        <li
          key={o.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
        >
          <span className="min-w-0">
            <span className="block truncate">{o.descricao}</span>
            <span className="text-muted-foreground block text-xs">
              {formatarDataHora(o.created_at)}
              {o.resolucao && <> · {o.resolucao}</>}
            </span>
          </span>
          <Badge
            variant="outline"
            className={
              o.situacao === "resolvida"
                ? "border-success/40 bg-success/10 text-success-fg"
                : o.situacao === "em_investigacao"
                  ? "border-warning/40 bg-warning/10 text-warning-fg"
                  : "border-error/40 bg-error/10 text-error-fg"
            }
          >
            {o.situacao === "resolvida" ? "Resolvida" : o.situacao === "em_investigacao" ? "Em investigação" : "Aberta"}
          </Badge>
        </li>
      ))}
    </ul>
  )
}

/**
 * Botões do topo de Meu caixa: Vincular ordem de pagamento, Prestar contas e
 * Relatar problema — cada um abre o seu formulário numa janela.
 */
export function AcoesDoCaixa({
  contaAberta,
  bloqueio,
  ocorrencias,
  comOutros = null,
}: {
  contaAberta: boolean
  bloqueio: string | null
  ocorrencias: OcorrenciaCaixa[]
  comOutros?: string | null
}) {
  const abertas = ocorrencias.filter((o) => o.situacao !== "resolvida").length
  const dica = contaAberta ? undefined : "A conta precisa estar aberta"
  return (
    <div className="flex flex-wrap gap-2">
      <Dialog>
        <DialogTrigger asChild>
          <Button size="sm" disabled={!contaAberta} dica={dica}>
            <Link2 />
            Vincular ordem de pagamento
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Vincular ordem de pagamento</DialogTitle>
            <DialogDescription>
              Ligue ao seu caixa a ordem que você pagou em dinheiro: a forma de pagamento passa a Dinheiro, com este
              caixa, e o valor sai do saldo.
            </DialogDescription>
          </DialogHeader>
          <VincularOrdem />
        </DialogContent>
      </Dialog>

      <Dialog>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline" disabled={!contaAberta} dica={dica}>
            <HandCoins />
            Prestar contas
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Prestar contas</DialogTitle>
            <DialogDescription>Fecha o ciclo: o Financeiro confere o dinheiro e as despesas.</DialogDescription>
          </DialogHeader>
          <PrestarContas bloqueio={bloqueio} comOutros={comOutros} />
        </DialogContent>
      </Dialog>

      <Dialog>
        <DialogTrigger asChild>
          <Button size="sm" variant="outline">
            <CircleAlert />
            Relatar problema
            {abertas > 0 && (
              <Badge variant="error" className="ml-1 tabular-nums">
                {abertas}
              </Badge>
            )}
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Relatar problema com dinheiro</DialogTitle>
            <DialogDescription>Perda, extravio ou diferença — abre investigação do Financeiro.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <RelatarPerda />
            <ListaOcorrencias ocorrencias={ocorrencias} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
