"use client"

import { useState, useTransition } from "react"
import { Copy, Link2, Loader2, Plus, X } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"

import {
  assinarIndicacaoAction,
  buscarEtapaAnteriorAction,
  cancelarCriancaAction,
  gerarLinkEntidadeAction,
  indicarAction,
  inscreverCriancaAction,
  registrarPagamentoAction,
  retirarIndicadoAction,
  situacaoCriancaAction,
} from "./entidades-actions"

type Resp = { erro?: string; ok?: string }

function Aviso({ r }: { r: Resp | null }) {
  if (!r) return null
  return (
    <p role="status" className={`text-sm ${r.erro ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
      {r.erro ?? r.ok}
    </p>
  )
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

// ── Painel ──────────────────────────────────────────────────────────────────

export function LinkDaEntidade({ congressoId, unidadeId, geradoEm }: { congressoId: string; unidadeId: string; geradoEm: string | null }) {
  const [link, setLink] = useState<string | null>(null)
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-1">
      <Button
        size="sm"
        variant="outline"
        disabled={pendente}
        onClick={async () => {
          if (geradoEm && !(await confirmar("Gerar um link novo? O link enviado antes deixa de funcionar."))) return
          iniciar(async () => {
            const r = await gerarLinkEntidadeAction(congressoId, unidadeId)
            setMsg(r)
            if (r.link) setLink(r.link)
          })
        }}
      >
        <Link2 />
        {geradoEm ? "Gerar link novo" : "Gerar link da entidade"}
      </Button>
      {link && (
        <div className="flex items-center gap-1">
          <code className="bg-muted max-w-72 truncate rounded px-2 py-1 text-xs">{link}</code>
          <Button size="sm" variant="ghost" aria-label="Copiar o link" onClick={() => navigator.clipboard.writeText(link)}>
            <Copy />
          </Button>
        </div>
      )}
      {msg?.erro && <Aviso r={msg} />}
    </div>
  )
}

export function PagamentoTaxa({ congressoId, unidadeId, devido, pagoEm, pago }: { congressoId: string; unidadeId: string; devido: number; pagoEm: string | null; pago: number | null }) {
  const [data, setData] = useState(pagoEm ?? new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }))
  const [valor, setValor] = useState(String(pago ?? devido).replace(".", ","))
  const [obs, setObs] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  if (pagoEm)
    return (
      <div className="grid justify-items-start gap-1">
        <Button
          size="sm"
          variant="ghost"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar("Desfazer o pagamento da taxa? A taxa da entidade volta a Pendente; a data e o valor registrados se perdem."))) return
            iniciar(async () => setMsg(await registrarPagamentoAction(congressoId, unidadeId, { data: null, valor: null, obs: null })))
          }}
        >
          Desfazer pagamento
        </Button>
        <Aviso r={msg} />
      </div>
    )
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Input type="date" value={data} onChange={(e) => setData(e.target.value)} aria-label="Data do pagamento" className="h-8 w-36" />
      <Input value={valor} onChange={(e) => setValor(e.target.value)} aria-label="Valor pago" className="h-8 w-24" inputMode="decimal" />
      <Input value={obs} onChange={(e) => setObs(e.target.value)} aria-label="Observação do pagamento" placeholder="Obs." className="h-8 w-32" />
      <Button
        size="sm"
        disabled={pendente || !data}
        onClick={() => iniciar(async () => setMsg(await registrarPagamentoAction(congressoId, unidadeId, { data, valor: Number(valor.replace(/\./g, "").replace(",", ".")) || 0, obs })))}
      >
        Registrar pagamento
      </Button>
      <Aviso r={msg} />
    </div>
  )
}

export function BuscarEtapaAnterior({ congressoId, nome }: { congressoId: string; nome: string }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-1">
      <Button variant="outline" disabled={pendente} onClick={() => iniciar(async () => setMsg(await buscarEtapaAnteriorAction(congressoId)))}>
        {pendente && <Loader2 className="animate-spin" />}
        Buscar do {nome}
      </Button>
      <Aviso r={msg} />
    </div>
  )
}

export function SituacaoCrianca({ congressoId, id, situacao }: { congressoId: string; id: string; situacao: string }) {
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<Resp | null>(null)
  return (
    <div className="flex items-center gap-1">
      <SelectNativo
        value={situacao}
        aria-label="Situação na creche"
        className="h-8 w-auto text-xs"
        disabled={pendente}
        onChange={(e) => iniciar(async () => setMsg(await situacaoCriancaAction(congressoId, id, e.target.value as "confirmada" | "inscrita" | "lista_espera")))}
      >
        <option value="inscrita">Inscrita</option>
        <option value="confirmada">Confirmada</option>
        <option value="lista_espera">Lista de espera</option>
      </SelectNativo>
      {msg?.erro && <Aviso r={msg} />}
    </div>
  )
}

// ── Link da entidade ────────────────────────────────────────────────────────

export type PortalEntidade = {
  token: string
  entidade: string
  vagas: number | null
  explicacao: string
  indicados: { id: string; nome: string; cpf: string | null; papel: string; situacao: string; credenciado: boolean }[]
  papeis: { id: string; nome: string }[]
  problemas: string[]
  documento: string
  assinatura: "nao_exigida" | "pendente" | "valida" | "desatualizada"
  assinadaEm: string | null
  representante: string | null
  textoAssinavel: string
  taxa: { devido: number; situacao: string } | null
}

export function PortalDaEntidade({ p }: { p: PortalEntidade }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const [nome, setNome] = useState("")
  const [cpf, setCpf] = useState("")
  const [email, setEmail] = useState("")
  const [telefone, setTelefone] = useState("")
  const [genero, setGenero] = useState("")
  const [papel, setPapel] = useState(p.papeis[0]?.id ?? "")
  const [rep, setRep] = useState({ nome: "", cpf: "", cargo: "", aceite: false })
  const fazer = (fn: () => Promise<Resp>, depois?: () => void) =>
    iniciar(async () => {
      const r = await fn()
      setMsg(r)
      if (!r.erro) depois?.()
    })

  return (
    <div className="grid gap-5">
      <section className="grid gap-2 rounded-lg border p-4">
        <h2 className="font-semibold">
          Delegação indicada · {p.indicados.length}
          {p.vagas !== null ? <span className="text-muted-foreground font-normal"> · {p.vagas} vaga(s) de delegado</span> : null}
        </h2>
        {p.explicacao && <p className="text-muted-foreground text-xs">{p.explicacao}</p>}
        {p.indicados.length === 0 ? (
          <p className="text-muted-foreground text-sm">Ninguém indicado ainda.</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {p.indicados.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">
                  {i.nome} <span className="text-muted-foreground">· {i.papel}</span>
                  {i.cpf && <span className="text-muted-foreground text-xs"> · CPF final {i.cpf.slice(-4)}</span>}
                </span>
                <Badge variant={i.credenciado ? "success" : i.situacao === "confirmado" ? "secondary" : "outline"}>
                  {i.credenciado ? "Credenciada(o)" : i.situacao === "confirmado" ? "Confirmada(o)" : "Aguardando"}
                </Badge>
                {!i.credenciado && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Retirar ${i.nome}`}
                    disabled={pendente}
                    onClick={async () => {
                      if (!(await confirmar(`Retirar ${i.nome} da indicação?`))) return
                      fazer(() => retirarIndicadoAction(p.token, i.id))
                    }}
                  >
                    <X />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {p.problemas.map((x) => (
          <p key={x} className="text-destructive text-sm">
            {x}
          </p>
        ))}
      </section>

      <section className="grid gap-2 rounded-lg border p-4">
        <h2 className="font-semibold">Indicar uma pessoa</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="grid gap-1 sm:col-span-2">
            <Label htmlFor="ind-nome">Nome completo</Label>
            <Input id="ind-nome" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ind-cpf">CPF</Label>
            <Input id="ind-cpf" value={cpf} onChange={(e) => setCpf(e.target.value)} inputMode="numeric" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ind-papel">Participa como</Label>
            <SelectNativo id="ind-papel" value={papel} onChange={(e) => setPapel(e.target.value)}>
              {p.papeis.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                </option>
              ))}
            </SelectNativo>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ind-email">E-mail</Label>
            <Input id="ind-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ind-tel">Telefone</Label>
            <Input id="ind-tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="ind-genero">Gênero</Label>
            <SelectNativo id="ind-genero" value={genero} onChange={(e) => setGenero(e.target.value)}>
              <option value="">Prefiro não informar</option>
              <option value="feminino">Feminino</option>
              <option value="masculino">Masculino</option>
              <option value="outro">Outro</option>
            </SelectNativo>
          </div>
        </div>
        <Button
          className="justify-self-start"
          disabled={pendente || nome.trim().length < 3 || !papel}
          onClick={() =>
            fazer(
              () => indicarAction(p.token, { nome, cpf: cpf || null, email: email || null, telefone: telefone || null, genero: genero || null, papelId: papel }),
              () => {
                setNome("")
                setCpf("")
                setEmail("")
                setTelefone("")
              }
            )
          }
        >
          <Plus />
          Indicar
        </Button>
      </section>

      {(p.documento === "ficha_assinada" || p.assinatura !== "nao_exigida") && (
        <section className="grid gap-3 rounded-lg border p-4">
          <h2 className="font-semibold">Assinatura do representante legal</h2>
          {p.assinatura === "valida" ? (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">
              Assinada por {p.representante}
              {p.assinadaEm ? ` em ${new Date(p.assinadaEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : ""}.
            </p>
          ) : p.assinatura === "desatualizada" ? (
            <p className="text-destructive text-sm">A lista mudou depois da assinatura: o representante precisa assinar de novo.</p>
          ) : (
            <p className="text-sm">A indicação só vale depois da assinatura do representante legal da entidade.</p>
          )}
          {p.assinatura !== "valida" && (
            <>
              <pre className="bg-muted/50 rounded-md p-3 text-xs whitespace-pre-wrap">{p.textoAssinavel}</pre>
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="grid gap-1">
                  <Label htmlFor="rep-nome">Nome do representante</Label>
                  <Input id="rep-nome" value={rep.nome} onChange={(e) => setRep({ ...rep, nome: e.target.value })} />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="rep-cpf">CPF</Label>
                  <Input id="rep-cpf" value={rep.cpf} onChange={(e) => setRep({ ...rep, cpf: e.target.value })} inputMode="numeric" />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="rep-cargo">Cargo na entidade</Label>
                  <Input id="rep-cargo" value={rep.cargo} onChange={(e) => setRep({ ...rep, cargo: e.target.value })} placeholder="Ex.: Presidente" />
                </div>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={rep.aceite} onCheckedChange={(v) => setRep({ ...rep, aceite: v === true })} />
                Declaro que represento legalmente {p.entidade} e indico a delegação acima. Assino eletronicamente; ficam registrados o texto, a data, o IP e o navegador.
              </label>
              <Button
                className="justify-self-start"
                disabled={pendente || !rep.aceite || !p.indicados.length}
                onClick={() => fazer(() => assinarIndicacaoAction(p.token, rep))}
              >
                Assinar a indicação
              </Button>
            </>
          )}
          {p.assinatura === "valida" && (
            <a href={`/congresso/entidade/${p.token}/ficha`} target="_blank" className="text-primary text-sm underline underline-offset-4">
              Baixar a ficha da indicação (PDF)
            </a>
          )}
        </section>
      )}

      {p.taxa && (
        <section className="grid gap-1 rounded-lg border p-4 text-sm">
          <h2 className="font-semibold">Taxa da entidade</h2>
          <p>
            Valor: <strong>{brl(p.taxa.devido)}</strong> · {p.taxa.situacao}
          </p>
          <p className="text-muted-foreground text-xs">O pagamento é registrado pela comissão organizadora.</p>
        </section>
      )}
      <Aviso r={msg} />
    </div>
  )
}

// ── Link pessoal: creche ────────────────────────────────────────────────────

export function CrecheNoLink({
  token,
  criancas,
  minima,
  maxima,
}: {
  token: string
  criancas: { id: string; nome: string; idade: number; situacao: string }[]
  minima: number
  maxima: number
}) {
  const [aberto, setAberto] = useState(false)
  const [d, setD] = useState({ nome: "", nascimento: "", cuidados: "", autorizados: "" })
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-2 text-sm">
      <p className="text-muted-foreground text-xs">
        Para crianças de {minima} a {maxima} anos. Informe alergias, medicação ou cuidados especiais: ficam só com a equipe da creche.
      </p>
      {criancas.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1">
            {c.nome} · {c.idade} ano(s)
          </span>
          <Badge variant={c.situacao === "confirmada" ? "success" : "outline"}>{c.situacao === "lista_espera" ? "Lista de espera" : c.situacao === "confirmada" ? "Confirmada" : "Inscrita"}</Badge>
          <Button size="sm" variant="ghost" aria-label={`Cancelar ${c.nome}`} disabled={pendente}
            onClick={async () => {
              if (!(await confirmar(`Cancelar a inscrição de ${c.nome} na creche? Para voltar, é preciso inscrever de novo, e a vaga pode já ter sido ocupada.`))) return
              iniciar(async () => setMsg(await cancelarCriancaAction(token, c.id)))
            }}
          >
            <X />
          </Button>
        </div>
      ))}
      {aberto ? (
        <div className="grid gap-2 rounded-md border p-3">
          <div className="grid gap-1">
            <Label htmlFor="cr-nome">Nome da criança</Label>
            <Input id="cr-nome" value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cr-nasc">Data de nascimento</Label>
            <Input id="cr-nasc" type="date" value={d.nascimento} onChange={(e) => setD({ ...d, nascimento: e.target.value })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cr-cuidados">Cuidados (alergia, medicação, necessidade especial)</Label>
            <Textarea id="cr-cuidados" rows={2} value={d.cuidados} onChange={(e) => setD({ ...d, cuidados: e.target.value })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="cr-aut">Quem mais pode buscar</Label>
            <Input id="cr-aut" value={d.autorizados} onChange={(e) => setD({ ...d, autorizados: e.target.value })} />
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={pendente || d.nome.trim().length < 2 || !d.nascimento}
              onClick={() =>
                iniciar(async () => {
                  const r = await inscreverCriancaAction(token, { ...d, cuidados: d.cuidados || null, autorizados: d.autorizados || null })
                  setMsg(r)
                  if (!r.erro) {
                    setD({ nome: "", nascimento: "", cuidados: "", autorizados: "" })
                    setAberto(false)
                  }
                })
              }
            >
              Inscrever
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAberto(false)}>
              Voltar
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" className="justify-self-start" onClick={() => setAberto(true)}>
          <Plus />
          Inscrever criança
        </Button>
      )}
      <Aviso r={msg} />
    </div>
  )
}
