import type { Metadata } from "next"
import { Scale } from "lucide-react"

import { Marca } from "@/components/marca"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { autorizacaoPublica, type EstadoLink } from "@/lib/db/juridico-encaminhamentos"

import { AutorizacaoForm } from "./autorizacao-form"

export const metadata: Metadata = {
  title: "Autorização — Confluir",
  robots: { index: false },
  // Não "no-referrer": ele apaga a origem do envio feito antes de a página
  // terminar de carregar, e o Next recusa. Assim o link também não sai para outros sites.
  referrer: "same-origin",
}

const FIM: Record<Exclude<EstadoLink, "aberto">, string> = {
  autorizado: "Você já autorizou este encaminhamento. Para retirar a autorização, fale com a entidade.",
  recusado: "Você respondeu que não autoriza, e nada foi enviado. Se mudou de ideia, fale com a entidade.",
  expirado: "Este link não vale mais. Peça outro à entidade.",
  bloqueado: "Este link foi bloqueado depois de várias tentativas com CPF diferente. Peça outro à entidade.",
}

/** A pessoa autoriza (ou não) o envio dos dados dela a um escritório. Antes do CPF, a página não diz o assunto. */
export default async function AutorizarPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const a = await autorizacaoPublica(token)
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <div className="mb-6 flex justify-center">
        <Marca variante="completa" />
      </div>
      {!a ? (
        <Alert variant="destructive">
          <AlertDescription>Link inválido. Se você recebeu mais de um, use o mais recente.</AlertDescription>
        </Alert>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Scale className="size-5" />
              Autorização para encaminhar seu caso
            </CardTitle>
            <CardDescription>
              {a.primeiroNome}, {a.entidade} pede sua autorização para passar seus dados a um escritório de advocacia.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {a.estado === "aberto" ? (
              <AutorizacaoForm token={token} entidade={a.entidade} />
            ) : (
              <Alert>
                <AlertDescription>{FIM[a.estado]}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}
    </main>
  )
}
