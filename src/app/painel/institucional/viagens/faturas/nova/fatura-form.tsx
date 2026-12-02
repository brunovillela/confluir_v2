"use client"

import { startTransition, useActionState, useMemo, useRef, useState } from "react"
import { BedDouble, Loader2, Send, Sparkles } from "lucide-react"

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
}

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
  contas,
  departamentos,
  formas,
}: {
  fornecedores: EmpresaOpcao[]
  itens: ItemParaFatura[]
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
    setNumero("")
    setEmissao("")
    setVencimento("")
    setTaxas("")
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
    setMarcados(new Set(lidos.map((i) => i.itemId)))
    // Item casado sem valor na fatura fica EM BRANCO (destacado): com o valor
    // da reserva no campo, a ida e volta numa linha só era somada em dobro.
    setValores({ ...valoresDaReserva, ...Object.fromEntries(lidos.map((i) => [i.itemId, i.valor])) })
  }

  /** Itens que a IA marcou e que aparecem para esta agência. */
  function marcadosDaLeitura(agencia: string | null): Set<string> {
    return new Set(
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
  const soma = marcadosVisiveis.reduce((s, i) => s + lerValor(valores[i.itemId] ?? ""), 0)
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
            {visiveis.map((i) => {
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
                  <select
                    name={`conta_${i.itemId}`}
                    aria-label={`Conta contábil — viagem nº ${i.viagemNumero ?? ""}, ${i.beneficiarioNome}`}
                    defaultValue={i.contaSugerida ?? ""}
                    disabled={!marcado}
                    className={`${SELECT} ${marcado && !i.contaSugerida ? "border-warning" : ""}`}
                  >
                    <option value="">
                      {i.contaSugerida ? "Escolha a conta" : "Sem conta no de-para — escolha"}
                    </option>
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
        <Button type="submit" disabled={pendente || marcadosVisiveis.length === 0}>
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
