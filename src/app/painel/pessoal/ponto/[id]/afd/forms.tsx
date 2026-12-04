"use client"

import { useActionState } from "react"
import { FilePlus2, Link2, Loader2, Trash2, Upload, Wand2 } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { SelectNativo } from "@/components/ui/select-nativo"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"

import { aplicarAfdAction, criarEspelhoSemBatidasAction, excluirArquivoAfdAction, importarAfdAction, ligarIdentificadorAction } from "./actions"

function Retorno({ estado }: { estado: EstadoForm }) {
  if (estado.erro)
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  if (estado.ok)
    return (
      <Alert className="border-success/40 text-success-fg">
        <AlertDescription>{estado.ok}</AlertDescription>
      </Alert>
    )
  return null
}

/** O envio inteiro (todos os arquivos) cabe em 3,5 MB: o limite do servidor é 4 MB (Onda 4, 04/12/2026). */
const LIMITE_ENVIO_AFD = 3.5 * 1024 * 1024

export function ImportarAfdForm({ remessaId }: { remessaId: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(importarAfdAction, {})
  return (
    <form
      action={formAction}
      className="grid gap-3"
      onSubmit={(e) => {
        const arquivos = (e.currentTarget.elements.namedItem("arquivo") as HTMLInputElement | null)?.files
        const total = [...(arquivos ?? [])].reduce((s, a) => s + a.size, 0)
        if (total > LIMITE_ENVIO_AFD) {
          e.preventDefault()
          toast.error("Os arquivos passam de 3,5 MB juntos: envie um por vez ou gere o AFD só do período da remessa (um mês tem poucos KB).")
        }
      }}
    >
      <Retorno estado={estado} />
      <input type="hidden" name="remessa_id" value={remessaId} />
      <input type="file" name="arquivo" accept=".txt,text/plain" multiple required className="text-sm" />
      <span className="text-muted-foreground text-xs">Um arquivo por relógio (dá para escolher vários de uma vez). O mesmo arquivo não entra duas vezes: o que cobre vários meses vale em cada remessa desses meses. Até 3,5 MB por envio.</span>
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Upload />}
          Importar
        </Button>
      </div>
    </form>
  )
}

export function LigarIdentificadorForm({
  remessaId,
  identificador,
  tipo,
  funcionarios,
}: {
  remessaId: string
  identificador: string
  tipo: string
  funcionarios: { id: string; nome: string }[]
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(ligarIdentificadorAction, {})
  if (estado.ok) return <p className="text-success-fg text-xs">{estado.ok}</p>
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="remessa_id" value={remessaId} />
      <input type="hidden" name="identificador" value={identificador} />
      <input type="hidden" name="tipo" value={tipo} />
      <SelectNativo name="funcionario_id" required defaultValue="" className="h-8 max-w-64 text-sm" aria-label="Funcionário">
        <option value="">De quem é?</option>
        {funcionarios.map((f) => (
          <option key={f.id} value={f.id}>
            {f.nome}
          </option>
        ))}
      </SelectNativo>
      <Button type="submit" size="sm" variant="outline" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Link2 />}
        Ligar
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}

/** "Criar o espelho" de quem não tem batida no mês: dias em branco para justificar. */
export function CriarEspelhoSemBatidasForm({ remessaId, funcionarioId, nome }: { remessaId: string; funcionarioId: string; nome: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(criarEspelhoSemBatidasAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(
        e,
        `Criar o espelho de ${nome} sem batidas? Os dias de trabalho ficam em branco (falta) e a pessoa justifica cada um informando os horários, com aprovação. Nasce sem liberar.`
      ),
  })
  if (estado.ok) return <p className="text-success-fg max-w-md text-xs">{estado.ok}</p>
  return (
    <form action={formAction} {...envio} className="flex flex-col items-end gap-1">
      <input type="hidden" name="remessa_id" value={remessaId} />
      <input type="hidden" name="funcionario_id" value={funcionarioId} />
      <Button type="submit" size="sm" variant="outline" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <FilePlus2 />}
        Criar o espelho
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}

export function AplicarAfdForm({ remessaId, pessoas, novos }: { remessaId: string; pessoas: number; novos: number }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(aplicarAfdAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(
        e,
        `Aplicar as batidas nas marcações de ${pessoas} pessoa(s)${novos ? ` (${novos} registro(s) novo(s), ainda não liberados)` : ""}? Os dias ajustados à mão continuam como estão.`
      ),
  })
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <Retorno estado={estado} />
      <input type="hidden" name="remessa_id" value={remessaId} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="recalcular" defaultChecked />
        Recalcular as horas do mês pelas batidas (e o saldo das remessas seguintes)
      </label>
      <div>
        <Button type="submit" disabled={pendente || pessoas === 0}>
          {pendente ? <Loader2 className="animate-spin" /> : <Wand2 />}
          Aplicar nas marcações ({pessoas})
        </Button>
      </div>
    </form>
  )
}

/** Exclui o arquivo ainda não aplicado (04/12/2026): libera o mesmo arquivo para entrar de novo. */
export function ExcluirArquivoAfdForm({ remessaId, arquivoId, nome }: { remessaId: string; arquivoId: string; nome: string }) {
  // Excluído, a linha some da lista: o sucesso vai num aviso solto.
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(async (anterior, dados) => {
    const r = await excluirArquivoAfdAction(anterior, dados)
    if (r.ok) toast.success(r.ok)
    return r
  }, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) => confirmarEnvio(e, `Excluir o arquivo ${nome} e as batidas dele? Ele ainda não foi aplicado: nenhuma marcação muda.`),
  })
  return (
    <form action={formAction} {...envio} className="inline-flex flex-col items-start gap-1">
      <input type="hidden" name="remessa_id" value={remessaId} />
      <input type="hidden" name="arquivo_id" value={arquivoId} />
      <Button type="submit" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
        Excluir
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}
