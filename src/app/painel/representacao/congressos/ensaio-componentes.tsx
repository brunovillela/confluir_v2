"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { RotateCcw, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LIMITES_ENSAIO } from "@/lib/congressos/ensaio"

import { apagarEnsaioAction, criarEnsaioAction, recomecarEnsaioAction } from "./ensaio-actions"

/** Congressos — ensaio geral (Fase 14): criar, recomeçar e apagar. */

type Resp = { erro?: string; ok?: string; id?: string }

function Aviso({ r }: { r: Resp | null }) {
  if (!r) return null
  return (
    <div role="status" className={`text-sm ${r.erro ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
      {r.erro ?? r.ok}
    </div>
  )
}

export function CriarEnsaio({ congressoId, sugestao, hoje }: { congressoId: string; sugestao: number; hoje: string }) {
  const router = useRouter()
  const [dia, setDia] = useState(hoje)
  const [dias, setDias] = useState("1")
  const [quantidade, setQuantidade] = useState(String(sugestao))
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <Label htmlFor="ensaio-dia" className="text-xs">
            Dia do ensaio
          </Label>
          <Input id="ensaio-dia" type="date" value={dia} onChange={(e) => setDia(e.target.value)} className="h-9 w-40" />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="ensaio-dias" className="text-xs">
            Dias
          </Label>
          <Input id="ensaio-dias" type="number" min={1} max={5} value={dias} onChange={(e) => setDias(e.target.value)} className="h-9 w-20" />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="ensaio-qtd" className="text-xs">
            Participantes fictícios
          </Label>
          <Input
            id="ensaio-qtd"
            type="number"
            min={LIMITES_ENSAIO.minimo}
            max={LIMITES_ENSAIO.maximo}
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            className="h-9 w-28"
          />
        </div>
        <Button
          size="sm"
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              const r = await criarEnsaioAction(congressoId, { dia, dias: Number(dias), quantidade: Number(quantidade) })
              setMsg(r)
              if (!r.erro && r.id) {
                toast.success(r.ok ?? "Ensaio criado.")
                router.push(`/painel/representacao/congressos/${r.id}`)
              }
            })
          }
        >
          {pendente ? "Montando o ensaio…" : "Criar o ensaio"}
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}

export function BotoesDoEnsaio({ congressoId }: { congressoId: string }) {
  const router = useRouter()
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={pendente}
        onClick={async () => {
          if (
            !(await confirmar({
              titulo: "Recomeçar o ensaio do zero?",
              descricao: "Tudo o que foi feito neste ensaio é apagado e um novo é montado, do mesmo congresso, no mesmo dia e com o mesmo número de pessoas. As fichas impressas deixam de valer.",
              confirmar: "Recomeçar",
            }))
          )
            return
          iniciar(async () => {
            const r = await recomecarEnsaioAction(congressoId)
            setMsg(r)
            if (!r.erro && r.id) {
              toast.success(r.ok ?? "Recomeçado.")
              router.push(`/painel/representacao/congressos/${r.id}`)
            }
          })
        }}
      >
        <RotateCcw />
        Recomeçar do zero
      </Button>
      <Button
        size="sm"
        variant="destructive"
        disabled={pendente}
        onClick={async () => {
          if (
            !(await confirmar({
              titulo: "Apagar o ensaio?",
              descricao: "O ensaio sai inteiro: participantes fictícios, presenças, propostas, moções, votações e as fotos anexadas. Não dá para desfazer. O congresso de verdade não muda.",
              confirmar: "Apagar o ensaio",
            }))
          )
            return
          iniciar(async () => {
            const r = await apagarEnsaioAction(congressoId)
            setMsg(r)
            if (!r.erro) {
              toast.success(r.ok ?? "Apagado.")
              router.push(r.voltarPara ?? "/painel/representacao/congressos")
            }
          })
        }}
      >
        <Trash2 />
        Apagar o ensaio
      </Button>
      <Aviso r={msg} />
    </div>
  )
}
