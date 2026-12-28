"use client"

import { useActionState, useId, useState } from "react"
import { Loader2, Save, Send } from "lucide-react"

import { EditorOficio } from "@/components/editor-oficio"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { finalidadeTipo, partesDoTipo, rotuloTipo, TIPOS_REDIGIDOS, type TipoControlado } from "@/lib/documentos-constantes"

import { criarControladoAction, enviarRevisaoAction, salvarCabecalhoAction, salvarParteAction } from "./actions"

type Opcao = { id: string; nome: string }

function Departamentos({ opcoes, marcados = [] }: { opcoes: Opcao[]; marcados?: string[] }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Departamentos abrangidos *</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {opcoes.map((d) => (
          <label key={d.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="departamento_id" value={d.id} defaultChecked={marcados.includes(d.id)} className="accent-primary size-4" />
            {d.nome}
          </label>
        ))}
      </div>
      <p className="text-muted-foreground text-xs">
        Com um departamento, aprova a coordenação dele. Com mais de um, quem ocupa o cargo máximo da entidade.
      </p>
    </fieldset>
  )
}

function Erro({ texto }: { texto?: string }) {
  return texto ? (
    <Alert variant="destructive">
      <AlertDescription>{texto}</AlertDescription>
    </Alert>
  ) : null
}

export function NovoControladoForm({ departamentos, aoCancelarHref }: { departamentos: Opcao[]; aoCancelarHref: string }) {
  const [estado, formAction, pendente] = useActionState(criarControladoAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  const [tipo, setTipo] = useState<TipoControlado | "">("")
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <Erro texto={estado.erro} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="tipo">Tipo *</Label>
          <SelectNativo id="tipo" name="tipo" required value={tipo} onChange={(e) => setTipo(e.target.value as TipoControlado | "")}>
            <option value="">Escolha o tipo</option>
            {TIPOS_REDIGIDOS.map((t) => (
              <option key={t} value={t}>
                {rotuloTipo(t)}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="codigo">Código</Label>
          <Input id="codigo" name="codigo" maxLength={60}  />
          <p className="text-muted-foreground text-xs">Pode ficar para depois; é exigido no envio para aprovação.</p>
        </div>
      </div>
      {tipo && (
        <p className="text-muted-foreground text-sm">
          {finalidadeTipo(tipo)}. Partes: {partesDoTipo(tipo).map((p) => p.titulo).join(", ")}.
        </p>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="titulo">Título *</Label>
        <Input id="titulo" name="titulo" required maxLength={200} />
      </div>
      <Departamentos opcoes={departamentos} />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="restrito" className="accent-primary mt-0.5 size-4" />
        <span>
          Acesso restrito
          <span className="text-muted-foreground block text-xs">Só abre para você, para quem aprova e para quem for liberado na página do documento.</span>
        </span>
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" asChild>
          <a href={aoCancelarHref}>Cancelar</a>
        </Button>
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Criar e escrever
        </Button>
      </div>
    </form>
  )
}

type Parte = { chave: string; titulo: string; texto: string | null; omitida: boolean; carimbo: string }

/** O rascunho inteiro: identificação, partes e envio. Cada parte é salva à parte. */
export function EditorRascunho({
  documentoId,
  versaoId,
  titulo,
  codigo,
  motivo,
  pedeMotivo,
  departamentos,
  marcados,
  partes,
  faltas,
  aprovador,
  bloqueio,
  hash,
}: {
  documentoId: string
  versaoId: string
  titulo: string
  codigo: string | null
  motivo: string | null
  /** Da revisão 01 em diante. */
  pedeMotivo: boolean
  departamentos: Opcao[]
  marcados: string[]
  partes: Parte[]
  faltas: string[]
  aprovador: string | null
  bloqueio: string | null
  hash: string
}) {
  const [alteradas, setAlteradas] = useState<ReadonlySet<string>>(new Set())
  const marcar = (chave: string, alterada: boolean) =>
    setAlteradas((antes) => {
      if (antes.has(chave) === alterada) return antes
      const novo = new Set(antes)
      if (alterada) novo.add(chave)
      else novo.delete(chave)
      return novo
    })
  const ids = { documentoId, versaoId }
  return (
    <>
      <Card>
        <CardContent>
          <Cabecalho {...ids} {...{ titulo, codigo, motivo, pedeMotivo, departamentos, marcados }} aoMudar={(a) => marcar("_", a)} />
        </CardContent>
      </Card>
      {partes.map((p, i) => (
        <ParteForm key={p.chave} {...ids} parte={p} numero={i + 1} alterada={alteradas.has(p.chave)} aoMudar={(a) => marcar(p.chave, a)} />
      ))}
      <Card>
        <CardContent>
          <Envio {...ids} {...{ faltas, aprovador, bloqueio, hash }} semSalvar={alteradas.size} />
        </CardContent>
      </Card>
    </>
  )
}

/** Avisa o pai depois de salvar: a action devolve "ok" e a tela deixa de ter alteração pendente. */
function useSalvar(
  acao: typeof salvarParteAction,
  aoMudar: (alterada: boolean) => void
): [{ ok?: string; erro?: string }, (d: FormData) => void, boolean] {
  return useActionState(async (prev: { ok?: string; erro?: string }, dados: FormData) => {
    const r = await acao(prev, dados)
    if (!r.erro) aoMudar(false)
    return r
  }, {})
}

function Cabecalho({
  documentoId,
  versaoId,
  titulo,
  codigo,
  motivo,
  pedeMotivo,
  departamentos,
  marcados,
  aoMudar,
}: {
  documentoId: string
  versaoId: string
  titulo: string
  codigo: string | null
  motivo: string | null
  pedeMotivo: boolean
  departamentos: Opcao[]
  marcados: string[]
  aoMudar: (alterada: boolean) => void
}) {
  const [estado, formAction, pendente] = useSalvar(salvarCabecalhoAction, aoMudar)
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  return (
    <form action={formAction} {...envio} onChange={() => aoMudar(true)} className="grid gap-4">
      <h2 className="font-semibold">Identificação</h2>
      <Erro texto={estado.erro} />
      <input type="hidden" name="documento_id" value={documentoId} />
      <input type="hidden" name="versao_id" value={versaoId} />
      <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
        <div className="grid gap-1.5">
          <Label htmlFor="titulo">Título *</Label>
          <Input id="titulo" name="titulo" required maxLength={200} defaultValue={titulo} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="codigo">Código *</Label>
          <Input id="codigo" name="codigo" maxLength={60} defaultValue={codigo ?? ""} />
        </div>
      </div>
      {pedeMotivo && (
        <div className="grid gap-1.5">
          <Label htmlFor="motivo">Motivo da revisão *</Label>
          <Textarea id="motivo" name="motivo" rows={2} required defaultValue={motivo ?? ""} />
        </div>
      )}
      <Departamentos opcoes={departamentos} marcados={marcados} />
      <div>
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar identificação
        </Button>
      </div>
    </form>
  )
}

function ParteForm({
  documentoId,
  versaoId,
  parte,
  numero,
  alterada,
  aoMudar,
}: {
  documentoId: string
  versaoId: string
  parte: Parte
  numero: number
  alterada: boolean
  aoMudar: (alterada: boolean) => void
}) {
  const [estado, formAction, pendente] = useSalvar(salvarParteAction, aoMudar)
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  const [omitida, setOmitida] = useState(parte.omitida)
  const id = useId()
  return (
    <Card>
      <CardContent>
        <form action={formAction} {...envio} onInput={() => aoMudar(true)} className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={id} className="font-semibold">
              {numero}. {parte.titulo}
            </h2>
            {alterada ? (
              <Badge variant="warning">Não salva</Badge>
            ) : parte.omitida ? (
              <Badge variant="outline">Não se aplica</Badge>
            ) : parte.texto ? (
              <Badge variant="success">Escrita</Badge>
            ) : (
              <Badge variant="secondary">Vazia</Badge>
            )}
          </div>
          <Erro texto={estado.erro} />
          <input type="hidden" name="documento_id" value={documentoId} />
          <input type="hidden" name="versao_id" value={versaoId} />
          <input type="hidden" name="chave" value={parte.chave} />
          <input type="hidden" name="carimbo" value={parte.carimbo} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="omitida" checked={omitida} onChange={(e) => setOmitida(e.target.checked)} className="accent-primary size-4" />
            Não se aplica a este documento
          </label>
          <div hidden={omitida}>
            <EditorOficio name="texto" valorInicial={parte.texto} rotuloId={id} />
          </div>
          <div>
            <Button type="submit" size="sm" variant="outline" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <Save />}
              Salvar parte
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function Envio({
  documentoId,
  versaoId,
  faltas,
  aprovador,
  bloqueio,
  hash,
  semSalvar,
}: {
  documentoId: string
  versaoId: string
  faltas: string[]
  aprovador: string | null
  bloqueio: string | null
  hash: string
  semSalvar: number
}) {
  const [estado, formAction, pendente] = useActionState(enviarRevisaoAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(e, {
        titulo: "Enviar para aprovação?",
        descricao: "Enquanto a revisão estiver em aprovação, o texto não muda. Dá para retirá-la da aprovação se precisar corrigir algo.",
        confirmar: "Enviar",
      }),
  })
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <h2 className="font-semibold">Enviar para aprovação</h2>
      <Erro texto={estado.erro} />
      <input type="hidden" name="documento_id" value={documentoId} />
      <input type="hidden" name="versao_id" value={versaoId} />
      <input type="hidden" name="hash" value={hash} />
      {aprovador && <p className="text-sm">{aprovador}</p>}
      {bloqueio && (
        <Alert variant="warning">
          <AlertDescription>Não há quem aprove: {bloqueio}</AlertDescription>
        </Alert>
      )}
      {semSalvar > 0 && <p className="text-warning-fg text-sm">Há alterações não salvas. Salve antes de enviar.</p>}
      {faltas.length > 0 && (
        <div className="text-sm">
          <p>Falta para enviar:</p>
          <ul className="text-muted-foreground mt-1 list-disc pl-5">
            {faltas.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <Button type="submit" disabled={pendente || faltas.length > 0 || semSalvar > 0 || Boolean(bloqueio)}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Enviar para aprovação
        </Button>
      </div>
    </form>
  )
}
