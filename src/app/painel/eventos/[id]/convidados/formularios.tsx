"use client"

import { useActionState, useState } from "react"
import { Loader2, Trash2, Upload, UserPlus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table"
import { mascaraCpf, mascaraTelefone } from "@/lib/mascaras"

import {
  excluirConvidadoAction,
  importarPlanilhaAction,
  lancarConvidadoAction,
} from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

export function ImportarPlanilha({ eventoId }: { eventoId: string }) {
  const [estado, formAction, pendente] = useActionState(
    importarPlanilhaAction,
    {}
  )
  const envio1 = useEnvioFormulario(formAction, estado)

  return (
    <form action={formAction} {...envio1} className="grid gap-4 pt-2">
      <input type="hidden" name="eventoId" value={eventoId} />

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

      {estado.problemas && estado.problemas.length > 0 && (
        <div className="rounded-md border">
          <div className="border-b px-3 py-2 text-sm font-medium">
            Linhas com problema
          </div>
          <div className="max-h-72 overflow-y-auto">
            <Table>
              <TableBody>
                {estado.problemas.map((p) => (
                  <TableRow key={`${p.linha}-${p.motivo}`}>
                    <TableCell className="text-muted-foreground w-16 px-3 tabular-nums">
                      linha {p.linha}
                    </TableCell>
                    <TableCell className="px-3 whitespace-normal">{p.nome}</TableCell>
                    <TableCell className="text-muted-foreground px-3 whitespace-normal">
                      {p.motivo}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="planilha">Planilha preenchida (.xlsx)</Label>
        <Input
          id="planilha"
          name="planilha"
          type="file"
          accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          required
        />
      </div>

      <label className="flex items-start gap-3 rounded-lg border p-3">
        <input
          type="checkbox"
          name="ignorar_erros"
          className="mt-0.5 size-4"
          defaultChecked={false}
        />
        <span className="text-sm">
          Importar as linhas certas mesmo assim
          <span className="text-muted-foreground block text-xs">
            Sem isto, um erro em qualquer linha impede a importação inteira — o
            que costuma ser o que você quer da primeira vez.
            {estado.aguardando
              ? ` Marcando, entram ${estado.aguardando} convidado(s).`
              : ""}
          </span>
        </span>
      </label>

      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Upload />}
          Importar
        </Button>
      </div>
    </form>
  )
}

export function LancarConvidado({ eventoId }: { eventoId: string }) {
  const [estado, formAction, pendente] = useActionState(
    lancarConvidadoAction,
    {}
  )
  const envio2 = useEnvioFormulario(formAction, estado)
  const [cpf, setCpf] = useState("")
  const [telefone, setTelefone] = useState("")

  return (
    <form action={formAction} {...envio2} className="grid gap-4 pt-2">
      <input type="hidden" name="eventoId" value={eventoId} />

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

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="nome">Nome completo</Label>
          <Input id="nome" name="nome" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cpf">CPF</Label>
          <Input
            id="cpf"
            name="cpf"
            inputMode="numeric"
            placeholder="000.000.000-00"
            value={cpf}
            onChange={(e) => setCpf(mascaraCpf(e.target.value))}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" name="email" type="email" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="telefone">Telefone</Label>
          <Input
            id="telefone"
            name="telefone"
            inputMode="tel"
            placeholder="(22) 90000-0000"
            value={telefone}
            onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
          />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="convidado_por">A convite de</Label>
          <Input
            id="convidado_por"
            name="convidado_por"
            placeholder="diretor, departamento, entidade parceira…"
          />
        </div>
      </div>

      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <UserPlus />}
          Lançar convidado
        </Button>
      </div>
    </form>
  )
}

export function RemoverConvidado({
  eventoId,
  inscricaoId,
  nome,
}: {
  eventoId: string
  inscricaoId: string
  nome: string
}) {
  const [estado, formAction, pendente] = useActionState(
    excluirConvidadoAction,
    {}
  )
  const envio3 = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(
        e,
        `Remover ${nome} da lista de convidados? A inscrição é apagada e a vaga fica livre. Para voltar, é preciso convidar de novo.`
      ),
  })

  return (
    <form action={formAction} {...envio3} className="flex items-center gap-2">
      <input type="hidden" name="eventoId" value={eventoId} />
      <input type="hidden" name="inscricaoId" value={inscricaoId} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        disabled={pendente}
        aria-label={`Remover ${nome}`}
        dica={`Remover ${nome}`}
      >
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
      </Button>
      {estado.erro && (
        <span className="text-destructive text-xs">{estado.erro}</span>
      )}
    </form>
  )
}
