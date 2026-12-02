"use client"

import { useActionState, useState } from "react"
import { Briefcase, Loader2, Send } from "lucide-react"

import { formVisualizacao } from "@/components/acao-visualizacao"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { ErroNoCampo } from "@/components/ui/erro-no-campo"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import type { EstadoForm } from "@/lib/contas"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

/**
 * "Mudei de emprego ou de lotação" (revisão da Filiação, item 34): a pessoa
 * informa a nova empresa, a matrícula e a lotação, e o pedido vai para a
 * equipe conferir e atualizar o vínculo — a troca de empresa é a maior causa
 * de desconto perdido.
 */
export function MudancaEmpregoForm({
  action,
  empresas,
  preview = false,
}: {
  action: (prev: EstadoForm, fd: FormData) => Promise<EstadoForm>
  empresas: { id: string; nome: string }[]
  preview?: boolean
}) {
  const [aberto, setAberto] = useState(false)
  const [empresa, setEmpresa] = useState("")
  const [estado, formAction, pendente] = useActionState(action, {})
  const envio = useEnvioFormulario(formAction, estado)

  if (!aberto) {
    return (
      <div>
        <Button variant="outline" onClick={() => setAberto(true)}>
          <Briefcase />
          Mudei de emprego ou de lotação
        </Button>
      </div>
    )
  }
  return (
    <form {...formVisualizacao(preview, formAction)} {...(preview ? {} : envio)} className="grid gap-3 sm:grid-cols-2">
      {estado.erro && !estado.campo && (
        <Alert variant="destructive" className="sm:col-span-2">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="sm:col-span-2">
        <ErroNoCampo estado={estado} />
      </div>
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor="empresa_id">Empresa onde você trabalha agora</Label>
        <SelectNativo id="empresa_id" name="empresa_id" value={empresa} onChange={(e) => setEmpresa(e.target.value)} required>
          <option value="" disabled>
            Escolha a empresa
          </option>
          {empresas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome}
            </option>
          ))}
          <option value="outra">Outra — não está na lista</option>
        </SelectNativo>
      </div>
      {empresa === "outra" && (
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="empresa_nome">Nome da empresa</Label>
          <Input id="empresa_nome" name="empresa_nome" maxLength={160} required />
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="matricula">Matrícula na empresa</Label>
        <Input id="matricula" name="matricula" maxLength={40} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="admissao">Data de admissão (se souber)</Label>
        <Input id="admissao" name="admissao" type="date" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="cargo">Cargo (se souber)</Label>
        <Input id="cargo" name="cargo" maxLength={120} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="lotacao">Lotação ou setor (se souber)</Label>
        <Input id="lotacao" name="lotacao" maxLength={120} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="saida_anterior">Saí da empresa anterior em (se saiu)</Label>
        <Input id="saida_anterior" name="saida_anterior" type="date" />
      </div>
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor="observacao">Algo mais? (opcional)</Label>
        <Textarea id="observacao" name="observacao" rows={2} maxLength={500} />
      </div>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Enviar à entidade
        </Button>
        <Button type="button" variant="ghost" onClick={() => setAberto(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}
