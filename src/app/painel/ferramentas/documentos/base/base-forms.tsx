"use client"

import { useActionState, useState } from "react"
import { useRouter } from "next/navigation"
import { Check, Loader2, Plus, ScanText, Upload } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { CampoArquivo } from "@/components/ui/campo-arquivo"
import { Card, CardContent } from "@/components/ui/card"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { EstadoForm } from "@/lib/contas"
import { ROTULO_FONTE, TIPOS_FONTE_DOCUMENTO, type TipoFonte } from "@/lib/documentos-base"

import { comArquivo } from "../documento-forms"
import { conferirPaginaAction, enviarFonteAction, incluirFonteAction, lerPorIAAction } from "./actions"

type Opcao = { id: string; nome: string }

function Retorno({ estado }: { estado: EstadoForm }) {
  const texto = estado.erro ?? estado.ok
  return texto ? (
    <Alert variant={estado.erro ? "destructive" : "success"}>
      <AlertDescription>{texto}</AlertDescription>
    </Alert>
  ) : null
}

/** Põe na Base o que já está no sistema: documento, acordo ou deliberação. */
export function IncluirForm({ documentos, acordos, deliberacoes }: { documentos: Opcao[]; acordos: Opcao[]; deliberacoes: Opcao[] }) {
  const [estado, formAction, pendente] = useActionState(incluirFonteAction, {} as EstadoForm)
  const envio = useEnvioFormulario(formAction, estado)
  const [tipo, setTipo] = useState<TipoFonte>("estatuto")
  const opcoes = tipo === "acordo" ? acordos : tipo === "deliberacao" ? deliberacoes : documentos
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <div>
        <h2 className="font-semibold">Incluir o que já está no sistema</h2>
        <p className="text-muted-foreground text-sm">Só a ligação entra na Base; o original continua onde está.</p>
      </div>
      <Retorno estado={estado} />
      <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
        <div className="grid gap-1.5">
          <Label htmlFor="fonte-tipo">Tipo *</Label>
          <SelectNativo id="fonte-tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoFonte)}>
            {(Object.keys(ROTULO_FONTE) as TipoFonte[]).map((t) => (
              <option key={t} value={t}>
                {ROTULO_FONTE[t]}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fonte-item">
            {tipo === "acordo" ? "Acordo vigente" : tipo === "deliberacao" ? "Deliberação de sigilo livre" : "Documento já guardado"} *
          </Label>
          <SelectNativo key={tipo} id="fonte-item" name="item" required defaultValue="">
            <option value="">{opcoes.length ? "Escolha" : "Nada a incluir"}</option>
            {opcoes.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
      </div>
      <div>
        <Button type="submit" size="sm" disabled={pendente || opcoes.length === 0}>
          {pendente ? <Loader2 className="animate-spin" /> : <Plus />}
          Incluir na Base
        </Button>
      </div>
    </form>
  )
}

const enviarComArquivo = comArquivo(enviarFonteAction)

/** Arquivo que ainda não está em Documentos: guarda lá e põe na Base. */
export function EnviarForm() {
  const [estado, formAction, pendente] = useActionState(enviarComArquivo, {} as EstadoForm)
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <div>
        <h2 className="font-semibold">Enviar um arquivo novo</h2>
        <p className="text-muted-foreground text-sm">O PDF também fica guardado em Documentos, como os demais.</p>
      </div>
      <Retorno estado={estado} />
      <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
        <div className="grid gap-1.5">
          <Label htmlFor="envio-tipo">Tipo *</Label>
          <SelectNativo id="envio-tipo" name="tipo" defaultValue="regimento">
            {TIPOS_FONTE_DOCUMENTO.map((t) => (
              <option key={t} value={t}>
                {ROTULO_FONTE[t]}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="envio-titulo">Título *</Label>
          <Input id="envio-titulo" name="titulo" required maxLength={200} />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="envio-arquivo">PDF *</Label>
        <CampoArquivo id="envio-arquivo" name="arquivo" accept="application/pdf" limite="até 20 MB" required />
      </div>
      <div>
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Upload />}
          Enviar e ler
        </Button>
      </div>
    </form>
  )
}

/** Leitura das páginas digitalizadas, em rodadas curtas até acabar. */
export function LeituraPorIA({ versaoId, porLer }: { versaoId: string; porLer: number }) {
  const router = useRouter()
  const [feitas, setFeitas] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [total, setTotal] = useState(porLer)
  async function ler() {
    setErro(null)
    setTotal(porLer)
    setFeitas(0)
    try {
      for (let soma = 0; ;) {
        const r = await lerPorIAAction(versaoId)
        if (r.erro) {
          setErro(r.erro)
          break
        }
        soma += r.lidas ?? 0
        setFeitas(soma)
        if (!r.lidas || !r.restantes) break
      }
    } catch {
      setErro("A leitura foi interrompida. O que já foi lido está salvo; clique de novo para continuar.")
    }
    setFeitas(null)
    router.refresh()
  }
  return (
    <div className="grid gap-2">
      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" onClick={ler} disabled={feitas !== null}>
          {feitas !== null ? <Loader2 className="animate-spin" /> : <ScanText />}
          Ler com IA
        </Button>
        {feitas !== null && (
          <span className="text-muted-foreground text-sm" role="status">
            {feitas} de {total} páginas lidas. Deixe esta tela aberta.
          </span>
        )}
      </div>
    </div>
  )
}

export function PaginaForm({
  versaoId,
  pagina,
  texto,
  porIA,
  conferencia,
}: {
  versaoId: string
  pagina: number
  texto: string | null
  porIA: boolean
  /** Quem conferiu e quando; null = falta conferir. */
  conferencia: string | null
}) {
  const [estado, formAction, pendente] = useActionState(conferirPaginaAction, {} as EstadoForm)
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  const router = useRouter()
  const [relendo, setRelendo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  async function reler() {
    if (
      texto &&
      !(await confirmar({
        titulo: "Ler de novo com IA?",
        descricao: "O texto atual desta página é trocado, e ela precisa ser conferida de novo.",
        confirmar: "Ler de novo",
      }))
    )
      return
    setErro(null)
    setRelendo(true)
    try {
      const r = await lerPorIAAction(versaoId, pagina)
      if (r.erro) setErro(r.erro)
      else router.refresh()
    } catch {
      setErro("Não foi possível ler a página. Tente de novo.")
    }
    setRelendo(false)
  }
  const id = `pagina-${pagina}`
  return (
    <Card>
      <CardContent>
        <form action={formAction} {...envio} className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor={id} className="font-semibold">
              Página {pagina}
            </Label>
            <div className="flex flex-wrap gap-2">
              {porIA && <Badge variant="outline">Lida por IA</Badge>}
              {conferencia ? (
                <Badge variant="success">Conferida</Badge>
              ) : (
                <Badge variant="warning">{texto === null ? "Falta ler" : "Falta conferir"}</Badge>
              )}
            </div>
          </div>
          {(erro || estado.erro) && (
            <Alert variant="destructive">
              <AlertDescription>{erro ?? estado.erro}</AlertDescription>
            </Alert>
          )}
          <input type="hidden" name="versao_id" value={versaoId} />
          <input type="hidden" name="pagina" value={pagina} />
          {porIA && texto === "" && !conferencia && (
            <p className="text-warning-fg text-sm">A IA não encontrou texto nesta página. Confira no PDF se ela está mesmo em branco.</p>
          )}
          {/* A chave refaz o campo quando a página é lida de novo. */}
          <Textarea
            key={texto ?? ""}
            id={id}
            name="texto"
            rows={Math.min(16, Math.max(4, Math.ceil((texto?.length ?? 0) / 110)))}
            defaultValue={texto ?? ""}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" variant="outline" disabled={pendente || relendo}>
              {pendente ? <Loader2 className="animate-spin" /> : <Check />}
              {conferencia ? "Salvar correção" : "Salvar como conferida"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={reler} disabled={pendente || relendo}>
              {relendo ? <Loader2 className="animate-spin" /> : <ScanText />}
              Ler esta página com IA
            </Button>
            {conferencia && <span className="text-muted-foreground text-xs">{conferencia}</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
