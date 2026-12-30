"use client"

import { useActionState, useId, useState } from "react"
import { Loader2, Plus, RotateCcw, Save, Trash2, X } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { EstadoForm } from "@/lib/contas"
import { IRREGULARIDADES, VERBAS, type Verba } from "@/lib/juridico-homologacao"

import { criarIrregularidadeAction, excluirIrregularidadeAction, mudarIrregularidadeAction, salvarVerbasAction } from "./conferencia-actions"

function comAviso(acao: (prev: EstadoForm, fd: FormData) => Promise<EstadoForm>) {
  return async (prev: EstadoForm, fd: FormData): Promise<EstadoForm> => {
    const r = await acao(prev, fd)
    if (r?.ok) toast.success(r.ok)
    return r?.ok ? {} : r
  }
}
const criarIrregularidade = comAviso(criarIrregularidadeAction)
const mudarIrregularidade = comAviso(mudarIrregularidadeAction)
const excluirIrregularidade = comAviso(excluirIrregularidadeAction)

function Resposta({ estado }: { estado: EstadoForm }) {
  if (!estado.erro && !estado.ok) return null
  return (
    <Alert variant={estado.erro ? "destructive" : "success"}>
      <AlertDescription>{estado.erro ?? estado.ok}</AlertDescription>
    </Alert>
  )
}

const campoValor = (v: number | null) => (v === null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))

type Linha = Verba & { chave: number }
const linhaVazia = (chave: number): Linha => ({ chave, verba: "", descricao: null, valor_termo: null, valor_devido: null })

export function VerbasForm({ homologacaoId, verbas }: { homologacaoId: string; verbas: Verba[] }) {
  const [estado, acao, pendente] = useActionState(salvarVerbasAction, {})
  const envio = useEnvioFormulario(acao, estado, { manter: true })
  const [linhas, setLinhas] = useState<Linha[]>(() => (verbas.length ? verbas.map((v, i) => ({ ...v, chave: i })) : [0, 1, 2].map(linhaVazia)))
  return (
    <form action={acao} {...envio} className="grid gap-3">
      <input type="hidden" name="homologacao_id" value={homologacaoId} />
      {linhas.map((l, i) => (
        <div key={l.chave} className="grid items-end gap-2 border-b pb-3 sm:grid-cols-[1.4fr_1fr_8rem_8rem_auto] sm:border-0 sm:pb-0">
          <SelectNativo name="verba" defaultValue={l.verba} aria-label={`Verba da linha ${i + 1}`}>
            <option value="">Escolha a verba</option>
            {VERBAS.map((v) => (
              <option key={v.valor} value={v.valor}>
                {v.rotulo}
              </option>
            ))}
          </SelectNativo>
          <Input name="descricao" defaultValue={l.descricao ?? ""} maxLength={200} placeholder="Complemento" aria-label={`Complemento da linha ${i + 1}`} />
          <Input name="valor_termo" inputMode="decimal" defaultValue={campoValor(l.valor_termo)} placeholder="No termo" aria-label={`Valor no termo, linha ${i + 1}`} />
          <Input name="valor_devido" inputMode="decimal" defaultValue={campoValor(l.valor_devido)} placeholder="Devido" aria-label={`Valor devido, linha ${i + 1}`} />
          <Button type="button" variant="ghost" size="sm" aria-label={`Tirar a linha ${i + 1}`} onClick={() => setLinhas((a) => a.filter((x) => x.chave !== l.chave))}>
            <X />
          </Button>
        </div>
      ))}
      <p className="text-muted-foreground text-xs">
        &quot;No termo&quot; é o valor que a empresa pôs no termo de rescisão. &quot;Devido&quot; é o que vocês apuraram. Deixe em branco o que não souber.
      </p>
      <Resposta estado={estado} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setLinhas((a) => [...a, linhaVazia(Math.max(-1, ...a.map((x) => x.chave)) + 1)])}>
          <Plus />
          Outra linha
        </Button>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar verbas
        </Button>
      </div>
    </form>
  )
}

export function NovaIrregularidadeForm({ homologacaoId }: { homologacaoId: string }) {
  const [estado, acao, pendente] = useActionState(criarIrregularidade, {})
  const envio = useEnvioFormulario(acao, estado)
  return (
    <form action={acao} {...envio} className="grid max-w-2xl gap-3">
      <input type="hidden" name="homologacao_id" value={homologacaoId} />
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
        <div className="grid gap-1.5">
          <Label htmlFor="irregularidade-tipo">Irregularidade *</Label>
          <SelectNativo id="irregularidade-tipo" name="tipo" required defaultValue="">
            <option value="">Escolha</option>
            {IRREGULARIDADES.map((i) => (
              <option key={i.valor} value={i.valor}>
                {i.rotulo}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="irregularidade-valor">Valor estimado</Label>
          <Input id="irregularidade-valor" name="valor_estimado" inputMode="decimal" placeholder="0,00" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="irregularidade-detalhe">Detalhes</Label>
        <Textarea id="irregularidade-detalhe" name="detalhe" rows={2} maxLength={4000} />
      </div>
      <Resposta estado={estado} />
      <div>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Plus />}
          Registrar irregularidade
        </Button>
      </div>
    </form>
  )
}

export function AcoesIrregularidade({ homologacaoId, id, aberta }: { homologacaoId: string; id: string; aberta: boolean }) {
  const uid = useId()
  const [estado, acao, pendente] = useActionState(mudarIrregularidade, {})
  const [estadoExcluir, acaoExcluir, excluindo] = useActionState(excluirIrregularidade, {})
  const envio = useEnvioFormulario(acao, estado)
  const [situacao, setSituacao] = useState("resolvida")
  const ids = (
    <>
      <input type="hidden" name="homologacao_id" value={homologacaoId} />
      <input type="hidden" name="id" value={id} />
    </>
  )
  if (!aberta) {
    return (
      <form action={acao} {...envio} className="grid gap-2">
        {ids}
        <input type="hidden" name="situacao" value="aberta" />
        <Resposta estado={estado} />
        <div>
          <Button type="submit" size="sm" variant="ghost" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            Reabrir
          </Button>
        </div>
      </form>
    )
  }
  return (
    <details className="text-sm">
      <summary className="text-primary cursor-pointer">Encerrar ou excluir</summary>
      <div className="mt-3 grid max-w-xl gap-3">
        <form action={acao} {...envio} className="grid gap-3">
          {ids}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-como`}>Como terminou</Label>
              <SelectNativo id={`${uid}-como`} name="situacao" value={situacao} onChange={(e) => setSituacao(e.target.value)}>
                <option value="resolvida">A empresa corrigiu ou pagou</option>
                <option value="sem_solucao">Encerrada sem solução</option>
              </SelectNativo>
            </div>
            {situacao === "resolvida" && (
              <div className="grid gap-1.5">
                <Label htmlFor={`${uid}-valor`}>Valor recuperado</Label>
                <Input id={`${uid}-valor`} name="valor_recuperado" inputMode="decimal" placeholder="0,00" />
              </div>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-obs`}>Detalhes</Label>
            <Input id={`${uid}-obs`} name="resolucao" maxLength={2000} />
          </div>
          <Resposta estado={estado} />
          <div>
            <Button type="submit" size="sm" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <Save />}
              Encerrar
            </Button>
          </div>
        </form>
        <form action={acaoExcluir} onSubmit={(e) => confirmarEnvio(e, "Excluir esta irregularidade? Use só se foi registrada por engano.")}>
          {ids}
          <Resposta estado={estadoExcluir} />
          <Button type="submit" size="sm" variant="ghost" disabled={excluindo}>
            {excluindo ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Excluir
          </Button>
        </form>
      </div>
    </details>
  )
}
