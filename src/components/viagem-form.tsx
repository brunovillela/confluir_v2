"use client"

import { startTransition, useActionState, useState } from "react"
import { BedDouble, Loader2, Lock, Pencil, Plane, Plus, Save, Send, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { IconePassagem } from "@/components/viagens"
import { type EstadoForm } from "@/lib/contas"
import type {
  BeneficiarioViagem,
  CriterioHorario,
  ItemViagemEntrada,
  ModalPassagem,
  QuartoPedido,
} from "@/lib/viagens-constantes"

const SELECT =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

type Opcao = { id: string; nome: string }
export type PessoaParaViagem = { usuarioId: string; nome: string; departamentoId: string | null }

type ItemRascunho = (
  | {
      chave: number
      tipo: "passagem"
      modal: ModalPassagem
      origem: string
      destino: string
      data: string
      saidaCriterio: CriterioHorario
      saidaHora: string
      chegadaCriterio: CriterioHorario
      chegadaHora: string
      bagagemExtra: boolean
      bagagemDescricao: string
      necessidades: string
      observacoes: string
    }
  | {
      chave: number
      tipo: "hospedagem"
      cidade: string
      checkin: string
      checkout: string
      quartoPedido: QuartoPedido
      dividirCom: string
      necessidades: string
      observacoes: string
    }
) & {
  /** Edição: o item gravado (o servidor atualiza em vez de criar). */
  id?: string
  /** Edição: reservado não sai do pedido; faturado não muda. */
  travado?: "reservado" | "faturado" | null
}

/** O pedido gravado, para abrir o formulário em modo de edição. */
export type PedidoEmEdicao = {
  viagemId: string
  motivo: string
  departamentoId: string | null
  eventoId: string | null
  eventoExterno: string | null
  itens: (ItemViagemEntrada & { travado: "reservado" | "faturado" | null })[]
}

let proximaChave = 1

function rascunhoDe(i: PedidoEmEdicao["itens"][number]): ItemRascunho {
  const comum = {
    chave: proximaChave++,
    id: i.id,
    travado: i.travado,
    necessidades: i.necessidades ?? "",
    observacoes: i.observacoes ?? "",
  }
  if (i.tipo === "passagem") {
    return {
      ...comum,
      tipo: "passagem",
      modal: i.modal,
      origem: i.origem,
      destino: i.destino,
      data: i.data,
      saidaCriterio: i.saidaCriterio ?? "depois",
      saidaHora: i.saidaHora ?? "",
      chegadaCriterio: i.chegadaCriterio ?? "ate",
      chegadaHora: i.chegadaHora ?? "",
      bagagemExtra: i.bagagemExtra,
      bagagemDescricao: i.bagagemDescricao ?? "",
    }
  }
  return {
    ...comum,
    tipo: "hospedagem",
    cidade: i.cidade,
    checkin: i.checkin,
    checkout: i.checkout,
    quartoPedido: i.quartoPedido,
    dividirCom: i.dividirCom ?? "",
  }
}

function novaPassagem(anterior?: ItemRascunho): ItemRascunho {
  // A volta costuma ser o inverso da ida: já sugere origem ↔ destino.
  const ida = anterior?.tipo === "passagem" ? anterior : null
  return {
    chave: proximaChave++,
    tipo: "passagem",
    modal: ida?.modal ?? "aerea",
    origem: ida?.destino ?? "",
    destino: ida?.origem ?? "",
    data: "",
    saidaCriterio: "depois",
    saidaHora: "",
    chegadaCriterio: "ate",
    chegadaHora: "",
    bagagemExtra: false,
    bagagemDescricao: "",
    necessidades: "",
    observacoes: "",
  }
}

function novaHospedagem(itens: ItemRascunho[]): ItemRascunho {
  // Sugere a cidade do destino da primeira passagem e as datas de ida e volta.
  const passagens = itens.filter((i) => i.tipo === "passagem")
  const ida = passagens[0]
  const volta = passagens.length > 1 ? passagens[passagens.length - 1] : undefined
  return {
    chave: proximaChave++,
    tipo: "hospedagem",
    // "Brasília (BSB)" → "Brasília": o código do aeroporto não é cidade.
    cidade: ida?.tipo === "passagem" ? ida.destino.replace(/\s*\([^)]*\)\s*$/, "") : "",
    checkin: ida?.tipo === "passagem" ? ida.data : "",
    checkout: volta?.tipo === "passagem" ? volta.data : "",
    quartoPedido: "individual",
    dividirCom: "",
    necessidades: "",
    observacoes: "",
  }
}

/** "O que precisa", no topo dos itens — como o primeiro passo do /viagem no bot. */
type Escopo = "passagem" | "ambos" | "hospedagem"

const ESCOPOS: { valor: Escopo; rotulo: string }[] = [
  { valor: "passagem", rotulo: "Passagem" },
  { valor: "ambos", rotulo: "Passagem e hospedagem" },
  { valor: "hospedagem", rotulo: "Só hospedagem" },
]

/** A escolha sai dos próprios itens: não há estado à parte para desencontrar. */
function escopoDe(itens: ItemRascunho[]): Escopo | null {
  const temPassagem = itens.some((i) => i.tipo === "passagem")
  const temHospedagem = itens.some((i) => i.tipo === "hospedagem")
  if (temPassagem && temHospedagem) return "ambos"
  if (temPassagem) return "passagem"
  if (temHospedagem) return "hospedagem"
  return null
}

/**
 * Troca a escolha preservando o que já foi digitado: só sai o tipo de item que
 * a nova escolha não tem, e só entra um item novo do tipo que estiver faltando.
 */
function aplicarEscopo(itens: ItemRascunho[], escopo: Escopo): ItemRascunho[] {
  const passagens = itens.filter((i) => i.tipo === "passagem")
  const hospedagens = itens.filter((i) => i.tipo === "hospedagem")
  if (escopo === "passagem") return passagens.length ? passagens : [novaPassagem()]
  if (escopo === "hospedagem") return hospedagens.length ? hospedagens : [novaHospedagem([])]
  const comPassagem = passagens.length ? itens : [novaPassagem(), ...itens]
  return hospedagens.length ? comPassagem : [...comPassagem, novaHospedagem(comPassagem)]
}

/**
 * Pedido de viagem: a pessoa (ou a gestão por ela) descreve os trechos de
 * passagem e as estadias. Fica FECHADO até clicarem no botão, como os outros
 * pedidos do painel. Com `pessoas`, escolhe quem viaja, inclusive convidado
 * sem conta: sempre no modo da gestão; em Minhas viagens, conforme `paraQuem`.
 */
export function ViagemForm({
  acao,
  departamentos,
  departamentoPadrao,
  eventos,
  projetos = [],
  pessoas,
  paraQuem,
  abertoInicial = false,
  rotulo = "Solicitar viagem",
  orientacoes = null,
  antecedenciaDias = null,
  edicao,
}: {
  /** Modo edição: o formulário abre com o pedido gravado; quem viaja não muda. */
  edicao?: PedidoEmEdicao
  acao: (prev: EstadoForm, formData: FormData) => Promise<EstadoForm>
  departamentos: Opcao[]
  departamentoPadrao: string | null
  eventos: (Opcao & { projetoId?: string | null })[]
  /** Projetos em andamento: a viagem do projeto entra no gasto dele. */
  projetos?: Opcao[]
  /** Política de viagens, das Configurações — aparece no topo do pedido. */
  orientacoes?: string | null
  /** Antecedência recomendada (dias); pedido mais em cima ganha alerta. */
  antecedenciaDias?: number | null
  /** Modo gestão: diretores e funcionários que podem ser escolhidos. */
  pessoas?: { diretores: PessoaParaViagem[]; funcionarios: PessoaParaViagem[] }
  /** Minhas viagens: o que a pessoa pode pedir — para si, para terceiros ou os dois. */
  paraQuem?: { proprio: boolean; terceiros: boolean }
  abertoInicial?: boolean
  rotulo?: string
}) {
  const [aberto, setAberto] = useState(abertoInicial)
  const [estado, formAction, pendente] = useActionState(acao, {})
  const [itens, setItens] = useState<ItemRascunho[]>(() =>
    edicao ? edicao.itens.map(rascunhoDe) : [novaPassagem()]
  )
  const [beneficiario, setBeneficiario] = useState<BeneficiarioViagem>("diretor")
  const [pessoaId, setPessoaId] = useState("")
  const [departamentoId, setDepartamentoId] = useState(
    edicao ? (edicao.departamentoId ?? "") : (departamentoPadrao ?? "")
  )
  const [evento, setEvento] = useState(
    edicao ? (edicao.eventoId ?? (edicao.eventoExterno ? "__externo" : "")) : ""
  )
  const [projetoId, setProjetoId] = useState("")
  const [paraTerceiro, setParaTerceiro] = useState(paraQuem ? !paraQuem.proprio : false)
  const escolheQuemViaja = !edicao && (!paraQuem || paraTerceiro)

  if (!aberto) {
    return (
      <div className="flex justify-end">
        <Button variant={edicao ? "outline" : "default"} onClick={() => setAberto(true)}>
          {edicao ? <Pencil /> : <Plus />}
          {rotulo}
        </Button>
      </div>
    )
  }

  const atualizar = (chave: number, campos: Partial<ItemRascunho>) =>
    setItens((lista) =>
      lista.map((i) => (i.chave === chave ? ({ ...i, ...campos } as ItemRascunho) : i))
    )
  const remover = (chave: number) => setItens((lista) => lista.filter((i) => i.chave !== chave))

  const listaPessoas =
    beneficiario === "diretor"
      ? (pessoas?.diretores ?? [])
      : beneficiario === "funcionario"
        ? (pessoas?.funcionarios ?? [])
        : []

  // A `chave` só serve ao React; o servidor ignora campos que não conhece.
  const itensJson = JSON.stringify(itens)

  // Primeira data informada (ida ou check-in) contra a antecedência pedida.
  const primeiraData = itens
    .map((i) => (i.tipo === "passagem" ? i.data : i.checkin))
    .filter(Boolean)
    .sort()[0]
  const emCimaDaHora = (() => {
    if (antecedenciaDias === null || !primeiraData) return false
    const limite = new Date()
    limite.setDate(limite.getDate() + antecedenciaDias)
    return primeiraData < limite.toLocaleDateString("en-CA")
  })()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{rotulo}</CardTitle>
        <CardDescription>
          {edicao
            ? "Corrija datas, trechos, departamento ou evento. Item com reserva registrada pode ser corrigido, mas não sai do pedido; item já faturado não muda."
            : "Descreva os trechos e as estadias. A equipe de viagens cota com as agências e avisa por e-mail quando estiver tudo reservado."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          // Pelo onSubmit, e não por `action`: o React 19 limpa o formulário
          // depois de uma action, e um erro de validação apagaria o motivo e
          // os selects enquanto os itens (em estado) continuam.
          onSubmit={(e) => {
            e.preventDefault()
            const dados = new FormData(e.currentTarget)
            startTransition(() => formAction(dados))
          }}
          className="grid gap-6"
        >
          {orientacoes && (
            <Alert variant="info">
              <AlertDescription className="whitespace-pre-line">{orientacoes}</AlertDescription>
            </Alert>
          )}
          {estado.erro && (
            <Alert variant="destructive">
              <AlertDescription>{estado.erro}</AlertDescription>
            </Alert>
          )}
          <input type="hidden" name="itens" value={itensJson} />
          {edicao && <input type="hidden" name="viagem_id" value={edicao.viagemId} />}

          {paraQuem && !edicao && (
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-semibold">Para quem é a viagem</legend>
              <input type="hidden" name="para_quem" value={paraTerceiro ? "terceiro" : "proprio"} />
              {paraQuem.proprio && paraQuem.terceiros ? (
                <div className="flex flex-wrap gap-2">
                  {[false, true].map((terceiro) => (
                    <Button
                      key={String(terceiro)}
                      type="button"
                      size="sm"
                      variant={paraTerceiro === terceiro ? "default" : "outline"}
                      onClick={() => {
                        setParaTerceiro(terceiro)
                        setPessoaId("")
                        setDepartamentoId(terceiro ? "" : (departamentoPadrao ?? ""))
                      }}
                    >
                      {terceiro ? "Para outra pessoa" : "Para mim"}
                    </Button>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {paraTerceiro ? "Para outra pessoa." : "Para você."}
                </p>
              )}
            </fieldset>
          )}

          {pessoas && escolheQuemViaja && (
            <fieldset className="grid gap-4">
              <legend className="mb-2 text-sm font-semibold">Quem vai viajar</legend>
              <input type="hidden" name="beneficiario_tipo" value={beneficiario} />
              <div className="flex flex-wrap gap-2">
                {(["diretor", "funcionario", "convidado"] as const).map((b) => (
                  <Button
                    key={b}
                    type="button"
                    size="sm"
                    variant={beneficiario === b ? "default" : "outline"}
                    onClick={() => {
                      setBeneficiario(b)
                      setPessoaId("")
                    }}
                  >
                    {b === "diretor" ? "Diretor(a)" : b === "funcionario" ? "Funcionário(a)" : "Convidado(a)"}
                  </Button>
                ))}
              </div>

              {beneficiario === "convidado" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-1.5 sm:col-span-2">
                    <Label htmlFor="convidado_nome">Nome completo (como no documento) *</Label>
                    <Input id="convidado_nome" name="convidado_nome" required />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="convidado_cpf">CPF</Label>
                    <Input id="convidado_cpf" name="convidado_cpf" inputMode="numeric" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="convidado_nascimento">Data de nascimento</Label>
                    <Input id="convidado_nascimento" name="convidado_nascimento" type="date" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="convidado_email">E-mail *</Label>
                    <Input id="convidado_email" name="convidado_email" type="email" required />
                    <p className="text-muted-foreground text-xs">
                      Recebe o aviso com as reservas.
                    </p>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="convidado_telefone">Telefone</Label>
                    <Input id="convidado_telefone" name="convidado_telefone" type="tel" />
                  </div>
                </div>
              ) : (
                <div className="grid gap-1.5">
                  <Label htmlFor="beneficiario_usuario_id">
                    {beneficiario === "diretor" ? "Diretor(a) *" : "Funcionário(a) *"}
                  </Label>
                  <select
                    id="beneficiario_usuario_id"
                    name="beneficiario_usuario_id"
                    required
                    className={SELECT}
                    value={pessoaId}
                    onChange={(e) => {
                      setPessoaId(e.target.value)
                      const escolhida = listaPessoas.find((p) => p.usuarioId === e.target.value)
                      if (escolhida?.departamentoId) setDepartamentoId(escolhida.departamentoId)
                    }}
                  >
                    <option value="">Escolha…</option>
                    {listaPessoas.map((p) => (
                      <option key={p.usuarioId} value={p.usuarioId}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                  {listaPessoas.length === 0 && (
                    <p className="text-muted-foreground text-xs">
                      Ninguém disponível neste quadro.
                    </p>
                  )}
                </div>
              )}
            </fieldset>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="motivo">Motivo da viagem *</Label>
              <Textarea
                id="motivo"
                name="motivo"
                rows={2}
                required
                defaultValue={edicao?.motivo}
                placeholder="Ex.: reunião da federação em Brasília"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="departamento_id">Departamento que banca</Label>
              <select
                id="departamento_id"
                name="departamento_id"
                className={SELECT}
                value={departamentoId}
                onChange={(e) => setDepartamentoId(e.target.value)}
              >
                <option value="">Não sei / a equipe define</option>
                {departamentos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="evento_id">Evento (se houver)</Label>
              <select
                id="evento_id"
                name="evento_id"
                className={SELECT}
                value={evento}
                onChange={(e) => {
                  setEvento(e.target.value)
                  // O evento do projeto traz o projeto (quem pede costuma esquecer).
                  const doEvento = eventos.find((x) => x.id === e.target.value)?.projetoId
                  if (doEvento && projetos.some((p) => p.id === doEvento)) setProjetoId(doEvento)
                }}
              >
                <option value="">Nenhum</option>
                {eventos.length > 0 && (
                  <optgroup label="Eventos do sindicato">
                    {eventos.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nome}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="__externo">Evento externo (de outra entidade)…</option>
              </select>
            </div>
            {projetos.length > 0 && !edicao && (
              <div className="grid gap-1.5">
                <Label htmlFor="projeto_id">Projeto (se houver)</Label>
                <select
                  id="projeto_id"
                  name="projeto_id"
                  className={SELECT}
                  value={projetoId}
                  onChange={(e) => setProjetoId(e.target.value)}
                >
                  <option value="">Nenhum</option>
                  {projetos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {evento === "__externo" && (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="evento_externo">Nome do evento externo *</Label>
                <Input
                  id="evento_externo"
                  name="evento_externo"
                  required
                  defaultValue={edicao?.eventoExterno ?? undefined}
                  placeholder="Ex.: Congresso Nacional da FUP, audiência pública na Câmara"
                />
              </div>
            )}
          </div>

          {!edicao && (
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-semibold">O que precisa</legend>
            <div className="flex flex-wrap gap-2">
              {ESCOPOS.map((e) => (
                <Button
                  key={e.valor}
                  type="button"
                  size="sm"
                  variant={escopoDe(itens) === e.valor ? "default" : "outline"}
                  aria-pressed={escopoDe(itens) === e.valor}
                  onClick={() => setItens((l) => aplicarEscopo(l, e.valor))}
                >
                  {e.valor === "hospedagem" ? <BedDouble /> : <Plane />}
                  {e.rotulo}
                </Button>
              ))}
            </div>
          </fieldset>
          )}

          <div className="grid gap-4">
            {itens.map((item, indice) =>
              item.tipo === "passagem" ? (
                <fieldset
                  key={item.chave}
                  disabled={item.travado === "faturado"}
                  className="grid gap-4 rounded-lg border p-4 disabled:opacity-70"
                >
                  <div className="flex items-center justify-between gap-2">
                    <legend className="flex items-center gap-2 text-sm font-semibold">
                      <IconePassagem modal={item.modal} className="text-muted-foreground size-4" />
                      Item {indice + 1} — passagem
                    </legend>
                    {/* Qualquer item sai, até a passagem que já vem aberta: dá para pedir só hospedagem. */}
                    {item.travado ? (
                      <span className="text-muted-foreground flex items-center gap-1 text-xs">
                        <Lock className="size-3.5" />
                        {item.travado === "faturado" ? "Faturado — não muda" : "Reservado — não sai do pedido"}
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive h-7 px-2"
                        onClick={() => remover(item.chave)}
                      >
                        <Trash2 />
                        Remover
                      </Button>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="grid gap-1.5">
                      <Label>Tipo *</Label>
                      <select
                        className={SELECT}
                        value={item.modal}
                        onChange={(e) =>
                          atualizar(item.chave, { modal: e.target.value as ModalPassagem })
                        }
                      >
                        <option value="aerea">Aérea</option>
                        <option value="rodoviaria">Rodoviária</option>
                      </select>
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Origem *</Label>
                      <Input
                        value={item.origem}
                        placeholder="Cidade ou aeroporto"
                        onChange={(e) => atualizar(item.chave, { origem: e.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Destino *</Label>
                      <Input
                        value={item.destino}
                        placeholder="Cidade ou aeroporto"
                        onChange={(e) => atualizar(item.chave, { destino: e.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Data *</Label>
                      <Input
                        type="date"
                        value={item.data}
                        onChange={(e) => atualizar(item.chave, { data: e.target.value })}
                      />
                    </div>
                    <HorarioCampo
                      rotulo="Saída"
                      criterio={item.saidaCriterio}
                      hora={item.saidaHora}
                      onCriterio={(v) => atualizar(item.chave, { saidaCriterio: v })}
                      onHora={(v) => atualizar(item.chave, { saidaHora: v })}
                    />
                    <HorarioCampo
                      rotulo="Chegada"
                      criterio={item.chegadaCriterio}
                      hora={item.chegadaHora}
                      onCriterio={(v) => atualizar(item.chave, { chegadaCriterio: v })}
                      onHora={(v) => atualizar(item.chave, { chegadaHora: v })}
                    />
                  </div>
                  <div className="grid gap-2">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={item.bagagemExtra}
                        onChange={(e) =>
                          atualizar(item.chave, { bagagemExtra: e.target.checked })
                        }
                      />
                      Precisa de bagagem extra
                    </label>
                    {item.bagagemExtra && (
                      <Input
                        value={item.bagagemDescricao}
                        placeholder="Ex.: 1 mala de 23 kg despachada"
                        onChange={(e) =>
                          atualizar(item.chave, { bagagemDescricao: e.target.value })
                        }
                      />
                    )}
                  </div>
                  <CamposComuns
                    necessidades={item.necessidades}
                    observacoes={item.observacoes}
                    onNecessidades={(v) => atualizar(item.chave, { necessidades: v })}
                    onObservacoes={(v) => atualizar(item.chave, { observacoes: v })}
                  />
                </fieldset>
              ) : (
                <fieldset
                  key={item.chave}
                  disabled={item.travado === "faturado"}
                  className="grid gap-4 rounded-lg border p-4 disabled:opacity-70"
                >
                  <div className="flex items-center justify-between gap-2">
                    <legend className="flex items-center gap-2 text-sm font-semibold">
                      <BedDouble className="text-muted-foreground size-4" />
                      Item {indice + 1} — hospedagem
                    </legend>
                    {/* Qualquer item sai, até a passagem que já vem aberta: dá para pedir só hospedagem. */}
                    {item.travado ? (
                      <span className="text-muted-foreground flex items-center gap-1 text-xs">
                        <Lock className="size-3.5" />
                        {item.travado === "faturado" ? "Faturado — não muda" : "Reservado — não sai do pedido"}
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive h-7 px-2"
                        onClick={() => remover(item.chave)}
                      >
                        <Trash2 />
                        Remover
                      </Button>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="grid gap-1.5">
                      <Label>Cidade *</Label>
                      <Input
                        value={item.cidade}
                        onChange={(e) => atualizar(item.chave, { cidade: e.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Check-in *</Label>
                      <Input
                        type="date"
                        value={item.checkin}
                        onChange={(e) => atualizar(item.chave, { checkin: e.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Check-out *</Label>
                      <Input
                        type="date"
                        value={item.checkout}
                        min={item.checkin || undefined}
                        onChange={(e) => atualizar(item.chave, { checkout: e.target.value })}
                      />
                    </div>
                  </div>
                  {/* Só indicação: quem atende monta os quartos e pode juntar ou separar as pessoas. */}
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="grid gap-1.5">
                      <Label>Quarto</Label>
                      <div className="flex flex-wrap gap-2">
                        {(["individual", "coletivo"] as const).map((q) => (
                          <Button
                            key={q}
                            type="button"
                            size="sm"
                            variant={item.quartoPedido === q ? "default" : "outline"}
                            aria-pressed={item.quartoPedido === q}
                            onClick={() => atualizar(item.chave, { quartoPedido: q })}
                          >
                            {q === "individual" ? "Individual" : "Coletivo"}
                          </Button>
                        ))}
                      </div>
                    </div>
                    {item.quartoPedido === "coletivo" && (
                      <div className="grid gap-1.5 sm:col-span-2">
                        <Label>Prefere dividir com</Label>
                        <Input
                          value={item.dividirCom}
                          maxLength={200}
                          placeholder="Opcional. Ex.: Maria Souza (a equipe de viagens monta os quartos)"
                          onChange={(e) => atualizar(item.chave, { dividirCom: e.target.value })}
                        />
                      </div>
                    )}
                  </div>
                  <CamposComuns
                    necessidades={item.necessidades}
                    observacoes={item.observacoes}
                    onNecessidades={(v) => atualizar(item.chave, { necessidades: v })}
                    onObservacoes={(v) => atualizar(item.chave, { observacoes: v })}
                  />
                </fieldset>
              )
            )}

            {itens.length === 0 && (
              <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-center text-sm">
                Nenhum item ainda. Acrescente uma passagem, uma hospedagem ou os dois.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setItens((l) => [...l, novaPassagem(l[l.length - 1])])}
              >
                <Plane />
                Acrescentar passagem
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setItens((l) => [...l, novaHospedagem(l)])}
              >
                <BedDouble />
                Acrescentar hospedagem
              </Button>
            </div>
          </div>

          {emCimaDaHora && (
            <Alert variant="warning">
              <AlertDescription>
                A viagem começa em menos de {antecedenciaDias}{" "}
                {antecedenciaDias === 1 ? "dia" : "dias"} — a recomendação é pedir com pelo menos
                essa antecedência. Dá para enviar, mas o preço e a disponibilidade podem não ser
                os melhores.
              </AlertDescription>
            </Alert>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAberto(false)}>
              Fechar
            </Button>
            <Button type="submit" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : edicao ? <Save /> : <Send />}
              {edicao ? "Salvar alterações" : "Enviar solicitação"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function HorarioCampo({
  rotulo,
  criterio,
  hora,
  onCriterio,
  onHora,
}: {
  rotulo: string
  criterio: CriterioHorario
  hora: string
  onCriterio: (v: CriterioHorario) => void
  onHora: (v: string) => void
}) {
  return (
    <div className="grid gap-1.5">
      <Label>{rotulo}</Label>
      <div className="flex gap-2">
        <select
          aria-label={`${rotulo}: até ou a partir de`}
          className={`${SELECT} w-auto`}
          value={criterio}
          onChange={(e) => onCriterio(e.target.value as CriterioHorario)}
        >
          <option value="ate">até</option>
          <option value="depois">a partir de</option>
        </select>
        <Input
          type="time"
          aria-label={`${rotulo}: horário`}
          value={hora}
          onChange={(e) => onHora(e.target.value)}
        />
      </div>
    </div>
  )
}

function CamposComuns({
  necessidades,
  observacoes,
  onNecessidades,
  onObservacoes,
}: {
  necessidades: string
  observacoes: string
  onNecessidades: (v: string) => void
  onObservacoes: (v: string) => void
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-1.5">
        <Label>Necessidades especiais</Label>
        <Textarea
          rows={2}
          value={necessidades}
          placeholder="Ex.: cadeira de rodas no embarque, quarto acessível"
          onChange={(e) => onNecessidades(e.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label>Observações importantes</Label>
        <Textarea
          rows={2}
          value={observacoes}
          placeholder="Ex.: preferência por voo direto, perto do local do evento"
          onChange={(e) => onObservacoes(e.target.value)}
        />
      </div>
    </div>
  )
}
