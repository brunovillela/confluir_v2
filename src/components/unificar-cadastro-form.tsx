"use client"

import { useActionState, useState } from "react"
import { Loader2, Merge } from "lucide-react"

import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import {
  unificarCadastroAction,
  type EstadoUnificacao,
} from "@/app/painel/gestao/usuarios/unificar-actions"
import { SelectNativo } from "@/components/ui/select-nativo"

type Lado = { usuarioId: string; rotulo: string }

/**
 * Botão "Unificar" de um outro cadastro da mesma pessoa, com confirmação.
 * Com `logins` (os dois cadastros têm login), pede antes qual login fica: o
 * cadastro dele é o que fica, e o login do outro é desligado.
 */
export function UnificarCadastroForm({
  usuarioId,
  outroId,
  voltar,
  fica,
  sai,
  logins,
}: {
  usuarioId: string
  outroId: string
  voltar: string
  /** Como chamar o cadastro que fica e o que sai, para a pergunta. */
  fica: string
  sai: string
  /** Os dois têm login: as opções, a primeira já escolhida. */
  logins?: [Lado, Lado]
}) {
  const [estado, acao, pendente] = useActionState<EstadoUnificacao, FormData>(
    unificarCadastroAction,
    {}
  )
  const [loginFica, setLoginFica] = useState(logins?.[0].usuarioId ?? "")
  const escolhido = logins?.find((l) => l.usuarioId === loginFica)
  const descartado = logins?.find((l) => l.usuarioId !== loginFica)
  const quemFica = escolhido?.rotulo ?? fica
  const quemSai = descartado?.rotulo ?? sai

  const envio = useEnvioFormulario(acao, estado, {
    antes: (e) =>
      confirmarEnvio(e, {
        titulo: "Unificar os cadastros?",
        descricao: logins
          ? `Fica ${quemFica}. Tudo o que está em ${quemSai} (diretoria, permissões, vínculos, pedidos…) passa para ele. O login de ${quemSai} é desligado: a pessoa passa a entrar só com o login de ${quemFica}. Não dá para desfazer pela tela.`
          : `Fica ${quemFica}. Tudo o que está em ${quemSai} (diretoria, permissões, vínculos, pedidos…) passa para ele, e ${quemSai} fica inativo, marcado como unificado. Não dá para desfazer pela tela.`,
        confirmar: logins ? "Unificar e desligar o outro login" : "Unificar",
        destrutivo: Boolean(logins),
      }),
  })
  return (
    <form action={acao} {...envio} className="grid gap-1">
      <input type="hidden" name="usuario_id" value={usuarioId} />
      <input type="hidden" name="outro_id" value={outroId} />
      <input type="hidden" name="voltar" value={voltar} />
      {logins && (
        <label className="grid gap-1 text-xs">
          <span className="text-muted-foreground">Os dois têm login. Qual login fica?</span>
          <SelectNativo
            name="login_fica"
            value={loginFica}
            onChange={(e) => setLoginFica(e.target.value)}
            className="w-auto text-xs md:text-xs"
          >
            {logins.map((l) => (
              <option key={l.usuarioId} value={l.usuarioId}>
                {l.rotulo}
              </option>
            ))}
          </SelectNativo>
        </label>
      )}
      <Button type="submit" size="sm" variant="outline" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Merge />}
        Unificar
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
      {estado.ok && <span className="text-success-fg text-xs">{estado.ok}</span>}
    </form>
  )
}
