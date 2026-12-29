"use client"

import { useActionState } from "react"
import { Loader2, RefreshCw, Save, ScanFace } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { RecepcaoDoEvento } from "@/lib/acesso-pessoas"
import { type EstadoForm } from "@/lib/contas"

import { ligarRecepcoesAction, reenviarCatracasAction } from "../actions"

function Retorno({ estado }: { estado: EstadoForm }) {
  if (!estado.erro && !estado.ok) return null
  return (
    <Alert variant={estado.erro ? "destructive" : "success"}>
      <AlertDescription>{estado.erro ?? estado.ok}</AlertDescription>
    </Alert>
  )
}

function situacao(r: RecepcaoDoEvento, publicado: boolean): string {
  const partes = []
  if (r.cadastrados) partes.push(`${r.cadastrados} cadastrado(s)`)
  if (r.aCadastrar) partes.push(`${r.aCadastrar} a cadastrar`)
  if (r.aRemover) partes.push(`${r.aRemover} a remover`)
  if (partes.length) return partes.join(" · ")
  if (!r.ligada) return "Este evento não envia ninguém para esta recepção."
  if (!publicado) return "O envio começa depois que o evento for publicado."
  return `Os confirmados são enviados a partir de ${r.config.antecedenciaHoras} h antes do início e apagados ${r.config.depoisMin} min depois do término.`
}

/**
 * Catracas (29/12/2026): em quais recepções os confirmados do evento são
 * cadastrados, e como está o envio. As regras de cada recepção ficam em
 * Gestão → Controle de acesso.
 */
export function CatracasDoEvento({ eventoId, gestor, publicado, recepcoes }: { eventoId: string; gestor: boolean; publicado: boolean; recepcoes: RecepcaoDoEvento[] }) {
  const [ligar, ligarAction, ligando] = useActionState<EstadoForm, FormData>(ligarRecepcoesAction, {})
  const [reenviar, reenviarAction, reenviando] = useActionState<EstadoForm, FormData>(reenviarCatracasAction, {})
  const problemas = recepcoes.flatMap((r) => r.problemas.map((p) => ({ ...p, recepcao: r.nome })))
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ScanFace className="size-4" />
          Catracas
        </CardTitle>
        <CardDescription>
          Em quais recepções os confirmados são cadastrados para passar na catraca. Quem cancela sai sozinho.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {/* A key refaz os campos quando a ligação salva muda. */}
        <form key={recepcoes.map((r) => Number(r.ligada)).join("")} action={ligarAction} className="grid gap-3">
          <input type="hidden" name="id" value={eventoId} />
          {recepcoes.map((r) => (
            <label key={r.agenteId} className="flex items-start gap-3 rounded-lg border p-3">
              <input type="checkbox" name="agente_id" value={r.agenteId} className="mt-0.5 size-4" defaultChecked={r.ligada} disabled={!gestor || !r.cadastra} />
              <span className="grid gap-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {r.nome}
                  {r.ligada && !r.online && <Badge variant="warning">Offline</Badge>}
                  {r.conector === "simulado" && <Badge variant="secondary">Simulado</Badge>}
                </span>
                <span className="text-muted-foreground text-xs">
                  {r.sede ? `${r.sede} · ` : ""}
                  {r.cadastra ? situacao(r, publicado) : "Esta recepção ainda não cadastra pessoas: o sistema dela só confere a conexão."}
                </span>
                {r.ligada && r.semGrupo && (
                  <span className="text-destructive text-xs">Falta escolher o grupo do equipamento em Gestão → Controle de acesso → Regras desta recepção.</span>
                )}
              </span>
            </label>
          ))}
          <Retorno estado={ligar} />
          {gestor && (
            <div>
              <Button type="submit" size="sm" variant="outline" disabled={ligando}>
                {ligando ? <Loader2 className="animate-spin" /> : <Save />}
                Salvar recepções
              </Button>
            </div>
          )}
        </form>

        {problemas.length > 0 && (
          <details className="border-t pt-4" open={problemas.some((p) => p.erro)}>
            <summary className="cursor-pointer text-sm font-medium">{problemas.length} pessoa(s) para conferir</summary>
            <ul className="mt-3 grid max-h-72 gap-2 overflow-y-auto text-sm">
              {problemas.map((p, i) => (
                <li key={i}>
                  <span className="font-medium">{p.nome}</span>{" "}
                  <Badge variant={p.erro ? "error" : "warning"}>{p.erro ? "Não concluído" : "Sem o rosto"}</Badge>
                  <span className="text-muted-foreground block text-xs">
                    {p.recepcao}: {p.mensagem}
                  </span>
                </li>
              ))}
            </ul>
            {gestor && (
              <form action={reenviarAction} className="mt-3 grid gap-3">
                <input type="hidden" name="id" value={eventoId} />
                <Retorno estado={reenviar} />
                <div>
                  <Button type="submit" size="sm" variant="outline" disabled={reenviando}>
                    {reenviando ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                    Tentar de novo agora
                  </Button>
                </div>
              </form>
            )}
          </details>
        )}
      </CardContent>
    </Card>
  )
}
