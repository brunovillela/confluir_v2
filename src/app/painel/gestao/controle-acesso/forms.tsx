"use client"

import { useActionState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { KeyRound, Loader2, Power, RefreshCw, Plus, Save } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { ErroNoCampo } from "@/components/ui/erro-no-campo"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { CONECTORES } from "@/lib/acesso-agente-constantes"
import { type ConfigAcesso } from "@/lib/acesso-pessoas-regras"
import { type EstadoForm } from "@/lib/contas"

import { cadastrarAgenteAction, desligarAction, novoCodigoAction, salvarRegrasAction, verificarAction, type EstadoCodigo } from "./actions"

/** O código em letras grandes, para ler na tela e digitar no assistente. */
function Codigo({ codigo }: { codigo: string }) {
  return (
    <div className="grid gap-1">
      <p className="font-mono text-3xl font-semibold tracking-[0.3em]">{codigo}</p>
      <p className="text-muted-foreground text-xs">Vale por 15 minutos e só uma vez.</p>
    </div>
  )
}

export function NovoAgenteForm({ sedes }: { sedes: { id: string; nome: string }[] }) {
  const [estado, action, pendente] = useActionState<EstadoCodigo, FormData>(cadastrarAgenteAction, {})
  if (estado.codigo) {
    return (
      <div className="grid gap-3">
        <Alert variant="success">
          <AlertDescription>{estado.ok}</AlertDescription>
        </Alert>
        <Codigo codigo={estado.codigo} />
      </div>
    )
  }
  return (
    <form action={action} className="grid gap-3">
      <ErroNoCampo estado={estado} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="nome">Nome do computador</Label>
          <Input id="nome" name="nome" placeholder="Ex.: Recepção — Macaé" required maxLength={80} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sede_id">Sede</Label>
          <SelectNativo id="sede_id" name="sede_id" required defaultValue="">
            <option value="" disabled>
              Escolha…
            </option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="conector">Sistema de catracas</Label>
          <SelectNativo id="conector" name="conector" defaultValue="simulado">
            {CONECTORES.map((c) => (
              <option key={c.chave} value={c.chave}>
                {c.rotulo}
              </option>
            ))}
          </SelectNativo>
        </div>
      </div>
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Plus />}
          Cadastrar e gerar código
        </Button>
      </div>
      {estado.erro && !estado.campo && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
    </form>
  )
}

export function NovoCodigoBotao({ agenteId, rotulo = "Novo código" }: { agenteId: string; rotulo?: string }) {
  const [estado, action, pendente] = useActionState<EstadoCodigo, FormData>(novoCodigoAction, {})
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="agente_id" value={agenteId} />
      {estado.codigo ? (
        <Codigo codigo={estado.codigo} />
      ) : (
        <div>
          <Button type="submit" size="sm" variant="outline" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <KeyRound />}
            {rotulo}
          </Button>
        </div>
      )}
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}

export function VerificarBotao({ agenteId, pendenteNoAgente }: { agenteId: string; pendenteNoAgente: boolean }) {
  const [estado, action, pendente] = useActionState<EstadoForm, FormData>(verificarAction, {})
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="agente_id" value={agenteId} />
      <Button type="submit" size="sm" variant="outline" disabled={pendente || pendenteNoAgente}>
        {pendente || pendenteNoAgente ? <Loader2 className="animate-spin" /> : <RefreshCw />}
        {pendenteNoAgente ? "Verificando…" : "Testar de novo"}
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}

/** Regras desta recepção para os inscritos dos eventos ligados a ela. */
export function RegrasForm({ agenteId, config, pedeGrupo }: { agenteId: string; config: ConfigAcesso; pedeGrupo: boolean }) {
  const [estado, action, pendente] = useActionState<EstadoForm, FormData>(salvarRegrasAction, {})
  const id = (n: string) => `${n}-${agenteId}`
  return (
    <form action={action} className="grid gap-3 text-sm">
      <input type="hidden" name="agente_id" value={agenteId} />
      <div className="grid gap-3 sm:grid-cols-2">
        {pedeGrupo && (
          <div className="grid gap-1.5">
            <Label htmlFor={id("grupo")}>Número do grupo no equipamento</Label>
            <Input id={id("grupo")} name="grupo_id" type="number" min={1} defaultValue={config.grupoId ?? ""} />
            <span className="text-muted-foreground text-xs">O grupo que dá passagem aos visitantes. Os números aparecem no item Permissão, acima.</span>
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor={id("antecedencia")}>Enviar quantas horas antes</Label>
          <Input id={id("antecedencia")} name="antecedencia_horas" type="number" min={1} max={720} required defaultValue={config.antecedenciaHoras} />
          <span className="text-muted-foreground text-xs">Quando os confirmados começam a ser cadastrados.</span>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={id("antes")}>Liberar a passagem (minutos antes do início)</Label>
          <Input id={id("antes")} name="antes_min" type="number" min={0} max={1440} required defaultValue={config.antesMin} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={id("depois")}>Encerrar a passagem (minutos depois do término)</Label>
          <Input id={id("depois")} name="depois_min" type="number" min={0} max={1440} required defaultValue={config.depoisMin} />
          <span className="text-muted-foreground text-xs">Depois disso, a pessoa é apagada das catracas.</span>
        </div>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="enviar_foto" className="mt-0.5 size-4" defaultChecked={config.enviarFoto} />
        <span>
          Enviar a foto para o reconhecimento facial
          <span className="text-muted-foreground block text-xs">Só vai a foto de quem aceitou o termo de reconhecimento facial na inscrição.</span>
        </span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="enviar_qr" className="mt-0.5 size-4" defaultChecked={config.enviarQr} />
        <span>
          Abrir também com o QR Code da inscrição
          <span className="text-muted-foreground block text-xs">O leitor precisa ler QR e estar no modo alfanumérico; confirme com o técnico.</span>
        </span>
      </label>
      {(estado.erro || estado.ok) && (
        <Alert variant={estado.erro ? "destructive" : "success"}>
          <AlertDescription>{estado.erro ?? estado.ok}</AlertDescription>
        </Alert>
      )}
      <div>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar regras
        </Button>
      </div>
    </form>
  )
}

export function DesligarBotao({ agenteId, nome, naCatraca }: { agenteId: string; nome: string; naCatraca: number }) {
  const [estado, action, pendente] = useActionState<EstadoForm, FormData>(desligarAction, {})
  return (
    <form action={action} className="flex items-center gap-2" onSubmit={(e) => confirmarEnvio(e, `Desligar o agente "${nome}"? O token dele deixa de valer na hora; para voltar, cadastre o computador de novo.${naCatraca > 0 ? ` ATENÇÃO: ${naCatraca} pessoa(s) de eventos podem estar nas catracas desta recepção, e só este agente as apaga. Para apagá-las antes, desligue a recepção na página do evento e espere a remoção.` : ""}`)}>
      <input type="hidden" name="agente_id" value={agenteId} />
      <Button type="submit" size="sm" variant="ghost" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Power />}
        Desligar
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}

/** Recarrega a página a cada `ms` enquanto ela estiver visível (status ao vivo). */
export function AtualizarSozinho({ ms }: { ms: number }) {
  const router = useRouter()
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh()
    }, ms)
    return () => window.clearInterval(id)
  }, [ms, router])
  return null
}
