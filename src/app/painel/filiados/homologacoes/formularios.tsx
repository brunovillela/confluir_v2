"use client"

import { useActionState, useId, useState } from "react"
import { Loader2, RotateCcw, Save, UserMinus } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { EstadoForm } from "@/lib/contas"
import { formatarData } from "@/lib/formato"
import { MODOS_DESFILIACAO, type Candidato, type ModoDesfiliacao } from "@/lib/juridico-homologacao"

import { confirmarDesfiliacaoAction, definirModoAction, desfazerDesfiliacaoAction, dispensarDesfiliacaoAction } from "./actions"

/** A ação faz o próprio formulário sumir da tela: o retorno vai num aviso flutuante. */
function comAviso(acao: (prev: EstadoForm, fd: FormData) => Promise<EstadoForm>) {
  return async (prev: EstadoForm, fd: FormData): Promise<EstadoForm> => {
    const r = await acao(prev, fd)
    if (r?.ok) toast.success(r.ok)
    return r?.ok ? {} : r
  }
}
const confirmarDesfiliacao = comAviso(confirmarDesfiliacaoAction)
const dispensarDesfiliacao = comAviso(dispensarDesfiliacaoAction)
const desfazerDesfiliacao = comAviso(desfazerDesfiliacaoAction)

function Erro({ estado }: { estado: EstadoForm }) {
  if (!estado.erro) return null
  return (
    <Alert variant="destructive">
      <AlertDescription>{estado.erro}</AlertDescription>
    </Alert>
  )
}

export function DecidirDesfiliacao({
  id,
  dataDemissao,
  hoje,
  falecimento,
  candidatos,
}: {
  id: string
  dataDemissao: string | null
  hoje: string
  /** Rescisão por falecimento: a condição da pessoa não é Inativo, é outra. */
  falecimento: boolean
  candidatos: Candidato[]
}) {
  const uid = useId()
  const [encerrar, setEncerrar] = useState(true)
  const [estado, acao, pendente] = useActionState(confirmarDesfiliacao, {})
  const [estadoNao, acaoNao, pendenteNao] = useActionState(dispensarDesfiliacao, {})
  const c = candidatos[0]
  const podeInativar = c.outros_abertos === 0 && c.tem_ativo && !falecimento
  const envio = useEnvioFormulario(acao, estado, {
    antes: (e) => {
      const inativar = new FormData(e.currentTarget).get("destino") === "inativar"
      confirmarEnvio(e, {
        titulo: "Encerrar o vínculo?",
        descricao: inativar
          ? "O vínculo com a empresa é encerrado e a pessoa passa a Inativo: deixa de contar como filiada e perde o acesso à área do associado. O sistema não manda aviso a ela."
          : "O vínculo com a empresa é encerrado. A condição da pessoa não muda.",
        confirmar: "Encerrar",
        destrutivo: true,
      })
    },
  })
  const envioNao = useEnvioFormulario(acaoNao, estadoNao)
  return (
    <div className="grid max-w-2xl gap-3">
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name={`${uid}-o-que`} checked={encerrar} onChange={() => setEncerrar(true)} />
          Encerrar o vínculo
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name={`${uid}-o-que`} checked={!encerrar} onChange={() => setEncerrar(false)} />
          O vínculo continua aberto
        </label>
      </div>
      {encerrar ? (
        <form action={acao} {...envio} className="grid gap-3">
          <input type="hidden" name="id" value={id} />
          {candidatos.length === 1 ? (
            <input type="hidden" name="vinculo_id" value={c.vinculo_id} />
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-vinculo`}>Qual vínculo encerrar *</Label>
              <SelectNativo id={`${uid}-vinculo`} name="vinculo_id" required defaultValue="" className="w-80 max-w-full">
                <option value="">Escolha</option>
                {candidatos.map((v) => (
                  <option key={v.vinculo_id} value={v.vinculo_id}>
                    {v.vinculo_inicio ? `Desde ${formatarData(v.vinculo_inicio)}` : "Sem data de início"}
                  </option>
                ))}
              </SelectNativo>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-data`}>Data da desfiliação *</Label>
            <Input id={`${uid}-data`} name="data" type="date" required max={hoje} defaultValue={dataDemissao ?? ""} className="w-48" />
            {!dataDemissao && <p className="text-muted-foreground text-xs">A homologação não tem a data da demissão. Informe a data em que a pessoa saiu.</p>}
          </div>
          {podeInativar ? (
            <fieldset className="grid gap-2 text-sm">
              <legend className="mb-1 font-medium">Condição da pessoa</legend>
              <label className="flex items-start gap-2">
                <input type="radio" name="destino" value="inativar" required defaultChecked={!c.paga_direto} className="mt-1" />
                <span>Passar a Inativo. Não há outro vínculo aberto.</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="destino" value="manter" required className="mt-1" />
                <span>
                  {c.paga_direto
                    ? "Continuar Ativo: já paga direto à entidade."
                    : "Continuar Ativo, pagando direto à entidade. A ficha pede a forma de pagamento."}
                </span>
              </label>
            </fieldset>
          ) : (
            <>
              <input type="hidden" name="destino" value="manter" />
              <p className="text-muted-foreground text-sm">
                {falecimento
                  ? "Rescisão por falecimento: só o vínculo é encerrado aqui. Mude a condição para Falecido na ficha."
                  : c.outros_abertos > 0
                  ? "A pessoa tem outro vínculo aberto e continua filiada por ele."
                  : "A pessoa não está como Ativo: a condição atual não muda."}
              </p>
            </>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-obs`}>Observação</Label>
            <Input id={`${uid}-obs`} name="obs" maxLength={1000} />
          </div>
          <Erro estado={estado} />
          <div>
            <Button type="submit" size="sm" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <UserMinus />}
              Encerrar vínculo
            </Button>
          </div>
        </form>
      ) : (
        <form action={acaoNao} {...envioNao} className="grid gap-3">
          <input type="hidden" name="id" value={id} />
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-porque`}>Por que continua aberto *</Label>
            <Textarea id={`${uid}-porque`} name="obs" rows={2} required maxLength={1000} placeholder="Ex.: foi readmitido na mesma empresa" />
          </div>
          <Erro estado={estadoNao} />
          <div>
            <Button type="submit" size="sm" variant="outline" disabled={pendenteNao}>
              {pendenteNao ? <Loader2 className="animate-spin" /> : <Save />}
              Manter aberto
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

export function DesfazerDecisao({ id, efetivada }: { id: string; efetivada: boolean }) {
  const [estado, acao, pendente] = useActionState(desfazerDesfiliacao, {})
  return (
    <form
      action={acao}
      onSubmit={(e) =>
        efetivada && confirmarEnvio(e, "Desfazer a desfiliação? O vínculo volta a ficar aberto e, se a pessoa passou a Inativo por esta homologação, volta a Ativo.")
      }
      className="grid gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <Erro estado={estado} />
      <div>
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          {efetivada ? "Desfazer desfiliação" : "Reabrir proposta"}
        </Button>
      </div>
    </form>
  )
}

export function ModoForm({ atual }: { atual: ModoDesfiliacao }) {
  const [estado, acao, pendente] = useActionState(definirModoAction, {})
  const envio = useEnvioFormulario(acao, estado, {
    manter: true,
    antes: (e) => {
      if (atual !== "automatica" && new FormData(e.currentTarget).get("modo") === "automatica") {
        confirmarEnvio(e, {
          titulo: "Ligar a desfiliação automática?",
          descricao:
            "Quem registrar uma homologação no Jurídico passa a encerrar o vínculo do filiado e a torná-lo Inativo, mesmo sem ter a Gestão da filiação. Cada caso pode ser desfeito na página da homologação.",
          confirmar: "Ligar",
        })
      }
    },
  })
  return (
    <form action={acao} {...envio} className="grid max-w-3xl gap-3">
      {MODOS_DESFILIACAO.map((m) => (
        <label key={m.valor} className="flex items-start gap-2 text-sm">
          <input type="radio" name="modo" value={m.valor} defaultChecked={m.valor === atual} className="mt-1" />
          <span>
            <span className="font-medium">{m.rotulo}</span>
            <span className="text-muted-foreground block">{m.efeito}</span>
          </span>
        </label>
      ))}
      {estado.ok && (
        <Alert variant="success">
          <AlertDescription>{estado.ok}</AlertDescription>
        </Alert>
      )}
      <Erro estado={estado} />
      <div>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar opção
        </Button>
      </div>
    </form>
  )
}
