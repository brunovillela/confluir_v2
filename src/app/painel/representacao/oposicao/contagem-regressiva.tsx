"use client"

import { useEffect, useState } from "react"
import { Hourglass } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { decompor, limitesDoPrazo } from "@/lib/oposicao-acompanhamento"
import { formatarData } from "@/lib/formato"

/**
 * Contagem regressiva do prazo da campanha (08/12/2026): até abrir, até
 * fechar (fim do dia `prazo_fim`, horário de Brasília) ou "prazo encerrado".
 * Calculada no navegador depois de montar (o servidor não sabe o segundo
 * em que a pessoa vê) e atualizada a cada segundo.
 */
export function ContagemRegressiva({ prazoInicio, prazoFim }: { prazoInicio: string | null; prazoFim: string | null }) {
  const [agora, setAgora] = useState<number | null>(null)
  useEffect(() => {
    const marcar = () => {
      setAgora(Date.now())
    }
    const primeiro = setTimeout(marcar, 0)
    const t = setInterval(marcar, 1000)
    return () => {
      clearTimeout(primeiro)
      clearInterval(t)
    }
  }, [])

  const { abreEm, fechaEm } = limitesDoPrazo(prazoInicio, prazoFim)
  if (abreEm === null || fechaEm === null) return null

  const antes = agora !== null && agora < abreEm
  const encerrado = agora !== null && agora > fechaEm
  const alvo = antes ? abreEm : fechaEm
  const c = agora === null ? null : decompor(alvo - agora)
  const titulo = antes ? "A campanha abre em" : encerrado ? "Prazo encerrado" : "O prazo termina em"
  const urgente = !antes && !encerrado && c !== null && c.dias < 3

  return (
    <Card className={urgente ? "border-warning/50" : undefined}>
      <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
        <div className="flex items-center gap-3">
          <Hourglass aria-hidden className={`size-5 shrink-0 ${urgente ? "text-warning-fg" : "text-muted-foreground"}`} />
          <div>
            <p className="text-sm font-medium">{titulo}</p>
            <p className="text-muted-foreground text-xs">
              {encerrado
                ? `Terminou em ${formatarData(prazoFim)}, às 23h59 (horário de Brasília).`
                : antes
                  ? `Abre em ${formatarData(prazoInicio)}; vai até ${formatarData(prazoFim)}, às 23h59.`
                  : `Até ${formatarData(prazoFim)}, às 23h59 (horário de Brasília).`}
            </p>
          </div>
        </div>
        {!encerrado && (
          <div className="flex gap-2" role="timer" aria-live="off" aria-label={c ? `${c.dias} dias, ${c.horas} horas e ${c.minutos} minutos` : "calculando"}>
            <Bloco valor={c?.dias} rotulo={c?.dias === 1 ? "dia" : "dias"} />
            <Bloco valor={c?.horas} rotulo="horas" />
            <Bloco valor={c?.minutos} rotulo="min" />
            <Bloco valor={c?.segundos} rotulo="seg" />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Bloco({ valor, rotulo }: { valor: number | undefined; rotulo: string }) {
  return (
    <div className="bg-muted min-w-14 rounded-md px-2 py-1.5 text-center">
      <p className="text-xl leading-none font-semibold tabular-nums">
        {valor === undefined ? "–" : String(valor).padStart(2, "0")}
      </p>
      <p className="text-muted-foreground mt-1 text-[11px]">{rotulo}</p>
    </div>
  )
}
