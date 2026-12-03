"use client"

import { useActionState } from "react"
import { Check, Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"

import { salvarExigir2faAction } from "./seguranca-actions"

/**
 * Exigir a verificação em duas etapas dos administradores. Ao ligar, avisa
 * quantos ainda não têm o aplicativo (e se quem liga é um deles).
 */
export function Exigir2faForm({ exigir, semFator, euSemFator }: { exigir: boolean; semFator: number; euSemFator: boolean }) {
  const [estado, action, pendente] = useActionState<EstadoForm, FormData>(salvarExigir2faAction, {})
  const envio = useEnvioFormulario(action, estado, {
    manter: true,
    antes: (e) => {
      const ligando = new FormData(e.currentTarget).get("exigir") === "on"
      if (!ligando || exigir || semFator === 0) return
      const quem = semFator === 1 ? "1 administrador ainda não tem" : `${semFator} administradores ainda não têm`
      const voce = euSemFator ? " Você é um deles: a próxima tela já será a do cadastro." : ""
      confirmarEnvio(e, `${quem} o aplicativo autenticador e só vão abrir o painel depois de cadastrar um.${voce} Exigir mesmo assim?`)
    },
  })
  return (
    <form action={action} {...envio} className="grid gap-3">
      <div className="flex flex-wrap items-end gap-4">
        <label htmlFor="exigir" className="flex items-start gap-2 text-sm">
          <input id="exigir" type="checkbox" name="exigir" defaultChecked={exigir} className="mt-0.5" />
          <span>
            <span className="font-medium">Exigir dos administradores</span>
            <span className="text-muted-foreground block text-xs">
              Quem cuida de usuários e permissões, das configurações ou da Gestão do sistema só usa o painel com o aplicativo autenticador cadastrado.
            </span>
          </span>
        </label>
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Salvar
        </Button>
      </div>
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {estado.ok && (
        <Alert variant="success">
          <AlertDescription>{estado.ok}</AlertDescription>
        </Alert>
      )}
    </form>
  )
}
