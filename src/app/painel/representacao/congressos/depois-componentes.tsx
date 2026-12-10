"use client"

import { useState, useTransition } from "react"
import { ArrowDown, ArrowUp, Copy, ListPlus, Pencil, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { opcoesDaPergunta, ROTULO_TIPO_PERGUNTA, type Pergunta, type TipoPergunta } from "@/lib/congressos/pesquisa"
import { responderPesquisaAction } from "@/app/congresso/eu/[token]/actions"

import { copiarPerguntasAction, excluirPerguntaAction, moverPerguntaAction, salvarPerguntaAction, usarPerguntasPadraoAction } from "./depois-actions"

type Resp = { erro?: string; ok?: string }

function Aviso({ r }: { r: Resp | null }) {
  if (!r) return null
  return (
    <div role="status" className={`text-sm ${r.erro ? "text-destructive" : "text-success-fg"}`}>
      {r.erro ?? r.ok}
    </div>
  )
}

// ── Painel: perguntas ────────────────────────────────────────────────────────

/** Começar pelas perguntas padrão ou copiar de outra edição (para comparar as médias). */
export function ComecarPesquisa({ congressoId, edicoes }: { congressoId: string; edicoes: { id: string; nome: string; perguntas: number }[] }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [origem, setOrigem] = useState(edicoes[0]?.id ?? "")
  const [pendente, iniciar] = useTransition()
  const fazer = (f: () => Promise<Resp>) =>
    iniciar(async () => {
      const r = await f()
      if (r.erro) setMsg(r)
      else {
        setMsg(null)
        toast.success(r.ok ?? "Feito.")
      }
    })
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <Button size="sm" disabled={pendente} onClick={() => fazer(() => usarPerguntasPadraoAction(congressoId))}>
          <ListPlus />
          Usar as perguntas padrão
        </Button>
        {edicoes.length > 0 && (
          <>
            <div className="grid gap-1">
              <Label htmlFor="pesquisa-origem" className="text-xs">
                ou copiar de
              </Label>
              <SelectNativo id="pesquisa-origem" value={origem} onChange={(e) => setOrigem(e.target.value)} className="h-8 min-w-56">
                {edicoes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome} ({e.perguntas})
                  </option>
                ))}
              </SelectNativo>
            </div>
            <Button size="sm" variant="outline" disabled={pendente || !origem} onClick={() => fazer(() => copiarPerguntasAction(congressoId, origem))}>
              <Copy />
              Copiar as perguntas
            </Button>
          </>
        )}
      </div>
      <Aviso r={msg} />
    </div>
  )
}

/** Formulário de uma pergunta (nova ou edição). */
function FormPergunta({ congressoId, p, aoFechar }: { congressoId: string; p: Pergunta | null; aoFechar: () => void }) {
  const [texto, setTexto] = useState(p?.texto ?? "")
  const [tipo, setTipo] = useState<TipoPergunta>(p?.tipo ?? "nota")
  const [opcoes, setOpcoes] = useState((p?.opcoes ?? []).join("\n"))
  const [obrigatoria, setObrigatoria] = useState(p?.obrigatoria ?? false)
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const id = p?.id ?? "nova"
  return (
    <div className="bg-muted/30 grid gap-3 rounded-lg border p-3">
      <div className="grid gap-1">
        <Label htmlFor={`pq-${id}-texto`}>Pergunta</Label>
        <Input id={`pq-${id}-texto`} value={texto} maxLength={300} onChange={(e) => setTexto(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="grid gap-1">
          <Label htmlFor={`pq-${id}-tipo`}>Tipo de resposta</Label>
          <SelectNativo id={`pq-${id}-tipo`} value={tipo} onChange={(e) => setTipo(e.target.value as TipoPergunta)} className="h-9 min-w-48">
            {(Object.keys(ROTULO_TIPO_PERGUNTA) as TipoPergunta[]).map((t) => (
              <option key={t} value={t}>
                {ROTULO_TIPO_PERGUNTA[t]}
              </option>
            ))}
          </SelectNativo>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" checked={obrigatoria} onChange={(e) => setObrigatoria(e.target.checked)} />
          Obrigatória
        </label>
      </div>
      {tipo === "escolha" && (
        <div className="grid gap-1">
          <Label htmlFor={`pq-${id}-opcoes`}>Opções (uma por linha)</Label>
          <Textarea id={`pq-${id}-opcoes`} rows={4} value={opcoes} onChange={(e) => setOpcoes(e.target.value)} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              const r = await salvarPerguntaAction(congressoId, { id: p?.id ?? null, texto, tipo, opcoes, obrigatoria })
              if (r.erro) setMsg(r)
              else {
                toast.success(r.ok ?? "Pergunta salva.")
                aoFechar()
              }
            })
          }
        >
          {p ? "Salvar a pergunta" : "Incluir a pergunta"}
        </Button>
        <Button size="sm" variant="ghost" onClick={aoFechar}>
          Cancelar
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

/** Lista das perguntas com edição, ordem e exclusão (até a primeira resposta). */
export function PerguntasDaPesquisa({ congressoId, perguntas, travada }: { congressoId: string; perguntas: Pergunta[]; travada: boolean }) {
  const [editando, setEditando] = useState<string | null>(null)
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const rodar = (f: () => Promise<Resp>, ok?: string) =>
    iniciar(async () => {
      const r = await f()
      if (r.erro) setMsg(r)
      else {
        setMsg(null)
        if (ok || r.ok) toast.success(r.ok ?? ok ?? "Feito.")
      }
    })
  return (
    <div className="grid gap-2">
      <ol className="grid gap-2">
        {perguntas.map((p, i) =>
          editando === p.id ? (
            <li key={p.id}>
              <FormPergunta congressoId={congressoId} p={p} aoFechar={() => setEditando(null)} />
            </li>
          ) : (
            <li key={p.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm">
              <div className="grid gap-0.5">
                <span className="font-medium">
                  {i + 1}. {p.texto}
                  {p.obrigatoria && <span className="text-destructive"> *</span>}
                </span>
                <span className="text-muted-foreground text-xs">
                  {ROTULO_TIPO_PERGUNTA[p.tipo]}
                  {p.tipo === "escolha" && `: ${opcoesDaPergunta(p).join(" · ")}`}
                </span>
              </div>
              <div className="flex gap-1">
                <Button size="icon" variant="ghost" className="size-8" dica="Subir" aria-label={`Subir a pergunta ${i + 1}`} disabled={pendente || i === 0} onClick={() => rodar(() => moverPerguntaAction(congressoId, p.id, "subir"))}>
                  <ArrowUp />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  dica="Descer"
                  aria-label={`Descer a pergunta ${i + 1}`}
                  disabled={pendente || i === perguntas.length - 1}
                  onClick={() => rodar(() => moverPerguntaAction(congressoId, p.id, "descer"))}
                >
                  <ArrowDown />
                </Button>
                {!travada && (
                  <>
                    <Button size="icon" variant="ghost" className="size-8" dica="Editar" aria-label={`Editar a pergunta ${i + 1}`} onClick={() => setEditando(p.id)}>
                      <Pencil />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      dica="Excluir"
                      aria-label={`Excluir a pergunta ${i + 1}`}
                      disabled={pendente}
                      onClick={async () => {
                        if (!(await confirmar({ titulo: "Excluir a pergunta?", descricao: p.texto, confirmar: "Excluir", destrutivo: true }))) return
                        rodar(() => excluirPerguntaAction(congressoId, p.id))
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
              </div>
            </li>
          )
        )}
      </ol>
      {!travada &&
        (editando === "nova" ? (
          <FormPergunta congressoId={congressoId} p={null} aoFechar={() => setEditando(null)} />
        ) : (
          <div>
            <Button size="sm" variant="outline" onClick={() => setEditando("nova")}>
              <Plus />
              Nova pergunta
            </Button>
          </div>
        ))}
      <Aviso r={msg} />
    </div>
  )
}

// ── Link pessoal: responder ──────────────────────────────────────────────────

export function ResponderPesquisa({ token, perguntas }: { token: string; perguntas: Pergunta[] }) {
  const [respostas, setRespostas] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<Resp | null>(null)
  const [enviada, setEnviada] = useState(false)
  const [pendente, iniciar] = useTransition()
  if (enviada) return <Aviso r={msg} />
  const marcar = (id: string, v: string) => setRespostas((r) => ({ ...r, [id]: v }))
  return (
    <div className="grid gap-4">
      {perguntas.map((p, i) => (
        <fieldset key={p.id} className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">
            {i + 1}. {p.texto}
            {p.obrigatoria && <span className="text-destructive"> *</span>}
          </legend>
          {p.tipo === "texto" ? (
            <Textarea aria-label={p.texto} rows={3} maxLength={1000} value={respostas[p.id] ?? ""} onChange={(e) => marcar(p.id, e.target.value)} />
          ) : (
            <div className={p.tipo === "nota" ? "flex gap-2" : "flex flex-wrap gap-2"}>
              {opcoesDaPergunta(p).map((o) => {
                const marcado = respostas[p.id] === o
                return (
                  // eslint-disable-next-line no-restricted-syntax -- opção de resposta (role="radio") de um radiogroup próprio: não parece botão
                  <button
                    key={o}
                    type="button"
                    role="radio"
                    aria-checked={marcado}
                    aria-label={p.tipo === "nota" ? `Nota ${o}` : o}
                    onClick={() => marcar(p.id, marcado ? "" : o)}
                    className={`rounded-md border px-3 py-2 text-sm font-medium ${p.tipo === "nota" ? "min-w-11 flex-1" : ""} ${marcado ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}
                  >
                    {o}
                  </button>
                )
              })}
            </div>
          )}
          {p.tipo === "nota" && <span className="text-muted-foreground text-xs">1 = muito ruim · 5 = muito bom</span>}
        </fieldset>
      ))}
      <div className="grid gap-2">
        <Button
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              const r = await responderPesquisaAction({ token, respostas })
              setMsg(r)
              if (r.ok) setEnviada(true)
            })
          }
        >
          Enviar a avaliação
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}
