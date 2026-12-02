"use client"

import { useActionState } from "react"
import { Download, FileCheck2, Loader2, Trash2, Upload } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { enviarDocumentoAction, removerDocumentoAction } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

export type DocumentoNaTela = {
  tipo: "ficha" | "carta"
  url: string | null
  noBubble: boolean
}

const TITULO = {
  ficha: "Ficha de filiação",
  carta: "Carta de desfiliação",
} as const

const EXPLICACAO = {
  ficha:
    "O papel assinado pelo associado. É o que autoriza o desconto e prova a vontade de se filiar.",
  carta: "O pedido de saída, assinado. É o que prova a desfiliação.",
} as const

export function DocumentoDoVinculo({
  filiadoId,
  vinculoId,
  doc,
}: {
  filiadoId: string
  vinculoId: string
  doc: DocumentoNaTela
}) {
  const [envio, enviarAction, enviando] = useActionState(
    enviarDocumentoAction,
    {}
  )
  const envio1 = useEnvioFormulario(enviarAction, envio, {
    // Só pergunta quando já há arquivo: enviar outro apaga o anterior.
    antes: (e) => {
      if (!doc.url) return
      confirmarEnvio(e, {
        titulo: `Substituir a ${TITULO[doc.tipo].toLowerCase()}?`,
        descricao: doc.noBubble
          ? "O vínculo passa a apontar para o arquivo novo."
          : "O arquivo atual é apagado do armazenamento e não dá para desfazer. Se precisar dele, abra o documento e guarde uma cópia antes.",
        confirmar: "Substituir",
        destrutivo: true,
      })
    },
  })
  const [remocao, removerAction, removendo] = useActionState(
    removerDocumentoAction,
    {}
  )
  const envio2 = useEnvioFormulario(removerAction, remocao, {
    antes: (e) =>
      confirmarEnvio(
        e,
        `Remover a ${TITULO[doc.tipo].toLowerCase()} deste vínculo? O arquivo é apagado do armazenamento e não dá para desfazer.`
      ),
  })
  const estado = envio.erro || envio.ok ? envio : remocao

  return (
    <div className="grid gap-3 rounded-lg border p-4">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <FileCheck2 className="size-4" />
          {TITULO[doc.tipo]}
        </h3>
        <p className="text-muted-foreground mt-1 text-xs">
          {EXPLICACAO[doc.tipo]}
        </p>
      </div>

      {(estado.erro || estado.ok) && (
        <Alert variant={estado.erro ? "destructive" : "success"}>
          <AlertDescription className="text-sm">
            {estado.erro ?? estado.ok}
          </AlertDescription>
        </Alert>
      )}

      {doc.url ? (
        <div className="grid gap-2">
          {doc.noBubble && (
            <Alert variant="warning">
              <AlertDescription className="text-xs">
                Este arquivo ainda está hospedado no <strong>Bubble</strong>, o
                sistema antigo — não no Confluir. Ele abre enquanto aquele
                serviço estiver no ar. Para não perdê-lo, baixe e reenvie aqui.
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild>
              <a href={doc.url} target="_blank" rel="noopener noreferrer">
                <Download />
                Abrir documento
              </a>
            </Button>
            <form action={removerAction} {...envio2}>
              <input type="hidden" name="filiadoId" value={filiadoId} />
              <input type="hidden" name="vinculoId" value={vinculoId} />
              <input type="hidden" name="tipo" value={doc.tipo} />
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                disabled={removendo}
              >
                {removendo ? <Loader2 className="animate-spin" /> : <Trash2 />}
                Remover
              </Button>
            </form>
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          Nenhum documento anexado a este vínculo.
        </p>
      )}

      <form action={enviarAction} {...envio1} className="grid gap-2 border-t pt-3">
        <input type="hidden" name="filiadoId" value={filiadoId} />
        <input type="hidden" name="vinculoId" value={vinculoId} />
        <input type="hidden" name="tipo" value={doc.tipo} />
        <Label htmlFor={`arquivo-${doc.tipo}`} className="text-xs">
          {doc.url
            ? "Substituir por outro arquivo"
            : "Anexar o documento assinado (PDF, JPG ou PNG)"}
        </Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={`arquivo-${doc.tipo}`}
            name="arquivo"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            required
            className="max-w-xs"
          />
          <Button type="submit" size="sm" disabled={enviando}>
            {enviando ? <Loader2 className="animate-spin" /> : <Upload />}
            Enviar
          </Button>
        </div>
      </form>
    </div>
  )
}
