"use client"

import { useActionState, useEffect, useMemo, useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight, Check, CircleAlert, Loader2, Plus, Repeat, TriangleAlert } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import {
  DESCRICOES_MODALIDADE,
  MODALIDADES,
  ROTULOS_MODALIDADE,
  temUrna,
  temVotoOnline,
  type Modalidade,
} from "@/lib/assembleias-constantes"
import type { ApuracaoPergunta } from "@/lib/db/assembleias"
import { formatarData } from "@/lib/formato"
import { semAcento } from "@/lib/texto"
import {
  GRUPOS_GUIADO,
  grupoDaEtapa,
  hrefPendencia,
  limparOpcoes,
  MODELOS_OPCOES,
  periodoQueCobre,
  precisaDeAptos,
  sugerirNomeRodada,
  type EtapaGuiado,
  type PendenciaGuiado,
} from "@/lib/votacao-guiado"
import { cn } from "@/lib/utils"

import { anexarAtaAction } from "../rodadas/[id]/actions"
import { ImportarAptos } from "../rodadas/[id]/aptos"
import { LerAptosComIA } from "../rodadas/[id]/aptos-ia"
import { ResultadoReuniaoForm } from "../apuracao/[id]/resultado-reuniao-form"
import {
  guiadoCriarAssembleia,
  guiadoCriarPergunta,
  guiadoEnviarEdital,
  guiadoSalvarCampanha,
  guiadoSalvarRodada,
  type EstadoGuiado,
} from "./actions"

const RAIZ = "/painel/representacao/votacoes"

type Fonte = { id: string; nome: string; inativa: boolean }
type AssembleiaResumo = {
  id: string
  nome: string | null
  descricao: string | null
  modalidade: Modalidade
  data_inicio: string | null
  data_termino: string | null
  hora_inicio: string | null
  hora_termino: string | null
  somente_filiados: boolean
  voto_em_separado: boolean
  iniciada: boolean
  temAta: boolean
  resultadoLancado: boolean
}

type Props = {
  etapa: EtapaGuiado
  tipos: Modalidade[]
  fontes: Fonte[]
  campanha: { id: string; tema: string | null; fonteIds: string[]; rodadas: number } | null
  rodada: {
    id: string
    nome: string | null
    inicio: string | null
    termino: string | null
    temEdital: boolean
    aptos: number
  } | null
  perguntas: { id: string; pergunta: string | null; opcoes: string[] }[]
  motivoPerguntas: string | null
  assembleias: AssembleiaResumo[]
  pendencias: PendenciaGuiado[]
  aptosResumo: { total: number; semEmail: number; duplicados: number } | null
  resultado: {
    assembleiaId: string
    nome: string | null
    perguntas: ApuracaoPergunta[]
    presentes: number | null
    temAta: boolean
    disponivel: boolean
    encerrada: boolean
  } | null
}

/** Rascunho da assembleia entre as etapas 13 e 16 (grava só no fim). */
type RascunhoAssembleia = {
  modalidade: Modalidade | null
  nome: string
  descricao: string
  data_inicio: string
  hora_inicio: string
  data_termino: string
  hora_termino: string
  ajustarPeriodo: boolean
  somente_filiados: boolean
  voto_em_separado: boolean
  sala_link: string
  sala_data: string
  sala_hora: string
  jaAconteceu: boolean | null
}

const RASCUNHO_VAZIO: RascunhoAssembleia = {
  modalidade: null,
  nome: "",
  descricao: "",
  data_inicio: "",
  hora_inicio: "",
  data_termino: "",
  hora_termino: "",
  ajustarPeriodo: true,
  somente_filiados: false,
  voto_em_separado: false,
  sala_link: "",
  sala_data: "",
  sala_hora: "",
  jaAconteceu: null,
}

function hojeISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

export function Assistente(props: Props) {
  const { etapa, campanha, rodada, tipos } = props
  const router = useRouter()
  const caminho = usePathname()

  // Rascunhos que só gravam no fim da sequência de perguntas.
  const [tema, setTema] = useState(campanha?.tema ?? "")
  const [nomeRodada, setNomeRodada] = useState(rodada?.nome ?? sugerirNomeRodada(campanha?.rodadas ?? 0))
  const [textoPergunta, setTextoPergunta] = useState("")
  const [rascunho, setRascunho] = useState<RascunhoAssembleia>(RASCUNHO_VAZIO)

  // Tipos de assembleia: os declarados na etapa 6 e os que já existem.
  const tiposDaRodada = useMemo(() => {
    const s = new Set<Modalidade>([...tipos, ...props.assembleias.map((a) => a.modalidade)])
    return MODALIDADES.filter((m) => s.has(m))
  }, [tipos, props.assembleias])

  /** Vai para outra etapa, guardando no endereço o que identifica o cadastro. */
  function ir(proxima: EtapaGuiado, extra: { campanha?: string; rodada?: string; tipos?: Modalidade[]; assembleia?: string } = {}) {
    const q = new URLSearchParams()
    const c = extra.campanha ?? campanha?.id
    const r = extra.rodada ?? rodada?.id
    const t = extra.tipos ?? tipos
    if (c) q.set("campanha", c)
    if (r) q.set("rodada", r)
    if (t.length) q.set("tipos", t.join(","))
    if (extra.assembleia) q.set("assembleia", extra.assembleia)
    q.set("etapa", proxima)
    router.push(`${caminho}?${q.toString()}`, { scroll: false })
  }

  const depoisDasPerguntas: EtapaGuiado = precisaDeAptos(tiposDaRodada) ? "aptos" : "assembleia-tipo"

  let tela: ReactNode = null
  switch (etapa) {
    case "tema":
      tela = (
        <Passo
          titulo="Qual é o tema da campanha?"
          ajuda='O assunto que será votado nas rodadas. Ex.: "ACT 2027 — Petrobras".'
          aoContinuar={tema.trim() ? () => ir("fontes") : undefined}
        >
          <Input
            autoFocus
            value={tema}
            onChange={(e) => setTema(e.target.value)}
            placeholder="Tema da campanha"
            aria-label="Tema da campanha"
            onKeyDown={(e) => {
              if (e.key === "Enter" && tema.trim()) {
                e.preventDefault()
                ir("fontes")
              }
            }}
          />
        </Passo>
      )
      break
    case "fontes":
      tela = (
        <EtapaFontes
          {...props}
          tema={tema}
          aoVoltar={() => ir("tema")}
          aoSalvar={(id) =>
            // Rodada já existente: a página escolhe a próxima pendência.
            rodada
              ? router.push(`${caminho}?rodada=${rodada.id}${tipos.length ? `&tipos=${tipos.join(",")}` : ""}`, { scroll: false })
              : ir("seguir", { campanha: id })
          }
        />
      )
      break
    case "seguir":
      tela = (
        <Passo
          semContinuar
          titulo="Já quer cadastrar a primeira rodada?"
          ajuda="A rodada é o período de votação que o edital anuncia. Dá para cadastrar agora ou depois, pela página da campanha."
          aoVoltar={() => ir("fontes")}
        >
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => ir("rodada-nome")}>
              Sim, cadastrar a rodada
              <ArrowRight />
            </Button>
            {campanha && (
              <Button variant="outline" asChild>
                <Link href={`${RAIZ}/campanhas/${campanha.id}`}>Agora não, ir para a campanha</Link>
              </Button>
            )}
          </div>
        </Passo>
      )
      break
    case "rodada-nome":
      tela = (
        <Passo
          titulo="Qual é o nome da rodada?"
          ajuda="Sugerimos pela ordem das rodadas da campanha; mude se quiser."
          aoVoltar={campanha && !rodada ? () => ir("seguir") : undefined}
          aoContinuar={nomeRodada.trim() ? () => ir("rodada-periodo") : undefined}
        >
          <Input autoFocus value={nomeRodada} onChange={(e) => setNomeRodada(e.target.value)} aria-label="Nome da rodada" />
        </Passo>
      )
      break
    case "rodada-periodo":
      tela = (
        <EtapaPeriodo
          {...props}
          nome={nomeRodada}
          aoVoltar={() => ir("rodada-nome")}
          aoSalvar={(id) => ir("rodada-tipos", { rodada: id })}
        />
      )
      break
    case "rodada-tipos":
      tela = <EtapaTipos inicial={tiposDaRodada} aoVoltar={() => ir("rodada-periodo")} aoContinuar={(t) => ir("edital", { tipos: t })} />
      break
    case "edital":
      tela = (
        <EtapaEdital
          {...props}
          aoVoltar={() => ir("rodada-tipos")}
          aoContinuar={() => ir(props.perguntas.length > 0 ? "pergunta-mais" : "pergunta")}
        />
      )
      break
    case "pergunta":
      tela = props.motivoPerguntas ? (
        <PerguntasTravadas {...props} aoVoltar={() => ir("edital")} aoContinuar={() => ir(depoisDasPerguntas)} />
      ) : (
        <Passo
          titulo={props.perguntas.length ? `Qual é a ${props.perguntas.length + 1}ª pergunta?` : "Qual é a pergunta da votação?"}
          ajuda="Escreva exatamente como vai aparecer na cédula."
          aoVoltar={() => ir(props.perguntas.length ? "pergunta-mais" : "edital")}
          aoContinuar={textoPergunta.trim() ? () => ir("opcoes") : undefined}
        >
          <Textarea
            autoFocus
            rows={3}
            value={textoPergunta}
            onChange={(e) => setTextoPergunta(e.target.value)}
            placeholder="Ex.: Você aprova a proposta de ACT apresentada pela empresa?"
            aria-label="Texto da pergunta"
          />
        </Passo>
      )
      break
    case "opcoes":
      tela = props.motivoPerguntas ? (
        <PerguntasTravadas {...props} aoVoltar={() => ir("edital")} aoContinuar={() => ir(depoisDasPerguntas)} />
      ) : (
        <EtapaOpcoes
          rodadaId={rodada?.id ?? ""}
          pergunta={textoPergunta}
          aoVoltar={() => ir("pergunta")}
          aoSalvar={() => ir("pergunta-mais")}
        />
      )
      break
    case "pergunta-mais":
      tela = (
        <Passo
          semContinuar
          titulo="Mais uma pergunta?"
          ajuda={
            props.motivoPerguntas ?? "As perguntas e as opções ficam valendo para todas as assembleias da rodada."
          }
          aoVoltar={() => ir("edital")}
        >
          <ListaPerguntas perguntas={props.perguntas} />
          {rodada && !props.motivoPerguntas && props.perguntas.some((p) => p.opcoes.length < 2) && (
            <Alert variant="warning">
              <AlertDescription className="grid gap-2">
                <span>Toda pergunta precisa de pelo menos duas opções de resposta. Complete as opções na aba Perguntas da rodada.</span>
                <Button size="sm" variant="outline" asChild className="w-fit">
                  <Link href={`${RAIZ}/rodadas/${rodada.id}?aba=perguntas`}>Abrir a aba Perguntas</Link>
                </Button>
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            {!props.motivoPerguntas && (
              <Button
                variant="outline"
                onClick={() => {
                  setTextoPergunta("")
                  ir("pergunta")
                }}
              >
                <Plus />
                Cadastrar outra pergunta
              </Button>
            )}
            <Button onClick={() => ir(depoisDasPerguntas)} disabled={props.perguntas.length === 0}>
              Não tenho mais perguntas
              <ArrowRight />
            </Button>
          </div>
        </Passo>
      )
      break
    case "aptos":
      tela = (
        <Passo
          semContinuar
          titulo="Como vai trazer a lista de aptos a votar?"
          ajuda="A votação online só aceita quem está na lista. Importe uma planilha, deixe a IA ler um PDF ou uma imagem, ou traga a lista depois (o cadastro fica marcado como incompleto até lá)."
          aoVoltar={() => ir("pergunta-mais")}
        >
          {rodada && (
            <>
              <p className="text-sm">
                Aptos na lista agora: <strong>{rodada.aptos.toLocaleString("pt-BR")}</strong>
              </p>
              <ImportarAptos rodadaId={rodada.id} />
              <LerAptosComIA rodadaId={rodada.id} />
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => ir("aptos-conferencia")}>
              Conferir a lista
              <ArrowRight />
            </Button>
            <Button variant="ghost" onClick={() => ir("assembleia-tipo")}>
              Trazer a lista depois
            </Button>
          </div>
        </Passo>
      )
      break
    case "aptos-conferencia":
      tela = (
        <Passo titulo="Conferência da lista de aptos" aoVoltar={() => ir("aptos")} aoContinuar={() => ir("assembleia-tipo")}>
          {props.aptosResumo ? (
            <ul className="grid gap-1 text-sm">
              <li>
                Na lista: <strong>{props.aptosResumo.total.toLocaleString("pt-BR")}</strong>
              </li>
              <li>
                Sem e-mail (não recebem o link por e-mail):{" "}
                <strong>{props.aptosResumo.semEmail.toLocaleString("pt-BR")}</strong>
              </li>
              <li>
                Repetidos: <strong>{props.aptosResumo.duplicados.toLocaleString("pt-BR")}</strong>
              </li>
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">Não foi possível conferir a lista agora.</p>
          )}
          {props.aptosResumo && props.aptosResumo.total === 0 && (
            <Alert variant="warning">
              <AlertDescription>A lista está vazia: a votação online não abre para ninguém.</AlertDescription>
            </Alert>
          )}
          {rodada && props.aptosResumo && (props.aptosResumo.semEmail > 0 || props.aptosResumo.duplicados > 0) && (
            <Button variant="outline" size="sm" asChild className="w-fit">
              <Link href={`${RAIZ}/rodadas/${rodada.id}?aba=aptos`} target="_blank">
                Resolver na aba Aptos da rodada
              </Link>
            </Button>
          )}
        </Passo>
      )
      break
    case "assembleia-tipo":
      tela = (
        <EtapaTipoAssembleia
          opcoes={tiposDaRodada.length ? tiposDaRodada : [...MODALIDADES]}
          valor={rascunho.modalidade}
          aoVoltar={() => ir(precisaDeAptos(tiposDaRodada) ? "aptos" : "pergunta-mais")}
          aoContinuar={(m) => {
            setRascunho((r) => ({ ...r, modalidade: m }))
            ir("assembleia-local")
          }}
        />
      )
      break
    case "assembleia-local":
      tela = (
        <Passo
          titulo="Onde vai ser esta assembleia?"
          ajuda='O nome que aparece para quem vota. Ex.: "Reunião na portaria da refinaria" ou "Assembleia online".'
          aoVoltar={() => ir("assembleia-tipo")}
          aoContinuar={rascunho.modalidade && rascunho.nome.trim() ? () => ir("assembleia-datas") : undefined}
        >
          {!rascunho.modalidade && <AvisoRascunhoPerdido aoRecomecar={() => ir("assembleia-tipo")} />}
          <div className="grid gap-1.5">
            <Label htmlFor="g-nome">Nome ou local *</Label>
            <Input id="g-nome" autoFocus value={rascunho.nome} onChange={(e) => setRascunho((r) => ({ ...r, nome: e.target.value }))} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="g-desc">Descrição (opcional)</Label>
            <Textarea
              id="g-desc"
              rows={2}
              value={rascunho.descricao}
              onChange={(e) => setRascunho((r) => ({ ...r, descricao: e.target.value }))}
            />
          </div>
        </Passo>
      )
      break
    case "assembleia-datas":
      tela = (
        <EtapaDatas
          rodada={rodada}
          rascunho={rascunho}
          setRascunho={setRascunho}
          aoVoltar={() => ir("assembleia-local")}
          aoContinuar={() => ir("assembleia-detalhes")}
        />
      )
      break
    case "assembleia-detalhes":
      tela = (
        <EtapaDetalhes
          rodadaId={rodada?.id ?? ""}
          rascunho={rascunho}
          setRascunho={setRascunho}
          aoVoltar={() => ir("assembleia-datas")}
          aoSalvar={(id) => {
            const lancar = rascunho.modalidade === "reuniao" && rascunho.jaAconteceu === true
            ir(lancar ? "resultado" : "assembleia-mais", { assembleia: id })
          }}
        />
      )
      break
    case "resultado":
      tela = <EtapaResultado {...props} aoContinuar={() => ir("assembleia-mais")} />
      break
    case "assembleia-mais":
      tela = (
        <Passo semContinuar
          titulo="Mais uma assembleia?" ajuda="Cadastre cada local ou forma de votação da rodada." aoVoltar={() => ir("assembleia-tipo")}>
          <ListaAssembleias assembleias={props.assembleias} />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setRascunho(RASCUNHO_VAZIO)
                ir("assembleia-tipo")
              }}
            >
              <Plus />
              Cadastrar outra assembleia
            </Button>
            {props.assembleias.length > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  const ultima = props.assembleias[props.assembleias.length - 1]
                  setRascunho({
                    ...RASCUNHO_VAZIO,
                    modalidade: ultima.modalidade,
                    descricao: ultima.descricao ?? "",
                    hora_inicio: ultima.hora_inicio ?? "",
                    hora_termino: ultima.hora_termino ?? "",
                    somente_filiados: ultima.somente_filiados,
                    voto_em_separado: ultima.voto_em_separado,
                  })
                  ir("assembleia-local")
                }}
              >
                <Repeat />
                Repetir a anterior mudando local e data
              </Button>
            )}
            <Button onClick={() => ir("revisao")} disabled={props.assembleias.length === 0}>
              Não há mais assembleias
              <ArrowRight />
            </Button>
          </div>
        </Passo>
      )
      break
    case "revisao":
      tela = <EtapaRevisao {...props} ir={ir} />
      break
  }

  return (
    <div className="grid max-w-3xl gap-4">
      <BarraEtapas atual={grupoDaEtapa(etapa)} pulaAptos={!precisaDeAptos(tiposDaRodada)} />
      {(campanha || rodada) && (
        <p className="text-muted-foreground text-xs">
          {campanha?.tema && <>Campanha: <strong className="text-foreground">{campanha.tema}</strong></>}
          {rodada?.nome && <> · Rodada: <strong className="text-foreground">{rodada.nome}</strong></>}
          {rodada?.inicio && rodada.termino && <> ({formatarData(rodada.inicio)} a {formatarData(rodada.termino)})</>}
        </p>
      )}
      {tela}
    </div>
  )
}

// ── Moldura e barra ────────────────────────────────────────────────────────

function BarraEtapas({ atual, pulaAptos }: { atual: (typeof GRUPOS_GUIADO)[number]; pulaAptos: boolean }) {
  const grupos = GRUPOS_GUIADO.filter((g) => !(pulaAptos && g === "Aptos"))
  const i = grupos.indexOf(atual)
  return (
    <ol className="flex flex-wrap items-center gap-1 text-xs" aria-label="Etapas do cadastro">
      {grupos.map((g, n) => (
        <li key={g} className="flex items-center gap-1">
          <span
            aria-current={g === atual ? "step" : undefined}
            className={cn(
              "rounded-full border px-2.5 py-0.5",
              g === atual && "border-primary bg-primary text-primary-foreground",
              n < i && "border-primary/40 text-primary"
            )}
          >
            {n < i && <Check className="mr-1 inline size-3" />}
            {g}
          </span>
          {n < grupos.length - 1 && <span className="text-muted-foreground">›</span>}
        </li>
      ))}
    </ol>
  )
}

function Passo({
  titulo,
  ajuda,
  children,
  aoVoltar,
  aoContinuar,
  semContinuar = false,
}: {
  titulo: string
  ajuda?: string
  children?: ReactNode
  aoVoltar?: () => void
  /** Sem função: Continuar aparece apagado (falta responder). */
  aoContinuar?: () => void
  /** Etapa com botões próprios no corpo (escolhas), sem Continuar no rodapé. */
  semContinuar?: boolean
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{titulo}</CardTitle>
        {ajuda && <CardDescription>{ajuda}</CardDescription>}
      </CardHeader>
      {children && <CardContent className="grid gap-4">{children}</CardContent>}
      <CardFooter className="flex flex-wrap justify-between gap-2">
        {aoVoltar ? (
          <Button type="button" variant="ghost" onClick={aoVoltar}>
            <ArrowLeft />
            Voltar
          </Button>
        ) : (
          <span />
        )}
        {!semContinuar && (
          <Button type="button" onClick={aoContinuar} disabled={!aoContinuar}>
            Continuar
            <ArrowRight />
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}

/** Moldura de etapa que grava: formulário com erro, Voltar e o botão de envio. */
function PassoForm({
  titulo,
  ajuda,
  children,
  aoVoltar,
  acao,
  estado,
  pendente,
  rotulo = "Salvar e continuar",
  podeEnviar = true,
  extraRodape,
}: {
  titulo: string
  ajuda?: string
  children: ReactNode
  aoVoltar?: () => void
  acao: (fd: FormData) => void
  estado: EstadoGuiado
  pendente: boolean
  rotulo?: string
  podeEnviar?: boolean
  extraRodape?: ReactNode
}) {
  const envio = useEnvioFormulario(acao, estado, { manter: true })
  return (
    <Card>
      <form action={acao} {...envio}>
        <CardHeader>
          <CardTitle className="text-lg">{titulo}</CardTitle>
          {ajuda && <CardDescription>{ajuda}</CardDescription>}
        </CardHeader>
        <CardContent className="grid gap-4">
          {estado.erro && (
            <Alert variant="destructive">
              <AlertDescription>{estado.erro}</AlertDescription>
            </Alert>
          )}
          {children}
        </CardContent>
        <CardFooter className="mt-4 flex flex-wrap justify-between gap-2">
          {aoVoltar ? (
            <Button type="button" variant="ghost" onClick={aoVoltar}>
              <ArrowLeft />
              Voltar
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap gap-2">
            {extraRodape}
            <Button type="submit" disabled={pendente || !podeEnviar}>
              {pendente ? <Loader2 className="animate-spin" /> : <Check />}
              {rotulo}
            </Button>
          </div>
        </CardFooter>
      </form>
    </Card>
  )
}

/** Depois que uma ação grava com sucesso, segue para a próxima etapa uma vez. */
function useAoGravar(estado: EstadoGuiado, seguir: (id: string | undefined) => void) {
  useEffect(() => {
    if (estado.ok) seguir(estado.id)
    // `seguir` muda a cada render; só a resposta da ação dispara.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado])
}

function AvisoRascunhoPerdido({ aoRecomecar }: { aoRecomecar: () => void }) {
  return (
    <Alert variant="warning">
      <AlertDescription>
        As respostas anteriores se perderam (a página foi recarregada).{" "}
        <Button type="button" variant="link" className="h-auto p-0" onClick={aoRecomecar}>
          Recomeçar
        </Button>
      </AlertDescription>
    </Alert>
  )
}

// ── Campanha ───────────────────────────────────────────────────────────────

function EtapaFontes({
  fontes,
  campanha,
  tema,
  aoVoltar,
  aoSalvar,
}: Props & { tema: string; aoVoltar: () => void; aoSalvar: (id: string) => void }) {
  const [estado, acao, pendente] = useActionState(guiadoSalvarCampanha, {})
  useAoGravar(estado, (id) => id && aoSalvar(id))
  const [marcadas, setMarcadas] = useState<string[]>(campanha?.fonteIds ?? [])
  const [busca, setBusca] = useState("")
  const visiveis = fontes.filter(
    (f) =>
      marcadas.includes(f.id) ||
      (!f.inativa && (!busca.trim() || semAcento(f.nome.toLowerCase()).includes(semAcento(busca.trim().toLowerCase()))))
  )
  const temaFinal = tema.trim() || campanha?.tema || ""
  return (
    <PassoForm
      titulo="Quais fontes pagadoras participam?"
      ajuda="As empresas cujos trabalhadores votam. Não há votação sem fonte: escolha pelo menos uma."
      aoVoltar={aoVoltar}
      acao={acao}
      estado={estado}
      pendente={pendente}
      podeEnviar={marcadas.length > 0 && !!temaFinal}
    >
      <input type="hidden" name="tema" value={temaFinal} />
      {campanha && <input type="hidden" name="campanha_id" value={campanha.id} />}
      {marcadas.map((id) => (
        <input key={id} type="hidden" name="fonte_id" value={id} />
      ))}
      {!temaFinal && <AvisoRascunhoPerdido aoRecomecar={aoVoltar} />}
      <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar fonte" aria-label="Buscar fonte" />
      <div className="grid max-h-72 gap-1 overflow-y-auto rounded-md border p-2">
        {visiveis.length === 0 && <p className="text-muted-foreground p-2 text-sm">Nenhuma fonte encontrada.</p>}
        {visiveis.map((f) => {
          const on = marcadas.includes(f.id)
          return (
            <label key={f.id} className="hover:bg-muted/40 flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm">
              <input
                type="checkbox"
                className="size-4"
                checked={on}
                onChange={() => setMarcadas((m) => (on ? m.filter((x) => x !== f.id) : [...m, f.id]))}
              />
              {f.nome}
              {f.inativa && <Badge variant="outline">Inativa</Badge>}
            </label>
          )
        })}
      </div>
      {marcadas.length > 0 && (
        <p className="text-muted-foreground text-xs">
          {marcadas.length} {marcadas.length === 1 ? "fonte escolhida" : "fontes escolhidas"}.
        </p>
      )}
    </PassoForm>
  )
}

// ── Rodada ─────────────────────────────────────────────────────────────────

function EtapaPeriodo({
  campanha,
  rodada,
  assembleias,
  nome,
  aoVoltar,
  aoSalvar,
}: Props & { nome: string; aoVoltar: () => void; aoSalvar: (id: string) => void }) {
  const [estado, acao, pendente] = useActionState(guiadoSalvarRodada, {})
  useAoGravar(estado, (id) => id && aoSalvar(id))
  const [inicio, setInicio] = useState(rodada?.inicio?.slice(0, 10) ?? "")
  const [termino, setTermino] = useState(rodada?.termino?.slice(0, 10) ?? "")
  const nomeFinal = nome.trim() || rodada?.nome || ""
  const invertido = !!inicio && !!termino && inicio > termino
  // Sem assembleia ainda, o período pode vir da primeira (comum quando a data
  // da assembleia é que está marcada).
  const podeSemPeriodo = assembleias.length === 0
  const [semPeriodo, setSemPeriodo] = useState(podeSemPeriodo && !!rodada && !rodada.inicio && !rodada.termino)
  return (
    <PassoForm
      titulo="Quando começa e quando termina o período da rodada?"
      ajuda="O período anunciado no edital. Todas as assembleias da rodada precisam caber nele; se uma ficar fora, o cadastro oferece ajustar."
      aoVoltar={aoVoltar}
      acao={acao}
      estado={estado}
      pendente={pendente}
      podeEnviar={!!nomeFinal && (semPeriodo || (!!inicio && !!termino && !invertido))}
    >
      <input type="hidden" name="nome" value={nomeFinal} />
      {semPeriodo && <input type="hidden" name="sem_periodo" value="1" />}
      {campanha && <input type="hidden" name="campanha_id" value={campanha.id} />}
      {rodada && <input type="hidden" name="rodada_id" value={rodada.id} />}
      {!semPeriodo && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="g-inicio">Início *</Label>
            <Input id="g-inicio" name="inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="g-termino">Término *</Label>
            <Input id="g-termino" name="termino" type="date" value={termino} min={inicio || undefined} onChange={(e) => setTermino(e.target.value)} />
          </div>
        </div>
      )}
      {!semPeriodo && invertido && <p className="text-destructive text-sm">O término não pode ser antes do início.</p>}
      {podeSemPeriodo && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4" checked={semPeriodo} onChange={(e) => setSemPeriodo(e.target.checked)} />
          <span className="grid gap-0.5">
            Ainda não sei: definir pela primeira assembleia
            <span className="text-muted-foreground text-xs">
              O período da rodada passa a ser o dia (ou os dias) da primeira assembleia cadastrada. Dá para mudar depois.
            </span>
          </span>
        </label>
      )}
    </PassoForm>
  )
}

function EtapaTipos({
  inicial,
  aoVoltar,
  aoContinuar,
}: {
  inicial: Modalidade[]
  aoVoltar: () => void
  aoContinuar: (t: Modalidade[]) => void
}) {
  const [marcados, setMarcados] = useState<Modalidade[]>(inicial)
  return (
    <Passo
      titulo="Que tipo de assembleia esta rodada vai ter?"
      ajuda="Pode marcar mais de um. A resposta decide as próximas perguntas (por exemplo, a lista de aptos só é pedida quando há votação online)."
      aoVoltar={aoVoltar}
      aoContinuar={marcados.length ? () => aoContinuar(MODALIDADES.filter((m) => marcados.includes(m))) : undefined}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        {MODALIDADES.map((m) => {
          const on = marcados.includes(m)
          return (
            <label key={m} className={cn("hover:bg-muted/40 flex cursor-pointer items-start gap-2 rounded-lg border p-3", on && "border-primary")}>
              <input
                type="checkbox"
                className="mt-0.5 size-4"
                checked={on}
                onChange={() => setMarcados((x) => (on ? x.filter((y) => y !== m) : [...x, m]))}
              />
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{ROTULOS_MODALIDADE[m]}</span>
                <span className="text-muted-foreground text-xs">{DESCRICOES_MODALIDADE[m]}</span>
              </span>
            </label>
          )
        })}
      </div>
    </Passo>
  )
}

function EtapaEdital({
  rodada,
  aoVoltar,
  aoContinuar,
}: Props & { aoVoltar: () => void; aoContinuar: () => void }) {
  const [estado, acao, pendente] = useActionState(guiadoEnviarEdital, {})
  useAoGravar(estado, () => aoContinuar())
  return (
    <PassoForm
      titulo="Tem edital?"
      ajuda={
        rodada?.temEdital
          ? "O edital já foi enviado. Envie outro arquivo só se quiser trocar."
          : "Envie agora ou depois, pela aba Divulgação da rodada."
      }
      aoVoltar={aoVoltar}
      acao={acao}
      estado={estado}
      pendente={pendente}
      rotulo="Enviar e continuar"
      extraRodape={
        <Button type="button" variant="outline" onClick={aoContinuar}>
          {rodada?.temEdital ? "Manter o atual" : "Enviar depois"}
        </Button>
      }
    >
      {rodada && <input type="hidden" name="rodada_id" value={rodada.id} />}
      <Input name="edital" type="file" accept="application/pdf" aria-label="Arquivo do edital" />
    </PassoForm>
  )
}

// ── Perguntas ──────────────────────────────────────────────────────────────

function EtapaOpcoes({
  rodadaId,
  pergunta,
  aoVoltar,
  aoSalvar,
}: {
  rodadaId: string
  pergunta: string
  aoVoltar: () => void
  aoSalvar: () => void
}) {
  const [estado, acao, pendente] = useActionState(guiadoCriarPergunta, {})
  useAoGravar(estado, () => aoSalvar())
  const [texto, setTexto] = useState("")
  const opcoes = limparOpcoes(texto)
  return (
    <PassoForm
      titulo="Quais são as opções de resposta?"
      ajuda="Use um modelo ou digite uma opção por linha (no mínimo duas). Se a abstenção precisa constar do resultado, ela tem de ser uma opção."
      aoVoltar={aoVoltar}
      acao={acao}
      estado={estado}
      pendente={pendente}
      podeEnviar={opcoes.length >= 2 && !!pergunta.trim()}
    >
      <input type="hidden" name="rodada_id" value={rodadaId} />
      <input type="hidden" name="pergunta" value={pergunta} />
      {!pergunta.trim() && <AvisoRascunhoPerdido aoRecomecar={aoVoltar} />}
      {pergunta.trim() && <p className="bg-muted/40 rounded-md p-3 text-sm">{pergunta}</p>}
      <div className="flex flex-wrap gap-2">
        {MODELOS_OPCOES.map((m) => (
          <Button key={m.rotulo} type="button" variant="outline" size="sm" onClick={() => setTexto(m.opcoes.join("\n"))}>
            {m.rotulo}
          </Button>
        ))}
      </div>
      <Textarea name="opcoes" rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Opções, uma por linha" />
      <p className="text-muted-foreground text-xs">
        {opcoes.length} {opcoes.length === 1 ? "opção" : "opções"}
        {opcoes.length < 2 ? " — faltam " + (2 - opcoes.length) : ""}
      </p>
    </PassoForm>
  )
}

function ListaPerguntas({ perguntas }: { perguntas: Props["perguntas"] }) {
  if (perguntas.length === 0) return <p className="text-muted-foreground text-sm">Nenhuma pergunta cadastrada ainda.</p>
  return (
    <ol className="grid gap-2 text-sm">
      {perguntas.map((p, i) => (
        <li key={p.id} className="rounded-md border p-2">
          <p className="font-medium">
            {i + 1}. {p.pergunta ?? "(sem texto)"}
          </p>
          <p className={cn("text-xs", p.opcoes.length < 2 ? "text-destructive" : "text-muted-foreground")}>
            {p.opcoes.length ? p.opcoes.join(" · ") : "Sem opções"}
            {p.opcoes.length < 2 && " — precisa de pelo menos duas opções"}
          </p>
        </li>
      ))}
    </ol>
  )
}

function PerguntasTravadas({
  perguntas,
  motivoPerguntas,
  aoVoltar,
  aoContinuar,
}: Props & { aoVoltar: () => void; aoContinuar: () => void }) {
  return (
    <Passo titulo="Perguntas da votação" ajuda={motivoPerguntas ?? undefined} aoVoltar={aoVoltar} aoContinuar={aoContinuar}>
      <ListaPerguntas perguntas={perguntas} />
    </Passo>
  )
}

// ── Assembleias ────────────────────────────────────────────────────────────

function EtapaTipoAssembleia({
  opcoes,
  valor,
  aoVoltar,
  aoContinuar,
}: {
  opcoes: Modalidade[]
  valor: Modalidade | null
  aoVoltar: () => void
  aoContinuar: (m: Modalidade) => void
}) {
  const [m, setM] = useState<Modalidade | null>(valor ?? (opcoes.length === 1 ? opcoes[0] : null))
  return (
    <Passo
      titulo="Que tipo é esta assembleia?"
      aoVoltar={aoVoltar}
      aoContinuar={m ? () => aoContinuar(m) : undefined}
    >
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo da assembleia">
        {opcoes.map((x) => (
          <label key={x} className={cn("hover:bg-muted/40 flex cursor-pointer items-start gap-2 rounded-lg border p-3", m === x && "border-primary")}>
            <input type="radio" name="g-modalidade" className="mt-0.5 size-4" checked={m === x} onChange={() => setM(x)} />
            <span className="grid gap-0.5">
              <span className="text-sm font-medium">{ROTULOS_MODALIDADE[x]}</span>
              <span className="text-muted-foreground text-xs">{DESCRICOES_MODALIDADE[x]}</span>
            </span>
          </label>
        ))}
      </div>
    </Passo>
  )
}

function EtapaDatas({
  rodada,
  rascunho,
  setRascunho,
  aoVoltar,
  aoContinuar,
}: {
  rodada: Props["rodada"]
  rascunho: RascunhoAssembleia
  setRascunho: React.Dispatch<React.SetStateAction<RascunhoAssembleia>>
  aoVoltar: () => void
  aoContinuar: () => void
}) {
  const set = (campo: keyof RascunhoAssembleia, v: string) => setRascunho((r) => ({ ...r, [campo]: v }))
  const termino = rascunho.data_termino || rascunho.data_inicio
  const invertido = !!rascunho.data_inicio && !!termino && termino < rascunho.data_inicio
  const ajuste =
    rodada && rascunho.data_inicio
      ? periodoQueCobre({ inicio: rodada.inicio, termino: rodada.termino }, { inicio: rascunho.data_inicio, termino })
      : null
  const reuniao = rascunho.modalidade === "reuniao"
  return (
    <Passo
      titulo={reuniao ? "Quando foi (ou vai ser) a reunião?" : "Quando a assembleia abre e quando fecha?"}
      ajuda={
        reuniao
          ? "Informe o dia. O término, em branco, é o mesmo dia."
          : "Em branco, a hora de início é 0h e a de término, 23h59."
      }
      aoVoltar={aoVoltar}
      aoContinuar={
        rascunho.modalidade && rascunho.data_inicio && !invertido && (!ajuste || rascunho.ajustarPeriodo)
          ? () => {
              if (!rascunho.data_termino) setRascunho((r) => ({ ...r, data_termino: r.data_inicio }))
              aoContinuar()
            }
          : undefined
      }
    >
      {!rascunho.modalidade && <AvisoRascunhoPerdido aoRecomecar={aoVoltar} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="g-di">Dia de início *</Label>
          <Input id="g-di" type="date" value={rascunho.data_inicio} onChange={(e) => set("data_inicio", e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="g-hi">Hora de início</Label>
          <Input id="g-hi" type="time" value={rascunho.hora_inicio} onChange={(e) => set("hora_inicio", e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="g-dt">Dia de término</Label>
          <Input
            id="g-dt"
            type="date"
            value={rascunho.data_termino}
            min={rascunho.data_inicio || undefined}
            onChange={(e) => set("data_termino", e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="g-ht">Hora de término</Label>
          <Input id="g-ht" type="time" value={rascunho.hora_termino} onChange={(e) => set("hora_termino", e.target.value)} />
        </div>
      </div>
      {invertido && <p className="text-destructive text-sm">O término não pode ser antes do início.</p>}
      {rodada && (!rodada.inicio || !rodada.termino) && rascunho.data_inicio && !invertido && (
        <Alert variant="info">
          <AlertDescription>
            A rodada ainda não tem período: ele passa a ser {formatarData(rodada.inicio ?? rascunho.data_inicio)} a{" "}
            {formatarData(rodada.termino ?? termino)}, o desta assembleia.
          </AlertDescription>
        </Alert>
      )}
      {ajuste && !invertido && (
        <Alert variant="warning">
          <AlertDescription className="grid gap-2">
            <span>
              Esta data fica fora do período da rodada ({formatarData(rodada?.inicio ?? null)} a{" "}
              {formatarData(rodada?.termino ?? null)}).
            </span>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4"
                checked={rascunho.ajustarPeriodo}
                onChange={(e) => setRascunho((r) => ({ ...r, ajustarPeriodo: e.target.checked }))}
              />
              Ajustar o período da rodada para {formatarData(ajuste.inicio)} a {formatarData(ajuste.termino)}
            </label>
            {!rascunho.ajustarPeriodo && <span>Sem ajustar o período, mude a data desta assembleia.</span>}
          </AlertDescription>
        </Alert>
      )}
    </Passo>
  )
}

function EtapaDetalhes({
  rodadaId,
  rascunho,
  setRascunho,
  aoVoltar,
  aoSalvar,
}: {
  rodadaId: string
  rascunho: RascunhoAssembleia
  setRascunho: React.Dispatch<React.SetStateAction<RascunhoAssembleia>>
  aoVoltar: () => void
  aoSalvar: (id: string) => void
}) {
  const [estado, acao, pendente] = useActionState(guiadoCriarAssembleia, {})
  useAoGravar(estado, (id) => id && aoSalvar(id))
  const m = rascunho.modalidade
  const set = <K extends keyof RascunhoAssembleia>(campo: K, v: RascunhoAssembleia[K]) =>
    setRascunho((r) => ({ ...r, [campo]: v }))
  const futura = !!rascunho.data_inicio && rascunho.data_inicio > hojeISO()
  const faltaResposta = m === "reuniao" && rascunho.jaAconteceu === null
  const jaAconteceuMasFutura = m === "reuniao" && rascunho.jaAconteceu === true && futura
  const salaIncompleta = !!rascunho.sala_link && (!rascunho.sala_data || !rascunho.sala_hora)

  return (
    <PassoForm
      titulo={
        m === "reuniao"
          ? "A reunião já aconteceu?"
          : m && temVotoOnline(m)
            ? "Detalhes da votação online"
            : "Detalhes da assembleia presencial"
      }
      ajuda={
        m === "reuniao"
          ? "Se já aconteceu, o próximo passo é lançar o resultado e anexar a ata."
          : "Revise e grave a assembleia."
      }
      aoVoltar={aoVoltar}
      acao={acao}
      estado={estado}
      pendente={pendente}
      rotulo="Gravar a assembleia"
      podeEnviar={!!m && !!rascunho.nome.trim() && !faltaResposta && !jaAconteceuMasFutura && !salaIncompleta}
    >
      {!m && <AvisoRascunhoPerdido aoRecomecar={aoVoltar} />}
      <input type="hidden" name="rodada_id" value={rodadaId} />
      <input type="hidden" name="modalidade" value={m ?? ""} />
      <input type="hidden" name="nome" value={rascunho.nome} />
      <input type="hidden" name="descricao" value={rascunho.descricao} />
      <input type="hidden" name="data_inicio" value={rascunho.data_inicio} />
      <input type="hidden" name="data_termino" value={rascunho.data_termino || rascunho.data_inicio} />
      <input type="hidden" name="hora_inicio" value={rascunho.hora_inicio} />
      <input type="hidden" name="hora_termino" value={rascunho.hora_termino} />
      <input type="hidden" name="ajustar_periodo" value={rascunho.ajustarPeriodo ? "1" : ""} />
      <input type="hidden" name="somente_filiados" value={rascunho.somente_filiados ? "on" : ""} />
      <input type="hidden" name="voto_em_separado" value={m && temUrna(m) && rascunho.voto_em_separado ? "on" : ""} />
      <input type="hidden" name="sala_link" value={m && temVotoOnline(m) ? rascunho.sala_link : ""} />
      <input type="hidden" name="sala_data" value={m && temVotoOnline(m) && rascunho.sala_link ? rascunho.sala_data : ""} />
      <input type="hidden" name="sala_hora" value={m && temVotoOnline(m) && rascunho.sala_link ? rascunho.sala_hora : ""} />

      {m && (
        <p className="text-muted-foreground text-sm">
          <strong className="text-foreground">{rascunho.nome}</strong> · {ROTULOS_MODALIDADE[m]} ·{" "}
          {formatarData(rascunho.data_inicio)}
          {rascunho.hora_inicio ? ` ${rascunho.hora_inicio}` : ""}
          {(rascunho.data_termino || rascunho.data_inicio) !== rascunho.data_inicio || rascunho.hora_termino
            ? ` a ${formatarData(rascunho.data_termino || rascunho.data_inicio)}${rascunho.hora_termino ? ` ${rascunho.hora_termino}` : ""}`
            : ""}
        </p>
      )}

      {m === "reuniao" && (
        <div className="grid gap-2" role="radiogroup" aria-label="A reunião já aconteceu?">
          {[
            { v: true, t: "Sim, já aconteceu: vou lançar o resultado da ata" },
            { v: false, t: "Ainda não: vai acontecer" },
          ].map((o) => (
            <label key={String(o.v)} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm", rascunho.jaAconteceu === o.v && "border-primary")}>
              <input type="radio" name="g-ja" className="size-4" checked={rascunho.jaAconteceu === o.v} onChange={() => set("jaAconteceu", o.v)} />
              {o.t}
            </label>
          ))}
          {jaAconteceuMasFutura && (
            <p className="text-destructive text-sm">
              A data informada ainda não chegou. Volte e corrija o dia da reunião.
            </p>
          )}
        </div>
      )}

      {m && temUrna(m) && (
        <label className="flex items-start gap-3">
          <Switch checked={rascunho.voto_em_separado} onCheckedChange={(v) => set("voto_em_separado", v)} />
          <span className="grid gap-0.5 text-sm">
            Aceitar voto em separado
            <span className="text-muted-foreground text-xs">
              Quem não está na lista vota em envelope, e a equipe decide depois. Urnas e mesários se cadastram na página da
              assembleia, depois de gravar.
            </span>
          </span>
        </label>
      )}

      <label className="flex items-start gap-3">
        <Switch checked={rascunho.somente_filiados} onCheckedChange={(v) => set("somente_filiados", v)} />
        <span className="grid gap-0.5 text-sm">
          Somente filiados
          <span className="text-muted-foreground text-xs">
            Pleito interno: só filiados votam, e a carência se aplica. Desligado, vota toda a base apta.
          </span>
        </span>
      </label>

      {m && temVotoOnline(m) && (
        <div className="grid gap-3 rounded-lg border p-3">
          <p className="text-sm font-medium">Sala virtual (opcional)</p>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="g-sala">Link</Label>
              <Input id="g-sala" type="url" value={rascunho.sala_link} onChange={(e) => set("sala_link", e.target.value)} placeholder="https://…" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="g-sala-d">Data</Label>
              <Input id="g-sala-d" type="date" value={rascunho.sala_data} onChange={(e) => set("sala_data", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="g-sala-h">Hora</Label>
              <Input id="g-sala-h" type="time" value={rascunho.sala_hora} onChange={(e) => set("sala_hora", e.target.value)} />
            </div>
          </div>
          {salaIncompleta && <p className="text-destructive text-xs">Com o link, informe também a data e a hora.</p>}
        </div>
      )}
    </PassoForm>
  )
}

function EtapaResultado({ rodada, resultado, aoContinuar }: Props & { aoContinuar: () => void }) {
  const [estadoAta, acaoAta, enviandoAta] = useActionState(anexarAtaAction, {})
  const envioAta = useEnvioFormulario(acaoAta, estadoAta)
  const router = useRouter()
  useEffect(() => {
    if (estadoAta.ok) router.refresh()
  }, [estadoAta, router])
  if (!resultado) {
    return (
      <Passo titulo="Resultado da reunião" aoContinuar={aoContinuar}>
        <p className="text-muted-foreground text-sm">Não encontramos a reunião. Siga e lance o resultado pela aba Apuração da assembleia.</p>
      </Passo>
    )
  }
  return (
    <Passo
      titulo={`Resultado da reunião${resultado.nome ? ` — ${resultado.nome}` : ""}`}
      ajuda="Lance, conforme a ata, os presentes e os votos de cada opção, e anexe a ata. Dá para fazer depois, pela aba Apuração da assembleia."
      aoContinuar={aoContinuar}
    >
      {!resultado.disponivel ? (
        <Alert variant="warning">
          <AlertDescription>A reunião ainda não começou pela data cadastrada: o resultado só entra a partir dela.</AlertDescription>
        </Alert>
      ) : (
        <ResultadoReuniaoForm
          assembleiaId={resultado.assembleiaId}
          perguntas={resultado.perguntas}
          presentesInicial={resultado.presentes}
          encerrada={resultado.encerrada}
        />
      )}
      <form action={acaoAta} {...envioAta} className="grid gap-2 rounded-lg border p-3">
        <p className="text-sm font-medium">Ata da reunião {resultado.temAta && <Badge variant="outline">Anexada</Badge>}</p>
        {estadoAta.erro && (
          <Alert variant="destructive">
            <AlertDescription>{estadoAta.erro}</AlertDescription>
          </Alert>
        )}
        <input type="hidden" name="assembleia_id" value={resultado.assembleiaId} />
        <input type="hidden" name="rodada_id" value={rodada?.id ?? ""} />
        <Input name="ata" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" aria-label="Arquivo da ata" />
        <Button type="submit" variant="outline" size="sm" className="w-fit" disabled={enviandoAta}>
          {enviandoAta && <Loader2 className="animate-spin" />}
          {resultado.temAta ? "Trocar a ata" : "Anexar a ata"}
        </Button>
      </form>
    </Passo>
  )
}

function ListaAssembleias({ assembleias }: { assembleias: AssembleiaResumo[] }) {
  if (assembleias.length === 0) return <p className="text-muted-foreground text-sm">Nenhuma assembleia cadastrada ainda.</p>
  return (
    <ul className="grid gap-1.5 text-sm">
      {assembleias.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
          <span className="font-medium">{a.nome ?? "(sem nome)"}</span>
          <Badge variant="outline">{ROTULOS_MODALIDADE[a.modalidade]}</Badge>
          <span className="text-muted-foreground text-xs">
            {formatarData(a.data_inicio)}
            {a.data_termino && a.data_termino !== a.data_inicio ? ` a ${formatarData(a.data_termino)}` : ""}
          </span>
          {a.modalidade === "reuniao" && a.iniciada && (
            <span className="text-muted-foreground text-xs">
              {a.resultadoLancado ? "resultado lançado" : "sem resultado"} · {a.temAta ? "com ata" : "sem ata"}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

// ── Revisão ────────────────────────────────────────────────────────────────

function EtapaRevisao(props: Props & { ir: (e: EtapaGuiado, extra?: { assembleia?: string }) => void }) {
  const { campanha, rodada, perguntas, assembleias, pendencias, ir } = props
  const bloqueia = pendencias.filter((p) => p.gravidade === "bloqueia")
  const atencao = pendencias.filter((p) => p.gravidade === "atencao")
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Revisão</CardTitle>
        <CardDescription>
          {bloqueia.length
            ? "O cadastro ainda está incompleto. Resolva o que falta agora ou depois: a rodada mostra o selo Cadastro incompleto até lá."
            : "Tudo o que é básico está cadastrado."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {pendencias.length > 0 && (
          <ul className="grid gap-2">
            {[...bloqueia, ...atencao].map((p) => (
              <li
                key={p.chave}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm",
                  p.gravidade === "bloqueia" ? "border-destructive/40" : "border-warning/40"
                )}
              >
                <span className="flex items-center gap-2">
                  {p.gravidade === "bloqueia" ? (
                    <CircleAlert className="text-destructive size-4" />
                  ) : (
                    <TriangleAlert className="text-warning-fg size-4" />
                  )}
                  {p.texto}
                </span>
                {p.onde && rodada ? (
                  // Resolve-se fora do guiado (aba da rodada, urnas, apuração): abre ao lado.
                  <Button size="sm" variant="outline" asChild>
                    <Link href={hrefPendencia(p, rodada.id)} target="_blank">
                      Resolver
                    </Link>
                  </Button>
                ) : (
                  p.etapa !== "revisao" && (
                    <Button size="sm" variant="outline" onClick={() => ir(p.etapa, p.assembleiaId ? { assembleia: p.assembleiaId } : {})}>
                      Resolver
                    </Button>
                  )
                )}
              </li>
            ))}
          </ul>
        )}
        <dl className="grid gap-3 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Campanha</dt>
          <dd>{campanha?.tema ?? "—"}</dd>
          <dt className="text-muted-foreground">Rodada</dt>
          <dd>
            {rodada?.nome ?? "—"}
            {rodada?.inicio && rodada.termino && ` · ${formatarData(rodada.inicio)} a ${formatarData(rodada.termino)}`}
            {rodada && ` · edital ${rodada.temEdital ? "enviado" : "não enviado"}`}
          </dd>
          <dt className="text-muted-foreground">Perguntas</dt>
          <dd>
            <ListaPerguntas perguntas={perguntas} />
          </dd>
          <dt className="text-muted-foreground">Aptos</dt>
          <dd>{(rodada?.aptos ?? 0).toLocaleString("pt-BR")}</dd>
          <dt className="text-muted-foreground">Assembleias</dt>
          <dd>
            <ListaAssembleias assembleias={assembleias} />
          </dd>
        </dl>
      </CardContent>
      <CardFooter className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" onClick={() => ir("assembleia-mais")}>
          <ArrowLeft />
          Voltar
        </Button>
        {rodada && (
          <Button asChild>
            <Link href={`${RAIZ}/rodadas/${rodada.id}`}>
              {bloqueia.length ? "Sair e terminar depois" : "Concluir e abrir a rodada"}
              <ArrowRight />
            </Link>
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}
