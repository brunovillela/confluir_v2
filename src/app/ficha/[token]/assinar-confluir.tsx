"use client"

import { useActionState, useState } from "react"
import { Loader2, Mail, PenLine } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

import { acaoFichaConfluir, type EstadoAssinarFicha } from "./actions"

/** Assinar a ficha nesta página: código por e-mail, nome e os dois aceites. */
export function AssinarFichaConfluir({
  token,
  nome,
  emailMascarado,
  codigoPendente,
}: {
  token: string
  nome: string | null
  emailMascarado: string | null
  codigoPendente: boolean
}) {
  const [estado, formAction, pendente] = useActionState<EstadoAssinarFicha, FormData>(acaoFichaConfluir, {})
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  const [conteudo, setConteudo] = useState(false)
  const [eletronico, setEletronico] = useState(false)
  const codigoEnviado = Boolean(estado.codigoEnviadoPara) || codigoPendente
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <div className="grid gap-1.5">
        <Label htmlFor="assinar-nome">Seu nome completo</Label>
        <Input id="assinar-nome" name="nome" defaultValue={nome ?? ""} autoComplete="name" required />
      </div>
      <label className="flex items-start gap-3 text-base">
        <Checkbox name="aceite_conteudo" checked={conteudo} onCheckedChange={(v) => setConteudo(v === true)} className="mt-1" />
        <span>Li a ficha e quero me filiar.</span>
      </label>
      <label className="flex items-start gap-3 text-base">
        <Checkbox name="aceite_eletronico" checked={eletronico} onCheckedChange={(v) => setEletronico(v === true)} className="mt-1" />
        <span>
          Aceito assinar eletronicamente. A assinatura fica registrada com data, hora, endereço IP e um certificado que
          qualquer pessoa pode conferir.
        </span>
      </label>
      <div className="bg-muted/40 grid gap-3 rounded-md border p-3">
        <p className="text-sm">
          {codigoEnviado
            ? `Enviamos um código de 6 dígitos para ${estado.codigoEnviadoPara ?? emailMascarado ?? "o seu e-mail"}. Ele vale por 10 minutos.`
            : `Para confirmar que é você, vamos enviar um código de 6 dígitos para ${emailMascarado ?? "o e-mail da ficha"}.`}
        </p>
        {codigoEnviado && (
          <div className="grid gap-1.5">
            <Label htmlFor="assinar-codigo">Código</Label>
            <Input
              id="assinar-codigo"
              name="codigo"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              className="w-40 text-center font-mono text-lg tracking-widest"
            />
          </div>
        )}
        <div>
          <Button type="submit" name="intencao" value="codigo" variant="outline" size="sm" disabled={pendente} formNoValidate>
            <Mail />
            {codigoEnviado ? "Enviar outro código" : "Enviar o código"}
          </Button>
        </div>
      </div>
      {estado.erro && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div>
        <Button
          type="submit"
          name="intencao"
          value="assinar"
          size="lg"
          disabled={pendente || !conteudo || !eletronico || !codigoEnviado}
        >
          {pendente ? <Loader2 className="animate-spin" /> : <PenLine />}
          Assinar a ficha
        </Button>
      </div>
    </form>
  )
}
