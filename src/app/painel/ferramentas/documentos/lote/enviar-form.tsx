"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Upload } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { CampoArquivo } from "@/components/ui/campo-arquivo"
import { Label } from "@/components/ui/label"
import { MAXIMO_DO_LOTE } from "@/lib/documentos-guarda"
import { mensagemErro } from "@/lib/erro-amigavel"

import { prepararEnvioAction } from "../actions"
import { criarLoteAction, registrarArquivoAction } from "./actions"

const TETO = 20 * 1024 * 1024

async function enviarUm(loteId: string, arquivo: File): Promise<string | null> {
  try {
    const envio = await prepararEnvioAction()
    if (!envio.caminho || !envio.token) return envio.erro ?? "Não foi possível preparar o envio."
    const { createClient } = await import("@/lib/supabase/client")
    const { error } = await createClient()
      .storage.from("documentos")
      .uploadToSignedUrl(envio.caminho, envio.token, arquivo, { contentType: "application/pdf" })
    if (error) return mensagemErro(error)
    return (await registrarArquivoAction(loteId, arquivo.name, envio.caminho)).erro ?? null
  } catch (e) {
    return mensagemErro(e)
  }
}

export function EnviarLoteForm() {
  const router = useRouter()
  const [erro, setErro] = useState<string | null>(null)
  const [falhas, setFalhas] = useState<string[]>([])
  const [loteId, setLoteId] = useState<string | null>(null)
  const [andamento, setAndamento] = useState<{ feitos: number; total: number } | null>(null)

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const dados = new FormData(e.currentTarget)
    const arquivos = dados.getAll("arquivos").filter((a): a is File => a instanceof File && a.size > 0)
    setErro(null)
    setFalhas([])
    if (arquivos.length === 0) return setErro("Escolha pelo menos um PDF.")
    if (arquivos.length > MAXIMO_DO_LOTE) return setErro(`Escolha até ${MAXIMO_DO_LOTE} arquivos por vez. Você escolheu ${arquivos.length}.`)
    const ruins = arquivos.filter((a) => a.type !== "application/pdf" || a.size > TETO)
    if (ruins.length > 0) return setErro(`Só entram PDFs de até 20 MB. Tire da seleção: ${ruins.map((a) => a.name).join(", ")}.`)

    setAndamento({ feitos: 0, total: arquivos.length })
    const lote = await criarLoteAction(dados.get("com_ia") === "on").catch((x) => ({ id: undefined, erro: mensagemErro(x) }))
    if (!lote.id) {
      setAndamento(null)
      return setErro(lote.erro ?? "Não foi possível começar o envio.")
    }
    const erros: string[] = []
    let feitos = 0
    for (const arquivo of arquivos) {
      const falha = await enviarUm(lote.id, arquivo)
      if (falha) erros.push(`${arquivo.name}: ${falha}`)
      setAndamento({ feitos: ++feitos, total: arquivos.length })
    }
    if (erros.length === 0) return router.push(`/painel/ferramentas/documentos/lote/${lote.id}`)
    setAndamento(null)
    setFalhas(erros)
    // Com algum arquivo guardado, a pessoa segue com ele e reenvia só os outros.
    setLoteId(erros.length < arquivos.length ? lote.id : null)
  }

  return (
    <form onSubmit={enviar} className="grid gap-4">
      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}
      {falhas.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>
            <p>Estes arquivos não foram enviados:</p>
            <ul className="list-disc pl-5">
              {falhas.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            {loteId && (
              <Button type="button" size="sm" variant="outline" className="mt-2" onClick={() => router.push(`/painel/ferramentas/documentos/lote/${loteId}`)}>
                Conferir os que chegaram
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="arquivos">Arquivos em PDF *</Label>
        <CampoArquivo id="arquivos" name="arquivos" accept="application/pdf" limite={`até ${MAXIMO_DO_LOTE} arquivos de 20 MB`} multiple disabled={andamento !== null} />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="com_ia" defaultChecked disabled={andamento !== null} className="accent-primary mt-0.5 size-4" />
        <span>
          Ler com a IA e sugerir título, categoria e vigência
          <span className="text-muted-foreground block text-xs">Desmarque se houver arquivo sigiloso: o conteúdo é enviado à IA para a leitura.</span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={andamento !== null}>
          {andamento ? <Loader2 className="animate-spin" /> : <Upload />}
          Enviar arquivos
        </Button>
        {andamento && (
          <p role="status" className="text-muted-foreground text-sm">
            {andamento.feitos} de {andamento.total} enviados. Não feche esta página.
          </p>
        )}
      </div>
    </form>
  )
}
