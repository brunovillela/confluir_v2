"use client"

import { useActionState, useState, useTransition } from "react"
import { CalendarPlus, FileText, Gavel, Plus, RefreshCw, Trash2, Undo2, Unlink } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { confirmar } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"

import {
  aprovarRegimentoAction,
  criarCronogramaAction,
  desfazerAprovacaoAction,
  desligarCronogramaAction,
  excluirPropostaAction,
  registrarDestaqueAction,
  registrarPropostaAction,
  retirarDestaqueAction,
  sincronizarMarcosAction,
  votarDestaqueAction,
  type VotacaoForm,
} from "./preparacao-actions"

type Resp = { erro?: string; ok?: string }

/** Sucesso num toast (a página recarrega e o botão pode sumir); erro ao lado do botão. */
function avisar(r: Resp, setMsg: (r: Resp | null) => void, padrao = "Feito.") {
  if (r.erro) setMsg(r)
  else {
    setMsg(null)
    toast.success(r.ok ?? padrao)
  }
}

function Aviso({ r }: { r: Resp | null }) {
  if (!r) return null
  return (
    <div role="status" className={`text-sm ${r.erro ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"}`}>
      {r.erro ?? r.ok}
    </div>
  )
}

// ── Regimento ────────────────────────────────────────────────────────────────

/** Registra a proposta (ou a proposta de alteração): texto colado ou arquivo. */
export function NovaProposta({ congressoId, alteracao }: { congressoId: string; alteracao: boolean }) {
  const [aberto, setAberto] = useState(false)
  const [estado, acao, pendente] = useActionState(async (p: Resp, fd: FormData) => {
    const r = await registrarPropostaAction(p, fd)
    if (!r.erro) {
      setAberto(false)
      toast.success(r.ok ?? "Proposta registrada.")
      return {}
    }
    return r
  }, {})
  if (!aberto) {
    return (
      <Button variant="outline" size="sm" onClick={() => setAberto(true)}>
        <FileText className="size-4" />
        {alteracao ? "Propor uma alteração" : "Registrar a proposta de regimento"}
      </Button>
    )
  }
  return (
    <form action={acao} className="grid gap-3 rounded-md border p-3">
      <input type="hidden" name="congresso_id" value={congressoId} />
      <p className="text-sm font-medium">{alteracao ? "Proposta de alteração do regimento" : "Proposta de regimento"}</p>
      <p className="text-muted-foreground text-xs">
        {alteracao
          ? "Escreva o texto inteiro como ficará depois da alteração: o sistema compara com a versão em vigor."
          : "O texto que a comissão leva à plenária. Os destaques entram nesta versão; a aprovada guarda a redação final."}
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="proposta-arquivo" className="text-xs">
          Arquivo (PDF com texto, TXT ou MD)
        </Label>
        <Input id="proposta-arquivo" name="arquivo" type="file" accept=".pdf,.txt,.md" className="max-w-80" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="proposta-texto" className="text-xs">
          Ou cole o texto
        </Label>
        <Textarea id="proposta-texto" name="texto" rows={8} placeholder="Art. 1º …" />
      </div>
      <Input name="obs" placeholder="Observação (opcional): de onde veio, o que mudou…" aria-label="Observação da proposta" />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? "Lendo…" : "Registrar a proposta"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setAberto(false)}>
          Cancelar
        </Button>
      </div>
      <Aviso r={estado.erro ? estado : null} />
    </form>
  )
}

export function ExcluirProposta({ congressoId, versaoId }: { congressoId: string; versaoId: string }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <span className="inline-grid gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={pendente}
        onClick={async () => {
          if (!(await confirmar("Excluir esta proposta? Ela ainda não foi apreciada."))) return
          iniciar(async () => avisar(await excluirPropostaAction(congressoId, versaoId), setMsg))
        }}
      >
        <Trash2 className="size-4" />
        Excluir a proposta
      </Button>
      <Aviso r={msg} />
    </span>
  )
}

/** Forma de votação e contagem (ou o resultado declarado, no crachá erguido). */
function CamposVotacao({ id, v, set }: { id: string; v: VotacaoForm; set: (v: VotacaoForm) => void }) {
  const conta = v.forma === "contagem" || v.forma === "urna"
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="grid gap-1">
        <Label htmlFor={`${id}-forma`} className="text-xs">
          Votação
        </Label>
        <SelectNativo id={`${id}-forma`} value={v.forma} onChange={(e) => set({ ...v, forma: e.target.value })} className="h-8">
          <option value="contagem">Contagem</option>
          <option value="sem_oposicao">Sem oposição</option>
          <option value="visual">Crachá erguido (a mesa declara)</option>
          <option value="urna">Urna</option>
        </SelectNativo>
      </div>
      {conta && (
        <>
          <div className="grid gap-1">
            <Label htmlFor={`${id}-f`} className="text-xs">
              A favor
            </Label>
            <Input id={`${id}-f`} inputMode="numeric" value={v.favor ?? ""} onChange={(e) => set({ ...v, favor: e.target.value })} className="h-8 w-20" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor={`${id}-c`} className="text-xs">
              Contra
            </Label>
            <Input id={`${id}-c`} inputMode="numeric" value={v.contra ?? ""} onChange={(e) => set({ ...v, contra: e.target.value })} className="h-8 w-20" />
          </div>
          <div className="grid gap-1">
            <Label htmlFor={`${id}-a`} className="text-xs">
              Abstenções
            </Label>
            <Input id={`${id}-a`} inputMode="numeric" value={v.abstencoes ?? ""} onChange={(e) => set({ ...v, abstencoes: e.target.value })} className="h-8 w-20" />
          </div>
        </>
      )}
      {v.forma === "visual" && (
        <div className="grid gap-1">
          <Label htmlFor={`${id}-d`} className="text-xs">
            A mesa declarou
          </Label>
          <SelectNativo id={`${id}-d`} value={v.declarado ?? ""} onChange={(e) => set({ ...v, declarado: e.target.value })} className="h-8">
            <option value="">—</option>
            <option value="aprovada">Aprovado</option>
            <option value="rejeitada">Rejeitado</option>
          </SelectNativo>
        </div>
      )}
    </div>
  )
}

export function NovoDestaque({ congressoId }: { congressoId: string }) {
  const [aberto, setAberto] = useState(false)
  const [artigo, setArtigo] = useState("")
  const [texto, setTexto] = useState("")
  const [autor, setAutor] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  if (!aberto) {
    return (
      <Button variant="outline" size="sm" onClick={() => setAberto(true)}>
        <Plus className="size-4" />
        Registrar destaque
      </Button>
    )
  }
  return (
    <div className="grid gap-2 rounded-md border border-dashed p-3">
      <div className="flex flex-wrap gap-2">
        <Input value={artigo} onChange={(e) => setArtigo(e.target.value)} placeholder="Artigo (ex.: Art. 12, §2º)" aria-label="Artigo destacado" className="h-8 w-48" />
        <Input value={autor} onChange={(e) => setAutor(e.target.value)} placeholder="Quem destacou (pessoa ou delegação)" aria-label="Autor do destaque" className="h-8 min-w-56 flex-1" />
      </div>
      <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} placeholder='Redação proposta (ou "suprimir")' aria-label="Redação proposta pelo destaque" />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={pendente || !texto.trim()}
          onClick={() =>
            iniciar(async () => {
              const r = await registrarDestaqueAction(congressoId, { artigo, texto, autor })
              setMsg(r)
              if (!r.erro) {
                setArtigo("")
                setTexto("")
                setAutor("")
              }
            })
          }
        >
          Registrar o destaque
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setAberto(false)}>
          Fechar
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}

export function VotarDestaque({ congressoId, destaqueId, numero }: { congressoId: string; destaqueId: string; numero: number }) {
  const [v, setV] = useState<VotacaoForm>({ forma: "contagem" })
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <CamposVotacao id={`dq-${destaqueId}`} v={v} set={setV} />
        <Button size="sm" disabled={pendente} onClick={() => iniciar(async () => avisar(await votarDestaqueAction(congressoId, destaqueId, v), setMsg))}>
          <Gavel className="size-4" />
          Registrar a votação
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar(`Registrar que o destaque ${numero} foi retirado pelo autor?`))) return
            iniciar(async () => avisar(await retirarDestaqueAction(congressoId, destaqueId, "retirar"), setMsg))
          }}
        >
          Retirado
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}

export function ReabrirDestaque({ congressoId, destaqueId }: { congressoId: string; destaqueId: string }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <span className="inline-grid gap-1">
      <Button variant="ghost" size="sm" disabled={pendente} onClick={() => iniciar(async () => avisar(await retirarDestaqueAction(congressoId, destaqueId, "reabrir"), setMsg))}>
        <Undo2 className="size-4" />
        Reabrir
      </Button>
      <Aviso r={msg} />
    </span>
  )
}

/**
 * Aprovação: o texto final (parte da proposta; a comissão incorpora os
 * destaques aprovados), a votação da plenária (ou a deliberação do órgão que
 * aprova) e a ata.
 */
export function AprovarRegimento({
  congressoId,
  textoInicial,
  alteracao,
  porOrgao,
  maioria,
  destaquesAprovados,
}: {
  congressoId: string
  textoInicial: string
  alteracao: boolean
  porOrgao: boolean
  maioria: string
  destaquesAprovados: number
}) {
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState(textoInicial)
  const [v, setV] = useState<VotacaoForm>({ forma: "contagem" })
  const [deliberacao, setDeliberacao] = useState("")
  const [obs, setObs] = useState("")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  if (!aberto) {
    return (
      <Button size="sm" onClick={() => setAberto(true)}>
        <Gavel className="size-4" />
        {alteracao ? "Registrar a aprovação da alteração" : porOrgao ? "Registrar a aprovação pelo órgão" : "Registrar a aprovação pela plenária"}
      </Button>
    )
  }
  return (
    <div className="grid gap-3 rounded-md border p-3">
      <p className="text-sm font-medium">{alteracao ? "Aprovação da alteração" : "Aprovação do regimento"}</p>
      <div className="grid gap-1.5">
        <Label htmlFor="aprovado-texto" className="text-xs">
          Texto aprovado
        </Label>
        <p className="text-muted-foreground text-xs">
          {destaquesAprovados
            ? `${destaquesAprovados} destaque(s) aprovado(s): incorpore a nova redação antes de gravar. O sistema mostra a comparação com a proposta.`
            : "Sem destaques aprovados: o texto é o da proposta."}
        </p>
        <Textarea id="aprovado-texto" value={texto} onChange={(e) => setTexto(e.target.value)} rows={10} />
      </div>
      {!porOrgao && (
        <div className="grid gap-1">
          <CamposVotacao id="aprovacao" v={v} set={setV} />
          <p className="text-muted-foreground text-xs">Maioria exigida: {maioria}.</p>
        </div>
      )}
      <Input
        value={deliberacao}
        onChange={(e) => setDeliberacao(e.target.value)}
        placeholder={porOrgao ? "Órgão e deliberação que aprovou (obrigatório)" : alteracao ? "Deliberação que alterou (obrigatório: ata, resolução)" : "Deliberação ou ata (opcional)"}
        aria-label="Deliberação"
      />
      <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação para a ata (opcional)" aria-label="Observação da aprovação" />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar(alteracao ? "Registrar a alteração do regimento? A configuração em vigor fica ligada a esta versão." : "Registrar o regimento como aprovado? Pela configuração, as regras podem passar a exigir deliberação para mudar."))) return
            iniciar(async () => {
              const r = await aprovarRegimentoAction(congressoId, { texto, votacao: porOrgao ? null : v, deliberacao, obs })
              avisar(r, setMsg)
              if (!r.erro) setAberto(false)
            })
          }}
        >
          Registrar
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setAberto(false)}>
          Cancelar
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}

export function DesfazerAprovacao({ congressoId, versaoId, numero }: { congressoId: string; versaoId: string; numero: number }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <span className="inline-grid gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={pendente}
        onClick={async () => {
          if (!(await confirmar(`Desfazer a versão ${numero}? Use só para corrigir um registro feito por engano.`))) return
          iniciar(async () => avisar(await desfazerAprovacaoAction(congressoId, versaoId), setMsg))
        }}
      >
        <Undo2 className="size-4" />
        Desfazer este registro
      </Button>
      <Aviso r={msg} />
    </span>
  )
}

// ── Cronograma ───────────────────────────────────────────────────────────────

export function CriarCronograma({ congressoId, edicoes, temData }: { congressoId: string; edicoes: { id: string; nome: string }[]; temData: boolean }) {
  const [fonte, setFonte] = useState(edicoes[0]?.id ?? "")
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <Label htmlFor="cronograma-fonte" className="text-xs">
            Tarefas
          </Label>
          <SelectNativo id="cronograma-fonte" value={fonte} onChange={(e) => setFonte(e.target.value)} className="h-9">
            {edicoes.map((e) => (
              <option key={e.id} value={e.id}>
                Copiar o cronograma de {e.nome}
              </option>
            ))}
            <option value="">Começar pela lista padrão</option>
          </SelectNativo>
        </div>
        <Button disabled={pendente} onClick={() => iniciar(async () => avisar(await criarCronogramaAction(congressoId, fonte || null), setMsg))}>
          <CalendarPlus className="size-4" />
          {pendente ? "Criando…" : "Criar o cronograma"}
        </Button>
      </div>
      {!temData && <p className="text-xs text-amber-700 dark:text-amber-400">Sem evento com data, as tarefas nascem sem prazo. Ligue o congresso a um evento antes, se puder.</p>}
      <Aviso r={msg} />
    </div>
  )
}

export function AcoesCronograma({ congressoId }: { congressoId: string }) {
  const [msg, setMsg] = useState<Resp | null>(null)
  const [pendente, iniciar] = useTransition()
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={pendente} onClick={() => iniciar(async () => avisar(await sincronizarMarcosAction(congressoId), setMsg))}>
          <RefreshCw className="size-4" />
          Conferir os marcos com as datas
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={pendente}
          onClick={async () => {
            if (!(await confirmar("Desligar o cronograma deste congresso? O projeto e as tarefas continuam em Ferramentas → Projetos; só deixam de aparecer aqui."))) return
            iniciar(async () => avisar(await desligarCronogramaAction(congressoId), setMsg))
          }}
        >
          <Unlink className="size-4" />
          Desligar
        </Button>
      </div>
      <Aviso r={msg} />
    </div>
  )
}
