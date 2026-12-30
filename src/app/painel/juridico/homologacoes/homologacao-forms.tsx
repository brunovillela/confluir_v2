"use client"

import { useActionState, useState } from "react"
import { Loader2, Save, Upload } from "lucide-react"

import { FiliadoPicker, type SugestaoFiliado } from "@/components/filiado-picker"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { MOTIVOS_RESCISAO } from "@/lib/juridico-constantes"
import { RESULTADOS } from "@/lib/juridico-homologacao"

import {
  atualizarHomologacaoAction,
  criarHomologacaoAction,
} from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { SelectNativo } from "@/components/ui/select-nativo"

export type OpcaoFonte = { id: string; rotulo: string }

type ValoresIniciais = {
  id: string
  data: string | null
  data_demissao: string | null
  motivo: string | null
  fonte_pg_id: string | null
  observacoes: string | null
  filiadoInicial: SugestaoFiliado | null
  trabalhador_nome: string | null
  trabalhador_cpf: string | null
  temParecer: boolean
  resultado: string | null
  ressalvas: string | null
  data_pagamento: string | null
  data_entrega_documentos: string | null
}

/** Campos partilhados entre criação e edição. */
function CamposHomologacao({
  buscaFiliadoEndpoint,
  fontes,
  inicial,
}: {
  buscaFiliadoEndpoint: string
  fontes: OpcaoFonte[]
  inicial?: ValoresIniciais
}) {
  // O trabalhador é um filiado OU um não-filiado (nome/CPF livres).
  const [naoFiliado, setNaoFiliado] = useState(
    inicial ? !inicial.filiadoInicial : false
  )
  const [resultado, setResultado] = useState(inicial?.resultado ?? "")

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="data">Data da homologação *</Label>
          <Input
            id="data"
            name="data"
            type="date"
            required
            defaultValue={inicial?.data ?? ""}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="data_demissao">Data da demissão</Label>
          <Input
            id="data_demissao"
            name="data_demissao"
            type="date"
            defaultValue={inicial?.data_demissao ?? ""}
          />
          <p className="text-muted-foreground text-xs">Último dia do contrato. O prazo do pagamento conta daqui.</p>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="data_pagamento">Verbas pagas em</Label>
          <Input id="data_pagamento" name="data_pagamento" type="date" defaultValue={inicial?.data_pagamento ?? ""} />
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="data_entrega_documentos">Documentos entregues em</Label>
          <Input id="data_entrega_documentos" name="data_entrega_documentos" type="date" defaultValue={inicial?.data_entrega_documentos ?? ""} />
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="motivo">Motivo da rescisão</Label>
        <SelectNativo
          id="motivo"
          name="motivo"
          defaultValue={inicial?.motivo ?? ""}

        >
          <option value="">Não informado</option>
          {MOTIVOS_RESCISAO.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </SelectNativo>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="fonte_pg_id">Empregador</Label>
        <SelectNativo
          id="fonte_pg_id"
          name="fonte_pg_id"
          defaultValue={inicial?.fonte_pg_id ?? ""}

        >
          <option value="">Não informado</option>
          {fontes.map((f) => (
            <option key={f.id} value={f.id}>
              {f.rotulo}
            </option>
          ))}
        </SelectNativo>
      </div>

      {/* Trabalhador: filiado ou não-filiado */}
      <fieldset className="grid gap-3 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Trabalhador</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="vinculo_ui"
              checked={!naoFiliado}
              onChange={() => setNaoFiliado(false)}
            />
            Filiado
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="vinculo_ui"
              checked={naoFiliado}
              onChange={() => setNaoFiliado(true)}
            />
            Não-filiado
          </label>
        </div>

        {/* O input hidden filiado_id só vale quando "Filiado" está ativo.
            No modo não-filiado, desmontamos o picker para não enviar id. */}
        {!naoFiliado ? (
          <FiliadoPicker
            endpoint={buscaFiliadoEndpoint}
            nome="filiado_id"
            inicial={inicial?.filiadoInicial ?? null}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="trabalhador_nome">Nome *</Label>
              <Input
                id="trabalhador_nome"
                name="trabalhador_nome"
                defaultValue={inicial?.trabalhador_nome ?? ""}
                placeholder="Nome completo do trabalhador"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="trabalhador_cpf">CPF</Label>
              <Input
                id="trabalhador_cpf"
                name="trabalhador_cpf"
                inputMode="numeric"
                defaultValue={inicial?.trabalhador_cpf ?? ""}
                placeholder="Somente números"
              />
            </div>
          </div>
        )}
      </fieldset>

      <div className="grid gap-1.5">
        <Label htmlFor="resultado">Resultado</Label>
        <SelectNativo id="resultado" name="resultado" value={resultado} onChange={(e) => setResultado(e.target.value)}>
          <option value="">Não informado</option>
          {RESULTADOS.map((r) => (
            <option key={r.valor} value={r.valor}>
              {r.rotulo}
            </option>
          ))}
        </SelectNativo>
      </div>
      {(resultado === "com_ressalvas" || resultado === "recusada") && (
        <div className="grid gap-1.5">
          <Label htmlFor="ressalvas">{resultado === "recusada" ? "Por que não foi homologada" : "Ressalvas *"}</Label>
          <Textarea
            id="ressalvas"
            name="ressalvas"
            rows={3}
            maxLength={8000}
            required={resultado === "com_ressalvas"}
            defaultValue={inicial?.ressalvas ?? ""}
          />
        </div>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor="observacoes">Observações</Label>
        <Textarea
          id="observacoes"
          name="observacoes"
          rows={3}
          defaultValue={inicial?.observacoes ?? ""}
          placeholder="Anotações sobre o acerto rescisório, pendências etc."
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="parecer">
          Parecer jurídico (PDF)
          {inicial?.temParecer && (
            <span className="text-muted-foreground ml-2 text-xs font-normal">
              — enviar um novo substitui o atual
            </span>
          )}
        </Label>
        <Input id="parecer" name="parecer" type="file" accept="application/pdf" />
      </div>
    </div>
  )
}

export function NovaHomologacaoForm({
  buscaFiliadoEndpoint,
  fontes,
}: {
  buscaFiliadoEndpoint: string
  fontes: OpcaoFonte[]
}) {
  const [estado, formAction, pendente] = useActionState(
    criarHomologacaoAction,
    {}
  )
  const envio1 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio1} className="grid max-w-2xl gap-4">
      <CamposHomologacao
        buscaFiliadoEndpoint={buscaFiliadoEndpoint}
        fontes={fontes}
      />
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar homologação
        </Button>
      </div>
    </form>
  )
}

export function EditarHomologacaoForm({
  buscaFiliadoEndpoint,
  fontes,
  inicial,
}: {
  buscaFiliadoEndpoint: string
  fontes: OpcaoFonte[]
  inicial: ValoresIniciais
}) {
  const [estado, formAction, pendente] = useActionState(
    atualizarHomologacaoAction,
    {}
  )
  const envio2 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio2} className="grid gap-4">
      <input type="hidden" name="id" value={inicial.id} />
      <CamposHomologacao
        buscaFiliadoEndpoint={buscaFiliadoEndpoint}
        fontes={fontes}
        inicial={inicial}
      />
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Upload />}
          Salvar alterações
        </Button>
      </div>
    </form>
  )
}
