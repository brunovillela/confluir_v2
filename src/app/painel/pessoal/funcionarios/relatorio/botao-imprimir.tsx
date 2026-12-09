"use client"

import { useEffect, useRef } from "react"
import { Printer } from "lucide-react"

import { Button } from "@/components/ui/button"

import { registrarImpressaoFuncionarios } from "./actions"

/**
 * Imprime o relatório e registra a impressão no livro de exportações. Escuta
 * o "beforeprint" — pega também o Ctrl+P, não só o botão. Alguns navegadores
 * disparam o evento duas vezes por impressão: um registro a cada 10 s basta.
 */
export function BotaoImprimirRelatorio({ consulta, colunas, quantidade }: { consulta: string; colunas: string; quantidade: number }) {
  const ultimo = useRef(0)
  useEffect(() => {
    const aoImprimir = () => {
      const agora = Date.now()
      if (agora - ultimo.current < 10_000) return
      ultimo.current = agora
      void registrarImpressaoFuncionarios({ consulta, colunas, quantidade }).catch(() => {})
    }
    window.addEventListener("beforeprint", aoImprimir)
    return () => window.removeEventListener("beforeprint", aoImprimir)
  }, [consulta, colunas, quantidade])

  return (
    <Button type="button" variant="outline" onClick={() => window.print()} className="print:hidden">
      <Printer />
      Imprimir
    </Button>
  )
}
