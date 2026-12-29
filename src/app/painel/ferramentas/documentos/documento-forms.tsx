"use client"

import { useActionState, useState } from "react"
import { Loader2, Upload } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { CampoArquivo } from "@/components/ui/campo-arquivo"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"

import {
  atualizarDocumentoAction,
  criarDocumentoAction,
  criarVersaoAction,
  incluirAcessoAction,
  prepararEnvioAction,
} from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { EstadoForm } from "@/lib/contas"
import { mensagemErro } from "@/lib/erro-amigavel"

const TETO = 20 * 1024 * 1024

/**
 * Leva o PDF direto ao armazenamento (sem o limite de 4 MB das actions) e
 * entrega à action só o caminho; o servidor confere o arquivo antes de usar.
 */
async function enviarArquivo(dados: FormData): Promise<string | null> {
  const arquivo = dados.get("arquivo")
  dados.delete("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) return null
  if (arquivo.type !== "application/pdf") return "O arquivo deve ser um PDF."
  if (arquivo.size > TETO) return "O arquivo deve ter no máximo 20 MB."
  const envio = await prepararEnvioAction()
  if (!envio.caminho || !envio.token) return envio.erro ?? "Não foi possível preparar o envio."
  const { createClient } = await import("@/lib/supabase/client")
  const { error } = await createClient()
    .storage.from("documentos")
    .uploadToSignedUrl(envio.caminho, envio.token, arquivo, { contentType: "application/pdf" })
  if (error) return `Não foi possível enviar o PDF: ${mensagemErro(error)}`
  dados.set("caminho", envio.caminho)
  return null
}

export const comArquivo =
  (acao: (prev: EstadoForm, dados: FormData) => Promise<EstadoForm>) =>
  async (prev: EstadoForm, dados: FormData): Promise<EstadoForm> => {
    const erro = await enviarArquivo(dados)
    return erro ? { erro } : acao(prev, dados)
  }

type Opcao = { id: string; nome: string | null }

/** Campos de vigência reusados no cadastro e na nova versão. */
function CamposVigencia({
  inicio,
  termino,
  semVigencia,
}: {
  inicio?: string | null
  termino?: string | null
  semVigencia?: boolean
}) {
  const [sem, setSem] = useState(semVigencia ?? false)
  return (
    <div className="grid gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="sem_vigencia"
          checked={sem}
          onChange={(e) => setSem(e.target.checked)}
          className="size-4 accent-primary"
        />
        Sem vigência definida (validade indeterminada)
      </label>
      {!sem && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="vigencia_inicio">Início da vigência</Label>
            <Input
              id="vigencia_inicio"
              name="vigencia_inicio"
              type="date"

              defaultValue={inicio ?? ""}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="vigencia_termino">Término da vigência</Label>
            <Input
              id="vigencia_termino"
              name="vigencia_termino"
              type="date"

              defaultValue={termino ?? ""}
            />
          </div>
        </div>
      )}
    </div>
  )
}

function CategoriasCheck({
  categorias,
  marcadas = [],
}: {
  categorias: Opcao[]
  marcadas?: string[]
}) {
  if (categorias.length === 0) {
    return (
      <p className="text-muted-foreground text-xs">
        Nenhuma categoria cadastrada ainda — crie em “Categorias”.
      </p>
    )
  }
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {categorias.map((c) => (
        <label key={c.id} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="categoria_id"
            value={c.id}
            defaultChecked={marcadas.includes(c.id)}
            className="size-4 accent-primary"
          />
          {c.nome ?? "(sem nome)"}
        </label>
      ))}
    </div>
  )
}

export function DocumentoForm({
  documento,
  categorias,
  aoCancelarHref,
}: {
  documento?: { id: string; documento: string | null; categoriaIds: string[]; controlado: boolean }
  categorias: Opcao[]
  aoCancelarHref: string
}) {
  const [estado, formAction, pendente] = useActionState(
    documento ? atualizarDocumentoAction : comArquivo(criarDocumentoAction),
    {}
  )
  const envio1 = useEnvioFormulario(formAction, estado)
  const novo = !documento

  return (
    <form action={formAction} {...envio1} className="grid gap-4">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {documento && (
        <input type="hidden" name="documento_id" value={documento.id} />
      )}

      {/* O título do controlado muda pela revisão, que passa por aprovação. */}
      {!documento?.controlado && (
        <div className="grid gap-1.5">
          <Label htmlFor="documento">Título do documento *</Label>
          <Input
            id="documento"
            name="documento"
            required
            defaultValue={documento?.documento ?? ""}
            placeholder="Ex.: Alvará de funcionamento da sede"
          />
        </div>
      )}

      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">Categorias</legend>
        <CategoriasCheck
          categorias={categorias}
          marcadas={documento?.categoriaIds}
        />
      </fieldset>

      {novo && (
        <fieldset className="grid gap-3 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">
            Primeiro arquivo (opcional)
          </legend>
          <div className="grid gap-1.5">
            <Label htmlFor="versao_nome">Nome da versão</Label>
            <Input
              id="versao_nome"
              name="versao_nome"
              placeholder="Ex.: Emissão 2024"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="arquivo">Arquivo</Label>
            <CampoArquivo
              id="arquivo"
              name="arquivo"
              accept="application/pdf"
              limite="até 20 MB"
            />
          </div>
          <CamposVigencia />
        </fieldset>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" asChild>
          <a href={aoCancelarHref}>Cancelar</a>
        </Button>
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          {novo ? "Criar documento" : "Salvar alterações"}
        </Button>
      </div>
    </form>
  )
}

export function NovaVersaoForm({ documentoId }: { documentoId: string }) {
  const [estado, formAction, pendente] = useActionState(comArquivo(criarVersaoAction), {})
  const envio2 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio2} className="grid gap-4">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="documento_id" value={documentoId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="versao_nome">Nome da versão</Label>
          <Input
            id="versao_nome"
            name="versao_nome"
            placeholder="Ex.: Renovação 2026"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="arquivo">Arquivo *</Label>
          <CampoArquivo
            id="arquivo"
            name="arquivo"
            accept="application/pdf"
            limite="até 20 MB"
            required
          />
        </div>
      </div>
      <CamposVigencia />
      <p className="text-muted-foreground text-xs">
        A nova versão passa a valer agora, ou na data de início, se ela for futura. A que está valendo continua guardada em Versões
        anteriores.
      </p>
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Upload />}
          Adicionar versão
        </Button>
      </div>
    </form>
  )
}

export function IncluirAcessoForm({
  documentoId,
  pessoas,
  departamentos,
}: {
  documentoId: string
  pessoas: { id: string; nome: string }[]
  departamentos: { id: string; nome: string }[]
}) {
  const [estado, formAction, pendente] = useActionState(incluirAcessoAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="documento_id" value={documentoId} />
      <div className="grid min-w-0 flex-1 gap-1.5">
        <Label htmlFor="alvo">Liberar para</Label>
        <SelectNativo id="alvo" name="alvo" required defaultValue="">
          <option value="">Escolha a pessoa ou o departamento</option>
          <optgroup label="Departamentos">
            {departamentos.map((d) => (
              <option key={d.id} value={`d:${d.id}`}>
                {d.nome}
              </option>
            ))}
          </optgroup>
          <optgroup label="Pessoas">
            {pessoas.map((p) => (
              <option key={p.id} value={`u:${p.id}`}>
                {p.nome}
              </option>
            ))}
          </optgroup>
        </SelectNativo>
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pendente}>
        {pendente && <Loader2 className="animate-spin" />}
        Liberar
      </Button>
      {estado.erro && (
        <p role="alert" className="text-destructive w-full text-xs">
          {estado.erro}
        </p>
      )}
    </form>
  )
}
