"use client"

import { useActionState } from "react"
import Link from "next/link"
import { Loader2, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { CentroCusto } from "@/lib/db/financeiro"

import {
  atualizarCentroCusto,
  criarCentroCusto,
  excluirCentroCusto,
} from "./actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

const SELECT =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

export function CentroCustoForm({
  centro,
  tipos,
  departamentos,
  podeEditar = true,
}: {
  centro?: CentroCusto
  /** Tipos já usados (datalist). */
  tipos: string[]
  /** Departamentos do tenant: o centro só aparece nos contratos e compras do seu. */
  departamentos: { id: string; nome: string }[]
  podeEditar?: boolean
}) {
  const [estado, formAction, pendente] = useActionState(
    centro ? atualizarCentroCusto : criarCentroCusto,
    {}
  )
  const envio = useEnvioFormulario(formAction, estado)
  const [estadoExcluir, excluirAction, excluindo] = useActionState(
    excluirCentroCusto,
    {}
  )
  const envio2 = useEnvioFormulario(excluirAction, estadoExcluir, {
    antes: (e) => {
        confirmarEnvio(e, "Excluir este centro de custo? Contas usadas em ordens ou contratos não podem ser excluídas.")
      },
  })
  const erro = estado.erro ?? estadoExcluir.erro

  if (!podeEditar) return null

  return (
    <div className="grid gap-4">
      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      <form action={formAction} {...envio} className="grid gap-4">
        {centro && <input type="hidden" name="centro_id" value={centro.id} />}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dados da conta</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="nome_da_conta">Nome da conta *</Label>
              <Input
                id="nome_da_conta"
                name="nome_da_conta"
                required
                defaultValue={centro?.nome_da_conta ?? ""}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="acesso">Código de acesso</Label>
              <Input
                id="acesso"
                name="acesso"
                defaultValue={centro?.acesso ?? ""}
                placeholder="13203"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="classificador">Classificador</Label>
              <Input
                id="classificador"
                name="classificador"
                defaultValue={centro?.classificador ?? ""}
                placeholder="1.3.02.03.00.00"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tipo_da_conta">Tipo da conta</Label>
              <Input
                id="tipo_da_conta"
                name="tipo_da_conta"
                list="tipos-centro-custo"
                defaultValue={centro?.tipo_da_conta ?? ""}
                placeholder="Despesa, Receita, Ativo…"
              />
              <datalist id="tipos-centro-custo">
                {tipos.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="departamento_id">Departamento</Label>
              <select
                id="departamento_id"
                name="departamento_id"
                defaultValue={centro?.departamento_id ?? ""}
                className={SELECT}
              >
                <option value="">Sem departamento</option>
                {/* Departamento legado (fora da lista) não se perde ao salvar. */}
                {centro?.departamento_id &&
                  !departamentos.some((d) => d.id === centro.departamento_id) && (
                    <option value={centro.departamento_id}>(departamento atual)</option>
                  )}
                {departamentos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
              <p className="text-muted-foreground text-xs">
                Contratos, ajudas e compras só oferecem os centros do departamento escolhido.
              </p>
            </div>
            <label className="text-muted-foreground flex items-center gap-2 self-end pb-2 text-sm">
              <Checkbox
                name="usavel"
                defaultChecked={centro ? centro.usavel === true : true}
              />
              Conta usável (aparece nas opções de lançamento)
            </label>
            <div className="grid gap-1.5">
              <Label htmlFor="indicacoes">Indicações</Label>
              <textarea
                id="indicacoes"
                name="indicacoes"
                rows={2}
                defaultValue={centro?.indicacoes ?? ""}
                className="border-input placeholder:text-muted-foreground w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none"
                placeholder="Quando usar esta conta…"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="contraindicacoes">Contraindicações</Label>
              <textarea
                id="contraindicacoes"
                name="contraindicacoes"
                rows={2}
                defaultValue={centro?.contraindicacoes ?? ""}
                className="border-input placeholder:text-muted-foreground w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none"
                placeholder="Quando NÃO usar…"
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" asChild>
            <Link
              href={
                centro
                  ? `/painel/financeiro/centros-custo/${centro.id}`
                  : "/painel/financeiro/centros-custo"
              }
            >
              Cancelar
            </Link>
          </Button>
          <Button type="submit" disabled={pendente}>
            {pendente && <Loader2 className="animate-spin" />}
            {centro ? "Salvar alterações" : "Criar centro de custo"}
          </Button>
        </div>
      </form>

      {centro && (
        <form
          action={excluirAction} {...envio2}
          className="flex justify-end border-t pt-4"
        >
          <input type="hidden" name="centro_id" value={centro.id} />
          <Button
            type="submit"
            variant="ghost"
            disabled={excluindo}
            className="text-destructive hover:text-destructive"
          >
            {excluindo ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Excluir centro de custo
          </Button>
        </form>
      )}
    </div>
  )
}
