"use client"

import { useActionState } from "react"
import { CalendarPlus, Loader2, Save, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"

import { adicionarDiaAction, excluirPeriodoAction, removerDiaAction, salvarPeriodoAction } from "./actions"

type Sede = { id: string; nome: string }

function Retorno({ estado }: { estado: EstadoForm }) {
  if (estado.erro)
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  if (estado.ok)
    return (
      <Alert className="border-success/40 text-success-fg">
        <AlertDescription>{estado.ok}</AlertDescription>
      </Alert>
    )
  return null
}

export function PeriodoForm({
  periodo,
  sugestao,
}: {
  periodo?: {
    id: string
    nome: string
    inicio: string
    fim: string
    diasFerias: number
    modo: "linear" | "funcionario"
    feriados: string[]
    observacao: string | null
  }
  sugestao?: { nome: string; inicio: string; fim: string }
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(salvarPeriodoAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <Retorno estado={estado} />
      {periodo && <input type="hidden" name="id" value={periodo.id} />}
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem_10rem_8rem]">
        <div className="grid gap-1.5">
          <Label htmlFor="e-nome">Nome</Label>
          <Input id="e-nome" name="nome" required maxLength={120} defaultValue={periodo?.nome ?? sugestao?.nome ?? ""} placeholder="Ex.: Emendas de 2027" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="e-inicio">Início</Label>
          <Input id="e-inicio" name="inicio" type="date" required defaultValue={periodo?.inicio ?? sugestao?.inicio ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="e-fim">Fim</Label>
          <Input id="e-fim" name="fim" type="date" required defaultValue={periodo?.fim ?? sugestao?.fim ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="e-ferias">Férias (dias)</Label>
          <Input id="e-ferias" name="dias_ferias" type="number" min={0} max={60} required defaultValue={periodo?.diasFerias ?? 30} />
        </div>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Como calcular</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="modo" value="linear" defaultChecked={(periodo?.modo ?? "linear") === "linear"} className="mt-1" />
          <span>
            <span className="font-medium">Linear por carga horária</span>
            <span className="text-muted-foreground block text-xs">
              Uma conta para cada jornada: todos com a mesma carga compensam os mesmos minutos por dia. Vale o período inteiro e as férias
              cheias; admissão e sede não mudam a conta.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="modo" value="funcionario" defaultChecked={periodo?.modo === "funcionario"} className="mt-1" />
          <span>
            <span className="font-medium">Por funcionário</span>
            <span className="text-muted-foreground block text-xs">
              A conta de cada pessoa: a jornada dela, os feriados da sede dela, só o tempo de vínculo no período e as férias proporcionais a
              ele.
            </span>
          </span>
        </label>
      </fieldset>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Feriados que entram na conta e nas sugestões</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {[
            ["nacional", "Nacionais"],
            ["estadual", "Estaduais"],
            ["municipal", "Municipais"],
          ].map(([v, r]) => (
            <label key={v} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="feriados" value={v} defaultChecked={(periodo?.feriados ?? ["nacional", "estadual"]).includes(v)} />
              {r}
            </label>
          ))}
        </div>
        <span className="text-muted-foreground text-xs">
          Feriado municipal vale só numa cidade: no cálculo linear, ele quebra a igualdade entre as sedes — em geral fica de fora. Os
          estaduais e municipais vêm do cadastro de Feriados. Férias: dias corridos descontados de cada um.
        </span>
      </fieldset>
      <div className="grid gap-1.5">
        <Label htmlFor="e-obs">Observação</Label>
        <Textarea id="e-obs" name="observacao" rows={2} defaultValue={periodo?.observacao ?? ""} placeholder="Acordo, comunicado aos funcionários…" />
      </div>
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          {periodo ? "Salvar período" : "Criar período"}
        </Button>
      </div>
    </form>
  )
}

export function ExcluirPeriodo({ id, dias }: { id: string; dias: number }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(excluirPeriodoAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(
        e,
        dias
          ? `Excluir o período e os ${dias} dia(s) lançados? Os dias deixam de valer no ponto (voltam a pedir justificativa se não houver batida).`
          : "Excluir o período?"
      ),
  })
  return (
    <form action={formAction} {...envio} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" size="sm" className="text-destructive" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
        Excluir período
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}

/** Um dia à mão: emenda (compensada) ou abono (concedido). */
export function DiaForm({
  emendaId,
  inicio,
  fim,
  sedes,
  tipo = "emenda",
}: {
  emendaId: string
  inicio: string
  fim: string
  sedes: Sede[]
  tipo?: "emenda" | "abono"
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(adicionarDiaAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <Retorno estado={estado} />
      <input type="hidden" name="emenda_id" value={emendaId} />
      <div className="grid gap-4 sm:grid-cols-[10rem_12rem_1fr]">
        <div className="grid gap-1.5">
          <Label htmlFor="d-data">Dia</Label>
          <Input id="d-data" name="data" type="date" required min={inicio} max={fim} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="d-tipo">Tipo</Label>
          <SelectNativo id="d-tipo" name="tipo" defaultValue={tipo}>
            <option value="emenda">Emenda (compensada)</option>
            <option value="abono">Abono (concedido, sem compensar)</option>
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="d-motivo">Motivo</Label>
          <Input id="d-motivo" name="motivo" maxLength={120} placeholder={tipo === "abono" ? "Ex.: Véspera de Natal, aniversário da entidade" : "Ex.: Emenda de Corpus Christi"} />
        </div>
      </div>
      {sedes.length > 1 && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Em quais sedes vale</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {sedes.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="sede" value={s.id} />
                {s.nome}
              </label>
            ))}
          </div>
          <span className="text-muted-foreground text-xs">Nenhuma marcada = todas as sedes.</span>
        </fieldset>
      )}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
          Lançar o dia
        </Button>
      </div>
    </form>
  )
}

/** As sugestões marcadas (pontes de um dia ou abonos de costume) viram dias do período de uma vez. */
export function AdotarSugestoes({
  emendaId,
  sugestoes,
  tipo = "emenda",
  marcadas = true,
}: {
  emendaId: string
  sugestoes: { data: string; rotulo: string; motivo: string; sedeIds: string[]; sedes: string }[]
  tipo?: "emenda" | "abono"
  /** Já vêm marcadas (as pontes) ou a gestão marca (os abonos). */
  marcadas?: boolean
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(adicionarDiaAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <Retorno estado={estado} />
      <input type="hidden" name="emenda_id" value={emendaId} />
      <input type="hidden" name="tipo" value={tipo} />
      <ul className="grid gap-1.5">
        {sugestoes.map((s) => (
          <li key={s.data}>
            <label className="hover:bg-muted flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg border px-3 py-2 text-sm">
              <input type="checkbox" name="sugestao" value={JSON.stringify({ data: s.data, motivo: s.motivo, sedeIds: s.sedeIds })} defaultChecked={marcadas} />
              <span className="font-medium tabular-nums">{s.rotulo}</span>
              <span className="text-muted-foreground">{s.motivo}</span>
              {s.sedes && <span className="text-muted-foreground text-xs">só em {s.sedes}</span>}
            </label>
          </li>
        ))}
      </ul>
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
          {tipo === "abono" ? "Conceder os marcados como abono" : "Adotar as marcadas como emenda"}
        </Button>
      </div>
    </form>
  )
}

export function RemoverDia({ id, emendaId, rotulo }: { id: string; emendaId: string; rotulo: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(removerDiaAction, {})
  const envio = useEnvioFormulario(formAction, estado, { antes: (e) => confirmarEnvio(e, `Remover ${rotulo}?`) })
  return (
    <form action={formAction} {...envio}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="emenda_id" value={emendaId} />
      <Button type="submit" variant="ghost" size="icon" className="size-7" disabled={pendente} aria-label={`Remover ${rotulo}`}>
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}
