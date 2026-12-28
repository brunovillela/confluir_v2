"use client"

import { useId, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { BookOpen, Repeat } from "lucide-react"

import { PessoaNome } from "@/components/pessoa-nome"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { type OpcaoPessoa, type TarefaLinha } from "@/lib/db/nucleo"
import { formatarData } from "@/lib/formato"
import {
  ORDENS_TAREFAS,
  ordenarTarefas,
  PRIORIDADES_TAREFA,
  ROTULOS_PAI_TAREFA,
  ROTULOS_PRIORIDADE_TAREFA,
  ROTULOS_RECORRENCIA_TAREFA,
  ROTULOS_SITUACAO_TAREFA,
  type OrdemTarefas,
  type PrioridadeTarefa,
  type SituacaoTarefa,
} from "@/lib/nucleo-constantes"

import { ChecklistTarefa } from "./checklist-tarefa"
import { ConversaTarefa } from "./conversa-tarefa"
import { EtiquetasChips } from "./etiquetas-chips"
import { AcoesTarefa, DesvincularTarefa, IniciarTarefa, ToggleTarefa, type PaiFixo } from "./tarefa-forms"
import { EstadoVazio } from "@/components/estado-vazio"

const CLASSE_SITUACAO: Record<SituacaoTarefa, string> = {
  concluida: "text-muted-foreground",
  atrasada: "border-error/40 bg-error/10 text-error-fg",
  pendente: "border-warning/40 bg-warning/10 text-warning-fg",
}

const CLASSE_PRIORIDADE: Record<PrioridadeTarefa, string> = {
  alta: "border-error/40 bg-error/10 text-error-fg",
  media: "text-foreground",
  baixa: "text-muted-foreground",
}

/** A ordem escolhida fica no navegador e vale para todas as listas de tarefas. */
const CHAVE_ORDEM = "tarefas_ordem"
const EVENTO_ORDEM = "tarefas-ordem"
// Sem acesso ao armazenamento (navegação privada, bloqueio), a escolha vale até recarregar.
let ordemEmMemoria: OrdemTarefas = "prazo"

function lerOrdem(): OrdemTarefas {
  try {
    const salva = localStorage.getItem(CHAVE_ORDEM)
    return salva === "prioridade" || salva === "prazo" ? salva : ordemEmMemoria
  } catch {
    return ordemEmMemoria
  }
}

function assinarOrdem(avisar: () => void): () => void {
  window.addEventListener(EVENTO_ORDEM, avisar)
  window.addEventListener("storage", avisar)
  return () => {
    window.removeEventListener(EVENTO_ORDEM, avisar)
    window.removeEventListener("storage", avisar)
  }
}

function gravarOrdem(nova: OrdemTarefas): void {
  ordemEmMemoria = nova
  try {
    localStorage.setItem(CHAVE_ORDEM, nova)
  } catch {
    // sem armazenamento: a troca não fica lembrada
  }
  window.dispatchEvent(new Event(EVENTO_ORDEM))
}

const ROTA_PAI: Record<"demanda" | "projeto" | "anomalia", string> = {
  demanda: "/painel/ferramentas/demandas",
  projeto: "/painel/ferramentas/projetos",
  anomalia: "/painel/ferramentas/anomalias",
}

/**
 * Tabela de tarefas. Com `pai` fixo (dentro de uma Demanda/Anomalia) esconde a
 * coluna de vínculo; sem ele (lista global) mostra a que pai cada tarefa pertence.
 * Ordena por prazo ou por prioridade (escolha lembrada no navegador).
 */
export function TarefasLista({
  tarefas,
  pai,
  vazio = "Nenhuma tarefa.",
  desvincular = false,
  iniciar = false,
  pessoas,
}: {
  tarefas: TarefaLinha[]
  pai?: PaiFixo
  vazio?: string
  /** Com `pai`: botão para tirar a tarefa da demanda/projeto (ela fica avulsa). */
  desvincular?: boolean
  /** Mostra quais estão em andamento, com o botão Iniciar nas abertas. */
  iniciar?: boolean
  /** Com a lista de responsáveis possíveis, cada linha ganha Editar e Excluir. */
  pessoas?: OpcaoPessoa[]
}) {
  // O servidor não conhece a escolha do navegador: lá, e na hidratação, é o prazo.
  const ordem = useSyncExternalStore(assinarOrdem, lerOrdem, () => "prazo" as const)
  // Filtro de prioridade: vale só nesta tela (não fica lembrado, para não esconder tarefas depois).
  const [prioridade, setPrioridade] = useState<PrioridadeTarefa | "todas">("todas")
  const idPrioridade = useId()
  const idOrdem = useId()

  if (tarefas.length === 0) {
    return (
      <EstadoVazio>{vazio}</EstadoVazio>
    )
  }
  const contagem = (p: PrioridadeTarefa) => tarefas.filter((t) => t.prioridade === p).length
  const filtradas = prioridade === "todas" ? tarefas : tarefas.filter((t) => t.prioridade === prioridade)
  const ordenadas = ordenarTarefas(filtradas, ordem)
  const opcoes = [
    { valor: "todas" as const, rotulo: `Todas (${tarefas.length})` },
    ...PRIORIDADES_TAREFA.map((p) => ({ valor: p, rotulo: `${ROTULOS_PRIORIDADE_TAREFA[p]} (${contagem(p)})` })),
  ]
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground" id={idPrioridade}>
            Prioridade
          </span>
          <div className="bg-muted inline-flex flex-wrap rounded-md p-0.5" role="group" aria-labelledby={idPrioridade}>
            {opcoes.map((o) => (
              // eslint-disable-next-line no-restricted-syntax -- segmento de alternador próprio (aria-pressed): não parece botão
              <button
                key={o.valor}
                type="button"
                onClick={() => setPrioridade(o.valor)}
                aria-pressed={prioridade === o.valor}
                className={`rounded px-2 py-1 transition-colors ${
                  prioridade === o.valor
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {o.rotulo}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground" id={idOrdem}>
            Ordenar por
          </span>
          <div className="bg-muted inline-flex rounded-md p-0.5" role="group" aria-labelledby={idOrdem}>
            {ORDENS_TAREFAS.map((o) => (
              // eslint-disable-next-line no-restricted-syntax -- segmento de alternador próprio (aria-pressed): não parece botão
              <button
                key={o}
                type="button"
                onClick={() => gravarOrdem(o)}
                aria-pressed={ordem === o}
                className={`rounded px-2 py-1 transition-colors ${
                  ordem === o ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {o === "prazo" ? "Prazo" : "Prioridade"}
              </button>
            ))}
          </div>
        </div>
      </div>
      {ordenadas.length === 0 ? (
        <EstadoVazio>
          Nenhuma tarefa com prioridade{" "}
          {prioridade === "todas" ? "" : ROTULOS_PRIORIDADE_TAREFA[prioridade].toLowerCase()} nesta lista.
        </EstadoVazio>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10" />
              <TableHead>Tarefa</TableHead>
              <TableHead>Responsável</TableHead>
              <TableHead>Prazo</TableHead>
              <TableHead>Prioridade</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead className="w-px"><span className="sr-only">Ações</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ordenadas.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="py-1">
                  <ToggleTarefa tarefaId={t.id} concluido={t.concluido} pai={pai} />
                </TableCell>
                <TableCell className="max-w-80">
                  <span
                    className={`line-clamp-2 ${t.concluido ? "text-muted-foreground line-through" : ""}`}
                  >
                    {t.titulo ?? "(sem título)"}
                    {t.procedimentoId && (
                      <a
                        href={`/painel/perfil/tarefas/procedimento/${t.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary ml-1.5 inline-flex align-[-2px] hover:opacity-80"
                        title={`Procedimento: ${t.procedimentoNome ?? "abrir"}`}
                        aria-label={`Abrir o procedimento ${t.procedimentoNome ?? ""}`.trim()}
                      >
                        <BookOpen className="size-3.5" />
                      </a>
                    )}
                    {t.recorrencia && (
                      <span
                        className="text-muted-foreground ml-1.5 inline-flex align-[-2px]"
                        title={`Repete: ${ROTULOS_RECORRENCIA_TAREFA[t.recorrencia].toLowerCase()}`}
                      >
                        <Repeat
                          className="size-3.5"
                          role="img"
                          aria-label={`Repete: ${ROTULOS_RECORRENCIA_TAREFA[t.recorrencia].toLowerCase()}`}
                        />
                      </span>
                    )}
                  </span>
                  {!pai && <OrigemDaTarefa tarefa={t} />}
                  <EtiquetasChips etiquetas={t.etiquetas} className="mt-1" />
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm">
                  {t.demandadoNome ? <PessoaNome nome={t.demandadoNome} fotoUrl={t.demandadoFotoUrl} /> : "—"}
                </TableCell>
                <TableCell className="whitespace-nowrap text-sm">
                  {t.prazo ? formatarData(t.prazo) : "—"}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={CLASSE_PRIORIDADE[t.prioridade]}>
                    {ROTULOS_PRIORIDADE_TAREFA[t.prioridade]}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1.5">
                    {/* Em andamento toma o lugar de Pendente; a atrasada mostra as duas. */}
                    {!(iniciar && t.emAndamento && t.situacao === "pendente") && (
                      <Badge variant="outline" className={CLASSE_SITUACAO[t.situacao]}>
                        {ROTULOS_SITUACAO_TAREFA[t.situacao]}
                      </Badge>
                    )}
                    {iniciar && t.emAndamento && (
                      <Badge variant="outline" className="border-primary/40 text-primary">
                        Em andamento
                      </Badge>
                    )}
                    {iniciar && !t.concluido && (
                      <IniciarTarefa tarefaId={t.id} titulo={t.titulo} emAndamento={t.emAndamento} />
                    )}
                  </div>
                </TableCell>
                <TableCell className="py-1">
                  <div className="flex items-center justify-end">
                    <ChecklistTarefa tarefaId={t.id} titulo={t.titulo} total={t.checklist.total} feitos={t.checklist.feitos} />
                    <ConversaTarefa tarefaId={t.id} titulo={t.titulo} quantidade={t.mensagens} />
                    {pessoas && (
                      <AcoesTarefa
                        tarefa={t}
                        pessoas={pessoas}
                        irmas={
                          t.paiTipo
                            ? tarefas
                                .filter((o) => o.id !== t.id && o.paiTipo === t.paiTipo && o.paiId === t.paiId && o.paiNome === t.paiNome)
                                .map((o) => ({ id: o.id, titulo: o.titulo }))
                            : []
                        }
                      />
                    )}
                    {pai && desvincular && <DesvincularTarefa tarefaId={t.id} titulo={t.titulo} pai={pai} />}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )
}

/**
 * De onde vem a tarefa (26/11/2026): o projeto, a demanda ou a anomalia, em
 * letra menor e mais clara logo abaixo do título. Com o id, o nome leva à
 * página; só com o nome (quem não tem a permissão da área), sem link; sem
 * nome (anomalia para quem não a vê), só o tipo.
 */
function OrigemDaTarefa({ tarefa: t }: { tarefa: TarefaLinha }) {
  if (!t.paiTipo) return null
  const rotulo = <span className="text-muted-foreground/80">{ROTULOS_PAI_TAREFA[t.paiTipo]}:</span>
  return (
    <span className="text-muted-foreground mt-0.5 block truncate text-xs" title={t.paiNome ?? undefined}>
      {t.paiId && t.paiNome ? (
        <Link href={`${ROTA_PAI[t.paiTipo]}/${t.paiId}`} className="hover:text-primary hover:underline">
          {rotulo} {t.paiNome}
        </Link>
      ) : t.paiNome ? (
        <>
          {rotulo} {t.paiNome}
        </>
      ) : (
        ROTULOS_PAI_TAREFA[t.paiTipo]
      )}
    </span>
  )
}
