"use client"

import { useActionState } from "react"
import { Check, ExternalLink, FileText, Loader2, RefreshCw, RotateCcw, Save, Sparkles, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { DocumentoProcesso, EventoProcesso, Publicacao } from "@/lib/db/juridico-acompanhamento"
import { formatarData } from "@/lib/formato"
import { ROTULO_TIPO_EVENTO, TIPOS_EVENTO } from "@/lib/juridico-constantes"

import {
  buscarPublicacoesAction,
  criarEventoAction,
  excluirDocumentoAction,
  explicarPublicacaoAction,
  guardarDocumentoAction,
  mudarEventoAction,
} from "./acompanhamento-actions"

function Resposta({ estado }: { estado: { erro?: string; ok?: string } }) {
  if (estado.erro) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  }
  return estado.ok ? (
    <Alert variant="success">
      <AlertDescription>{estado.ok}</AlertDescription>
    </Alert>
  ) : null
}

export function BuscarPublicacoes({ processoId }: { processoId: string }) {
  const [estado, acao, pendente] = useActionState(buscarPublicacoesAction, {})
  return (
    <form action={acao} className="grid gap-2">
      <input type="hidden" name="processo_id" value={processoId} />
      <div>
        <Button type="submit" variant="outline" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          {pendente ? "Buscando…" : "Buscar publicações agora"}
        </Button>
      </div>
      <Resposta estado={estado} />
    </form>
  )
}

export function EventoForm({ processoId, publicacaoId }: { processoId: string; publicacaoId?: string }) {
  const [estado, acao, pendente] = useActionState(criarEventoAction, {})
  const envio = useEnvioFormulario(acao, estado)
  const id = (campo: string) => `${campo}-${publicacaoId ?? "novo"}`
  return (
    <form action={acao} {...envio} className="grid max-w-2xl gap-4">
      <input type="hidden" name="processo_id" value={processoId} />
      {publicacaoId && <input type="hidden" name="publicacao_id" value={publicacaoId} />}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor={id("tipo")}>Tipo *</Label>
          <SelectNativo id={id("tipo")} name="tipo" defaultValue={publicacaoId ? "prazo" : "andamento"}>
            {TIPOS_EVENTO.map((t) => (
              <option key={t} value={t}>
                {ROTULO_TIPO_EVENTO[t]}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={id("data")}>Data *</Label>
          <Input id={id("data")} name="data" type="date" required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={id("hora")}>Hora</Label>
          <Input id={id("hora")} name="hora" type="time" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={id("titulo")}>Do que se trata *</Label>
          <Input id={id("titulo")} name="titulo" required maxLength={200} placeholder="Ex.: Audiência de instrução" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={id("local")}>Local ou link</Label>
          <Input id={id("local")} name="local" />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id("descricao")}>Detalhes</Label>
        <Textarea id={id("descricao")} name="descricao" rows={2} />
      </div>
      <p className="text-muted-foreground text-xs">
        Audiências e prazos entram no resumo diário de vencimentos. A data do prazo é a que o advogado informar: o sistema
        não calcula prazo processual.
      </p>
      <Resposta estado={estado} />
      <div>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Incluir
        </Button>
      </div>
    </form>
  )
}

function ItemEvento({ evento, processoId, hoje }: { evento: EventoProcesso; processoId: string; hoje: string }) {
  const [estado, acao, pendente] = useActionState(mudarEventoAction, {})
  const compromisso = evento.tipo !== "andamento"
  const vencido = compromisso && !evento.concluido_em && evento.data < hoje
  return (
    <li className="grid gap-1 border-l-2 pl-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="tabular-nums">
          {formatarData(evento.data)}
          {evento.hora && ` às ${evento.hora.slice(0, 5)}`}
        </span>
        <Badge variant={vencido ? "destructive" : compromisso && !evento.concluido_em ? "warning" : "outline"}>
          {ROTULO_TIPO_EVENTO[evento.tipo]}
          {evento.concluido_em ? " · concluído" : vencido ? " · data passou" : ""}
        </Badge>
      </div>
      <p className="text-sm font-medium">{evento.titulo}</p>
      {evento.local && <p className="text-muted-foreground text-xs break-words">{evento.local}</p>}
      {evento.descricao && <p className="text-sm whitespace-pre-line">{evento.descricao}</p>}
      <div className="flex flex-wrap gap-1">
        {compromisso && (
          <form action={acao}>
            <input type="hidden" name="evento_id" value={evento.id} />
            <input type="hidden" name="processo_id" value={processoId} />
            <input type="hidden" name="acao" value={evento.concluido_em ? "reabrir" : "concluir"} />
            <Button type="submit" variant="ghost" size="sm" disabled={pendente}>
              {evento.concluido_em ? <RotateCcw /> : <Check />}
              {evento.concluido_em ? "Reabrir" : "Concluir"}
            </Button>
          </form>
        )}
        <form action={acao} onSubmit={(e) => confirmarEnvio(e, `Excluir "${evento.titulo}" da linha do tempo?`)}>
          <input type="hidden" name="evento_id" value={evento.id} />
          <input type="hidden" name="processo_id" value={processoId} />
          <input type="hidden" name="acao" value="excluir" />
          <Button type="submit" variant="ghost" size="sm" disabled={pendente}>
            <Trash2 />
            Excluir
          </Button>
        </form>
      </div>
      <Resposta estado={estado} />
    </li>
  )
}

function ItemPublicacao({ publicacao: p, processoId }: { publicacao: Publicacao; processoId: string }) {
  const [estado, acao, pendente] = useActionState(explicarPublicacaoAction, {})
  return (
    <li className="border-primary/40 grid gap-2 border-l-2 pl-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="tabular-nums">{formatarData(p.disponibilizada_em)}</span>
        <Badge variant={p.cancelada ? "outline" : "secondary"}>
          {p.cancelada ? "Publicação cancelada" : "Publicação"}
        </Badge>
        <span className="text-muted-foreground">{[p.tribunal, p.orgao].filter(Boolean).join(" · ")}</span>
      </div>
      <p className="text-sm font-medium">
        {[p.tipo_comunicacao, p.tipo_documento].filter(Boolean).join(" · ") || "Comunicação do tribunal"}
      </p>
      {p.explicacao && (
        <div className="bg-muted/50 rounded-lg p-3 text-sm">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium">
            <Sparkles className="size-3.5" />
            Explicação feita por IA. Confira com o advogado antes de decidir.
          </p>
          <p className="whitespace-pre-line">{p.explicacao}</p>
        </div>
      )}
      <details className="text-sm">
        <summary className="text-primary cursor-pointer text-xs hover:underline">Ler a publicação</summary>
        <div className="mt-2 grid gap-3">
          <p className="max-h-96 overflow-y-auto rounded-lg border p-3 break-words whitespace-pre-line">
            {p.texto || "Esta publicação veio sem texto. Abra o documento no tribunal."}
          </p>
          {p.partes.length > 0 && (
            <p className="text-muted-foreground text-xs">Destinatários: {p.partes.map((x) => x.nome).join(", ")}</p>
          )}
          {p.advogados.length > 0 && (
            <p className="text-muted-foreground text-xs">
              Advogados: {p.advogados.map((x) => (x.oab ? `${x.nome} (OAB ${x.oab})` : x.nome)).join(", ")}
            </p>
          )}
        </div>
      </details>
      {!p.cancelada && (
        <details className="text-sm">
          <summary className="text-primary cursor-pointer text-xs hover:underline">
            Anotar prazo ou audiência desta publicação
          </summary>
          <div className="mt-3">
            <EventoForm processoId={processoId} publicacaoId={p.id} />
          </div>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {p.link && (
          <Button variant="ghost" size="sm" asChild>
            <a href={p.link} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              Abrir no tribunal
            </a>
          </Button>
        )}
        {!p.explicacao && p.texto && (
          <form action={acao}>
            <input type="hidden" name="publicacao_id" value={p.id} />
            <Button type="submit" variant="ghost" size="sm" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {pendente ? "Lendo…" : "Explicar em linguagem simples"}
            </Button>
          </form>
        )}
      </div>
      <Resposta estado={estado} />
    </li>
  )
}

/** Publicações e registros da equipe numa ordem só, do mais recente ao mais antigo. */
export function LinhaDoTempo({
  processoId,
  publicacoes,
  eventos,
  hoje,
}: {
  processoId: string
  publicacoes: Publicacao[]
  eventos: EventoProcesso[]
  hoje: string
}) {
  const itens = [
    ...publicacoes.map((p) => ({ data: p.disponibilizada_em, chave: p.id, no: <ItemPublicacao key={p.id} publicacao={p} processoId={processoId} /> })),
    ...eventos.map((e) => ({ data: e.data, chave: e.id, no: <ItemEvento key={e.id} evento={e} processoId={processoId} hoje={hoje} /> })),
  ].sort((a, b) => b.data.localeCompare(a.data))
  return <ol className="grid gap-5">{itens.map((i) => i.no)}</ol>
}

function ItemDocumento({ documento: d, processoId }: { documento: DocumentoProcesso; processoId: string }) {
  const [estado, acao, pendente] = useActionState(excluirDocumentoAction, {})
  return (
    <li className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-sm">
          <FileText className="text-muted-foreground size-4 shrink-0" />
          {d.url ? (
            <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-primary truncate hover:underline">
              {d.nome}
            </a>
          ) : (
            <span className="truncate">{d.nome}</span>
          )}
          <span className="text-muted-foreground shrink-0 text-xs">{formatarData(d.created_at)}</span>
        </span>
        <form action={acao} onSubmit={(e) => confirmarEnvio(e, `Excluir o documento "${d.nome}"? O arquivo é apagado.`)}>
          <input type="hidden" name="documento_id" value={d.id} />
          <input type="hidden" name="processo_id" value={processoId} />
          <Button type="submit" variant="ghost" size="sm" disabled={pendente} aria-label={`Excluir ${d.nome}`}>
            <Trash2 />
          </Button>
        </form>
      </div>
      <Resposta estado={estado} />
    </li>
  )
}

export function Documentos({ processoId, documentos }: { processoId: string; documentos: DocumentoProcesso[] }) {
  const [estado, acao, pendente] = useActionState(guardarDocumentoAction, {})
  const envio = useEnvioFormulario(acao, estado)
  return (
    <div className="grid gap-4">
      {documentos.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhum documento guardado.</p>
      ) : (
        <ul className="grid gap-2">
          {documentos.map((d) => (
            <ItemDocumento key={d.id} documento={d} processoId={processoId} />
          ))}
        </ul>
      )}
      <form action={acao} {...envio} className="grid gap-3 border-t pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <input type="hidden" name="processo_id" value={processoId} />
        <div className="grid gap-1.5">
          <Label htmlFor="doc-nome">Nome do documento</Label>
          <Input id="doc-nome" name="nome" maxLength={200} placeholder="Ex.: Petição inicial" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="doc-arquivo">Arquivo (PDF ou imagem, até 4 MB) *</Label>
          <Input id="doc-arquivo" name="arquivo" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required />
        </div>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Guardar
        </Button>
      </form>
      <Resposta estado={estado} />
    </div>
  )
}
