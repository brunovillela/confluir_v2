"use client"

import { useState } from "react"

import { Input } from "@/components/ui/input"
import { PERIODOS } from "@/lib/atendimentos-relatorio"

/** Período pronto ou, em "Outro período", as datas De e Até. */
export function CampoPeriodo({
  periodo,
  de,
  ate,
  classeSelect,
}: {
  periodo: string
  de: string
  ate: string
  classeSelect: string
}) {
  const [atual, setAtual] = useState(periodo)
  return (
    <>
      <label className="grid gap-1 text-xs">
        Período
        <select name="periodo" value={atual} onChange={(e) => setAtual(e.target.value)} className={classeSelect}>
          {PERIODOS.map((x) => (
            <option key={x.chave} value={x.chave}>
              {x.rotulo}
            </option>
          ))}
        </select>
      </label>
      {atual === "outro" && (
        <>
          <label className="grid gap-1 text-xs">
            De
            <Input type="date" name="de" defaultValue={de} className="h-9 w-40" />
          </label>
          <label className="grid gap-1 text-xs">
            Até
            <Input type="date" name="ate" defaultValue={ate} className="h-9 w-40" />
          </label>
        </>
      )}
    </>
  )
}
