"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { Gavel, Plus, Search, Trash2, Undo2, UserRoundX } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { PEDIDOS_DO_TIPO, pedidoPadrao, ROTULO_PEDIDO, ROTULO_TIPO_CASO, type PedidoCaso, type TipoCaso } from "@/lib/congressos/poderes"

import {
  abrirCasoAction,
  abrirCasoPeloLinkAction,
  adicionarMembroAction,
  buscarParaImpugnarAction,
  buscarParticipanteAction,
  criarMesaAction,
  decidirMesaAction,
  decidirRecursoPlenariaAction,
  desfazerDecisaoAction,
  desfazerDecisaoMesaAction,
  excluirMesaAction,
  julgarCasoAction,
  recorrerAPlenariaAction,
  registrarLeituraAction,
  removerMembroAction,
  retirarCasoAction,
  salvarComissaoAction,
  substituirMembroAction,
  type PessoaBuscada,
} from "./poderes-actions"

/**
 * Depois de muitas ações a página recarrega e o próprio botão some (o caso muda de lista, a pessoa sai da mesa):
 * no sucesso o aviso vai num toast, que sobrevive; o erro fica ao lado do botão.
 */
function avisar(r: { erro?: string; ok?: string }, setMsg: (r: { erro?: string; ok?: string } | null) => void, padrao = "Feito.") {
  if (r.erro) setMsg(r)
  else toast.success(r.ok ?? padrao)
}

type Resp = { erro?: string; ok?: string }

function Aviso({ r }: { r: Resp | null }) {
  if (!r) return null
  return (
    <div role="status" className={`text-sm ${r.erro ? "text-destructive" : "text-success-fg"}`}>
      {r.erro ?? r.ok}
    </div>
  )
}

const inteiro = (v: string): number | null => (v.trim() === "" ? null : Number(v.replace(/\D/g, "") || 0))

/**
 * Busca com debounce. Trocar o termo apaga a lista na hora e descarta a
 * resposta atrasada (lição da mesa da urna: nunca escolher quem não se buscou).
 */
function useBusca<T>(buscar: (termo: string) => Promise<T[]>) {
  const [termo, setTermo] = useState("")
  const [achados, setAchados] = useState<T[]>([])
  const [buscando, setBuscando] = useState(false)
  const seq = useRef(0)
  useEffect(() => {
    const t = termo.trim()
    if (t.length < 3) return
    const n = seq.current
    const id = setTimeout(async () => {
      const r = await buscar(t)
      if (n !== seq.current) return
      setAchados(r)
      setBuscando(false)
    }, 250)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termo])
  const mudar = (v: string) => {
    seq.current += 1
    setTermo(v)
    setAchados([])
    setBuscando(v.trim().length >= 3)
  }
  return { termo, achados, buscando, mudar }
}

function EscolherPessoa({
  congressoId,
  rotulo,
  id,
  escolhida,
  onEscolher,
}: {
  congressoId: string
  rotulo: string
  id: string
  escolhida: PessoaBuscada | null
  onEscolher: (p: PessoaBuscada | null) => void
}) {
  const b = useBusca((t) => buscarParticipanteAction(congressoId, t))
  if (escolhida) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm">
        <span className="font-medium">{escolhida.nome}</span>
        <span className="text-muted-foreground">{[escolhida.papel, escolhida.base, escolhida.credenciado ? "credenciada" : null].filter(Boolean).join(" · ")}</span>
        <Button type="button" size="sm" variant="ghost" onClick={() => onEscolher(null)}>
          Trocar
        </Button>
      </div>
    )
  }
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <div className="relative">
        <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
        <Input id={id} value={b.termo} onChange={(e) => b.mudar(e.target.value)} placeholder="Nome ou CPF" className="pl-8" autoComplete="off" />
      </div>
      {b.buscando && <p className="text-muted-foreground text-xs">Buscando…</p>}
      {!b.buscando && b.termo.trim().length >= 3 && !b.achados.length && <p className="text-muted-foreground text-xs">Ninguém encontrado.</p>}
      {b.achados.length > 0 && (
        <ul className="grid gap-1">
          {b.achados.map((p) => (
            <li key={p.id}>
              {/* eslint-disable-next-line no-restricted-syntax -- opção da lista de resultados da busca: não parece botão */}
              <button type="button" className="hover:bg-muted w-full rounded-md border px-2 py-1.5 text-left text-sm" onClick={() => onEscolher(p)}>
                <span className="font-medium">{p.nome}</span>{" "}
                <span className="text-muted-foreground">{[p.papel, p.base, p.situacao === "confirmado" ? null : p.situacao.replace("_", " ")].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── Casos da comissão ───────────────────────────────────────────────────────

export function NovoCaso({ congressoId, papeis }: { congressoId: string; papeis: { id: string; nome: string }[] }) {
  const [aberto, setAberto] = useState(false)
  const [tipo, setTipo] = useState<TipoCaso>("impugnacao")
  const [pessoa, setPessoa] = useState<PessoaBuscada | null>(null)
  const [pedido, setPedido] = useState<PedidoCaso>("descredenciar")
  const [papel, setPapel] = useState("")
  const [autor, setAutor] = useState("")
  const [motivo, setMotivo] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const sugerir = (t: TipoCaso, p: PessoaBuscada | null) => {
    if (p) setPedido(pedidoPadrao(t, { situacao: p.situacao, credenciado: p.credenciado, papelId: null }))
    else setPedido(PEDIDOS_DO_TIPO[t][0])
  }
  if (!aberto)
    return (
      <Button onClick={() => setAberto(true)}>
        <Plus />
        Registrar caso
      </Button>
    )
  return (
    <div className="grid gap-3 rounded-lg border p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="caso-tipo">Tipo</Label>
          <SelectNativo
            id="caso-tipo"
            value={tipo}
            onChange={(e) => {
              const t = e.target.value as TipoCaso
              setTipo(t)
              sugerir(t, pessoa)
            }}
          >
            {(Object.keys(ROTULO_TIPO_CASO) as TipoCaso[]).map((t) => (
              <option key={t} value={t}>
                {ROTULO_TIPO_CASO[t]}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="caso-pedido">O que se pede</Label>
          <SelectNativo id="caso-pedido" value={pedido} onChange={(e) => setPedido(e.target.value as PedidoCaso)}>
            {PEDIDOS_DO_TIPO[tipo].map((p) => (
              <option key={p} value={p}>
                {ROTULO_PEDIDO[p]}
              </option>
            ))}
          </SelectNativo>
        </div>
      </div>
      <EscolherPessoa
        congressoId={congressoId}
        id="caso-pessoa"
        rotulo={tipo === "impugnacao" ? "Quem tem a credencial impugnada" : "Quem recorre ou pede a exceção"}
        escolhida={pessoa}
        onEscolher={(p) => {
          setPessoa(p)
          sugerir(tipo, p)
        }}
      />
      {pedido === "trocar_papel" && (
        <div className="grid gap-1.5">
          <Label htmlFor="caso-papel">Papel pedido</Label>
          <SelectNativo id="caso-papel" value={papel} onChange={(e) => setPapel(e.target.value)}>
            <option value="">Escolha</option>
            {papeis.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="caso-autor">Quem apresenta</Label>
        <Input id="caso-autor" value={autor} onChange={(e) => setAutor(e.target.value)} placeholder="Pessoa, delegação ou chapa (opcional)" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="caso-motivo">Motivo</Label>
        <Textarea id="caso-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} placeholder="O que aconteceu, o que diz o regimento e o que se pede." />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={pendente || !pessoa}
          onClick={() =>
            iniciar(async () => {
              if (!pessoa) return
              const r = await abrirCasoAction(congressoId, { tipo, participanteId: pessoa.id, pedido, papelPedidoId: papel || null, motivo, autorNome: autor || null })
              setMsg(r)
              if (!r.erro) {
                setPessoa(null)
                setMotivo("")
                setAutor("")
                setAberto(false)
              }
            })
          }
        >
          Registrar o caso
        </Button>
        <Button variant="ghost" onClick={() => setAberto(false)}>
          Cancelar
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

export function JulgarCaso({ congressoId, id, pedido }: { congressoId: string; id: string; pedido: string }) {
  const [texto, setTexto] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  // O confirmar() vem antes da transição: dentro dela, o diálogo só apareceria quando ela terminasse.
  const julgar = async (decisao: "deferido" | "indeferido") => {
    if (decisao === "deferido" && !(await confirmar(`Deferir? Efeito: ${pedido}.`))) return
    iniciar(async () => {
      const r = await julgarCasoAction(congressoId, id, decisao, texto)
      // Julgado, o caso sai da lista de pendentes (e este componente com ele): o aviso vai num toast.
      avisar(r, setMsg, "Decisão registrada.")
      if (!r.erro) setTexto("")
    })
  }
  return (
    <div className="grid gap-2">
      <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} placeholder="Fundamentação da decisão" aria-label="Fundamentação da decisão" />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={pendente} onClick={() => julgar("deferido")}>
          <Gavel />
          Deferir
        </Button>
        <Button size="sm" variant="outline" disabled={pendente} onClick={() => julgar("indeferido")}>
          Indeferir
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

export function AcoesCaso({
  congressoId,
  id,
  aberto,
  julgado,
  cabeRecurso,
  gestor,
}: {
  congressoId: string
  id: string
  aberto: boolean
  julgado: boolean
  cabeRecurso: boolean
  gestor: boolean
}) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="flex flex-wrap items-center gap-2">
      {aberto && (
        <Button
          size="sm"
          variant="ghost"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar("Retirar o caso? Use quando quem apresentou desistir."))) return
            iniciar(async () => avisar(await retirarCasoAction(congressoId, id), setMsg))
          }}
        >
          Retirar
        </Button>
      )}
      {gestor && julgado && cabeRecurso && (
        <Button size="sm" variant="outline" disabled={pendente} onClick={() => iniciar(async () => avisar(await recorrerAPlenariaAction(congressoId, id), setMsg))}>
          Recurso à plenária
        </Button>
      )}
      {gestor && julgado && (
        <Button
          size="sm"
          variant="ghost"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar("Desfazer a decisão? O que ela mudou na pessoa volta ao que era (se ela já foi credenciada com base na decisão, a credencial cai; se a decisão tirou a credencial, a pessoa credencia de novo na mesa), e o caso volta a aguardar julgamento."))) return
            iniciar(async () => avisar(await desfazerDecisaoAction(congressoId, id), setMsg))
          }}
        >
          <Undo2 />
          Desfazer a decisão
        </Button>
      )}
      <Aviso r={msg} />
    </div>
  )
}

export function RecursoNaPlenaria({ congressoId, id }: { congressoId: string; id: string }) {
  const [manter, setManter] = useState("")
  const [reformar, setReformar] = useState("")
  const [abst, setAbst] = useState("")
  const [obs, setObs] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-2 rounded-lg border border-dashed p-3">
      <p className="text-sm font-medium">Votação do recurso na plenária</p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <Label htmlFor={`rp-m-${id}`} className="text-xs">
            Manter a decisão
          </Label>
          <Input id={`rp-m-${id}`} inputMode="numeric" value={manter} onChange={(e) => setManter(e.target.value)} className="h-8 w-24" />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`rp-r-${id}`} className="text-xs">
            Reformar
          </Label>
          <Input id={`rp-r-${id}`} inputMode="numeric" value={reformar} onChange={(e) => setReformar(e.target.value)} className="h-8 w-24" />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`rp-a-${id}`} className="text-xs">
            Abstenções
          </Label>
          <Input id={`rp-a-${id}`} inputMode="numeric" value={abst} onChange={(e) => setAbst(e.target.value)} className="h-8 w-24" />
        </div>
        <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Registro para a ata (opcional)" aria-label="Registro da plenária" className="h-8 min-w-48 flex-1" />
        <Button
          size="sm"
          disabled={pendente || manter === "" || reformar === ""}
          onClick={() =>
            iniciar(async () => {
              const r = await decidirRecursoPlenariaAction(congressoId, id, { manter: inteiro(manter) ?? 0, reformar: inteiro(reformar) ?? 0, abstencoes: inteiro(abst) ?? 0, obs: obs || null })
              // Decidido, o recurso sai da lista de pendentes: o aviso vai num toast.
              avisar(r, setMsg, "Recurso decidido.")
            })
          }
        >
          Registrar
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}

export function ComissaoEParecer({ congressoId, membros, parecer }: { congressoId: string; membros: string; parecer: string }) {
  const [m, setM] = useState(membros)
  const [p, setP] = useState(parecer)
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="poderes-membros">Membros da comissão</Label>
        <Textarea id="poderes-membros" value={m} onChange={(e) => setM(e.target.value)} rows={3} placeholder="Um por linha, com a entidade se quiser (saem no parecer, com linha para assinar)." />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="poderes-parecer">Texto do parecer</Label>
        <Textarea
          id="poderes-parecer"
          value={p}
          onChange={(e) => setP(e.target.value)}
          rows={4}
          placeholder="Conclusão da comissão (ex.: a comissão examinou as credenciais e considera instalada a plenária com…). Os números e os casos entram sozinhos."
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={pendente || (m === membros && p === parecer)} onClick={() => iniciar(async () => setMsg(await salvarComissaoAction(congressoId, m, p)))}>
          Gravar
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

export function LeituraDoParecer({ congressoId, lido }: { congressoId: string; lido: boolean }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant={lido ? "ghost" : "default"}
        disabled={pendente}
        onClick={async () => {
          if (!lido && !(await confirmar("Registrar que o parecer foi lido na plenária? Sem prazo definido na configuração, isso encerra as impugnações e os recursos."))) return
          iniciar(async () => setMsg(await registrarLeituraAction(congressoId, !lido)))
        }}
      >
        {lido ? "Desfazer a leitura" : "Registrar a leitura na plenária"}
      </Button>
      <Aviso r={msg} />
    </div>
  )
}

// ── Mesa diretora ───────────────────────────────────────────────────────────

export function NovaMesa({ congressoId, sessoes }: { congressoId: string; sessoes: { id: string; titulo: string }[] | null }) {
  const [sessao, setSessao] = useState("")
  const [indicada, setIndicada] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="flex flex-wrap items-end gap-2">
      {sessoes && (
        <div className="grid gap-1">
          <Label htmlFor="mesa-sessao" className="text-xs">
            Para
          </Label>
          <SelectNativo id="mesa-sessao" value={sessao} onChange={(e) => setSessao(e.target.value)} className="h-9 w-auto">
            <option value="">O congresso todo</option>
            {sessoes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.titulo}
              </option>
            ))}
          </SelectNativo>
        </div>
      )}
      <div className="grid gap-1">
        <Label htmlFor="mesa-indicada" className="text-xs">
          Indicada por
        </Label>
        <Input id="mesa-indicada" value={indicada} onChange={(e) => setIndicada(e.target.value)} placeholder="Comissão organizadora, direção…" className="h-9 w-64" />
      </div>
      <Button disabled={pendente} onClick={() => iniciar(async () => setMsg(await criarMesaAction(congressoId, sessao || null, indicada || null)))}>
        <Plus />
        Nova composição
      </Button>
      <Aviso r={msg} />
    </div>
  )
}

export function NovoMembro({ congressoId, mesaId, cargos }: { congressoId: string; mesaId: string; cargos: string[] }) {
  const [pessoa, setPessoa] = useState<PessoaBuscada | null>(null)
  const [convidado, setConvidado] = useState("")
  const [cargo, setCargo] = useState(cargos[0] ?? "")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-2 rounded-lg border border-dashed p-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_14rem]">
        <EscolherPessoa congressoId={congressoId} id={`mb-busca-${mesaId}`} rotulo="Participante" escolhida={pessoa} onEscolher={setPessoa} />
        <div className="grid content-start gap-1.5">
          <Label htmlFor={`mb-cargo-${mesaId}`}>Função</Label>
          <Input id={`mb-cargo-${mesaId}`} list={`mb-cargos-${mesaId}`} value={cargo} onChange={(e) => setCargo(e.target.value)} />
          <datalist id={`mb-cargos-${mesaId}`}>
            {cargos.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
      </div>
      {!pessoa && (
        <Input value={convidado} onChange={(e) => setConvidado(e.target.value)} placeholder="…ou o nome de um convidado que não é participante" aria-label="Nome do convidado" />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={pendente || (!pessoa && !convidado.trim())}
          onClick={() =>
            iniciar(async () => {
              const r = await adicionarMembroAction(congressoId, mesaId, { participanteId: pessoa?.id ?? null, nome: pessoa ? null : convidado, cargo })
              setMsg(r)
              if (!r.erro) {
                setPessoa(null)
                setConvidado("")
              }
            })
          }
        >
          <Plus />
          Incluir na mesa
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

export function RemoverMembro({ congressoId, membroId, nome }: { congressoId: string; membroId: string; nome: string }) {
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<Resp | null>(null)
  return (
    <>
      <Button size="sm" variant="ghost" aria-label={`Tirar ${nome} da composição`} disabled={pendente} onClick={() => iniciar(async () => avisar(await removerMembroAction(congressoId, membroId), setMsg))}>
        <Trash2 />
      </Button>
      {msg?.erro && <Aviso r={msg} />}
    </>
  )
}

export function SubstituirMembro({ congressoId, membroId, nome }: { congressoId: string; membroId: string; nome: string }) {
  const [aberto, setAberto] = useState(false)
  const [motivo, setMotivo] = useState("")
  const [pessoa, setPessoa] = useState<PessoaBuscada | null>(null)
  const [convidado, setConvidado] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  if (!aberto)
    return (
      <Button size="sm" variant="ghost" aria-label={`Substituir ${nome}`} onClick={() => setAberto(true)}>
        <UserRoundX />
        Substituir
      </Button>
    )
  return (
    <div className="grid w-full gap-2 rounded-lg border border-dashed p-3">
      <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={`Por que ${nome} sai da mesa`} aria-label="Motivo da saída" />
      <EscolherPessoa congressoId={congressoId} id={`sub-${membroId}`} rotulo="Quem entra (opcional)" escolhida={pessoa} onEscolher={setPessoa} />
      {!pessoa && <Input value={convidado} onChange={(e) => setConvidado(e.target.value)} placeholder="…ou o nome de um convidado" aria-label="Convidado que entra" />}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={pendente || !motivo.trim()}
          onClick={() =>
            iniciar(async () => {
              const r = await substituirMembroAction(congressoId, membroId, { motivo, participanteId: pessoa?.id ?? null, nome: pessoa ? null : convidado || null })
              avisar(r, setMsg)
              if (!r.erro) setAberto(false)
            })
          }
        >
          Registrar
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setAberto(false)}>
          Cancelar
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

export function DecidirMesa({ congressoId, mesaId, regra }: { congressoId: string; mesaId: string; regra: string }) {
  const [aclamada, setAclamada] = useState(false)
  const [favor, setFavor] = useState("")
  const [contra, setContra] = useState("")
  const [abst, setAbst] = useState("")
  const [obs, setObs] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  const enviar = () =>
    iniciar(async () => avisar(await decidirMesaAction(congressoId, mesaId, { aclamada, favor: inteiro(favor), contra: inteiro(contra), abstencoes: inteiro(abst), obs: obs || null }), setMsg))
  if (regra === "indicada")
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={pendente} onClick={enviar}>
          Instalar a mesa
        </Button>
        <Aviso r={msg} />
      </div>
    )
  return (
    <div className="grid gap-2">
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={aclamada} onCheckedChange={(v) => setAclamada(v === true)} />
        Aclamada pela plenária
      </label>
      {!aclamada && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1">
            <Label htmlFor={`mf-${mesaId}`} className="text-xs">
              A favor
            </Label>
            <Input id={`mf-${mesaId}`} inputMode="numeric" value={favor} onChange={(e) => setFavor(e.target.value)} className="h-8 w-24" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor={`mc-${mesaId}`} className="text-xs">
              Contra
            </Label>
            <Input id={`mc-${mesaId}`} inputMode="numeric" value={contra} onChange={(e) => setContra(e.target.value)} className="h-8 w-24" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor={`ma-${mesaId}`} className="text-xs">
              Abstenções
            </Label>
            <Input id={`ma-${mesaId}`} inputMode="numeric" value={abst} onChange={(e) => setAbst(e.target.value)} className="h-8 w-24" />
          </div>
        </div>
      )}
      <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Registro para a ata (opcional)" aria-label="Registro da decisão da mesa" />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={pendente} onClick={enviar}>
          {regra === "eleita" ? "Registrar a eleição da mesa" : "Registrar o referendo"}
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}

export function AcoesMesa({ congressoId, mesaId, instalada }: { congressoId: string; mesaId: string; instalada: boolean }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="flex flex-wrap items-center gap-2">
      {instalada ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar("Desfazer a instalação? A composição volta a ser proposta."))) return
            iniciar(async () => avisar(await desfazerDecisaoMesaAction(congressoId, mesaId), setMsg))
          }}
        >
          <Undo2 />
          Desfazer a instalação
        </Button>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar("Excluir esta composição?"))) return
            iniciar(async () => avisar(await excluirMesaAction(congressoId, mesaId), setMsg))
          }}
        >
          <Trash2 />
          Excluir a composição
        </Button>
      )}
      <Aviso r={msg} />
    </div>
  )
}

// ── Link pessoal ────────────────────────────────────────────────────────────

/** No link pessoal: recorrer do próprio caso ou (credenciado) impugnar a credencial de alguém. */
export function PoderesNoLink({
  token,
  podeRecorrer,
  podeImpugnar,
  quemJulga = "a comissão",
}: {
  token: string
  podeRecorrer: boolean
  podeImpugnar: boolean
  /** "a comissão" ou "a mesa" (quemJulgaTexto da regra configurada). */
  quemJulga?: string
}) {
  const destino = quemJulga.replace(/^a /, "à ")
  const [modo, setModo] = useState<"recurso" | "impugnacao" | null>(null)
  const [motivo, setMotivo] = useState("")
  const [alvo, setAlvo] = useState<{ id: string; nome: string; base: string | null } | null>(null)
  const b = useBusca((t) => buscarParaImpugnarAction(token, t))
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  if (!modo)
    return (
      <div className="flex flex-wrap items-center gap-2">
        {podeRecorrer && (
          <Button size="sm" variant="outline" onClick={() => setModo("recurso")}>
            Recorrer {destino}
          </Button>
        )}
        {podeImpugnar && (
          <Button size="sm" variant="outline" onClick={() => setModo("impugnacao")}>
            Impugnar uma credencial
          </Button>
        )}
        <Aviso r={msg} />
      </div>
    )
  return (
    <div className="grid gap-2">
      {modo === "impugnacao" &&
        (alvo ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{alvo.nome}</span>
            {alvo.base && <span className="text-muted-foreground">{alvo.base}</span>}
            <Button size="sm" variant="ghost" onClick={() => setAlvo(null)}>
              Trocar
            </Button>
          </div>
        ) : (
          <div className="grid gap-1">
            <Input value={b.termo} onChange={(e) => b.mudar(e.target.value)} placeholder="Nome de quem você impugna" aria-label="Buscar participante" />
            {b.buscando && <p className="text-muted-foreground text-xs">Buscando…</p>}
            {b.achados.map((p) => (
              // eslint-disable-next-line no-restricted-syntax -- opção da lista de resultados da busca: não parece botão
              <button key={p.id} type="button" className="hover:bg-muted rounded-md border px-2 py-1.5 text-left text-sm" onClick={() => setAlvo(p)}>
                {p.nome} {p.base && <span className="text-muted-foreground">· {p.base}</span>}
              </button>
            ))}
          </div>
        ))}
      <Textarea
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        rows={4}
        aria-label="Motivo"
        placeholder={modo === "recurso" ? "Por que sua inscrição ou credencial deve valer (o que aconteceu, que documento você tem)." : "Por que essa credencial não deve valer (base errada, não filiado, não eleito…)."}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={pendente || motivo.trim().length < 10 || (modo === "impugnacao" && !alvo)}
          onClick={() =>
            iniciar(async () => {
              const r = await abrirCasoPeloLinkAction(token, { tipo: modo, participanteId: alvo?.id ?? null, motivo })
              setMsg(r)
              if (!r.erro) {
                setModo(null)
                setMotivo("")
                setAlvo(null)
              }
            })
          }
        >
          Enviar {destino}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setModo(null)}>
          Cancelar
        </Button>
        <Aviso r={msg} />
      </div>
    </div>
  )
}
