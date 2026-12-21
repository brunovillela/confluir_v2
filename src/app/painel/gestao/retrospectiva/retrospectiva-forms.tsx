"use client"

import { useRouter } from "next/navigation"
import { useRef, useState, useTransition } from "react"
import { Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatarData } from "@/lib/formato"

import { avisarAction, avisoPainelAteAction, calcularAction, criarMarcoAction, excluirMarcoAction, liberarAction } from "./actions"

type Marco = { id: string; titulo: string; inicio: string; fim: string }

function Mensagem({ erro, ok }: { erro?: string | null; ok?: string | null }) {
  if (erro) return <p className="text-destructive text-sm">{erro}</p>
  if (ok) return <p className="text-success-fg text-sm">{ok}</p>
  return null
}

export function ListaMarcos({ marcos }: { marcos: Marco[] }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  if (marcos.length === 0) return <p className="text-muted-foreground text-sm">Nenhum marco cadastrado.</p>
  return (
    <div className="space-y-2">
      <ul className="divide-y rounded-md border text-sm">
        {marcos.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2 px-3 py-2">
            <span>
              <span className="font-medium">{m.titulo}</span>
              <span className="text-muted-foreground">
                {" "}
                · {m.inicio === m.fim ? formatarData(m.inicio) : `${formatarData(m.inicio)} a ${formatarData(m.fim)}`}
              </span>
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Excluir o marco ${m.titulo}`}
              disabled={pendente}
              onClick={async () => {
                if (!(await confirmar(`Excluir o marco "${m.titulo}"?`))) return
                iniciar(async () => {
                  const r = await excluirMarcoAction(m.id)
                  setErro(r.erro ?? null)
                  router.refresh()
                })
              }}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <Mensagem erro={erro} />
    </div>
  )
}

export function NovoMarco({ ano }: { ano: number }) {
  const router = useRouter()
  const form = useRef<HTMLFormElement>(null)
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  return (
    <form
      ref={form}
      className="space-y-3 rounded-md border p-3"
      onSubmit={(e) => {
        e.preventDefault()
        const dados = new FormData(e.currentTarget)
        iniciar(async () => {
          const r = await criarMarcoAction(dados)
          setErro(r.erro ?? null)
          if (!r.erro) {
            form.current?.reset()
            router.refresh()
          }
        })
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="marco-titulo">Novo marco</Label>
        <Input id="marco-titulo" name="titulo" placeholder="Ex.: Greve da campanha salarial" maxLength={120} required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="marco-inicio">Início</Label>
          <Input id="marco-inicio" name="inicio" type="date" min={`${ano}-01-01`} max={`${ano}-12-31`} required />
        </div>
        <div className="space-y-1">
          <Label htmlFor="marco-fim">Fim</Label>
          <Input id="marco-fim" name="fim" type="date" min={`${ano}-01-01`} required />
        </div>
      </div>
      <Mensagem erro={erro} />
      <Button type="submit" size="sm" disabled={pendente}>
        Cadastrar marco
      </Button>
    </form>
  )
}

export function AcoesEdicao({ calculada, liberada }: { calculada: boolean; liberada: boolean }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<{ erro?: string | null; ok?: string | null }>({})
  const rodar = (acao: () => Promise<{ erro?: string; ok?: string }>) =>
    iniciar(async () => {
      const r = await acao()
      setMsg({ erro: r.erro ?? null, ok: r.ok ?? null })
      router.refresh()
    })
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={calculada ? "outline" : "default"} disabled={pendente} onClick={() => rodar(calcularAction)}>
          {pendente ? "Aguarde…" : calculada ? "Recalcular" : "Calcular"}
        </Button>
        {calculada && (
          <Button
            size="sm"
            variant={liberada ? "outline" : "default"}
            disabled={pendente}
            onClick={async () => {
              const ok = await confirmar(
                liberada
                  ? { titulo: "Recolher a retrospectiva?", descricao: "Ninguém mais a verá até você liberar de novo.", confirmar: "Recolher" }
                  : { titulo: "Liberar a retrospectiva?", descricao: "Cada funcionário passa a ver a sua no painel.", confirmar: "Liberar" }
              )
              if (!ok) return
              rodar(async () => liberarAction(!liberada))
            }}
          >
            {liberada ? "Recolher" : "Liberar"}
          </Button>
        )}
        {liberada && (
          <Button
            size="sm"
            variant="outline"
            disabled={pendente}
            onClick={async () => {
              if (
                !(await confirmar({
                  titulo: "Enviar o aviso de lançamento?",
                  descricao:
                    "Cada funcionário recebe no sino; por Telegram, e-mail ou celular, só quem ligou o aviso da Retrospectiva. Quem já recebeu não recebe de novo.",
                  confirmar: "Enviar aviso",
                }))
              )
                return
              rodar(avisarAction)
            }}
          >
            Enviar aviso
          </Button>
        )}
      </div>
      <Mensagem erro={msg.erro} ok={msg.ok} />
    </div>
  )
}

/** Último dia da faixa "Sua Retrospectiva chegou!" no painel. Vazio = o padrão. */
export function AvisoPainelAte({ ano, valor, padrao }: { ano: number; valor: string; padrao: string }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<{ erro?: string | null; ok?: string | null }>({})
  return (
    <form
      className="space-y-2 rounded-md border p-3"
      onSubmit={(e) => {
        e.preventDefault()
        const data = String(new FormData(e.currentTarget).get("aviso_ate") ?? "")
        iniciar(async () => {
          const r = await avisoPainelAteAction(data)
          setMsg({ erro: r.erro ?? null, ok: r.ok ?? null })
          router.refresh()
        })
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="aviso-ate">Faixa no painel até</Label>
        <Input
          id="aviso-ate"
          name="aviso_ate"
          type="date"
          defaultValue={valor}
          min={`${ano}-12-01`}
          max={`${ano + 1}-12-31`}
          className="w-44"
        />
        <p className="text-muted-foreground text-xs">
          Em branco, vale {formatarData(padrao)}. Depois desse dia a faixa sai do painel de todos; quem já abriu a sua não a vê
          mais. A retrospectiva continua no Meu perfil de cada um.
        </p>
      </div>
      <Mensagem erro={msg.erro} ok={msg.ok} />
      <Button type="submit" size="sm" variant="outline" disabled={pendente}>
        Salvar prazo
      </Button>
    </form>
  )
}
