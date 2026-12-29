"use client"

import { useActionState, useState } from "react"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

import { anexarCertificado, encerrarTurmaAction, incluirParticipantesAction } from "../../../actions"

type Pessoa = { id: string; nome: string }

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

function Erro({ texto }: { texto?: string }) {
  return texto ? (
    <Alert variant="destructive">
      <AlertDescription>{texto}</AlertDescription>
    </Alert>
  ) : null
}

/** Escolhe vários funcionários de uma vez. A busca só esconde: quem já foi marcado continua marcado. */
export function IncluirParticipantes({ treinamentoId, turmaId, pessoas }: { treinamentoId: string; turmaId: string; pessoas: Pessoa[] }) {
  const [estado, formAction, pendente] = useActionState(incluirParticipantesAction, {})
  const [busca, setBusca] = useState("")
  const envio = useEnvioFormulario(formAction, estado)
  const termo = semAcento(busca.trim())
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <input type="hidden" name="treinamento_id" value={treinamentoId} />
      <input type="hidden" name="turma_id" value={turmaId} />
      <Input
        type="search"
        aria-label="Buscar funcionário"
        placeholder="Buscar funcionário"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        className="max-w-sm"
      />
      <div className="grid max-h-72 gap-1.5 overflow-y-auto rounded-lg border p-3 sm:grid-cols-2">
        {pessoas.map((p) => (
          <label key={p.id} className={semAcento(p.nome).includes(termo) ? "flex items-center gap-2 text-sm" : "hidden"}>
            <input type="checkbox" name="usuario_id" value={p.id} className="size-4" />
            {p.nome}
          </label>
        ))}
      </div>
      <Erro texto={estado.erro} />
      <Button type="submit" disabled={pendente} className="justify-self-start">
        {pendente && <Loader2 className="animate-spin" />}
        Incluir marcados
      </Button>
    </form>
  )
}

/** Presença: marca quem participou e encerra a turma. */
export function EncerrarTurma({ treinamentoId, turmaId, participantes }: { treinamentoId: string; turmaId: string; participantes: Pessoa[] }) {
  const [estado, formAction, pendente] = useActionState(encerrarTurmaAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
      confirmarEnvio(e, "Encerrar a turma? Quem estiver marcado passa a ter o treinamento como feito.")
    },
  })
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <input type="hidden" name="treinamento_id" value={treinamentoId} />
      <input type="hidden" name="turma_id" value={turmaId} />
      <p className="text-muted-foreground text-sm">Desmarque quem faltou.</p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {participantes.map((p) => (
          <label key={p.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="presente" value={p.id} defaultChecked className="size-4" />
            {p.nome}
          </label>
        ))}
      </div>
      <Erro texto={estado.erro} />
      <Button type="submit" disabled={pendente} className="justify-self-start">
        {pendente && <Loader2 className="animate-spin" />}
        Encerrar turma
      </Button>
    </form>
  )
}

export function CertificadoForm({ treinamentoId, id, nome, troca }: { treinamentoId: string; id: string; nome: string; troca: boolean }) {
  const [estado, formAction, pendente] = useActionState(anexarCertificado, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <details>
      <summary className="text-primary cursor-pointer text-xs hover:underline">{troca ? "Trocar certificado" : "Anexar certificado"}</summary>
      <form action={formAction} {...envio} className="mt-2 grid gap-2">
        <input type="hidden" name="treinamento_id" value={treinamentoId} />
        <input type="hidden" name="id" value={id} />
        <Input name="certificado" type="file" required aria-label={`Certificado de ${nome}`} accept="application/pdf,image/jpeg,image/png,image/webp" />
        <Erro texto={estado.erro} />
        <Button type="submit" size="sm" variant="outline" disabled={pendente} className="justify-self-start">
          {pendente && <Loader2 className="animate-spin" />}
          Enviar
        </Button>
      </form>
    </details>
  )
}
