"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Award, Ban } from "lucide-react"
import { toast } from "sonner"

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
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

import { emitirCertificadosAction, revogarCertificadoAction } from "./actions"

export function EmitirCertificados({ eventoId, faltam }: { eventoId: string; faltam: number }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  return (
    <Button
      disabled={pendente || faltam === 0}
      onClick={() =>
        iniciar(async () => {
          const r = await emitirCertificadosAction(eventoId)
          if (r.erro) toast.error(r.erro)
          else toast.success(`${r.emitidos ?? 0} certificado(s) emitido(s).`)
          router.refresh()
        })
      }
    >
      <Award />
      {pendente ? "Emitindo…" : faltam === 0 ? "Todos emitidos" : `Emitir ${faltam} certificado(s)`}
    </Button>
  )
}

export function RevogarCertificado({
  eventoId,
  certificadoId,
  nome,
  codigo,
}: {
  eventoId: string
  certificadoId: string
  nome: string
  codigo: string
}) {
  const router = useRouter()
  const [aberto, setAberto] = useState(false)
  const [motivo, setMotivo] = useState("")
  const [pendente, iniciar] = useTransition()
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" title="Revogar este certificado">
          <Ban />
          Revogar
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Revogar o certificado de {nome}?</DialogTitle>
          <DialogDescription>
            O código {codigo} continua existindo, mas a conferência em /verificar passa a dizer que
            ele foi revogado, com o motivo. A pessoa pode receber um novo depois, se tiver direito.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor={`motivo-${certificadoId}`}>Motivo</Label>
          <Textarea
            id={`motivo-${certificadoId}`}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ex.: presença lançada por engano; nome errado (será emitido de novo)."
            maxLength={300}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setAberto(false)} disabled={pendente}>
            Voltar
          </Button>
          <Button
            variant="destructive"
            disabled={pendente || motivo.trim().length < 3}
            onClick={() =>
              iniciar(async () => {
                const r = await revogarCertificadoAction(eventoId, certificadoId, motivo)
                if (r.erro) {
                  toast.error(r.erro)
                  return
                }
                toast.success("Certificado revogado.")
                setAberto(false)
                router.refresh()
              })
            }
          >
            Revogar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
