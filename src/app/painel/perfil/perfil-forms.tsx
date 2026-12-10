"use client"

import { useActionState } from "react"
import { Loader2, Plus, Save, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { type EstadoForm } from "@/lib/contas"
import {
  ESCOLARIDADES,
  ESTADOS_CIVIS,
  SEXOS,
  TIPOS_ENDERECO,
  TIPOS_TELEFONE,
} from "@/lib/perfil-constantes"

import {
  adicionarEnderecoAction,
  adicionarEmailAction,
  adicionarTelefoneAction,
  removerEmailAction,
  removerEnderecoAction,
  removerTelefoneAction,
  salvarPerfilAction,
} from "./actions"
import { SelectNativo } from "@/components/ui/select-nativo"

function opcoes(lista: readonly string[], atual: string | null) {
  const arr = [...lista]
  if (atual && !arr.includes(atual)) arr.push(atual)
  return arr
}

export type PerfilFormDados = {
  nomeGuerra: string | null
  email: string | null
  dataNascimento: string | null
  sexo: string | null
  estadoCivil: string | null
  escolaridade: string | null
}

export function PerfilForm({ dados }: { dados: PerfilFormDados }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(
    salvarPerfilAction,
    {}
  )

  return (
    <form action={formAction} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="nome_guerra">Como quer ser chamado(a)</Label>
          <Input
            id="nome_guerra"
            name="nome_guerra"
            defaultValue={dados.nomeGuerra ?? ""}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="email">E-mail principal (recebe os avisos)</Label>
          <Input id="email" name="email" type="email" defaultValue={dados.email ?? ""} />
          <span className="text-muted-foreground text-xs">
            Não muda o e-mail com que você entra no sistema.
          </span>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="data_nascimento">Data de nascimento</Label>
          <Input
            id="data_nascimento"
            name="data_nascimento"
            type="date"
            defaultValue={dados.dataNascimento ?? ""}

          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sexo">Sexo</Label>
          <SelectNativo id="sexo" name="sexo" defaultValue={dados.sexo ?? ""}>
            <option value="">(não informado)</option>
            {opcoes(SEXOS, dados.sexo).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="estado_civil">Estado civil</Label>
          <SelectNativo
            id="estado_civil"
            name="estado_civil"
            defaultValue={dados.estadoCivil ?? ""}

          >
            <option value="">(não informado)</option>
            {opcoes(ESTADOS_CIVIS, dados.estadoCivil).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="escolaridade">Escolaridade</Label>
          <SelectNativo
            id="escolaridade"
            name="escolaridade"
            defaultValue={dados.escolaridade ?? ""}

          >
            <option value="">(não informado)</option>
            {opcoes(ESCOLARIDADES, dados.escolaridade).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectNativo>
        </div>
      </div>

      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      {estado.ok && <p className="text-success-fg text-sm">{estado.ok}</p>}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar perfil
        </Button>
      </div>
    </form>
  )
}

// ── E-mails ─────────────────────────────────────────────────────────────────

const TIPOS_EMAIL = ["Pessoal", "Trabalho", "Outro"]

export function AdicionarEmail() {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(adicionarEmailAction, {})
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <div className="grid min-w-48 flex-1 gap-1.5">
        <Label htmlFor="email-novo">E-mail</Label>
        <Input id="email-novo" name="email" type="email" required placeholder="nome@exemplo.com" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="email-tipo">Tipo</Label>
        <SelectNativo id="email-tipo" name="tipo" defaultValue="Pessoal">
          {TIPOS_EMAIL.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </SelectNativo>
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Plus />}
        Adicionar
      </Button>
      {estado.erro && <p className="text-destructive w-full text-sm">{estado.erro}</p>}
    </form>
  )
}

export function RemoverEmail({ emailId }: { emailId: string }) {
  const [, formAction, pendente] = useActionState<EstadoForm, FormData>(removerEmailAction, {})
  return (
    <form action={formAction}>
      <input type="hidden" name="email_id" value={emailId} />
      <Button type="submit" variant="ghost" size="sm" disabled={pendente} aria-label="Remover e-mail">
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 className="text-destructive size-4" />}
      </Button>
    </form>
  )
}

// ── Telefones ───────────────────────────────────────────────────────────────

export function AdicionarTelefone() {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(
    adicionarTelefoneAction,
    {}
  )
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <div className="grid gap-1.5">
        <Label htmlFor="tel-numero">Número</Label>
        <Input id="tel-numero" name="numero" required placeholder="(22) 99999-9999" className="w-48" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="tel-tipo">Tipo</Label>
        <SelectNativo id="tel-tipo" name="tipo" defaultValue="Celular">
          {TIPOS_TELEFONE.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </SelectNativo>
      </div>
      <label className="flex items-center gap-2 pb-2 text-sm">
        <input type="checkbox" name="whatsapp" value="1" className="size-4" />
        WhatsApp
      </label>
      <Button type="submit" size="sm" variant="outline" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Plus />}
        Adicionar
      </Button>
      {estado.erro && <p className="text-destructive w-full text-sm">{estado.erro}</p>}
    </form>
  )
}

export function RemoverTelefone({ telefoneId }: { telefoneId: string }) {
  const [, formAction, pendente] = useActionState<EstadoForm, FormData>(
    removerTelefoneAction,
    {}
  )
  return (
    <form action={formAction}>
      <input type="hidden" name="telefone_id" value={telefoneId} />
      <Button type="submit" variant="ghost" size="sm" disabled={pendente} aria-label="Remover telefone">
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 className="text-destructive size-4" />}
      </Button>
    </form>
  )
}

// ── Endereços ───────────────────────────────────────────────────────────────

export function AdicionarEndereco() {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(
    adicionarEnderecoAction,
    {}
  )
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-6">
      <label className="grid gap-1 text-xs sm:col-span-4">
        Logradouro
        <Input name="logradouro" />
      </label>
      <label className="grid gap-1 text-xs sm:col-span-2">
        Número
        <Input name="numero" />
      </label>
      <label className="grid gap-1 text-xs sm:col-span-3">
        Complemento
        <Input name="complemento" />
      </label>
      <label className="grid gap-1 text-xs sm:col-span-3">
        Bairro
        <Input name="bairro" />
      </label>
      <label className="grid gap-1 text-xs sm:col-span-3">
        Cidade
        <Input name="cidade" />
      </label>
      <label className="grid gap-1 text-xs">
        UF
        <Input name="estado" maxLength={2} className="uppercase" />
      </label>
      <label className="grid gap-1 text-xs sm:col-span-2">
        CEP
        <Input name="cep" className="tabular-nums" />
      </label>
      <label className="grid gap-1 text-xs sm:col-span-2">
        Tipo
        <SelectNativo name="tipo_endereco" defaultValue="Residencial">
          {TIPOS_ENDERECO.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </SelectNativo>
      </label>
      {estado.erro && <p className="text-destructive text-sm sm:col-span-6">{estado.erro}</p>}
      <div className="sm:col-span-6">
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Plus />}
          Adicionar endereço
        </Button>
      </div>
    </form>
  )
}

export function RemoverEndereco({ enderecoId }: { enderecoId: string }) {
  const [, formAction, pendente] = useActionState<EstadoForm, FormData>(
    removerEnderecoAction,
    {}
  )
  return (
    <form action={formAction}>
      <input type="hidden" name="endereco_id" value={enderecoId} />
      <Button type="submit" variant="ghost" size="sm" disabled={pendente} aria-label="Remover endereço">
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 className="text-destructive size-4" />}
      </Button>
    </form>
  )
}
