"use client"

import { useActionState } from "react"
import Link from "next/link"
import { Loader2, Save } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PreferenciasAviso } from "@/lib/db/avisos"
import { EVENTOS_TELEGRAM, type EventoTelegram, type GrupoEvento } from "@/lib/telegram-eventos"

import { salvarPreferenciasAvisoAction } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

const GRUPOS: { grupo: GrupoEvento; titulo: string; nota: string }[] = [
  {
    grupo: "notificacao",
    titulo: "Notificações sobre você",
    nota: "Também ficam no sino do painel, como histórico.",
  },
  {
    grupo: "pendencia",
    titulo: "Quando chega uma pendência para você",
    nota: "Não vão para o sino: a caixa de entrada do painel já mostra — e some quando é resolvida. Se a fila tem um responsável nomeado em Gestão → Quem cuida de quê e não é você, o aviso só chega se você acompanhar a fila (na caixa de entrada, em Outras filas).",
  },
  {
    grupo: "resumo",
    titulo: "Lembrete e resumos",
    nota: "Não vão para o sino.",
  },
]

/**
 * Linha por evento, agrupada pelo tipo, uma coluna por canal (e-mail,
 * Telegram e celular). Só os avisos que a pessoa pode receber; tudo nasce
 * desmarcado.
 */
export function AvisosForm({
  prefs,
  permitidos,
  temEmail,
  telegramAtivo,
  celular,
  celularAtivo,
}: {
  prefs: PreferenciasAviso
  /** Avisos das áreas em que a pessoa tem permissão (perfil-avisos.ts). */
  permitidos: EventoTelegram[]
  temEmail: boolean
  telegramAtivo: boolean
  /** Web Push configurado no servidor: mostra a coluna "Celular". */
  celular: boolean
  /** Algum aparelho já autorizado a receber no celular. */
  celularAtivo: boolean
}) {
  const [estado, action, salvando] = useActionState(salvarPreferenciasAvisoAction, {})
  const envio = useEnvioFormulario(action, estado)
  const pode = new Set(permitidos)
  const grupos = GRUPOS.map((g) => ({
    ...g,
    eventos: EVENTOS_TELEGRAM.filter((e) => e.grupo === g.grupo && pode.has(e.chave)),
  })).filter((g) => g.eventos.length > 0)
  const colunas = celular ? 4 : 3

  return (
    <form action={action} {...envio} className="grid gap-4">
      {!telegramAtivo && (
        <p className="text-muted-foreground text-sm">
          O Telegram só entrega depois de{" "}
          <Link href="#telegram" className="underline underline-offset-4">
            vincular o bot e confirmar o telefone
          </Link>
          . As escolhas ficam guardadas para quando isso acontecer.
        </p>
      )}
      {celular && !celularAtivo && (
        <p className="text-muted-foreground text-sm">
          O celular só recebe depois de ligar “Receber no celular” acima, no aparelho. As escolhas ficam guardadas.
        </p>
      )}
      {!temEmail && (
        <p className="text-muted-foreground text-sm">
          Sua conta não tem e-mail cadastrado — peça à gestão para incluir.
        </p>
      )}

      <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Aviso</TableHead>
              <TableHead className="w-20 text-center">E-mail</TableHead>
              <TableHead className="w-20 text-center">Telegram</TableHead>
              {celular && <TableHead className="w-20 text-center">Celular</TableHead>}
            </TableRow>
          </TableHeader>
          {grupos.map((g) => (
          <TableBody key={g.grupo}>
            <TableRow className="border-0 hover:bg-transparent">
              <TableCell colSpan={colunas} className="pt-4 pb-1 whitespace-normal">
                <span className="block text-sm font-semibold">{g.titulo}</span>
                <span className="text-muted-foreground block text-xs">{g.nota}</span>
              </TableCell>
            </TableRow>
            {g.eventos.map(({ chave, rotulo }) => (
              <TableRow key={chave}>
                <TableCell className="whitespace-normal">
                  <label htmlFor={`email-${chave}`}>{rotulo}</label>
                </TableCell>
                <TableCell className="text-center">
                  <Checkbox
                    id={`email-${chave}`}
                    name={`email:${chave}`}
                    defaultChecked={prefs.email[chave]}
                    aria-label={`E-mail: ${rotulo}`}
                  />
                </TableCell>
                <TableCell className="text-center">
                  <Checkbox
                    name={`telegram:${chave}`}
                    defaultChecked={prefs.telegram[chave]}
                    aria-label={`Telegram: ${rotulo}`}
                  />
                </TableCell>
                {celular && (
                  <TableCell className="text-center">
                    <Checkbox
                      name={`push:${chave}`}
                      defaultChecked={prefs.push[chave]}
                      aria-label={`Celular: ${rotulo}`}
                    />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
          ))}
      </Table>

      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {estado.ok && (
        <Alert variant="success">
          <AlertDescription>Preferências salvas.</AlertDescription>
        </Alert>
      )}

      <Button type="submit" size="sm" disabled={salvando} className="w-fit">
        {salvando ? <Loader2 className="animate-spin" /> : <Save />}
        Salvar preferências
      </Button>
    </form>
  )
}
