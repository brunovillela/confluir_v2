"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"

import { salvarResponsaveisAction } from "./actions"

import type { PessoaOpcao } from "@/lib/db/caixa-responsaveis-saude"

type Fila = { chave: string; nome: string; responsaveis: string[] }

/** Uma área da Caixa: os responsáveis dela e, recolhidas, as exceções por fila. */
export function CartaoAreaResponsaveis({
  areaId,
  nome,
  descricao,
  pessoas,
  daArea,
  filas,
  semAcesso,
}: {
  areaId: string
  nome: string
  descricao: string
  pessoas: PessoaOpcao[]
  daArea: string[]
  filas: Fila[]
  semAcesso: PessoaOpcao[]
}) {
  const nomes = new Map(pessoas.map((p) => [p.id, p.nome]))
  const resumo = daArea.length ? daArea.map((id) => nomes.get(id) ?? "—").join(", ") : "Sem responsável: vai para todos com acesso"
  const excecoes = filas.filter((f) => f.responsaveis.length)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{nome}</CardTitle>
        <CardDescription>{descricao}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p>
          <span className="text-muted-foreground">Responsáveis: </span>
          <span className={daArea.length ? "font-medium" : "text-warning-fg"}>{resumo}</span>
        </p>
        {semAcesso.length > 0 && (
          <p className="text-warning-fg text-xs">
            Sem acesso à área, ainda nomeado: {semAcesso.map((p) => p.nome).join(", ")}. Salve de novo para tirar.
          </p>
        )}
        <EscolherPessoas alvo={`area:${areaId}`} pessoas={pessoas} marcados={daArea} rotulo="Responsáveis pela área" />
        {filas.length > 1 && (
          <details className="group/filas">
            <summary className="text-muted-foreground hover:text-foreground flex cursor-pointer list-none items-center gap-1 text-xs">
              <ChevronRight className="size-3.5 transition-transform group-open/filas:rotate-90" />
              Exceção por fila
              {excecoes.length > 0 && ` (${excecoes.length})`}
            </summary>
            <p className="text-muted-foreground mt-2 text-xs">
              A fila com responsáveis próprios deixa de seguir os da área.
            </p>
            <div className="mt-2 space-y-3">
              {filas.map((f) => (
                <div key={f.chave} className="rounded-md border p-2">
                  <p className="text-xs font-medium">
                    {f.nome}
                    {f.responsaveis.length > 0 && (
                      <span className="text-muted-foreground font-normal">
                        {" "}
                        · {f.responsaveis.map((id) => nomes.get(id) ?? "—").join(", ")}
                      </span>
                    )}
                  </p>
                  <EscolherPessoas alvo={`fila:${f.chave}`} pessoas={pessoas} marcados={f.responsaveis} rotulo={f.nome} />
                </div>
              ))}
            </div>
          </details>
        )}
      </CardContent>
    </Card>
  )
}

function EscolherPessoas({
  alvo,
  pessoas,
  marcados,
  rotulo,
}: {
  alvo: string
  pessoas: PessoaOpcao[]
  marcados: string[]
  rotulo: string
}) {
  const router = useRouter()
  const [aberto, setAberto] = useState(false)
  // Só quem ainda tem acesso: o nomeado que perdeu o acesso sai ao salvar.
  const comAcesso = () => new Set(marcados.filter((id) => pessoas.some((p) => p.id === id)))
  const [escolha, setEscolha] = useState<Set<string>>(comAcesso)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  if (!aberto) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 text-xs"
        onClick={() => {
          setEscolha(comAcesso())
          setErro(null)
          setAberto(true)
        }}
      >
        {marcados.length ? "Alterar" : "Nomear"}
      </Button>
    )
  }
  const salvar = () =>
    iniciar(async () => {
      setErro(null)
      const r = await salvarResponsaveisAction(alvo, [...escolha])
      if (r.erro) setErro(r.erro)
      else {
        setAberto(false)
        router.refresh()
      }
    })
  return (
    <fieldset className="space-y-2" aria-label={rotulo}>
      {pessoas.length === 0 ? (
        <p className="text-muted-foreground text-xs">Ninguém tem acesso a esta área.</p>
      ) : (
        <div className="grid max-h-56 gap-1 overflow-y-auto sm:grid-cols-2">
          {pessoas.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={escolha.has(p.id)}
                onCheckedChange={(v) =>
                  setEscolha((s) => {
                    const n = new Set(s)
                    if (v === true) n.add(p.id)
                    else n.delete(p.id)
                    return n
                  })
                }
              />
              {p.nome}
            </label>
          ))}
        </div>
      )}
      {erro && <p className="text-destructive text-xs">{erro}</p>}
      <div className="flex gap-2">
        <Button type="button" size="sm" className="h-7 text-xs" disabled={pendente} onClick={salvar}>
          Salvar
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" disabled={pendente} onClick={() => setAberto(false)}>
          Cancelar
        </Button>
      </div>
    </fieldset>
  )
}
