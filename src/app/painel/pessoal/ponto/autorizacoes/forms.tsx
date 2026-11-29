"use client"

import { useActionState, useState } from "react"
import { Ban, Loader2, Save } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"
import { textoMinutosHE, type LimitesJornada } from "@/lib/ponto-autorizacoes"

import { cancelarAutorizacaoAction, criarAutorizacaoAction, salvarLimitesAction } from "./actions"

function Retorno({ estado }: { estado: EstadoForm }) {
  if (estado.erro)
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  if (estado.ok) return <p className="text-success-fg text-sm">{estado.ok}</p>
  return null
}

const hhmm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`

export type PessoaParaAutorizar = { usuarioId: string; nome: string; departamento: string }

export function NovaAutorizacaoForm({
  pessoas,
  limites,
  hoje,
  inicial,
}: {
  pessoas: PessoaParaAutorizar[]
  limites: LimitesJornada
  hoje: string
  /** Pessoa já marcada (vindo da página do funcionário). */
  inicial?: string
}) {
  const [estado, formAction, pendente] = useActionState(criarAutorizacaoAction, {})
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(inicial ? [inicial] : []))
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) => confirmarEnvio(e, `Autorizar a hora extra de ${marcados.size} pessoa(s)? Cada uma é avisada no sino e no Telegram.`),
  })
  const departamentos = [...new Set(pessoas.map((p) => p.departamento))].sort((a, b) => a.localeCompare(b, "pt-BR"))
  const marcar = (ids: string[], sim: boolean) =>
    setMarcados((m) => {
      const n = new Set(m)
      for (const id of ids) {
        if (sim) n.add(id)
        else n.delete(id)
      }
      return n
    })

  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <Retorno estado={estado} />
      {[...marcados].map((id) => (
        <input key={id} type="hidden" name="funcionario" value={id} />
      ))}

      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Quem:</span>
          <Button type="button" variant="outline" size="sm" onClick={() => marcar(pessoas.map((p) => p.usuarioId), true)}>
            Todos ({pessoas.length})
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setMarcados(new Set())}>
            Nenhum
          </Button>
          {departamentos.length > 1 && (
            <SelectNativo
              aria-label="Marcar um departamento"
              className="h-8 max-w-56 text-sm"
              value=""
              onChange={(e) => {
                if (e.target.value) marcar(pessoas.filter((p) => p.departamento === e.target.value).map((p) => p.usuarioId), true)
              }}
            >
              <option value="">Marcar um departamento…</option>
              {departamentos.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </SelectNativo>
          )}
          <span className="text-muted-foreground text-xs">{marcados.size} marcada(s)</span>
        </div>
        <div className="grid max-h-64 gap-1 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
          {pessoas.map((p) => (
            <label key={p.usuarioId} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={marcados.has(p.usuarioId)} onChange={(e) => marcar([p.usuarioId], e.target.checked)} />
              <span>
                {p.nome} <span className="text-muted-foreground text-xs">· {p.departamento}</span>
              </span>
            </label>
          ))}
          {pessoas.length === 0 && <p className="text-muted-foreground text-sm">Ninguém para autorizar.</p>}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="aut-inicio">Primeiro dia</Label>
          <Input id="aut-inicio" type="date" name="inicio" defaultValue={hoje} required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="aut-fim">Último dia</Label>
          <Input id="aut-fim" type="date" name="fim" defaultValue={hoje} />
          <span className="text-muted-foreground text-xs">Igual ao primeiro para um dia só.</span>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="aut-limite">Até quantas horas extras por dia</Label>
          <Input id="aut-limite" name="limite" placeholder={hhmm(limites.heDiarioMin)} inputMode="decimal" />
          <span className="text-muted-foreground text-xs">Vazio = {textoMinutosHE(limites.heDiarioMin)}, o limite da entidade (máximo).</span>
        </div>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="dsr_feriado" className="mt-1" />
        <span>
          Vale também em domingo, folga e feriado
          <span className="text-muted-foreground block text-xs">Sem marcar, trabalho nesses dias continua pedindo justificativa.</span>
        </span>
      </label>

      <div className="grid gap-1.5">
        <Label htmlFor="aut-motivo">Motivo</Label>
        <Textarea id="aut-motivo" name="motivo" rows={2} required placeholder="Ex.: assembleia geral no dia 12, plantão de fim de ano, fechamento do balanço" />
      </div>

      <p className="text-muted-foreground text-xs">
        A hora extra coberta dispensa a justificativa do funcionário. Continuam pedindo justificativa, mesmo autorizados: intervalo
        abaixo de {textoMinutosHE(limites.intervaloMin)} em jornada acima de 6 h, descanso entre jornadas abaixo de{" "}
        {textoMinutosHE(limites.interjornadaMin)}, mais de {textoMinutosHE(limites.heDiarioMin)} de hora extra no dia, jornada acima de{" "}
        {textoMinutosHE(limites.jornadaMaxMin)} e horas além das autorizadas.
      </p>

      <div>
        <Button type="submit" disabled={pendente || marcados.size === 0}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Autorizar ({marcados.size})
        </Button>
      </div>
    </form>
  )
}

export function CancelarAutorizacaoForm({ id, tamanhoLote }: { id: string; tamanhoLote: number }) {
  const [estado, formAction, pendente] = useActionState(cancelarAutorizacaoAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) => confirmarEnvio(e, "Cancelar a autorização? Ela deixa de valer, e a hora extra desses dias volta a pedir justificativa."),
  })
  if (estado.ok) return <Retorno estado={estado} />
  return (
    <form action={formAction} {...envio} className="grid gap-2">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={id} />
      <Input name="motivo" placeholder="Motivo do cancelamento" required className="h-8 text-sm" />
      {tamanhoLote > 1 && (
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" name="todo_lote" />
          Cancelar também para as outras {tamanhoLote - 1} pessoa(s) desta autorização
        </label>
      )}
      <div>
        <Button type="submit" variant="outline" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Ban />}
          Cancelar autorização
        </Button>
      </div>
    </form>
  )
}

export function LimitesJornadaForm({ limites }: { limites: LimitesJornada }) {
  const [estado, formAction, pendente] = useActionState(salvarLimitesAction, {})
  const campo = (nome: string, rotulo: string, valor: number, ajuda: string) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`lim-${nome}`}>{rotulo}</Label>
      <Input id={`lim-${nome}`} name={nome} defaultValue={hhmm(valor)} required className="w-28" />
      <span className="text-muted-foreground text-xs">{ajuda}</span>
    </div>
  )
  return (
    <form action={formAction} className="grid gap-4">
      <Retorno estado={estado} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {campo("he", "Limite diário de hora extra", limites.heDiarioMin, "CLT art. 59: 2:00. Acima, pede justificativa mesmo autorizada.")}
        {campo("intervalo", "Intervalo mínimo (jornada acima de 6 h)", limites.intervaloMin, "CLT art. 71: 1:00.")}
        {campo("interjornada", "Descanso mínimo entre jornadas", limites.interjornadaMin, "CLT art. 66: 11:00.")}
        {campo("jornada", "Jornada máxima no dia", limites.jornadaMaxMin, "Padrão 10:00 (8 h + 2 h extras).")}
        <div className="grid gap-1.5">
          <Label htmlFor="lim-prazo">Prazo para o funcionário justificar</Label>
          <Input id="lim-prazo" name="prazo" type="number" min={1} max={60} defaultValue={limites.prazoJustificativaDias} required className="w-28" />
          <span className="text-muted-foreground text-xs">Dias úteis depois da leitura do espelho (vale na próxima onda).</span>
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        Valores mais brandos que a CLT só com respaldo em acordo ou convenção coletiva (por exemplo, intervalo reduzido do art. 611-A).
      </p>
      <div>
        <Button type="submit" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar limites
        </Button>
      </div>
    </form>
  )
}
