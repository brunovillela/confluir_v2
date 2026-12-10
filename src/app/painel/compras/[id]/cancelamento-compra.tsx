"use client"

import { useActionState, useState } from "react"
import { Ban, CheckCircle2, Loader2, Undo2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { ACEITA_NOTA, prepararArquivo } from "@/lib/arquivo-envio"

import {
  darCreditoComoPerdidoAction,
  desfazerCancelamentoCompraAction,
  marcarCreditoUsadoAction,
  registrarCancelamentoCompraAction,
} from "./actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"

type Estado = { erro?: string; ok?: string; avisos?: string[] }

const valorBR = (v: number | null) =>
  v === null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * O vendedor cancelou a compra depois de feita: crédito para compras futuras
 * ou devolução do dinheiro. Tira a compra de Notas a receber.
 */
export function RegistrarCancelamentoCompra({
  processoId,
  fornecimentoId,
  valor,
  hoje,
}: {
  processoId: string
  fornecimentoId: string
  valor: number | null
  hoje: string
}) {
  const [aberto, setAberto] = useState(false)
  const [desfecho, setDesfecho] = useState<"credito" | "devolucao">("credito")
  const [parcial, setParcial] = useState(false)
  const [arquivoErro, setArquivoErro] = useState<string | null>(null)
  const [estado, acao, pendente] = useActionState(async (prev: Estado, fd: FormData) => {
    const r = await registrarCancelamentoCompraAction(prev, fd)
    if (r.ok && !r.avisos?.length) setAberto(false)
    return r
  }, {})
  const envio = useEnvioFormulario(acao, estado)

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Ban />
          Compra cancelada pelo vendedor
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Compra cancelada pelo vendedor</DialogTitle>
          <DialogDescription>
            A nota não vai chegar: a compra sai de Notas a receber. Ordens ainda não pagas são canceladas; nas
            pagas, o comprovante do cancelamento fica como documento da despesa.
          </DialogDescription>
        </DialogHeader>
        <form action={acao} {...envio} className="grid gap-3">
          <input type="hidden" name="processo_id" value={processoId} />
          <input type="hidden" name="fornecimento_id" value={fornecimentoId} />
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">O que foi cancelado?</legend>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  [false, "Toda a compra"],
                  [true, "Parte da compra"],
                ] as const
              ).map(([v, rotulo]) => (
                <label key={rotulo} className="hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                  <input type="radio" name="alcance" value={v ? "parcial" : "total"} checked={parcial === v} onChange={() => setParcial(v)} />
                  {rotulo}
                </label>
              ))}
            </div>
            {parcial && (
              <p className="text-muted-foreground text-xs">
                A compra segue ativa (recebimento e nota do que ficou). Se uma ordem ainda não paga comportar o valor,
                ela é reduzida nele e não sobra crédito nem devolução; se já foi paga, o valor vira crédito ou devolução.
              </p>
            )}
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">O que aconteceu com o dinheiro?</legend>
            {(
              [
                ["credito", "Virou crédito para compras futuras", "Fica em Créditos com fornecedores até ser usado."],
                ["devolucao", "Foi devolvido", "Estorno no cartão, Pix ou depósito de volta na conta. Paga em dinheiro pelo caixa, o valor volta ao caixa."],
              ] as const
            ).map(([v, rotulo, ajuda]) => (
              <label key={v} className="hover:bg-muted/50 flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm">
                <input
                  type="radio"
                  name="desfecho"
                  value={v}
                  checked={desfecho === v}
                  onChange={() => setDesfecho(v)}
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-medium">{rotulo}</span>
                  <span className="text-muted-foreground block text-xs">{ajuda}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`cc-valor-${fornecimentoId}`}>
                {parcial ? "Valor da parte cancelada" : `Valor ${desfecho === "credito" ? "do crédito" : "devolvido"}`}
              </Label>
              <Input
                id={`cc-valor-${fornecimentoId}`}
                name="valor"
                inputMode="decimal"
                key={parcial ? "parcial" : "total"}
                defaultValue={parcial ? "" : valorBR(valor)}
                required={desfecho === "credito" || parcial}
                placeholder="0,00"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`cc-data-${fornecimentoId}`}>Data</Label>
              <Input id={`cc-data-${fornecimentoId}`} name="data" type="date" defaultValue={hoje} max={hoje} required />
            </div>
          </div>
          {desfecho === "credito" && (
            <div className="grid gap-1.5">
              <Label htmlFor={`cc-validade-${fornecimentoId}`}>Crédito válido até (opcional)</Label>
              <Input id={`cc-validade-${fornecimentoId}`} name="credito_validade" type="date" min={hoje} className="max-w-48" />
              <p className="text-muted-foreground text-xs">
                Avisamos 30 dias antes de vencer; vencido, o crédito deixa de ser abatido nas compras novas.
              </p>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor={`cc-obs-${fornecimentoId}`}>Observação</Label>
            <Textarea
              id={`cc-obs-${fornecimentoId}`}
              name="obs"
              rows={2}
              placeholder={desfecho === "credito" ? "Código do vale, validade, motivo…" : "Como voltou, motivo…"}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`cc-arq-${fornecimentoId}`}>Comprovante (opcional)</Label>
            <Input
              id={`cc-arq-${fornecimentoId}`}
              name="comprovante"
              type="file"
              accept={ACEITA_NOTA}
              onChange={async (e) => {
                const { erro } = await prepararArquivo(e.currentTarget)
                setArquivoErro(erro ?? null)
              }}
            />
            <p className="text-muted-foreground text-xs">E-mail do vendedor, comprovante do estorno ou do vale-crédito.</p>
            {arquivoErro && <p className="text-destructive text-xs">{arquivoErro}</p>}
          </div>
          {estado.erro && (
            <Alert variant="destructive">
              <AlertDescription>{estado.erro}</AlertDescription>
            </Alert>
          )}
          {estado.ok && estado.avisos?.length ? (
            <Alert variant="warning">
              <AlertDescription>
                {estado.ok} Mas: {estado.avisos.join(" · ")}
              </AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setAberto(false)}>
              Fechar
            </Button>
            <Button type="submit" disabled={pendente || !!arquivoErro}>
              {pendente ? <Loader2 className="animate-spin" /> : <Ban />}
              Registrar cancelamento
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Marca o crédito como usado, com a compra em que entrou. */
export function MarcarCreditoUsado({ processoId, fornecimentoId }: { processoId: string; fornecimentoId: string }) {
  const [aberto, setAberto] = useState(false)
  const [estado, acao, pendente] = useActionState(async (prev: Estado, fd: FormData) => {
    const r = await marcarCreditoUsadoAction(prev, fd)
    if (r.ok) setAberto(false)
    return r
  }, {})
  const envio = useEnvioFormulario(acao, estado)
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <CheckCircle2 />
          Marcar como usado
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Crédito usado</DialogTitle>
          <DialogDescription>Em que compra o crédito foi usado? Ele sai da lista de créditos em aberto.</DialogDescription>
        </DialogHeader>
        <form action={acao} {...envio} className="grid gap-3">
          <input type="hidden" name="processo_id" value={processoId} />
          <input type="hidden" name="fornecimento_id" value={fornecimentoId} />
          <Input name="obs" placeholder="Ex.: processo 2026.1120… — cadeiras" />
          {estado.erro && (
            <Alert variant="destructive">
              <AlertDescription>{estado.erro}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setAberto(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pendente}>
              {pendente && <Loader2 className="animate-spin" />}
              Marcar como usado
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Crédito vencido sem uso: dá como perdido (sai da lista). */
export function DarCreditoComoPerdido({ processoId, fornecimentoId }: { processoId: string; fornecimentoId: string }) {
  const [estado, acao, pendente] = useActionState(darCreditoComoPerdidoAction, {} as Estado)
  return (
    <form
      action={acao}
      onSubmit={(e) => confirmarEnvio(e, "Dar este crédito vencido como perdido? Ele sai da lista de créditos.")}
      className="grid justify-items-end gap-1"
    >
      <input type="hidden" name="processo_id" value={processoId} />
      <input type="hidden" name="fornecimento_id" value={fornecimentoId} />
      <Button type="submit" variant="outline" size="sm" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Ban />}
        Dar como perdido
      </Button>
      {estado.erro && <p className="text-destructive text-xs">{estado.erro}</p>}
    </form>
  )
}

/**
 * Cancelamento registrado por engano: a compra volta a ser normal. As ordens
 * canceladas por ele voltam para autorização.
 */
export function DesfazerCancelamentoCompra({ processoId, fornecimentoId }: { processoId: string; fornecimentoId: string }) {
  const [aberto, setAberto] = useState(false)
  const [estado, acao, pendente] = useActionState(async (prev: Estado, fd: FormData) => {
    const r = await desfazerCancelamentoCompraAction(prev, fd)
    if (r.ok && !r.avisos?.length) setAberto(false)
    return r
  }, {})
  const envio = useEnvioFormulario(acao, estado)
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm">
          <Undo2 />
          Desfazer cancelamento
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Desfazer o cancelamento da compra</DialogTitle>
          <DialogDescription>
            A compra volta a ser normal (no marketplace, volta a esperar a nota). As ordens canceladas pelo
            registro voltam para autorização; nas pagas, o comprovante do cancelamento sai do lugar da nota. Não
            dá para desfazer se o crédito já foi usado ou se a devolução já chegou.
          </DialogDescription>
        </DialogHeader>
        <form action={acao} {...envio} className="grid gap-3">
          <input type="hidden" name="processo_id" value={processoId} />
          <input type="hidden" name="fornecimento_id" value={fornecimentoId} />
          <div className="grid gap-1.5">
            <Label htmlFor={`dc-motivo-${fornecimentoId}`}>Motivo *</Label>
            <Textarea id={`dc-motivo-${fornecimentoId}`} name="motivo" rows={2} required placeholder="Ex.: registrado na compra errada" />
          </div>
          {estado.erro && (
            <Alert variant="destructive">
              <AlertDescription>{estado.erro}</AlertDescription>
            </Alert>
          )}
          {estado.ok && estado.avisos?.length ? (
            <Alert variant="warning">
              <AlertDescription>
                {estado.ok} Mas: {estado.avisos.join(" · ")}
              </AlertDescription>
            </Alert>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setAberto(false)}>
              Fechar
            </Button>
            <Button type="submit" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <Undo2 />}
              Desfazer cancelamento
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
