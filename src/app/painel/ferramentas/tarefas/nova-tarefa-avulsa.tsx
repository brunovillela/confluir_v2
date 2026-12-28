"use client"

import { type ReactNode, useState } from "react"
import { Plus, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { type OpcaoPessoa } from "@/lib/db/nucleo"

import { AdicionarTarefa } from "./tarefa-forms"

/**
 * O botão "Nova tarefa avulsa" na linha das visões. O formulário só aparece
 * quando pedido e continua aberto depois de adicionar, para lançar várias.
 */
export function NovaTarefaAvulsa({ pessoas, children }: { pessoas: OpcaoPessoa[]; children: ReactNode }) {
  const [aberto, setAberto] = useState(false)
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {children}
        <Button type="button" size="sm" variant={aberto ? "ghost" : "default"} aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
          {aberto ? <X /> : <Plus />}
          {aberto ? "Fechar" : "Nova tarefa avulsa"}
        </Button>
      </div>
      {aberto && (
        <Card>
          <CardContent>
            <AdicionarTarefa pessoas={pessoas} />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
