"use client"

import { type ReactNode, useActionState, useState, useTransition } from "react"
import { Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"
import { PRIORIDADES_TAREFA, ROTULOS_PRIORIDADE_TAREFA, type PrioridadeTarefa } from "@/lib/nucleo-constantes"

import {
  adicionarItemModeloAction,
  criarModeloAction,
  editarItemModeloAction,
  editarModeloAction,
  excluirFormularioAction,
  excluirItemModeloAction,
  excluirModeloAction,
  salvarFormularioAction,
} from "./actions"

type Opcao = { id: string; nome: string }
type Acao = (prev: EstadoForm, fd: FormData) => Promise<EstadoForm>

/**
 * Formulário que se fecha ao gravar: o recado vai no toast (o formulário some)
 * e, no erro, o que foi digitado fica. Reabrir remonta com o dado gravado,
 * então as escolhas não voltam ao valor antigo.
 */
function useFormularioQueFecha(acao: Acao, aoSalvar?: () => void) {
  const [estado, enviar, enviando] = useActionState<EstadoForm, FormData>(async (prev, fd) => {
    const r = await acao(prev, fd)
    if (r.ok) {
      toast.success(r.ok)
      aoSalvar?.()
    }
    return r
  }, {})
  const envio = useEnvioFormulario(enviar, estado, { manter: true })
  return { props: { action: enviar, ...envio }, erro: estado.erro, enviando }
}

function Erro({ texto }: { texto?: string }) {
  return texto ? <span className="text-destructive text-sm">{texto}</span> : null
}

function Cancelar({ aoCancelar }: { aoCancelar?: () => void }) {
  if (!aoCancelar) return null
  return (
    <Button type="button" size="sm" variant="ghost" onClick={aoCancelar}>
      Cancelar
    </Button>
  )
}

/** Cabeçalho do cartão com o botão "novo" à direita; o formulário abre embaixo. */
function CabecalhoComNovo({
  cabecalho,
  rotulo,
  children,
}: {
  cabecalho: ReactNode
  rotulo: string
  children: (fechar: () => void) => ReactNode
}) {
  const [aberto, setAberto] = useState(false)
  return (
    <div className="grid gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">{cabecalho}</div>
        <Button
          type="button"
          size="sm"
          variant={aberto ? "ghost" : "outline"}
          className="shrink-0"
          aria-expanded={aberto}
          onClick={() => setAberto((v) => !v)}
        >
          {aberto ? <X /> : <Plus />}
          {aberto ? "Fechar" : rotulo}
        </Button>
      </div>
      {aberto && <div className="bg-muted/40 rounded-lg border p-3">{children(() => setAberto(false))}</div>}
    </div>
  )
}

export function NovoModelo({ cabecalho }: { cabecalho: ReactNode }) {
  return (
    <CabecalhoComNovo cabecalho={cabecalho} rotulo="Novo modelo">
      {() => <NovoModeloForm />}
    </CabecalhoComNovo>
  )
}

function NovoModeloForm() {
  const { props, erro, enviando } = useFormularioQueFecha(criarModeloAction)
  return (
    <form {...props} className="grid gap-2 sm:grid-cols-[1fr_9rem]">
      <Input name="nome" required autoFocus maxLength={120} placeholder="Nome do modelo (ex.: Congresso regional)" aria-label="Nome do modelo" />
      <SelectNativo name="tipo" defaultValue="demanda" aria-label="Tipo do modelo">
        <option value="demanda">De demanda</option>
        <option value="projeto">De projeto</option>
      </SelectNativo>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <Button type="submit" size="sm" disabled={enviando}>
          {enviando ? <Loader2 className="animate-spin" /> : <Plus />}
          Criar modelo
        </Button>
        <Erro texto={erro} />
      </div>
    </form>
  )
}

/** "Sobre o modelo": a descrição para ler; o lápis abre o nome e a descrição. */
export function SobreModelo({ id, nome, descricao }: { id: string; nome: string; descricao: string | null }) {
  const [editando, setEditando] = useState(false)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">Sobre o modelo</p>
        {!editando && (
          <Button type="button" size="sm" variant="ghost" aria-label="Editar o nome e a descrição do modelo" onClick={() => setEditando(true)}>
            <Pencil />
          </Button>
        )}
      </div>
      {editando ? (
        <EditarModeloForm id={id} nome={nome} descricao={descricao} aoFechar={() => setEditando(false)} />
      ) : (
        <p className={descricao ? "text-sm whitespace-pre-wrap" : "text-muted-foreground text-sm"}>{descricao ?? "Sem descrição."}</p>
      )}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="text-destructive hover:text-destructive justify-self-start"
        disabled={pendente}
        onClick={async () => {
          const sim = await confirmar({
            titulo: "Excluir o modelo?",
            descricao: "As demandas e projetos criados com ele continuam; o modelo some, e os formulários que o usavam ficam sem modelo.",
            confirmar: "Excluir",
            destrutivo: true,
          })
          if (sim)
            iniciar(async () => {
              const r = await excluirModeloAction(id)
              if (r?.erro) toast.error(r.erro)
            })
        }}
      >
        <Trash2 />
        Excluir modelo
      </Button>
    </div>
  )
}

function EditarModeloForm({ id, nome, descricao, aoFechar }: { id: string; nome: string; descricao: string | null; aoFechar: () => void }) {
  const { props, erro, enviando } = useFormularioQueFecha(editarModeloAction, aoFechar)
  return (
    <form {...props} className="grid gap-2">
      <input type="hidden" name="modelo_id" value={id} />
      <Input name="nome" required maxLength={120} defaultValue={nome} aria-label="Nome do modelo" />
      <Textarea name="descricao" rows={3} defaultValue={descricao ?? ""} placeholder="Para que serve o modelo (opcional)" aria-label="Descrição" />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={enviando}>
          {enviando ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar
        </Button>
        <Cancelar aoCancelar={aoFechar} />
        <Erro texto={erro} />
      </div>
    </form>
  )
}

export type ItemEditavel = {
  id: string
  tipo: "tarefa" | "marco"
  titulo: string
  dias: number
  prioridade: PrioridadeTarefa
  procedimentoId: string | null
  checklist: string[]
}

/** Adicionar ou editar uma tarefa (ou marco) do modelo. */
function ItemModeloForm({
  modeloId,
  projeto,
  procedimentos,
  item,
  aoSalvar,
  aoCancelar,
}: {
  modeloId: string
  projeto: boolean
  procedimentos: Opcao[]
  item?: ItemEditavel
  aoSalvar: () => void
  aoCancelar?: () => void
}) {
  const { props, erro, enviando } = useFormularioQueFecha(item ? editarItemModeloAction : adicionarItemModeloAction, aoSalvar)
  const [sentido, setSentido] = useState(!item || item.dias < 0 ? "antes" : item.dias > 0 ? "depois" : "no_dia")
  // Além dos mil primeiros documentos, o procedimento do item pode não estar na lista: não o perde ao salvar.
  const foraDaLista = item?.procedimentoId && !procedimentos.some((p) => p.id === item.procedimentoId) ? item.procedimentoId : null
  return (
    <form {...props} className="grid gap-2">
      {item ? <input type="hidden" name="item_id" value={item.id} /> : <input type="hidden" name="modelo_id" value={modeloId} />}
      <div className="grid gap-2 md:grid-cols-[8rem_1fr]">
        {projeto ? (
          <SelectNativo name="tipo" defaultValue={item?.tipo ?? "tarefa"} aria-label="Tarefa ou marco">
            <option value="tarefa">Tarefa</option>
            <option value="marco">Marco</option>
          </SelectNativo>
        ) : (
          <input type="hidden" name="tipo" value="tarefa" />
        )}
        <Input
          name="titulo"
          required
          autoFocus
          maxLength={200}
          defaultValue={item?.titulo ?? ""}
          placeholder="O que fazer (ex.: Contratar o espaço)"
          aria-label="Título"
          className={projeto ? "" : "md:col-span-2"}
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[6rem_9rem_1fr_1fr]">
        <Input
          name="dias_n"
          type="number"
          min={0}
          max={730}
          defaultValue={item ? Math.abs(item.dias) : 10}
          disabled={sentido === "no_dia"}
          aria-label="Quantos dias"
        />
        <SelectNativo name="sentido" value={sentido} onChange={(e) => setSentido(e.target.value)} aria-label="Antes ou depois">
          <option value="antes">dias antes</option>
          <option value="depois">dias depois</option>
          <option value="no_dia">no dia</option>
        </SelectNativo>
        <SelectNativo name="prioridade" defaultValue={item?.prioridade ?? "media"} aria-label="Prioridade">
          {PRIORIDADES_TAREFA.map((p) => (
            <option key={p} value={p}>
              Prioridade {ROTULOS_PRIORIDADE_TAREFA[p].toLowerCase()}
            </option>
          ))}
        </SelectNativo>
        <SelectNativo name="procedimento_id" defaultValue={item?.procedimentoId ?? ""} aria-label="Procedimento">
          <option value="">Sem procedimento</option>
          {foraDaLista && <option value={foraDaLista}>Procedimento atual</option>}
          {procedimentos.map((p) => (
            <option key={p.id} value={p.id}>
              Procedimento: {p.nome}
            </option>
          ))}
        </SelectNativo>
      </div>
      <Textarea
        name="checklist"
        rows={item && item.checklist.length > 2 ? Math.min(item.checklist.length + 1, 8) : 2}
        defaultValue={item?.checklist.join("\n") ?? ""}
        placeholder="Checklist da tarefa, um item por linha (opcional)"
        aria-label="Checklist"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={enviando}>
          {enviando ? <Loader2 className="animate-spin" /> : item ? <Save /> : <Plus />}
          {item ? "Salvar" : "Adicionar ao modelo"}
        </Button>
        <Cancelar aoCancelar={aoCancelar} />
        <Erro texto={erro} />
      </div>
    </form>
  )
}

/** Continua aberto depois de adicionar (limpo), para montar o modelo de uma vez. */
export function NovoItemModelo({
  modeloId,
  projeto,
  procedimentos,
  cabecalho,
}: {
  modeloId: string
  projeto: boolean
  procedimentos: Opcao[]
  cabecalho: ReactNode
}) {
  const [vez, setVez] = useState(0)
  return (
    <CabecalhoComNovo cabecalho={cabecalho} rotulo={projeto ? "Nova tarefa ou marco" : "Nova tarefa"}>
      {() => (
        <ItemModeloForm key={vez} modeloId={modeloId} projeto={projeto} procedimentos={procedimentos} aoSalvar={() => setVez((v) => v + 1)} />
      )}
    </CabecalhoComNovo>
  )
}

/** A linha do item: os dados, o lápis (abre o formulário no lugar dela) e a lixeira. */
export function LinhaItemModelo({
  item,
  modeloId,
  projeto,
  procedimentos,
  titulo,
  detalhes,
}: {
  item: ItemEditavel
  modeloId: string
  projeto: boolean
  procedimentos: Opcao[]
  titulo: ReactNode
  detalhes: ReactNode
}) {
  const [editando, setEditando] = useState(false)
  if (editando) {
    const fechar = () => setEditando(false)
    return (
      <li className="py-3">
        <div className="bg-muted/40 rounded-lg border p-3">
          <ItemModeloForm item={item} modeloId={modeloId} projeto={projeto} procedimentos={procedimentos} aoSalvar={fechar} aoCancelar={fechar} />
        </div>
      </li>
    )
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      {titulo}
      <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
        {detalhes}
        <span className="flex items-center">
          <Button type="button" variant="ghost" size="icon" className="size-8" dica="Editar" aria-label={`Editar: ${item.titulo}`} onClick={() => setEditando(true)}>
            <Pencil />
          </Button>
          <ExcluirItemModelo id={item.id} titulo={item.titulo} />
        </span>
      </span>
    </li>
  )
}

function ExcluirItemModelo({ id, titulo }: { id: string; titulo: string }) {
  const [pendente, iniciar] = useTransition()
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="text-destructive hover:text-destructive size-8"
      dica="Excluir do modelo"
      aria-label={`Excluir do modelo: ${titulo}`}
      disabled={pendente}
      onClick={async () => {
        if (!(await confirmar("Excluir este item do modelo? As próximas demandas criadas pelo modelo não terão mais ele; as já criadas não mudam. Não dá para desfazer."))) return
        iniciar(async () => {
          const r = await excluirItemModeloAction(id)
          if (r.erro) toast.error(r.erro)
        })
      }}
    >
      {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
    </Button>
  )
}

type FormularioEditavel = {
  id: string
  nome: string
  descricao: string | null
  responsavelId: string | null
  responsavelNome: string | null
  modeloId: string | null
  modeloNome: string | null
  ativo: boolean
}

export function NovoFormulario({ cabecalho, pessoas, modelos }: { cabecalho: ReactNode; pessoas: Opcao[]; modelos: Opcao[] }) {
  return (
    <CabecalhoComNovo cabecalho={cabecalho} rotulo="Novo formulário">
      {(fechar) => <FormularioPedidoForm pessoas={pessoas} modelos={modelos} aoSalvar={fechar} />}
    </CabecalhoComNovo>
  )
}

/** Um formulário de pedido: o resumo para ler; o lápis abre a edição. */
export function LinhaFormulario({ formulario: f, pessoas, modelos }: { formulario: FormularioEditavel; pessoas: Opcao[]; modelos: Opcao[] }) {
  const [editando, setEditando] = useState(false)
  if (editando) {
    const fechar = () => setEditando(false)
    return (
      <li className="py-3">
        <div className="bg-muted/40 rounded-lg border p-3">
          <FormularioPedidoForm formulario={f} pessoas={pessoas} modelos={modelos} aoSalvar={fechar} aoCancelar={fechar} />
        </div>
      </li>
    )
  }
  return (
    <li className="flex items-start justify-between gap-2 py-2">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {f.nome}
          <Badge variant="outline" className={f.ativo ? "" : "border-warning/40 bg-warning/10 text-warning-fg"}>
            {f.ativo ? "Recebendo pedidos" : "Pausado"}
          </Badge>
        </p>
        <p className="text-muted-foreground text-xs">
          Quem recebe: {f.responsavelNome ?? "ninguém definido"} · {f.modeloNome ? `Modelo: ${f.modeloNome}` : "Sem modelo"}
        </p>
      </div>
      <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" dica="Editar" aria-label={`Editar o formulário ${f.nome}`} onClick={() => setEditando(true)}>
        <Pencil />
      </Button>
    </li>
  )
}

/** Criar ou editar um formulário de pedido. */
function FormularioPedidoForm({
  formulario,
  pessoas,
  modelos,
  aoSalvar,
  aoCancelar,
}: {
  formulario?: FormularioEditavel
  pessoas: Opcao[]
  modelos: Opcao[]
  aoSalvar: () => void
  aoCancelar?: () => void
}) {
  const { props, erro, enviando } = useFormularioQueFecha(salvarFormularioAction, aoSalvar)
  const [pendente, iniciar] = useTransition()
  const s = formulario?.id ?? "novo"
  return (
    <form {...props} className="grid gap-3">
      {formulario && <input type="hidden" name="formulario_id" value={formulario.id} />}
      <div className="grid gap-1.5">
        <Label htmlFor={`f-nome-${s}`}>Nome</Label>
        <Input id={`f-nome-${s}`} name="nome" required maxLength={80} defaultValue={formulario?.nome ?? ""} placeholder="Ex.: Pedido à Comunicação" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`f-resp-${s}`}>Quem recebe os pedidos</Label>
          <SelectNativo id={`f-resp-${s}`} name="responsavel_id" defaultValue={formulario?.responsavelId ?? ""} required>
            <option value="">Escolha…</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`f-modelo-${s}`}>Modelo de demanda</Label>
          <SelectNativo id={`f-modelo-${s}`} name="modelo_id" defaultValue={formulario?.modeloId ?? ""}>
            <option value="">Sem modelo (só a demanda)</option>
            {modelos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`f-desc-${s}`}>Orientação para quem pede</Label>
        <Textarea id={`f-desc-${s}`} name="descricao" rows={2} defaultValue={formulario?.descricao ?? ""} placeholder="O que informar, prazo mínimo…" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="ativo" value="1" defaultChecked={formulario?.ativo ?? true} className="size-4" />
        Recebendo pedidos
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={enviando}>
          {enviando ? <Loader2 className="animate-spin" /> : formulario ? <Save /> : <Plus />}
          {formulario ? "Salvar" : "Criar formulário"}
        </Button>
        <Cancelar aoCancelar={aoCancelar} />
        {formulario && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            disabled={pendente}
            onClick={async () => {
              const sim = await confirmar({
                titulo: "Excluir o formulário?",
                descricao: `"${formulario.nome}" deixa de receber pedidos. As demandas já criadas continuam.`,
                confirmar: "Excluir",
                destrutivo: true,
              })
              if (sim)
                iniciar(async () => {
                  const r = await excluirFormularioAction(formulario.id)
                  if (r.erro) toast.error(r.erro)
                })
            }}
          >
            <Trash2 />
            Excluir
          </Button>
        )}
        <Erro texto={erro} />
      </div>
    </form>
  )
}
