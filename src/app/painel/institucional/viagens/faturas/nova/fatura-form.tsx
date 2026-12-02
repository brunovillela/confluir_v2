"use client"

import { startTransition, useActionState, useMemo, useRef, useState } from "react"
import { BedDouble, Loader2, Send, Sparkles, Users } from "lucide-react"

import { EmpresaCombobox, type EmpresaOpcao } from "@/components/empresa-combobox"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { IconePassagem } from "@/components/viagens"
import { ConfirmacaoAuditoria } from "@/components/confirmacao-auditoria"
import type { EstadoComApontamentos } from "@/lib/auditoria-confirmacao"
import { parseMoedaBR } from "@/lib/valores"
import { DETALHE_DA_FORMA, type FormaPagamentoCompras } from "@/lib/compras-constantes"
import { formatarMoeda } from "@/lib/formato"

import { DetalhePagamento } from "../../../../compras/nova/detalhe-pagamento"

import { dividirCentavos, noitesDe, nomeDoQuarto, ROTULO_DIVISAO, type DivisaoQuarto } from "@/lib/viagens-quartos"

import type { LeituraFaturaViagens } from "@/lib/db/viagens-fatura-ia"

import { lerFaturaAction, meiosDaAgencia, registrarFaturaAction } from "../actions"

const SELECT =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

export type ItemParaFatura = {
  itemId: string
  viagemNumero: number | null
  beneficiarioNome: string
  tipo: "passagem" | "hospedagem"
  modal: "aerea" | "rodoviaria" | null
  descricao: string
  fornecedorId: string | null
  localizador: string | null
  valor: number | null
  contaSugerida: string | null
  departamentoNome: string | null
  quartoId: string | null
  checkin: string | null
  checkout: string | null
}

export type QuartoParaFatura = { id: string; valorTotal: number | null; divisao: DivisaoQuarto }

type EstadoQuarto = { total: string; divisao: DivisaoQuarto }

export type ContaOpcao = { id: string; nome: string; codigo: string | null; grupo: string }

/** "1.500" é mil e quinhentos; "1.234,56" e "1234.56" também valem (mesma regra do servidor). */
function lerValor(s: string): number {
  const limpo = s.replace(/\s|R\$/g, "")
  if (!limpo) return 0
  return parseMoedaBR(limpo) ?? 0
}

/** O servidor recusa envios acima de 4 MB (next.config: bodySizeLimit). */
const LIMITE_PDF = 4 * 1024 * 1024

const paraCampo = (v: number | null) => (v === null ? "" : v.toFixed(2).replace(".", ","))

/**
 * Lançar a fatura da agência. Os itens da agência escolhida (e os reservados
 * sem agência informada) aparecem para marcar; cada linha traz o valor da
 * reserva e a conta do de-para, os dois editáveis.
 */
export function FaturaForm({
  fornecedores,
  itens,
  quartos,
  contas,
  departamentos,
  formas,
}: {
  fornecedores: EmpresaOpcao[]
  itens: ItemParaFatura[]
  quartos: QuartoParaFatura[]
  contas: ContaOpcao[]
  departamentos: { id: string; nome: string }[]
  formas: readonly string[]
}) {
  const [estado, formAction, pendente] = useActionState<EstadoComApontamentos, FormData>(registrarFaturaAction, {})
  const formRef = useRef<HTMLFormElement>(null)
  const valoresDaReserva = useMemo(
    () => Object.fromEntries(itens.map((i) => [i.itemId, paraCampo(i.valor)])),
    [itens]
  )
  const itemPorId = useMemo(() => new Map(itens.map((i) => [i.itemId, i])), [itens])
  // O total do quarto é o das partes ainda por faturar; sem elas, o registrado.
  const quartosDaReserva = useMemo(
    () =>
      Object.fromEntries(
        quartos.map((q): [string, EstadoQuarto] => {
          const partes = itens.filter((i) => i.quartoId === q.id).map((i) => i.valor)
          const total = partes.some((v) => v === null)
            ? q.valorTotal
            : partes.reduce<number>((s, v) => s + Math.round(v! * 100), 0) / 100
          return [q.id, { total: paraCampo(total), divisao: q.divisao }]
        })
      ),
    [quartos, itens]
  )
  const [estadoQuartos, setEstadoQuartos] = useState<Record<string, EstadoQuarto>>(() => quartosDaReserva)
  const mudarQuarto = (id: string, m: Partial<EstadoQuarto>) =>
    setEstadoQuartos((q) => ({ ...q, [id]: { ...q[id], ...m } }))
  const [fornecedorId, setFornecedorId] = useState<string | null>(null)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [valores, setValores] = useState<Record<string, string>>(() => valoresDaReserva)
  const [taxas, setTaxas] = useState("")
  const [forma, setForma] = useState("Boleto")
  const [numero, setNumero] = useState("")
  const [emissao, setEmissao] = useState("")
  const [vencimento, setVencimento] = useState("")
  // Leitura da fatura pela IA: preenche o formulário para conferir.
  const arquivoRef = useRef<HTMLInputElement>(null)
  const [arquivoNome, setArquivoNome] = useState("")
  const [lendo, setLendo] = useState(false)
  const [leitura, setLeitura] = useState<LeituraFaturaViagens | null>(null)
  // A agência escolhida pela IA remonta o seletor já com ela.
  const [agenciaInicial, setAgenciaInicial] = useState<{ id?: string; chave: number }>({ chave: 0 })
  const lidoPorItem = useMemo(
    () => new Map((leitura?.itens ?? []).map((i) => [i.itemId, i])),
    [leitura]
  )

  /** Desfaz o que a leitura anterior preencheu (outro PDF não herda marcas nem número). */
  function limparLeitura() {
    setLeitura(null)
    setMarcados(new Set())
    setValores(valoresDaReserva)
    setEstadoQuartos(quartosDaReserva)
    setNumero("")
    setEmissao("")
    setVencimento("")
    setTaxas("")
  }

  /** O quarto entra inteiro: marcar um ocupante marca todos. */
  function comColegas(ids: string[]): Set<string> {
    const noQuarto = new Set(ids.map((id) => itemPorId.get(id)?.quartoId).filter(Boolean))
    return new Set([...ids, ...itens.filter((i) => i.quartoId && noQuarto.has(i.quartoId)).map((i) => i.itemId)])
  }

  async function lerComIA() {
    const arquivo = arquivoRef.current?.files?.[0]
    if (!arquivo) return
    if (arquivo.size > LIMITE_PDF) {
      setLeitura({ erro: "O PDF passa de 4 MB. Reduza o arquivo (por exemplo, imprimindo em PDF de novo) e escolha outra vez." })
      return
    }
    setLendo(true)
    const fd = new FormData()
    fd.set("arquivo", arquivo)
    let r: LeituraFaturaViagens
    try {
      r = await lerFaturaAction(fd)
    } catch {
      r = { erro: "Não foi possível ler a fatura agora. Tente de novo." }
    }
    setLendo(false)
    setLeitura(r)
    if (r.erro) return
    if (r.fornecedor?.id) {
      setFornecedorId(r.fornecedor.id)
      setAgenciaInicial((a) => ({ id: r.fornecedor!.id, chave: a.chave + 1 }))
    }
    // Sempre sobrescreve: "Ler de novo" não pode deixar o número da leitura anterior.
    setNumero(r.numero ?? "")
    setEmissao(r.emissao ?? "")
    setVencimento(r.vencimento ?? "")
    if (r.forma) setForma(r.forma)
    setTaxas(r.taxas ?? "")
    const lidos = r.itens ?? []
    setMarcados(comColegas(lidos.map((i) => i.itemId)))
    setEstadoQuartos({
      ...quartosDaReserva,
      ...Object.fromEntries(
        (r.quartos ?? []).flatMap((q) =>
          quartosDaReserva[q.quartoId]
            ? [[q.quartoId, {
                total: q.valor,
                // À mão, as partes da reserva não somariam o total da fatura.
                divisao: quartosDaReserva[q.quartoId].divisao === "manual" ? "igual" : quartosDaReserva[q.quartoId].divisao,
              } satisfies EstadoQuarto]]
            : []
        )
      ),
    })
    // Item casado sem valor na fatura fica EM BRANCO (destacado): com o valor
    // da reserva no campo, a ida e volta numa linha só era somada em dobro.
    setValores({
      ...valoresDaReserva,
      ...Object.fromEntries(lidos.filter((i) => !itemPorId.get(i.itemId)?.quartoId).map((i) => [i.itemId, i.valor])),
    })
  }

  /** Itens que a IA marcou e que aparecem para esta agência. */
  function marcadosDaLeitura(agencia: string | null): Set<string> {
    return comColegas(
      (leitura?.itens ?? [])
        .map((l) => itemPorId.get(l.itemId))
        .filter((i): i is ItemParaFatura => !!i && !!agencia && (!i.fornecedorId || i.fornecedorId === agencia))
        .map((i) => i.itemId)
    )
  }
  // Pix e TED pagam na chave/conta da agência (cadastrada ou nova, que vai
  // para o cadastro dela); Pix por QR Code, no código. As demais formas
  // seguem como antes.
  const detalhe = DETALHE_DA_FORMA[forma as FormaPagamentoCompras]
  const pedeDestino = detalhe === "pix_fornecedor" || detalhe === "conta_fornecedor" || detalhe === "pix_codigo"

  const visiveis = useMemo(
    () => itens.filter((i) => fornecedorId && (i.fornecedorId === fornecedorId || !i.fornecedorId)),
    [itens, fornecedorId]
  )
  const grupos = useMemo(
    () => [...new Set(contas.map((c) => c.grupo))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [contas]
  )
  // Só contam os marcados que estão na tela (os da agência escolhida): são os que vão no envio.
  const marcadosVisiveis = visiveis.filter((i) => marcados.has(i.itemId))
  const avulsos = visiveis.filter((i) => !i.quartoId)
  const blocos = quartos
    .map((q) => {
      const ocupantes = visiveis.filter((i) => i.quartoId === q.id)
      const { total, divisao } = estadoQuartos[q.id] ?? { total: "", divisao: q.divisao }
      const totalC = Math.round(lerValor(total) * 100)
      const partesC =
        divisao === "manual"
          ? ocupantes.map((i) => Math.round(lerValor(valores[i.itemId] ?? "") * 100))
          : dividirCentavos(
              totalC,
              ocupantes.map((i) => (divisao === "noites" ? noitesDe(i.checkin ?? "", i.checkout ?? "") : 1))
            )
      return { id: q.id, ocupantes, total, divisao, totalC, partesC, marcado: ocupantes.some((i) => marcados.has(i.itemId)) }
    })
    .filter((b) => b.ocupantes.length > 0)
  const blocosMarcados = blocos.filter((b) => b.marcado)
  const somaC =
    avulsos
      .filter((i) => marcados.has(i.itemId))
      .reduce((s, i) => s + Math.round(lerValor(valores[i.itemId] ?? "") * 100), 0) +
    blocosMarcados.reduce((s, b) => s + b.totalC, 0)
  const soma = somaC / 100
  const quartoNaoFecha = blocosMarcados.some((b) => b.partesC.reduce((s, c) => s + c, 0) !== b.totalC)
  const total = soma + lerValor(taxas)
  const diferencaDoTotal =
    leitura?.valorTotal != null && marcadosVisiveis.length > 0
      ? Math.round((total - leitura.valorTotal) * 100) / 100
      : 0

  const alternar = (id: string) =>
    setMarcados((atual) => {
      const novo = new Set(atual)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })

  return (
    <form
      ref={formRef}
      // Pelo onSubmit: o React 19 limpa o formulário depois de uma action, e
      // um erro apagaria número, datas e o PDF escolhido.
      onSubmit={(e) => {
        e.preventDefault()
        const dados = new FormData(e.currentTarget)
        startTransition(() => formAction(dados))
      }}
      className="grid gap-6"
    >
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {/* A ordem passa pela auditoria: os apontamentos abrem aqui (ajustar ou registrar mesmo assim). */}
      <ConfirmacaoAuditoria estado={estado} formRef={formRef} pendente={pendente} />

      <div className="grid gap-3 rounded-lg border border-dashed p-4">
        <div className="grid gap-1.5">
          <Label htmlFor="arquivo">PDF da fatura *</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              ref={arquivoRef}
              id="arquivo"
              name="arquivo"
              type="file"
              accept="application/pdf"
              required
              className="max-w-md"
              onChange={(e) => {
                const arquivo = e.target.files?.[0]
                setArquivoNome(arquivo?.name ?? "")
                if (leitura && !leitura.erro) limparLeitura()
                else setLeitura(null)
                if (arquivo && arquivo.size > LIMITE_PDF) {
                  setLeitura({ erro: "O PDF passa de 4 MB e não será aceito no lançamento. Reduza o arquivo e escolha outra vez." })
                }
              }}
            />
            <Button type="button" variant="outline" onClick={lerComIA} disabled={lendo || !arquivoNome}>
              {lendo ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {lendo ? "Lendo a fatura…" : leitura && !leitura.erro ? "Ler de novo" : "Ler com IA"}
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            A IA lê a agência, o número, as datas, a taxa de serviço e cada bilhete ou hospedagem, e marca os
            itens reservados que conferem (pela pessoa e pela data ou pelo localizador), com o valor da fatura.
            Confira antes de lançar.
          </p>
        </div>
        {leitura?.erro && (
          <Alert variant="destructive">
            <AlertDescription>{leitura.erro}</AlertDescription>
          </Alert>
        )}
        {leitura && !leitura.erro && (
          <Alert variant={(leitura.avisos?.length ?? 0) + (leitura.semItem?.length ?? 0) > 0 ? "warning" : "success"}>
            <AlertDescription className="grid gap-2">
              <span>
                A IA marcou <strong>{leitura.itens?.length ?? 0}</strong>{" "}
                {(leitura.itens?.length ?? 0) === 1 ? "item" : "itens"} com o valor da fatura
                {leitura.valorTotal != null && <> · total da fatura {formatarMoeda(leitura.valorTotal)}</>}.
                {!leitura.fornecedor && " A agência não foi achada no cadastro: escolha-a abaixo."}
              </span>
              {(leitura.semItem?.length ?? 0) > 0 && (
                <span className="grid gap-1">
                  <span>Na fatura, sem item reservado que confira (reserve o item na viagem ou marque à mão):</span>
                  <ul className="list-disc pl-5 text-xs">
                    {leitura.semItem!.map((s, n) => (
                      <li key={n}>
                        {/* O texto da linha costuma já trazer o nome; sem texto, vale a pessoa. */}
                        {s.texto || s.pessoa}
                        {s.valor && !s.texto ? ` — R$ ${s.valor}` : ""}
                      </li>
                    ))}
                  </ul>
                </span>
              )}
              {(leitura.avisos?.length ?? 0) > 0 && (
                <ul className="list-disc pl-5 text-xs">
                  {leitura.avisos!.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}
            </AlertDescription>
          </Alert>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label>Agência ou operadora *</Label>
          <EmpresaCombobox
            key={agenciaInicial.chave}
            defaultId={agenciaInicial.id}
            empresas={fornecedores}
            name="fornecedor_id"
            onChange={(id) => {
              setFornecedorId(id)
              // Mantém as marcas da IA que valem para a agência escolhida.
              setMarcados(marcadosDaLeitura(id))
            }}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="numero">Número da fatura *</Label>
          <Input id="numero" name="numero" required value={numero} onChange={(e) => setNumero(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="emissao">Emissão *</Label>
          <Input id="emissao" name="emissao" type="date" required value={emissao} onChange={(e) => setEmissao(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="vencimento">Vencimento (pagar em)</Label>
          <Input id="vencimento" name="vencimento" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="forma_pagamento">Forma de pagamento</Label>
          <select
            id="forma_pagamento"
            name="forma_pagamento"
            value={forma}
            onChange={(e) => setForma(e.target.value)}
            className={SELECT}
          >
            {formas.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="departamento_id">Departamento da compra</Label>
          <select id="departamento_id" name="departamento_id" defaultValue="" className={SELECT}>
            <option value="">O dos itens (automático)</option>
            {departamentos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nome}
              </option>
            ))}
          </select>
        </div>
      </div>

      {pedeDestino &&
        (fornecedorId ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <DetalhePagamento key={`${fornecedorId}-${forma}`} forma={forma} fornecedorId={fornecedorId} cartoes={[]} caixas={[]} buscarMeios={meiosDaAgencia} futuro />
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">Escolha a agência para informar a chave Pix ou a conta dela.</p>
        ))}

      <div className="grid gap-2">
        <p className="text-sm font-semibold">Itens que a fatura cobra</p>
        {!fornecedorId ? (
          <p className="text-muted-foreground rounded-md border border-dashed p-4 text-sm">
            Escolha a agência para ver os itens reservados com ela.
          </p>
        ) : visiveis.length === 0 ? (
          <p className="text-muted-foreground rounded-md border border-dashed p-4 text-sm">
            Nenhum item reservado com esta agência aguarda fatura.
          </p>
        ) : (
          <div className="grid gap-2">
            {blocos.map((b) => (
              <BlocoQuarto
                key={b.id}
                bloco={b}
                linhaLida={leitura?.quartos?.find((q) => q.quartoId === b.id)?.linha ?? null}
                valores={valores}
                contas={contas}
                grupos={grupos}
                aoMarcar={(ligado) =>
                  setMarcados((atual) => {
                    const novo = new Set(atual)
                    for (const i of b.ocupantes) {
                      if (ligado) novo.add(i.itemId)
                      else novo.delete(i.itemId)
                    }
                    return novo
                  })
                }
                aoMudar={(m) => mudarQuarto(b.id, m)}
                aoMudarPartes={(p) => setValores((v) => ({ ...v, ...p }))}
              />
            ))}
            {avulsos.map((i) => {
              const marcado = marcados.has(i.itemId)
              return (
                <div
                  key={i.itemId}
                  className={`grid gap-3 rounded-lg border p-3 text-sm lg:grid-cols-[auto_1fr_9rem_18rem] lg:items-center ${marcado ? "border-primary/50 bg-primary/5" : ""}`}
                >
                  <input
                    type="checkbox"
                    name={`item_${i.itemId}`}
                    checked={marcado}
                    onChange={() => alternar(i.itemId)}
                    aria-label={`Incluir o item da viagem nº ${i.viagemNumero ?? ""}`}
                    className="size-4"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 font-medium">
                      {i.tipo === "passagem" ? (
                        <IconePassagem modal={i.modal} className="text-muted-foreground size-3.5 shrink-0" />
                      ) : (
                        <BedDouble className="text-muted-foreground size-3.5 shrink-0" />
                      )}
                      {i.descricao}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      Viagem nº {i.viagemNumero ?? "—"} · {i.beneficiarioNome}
                      {i.localizador ? ` · loc. ${i.localizador}` : ""}
                      {i.departamentoNome ? ` · ${i.departamentoNome}` : ""}
                      {!i.fornecedorId ? " · reserva sem agência informada" : ""}
                    </p>
                    {lidoPorItem.has(i.itemId) && (
                      <p className="text-primary mt-0.5 flex items-start gap-1 text-xs">
                        <Sparkles className="mt-0.5 size-3 shrink-0" />
                        <span>
                          Na fatura: {lidoPorItem.get(i.itemId)!.linha || lidoPorItem.get(i.itemId)!.pessoa}
                        </span>
                      </p>
                    )}
                  </div>
                  <Input
                    name={`valor_${i.itemId}`}
                    inputMode="decimal"
                    placeholder="0,00"
                    aria-label={`Valor na fatura — viagem nº ${i.viagemNumero ?? ""}, ${i.beneficiarioNome}`}
                    value={valores[i.itemId] ?? ""}
                    disabled={!marcado}
                    aria-invalid={marcado && !(valores[i.itemId] ?? "").trim() ? true : undefined}
                    className={marcado && !(valores[i.itemId] ?? "").trim() ? "border-destructive" : undefined}
                    onChange={(e) => setValores((v) => ({ ...v, [i.itemId]: e.target.value }))}
                  />
                  <SeletorConta item={i} marcado={marcado} contas={contas} grupos={grupos} />
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="taxas">Taxa da agência (R$)</Label>
          <Input
            id="taxas"
            name="taxas"
            inputMode="decimal"
            placeholder="0,00"
            value={taxas}
            onChange={(e) => setTaxas(e.target.value)}
          />
          <p className="text-muted-foreground text-xs">
            Taxa de emissão ou de serviço. É rateada na proporção dos itens.
          </p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="observacao">Observação</Label>
          <Textarea id="observacao" name="observacao" rows={2} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <div className="grid gap-0.5 text-sm">
          <p>
            {marcadosVisiveis.length} {marcadosVisiveis.length === 1 ? "item" : "itens"} ·{" "}
            <strong className="text-base">{formatarMoeda(total)}</strong>
            {lerValor(taxas) > 0 && (
              <span className="text-muted-foreground"> (itens {formatarMoeda(soma)} + taxa)</span>
            )}
          </p>
          {Math.abs(diferencaDoTotal) > 0.05 && (
            <p className="text-destructive text-xs">
              O total da fatura é {formatarMoeda(leitura!.valorTotal!)}: {diferencaDoTotal > 0 ? "sobram" : "faltam"}{" "}
              {formatarMoeda(Math.abs(diferencaDoTotal))} nos itens marcados. Confira antes de lançar.
            </p>
          )}
        </div>
        <Button type="submit" disabled={pendente || marcadosVisiveis.length === 0 || quartoNaoFecha}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Lançar e enviar para pagamento
        </Button>
      </div>
      <p className="text-muted-foreground -mt-3 text-xs">
        Gera uma aquisição direta no módulo Aquisição e a ordem de pagamento, que passa pela avaliação por
        alçada antes do financeiro pagar.
      </p>
    </form>
  )
}

function SeletorConta({
  item: i,
  marcado,
  contas,
  grupos,
}: {
  item: ItemParaFatura
  marcado: boolean
  contas: ContaOpcao[]
  grupos: string[]
}) {
  return (
    <select
      name={`conta_${i.itemId}`}
      aria-label={`Conta contábil — viagem nº ${i.viagemNumero ?? ""}, ${i.beneficiarioNome}`}
      defaultValue={i.contaSugerida ?? ""}
      disabled={!marcado}
      className={`${SELECT} ${marcado && !i.contaSugerida ? "border-warning" : ""}`}
    >
      <option value="">{i.contaSugerida ? "Escolha a conta" : "Sem conta no de-para — escolha"}</option>
      {grupos.map((g) => (
        <optgroup key={g} label={g}>
          {contas
            .filter((c) => c.grupo === g)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.codigo ? `${c.codigo} - ` : ""}
                {c.nome}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  )
}

/**
 * Quarto dividido na fatura: o total uma vez e a parte de cada ocupante
 * embaixo. Entra inteiro (a marca vale para todos); cada parte vai para a
 * conta da sua pessoa.
 */
function BlocoQuarto({
  bloco: b,
  linhaLida,
  valores,
  contas,
  grupos,
  aoMarcar,
  aoMudar,
  aoMudarPartes,
}: {
  bloco: {
    id: string
    ocupantes: ItemParaFatura[]
    total: string
    divisao: DivisaoQuarto
    totalC: number
    partesC: number[]
    marcado: boolean
  }
  linhaLida: string | null
  valores: Record<string, string>
  contas: ContaOpcao[]
  grupos: string[]
  aoMarcar: (ligado: boolean) => void
  aoMudar: (m: Partial<EstadoQuarto>) => void
  aoMudarPartes: (partes: Record<string, string>) => void
}) {
  const somaC = b.partesC.reduce((s, c) => s + c, 0)
  const semTotal = b.marcado && b.totalC === 0
  const nome = nomeDoQuarto(b.ocupantes.length)
  const pessoas = b.ocupantes.map((i) => i.beneficiarioNome).join(", ")
  const localizador = b.ocupantes[0].localizador
  return (
    <div className={`grid gap-3 rounded-lg border p-3 text-sm ${b.marcado ? "border-primary/50 bg-primary/5" : ""}`}>
      <div className="grid gap-3 lg:grid-cols-[auto_1fr_9rem] lg:items-center">
        <input
          type="checkbox"
          checked={b.marcado}
          onChange={(e) => aoMarcar(e.target.checked)}
          aria-label={`Incluir o ${nome} de ${pessoas}`}
          className="size-4"
        />
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-medium">
            <Users className="text-muted-foreground size-3.5 shrink-0" />
            <span className="inline-block first-letter:uppercase">{nome}</span>
          </p>
          <p className="text-muted-foreground text-xs">
            Entra inteiro na fatura{localizador ? ` · loc. ${localizador}` : ""}
            {!b.ocupantes[0].fornecedorId ? " · reserva sem agência informada" : ""}
          </p>
          {linhaLida && (
            <p className="text-primary mt-0.5 flex items-start gap-1 text-xs">
              <Sparkles className="mt-0.5 size-3 shrink-0" />
              <span>Na fatura: {linhaLida}</span>
            </p>
          )}
        </div>
        <Input
          name={`quarto_${b.id}`}
          inputMode="decimal"
          placeholder="0,00"
          aria-label={`Valor total do ${nome} de ${pessoas}`}
          value={b.total}
          disabled={!b.marcado}
          aria-invalid={semTotal ? true : undefined}
          className={semTotal ? "border-destructive" : undefined}
          onChange={(e) => aoMudar({ total: e.target.value })}
        />
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1" role="group" aria-label="Divisão do valor">
        {(Object.keys(ROTULO_DIVISAO) as DivisaoQuarto[]).map((d) => (
          <label key={d} className="flex items-center gap-2">
            <input
              type="radio"
              name={`divisao_${b.id}`}
              value={d}
              checked={b.divisao === d}
              disabled={!b.marcado}
              onChange={() => {
                // À mão parte do que estava calculado.
                if (d === "manual") {
                  aoMudarPartes(
                    Object.fromEntries(b.ocupantes.map((i, n) => [i.itemId, paraCampo((b.partesC[n] ?? 0) / 100)]))
                  )
                }
                aoMudar({ divisao: d })
              }}
            />
            {ROTULO_DIVISAO[d]}
          </label>
        ))}
      </div>

      <ul className="grid gap-3 border-t pt-3">
        {b.ocupantes.map((i, n) => (
          <li key={i.itemId} className="grid gap-2 lg:grid-cols-[1fr_9rem_18rem] lg:items-center">
            <div className="min-w-0">
              <p>{i.beneficiarioNome}</p>
              <p className="text-muted-foreground text-xs">
                Viagem nº {i.viagemNumero ?? "—"} · {i.descricao}
                {i.departamentoNome ? ` · ${i.departamentoNome}` : ""}
              </p>
            </div>
            {b.marcado && <input type="hidden" name={`item_${i.itemId}`} value="on" />}
            {b.divisao === "manual" ? (
              <Input
                name={`valor_${i.itemId}`}
                inputMode="decimal"
                placeholder="0,00"
                aria-label={`Parte de ${i.beneficiarioNome} (R$)`}
                value={valores[i.itemId] ?? ""}
                disabled={!b.marcado}
                onChange={(e) => aoMudarPartes({ [i.itemId]: e.target.value })}
              />
            ) : (
              <>
                <input type="hidden" name={`valor_${i.itemId}`} value={paraCampo((b.partesC[n] ?? 0) / 100)} />
                <span className="tabular-nums lg:text-right">{formatarMoeda((b.partesC[n] ?? 0) / 100)}</span>
              </>
            )}
            <SeletorConta item={i} marcado={b.marcado} contas={contas} grupos={grupos} />
          </li>
        ))}
      </ul>
      {b.marcado && somaC !== b.totalC && (
        <p className="text-destructive text-xs">
          As partes somam {formatarMoeda(somaC / 100)} de {formatarMoeda(b.totalC / 100)}.
        </p>
      )}
    </div>
  )
}
