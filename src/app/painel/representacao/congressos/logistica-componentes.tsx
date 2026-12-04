"use client"

import { useMemo, useState, useTransition } from "react"
import { Pencil, Send, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  CATEGORIAS_ORCAMENTO,
  ROTULO_CATEGORIA,
  ROTULO_MODAL_LOGISTICA,
  ROTULO_QUARTO_LOGISTICA,
  LOTE_ENCAMINHAMENTO,
  ROTULO_SITUACAO_LOGISTICA,
  type CategoriaOrcamento,
  type EntradaLogistica,
  type ModalLogistica,
  type QuartoLogistica,
  type SituacaoLogistica,
} from "@/lib/congressos/logistica"

import {
  encaminharAction,
  excluirLinhaOrcamentoAction,
  fecharRateioAction,
  minhaLogisticaAction,
  pagamentoRateioAction,
  reabrirRateioAction,
  salvarLinhaOrcamentoAction,
  salvarLogisticaAction,
} from "./logistica-actions"

type Resp = { erro?: string; ok?: string }

function Aviso({ r }: { r: Resp | null }) {
  if (!r) return null
  return (
    <div role="status" className={`text-sm ${r.erro ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
      {r.erro ?? r.ok}
    </div>
  )
}

const SELECT = "border-input bg-background h-9 rounded-md border px-2 text-sm"

export type Perguntas = { hospedagem: boolean; transporte: boolean; alimentacao: boolean }

const VAZIO: EntradaLogistica = {
  naoPrecisa: false, hospedagem: false, chegada: null, saida: null, quarto: null, dividirCom: null,
  transporte: false, cidadeOrigem: null, modal: null, alimentacao: null, observacoes: null,
}

/** O formulário das necessidades — o mesmo no link pessoal e no painel. */
export function FormLogistica({
  inicial,
  perguntas,
  periodo,
  salvar,
  bloqueado,
  aoSalvar,
}: {
  inicial: EntradaLogistica | null
  perguntas: Perguntas
  periodo: { inicio: string | null; fim: string | null }
  salvar: (d: EntradaLogistica) => Promise<Resp>
  bloqueado?: string | null
  aoSalvar?: () => void
}) {
  const [d, setD] = useState<EntradaLogistica>(inicial ?? { ...VAZIO, chegada: periodo.inicio, saida: periodo.fim })
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const muda = (p: Partial<EntradaLogistica>) => setD((x) => ({ ...x, ...p }))
  if (bloqueado) return <p className="text-muted-foreground text-sm">{bloqueado}</p>
  return (
    <div className="grid gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={d.naoPrecisa} onChange={(e) => muda({ naoPrecisa: e.target.checked })} />
        Não preciso de hospedagem nem de transporte
      </label>
      {!d.naoPrecisa && perguntas.hospedagem && (
        <fieldset className="grid gap-2 rounded-md border p-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={d.hospedagem} onChange={(e) => muda({ hospedagem: e.target.checked })} />
            Preciso de hospedagem
          </label>
          {d.hospedagem && (
            <div className="flex flex-wrap gap-3">
              <div className="grid gap-1">
                <Label className="text-xs">Chegada</Label>
                <Input type="date" value={d.chegada ?? ""} onChange={(e) => muda({ chegada: e.target.value || null })} className="h-9 w-40" />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Saída</Label>
                <Input type="date" value={d.saida ?? ""} onChange={(e) => muda({ saida: e.target.value || null })} className="h-9 w-40" />
              </div>
              <div className="grid gap-1">
                <Label className="text-xs">Quarto</Label>
                <select className={SELECT} value={d.quarto ?? "tanto_faz"} onChange={(e) => muda({ quarto: e.target.value as QuartoLogistica })}>
                  {(Object.keys(ROTULO_QUARTO_LOGISTICA) as QuartoLogistica[]).map((q) => (
                    <option key={q} value={q}>
                      {ROTULO_QUARTO_LOGISTICA[q]}
                    </option>
                  ))}
                </select>
              </div>
              {d.quarto !== "individual" && (
                <div className="grid min-w-48 flex-1 gap-1">
                  <Label className="text-xs">Prefere dividir com (opcional)</Label>
                  <Input value={d.dividirCom ?? ""} maxLength={200} onChange={(e) => muda({ dividirCom: e.target.value })} className="h-9" />
                </div>
              )}
            </div>
          )}
        </fieldset>
      )}
      {!d.naoPrecisa && perguntas.transporte && (
        <fieldset className="grid gap-2 rounded-md border p-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={d.transporte} onChange={(e) => muda({ transporte: e.target.checked })} />
            Preciso de passagem
          </label>
          {d.transporte && (
            <div className="flex flex-wrap gap-3">
              <div className="grid min-w-48 flex-1 gap-1">
                <Label className="text-xs">Cidade de onde sai</Label>
                <Input value={d.cidadeOrigem ?? ""} maxLength={120} placeholder="Ex.: Campos dos Goytacazes/RJ" onChange={(e) => muda({ cidadeOrigem: e.target.value })} className="h-9" />
              </div>
              {!d.hospedagem && (
                <>
                  <div className="grid gap-1">
                    <Label className="text-xs">Ida</Label>
                    <Input type="date" value={d.chegada ?? ""} onChange={(e) => muda({ chegada: e.target.value || null })} className="h-9 w-40" />
                  </div>
                  <div className="grid gap-1">
                    <Label className="text-xs">Volta</Label>
                    <Input type="date" value={d.saida ?? ""} onChange={(e) => muda({ saida: e.target.value || null })} className="h-9 w-40" />
                  </div>
                </>
              )}
              <div className="grid gap-1">
                <Label className="text-xs">Meio</Label>
                <select className={SELECT} value={d.modal ?? "tanto_faz"} onChange={(e) => muda({ modal: e.target.value as ModalLogistica })}>
                  {(Object.keys(ROTULO_MODAL_LOGISTICA) as ModalLogistica[]).map((m) => (
                    <option key={m} value={m}>
                      {ROTULO_MODAL_LOGISTICA[m]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </fieldset>
      )}
      {perguntas.alimentacao && (
        <div className="grid gap-1">
          <Label className="text-xs">Restrição alimentar (opcional — só a comissão vê)</Label>
          <Input value={d.alimentacao ?? ""} maxLength={300} onChange={(e) => muda({ alimentacao: e.target.value })} className="h-9" />
        </div>
      )}
      <div className="grid gap-1">
        <Label className="text-xs">Observações (opcional)</Label>
        <Textarea value={d.observacoes ?? ""} maxLength={1000} rows={2} onChange={(e) => muda({ observacoes: e.target.value })} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              const r = await salvar(d)
              setMsg(r)
              if (!r.erro) {
                toast.success(r.ok ?? "Salvo.")
                aoSalvar?.()
              }
            })
          }
        >
          Salvar
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

/** No link pessoal. */
export function MinhaLogistica(p: { token: string; inicial: EntradaLogistica | null; perguntas: Perguntas; periodo: { inicio: string | null; fim: string | null }; bloqueado?: string | null }) {
  return <FormLogistica inicial={p.inicial} perguntas={p.perguntas} periodo={p.periodo} bloqueado={p.bloqueado} salvar={(d) => minhaLogisticaAction(p.token, d)} />
}

export type LinhaTela = {
  participanteId: string
  nome: string
  base: string | null
  papel: string | null
  situacao: SituacaoLogistica
  resumo: string
  alimentacao: string | null
  viagemId: string | null
  inicial: EntradaLogistica | null
  podeEncaminhar: boolean
  podeAlterar: boolean
}

const COR_SITUACAO: Record<SituacaoLogistica, string> = {
  sem_resposta: "text-muted-foreground",
  nao_precisa: "text-muted-foreground",
  a_encaminhar: "text-amber-700 dark:text-amber-400",
  encaminhando: "text-sky-700 dark:text-sky-400",
  encaminhado: "text-sky-700 dark:text-sky-400",
  em_atendimento: "text-sky-700 dark:text-sky-400",
  atendido: "text-emerald-700 dark:text-emerald-400",
  devolvido: "text-destructive",
}

/** Lista das necessidades, com o encaminhamento em lote à Viagens. */
export function ListaLogistica({
  congressoId,
  linhas,
  perguntas,
  periodo,
  departamentos,
  podeEncaminharViagens,
  podeEditar,
  verAlimentacao,
}: {
  congressoId: string
  linhas: LinhaTela[]
  perguntas: Perguntas
  periodo: { inicio: string | null; fim: string | null }
  departamentos: { id: string; nome: string }[]
  podeEncaminharViagens: boolean
  podeEditar: boolean
  verAlimentacao: boolean
}) {
  const [filtro, setFiltro] = useState<SituacaoLogistica | "todas">("todas")
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [depto, setDepto] = useState("")
  const [editando, setEditando] = useState<string | null>(null)
  const [msg, setMsg] = useState<(Resp & { falhas?: { nome: string; motivo: string }[] }) | null>(null)
  const [pendente, iniciar] = useTransition()
  const contagem = useMemo(() => {
    const m = new Map<SituacaoLogistica, number>()
    for (const l of linhas) m.set(l.situacao, (m.get(l.situacao) ?? 0) + 1)
    return m
  }, [linhas])
  const visiveis = linhas.filter((l) => filtro === "todas" || l.situacao === filtro)
  const encaminhaveis = visiveis.filter((l) => l.podeEncaminhar)
  const alternar = (id: string) =>
    setMarcados((m) => {
      const n = new Set(m)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={filtro === "todas" ? "default" : "outline"} onClick={() => setFiltro("todas")}>
          Todas · {linhas.length}
        </Button>
        {(Object.keys(ROTULO_SITUACAO_LOGISTICA) as SituacaoLogistica[])
          .filter((s) => contagem.get(s))
          .map((s) => (
            <Button key={s} size="sm" variant={filtro === s ? "default" : "outline"} onClick={() => setFiltro(s)}>
              {ROTULO_SITUACAO_LOGISTICA[s]} · {contagem.get(s)}
            </Button>
          ))}
      </div>
      {podeEncaminharViagens && encaminhaveis.length > 0 && (
        <div className="flex flex-wrap items-end gap-2 rounded-md border p-3">
          <Button size="sm" variant="ghost" onClick={() => setMarcados(new Set(encaminhaveis.slice(0, LOTE_ENCAMINHAMENTO).map((l) => l.participanteId)))}>
            {encaminhaveis.length > LOTE_ENCAMINHAMENTO ? `Marcar ${LOTE_ENCAMINHAMENTO} dos ${encaminhaveis.length} a encaminhar` : `Marcar os ${encaminhaveis.length} a encaminhar`}
          </Button>
          <div className="grid gap-1">
            <Label className="text-xs">Departamento que paga</Label>
            <select className={SELECT} value={depto} onChange={(e) => setDepto(e.target.value)}>
              <option value="">Escolha…</option>
              {departamentos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </select>
          </div>
          <Button
            size="sm"
            disabled={pendente || marcados.size === 0 || marcados.size > LOTE_ENCAMINHAMENTO || !depto}
            title={marcados.size > LOTE_ENCAMINHAMENTO ? `No máximo ${LOTE_ENCAMINHAMENTO} por vez` : undefined}
            onClick={async () => {
              if (!(await confirmar({ titulo: `Encaminhar ${marcados.size} pedido(s) à Viagens?`, descricao: "Cada pessoa vira um pedido de viagem, com as passagens e a hospedagem informadas, ligado ao evento e ao projeto do congresso. A equipe recebe um só aviso.", confirmar: "Encaminhar" }))) return
              iniciar(async () => {
                const r = await encaminharAction(congressoId, [...marcados], depto)
                setMsg(r)
                if (!r.erro) {
                  setMarcados(new Set())
                  toast.success(r.ok ?? "Encaminhado.")
                }
              })
            }}
          >
            <Send />
            Encaminhar {marcados.size} à Viagens
          </Button>
        </div>
      )}
      <Aviso r={msg} />
      {msg?.falhas && msg.falhas.length > 0 && (
        <ul className="text-destructive grid gap-0.5 text-sm">
          {msg.falhas.map((f, i) => (
            <li key={i}>
              {f.nome}: {f.motivo}
            </li>
          ))}
        </ul>
      )}
      {visiveis.length === 0 ? (
        <p className="text-muted-foreground text-sm">Ninguém nesta situação.</p>
      ) : (
        <ul className="grid gap-1 text-sm">
          {visiveis.map((l) => (
            <li key={l.participanteId} className="rounded-md border p-2">
              <div className="flex flex-wrap items-center gap-2">
                {podeEncaminharViagens && l.podeEncaminhar && (
                  <input type="checkbox" aria-label={`Encaminhar ${l.nome}`} checked={marcados.has(l.participanteId)} onChange={() => alternar(l.participanteId)} />
                )}
                <span className="font-medium">{l.nome}</span>
                <span className="text-muted-foreground text-xs">
                  {l.base ?? "Sem base"}
                  {l.papel ? ` · ${l.papel}` : ""}
                </span>
                <span className={`text-xs font-medium ${COR_SITUACAO[l.situacao]}`}>{ROTULO_SITUACAO_LOGISTICA[l.situacao]}</span>
                {l.viagemId && (
                  <a href={`/painel/institucional/viagens/${l.viagemId}`} className="text-xs underline underline-offset-2">
                    ver pedido
                  </a>
                )}
                {podeEditar && l.podeAlterar && (
                  <Button size="sm" variant="ghost" className="ml-auto h-7" onClick={() => setEditando(editando === l.participanteId ? null : l.participanteId)}>
                    <Pencil />
                    {l.inicial ? "Alterar" : "Informar"}
                  </Button>
                )}
              </div>
              {l.resumo && <div className="text-muted-foreground mt-1 text-xs">{l.resumo}</div>}
              {verAlimentacao && l.alimentacao && <div className="mt-1 text-xs">Alimentação: {l.alimentacao}</div>}
              {editando === l.participanteId && (
                <div className="mt-2 border-t pt-2">
                  <FormLogistica
                    inicial={l.inicial}
                    perguntas={{ hospedagem: true, transporte: true, alimentacao: perguntas.alimentacao }}
                    periodo={periodo}
                    salvar={(d) => salvarLogisticaAction(congressoId, l.participanteId, d)}
                    aoSalvar={() => setEditando(null)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── Orçamento ───────────────────────────────────────────────────────────────

export type LinhaOrcamentoTela = { id: string; categoria: CategoriaOrcamento; descricao: string; previsto: number; ratear: boolean }

const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

function EditorLinha({ congressoId, linha, aoFim, mostrarRatear }: { congressoId: string; linha: LinhaOrcamentoTela | null; aoFim: () => void; mostrarRatear: boolean }) {
  const [categoria, setCategoria] = useState<CategoriaOrcamento>(linha?.categoria ?? "hospedagem")
  const [descricao, setDescricao] = useState(linha?.descricao ?? "")
  const [previsto, setPrevisto] = useState(linha ? String(linha.previsto).replace(".", ",") : "")
  const [ratear, setRatear] = useState(linha?.ratear ?? true)
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="flex flex-wrap items-end gap-2">
      <select className={SELECT} value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaOrcamento)} aria-label="Categoria">
        {CATEGORIAS_ORCAMENTO.map((c) => (
          <option key={c} value={c}>
            {ROTULO_CATEGORIA[c]}
          </option>
        ))}
      </select>
      <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Descrição (ex.: hotel, 3 diárias)" maxLength={200} className="h-9 min-w-48 flex-1" aria-label="Descrição" />
      <Input value={previsto} onChange={(e) => setPrevisto(e.target.value)} placeholder="0,00" inputMode="decimal" className="h-9 w-32" aria-label="Previsto (R$)" />
      {mostrarRatear && (
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={ratear} onChange={(e) => setRatear(e.target.checked)} />
          entra no rateio
        </label>
      )}
      <Button
        size="sm"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const n = Number(previsto.replace(/\./g, "").replace(",", "."))
            const r = await salvarLinhaOrcamentoAction(congressoId, { id: linha?.id, categoria, descricao, previsto: n, ratear })
            setMsg(r)
            if (!r.erro) {
              toast.success(r.ok ?? "Salvo.")
              aoFim()
            }
          })
        }
      >
        {linha ? "Salvar" : "Incluir"}
      </Button>
      {linha && (
        <Button size="sm" variant="ghost" onClick={aoFim}>
          Cancelar
        </Button>
      )}
      <Aviso r={msg} />
    </div>
  )
}

export function Orcamento({ congressoId, linhas, mostrarRatear }: { congressoId: string; linhas: LinhaOrcamentoTela[]; mostrarRatear: boolean }) {
  const [editando, setEditando] = useState<string | null>(null)
  const [novo, setNovo] = useState(0)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-3">
      {linhas.length > 0 && (
        <ul className="grid gap-1 text-sm">
          {linhas.map((l) =>
            editando === l.id ? (
              <li key={l.id} className="rounded-md border p-2">
                <EditorLinha congressoId={congressoId} linha={l} aoFim={() => setEditando(null)} mostrarRatear={mostrarRatear} />
              </li>
            ) : (
              <li key={l.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                <span className="text-muted-foreground w-36 text-xs">{ROTULO_CATEGORIA[l.categoria]}</span>
                <span className="flex-1">{l.descricao}</span>
                {mostrarRatear && !l.ratear && <span className="text-muted-foreground text-xs">fora do rateio</span>}
                <span className="font-medium tabular-nums">{moeda(l.previsto)}</span>
                <Button size="sm" variant="ghost" className="h-7" aria-label="Alterar" onClick={() => setEditando(l.id)}>
                  <Pencil />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7"
                  aria-label="Excluir"
                  disabled={pendente}
                  onClick={async () => {
                    if (!(await confirmar({ titulo: "Excluir esta linha?", descricao: l.descricao, confirmar: "Excluir", destrutivo: true }))) return
                    iniciar(async () => {
                      const r = await excluirLinhaOrcamentoAction(congressoId, l.id)
                      if (r.erro) toast.error(r.erro)
                      else toast.success(r.ok ?? "Excluída.")
                    })
                  }}
                >
                  <Trash2 />
                </Button>
              </li>
            )
          )}
        </ul>
      )}
      <EditorLinha key={novo} congressoId={congressoId} linha={null} aoFim={() => setNovo((n) => n + 1)} mostrarRatear={mostrarRatear} />
    </div>
  )
}

// ── Rateio ──────────────────────────────────────────────────────────────────

export function FecharRateio({ congressoId, previsto }: { congressoId: string; previsto: number }) {
  const [origem, setOrigem] = useState<"previsto" | "informado">(previsto > 0 ? "previsto" : "informado")
  const [informado, setInformado] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const total = origem === "previsto" ? previsto : Number(informado.replace(/\./g, "").replace(",", ".")) || 0
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="flex items-center gap-1">
          <input type="radio" checked={origem === "previsto"} onChange={() => setOrigem("previsto")} disabled={previsto <= 0} />
          Previsto a ratear ({moeda(previsto)})
        </label>
        <label className="flex items-center gap-1">
          <input type="radio" checked={origem === "informado"} onChange={() => setOrigem("informado")} />
          Outro valor
        </label>
        {origem === "informado" && <Input value={informado} onChange={(e) => setInformado(e.target.value)} placeholder="0,00" inputMode="decimal" className="h-9 w-32" aria-label="Total a ratear" />}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          disabled={pendente || total <= 0}
          onClick={async () => {
            if (!(await confirmar({ titulo: `Fechar o rateio de ${moeda(total)}?`, descricao: "O valor de cada entidade fica guardado com a base do cálculo. Para mudar depois, é preciso reabrir com o motivo.", confirmar: "Fechar o rateio" }))) return
            iniciar(async () => {
              const r = await fecharRateioAction(congressoId, { origem, total })
              setMsg(r)
              if (!r.erro) toast.success(r.ok ?? "Fechado.")
            })
          }}
        >
          Fechar o rateio
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

export function ReabrirRateio({ congressoId }: { congressoId: string }) {
  const [aberto, setAberto] = useState(false)
  const [motivo, setMotivo] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  if (!aberto)
    return (
      <Button size="sm" variant="outline" onClick={() => setAberto(true)}>
        Reabrir o rateio
      </Button>
    )
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo da reabertura" maxLength={500} className="h-9 min-w-64 flex-1" aria-label="Motivo da reabertura" />
      <Button
        size="sm"
        variant="destructive"
        disabled={pendente || !motivo.trim()}
        onClick={() =>
          iniciar(async () => {
            const r = await reabrirRateioAction(congressoId, motivo)
            setMsg(r)
            if (!r.erro) toast.success(r.ok ?? "Reaberto.")
          })
        }
      >
        Reabrir
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setAberto(false)}>
        Cancelar
      </Button>
      <Aviso r={msg} />
    </div>
  )
}

export function PagamentoRateio({ congressoId, id, valor, pagoEm, pagoValor, pagoObs }: { congressoId: string; id: string; valor: number; pagoEm: string | null; pagoValor: number | null; pagoObs: string | null }) {
  const [aberto, setAberto] = useState(false)
  const [em, setEm] = useState(pagoEm ?? "")
  const [v, setV] = useState(pagoValor != null ? String(pagoValor).replace(".", ",") : String(valor).replace(".", ","))
  const [obs, setObs] = useState(pagoObs ?? "")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const enviar = (limpar: boolean) =>
    iniciar(async () => {
      const r = await pagamentoRateioAction(congressoId, limpar ? { id, pagoEm: null, pagoValor: null, pagoObs: null } : { id, pagoEm: em || null, pagoValor: Number(v.replace(/\./g, "").replace(",", ".")), pagoObs: obs })
      setMsg(r)
      if (!r.erro) {
        toast.success(r.ok ?? "Salvo.")
        setAberto(false)
      }
    })
  if (!aberto)
    return (
      <Button size="sm" variant="ghost" className="h-7" onClick={() => setAberto(true)}>
        {pagoEm ? "Alterar pagamento" : "Registrar pagamento"}
      </Button>
    )
  return (
    <div className="flex w-full flex-wrap items-end gap-2">
      <Input type="date" value={em} onChange={(e) => setEm(e.target.value)} className="h-9 w-40" aria-label="Pago em" />
      <Input value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" className="h-9 w-32" aria-label="Valor pago" />
      <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação (ex.: Pix de 05/12)" maxLength={300} className="h-9 min-w-48 flex-1" aria-label="Observação" />
      <Button size="sm" disabled={pendente || !em} onClick={() => enviar(false)}>
        Salvar
      </Button>
      {pagoEm && (
        <Button size="sm" variant="ghost" disabled={pendente} onClick={() => enviar(true)}>
          Desfazer
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={() => setAberto(false)}>
        Cancelar
      </Button>
      <Aviso r={msg} />
    </div>
  )
}
