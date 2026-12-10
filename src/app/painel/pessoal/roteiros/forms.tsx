"use client"

import { useActionState, useState } from "react"
import { Check, CircleSlash, KeyRound, Loader2, RotateCcw, Save, UserMinus, UserPlus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"
import { AVISOS_PREVIOS, MOTIVOS_DESLIGAMENTO, type MarcaItem } from "@/lib/pessoal-roteiro"
import { VINCULOS_INSTITUICAO } from "@/lib/vinculos-instituicao"

import {
  admitirAction,
  concluirAction,
  cortarAcessoAction,
  desligarAction,
  experienciaAction,
  itensEntidadeAction,
  marcarItemAction,
  motivoAction,
  type EstadoAdmissao,
} from "./actions"

function Retorno({ estado }: { estado: EstadoForm }) {
  if (estado.erro)
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  if (estado.ok)
    return (
      <Alert className="border-success/40 text-success-fg">
        <AlertDescription>{estado.ok}</AlertDescription>
      </Alert>
    )
  return null
}

const VINCULOS_QUADRO = VINCULOS_INSTITUICAO.filter((v) => v !== "Diretor(a)" && v !== "Prestador(a) de serviço")

export function AdmitirForm({ lotacoes, hoje }: { lotacoes: string[]; hoje: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoAdmissao, FormData>(admitirAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  const [experiencia, setExperiencia] = useState(true)
  return (
    <form action={formAction} {...envio} className="grid gap-5">
      <Retorno estado={estado} />
      {estado.parecidos && (
        <div className="grid gap-2 rounded-lg border p-3 text-sm">
          <p className="font-medium">Cadastros com o mesmo nome:</p>
          <ul className="text-muted-foreground list-disc pl-5">
            {estado.parecidos.map((p, i) => (
              <li key={i}>
                {p.nome ?? "(sem nome)"}
                {p.email ? ` — ${p.email}` : ""}
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="nome_confirmado" /> É outra pessoa: cadastrar mesmo assim
          </label>
        </div>
      )}
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Quem</legend>
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <div className="grid gap-1.5">
            <Label htmlFor="a-cpf">CPF</Label>
            <Input id="a-cpf" name="cpf" required inputMode="numeric" placeholder="000.000.000-00" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="a-nome">Nome completo</Label>
            <Input id="a-nome" name="nome" required maxLength={150} />
          </div>
        </div>
        <div className="grid gap-1.5 sm:max-w-md">
          <Label htmlFor="a-email">E-mail pessoal (opcional)</Label>
          <Input id="a-email" name="email" type="email" maxLength={150} />
          <span className="text-muted-foreground text-xs">
            Se o CPF já tem cadastro (ex.: um filiado), o sistema usa o que existe — não cria outro. O e-mail é o login do Meu perfil.
          </span>
        </div>
      </fieldset>
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Vínculo</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="grid gap-1.5">
            <Label htmlFor="a-vinc">Tipo</Label>
            <SelectNativo id="a-vinc" name="vinculo" defaultValue="Funcionário(a)">
              {VINCULOS_QUADRO.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </SelectNativo>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="a-adm">Admissão</Label>
            <Input id="a-adm" name="admissao" type="date" required defaultValue={hoje} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="a-cargo">Cargo</Label>
            <Input id="a-cargo" name="cargo" required maxLength={120} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="a-lot">Lotação</Label>
            <Input id="a-lot" name="lotacao" list="a-lotacoes" maxLength={120} />
            <datalist id="a-lotacoes">
              {lotacoes.map((l) => (
                <option key={l} value={l} />
              ))}
            </datalist>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="a-reg">Regime</Label>
            <Input id="a-reg" name="regime" placeholder="CLT" maxLength={60} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="a-mat">Matrícula</Label>
            <Input id="a-mat" name="matricula" maxLength={40} />
          </div>
        </div>
      </fieldset>
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Contrato de experiência</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="experiencia" checked={experiencia} onChange={(e) => setExperiencia(e.target.checked)} /> Admitido em
          experiência
        </label>
        {experiencia && (
          <div className="grid gap-3 sm:grid-cols-[12rem_12rem]">
            <div className="grid gap-1.5">
              <Label htmlFor="a-d1">Primeiro período (dias)</Label>
              <Input id="a-d1" name="dias1" type="number" min={1} max={90} defaultValue={45} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="a-d2">Prorrogação (dias)</Label>
              <Input id="a-d2" name="dias2" type="number" min={0} max={89} defaultValue={45} />
            </div>
          </div>
        )}
        <span className="text-muted-foreground text-xs">Até 90 dias no total. O aviso chega 10 dias antes do fim de cada período, para prorrogar, efetivar ou desligar.</span>
      </fieldset>
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <UserPlus />}
          Admitir e abrir o roteiro
        </Button>
      </div>
    </form>
  )
}

function CamposMotivo({ motivo, aviso }: { motivo?: string | null; aviso?: string | null }) {
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor="d-motivo">Motivo</Label>
        <SelectNativo id="d-motivo" name="motivo" required defaultValue={motivo ?? ""}>
          <option value="">Escolha…</option>
          {MOTIVOS_DESLIGAMENTO.map((m) => (
            <option key={m.chave} value={m.chave}>
              {m.rotulo}
            </option>
          ))}
        </SelectNativo>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="d-aviso">Aviso prévio</Label>
        <SelectNativo id="d-aviso" name="aviso" defaultValue={aviso ?? ""}>
          <option value="">—</option>
          {AVISOS_PREVIOS.map((a) => (
            <option key={a.chave} value={a.chave}>
              {a.rotulo}
            </option>
          ))}
        </SelectNativo>
      </div>
    </>
  )
}

export function DesligarForm({ vinculoId, nome, hoje, motivo }: { vinculoId: string; nome: string; hoje: string; motivo: string | null }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(desligarAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) => confirmarEnvio(e, { titulo: `Desligar ${nome}?`, descricao: "A pessoa sai dos ativos na data informada e o roteiro de desligamento é aberto.", confirmar: "Desligar" }),
  })
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <Retorno estado={estado} />
      <input type="hidden" name="vinculo_id" value={vinculoId} />
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr_12rem]">
        <div className="grid gap-1.5">
          <Label htmlFor="d-data">Último dia do contrato</Label>
          <Input id="d-data" name="data" type="date" required defaultValue={hoje} />
        </div>
        <CamposMotivo motivo={motivo} />
      </div>
      <div>
        <Button type="submit" variant="destructive" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <UserMinus />}
          Desligar e abrir o roteiro
        </Button>
      </div>
    </form>
  )
}

export function MotivoForm({ id, motivo, aviso }: { id: string; motivo: string | null; aviso: string | null }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(motivoAction, {})
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
        <CamposMotivo motivo={motivo} aviso={aviso} />
        <Button type="submit" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Gravar
        </Button>
      </div>
    </form>
  )
}

export function AcoesItem({
  id,
  chave,
  marca,
  concluido,
  falta,
  acao,
}: {
  id: string
  chave: string
  marca: MarcaItem | null
  concluido: boolean
  falta: boolean
  acao?: "cortar_acesso"
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(marcarItemAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  const [corte, acaoCorte, cortando] = useActionState<EstadoForm, FormData>(cortarAcessoAction, {})
  const envioCorte = useEnvioFormulario(acaoCorte, corte, {
    antes: (e) =>
      confirmarEnvio(e, {
        titulo: "Cortar o acesso?",
        descricao: "Tira as permissões e os perfis, encerra as sessões abertas e desliga o Telegram. O cadastro e o histórico ficam.",
        confirmar: "Cortar o acesso",
      }),
  })
  const [dispensando, setDispensando] = useState(false)
  if (concluido) return null
  if (marca)
    return (
      <form action={formAction} {...envio} className="flex items-center gap-2">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="chave" value={chave} />
        <Button type="submit" size="sm" variant="ghost" disabled={pendente} aria-label="Desfazer a marca">
          {pendente ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          Desfazer
        </Button>
        {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
      </form>
    )
  if (!falta) return null
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {acao === "cortar_acesso" && (
          <form action={acaoCorte} {...envioCorte}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" size="sm" variant="destructive" disabled={cortando}>
              {cortando ? <Loader2 className="animate-spin" /> : <KeyRound />}
              Cortar o acesso
            </Button>
          </form>
        )}
        <form action={formAction} {...envio} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="chave" value={chave} />
          {dispensando ? (
            <>
              <Input name="obs" required placeholder="Por que dispensar?" className="h-8 w-56 text-sm" autoFocus />
              <Button type="submit" size="sm" variant="outline" name="situacao" value="dispensado" disabled={pendente}>
                <CircleSlash />
                Dispensar
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDispensando(false)}>
                Voltar
              </Button>
            </>
          ) : (
            <>
              <Input name="obs" placeholder="Observação (opcional)" className="h-8 w-48 text-sm" />
              <Button type="submit" size="sm" variant="outline" name="situacao" value="feito" disabled={pendente}>
                {pendente ? <Loader2 className="animate-spin" /> : <Check />}
                Feito
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDispensando(true)}>
                Dispensar
              </Button>
            </>
          )}
        </form>
      </div>
      {(estado.erro || corte.erro || corte.ok) && <Retorno estado={estado.erro ? estado : corte} />}
    </div>
  )
}

export function ConcluirForm({ id, concluido, faltam }: { id: string; concluido: boolean; faltam: number }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(concluirAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      {concluido && <input type="hidden" name="reabrir" value="1" />}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant={concluido ? "outline" : "default"} disabled={pendente || (!concluido && faltam > 0)}>
          {pendente ? <Loader2 className="animate-spin" /> : concluido ? <RotateCcw /> : <Check />}
          {concluido ? "Reabrir o roteiro" : "Concluir o roteiro"}
        </Button>
        {!concluido && faltam > 0 && (
          <span className="text-muted-foreground text-xs">{faltam === 1 ? "Falta 1 item." : `Faltam ${faltam} itens.`}</span>
        )}
      </div>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}

export function ItensEntidadeForm({ tipo, itens }: { tipo: "admissao" | "desligamento"; itens: string[] }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(itensEntidadeAction, {})
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  return (
    <form action={formAction} {...envio} className="grid gap-2">
      <input type="hidden" name="tipo" value={tipo} />
      <Label htmlFor={`it-${tipo}`}>{tipo === "admissao" ? "Na admissão" : "No desligamento"} (um por linha)</Label>
      <Textarea id={`it-${tipo}`} name="itens" rows={4} defaultValue={itens.join("\n")} placeholder="Ex.: Cartão do estacionamento" />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Gravar
        </Button>
        {estado.ok && <span className="text-success-fg text-xs">{estado.ok}</span>}
        {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
      </div>
    </form>
  )
}

export function ExperienciaForm({ vinculoId, etapa, dias1 }: { vinculoId: string; etapa: "primeiro" | "prorrogacao"; dias1: number }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(experienciaAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="vinculo_id" value={vinculoId} />
      <input type="hidden" name="etapa" value={etapa} />
      {etapa === "primeiro" && (
        <>
          <Input name="dias2" type="number" min={1} max={90 - dias1} defaultValue={Math.min(45, 90 - dias1)} className="h-8 w-20 text-sm" aria-label="Dias da prorrogação" />
          <Button type="submit" size="sm" variant="outline" name="decisao" value="prorrogar" disabled={pendente}>
            Prorrogar
          </Button>
        </>
      )}
      <Button type="submit" size="sm" variant="outline" name="decisao" value="efetivar" disabled={pendente}>
        Efetivar
      </Button>
      <Button type="submit" size="sm" variant="ghost" className="text-destructive" name="decisao" value="desligar" disabled={pendente}>
        Desligar
      </Button>
      {pendente && <Loader2 className="size-4 animate-spin" />}
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
      {estado.ok && <span className="text-success-fg text-xs">{estado.ok}</span>}
    </form>
  )
}
