"use client"

import { useMemo, useRef, useState, useTransition } from "react"
import { FileUp, Paperclip, Undo2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { prepararArquivo } from "@/lib/arquivo-envio"
import { folhaDeOutraVersao, type TipoAnexo } from "@/lib/congressos/papel"

import { anexarAction, desfazerLoteAction, lancarListaAction, retirarAnexoAction } from "./papel-actions"

type Resp = { erro?: string; ok?: string }

function Aviso({ r }: { r: Resp | null }) {
  if (!r) return null
  return (
    <div role="status" className={`text-sm ${r.erro ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
      {r.erro ?? r.ok}
    </div>
  )
}

export type AnexoTela = {
  id: string
  descricao: string | null
  nomeArquivo: string | null
  quando: string
  enviadoPor: string | null
  mocaoVersao: number | null
  retirado: string | null
}

/** Enviar a foto ou o PDF da folha (a foto do celular é reduzida antes de ir). */
export function EnviarFolha({
  congressoId,
  tipo,
  alvoId,
  rotulo = "Anexar a folha",
  aoAnexar,
}: {
  congressoId: string
  tipo: TipoAnexo
  alvoId: string
  rotulo?: string
  aoAnexar?: (anexoId: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [descricao, setDescricao] = useState("")
  const [pronto, setPronto] = useState(false)
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const idCampo = `folha-${tipo}-${alvoId}`
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <Label htmlFor={idCampo} className="text-xs">
            Foto ou PDF da folha
          </Label>
          <input
            ref={input}
            id={idCampo}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="text-sm"
            onChange={async (e) => {
              setMsg(null)
              const { arquivo, erro } = await prepararArquivo(e.currentTarget)
              if (erro) setMsg({ erro })
              setPronto(!!arquivo)
            }}
          />
        </div>
        <div className="grid min-w-48 flex-1 gap-1">
          <Label htmlFor={`${idCampo}-desc`} className="text-xs">
            Descrição (opcional)
          </Label>
          <Input id={`${idCampo}-desc`} value={descricao} maxLength={300} placeholder="Ex.: página 2 de 3" onChange={(e) => setDescricao(e.target.value)} className="h-9" />
        </div>
        <Button
          size="sm"
          disabled={pendente || !pronto}
          onClick={() =>
            iniciar(async () => {
              const arquivo = input.current?.files?.[0]
              if (!arquivo) return setMsg({ erro: "Escolha a foto ou o PDF da folha." })
              const fd = new FormData()
              fd.set("congresso_id", congressoId)
              fd.set("tipo", tipo)
              fd.set("alvo_id", alvoId)
              fd.set("descricao", descricao)
              fd.set("arquivo", arquivo)
              const r = await anexarAction(fd)
              if (r.erro) return setMsg(r)
              setMsg(null)
              setDescricao("")
              setPronto(false)
              if (input.current) input.current.value = ""
              toast.success(r.ok ?? "Folha anexada.")
              if (r.anexoId) aoAnexar?.(r.anexoId)
            })
          }
        >
          <FileUp />
          {rotulo}
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}

/** Folhas anexadas a um alvo: abrir, retirar (com motivo) e anexar outra. */
export function FolhasEmPapel({
  congressoId,
  tipo,
  alvoId,
  anexos,
  podeAnexar,
  versaoAtual,
}: {
  congressoId: string
  tipo: TipoAnexo
  alvoId: string
  anexos: AnexoTela[]
  podeAnexar: boolean
  versaoAtual?: number
}) {
  const [retirando, setRetirando] = useState<string | null>(null)
  const [motivo, setMotivo] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const ativos = anexos.filter((a) => !a.retirado)
  const retirados = anexos.filter((a) => a.retirado)
  const linha = (a: AnexoTela) => (
    <li key={a.id} className="grid gap-1 rounded-md border p-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <a href={`/painel/representacao/congressos/${congressoId}/anexos/${a.id}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 font-medium underline-offset-2 hover:underline">
          <Paperclip className="size-3.5" />
          {a.descricao || a.nomeArquivo || "Folha"}
        </a>
        {podeAnexar && !a.retirado && retirando !== a.id && (
          <Button size="sm" variant="ghost" className="h-7" onClick={() => (setRetirando(a.id), setMotivo(""), setMsg(null))}>
            Retirar
          </Button>
        )}
      </div>
      <span className="text-muted-foreground text-xs">
        {a.quando}
        {a.enviadoPor ? ` · ${a.enviadoPor}` : ""}
        {a.mocaoVersao != null && ` · versão ${a.mocaoVersao} do texto`}
        {a.retirado && ` · retirada: ${a.retirado}`}
      </span>
      {versaoAtual != null && !a.retirado && folhaDeOutraVersao(a.mocaoVersao, versaoAtual) && (
        <span className="text-xs text-amber-700 dark:text-amber-400">
          Esta folha é da versão {a.mocaoVersao}; o texto agora está na versão {versaoAtual}. As assinaturas dela não contam para a versão atual.
        </span>
      )}
      {retirando === a.id && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid min-w-56 flex-1 gap-1">
            <Label htmlFor={`ret-${a.id}`} className="text-xs">
              Motivo da retirada
            </Label>
            <Input id={`ret-${a.id}`} value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} className="h-8" />
          </div>
          <Button
            size="sm"
            variant="destructive"
            disabled={pendente || !motivo.trim()}
            onClick={() =>
              iniciar(async () => {
                const r = await retirarAnexoAction(congressoId, a.id, motivo)
                if (r.erro) return setMsg(r)
                setRetirando(null)
                toast.success(r.ok ?? "Folha retirada.")
              })
            }
          >
            Retirar a folha
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRetirando(null)}>
            Cancelar
          </Button>
        </div>
      )}
    </li>
  )
  return (
    <div className="grid gap-3">
      {ativos.length ? <ul className="grid gap-2">{ativos.map(linha)}</ul> : <p className="text-muted-foreground text-sm">Nenhuma folha anexada.</p>}
      {retirados.length > 0 && (
        <details className="text-sm">
          <summary className="text-muted-foreground cursor-pointer">Retiradas ({retirados.length})</summary>
          <ul className="mt-2 grid gap-2">{retirados.map(linha)}</ul>
        </details>
      )}
      <Aviso r={msg} />
      {podeAnexar && <EnviarFolha congressoId={congressoId} tipo={tipo} alvoId={alvoId} />}
    </div>
  )
}

// ── Lista de presença em papel ──────────────────────────────────────────────

export type PessoaDaLista = { id: string; n: number; nome: string; papel: string | null; presente: string | null }

/** Marca quem assinou a lista em papel, na ordem da folha, e lança de uma vez. */
export function LancarListaDePapel({
  congressoId,
  sessaoId,
  grupos,
  entradaPadrao,
  listas,
}: {
  congressoId: string
  sessaoId: string
  grupos: { base: string; linhas: PessoaDaLista[] }[]
  /** Início da sessão no formato do campo (hora de São Paulo). */
  entradaPadrao: string
  listas: { id: string; rotulo: string }[]
}) {
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [filtro, setFiltro] = useState("")
  const [entrada, setEntrada] = useState(entradaPadrao)
  const [anexo, setAnexo] = useState(listas[listas.length - 1]?.id ?? "")
  const [msg, setMsg] = useState<(Resp & { recusadas?: { nome: string; motivo: string }[] }) | null>(null)
  const [pendente, iniciar] = useTransition()
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  const visiveis = useMemo(() => {
    const f = norm(filtro.trim())
    if (!f) return grupos
    return grupos
      .map((g) => ({ ...g, linhas: g.linhas.filter((p) => norm(p.nome).includes(f) || String(p.n) === f || norm(g.base).includes(f)) }))
      .filter((g) => g.linhas.length)
  }, [grupos, filtro])
  const alternar = (id: string) =>
    setMarcados((m) => {
      const n = new Set(m)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const marcarBase = (linhas: PessoaDaLista[], valor: boolean) =>
    setMarcados((m) => {
      const n = new Set(m)
      for (const p of linhas) {
        if (p.presente) continue
        if (valor) n.add(p.id)
        else n.delete(p.id)
      }
      return n
    })
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid min-w-56 flex-1 gap-1">
          <Label htmlFor="lista-filtro" className="text-xs">
            Procurar (nome, nº da linha ou base)
          </Label>
          <Input id="lista-filtro" value={filtro} onChange={(e) => setFiltro(e.target.value)} className="h-9" />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="lista-entrada" className="text-xs">
            Hora de entrada
          </Label>
          <Input id="lista-entrada" type="datetime-local" value={entrada} onChange={(e) => setEntrada(e.target.value)} className="h-9" />
        </div>
        {listas.length > 0 && (
          <div className="grid gap-1">
            <Label htmlFor="lista-anexo" className="text-xs">
              Folha anexada
            </Label>
            <select id="lista-anexo" value={anexo} onChange={(e) => setAnexo(e.target.value)} className="border-input bg-background h-9 rounded-md border px-2 text-sm">
              <option value="">Nenhuma</option>
              {listas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.rotulo}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      <div className="grid max-h-[60vh] gap-3 overflow-auto rounded-md border p-2">
        {visiveis.map((g) => (
          <div key={g.base} className="grid gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">{g.base}</span>
              <span className="flex gap-1">
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => marcarBase(g.linhas, true)}>
                  Marcar todos
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => marcarBase(g.linhas, false)}>
                  Desmarcar
                </Button>
              </span>
            </div>
            {g.linhas.map((p) => (
              <label key={p.id} className={`flex items-center gap-2 rounded px-1 py-0.5 text-sm ${p.presente ? "text-muted-foreground" : "hover:bg-muted cursor-pointer"}`}>
                <input type="checkbox" disabled={!!p.presente} checked={!!p.presente || marcados.has(p.id)} onChange={() => alternar(p.id)} aria-label={`${p.n}. ${p.nome}`} />
                <span className="w-8 text-right tabular-nums">{p.n}.</span>
                <span className="flex-1">{p.nome}</span>
                <span className="text-muted-foreground text-xs">{p.presente ? `já presente (${p.presente})` : (p.papel ?? "")}</span>
              </label>
            ))}
          </div>
        ))}
        {visiveis.length === 0 && <p className="text-muted-foreground text-sm">Ninguém com esse filtro.</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={pendente || marcados.size === 0}
          onClick={async () => {
            if (!anexo && !(await confirmar({ titulo: "Lançar sem a folha anexada?", descricao: "Sem a foto da lista, a presença fica sem a prova do papel. Dá para anexar depois.", confirmar: "Lançar assim" }))) return
            iniciar(async () => {
              const r = await lancarListaAction(congressoId, {
                sessaoId,
                participanteIds: [...marcados],
                entradaEm: entrada || null,
                anexoId: anexo || null,
              })
              setMsg(r)
              if (!r.erro) {
                setMarcados(new Set())
                toast.success(r.ok ?? "Lista lançada.")
              }
            })
          }}
        >
          Lançar {marcados.size} presença(s)
        </Button>
        <Aviso r={msg} />
      </div>
      {msg?.recusadas && msg.recusadas.length > 0 && (
        <ul className="text-destructive grid gap-0.5 text-sm">
          {msg.recusadas.map((r, i) => (
            <li key={i}>
              {r.nome}: {r.motivo}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function DesfazerLote({ congressoId, loteId, lancadas }: { congressoId: string; loteId: string; lancadas: number }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        size="sm"
        variant="ghost"
        className="h-7"
        disabled={pendente}
        onClick={async () => {
          if (!(await confirmar({ titulo: "Desfazer este lote?", descricao: `As ${lancadas} presença(s) que ele lançou saem da sessão. As que já estavam registradas antes ficam.`, confirmar: "Desfazer", destrutivo: true }))) return
          iniciar(async () => {
            const r = await desfazerLoteAction(congressoId, loteId)
            if (r.erro) setMsg(r)
            else toast.success(r.ok ?? "Lote desfeito.")
          })
        }}
      >
        <Undo2 />
        Desfazer o lote
      </Button>
      <Aviso r={msg} />
    </span>
  )
}
