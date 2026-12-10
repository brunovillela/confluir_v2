"use client"

import { useActionState, useState } from "react"
import { ArrowLeftRight, Check, Loader2, Pencil, Send, Undo2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { type EstadoForm } from "@/lib/contas"

import {
  atenderAgendamentoAction,
  cancelarAgendamentoAction,
  cancelarAgendamentoRecepcaoAction,
  editarAgendamentoAction,
  negarAgendamentoAction,
  reservarParaTerceiroAction,
  solicitarVeiculoAction,
} from "./actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { ErroNoCampo } from "@/components/ui/erro-no-campo"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { SelectNativo } from "@/components/ui/select-nativo"


export type OpcaoVeiculo = { id: string; rotulo: string }
export type OpcaoCondutor = { id: string; nome: string }

/** Valores de uma solicitação, para pré-preencher a edição. */
export type ValoresAgendamento = {
  motivo: string | null
  destino: string | null
  data_retirada: string | null
  data_retorno: string | null
  sede_retirada: string | null
}

/** Campos comuns a solicitar e editar. */
function CamposAgendamento({
  sedes,
  valores,
}: {
  sedes: string[]
  valores?: ValoresAgendamento
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-1.5">
        <Label htmlFor="motivo">Motivo *</Label>
        <Input
          id="motivo"
          name="motivo"
          required
          defaultValue={valores?.motivo ?? ""}
          placeholder="Reunião setorial, ato, panfletagem…"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="destino">Destino *</Label>
        <Input
          id="destino"
          name="destino"
          required
          defaultValue={valores?.destino ?? ""}
          placeholder="Cidade ou local"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="data_retirada">Data de retirada *</Label>
        <Input
          id="data_retirada"
          name="data_retirada"
          type="date"
          required
          defaultValue={valores?.data_retirada ?? ""}
          className="[color-scheme:light] dark:[color-scheme:dark]"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="data_retorno">Retorno previsto</Label>
        <Input
          id="data_retorno"
          name="data_retorno"
          type="date"
          defaultValue={valores?.data_retorno ?? ""}
          className="[color-scheme:light] dark:[color-scheme:dark]"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="sede">Sede de retirada *</Label>
        <SelectNativo
          id="sede"
          name="sede"
          required

          defaultValue={valores?.sede_retirada ?? ""}
        >
          <option value="" disabled>
            Escolha a sede
          </option>
          {sedes.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </SelectNativo>
      </div>
    </div>
  )
}

/** Condutor: nova solicitação (painel inicial). */
export function SolicitarVeiculoForm({
  sedes,
  voltar = "/painel",
}: {
  sedes: string[]
  voltar?: string
}) {
  const [estado, formAction, pendente] = useActionState(
    solicitarVeiculoAction,
    {}
  )
  const envio1 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio1} className="grid max-w-2xl gap-4">
      <input type="hidden" name="voltar" value={voltar} />
      <CamposAgendamento sedes={sedes} />
      <ErroNoCampo estado={estado} />
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Solicitar veículo
        </Button>
      </div>
    </form>
  )
}

/**
 * Recepção: solicita em nome de outra pessoa (um diretor ou funcionário pede a
 * reserva). Com o veículo escolhido, a solicitação já sai reservada.
 */
export function ReservarParaTerceiroForm({
  condutores,
  sedes,
  veiculos,
}: {
  condutores: OpcaoCondutor[]
  sedes: string[]
  veiculos: OpcaoVeiculo[]
}) {
  const [versao, setVersao] = useState(0)
  const [estado, formAction, pendente] = useActionState(
    async (prev: EstadoForm, formData: FormData) => {
      const r = await reservarParaTerceiroAction(prev, formData)
      if (r.ok) setVersao((n) => n + 1)
      return r
    },
    {}
  )
  const envio2 = useEnvioFormulario(formAction, estado)
  return (
    <form key={versao} action={formAction} {...envio2} className="grid max-w-2xl gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="terceiro-condutor">Para quem é a reserva *</Label>
        <SelectNativo
          id="terceiro-condutor"
          name="condutor_usuario_id"
          required
          defaultValue=""

        >
          <option value="" disabled>
            Escolha quem vai dirigir
          </option>
          {condutores.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </SelectNativo>
        <span className="text-muted-foreground text-xs">
          Só aparecem condutores autorizados e com a CNH em dia. A pessoa é
          avisada e vê a solicitação no painel inicial dela.
        </span>
      </div>
      <CamposAgendamento sedes={sedes} />
      <div className="grid gap-1.5 sm:max-w-sm">
        <Label htmlFor="terceiro-veiculo">Veículo</Label>
        <SelectNativo id="terceiro-veiculo" name="veiculo_id" defaultValue="">
          <option value="">Escolher depois (vai para a fila)</option>
          {veiculos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.rotulo}
            </option>
          ))}
        </SelectNativo>
      </div>
      <ErroNoCampo estado={estado} />
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      {estado.ok && (
        <p className="text-success-fg flex items-center gap-1.5 text-sm">
          <Check className="size-4" />
          {estado.ok}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Registrar reserva
        </Button>
      </div>
    </form>
  )
}

/** Condutor: edita a própria solicitação em aberto (abre sob demanda). */
export function EditarAgendamentoForm({
  agendamentoId,
  valores,
  sedes,
  voltar = "/painel",
  abertoInicial = false,
}: {
  agendamentoId: string
  valores: ValoresAgendamento
  sedes: string[]
  voltar?: string
  /** Já abre o formulário (página de solicitação chamada para editar). */
  abertoInicial?: boolean
}) {
  const [aberto, setAberto] = useState(abertoInicial)
  const [estado, formAction, pendente] = useActionState(
    editarAgendamentoAction,
    {}
  )
  const envio3 = useEnvioFormulario(formAction, estado)
  if (!aberto) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setAberto(true)}
      >
        <Pencil />
        Editar
      </Button>
    )
  }
  return (
    <form action={formAction} {...envio3} className="grid gap-3 rounded-md border p-3">
      <input type="hidden" name="agendamento_id" value={agendamentoId} />
      <input type="hidden" name="voltar" value={voltar} />
      <CamposAgendamento sedes={sedes} valores={valores} />
      <ErroNoCampo estado={estado} />
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Salvar alterações
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setAberto(false)}
        >
          Fechar
        </Button>
      </div>
    </form>
  )
}

/**
 * Cancelar uma solicitação. Cancelar não apaga: ela fica como cancelada.
 * `recepcao` usa a ação que alcança qualquer solicitação (e avisa o condutor).
 */
export function CancelarAgendamentoForm({
  agendamentoId,
  recepcao = false,
  voltar = "/painel",
}: {
  agendamentoId: string
  recepcao?: boolean
  voltar?: string
}) {
  const [estado, formAction, pendente] = useActionState(
    recepcao ? cancelarAgendamentoRecepcaoAction : cancelarAgendamentoAction,
    {}
  )
  const envio6 = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
      confirmarEnvio(e, "Cancelar esta solicitação? Ela fica registrada como cancelada.")},
  })
  return (
    <form
      action={formAction} {...envio6}
      className="inline-flex flex-col items-end gap-1"
    >
      <input type="hidden" name="agendamento_id" value={agendamentoId} />
      <input type="hidden" name="voltar" value={voltar} />
      {recepcao && (
        // A recepção cancela a solicitação de outra pessoa: o motivo vai no aviso.
        <Input
          name="motivo"
          aria-label="Motivo do cancelamento"
          placeholder="Motivo (opcional, vai no aviso)"
          className="h-8 w-56 text-xs"
        />
      )}
      <Button type="submit" variant="ghost" size="sm" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <X />}
        Cancelar
      </Button>
      <ErroNoCampo estado={estado} />
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}

/** Recepção: atender (escolher veículo) ou negar (com motivo) a solicitação. */
export function TriagemAgendamentoForm({
  agendamentoId,
  veiculos,
}: {
  agendamentoId: string
  veiculos: OpcaoVeiculo[]
}) {
  const [estadoAtender, acaoAtender, pendenteAtender] = useActionState(
    atenderAgendamentoAction,
    {}
  )
  const envio4 = useEnvioFormulario(acaoAtender, estadoAtender)
  const [estadoNegar, acaoNegar, pendenteNegar] = useActionState(
    negarAgendamentoAction,
    {}
  )
  const envio7 = useEnvioFormulario(acaoNegar, estadoNegar, {
    antes: (e) => {
        if (!motivoNegativa.trim()) {
          setFalta({ erro: "Informe o motivo da negativa.", campo: "motivo" })
          e.preventDefault()
        }
      },
  })
  const [motivoNegativa, setMotivoNegativa] = useState("")
  const [falta, setFalta] = useState<{ erro?: string; campo?: string }>({})

  return (
    <div className="grid gap-2">
      <form action={acaoAtender} {...envio4} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="agendamento_id" value={agendamentoId} />
        <input type="hidden" name="voltar" value="/painel/veiculos/agendamentos" />
        <SelectNativo
          name="veiculo_id"
          required
          defaultValue=""
          className="w-64 max-w-full"
        >
          <option value="" disabled>
            Escolher veículo
          </option>
          {veiculos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.rotulo}
            </option>
          ))}
        </SelectNativo>
        <Button type="submit" size="sm" disabled={pendenteAtender}>
          {pendenteAtender ? <Loader2 className="animate-spin" /> : <Check />}
          Atender
        </Button>
      </form>
      <form
        action={acaoNegar} {...envio7}
        className="flex flex-wrap items-center gap-2"
      >
        <ErroNoCampo estado={falta} />
        <input type="hidden" name="agendamento_id" value={agendamentoId} />
        <input type="hidden" name="voltar" value="/painel/veiculos/agendamentos" />
        <Input
          name="motivo"
          value={motivoNegativa}
          onChange={(e) => {
            setMotivoNegativa(e.target.value)
            setFalta({})
          }}
          placeholder="Motivo da negativa"
          className="h-8 w-64 max-w-full text-sm"
        />
        <Button type="submit" variant="outline" size="sm" disabled={pendenteNegar}>
          {pendenteNegar ? <Loader2 className="animate-spin" /> : <Undo2 />}
          Negar
        </Button>
      </form>
      <ErroNoCampo estado={estadoNegar} />
      {(estadoAtender.erro || estadoNegar.erro) && (
        <p className="text-destructive text-xs">
          {estadoAtender.erro ?? estadoNegar.erro}
        </p>
      )}
    </div>
  )
}

/** Recepção: transfere a reserva para outro veículo disponível. */
export function TransferirVeiculoForm({
  agendamentoId,
  veiculos,
}: {
  agendamentoId: string
  veiculos: OpcaoVeiculo[]
}) {
  const [estado, formAction, pendente] = useActionState(
    atenderAgendamentoAction,
    {}
  )
  const envio5 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio5} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="agendamento_id" value={agendamentoId} />
      <input type="hidden" name="voltar" value="/painel/veiculos/agendamentos" />
      <SelectNativo
        name="veiculo_id"
        required
        defaultValue=""
        className="w-64 max-w-full"
      >
        <option value="" disabled>
          Transferir para outro veículo
        </option>
        {veiculos.map((v) => (
          <option key={v.id} value={v.id}>
            {v.rotulo}
          </option>
        ))}
      </SelectNativo>
      <Button type="submit" variant="outline" size="sm" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <ArrowLeftRight />}
        Transferir
      </Button>
      <ErroNoCampo estado={estado} />
      {estado.erro && <p className="text-destructive text-xs">{estado.erro}</p>}
    </form>
  )
}
