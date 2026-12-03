"use client"

import { useActionState, useState } from "react"
import { Loader2, Save } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { type EstadoForm } from "@/lib/contas"
import { TIPOS_PROJETO } from "@/lib/projetos-constantes"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

const SELECT =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

export type ProjetoFormDados = {
  id?: string
  titulo?: string | null
  tipo?: string | null
  detalhamento?: string | null
  orcamento?: number | null
  inicio?: string | null
  termino_previsao?: string | null
  centro_custo_id?: string | null
  departamento_id?: string | null
  estrategico?: boolean | null
}

export function ProjetoForm({
  action,
  dados,
  centros,
  departamentos,
  travaCentro = null,
}: {
  action: (prev: EstadoForm, formData: FormData) => Promise<EstadoForm>
  dados?: ProjetoFormDados
  /** Centros que aceitam lançamento, cada um com o departamento dono. */
  centros: { id: string; rotulo: string; departamentoId: string | null }[]
  departamentos: { id: string; nome: string }[]
  /** Por que o departamento e o centro não podem mudar (ordem paga, sem Financeiro). */
  travaCentro?: string | null
}) {
  const [estado, formAction, pendente] = useActionState(action, {})
  const envio = useEnvioFormulario(formAction, estado)
  // O centro de custo é filtrado pelo departamento responsável e só se
  // habilita depois dele, como em Ajudas e Contratos.
  const [depto, setDepto] = useState(dados?.departamento_id ?? "")
  const [centro, setCentro] = useState(dados?.centro_custo_id ?? "")
  // O centro gravado que não é de departamento nenhum (projeto antigo) segue
  // na lista, para salvar sem apagá-lo.
  const centrosVisiveis = centros.filter((c) =>
    depto ? c.departamentoId === depto : c.id === dados?.centro_custo_id && !c.departamentoId
  )
  const centroSelecionado = centrosVisiveis.some((c) => c.id === centro) ? centro : ""

  return (
    // Tela larga: os dados à esquerda e o detalhamento (texto longo) à direita,
    // em vez de uma coluna estreita de 2xl deixando metade do cartão vazia.
    <form action={formAction} {...envio} className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
      {dados?.id && <input type="hidden" name="projeto_id" value={dados.id} />}

      <div className="grid content-start gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="titulo">Título do projeto *</Label>
          <Input
            id="titulo"
            name="titulo"
            required
            defaultValue={dados?.titulo ?? ""}
            placeholder="Ex.: Festa Julina do NF"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="tipo">Tipo *</Label>
            <select
              id="tipo"
              name="tipo"
              required
              defaultValue={dados?.tipo ?? ""}
              className={SELECT}
            >
              <option value="" disabled>
                (selecione)
              </option>
              {[
                ...TIPOS_PROJETO,
                ...(dados?.tipo &&
                !(TIPOS_PROJETO as readonly string[]).includes(dados.tipo)
                  ? [dados.tipo]
                  : []),
              ].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="orcamento">Orçamento (R$)</Label>
            <Input
              id="orcamento"
              name="orcamento"
              type="number"
              min={0}
              step="0.01"
              defaultValue={dados?.orcamento ?? ""}
              className="tabular-nums"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="inicio">Início</Label>
            <Input
              id="inicio"
              name="inicio"
              type="date"
              defaultValue={dados?.inicio ?? ""}
              className="[color-scheme:light] dark:[color-scheme:dark]"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="termino_previsao">Término previsto</Label>
            <Input
              id="termino_previsao"
              name="termino_previsao"
              type="date"
              defaultValue={dados?.termino_previsao ?? ""}
              className="[color-scheme:light] dark:[color-scheme:dark]"
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="departamento_id">Departamento responsável</Label>
            <select
              id="departamento_id"
              name={travaCentro ? undefined : "departamento_id"}
              value={depto}
              onChange={(e) => setDepto(e.target.value)}
              disabled={Boolean(travaCentro)}
              className={SELECT}
            >
              <option value="">Não informado</option>
              {departamentos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="centro_custo_id">Centro de custo</Label>
            <select
              id="centro_custo_id"
              name={travaCentro ? undefined : "centro_custo_id"}
              value={centroSelecionado}
              onChange={(e) => setCentro(e.target.value)}
              disabled={(!depto && centrosVisiveis.length === 0) || Boolean(travaCentro)}
              className={SELECT}
            >
              <option value="">
                {!depto
                  ? "Escolha o departamento primeiro"
                  : centrosVisiveis.length === 0
                    ? "Nenhum centro neste departamento"
                    : "(não vinculado)"}
              </option>
              {centrosVisiveis.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.rotulo}
                </option>
              ))}
            </select>
            {/* Travado, o select desabilitado não vai no envio: seguem escondidos os
                valores gravados (não os filtrados, que somem se o centro não for do
                departamento e apagariam o centro sem ninguém pedir). */}
            {travaCentro && (
              <>
                <input type="hidden" name="departamento_id" value={dados?.departamento_id ?? ""} />
                <input type="hidden" name="centro_custo_id" value={dados?.centro_custo_id ?? ""} />
              </>
            )}
            {travaCentro ? (
              <span className="text-warning-fg text-xs">{travaCentro}</span>
            ) : (
              dados?.id && (
                <span className="text-muted-foreground text-xs">
                  Trocar o centro troca também o das ordens de pagamento do projeto (compras, custeios, reembolsos e
                  as lançadas direto nele), salvo as com rateio e as de mês já fechado. Com ordem em Processando ou
                  paga, só o Financeiro troca o centro.
                </span>
              )
            )}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="estrategico"
            value="1"
            defaultChecked={dados?.estrategico === true}
            className="size-4"
          />
          Projeto estratégico
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="detalhamento">Detalhamento</Label>
        <textarea
          id="detalhamento"
          name="detalhamento"
          rows={8}
          defaultValue={dados?.detalhamento ?? ""}
          className="border-input bg-background text-foreground min-h-24 flex-1 rounded-md border px-3 py-2 text-sm shadow-xs outline-none"
          placeholder="Descrição, objetivos e observações do projeto"
        />
      </div>

      {estado.erro && <p className="text-destructive text-sm lg:col-span-2">{estado.erro}</p>}
      <div className="lg:col-span-2">
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          {dados?.id ? "Salvar alterações" : "Cadastrar projeto"}
        </Button>
      </div>
    </form>
  )
}
