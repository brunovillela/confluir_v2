"use client"

import { useRef, useState } from "react"
import { Loader2, Sparkles } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { iniciarVerificacaoAction, prepararEnvioVerificacaoAction } from "./actions"
import { ACEITA_LISTA, tipoDoArquivoLista } from "@/lib/arquivo-lista"
import { mensagemErro } from "@/lib/erro-amigavel"

const MAX_ARQUIVO = 25 * 1024 * 1024
const MAX_VISAO = 20 * 1024 * 1024

/**
 * O arquivo sobe direto ao armazenamento (sem o teto de 4 MB das actions); a
 * leitura pela IA roda em segundo plano e a tela da verificação mostra o
 * andamento — dá para sair e voltar depois.
 */
export function EnviarLista() {
  const entrada = useRef<HTMLInputElement>(null)
  const [etapa, setEtapa] = useState<"parado" | "enviando" | "iniciando">("parado")
  const [erro, setErro] = useState<string | null>(null)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    const arquivo = entrada.current?.files?.[0]
    setErro(null)
    if (!arquivo) return setErro("Escolha o arquivo da lista (planilha, CSV, PDF, imagem ou Word).")
    if (arquivo.size > MAX_ARQUIVO) return setErro("Arquivo grande demais — até 25 MB. Divida a lista.")
    if (/^image\//.test(arquivo.type) && arquivo.size > MAX_VISAO) {
      return setErro("Imagem grande demais para a leitura — até 20 MB.")
    }
    setEtapa("enviando")
    try {
      const envio = await prepararEnvioVerificacaoAction(arquivo.name, arquivo.size)
      if (envio.erro || !envio.caminho || !envio.token) {
        setErro(envio.erro ?? "Não foi possível preparar o envio.")
        return
      }
      const { createClient } = await import("@/lib/supabase/client")
      const { error } = await createClient()
        .storage.from("listas-trabalhadores")
        .uploadToSignedUrl(envio.caminho, envio.token, arquivo, { contentType: tipoDoArquivoLista(arquivo) })
      if (error) {
        setErro(`Falha ao enviar o arquivo: ${mensagemErro(error)}`)
        return
      }
      setEtapa("iniciando")
      // Redireciona para o lote; só volta aqui se der erro.
      const r = await iniciarVerificacaoAction({ caminho: envio.caminho, arquivo: arquivo.name })
      if (r?.erro) setErro(r.erro)
    } finally {
      setEtapa("parado")
    }
  }

  const ocupado = etapa !== "parado"

  return (
    <form onSubmit={enviar} className="grid gap-4">
      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}
      <div className="grid max-w-xl gap-1.5">
        <Label htmlFor="arquivo">Lista de pessoas *</Label>
        <Input
          ref={entrada}
          id="arquivo"
          name="arquivo"
          type="file"
          required
          limite="até 25 MB (foto e PDF escaneado: 20 MB)"
          accept={ACEITA_LISTA}
        />
        <p className="text-muted-foreground text-xs">
          Planilha (Excel, ODS), CSV ou TXT, PDF (inclusive escaneado), foto ou documento do Word (.docx, .doc),
          ODT ou RTF. Quanto mais dados a lista tiver (CPF, matrícula, nascimento), mais segura a conferência.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={ocupado}>
          {ocupado ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {etapa === "enviando" ? "Enviando o arquivo…" : etapa === "iniciando" ? "Abrindo…" : "Verificar a lista"}
        </Button>
        <span className="text-muted-foreground text-sm">
          A IA lê em segundo plano: a tela da verificação mostra o andamento e você pode sair e voltar.
        </span>
      </div>
    </form>
  )
}
