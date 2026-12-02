"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { Loader2, Plus, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { CampanhaDetalhe, OpcaoFonte } from "@/lib/db/oposicao"

import { CampoTempoVideo } from "./campo-tempo-video"
import {
  DECISOES_JURIDICAS,
  padraoDaDecisao,
  MODOS_FORMALIZACAO,
  MOTIVOS_AVALIACAO,
  rotuloOpcao,
  SITUACOES_CAMPANHA,
  type RegrasOposicao,
} from "@/lib/oposicao-constantes"
import {
  MAX_PERGUNTAS_FREQUENTES,
  MAX_TAMANHO_PERGUNTA,
  MAX_TAMANHO_RESPOSTA,
  type PerguntaFrequente,
} from "@/lib/oposicao-orientacoes"

import {
  adicionarPerguntaAction,
  atualizarCampanhaAction,
  avaliarOpositorAction,
  criarCampanhaAction,
  excluirPerguntaAction,
  type EstadoCampanhaForm,
} from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

const SELECT =
  "border-input bg-background text-foreground h-9 w-full truncate rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"
const DATA =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

export function CampanhaForm({
  campanha,
  fontes,
  fonteIds,
  aoCancelarHref,
  regrasEntidade,
}: {
  campanha?: CampanhaDetalhe
  fontes: OpcaoFonte[]
  fonteIds: string[]
  aoCancelarHref: string
  /** Padrão da entidade, para a opção "Padrão da entidade (…)". */
  regrasEntidade: RegrasOposicao
}) {
  const [estado, formAction, pendente] = useActionState<EstadoCampanhaForm, FormData>(
    campanha ? atualizarCampanhaAction : criarCampanhaAction,
    {}
  )
  // `manter`: o sucesso redireciona; o pedido de confirmação não pode apagar
  // o que foi mudado no formulário.
  const envio1 = useEnvioFormulario(formAction, estado, { manter: true })
  const selec = new Set(fonteIds)

  return (
    <form action={formAction} {...envio1} className="grid gap-5">
      {campanha && (
        <input type="hidden" name="campanha_id" value={campanha.id} />
      )}
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {estado.confirmar && !pendente && <ConfirmarMudancaDoAto mensagem={estado.confirmar} />}

      <div className="grid gap-1.5">
        <Label htmlFor="nome">Nome da campanha</Label>
        <Input id="nome" name="nome" required defaultValue={campanha?.nome ?? ""} />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="detalhe_desconto">Contribuição / detalhe do desconto</Label>
        <Textarea
          id="detalhe_desconto"
          name="detalhe_desconto"
          rows={2}
          defaultValue={campanha?.detalhe_desconto ?? ""}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-1.5">
          <Label htmlFor="prazo_inicio">Prazo — início</Label>
          <input
            id="prazo_inicio"
            name="prazo_inicio"
            type="date"
            className={DATA}
            defaultValue={campanha?.prazo_inicio?.slice(0, 10) ?? ""}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="prazo_fim">Prazo — término</Label>
          <input
            id="prazo_fim"
            name="prazo_fim"
            type="date"
            className={DATA}
            defaultValue={campanha?.prazo_fim?.slice(0, 10) ?? ""}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="situacao">Situação</Label>
          <select
            id="situacao"
            name="situacao"
            className={SELECT}
            defaultValue={campanha?.situacao ?? "rascunho"}
          >
            {SITUACOES_CAMPANHA.map((s) => (
              <option key={s.chave} value={s.chave}>
                {s.rotulo}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="modo_formalizacao">Formalização</Label>
          <select
            id="modo_formalizacao"
            name="modo_formalizacao"
            className={SELECT}
            defaultValue={campanha?.modo_formalizacao ?? "tela"}
          >
            {MODOS_FORMALIZACAO.map((m) => (
              <option key={m.chave} value={m.chave}>
                {m.rotulo}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset className="grid gap-3">
        <legend className="text-sm font-medium">Decisões jurídicas</legend>
        <p className="text-muted-foreground text-xs">
          Sem todas decididas (aqui ou no padrão da entidade), a campanha não abre. Ao abrir, as que valem ficam
          gravadas nela. Vídeo, assinaturas e prova do não filiado podem mudar com oposições já registradas (o sistema pede
          confirmação): a nova exigência vale para quem registrar dali em diante.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {DECISOES_JURIDICAS.map((d) => {
            const padrao = rotuloOpcao(d.chave, regrasEntidade[d.chave] ?? padraoDaDecisao(d.chave))
            return (
              <div key={d.chave} className="grid gap-1.5">
                <Label htmlFor={`regra_${d.chave}`}>{d.rotulo}</Label>
                <select
                  id={`regra_${d.chave}`}
                  name={`regra_${d.chave}`}
                  className={SELECT}
                  defaultValue={campanha?.regras[d.chave] ?? ""}
                >
                  <option value="">{padrao ? `Padrão da entidade (${padrao})` : "Padrão da entidade (não decidido)"}</option>
                  {d.opcoes.map((o) => (
                    <option key={o.chave} value={o.chave}>
                      {o.rotulo}
                    </option>
                  ))}
                </select>
                <p className="text-muted-foreground text-xs">{d.ajuda}</p>
              </div>
            )
          })}
        </div>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium">Fontes pagadoras</legend>
        <p className="text-muted-foreground text-xs">
          Empregadores cujos trabalhadores podem se opor nesta campanha.
        </p>
        <div className="grid max-h-56 gap-1.5 overflow-y-auto rounded-md border p-3 sm:grid-cols-2">
          {fontes.map((f) => (
            <label key={f.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="fonte"
                value={f.id}
                defaultChecked={selec.has(f.id)}
                className="size-4"
              />
              {f.nome}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-1.5">
        <Label htmlFor="texto_declaracao">Texto da declaração</Label>
        <Textarea
          id="texto_declaracao"
          name="texto_declaracao"
          rows={4}
          placeholder="Declaração que o trabalhador aceita ao formalizar a oposição."
          defaultValue={campanha?.texto_declaracao ?? ""}
        />
      </div>

      <PerguntasFrequentesEditor iniciais={campanha?.perguntasFrequentes ?? []} />

      <fieldset className="grid gap-4 rounded-md border p-4">
        <legend className="px-1 text-sm font-medium">
          Vídeos de sensibilização
        </legend>
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <div className="grid gap-1.5">
            <Label htmlFor="video_filiado_url">Vídeo — filiado (URL/ID)</Label>
            <Input
              id="video_filiado_url"
              name="video_filiado_url"
              defaultValue={campanha?.video_filiado_url ?? ""}
            />
          </div>
          <CampoTempoVideo nome="video_filiado_tempo" idUrl="video_filiado_url" segundos={campanha?.video_filiado_tempo ?? null} />
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <div className="grid gap-1.5">
            <Label htmlFor="video_nao_filiado_url">Vídeo — não filiado (URL/ID)</Label>
            <Input
              id="video_nao_filiado_url"
              name="video_nao_filiado_url"
              defaultValue={campanha?.video_nao_filiado_url ?? ""}
            />
          </div>
          <CampoTempoVideo nome="video_nao_filiado_tempo" idUrl="video_nao_filiado_url" segundos={campanha?.video_nao_filiado_tempo ?? null} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="video_agradecimento_url">
            Vídeo — agradecimento (desistência)
          </Label>
          <Input
            id="video_agradecimento_url"
            name="video_agradecimento_url"
            defaultValue={campanha?.video_agradecimento_url ?? ""}
          />
        </div>
      </fieldset>

      <div className="flex gap-2">
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          {campanha ? "Salvar campanha" : "Criar campanha"}
        </Button>
        <Button type="button" variant="ghost" asChild>
          <a href={aoCancelarHref}>Cancelar</a>
        </Button>
      </div>
    </form>
  )
}

export function AdicionarPergunta({ campanhaId }: { campanhaId: string }) {
  const [estado, formAction, pendente] = useActionState(
    adicionarPerguntaAction,
    {}
  )
  const envio2 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio2} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="campanha_id" value={campanhaId} />
      <div className="grid min-w-64 flex-1 gap-1.5">
        <Label htmlFor="pergunta">Nova pergunta</Label>
        <Input id="pergunta" name="pergunta" required placeholder="Texto da pergunta" />
      </div>
      <Button type="submit" size="sm" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Plus />}
        Adicionar
      </Button>
      {estado.erro && (
        <p className="text-destructive w-full text-xs">{estado.erro}</p>
      )}
    </form>
  )
}

export function AvaliarForm({
  opositorId,
  campanhaId,
  problemaAssinatura = null,
  seguirPorPadrao = false,
  temCarta = false,
}: {
  opositorId: string
  campanhaId: string
  /** O que impede aprovar sem conferir o PDF (item 13 da onda 2). */
  problemaAssinatura?: string | null
  /** Marcar "ir para a próxima" (avaliando a fila de não avaliadas). */
  seguirPorPadrao?: boolean
  /** Há carta enviada: libera "Pedir nova carta". */
  temCarta?: boolean
}) {
  const [estado, formAction, pendente] = useActionState(
    avaliarOpositorAction,
    {}
  )
  const envio3 = useEnvioFormulario(formAction, estado)
  const pedirConferencia = Boolean(problemaAssinatura) || Boolean(estado.exigeConfirmacao)
  return (
    <form action={formAction} {...envio3} className="grid gap-3">
      <input type="hidden" name="opositor_id" value={opositorId} />
      <input type="hidden" name="campanha_id" value={campanhaId} />
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <CampoMotivo id="motivo" rotulo={temCarta ? "Motivo (obrigatório para reprovar ou pedir nova carta)" : "Motivo (obrigatório para reprovar)"} comDevolver={temCarta} />
      {pedirConferencia && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="confirmar_assinatura" className="mt-0.5 size-4" />
          <span>
            Conferi o documento assinado e aprovo mesmo assim
            {problemaAssinatura ? <> ({problemaAssinatura.replace(/\.$/, "").toLowerCase()})</> : null}. Fica
            registrado na trilha.
          </span>
        </label>
      )}
      <label className="text-muted-foreground flex items-center gap-2 text-sm">
        <input type="checkbox" name="seguir" value="1" defaultChecked={seguirPorPadrao} className="size-4" />
        Depois de salvar, abrir a próxima não avaliada
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          name="decisao"
          value="aprovar"
          disabled={pendente}
        >
          {pendente && <Loader2 className="animate-spin" />}
          Aprovar (procedente)
        </Button>
        <Button
          type="submit"
          name="decisao"
          value="reprovar"
          variant="destructive"
          disabled={pendente}
        >
          Reprovar (improcedente)
        </Button>
        {temCarta && (
          <Button type="submit" name="decisao" value="devolver" variant="outline" disabled={pendente}>
            Pedir nova carta
          </Button>
        )}
      </div>
      {temCarta && (
        <p className="text-muted-foreground text-xs">
          “Pedir nova carta” é para o que o trabalhador corrige (assinatura inválida, de outra pessoa, arquivo errado):
          a oposição volta a aguardar a carta e ele recebe o motivo por e-mail. Reprovada, ela só recebe carta nova se a equipe usar “Pedir nova carta” depois.
        </p>
      )}
    </form>
  )
}

/**
 * O motivo com as opções prontas (onda 2 das melhorias): escolher uma
 * preenche o texto, que segue editável — é ele que vai ao trabalhador.
 */
export function CampoMotivo({
  id,
  rotulo,
  comDevolver,
}: {
  id: string
  rotulo: string
  /** Mostrar os motivos de "Pedir nova carta". */
  comDevolver: boolean
}) {
  const [texto, setTexto] = useState("")
  const grupos = [
    ...(comDevolver ? [{ titulo: "Pedir nova carta", tipo: "devolver" as const }] : []),
    { titulo: "Reprovar", tipo: "reprovar" as const },
  ]
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <select
        aria-label="Motivo pronto"
        className={SELECT}
        value=""
        onChange={(e) => {
          const m = MOTIVOS_AVALIACAO.find((x) => x.chave === e.target.value)
          if (m) setTexto(m.texto)
        }}
      >
        <option value="">Escolher um motivo pronto…</option>
        {grupos.map((g) => (
          <optgroup key={g.tipo} label={g.titulo}>
            {MOTIVOS_AVALIACAO.filter((m) => m.tipo === g.tipo).map((m) => (
              <option key={m.chave} value={m.chave}>
                {m.rotulo}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <Textarea id={id} name="motivo" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} />
    </div>
  )
}

export function BotaoExcluirPergunta({
  perguntaId,
  campanhaId,
}: {
  perguntaId: string
  campanhaId: string
}) {
  const [, formAction, pendente] = useActionState(excluirPerguntaAction, {})
  return (
    <form action={formAction}>
      <input type="hidden" name="pergunta_id" value={perguntaId} />
      <input type="hidden" name="campanha_id" value={campanhaId} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        disabled={pendente}
        aria-label="Remover pergunta"
      >
        {pendente ? (
          <Loader2 className="animate-spin" />
        ) : (
          <Trash2 className="text-destructive size-4" />
        )}
      </Button>
    </form>
  )
}

/**
 * Perguntas frequentes próprias da campanha (30/10/2026): aparecem no portal
 * depois das gerais do sistema (acesso, código, carta, sindicato e empresa).
 * Cada linha vai como faq_pergunta/faq_resposta; par incompleto é descartado.
 */
function PerguntasFrequentesEditor({ iniciais }: { iniciais: PerguntaFrequente[] }) {
  const [itens, setItens] = useState<(PerguntaFrequente & { chave: number })[]>(() =>
    iniciais.map((p, i) => ({ ...p, chave: i }))
  )
  const [proxima, setProxima] = useState(iniciais.length)
  const mudar = (chave: number, campo: "pergunta" | "resposta", valor: string) =>
    setItens((l) => l.map((p) => (p.chave === chave ? { ...p, [campo]: valor } : p)))

  return (
    <fieldset className="grid gap-4 rounded-md border p-4">
      <legend className="px-1 text-sm font-medium">Perguntas frequentes da campanha</legend>
      <p className="text-muted-foreground text-xs">
        O portal já mostra as perguntas gerais: código que não chega, filiado ou não filiado, assinatura no gov.br,
        prazo da carta e o caminho entre o sindicato e a empresa. Acrescente aqui o que é próprio desta campanha
        (valor e meses do desconto, empresas, datas de envio das listas ao RH etc.). Pergunta sem resposta é
        descartada ao salvar.
      </p>
      {itens.map((p, i) => (
        <div key={p.chave} className="grid gap-2 rounded-md border p-3">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`faq_p_${p.chave}`}>Pergunta {i + 1}</Label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setItens((l) => l.filter((x) => x.chave !== p.chave))}
            >
              <Trash2 />
              Remover
            </Button>
          </div>
          <Input
            id={`faq_p_${p.chave}`}
            name="faq_pergunta"
            maxLength={MAX_TAMANHO_PERGUNTA}
            value={p.pergunta}
            onChange={(e) => mudar(p.chave, "pergunta", e.target.value)}
          />
          <Label htmlFor={`faq_r_${p.chave}`} className="sr-only">
            Resposta {i + 1}
          </Label>
          <Textarea
            id={`faq_r_${p.chave}`}
            name="faq_resposta"
            rows={3}
            maxLength={MAX_TAMANHO_RESPOSTA}
            placeholder="Resposta"
            value={p.resposta}
            onChange={(e) => mudar(p.chave, "resposta", e.target.value)}
          />
        </div>
      ))}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={itens.length >= MAX_PERGUNTAS_FREQUENTES}
          onClick={() => {
            setItens((l) => [...l, { chave: proxima, pergunta: "", resposta: "" }])
            setProxima((n) => n + 1)
          }}
        >
          <Plus />
          Adicionar pergunta
        </Button>
      </div>
    </fieldset>
  )
}

/**
 * Mudar vídeo, assinaturas ou prova do não filiado com oposições registradas
 * (23/11/2026): o que passa a valer e o botão que reenvia com a confirmação.
 */
function ConfirmarMudancaDoAto({ mensagem }: { mensagem: string }) {
  const [aberto, setAberto] = useState(true)
  const ref = useRef<HTMLDivElement>(null)
  // O botão Salvar fica no fim do formulário; o aviso, no começo.
  // Em chaves: o scrollIntoView do Chromium novo devolve uma Promise, e o
  // efeito que devolve algo além de função derruba a página.
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" })
  }, [])
  if (!aberto) return null
  return (
    <div ref={ref} role="alertdialog" aria-labelledby="titulo-mudanca-ato" className="grid gap-3 rounded-md border border-amber-500/60 bg-amber-50 p-4 text-sm dark:bg-amber-950/30">
      <p id="titulo-mudanca-ato" className="font-medium">Confirmar a mudança das regras</p>
      <p className="whitespace-pre-line">{mensagem}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="confirmar_mudanca_ato" value="1">
          Sim, prosseguir
        </Button>
        <Button type="button" variant="outline" onClick={() => setAberto(false)}>
          Não, revisar
        </Button>
      </div>
    </div>
  )
}
