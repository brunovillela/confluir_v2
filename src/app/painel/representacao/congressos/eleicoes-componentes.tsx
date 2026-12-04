"use client"

import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Check, Loader2, Plus, Search, Trash2, Undo2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { ROTULO_OBJETO, ROTULO_TESE, type ObjetoEleicao, type ResultadoTese } from "@/lib/congressos/eleicoes"
import { semAcento } from "@/lib/texto"

import {
  aclamarChapaAction,
  adicionarFiscalAction,
  adicionarTesesAction,
  apurarEleicaoBAction,
  apurarUrnaAction,
  buscarNaUrnaAction,
  criarUrnaAction,
  desfazerApuracaoBAction,
  desfazerApuracaoUrnaAction,
  desfazerVotanteAction,
  enviarRelatoAction,
  excluirEleicaoAction,
  excluirTeseAction,
  excluirUrnaAction,
  inscreverCandidaturaAction,
  registrarVotanteAction,
  removerFiscalAction,
  resultadoTeseAction,
  salvarEleicaoAction,
  salvarSinteseAction,
  situacaoCandidaturaAction,
  situacaoUrnaAction,
} from "./eleicoes-actions"

type Resp = { erro?: string; ok?: string; problemas?: string[] }

function Aviso({ r }: { r: Resp | null }) {
  if (!r) return null
  return (
    <div role="status" className={`text-sm ${r.erro ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
      {r.erro ?? r.ok}
      {r.problemas && r.problemas.length > 0 && (
        <ul className={`list-disc pl-5 ${r.erro ? "" : "text-amber-700 dark:text-amber-400"}`}>
          {r.problemas.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

const n = (v: string) => Number(v.replace(/\D/g, "") || 0)

// ── Regras da eleição ───────────────────────────────────────────────────────

export type ValoresEleicao = {
  nome: string
  objeto: ObjetoEleicao
  candidatura: "chapa" | "individual"
  porSegmento: boolean
  vagasSegmento: Record<string, number>
  vagas: number
  suplentes: number
  apuracao: "majoritaria" | "proporcional"
  barreira: number
  paridade: number
  chapaCompleta: boolean
  quemCompoe: "delegados_credenciados" | "credenciados" | "participantes"
  chapaUnica: "votacao" | "aclamacao"
  formaVoto: "urna" | "cracha"
  inscricaoInicio: string | null
  inscricaoFim: string | null
  posse: "imediata" | "data"
  posseEm: string | null
}

export const ELEICAO_PADRAO: ValoresEleicao = {
  nome: "",
  objeto: "direcao",
  candidatura: "chapa",
  porSegmento: false,
  vagasSegmento: {},
  vagas: 9,
  suplentes: 0,
  apuracao: "proporcional",
  barreira: 0,
  paridade: 50,
  chapaCompleta: true,
  quemCompoe: "delegados_credenciados",
  chapaUnica: "aclamacao",
  formaVoto: "urna",
  inscricaoInicio: null,
  inscricaoFim: null,
  posse: "imediata",
  posseEm: null,
}

/** datetime-local ↔ ISO no fuso de Brasília (o navegador pode estar em outro). */
function paraLocal(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  const s = d.toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" })
  return s.slice(0, 16).replace(" ", "T")
}
function deLocal(v: string): string | null {
  return v ? `${v}:00-03:00` : null
}

export function FormEleicao({
  congressoId,
  id,
  inicial,
  segmentos,
  aoSalvar,
}: {
  congressoId: string
  id: string | null
  inicial: ValoresEleicao
  segmentos: { id: string; nome: string }[]
  aoSalvar?: (id: string) => void
}) {
  const [v, setV] = useState<ValoresEleicao>(inicial)
  const [ini, setIni] = useState(paraLocal(inicial.inscricaoInicio))
  const [fim, setFim] = useState(paraLocal(inicial.inscricaoFim))
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const router = useRouter()
  const set = <K extends keyof ValoresEleicao>(k: K, x: ValoresEleicao[K]) => setV((o) => ({ ...o, [k]: x }))
  const individual = v.porSegmento || v.candidatura === "individual"
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1 sm:col-span-2">
          <Label htmlFor="el-nome">Nome da eleição</Label>
          <Input id="el-nome" value={v.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Direção executiva 2027–2030" />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="el-objeto">O que se elege</Label>
          <SelectNativo id="el-objeto" value={v.objeto} onChange={(e) => set("objeto", e.target.value as ObjetoEleicao)}>
            {Object.entries(ROTULO_OBJETO).map(([k, r]) => (
              <option key={k} value={k}>
                {r}
              </option>
            ))}
          </SelectNativo>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1">
          <Label htmlFor="el-cand">Candidatura</Label>
          <SelectNativo
            id="el-cand"
            value={v.porSegmento ? "segmento" : v.candidatura}
            onChange={(e) => {
              const x = e.target.value
              setV((o) => ({ ...o, porSegmento: x === "segmento", candidatura: x === "chapa" ? "chapa" : "individual" }))
            }}
          >
            <option value="chapa">Por chapa</option>
            <option value="individual">Individual (os mais votados)</option>
            <option value="segmento" disabled={!segmentos.length}>
              Por segmento, entre pares{segmentos.length ? "" : " (cadastre segmentos na aba Delegações)"}
            </option>
          </SelectNativo>
        </div>
        {!v.porSegmento && (
          <div className="grid gap-1">
            <Label htmlFor="el-vagas">Vagas de titular</Label>
            <Input id="el-vagas" inputMode="numeric" value={String(v.vagas)} onChange={(e) => set("vagas", n(e.target.value))} />
          </div>
        )}
        <div className="grid gap-1">
          <Label htmlFor="el-sup">{v.porSegmento ? "Suplentes por segmento" : "Suplentes"}</Label>
          <Input id="el-sup" inputMode="numeric" value={String(v.suplentes)} onChange={(e) => set("suplentes", n(e.target.value))} />
        </div>
      </div>

      {v.porSegmento && (
        <div className="grid gap-2 rounded-md border p-3">
          <p className="text-sm font-medium">Vagas por segmento</p>
          <p className="text-muted-foreground text-xs">Cada segmento elege as suas vagas entre os candidatos dele, votados pelos delegados do segmento (urna do segmento).</p>
          <div className="flex flex-wrap gap-3">
            {segmentos.map((s) => (
              <div key={s.id} className="grid w-40 gap-1">
                <Label className="text-xs" htmlFor={`seg-${s.id}`}>
                  {s.nome}
                </Label>
                <Input
                  id={`seg-${s.id}`}
                  inputMode="numeric"
                  value={String(v.vagasSegmento[s.id] ?? 0)}
                  onChange={(e) => set("vagasSegmento", { ...v.vagasSegmento, [s.id]: n(e.target.value) })}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {!individual && (
          <div className="grid gap-1">
            <Label htmlFor="el-apur">Apuração</Label>
            <SelectNativo id="el-apur" value={v.apuracao} onChange={(e) => set("apuracao", e.target.value as ValoresEleicao["apuracao"])}>
              <option value="proporcional">Proporcional aos votos (quociente e maiores restos)</option>
              <option value="majoritaria">A chapa mais votada leva todas</option>
            </SelectNativo>
          </div>
        )}
        {!individual && v.apuracao === "proporcional" && (
          <div className="grid gap-1">
            <Label htmlFor="el-barreira">Cláusula de barreira (% dos votos válidos)</Label>
            <Input id="el-barreira" inputMode="decimal" value={String(v.barreira)} onChange={(e) => set("barreira", Number(e.target.value.replace(",", ".")) || 0)} />
          </div>
        )}
        <div className="grid gap-1">
          <Label htmlFor="el-paridade">Mínimo de cada gênero na composição (%)</Label>
          <Input id="el-paridade" inputMode="decimal" value={String(v.paridade)} onChange={(e) => set("paridade", Math.min(50, Number(e.target.value.replace(",", ".")) || 0))} />
          <span className="text-muted-foreground text-xs">50 = paridade; 0 = sem regra.</span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1">
          <Label htmlFor="el-compoe">Quem pode se candidatar</Label>
          <SelectNativo id="el-compoe" value={v.quemCompoe} onChange={(e) => set("quemCompoe", e.target.value as ValoresEleicao["quemCompoe"])}>
            <option value="delegados_credenciados">Só quem tem direito e está credenciado</option>
            <option value="credenciados">Qualquer credenciado</option>
            <option value="participantes">Qualquer participante</option>
          </SelectNativo>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="el-voto">Forma do voto</Label>
          <SelectNativo id="el-voto" value={v.formaVoto} onChange={(e) => set("formaVoto", e.target.value as ValoresEleicao["formaVoto"])}>
            <option value="urna">Secreto, em urna com cédula</option>
            <option value="cracha">Crachá erguido (a mesa lança a contagem)</option>
          </SelectNativo>
        </div>
        {!individual && (
          <div className="grid gap-1">
            <Label htmlFor="el-unica">Chapa única</Label>
            <SelectNativo id="el-unica" value={v.chapaUnica} onChange={(e) => set("chapaUnica", e.target.value as ValoresEleicao["chapaUnica"])}>
              <option value="aclamacao">Aclamação, se a plenária autorizar</option>
              <option value="votacao">Votação normal</option>
            </SelectNativo>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="grid gap-1">
          <Label htmlFor="el-ini">Inscrição abre</Label>
          <Input id="el-ini" type="datetime-local" value={ini} onChange={(e) => setIni(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="el-fim">Inscrição fecha</Label>
          <Input id="el-fim" type="datetime-local" value={fim} onChange={(e) => setFim(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="el-posse">Posse</Label>
          <SelectNativo id="el-posse" value={v.posse} onChange={(e) => set("posse", e.target.value as ValoresEleicao["posse"])}>
            <option value="imediata">Imediata</option>
            <option value="data">Em data</option>
          </SelectNativo>
        </div>
        {v.posse === "data" && (
          <div className="grid gap-1">
            <Label htmlFor="el-posse-em">Data da posse</Label>
            <Input id="el-posse-em" type="date" value={v.posseEm ?? ""} onChange={(e) => set("posseEm", e.target.value || null)} />
          </div>
        )}
      </div>

      {!individual && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={v.chapaCompleta} onCheckedChange={(x) => set("chapaCompleta", x === true)} />A chapa precisa ter todos os titulares
        </label>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={pendente || v.nome.trim().length < 2}
          onClick={() =>
            iniciar(async () => {
              const r = await salvarEleicaoAction(congressoId, id, { ...v, inscricaoInicio: deLocal(ini), inscricaoFim: deLocal(fim) })
              setMsg(r)
              if (!r.erro && r.id) {
                if (aoSalvar) aoSalvar(r.id)
                else router.refresh()
              }
            })
          }
        >
          {pendente && <Loader2 className="animate-spin" />}
          {id ? "Gravar regras" : "Criar eleição"}
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

export function NovaEleicao({ congressoId, segmentos }: { congressoId: string; segmentos: { id: string; nome: string }[] }) {
  const [aberto, setAberto] = useState(false)
  const router = useRouter()
  if (!aberto)
    return (
      <Button size="sm" onClick={() => setAberto(true)}>
        <Plus />
        Nova eleição
      </Button>
    )
  return (
    <div className="grid gap-2 rounded-lg border p-3">
      <FormEleicao congressoId={congressoId} id={null} inicial={ELEICAO_PADRAO} segmentos={segmentos} aoSalvar={(id) => router.push(`/painel/representacao/congressos/${congressoId}/eleicoes/${id}`)} />
      <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setAberto(false)}>
        Voltar
      </Button>
    </div>
  )
}

export function ExcluirEleicao({ congressoId, id }: { congressoId: string; id: string }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const router = useRouter()
  return (
    <div className="grid justify-items-start gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={pendente}
        onClick={async () => {
          if (!(await confirmar("Excluir a eleição? As candidaturas, urnas, fiscais e votantes registrados dela também são apagados."))) return
          iniciar(async () => {
            const r = await excluirEleicaoAction(congressoId, id)
            setMsg(r)
            if (!r.erro) router.push(`/painel/representacao/congressos/${congressoId}/eleicoes`)
          })
        }}
      >
        <Trash2 />
        Excluir eleição
      </Button>
      <Aviso r={msg} />
    </div>
  )
}

// ── Candidaturas ────────────────────────────────────────────────────────────

type Candidato = { id: string; nome: string; base: string | null; genero: string | null; podeCompor: boolean; chapa: number | null }

const rotuloGenero = (g: string | null) => {
  const s = (g ?? "").toLowerCase()
  return s.startsWith("f") ? "F" : s.startsWith("m") ? "M" : ""
}

export function InscreverCandidatura({
  congressoId,
  eleicaoId,
  individual,
  candidatos,
  vagas,
  suplentes,
  paridade,
}: {
  congressoId: string
  eleicaoId: string
  individual: boolean
  candidatos: Candidato[]
  vagas: number
  suplentes: number
  paridade: number
}) {
  const [aberto, setAberto] = useState(false)
  const [nome, setNome] = useState("")
  const [busca, setBusca] = useState("")
  const [membros, setMembros] = useState<{ id: string; condicao: "titular" | "suplente"; cargo: string }[]>([])
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const porId = new Map(candidatos.map((c) => [c.id, c]))
  const achados = useMemo(() => {
    const b = semAcento(busca.trim())
    if (b.length < 2) return []
    return candidatos.filter((c) => semAcento(`${c.nome} ${c.base ?? ""}`).includes(b) && !membros.some((m) => m.id === c.id)).slice(0, 8)
  }, [busca, candidatos, membros])
  const titulares = membros.filter((m) => m.condicao === "titular")
  const mulheres = titulares.filter((m) => rotuloGenero(porId.get(m.id)?.genero ?? null) === "F").length
  const homens = titulares.filter((m) => rotuloGenero(porId.get(m.id)?.genero ?? null) === "M").length

  if (!aberto)
    return (
      <Button size="sm" onClick={() => setAberto(true)}>
        <Plus />
        {individual ? "Inscrever candidatura" : "Inscrever chapa"}
      </Button>
    )
  return (
    <div className="grid w-full gap-3 rounded-lg border p-3">
      {!individual && (
        <div className="grid gap-1">
          <Label htmlFor="cand-nome">Nome da chapa</Label>
          <Input id="cand-nome" value={nome} onChange={(e) => setNome(e.target.value)} />
        </div>
      )}
      <div className="grid gap-1">
        <Label htmlFor="cand-busca">
          {individual
            ? "Pessoa candidata"
            : `Incluir pessoas · ${titulares.length} de ${vagas} titulares${suplentes ? ` · ${membros.length - titulares.length} de ${suplentes} suplentes` : ""}${paridade ? ` · ${mulheres} mulher(es) e ${homens} homem(ns) entre os titulares` : ""}`}
        </Label>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-2.5 left-2 size-4" />
          <Input id="cand-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou base" className="pl-8" />
        </div>
        {achados.length > 0 && (
          <ul className="grid gap-1 rounded-md border p-1">
            {achados.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="min-w-0 flex-1">
                  {c.nome}
                  {c.base && <span className="text-muted-foreground"> · {c.base}</span>}
                  {rotuloGenero(c.genero) && <span className="text-muted-foreground"> · {rotuloGenero(c.genero)}</span>}
                  {!c.podeCompor && <span className="text-destructive text-xs"> · não pode se candidatar</span>}
                  {c.chapa && <span className="text-destructive text-xs"> · {individual ? `já é a candidatura ${c.chapa}` : `já está na chapa ${c.chapa}`}</span>}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!c.podeCompor || !!c.chapa}
                  onClick={() => {
                    setMembros((m) => (individual ? [{ id: c.id, condicao: "titular", cargo: "" }] : [...m, { id: c.id, condicao: titulares.length < vagas ? "titular" : "suplente", cargo: "" }]))
                    setBusca("")
                  }}
                >
                  {individual ? "Escolher" : "Incluir"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {membros.length > 0 && (
        <ol className="grid gap-1 text-sm">
          {membros.map((m, i) => {
            const c = porId.get(m.id)
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground w-6 tabular-nums">{i + 1}.</span>
                <span className="min-w-0 flex-1">
                  {c?.nome}
                  {c?.base && <span className="text-muted-foreground"> · {c.base}</span>}
                  {rotuloGenero(c?.genero ?? null) && <span className="text-muted-foreground"> · {rotuloGenero(c?.genero ?? null)}</span>}
                </span>
                {!individual && (
                  <Input
                    value={m.cargo}
                    aria-label={`Cargo de ${c?.nome}`}
                    placeholder="Cargo (opcional)"
                    className="h-8 w-40 text-xs"
                    onChange={(e) => setMembros((xs) => xs.map((x) => (x.id === m.id ? { ...x, cargo: e.target.value } : x)))}
                  />
                )}
                {!individual && suplentes > 0 && (
                  <SelectNativo
                    value={m.condicao}
                    aria-label={`Condição de ${c?.nome}`}
                    className="h-8 w-auto text-xs"
                    onChange={(e) => setMembros((xs) => xs.map((x) => (x.id === m.id ? { ...x, condicao: e.target.value as "titular" | "suplente" } : x)))}
                  >
                    <option value="titular">Titular</option>
                    <option value="suplente">Suplente</option>
                  </SelectNativo>
                )}
                <Button size="sm" variant="ghost" aria-label={`Tirar ${c?.nome}`} onClick={() => setMembros((xs) => xs.filter((x) => x.id !== m.id))}>
                  <Trash2 />
                </Button>
              </li>
            )
          })}
        </ol>
      )}
      {!individual && paridade > 0 && <p className="text-muted-foreground text-xs">A ordem conta: na apuração, os eleitos saem pela ordem, pulando quem impediria o mínimo de cada gênero.</p>}
      <div className="flex gap-2">
        <Button
          disabled={pendente || (!individual && nome.trim().length < 2) || !membros.length}
          onClick={() =>
            iniciar(async () => {
              const r = await inscreverCandidaturaAction(congressoId, eleicaoId, { nome, membros: membros.map((m) => ({ participanteId: m.id, condicao: m.condicao, cargo: m.cargo || null })) })
              setMsg(r)
              if (!r.erro) {
                setNome("")
                setMembros([])
                setAberto(false)
              }
            })
          }
        >
          {pendente && <Loader2 className="animate-spin" />}
          Inscrever agora
        </Button>
        <Button variant="ghost" onClick={() => setAberto(false)}>
          Voltar
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}

export function AcoesCandidatura({ congressoId, eleicaoId, chapaId, situacao }: { congressoId: string; eleicaoId: string; chapaId: string; situacao: string }) {
  const [motivo, setMotivo] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const fazer = (s: "homologada" | "impugnada" | "retirada" | "inscrita") => iniciar(async () => setMsg(await situacaoCandidaturaAction(congressoId, eleicaoId, chapaId, s, motivo || null)))
  return (
    <div className="flex flex-wrap items-center gap-1">
      {situacao === "inscrita" && (
        <Button size="sm" variant="outline" disabled={pendente} onClick={() => fazer("homologada")}>
          Homologar
        </Button>
      )}
      {(situacao === "inscrita" || situacao === "homologada") && (
        <>
          <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo" aria-label="Motivo" className="h-8 w-40" />
          <Button size="sm" variant="ghost" disabled={pendente || !motivo.trim()} onClick={() => fazer("impugnada")}>
            Impugnar
          </Button>
          <Button size="sm" variant="ghost" disabled={pendente || !motivo.trim()} onClick={() => fazer("retirada")}>
            Retirar
          </Button>
        </>
      )}
      {(situacao === "impugnada" || situacao === "retirada") && (
        <Button size="sm" variant="ghost" disabled={pendente} onClick={() => fazer("inscrita")}>
          Desfazer
        </Button>
      )}
      <Aviso r={msg} />
    </div>
  )
}

// ── Fiscais ─────────────────────────────────────────────────────────────────

export function NovoFiscal({
  congressoId,
  eleicaoId,
  chapas,
  urnas,
  candidatos,
}: {
  congressoId: string
  eleicaoId: string
  chapas: { id: string; rotulo: string }[]
  urnas: { id: string; nome: string }[]
  candidatos: { id: string; nome: string }[]
}) {
  const [chapa, setChapa] = useState(chapas[0]?.id ?? "")
  const [urna, setUrna] = useState("")
  const [nome, setNome] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const lista = `fiscais-${eleicaoId}`
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <Label className="text-xs" htmlFor="fis-chapa">
            Chapa
          </Label>
          <SelectNativo id="fis-chapa" value={chapa} onChange={(e) => setChapa(e.target.value)} className="h-8 w-48">
            {chapas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1">
          <Label className="text-xs" htmlFor="fis-urna">
            Onde
          </Label>
          <SelectNativo id="fis-urna" value={urna} onChange={(e) => setUrna(e.target.value)} className="h-8 w-40">
            <option value="">Eleição toda</option>
            {urnas.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1">
          <Label className="text-xs" htmlFor="fis-nome">
            Fiscal
          </Label>
          <Input id="fis-nome" list={lista} value={nome} onChange={(e) => setNome(e.target.value)} className="h-8 w-56" placeholder="Nome" />
          <datalist id={lista}>
            {candidatos.map((c) => (
              <option key={c.id} value={c.nome} />
            ))}
          </datalist>
        </div>
        <Button
          size="sm"
          disabled={pendente || !chapa || nome.trim().length < 3}
          onClick={() =>
            iniciar(async () => {
              const p = candidatos.find((c) => c.nome === nome.trim())
              const r = await adicionarFiscalAction(congressoId, eleicaoId, { chapaId: chapa, urnaId: urna || null, participanteId: p?.id ?? null, nome })
              setMsg(r)
              if (!r.erro) setNome("")
            })
          }
        >
          Registrar fiscal
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}

export function RemoverFiscal({ congressoId, eleicaoId, id, nome }: { congressoId: string; eleicaoId: string; id: string; nome: string }) {
  const [pendente, iniciar] = useTransition()
  return (
    <Button size="sm" variant="ghost" aria-label={`Retirar ${nome}`} disabled={pendente} onClick={() => iniciar(async () => void (await removerFiscalAction(congressoId, eleicaoId, id)))}>
      <Trash2 />
    </Button>
  )
}

// ── Urnas ───────────────────────────────────────────────────────────────────

export function NovaUrna({ congressoId, eleicaoId, segmentos, proximo }: { congressoId: string; eleicaoId: string; segmentos: { id: string; nome: string }[] | null; proximo: number }) {
  const [nome, setNome] = useState(`Urna ${proximo}`)
  const [local, setLocal] = useState("")
  const [coord, setCoord] = useState("")
  const [seg, setSeg] = useState(segmentos?.[0]?.id ?? "")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <Label className="text-xs" htmlFor="urna-nome">
            Urna
          </Label>
          <Input id="urna-nome" value={nome} onChange={(e) => setNome(e.target.value)} className="h-8 w-32" />
        </div>
        {segmentos && (
          <div className="grid gap-1">
            <Label className="text-xs" htmlFor="urna-seg">
              Segmento
            </Label>
            <SelectNativo id="urna-seg" value={seg} onChange={(e) => setSeg(e.target.value)} className="h-8 w-44">
              {segmentos.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </SelectNativo>
          </div>
        )}
        <div className="grid gap-1">
          <Label className="text-xs" htmlFor="urna-local">
            Local
          </Label>
          <Input id="urna-local" value={local} onChange={(e) => setLocal(e.target.value)} className="h-8 w-40" placeholder="Ex.: hall do auditório" />
        </div>
        <div className="grid gap-1">
          <Label className="text-xs" htmlFor="urna-coord">
            Coordenador(a)
          </Label>
          <Input id="urna-coord" value={coord} onChange={(e) => setCoord(e.target.value)} className="h-8 w-48" />
        </div>
        <Button
          size="sm"
          disabled={pendente || !nome.trim()}
          onClick={() =>
            iniciar(async () => {
              const r = await criarUrnaAction(congressoId, eleicaoId, { nome, local: local || null, unidadeId: seg || null, coordenadorNome: coord || null })
              setMsg(r)
              if (!r.erro) {
                setNome(`Urna ${proximo + 1}`)
                setLocal("")
                setCoord("")
              }
            })
          }
        >
          <Plus />
          Cadastrar urna
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}

/**
 * Abrir, encerrar e reabrir: também a mesa (credenciamento). Excluir a urna e
 * desfazer a apuração dela: só a comissão eleitoral (relatoria) ou a gestão,
 * como nas ações do servidor — `podeGerir` esconde o que daria erro.
 */
export function AcoesUrna({
  congressoId,
  eleicaoId,
  urnaId,
  situacao,
  votantes,
  podeGerir = true,
}: {
  congressoId: string
  eleicaoId: string
  urnaId: string
  situacao: string
  votantes: number
  podeGerir?: boolean
}) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="flex flex-wrap items-center gap-1">
      {(situacao === "preparada" || situacao === "encerrada") && (
        <Button size="sm" variant="outline" disabled={pendente} onClick={() => iniciar(async () => setMsg(await situacaoUrnaAction(congressoId, eleicaoId, urnaId, "aberta")))}>
          {situacao === "encerrada" ? "Reabrir" : "Abrir a urna"}
        </Button>
      )}
      {situacao === "aberta" && (
        <Button
          size="sm"
          variant="outline"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar(`Encerrar a urna? ${votantes} pessoa(s) votaram nela.`))) return
            iniciar(async () => setMsg(await situacaoUrnaAction(congressoId, eleicaoId, urnaId, "encerrada")))
          }}
        >
          Encerrar a urna
        </Button>
      )}
      {podeGerir && situacao === "apurada" && (
        <Button
          size="sm"
          variant="ghost"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar("Desfazer a apuração desta urna? Os votos lançados nela são apagados para lançar de novo."))) return
            iniciar(async () => setMsg(await desfazerApuracaoUrnaAction(congressoId, eleicaoId, urnaId)))
          }}
        >
          Desfazer a apuração
        </Button>
      )}
      {podeGerir && situacao === "preparada" && votantes === 0 && (
        <Button size="sm" variant="ghost" aria-label="Excluir a urna" disabled={pendente} onClick={() => iniciar(async () => setMsg(await excluirUrnaAction(congressoId, eleicaoId, urnaId)))}>
          <Trash2 />
        </Button>
      )}
      <Aviso r={msg} />
    </div>
  )
}

export function ApurarUrna({
  congressoId,
  eleicaoId,
  urnaId,
  candidaturas,
  votantes,
}: {
  congressoId: string
  eleicaoId: string
  urnaId: string
  candidaturas: { id: string; rotulo: string }[]
  votantes: number
}) {
  const [cedulas, setCedulas] = useState(String(votantes || ""))
  const [brancos, setBrancos] = useState("0")
  const [nulos, setNulos] = useState("0")
  const [votos, setVotos] = useState<Record<string, string>>({})
  const [ocorrencias, setOcorrencias] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const soma = candidaturas.reduce((s, c) => s + n(votos[c.id] ?? ""), 0) + n(brancos) + n(nulos)
  return (
    <div className="grid gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid w-28 gap-1">
          <Label className="text-xs" htmlFor={`ced-${urnaId}`}>
            Cédulas na urna
          </Label>
          <Input id={`ced-${urnaId}`} inputMode="numeric" value={cedulas} onChange={(e) => setCedulas(e.target.value.replace(/\D/g, ""))} className="tabular-nums" />
        </div>
        {candidaturas.map((c) => (
          <div key={c.id} className="grid w-36 gap-1">
            <Label className="text-xs" htmlFor={`v-${urnaId}-${c.id}`}>
              {c.rotulo}
            </Label>
            <Input
              id={`v-${urnaId}-${c.id}`}
              inputMode="numeric"
              value={votos[c.id] ?? ""}
              onChange={(e) => setVotos((x) => ({ ...x, [c.id]: e.target.value.replace(/\D/g, "") }))}
              className="tabular-nums"
            />
          </div>
        ))}
        <div className="grid w-24 gap-1">
          <Label className="text-xs" htmlFor={`br-${urnaId}`}>
            Brancos
          </Label>
          <Input id={`br-${urnaId}`} inputMode="numeric" value={brancos} onChange={(e) => setBrancos(e.target.value.replace(/\D/g, ""))} className="tabular-nums" />
        </div>
        <div className="grid w-24 gap-1">
          <Label className="text-xs" htmlFor={`nu-${urnaId}`}>
            Nulos
          </Label>
          <Input id={`nu-${urnaId}`} inputMode="numeric" value={nulos} onChange={(e) => setNulos(e.target.value.replace(/\D/g, ""))} className="tabular-nums" />
        </div>
      </div>
      <p className={`text-xs ${soma === n(cedulas) ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400"}`}>
        Soma: {soma} de {n(cedulas)} cédula(s){votantes ? ` · ${votantes} pessoa(s) votaram nesta urna` : ""}.
      </p>
      <Textarea value={ocorrencias} onChange={(e) => setOcorrencias(e.target.value)} placeholder="Ocorrências da urna: impugnação de voto, cédula rasurada, fiscais presentes e o que apontaram…" rows={2} aria-label="Ocorrências da urna" />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={pendente || cedulas === "" || candidaturas.some((c) => (votos[c.id] ?? "") === "")}
          onClick={() =>
            iniciar(async () =>
              setMsg(
                await apurarUrnaAction(congressoId, eleicaoId, urnaId, {
                  cedulas: n(cedulas),
                  brancos: n(brancos),
                  nulos: n(nulos),
                  votos: Object.fromEntries(candidaturas.map((c) => [c.id, n(votos[c.id] ?? "")])),
                  ocorrencias: ocorrencias || null,
                })
              )
            )
          }
        >
          {pendente && <Loader2 className="animate-spin" />}
          Gravar a apuração da urna
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

// ── Resultado ───────────────────────────────────────────────────────────────

export function ApurarEleicao({
  congressoId,
  eleicaoId,
  porUrna,
  candidaturas,
  apurada,
  podeAclamar,
}: {
  congressoId: string
  eleicaoId: string
  porUrna: boolean
  candidaturas: { id: string; rotulo: string }[]
  apurada: boolean
  podeAclamar: boolean
}) {
  const [votos, setVotos] = useState<Record<string, string>>({})
  const [brancos, setBrancos] = useState("0")
  const [nulos, setNulos] = useState("0")
  const [obs, setObs] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  if (apurada)
    return (
      <div className="grid justify-items-start gap-1">
        <Button
          size="sm"
          variant="outline"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar("Desfazer a apuração da eleição? Os eleitos são apagados; os votos das urnas continuam."))) return
            iniciar(async () => setMsg(await desfazerApuracaoBAction(congressoId, eleicaoId)))
          }}
        >
          Desfazer a apuração
        </Button>
        <Aviso r={msg} />
      </div>
    )
  return (
    <div className="grid gap-3">
      {podeAclamar && (
        <div className="grid gap-2 rounded-md border p-3">
          <p className="text-sm font-medium">Chapa única: aclamação</p>
          <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Autorização da plenária (ex.: aprovada por contraste às 15h10)" aria-label="Autorização da plenária" />
          <Button size="sm" variant="outline" className="justify-self-start" disabled={pendente || obs.trim().length < 5} onClick={() => iniciar(async () => setMsg(await aclamarChapaAction(congressoId, eleicaoId, obs)))}>
            Aclamar a chapa
          </Button>
        </div>
      )}
      {!porUrna && (
        <div className="flex flex-wrap items-end gap-3">
          {candidaturas.map((c) => (
            <div key={c.id} className="grid w-36 gap-1">
              <Label className="text-xs" htmlFor={`ve-${c.id}`}>
                {c.rotulo}
              </Label>
              <Input id={`ve-${c.id}`} inputMode="numeric" value={votos[c.id] ?? ""} onChange={(e) => setVotos((x) => ({ ...x, [c.id]: e.target.value.replace(/\D/g, "") }))} className="tabular-nums" />
            </div>
          ))}
          <div className="grid w-24 gap-1">
            <Label className="text-xs" htmlFor="ve-brancos">
              Brancos
            </Label>
            <Input id="ve-brancos" inputMode="numeric" value={brancos} onChange={(e) => setBrancos(e.target.value.replace(/\D/g, ""))} />
          </div>
          <div className="grid w-24 gap-1">
            <Label className="text-xs" htmlFor="ve-nulos">
              Abstenções/nulos
            </Label>
            <Input id="ve-nulos" inputMode="numeric" value={nulos} onChange={(e) => setNulos(e.target.value.replace(/\D/g, ""))} />
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={pendente || (!porUrna && candidaturas.some((c) => (votos[c.id] ?? "") === ""))}
          onClick={() =>
            iniciar(async () =>
              setMsg(
                await apurarEleicaoBAction(
                  congressoId,
                  eleicaoId,
                  porUrna ? null : { votos: Object.fromEntries(candidaturas.map((c) => [c.id, n(votos[c.id] ?? "")])), brancos: n(brancos), nulos: n(nulos) }
                )
              )
            )
          }
        >
          {pendente && <Loader2 className="animate-spin" />}
          {porUrna ? "Apurar a eleição (soma das urnas)" : "Apurar"}
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

// ── Mesa da urna ────────────────────────────────────────────────────────────

type PessoaNaUrna = { id: string; nome: string; base: string | null; papel: string | null; pode: boolean; motivo?: string; votouEm: string | null }

export function MesaDaUrna({
  congressoId,
  eleicaoId,
  urnaId,
  aberta,
  situacao,
  ultimos,
}: {
  congressoId: string
  eleicaoId: string
  urnaId: string
  aberta: boolean
  /** Situação da urna, para dizer o que fazer quando ela não está aberta. */
  situacao?: string
  ultimos: { id: string; nome: string; quando: string }[]
}) {
  const [termo, setTermo] = useState("")
  const [achados, setAchados] = useState<PessoaNaUrna[]>([])
  const [aviso, setAviso] = useState<string | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const campo = useRef<HTMLInputElement>(null)
  // Cada busca leva um número: resposta atrasada de um termo anterior é descartada,
  // para o mesário nunca registrar quem não procurou.
  const busca = useRef(0)
  useEffect(() => {
    const t = termo.trim()
    if (t.length < 3) return
    const n = busca.current
    const id = setTimeout(async () => {
      const r = await buscarNaUrnaAction(congressoId, eleicaoId, urnaId, t)
      if (n !== busca.current) return
      setAchados(r.pessoas)
      setAviso(r.aviso ?? null)
      setBuscando(false)
    }, 250)
    return () => clearTimeout(id)
  }, [termo, congressoId, eleicaoId, urnaId])
  // Trocar o termo apaga a lista na hora: o botão "Registrar voto" de quem foi
  // achado antes não pode ficar na tela enquanto se digita outro nome.
  const mudarTermo = (v: string) => {
    busca.current += 1
    setTermo(v)
    setAchados([])
    setAviso(null)
    setBuscando(v.trim().length >= 3)
  }
  const limpar = () => {
    mudarTermo("")
    campo.current?.focus()
  }
  return (
    <div className="grid gap-4">
      {!aberta && (
        <p className="text-destructive text-sm">
          {situacao === "apurada"
            ? "A urna já foi apurada: não recebe mais votos."
            : situacao === "encerrada"
              ? "A urna está encerrada: use Reabrir, acima, para voltar a registrar votos."
              : "A urna não está aberta: use Abrir a urna, acima, para registrar votos."}
        </p>
      )}
      <div className="relative">
        <Search className="text-muted-foreground absolute top-3 left-3 size-5" />
        <Input
          ref={campo}
          autoFocus
          value={termo}
          onChange={(e) => mudarTermo(e.target.value)}
          placeholder="Nome, CPF ou leia o QR do crachá"
          aria-label="Buscar votante"
          className="h-12 pl-10 text-lg"
        />
      </div>
      {aviso && <p className="text-destructive text-sm">{aviso}</p>}
      {buscando && <p className="text-muted-foreground text-sm">Buscando…</p>}
      {!buscando && termo.trim().length >= 3 && achados.length === 0 && !aviso && <p className="text-muted-foreground text-sm">Ninguém encontrado.</p>}
      <ul className="grid gap-2">
        {achados.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{p.nome}</div>
              <div className="text-muted-foreground text-xs">{[p.papel, p.base].filter(Boolean).join(" · ")}</div>
              {!p.pode && <div className="text-destructive text-sm">{p.motivo}</div>}
            </div>
            {p.pode && (
              <Button
                size="lg"
                disabled={pendente}
                onClick={() =>
                  iniciar(async () => {
                    const r = await registrarVotanteAction(congressoId, eleicaoId, urnaId, p.id)
                    setMsg(r)
                    if (!r.erro) limpar()
                  })
                }
              >
                <Check />
                Registrar voto
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Aviso r={msg} />
      {ultimos.length > 0 && (
        <div className="grid gap-1">
          <p className="text-sm font-medium">Últimos registrados nesta urna</p>
          <ul className="grid gap-1 text-sm">
            {ultimos.map((u) => (
              <li key={u.id} className="flex items-center gap-2">
                <span className="text-muted-foreground tabular-nums">{new Date(u.quando).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}</span>
                <span className="flex-1">{u.nome}</span>
                {aberta && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Desfazer o registro de ${u.nome}`}
                    disabled={pendente}
                    onClick={async () => {
                      if (!(await confirmar(`Desfazer o registro de ${u.nome}? Use só se foi engano (a pessoa não recebeu a cédula).`))) return
                      iniciar(async () => setMsg(await desfazerVotanteAction(congressoId, eleicaoId, urnaId, u.id)))
                    }}
                  >
                    <Undo2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// ── Modo "participa" ────────────────────────────────────────────────────────

export function NovasTeses({ congressoId }: { congressoId: string }) {
  const [texto, setTexto] = useState("")
  const [eixo, setEixo] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-2">
      <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} placeholder="Cole as teses que a delegação leva: uma por parágrafo." aria-label="Teses a levar" />
      <div className="flex flex-wrap items-center gap-2">
        <Input value={eixo} onChange={(e) => setEixo(e.target.value)} placeholder="Eixo ou tema (opcional)" aria-label="Eixo das teses" className="h-8 w-56" />
        <Button
          size="sm"
          disabled={pendente || texto.trim().length < 3}
          onClick={() =>
            iniciar(async () => {
              const r = await adicionarTesesAction(congressoId, texto, eixo || null)
              setMsg(r)
              if (!r.erro) setTexto("")
            })
          }
        >
          <Plus />
          Incluir teses
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

export function ResultadoDaTese({ congressoId, id, resultado, observacao }: { congressoId: string; id: string; resultado: ResultadoTese; observacao: string | null }) {
  const [r, setR] = useState<ResultadoTese>(resultado)
  const [obs, setObs] = useState(observacao ?? "")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="flex flex-wrap items-center gap-1">
      <SelectNativo value={r} aria-label="Resultado da tese" className="h-8 w-auto text-xs" onChange={(e) => setR(e.target.value as ResultadoTese)}>
        {Object.entries(ROTULO_TESE).map(([k, t]) => (
          <option key={k} value={k}>
            {t}
          </option>
        ))}
      </SelectNativo>
      <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação" aria-label="Observação do resultado" className="h-8 w-48 text-xs" />
      <Button size="sm" variant="outline" disabled={pendente || (r === resultado && obs === (observacao ?? ""))} onClick={() => iniciar(async () => setMsg(await resultadoTeseAction(congressoId, id, r, obs || null)))}>
        Gravar
      </Button>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Excluir a tese"
        disabled={pendente}
        onClick={async () => {
          if (!(await confirmar("Excluir esta tese?"))) return
          iniciar(async () => setMsg(await excluirTeseAction(congressoId, id)))
        }}
      >
        <Trash2 />
      </Button>
      <Aviso r={msg} />
    </div>
  )
}

export function SinteseDoRelato({ congressoId, texto }: { congressoId: string; texto: string | null }) {
  const [t, setT] = useState(texto ?? "")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-2">
      <Textarea value={t} onChange={(e) => setT(e.target.value)} rows={6} placeholder="O que foi o evento, o que a delegação conseguiu, o que foi aprovado e o que fazer daqui para a frente." aria-label="Síntese do relato" />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={pendente || t === (texto ?? "")} onClick={() => iniciar(async () => setMsg(await salvarSinteseAction(congressoId, t)))}>
          Gravar a síntese
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

/** No link pessoal: o delegado escreve o relato da participação. */
export function RelatoNoLink({ token, texto, enviadoEm }: { token: string; texto: string | null; enviadoEm: string | null }) {
  const [t, setT] = useState(texto ?? "")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-2">
      <p className="text-muted-foreground text-sm">Conte como foi: o que foi debatido, o que foi aprovado, como foram as teses que a delegação levou e o que você recomenda.</p>
      <Textarea value={t} onChange={(e) => setT(e.target.value)} rows={8} aria-label="Seu relato" />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={pendente || t.trim().length < 20 || t === (texto ?? "")} onClick={() => iniciar(async () => setMsg(await enviarRelatoAction(token, t)))}>
          {texto ? "Atualizar o relato" : "Enviar o relato"}
        </Button>
        {enviadoEm && !msg && (
          <span className="text-muted-foreground text-xs">Enviado em {new Date(enviadoEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.</span>
        )}
        <Aviso r={msg} />
      </div>
    </div>
  )
}
