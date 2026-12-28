"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  atualizarDemanda,
  concluirTarefasPendentes,
  criarDemanda,
  definirSituacaoDemanda,
  excluirDemanda,
  obterDemanda,
  type DadosDemanda,
} from "@/lib/db/nucleo"
import { situacaoCalculada } from "@/lib/db/demanda-situacao"
import {
  recusaDaSituacaoDaDemanda,
  sincronizarAtendimentoDaDemanda,
} from "@/lib/db/portal-atendimentos"
import {
  SITUACOES_DEMANDA,
  type SituacaoDemanda,
} from "@/lib/nucleo-constantes"
import { aplicarModeloNaDemanda, obterModelo } from "@/lib/db/modelos"
import { depoisDaResposta } from "@/lib/db/avisos"
import { avisarPedidoConcluido } from "@/lib/db/pedidos"
import { avisarSituacaoAosSeguidores } from "@/lib/db/seguidores"

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function dataISO(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null
}

function moeda(valor: string): number | null {
  if (!valor) return null
  const n = Number(valor.replace(",", "."))
  return Number.isFinite(n) && n >= 0 ? n : null
}

function situacao(valor: string): SituacaoDemanda {
  return (SITUACOES_DEMANDA as readonly string[]).includes(valor)
    ? (valor as SituacaoDemanda)
    : "A fazer"
}

/** A situação não vem do formulário: segue as tarefas (lib/db/demanda-situacao). */
function lerDados(formData: FormData): Omit<DadosDemanda, "situacao"> {
  return {
    nome: texto(formData, "nome"),
    descricao: texto(formData, "descricao") || null,
    prazo: dataISO(texto(formData, "prazo")),
    orcamento: moeda(texto(formData, "orcamento")),
    membro_responsavel_id: texto(formData, "membro_responsavel_id") || null,
  }
}

export async function criarDemandaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("ferramentas_demandas")
  const dados = lerDados(formData)
  if (!dados.nome) return { erro: "Informe o nome da demanda." }

  // "Criar a partir de um modelo": confere tudo antes de criar a demanda.
  const usarModelo = texto(formData, "usar_modelo") === "1"
  const modeloId = texto(formData, "modelo_id")
  const referencia = dataISO(texto(formData, "referencia"))
  if (usarModelo) {
    if (!modeloId) return { erro: "Escolha o modelo." }
    if (!referencia) return { erro: "Informe a data de referência (o dia do evento ou da entrega)." }
    if ((await obterModelo(modeloId))?.tipo !== "demanda") return { erro: "Modelo não encontrado. Atualize a página e escolha de novo." }
    dados.prazo ??= referencia
  }

  const { id, erro } = await criarDemanda({ ...dados, situacao: "A fazer" }, sessao.usuario.id)
  if (erro || !id) return { erro: erro ?? "Falha ao criar a demanda." }
  if (usarModelo && referencia) {
    const r = await aplicarModeloNaDemanda(modeloId, id, referencia, texto(formData, "responsavel_tarefas") || null, String(sessao.usuario.id))
    if (r.erro) {
      // A demanda já existe: abre a página dela com o aviso (tentar de novo aqui criaria outra).
      console.error("Nova demanda a partir de modelo, incompleta:", r.erro)
      revalidatePath("/painel/ferramentas/demandas")
      redirect(`/painel/ferramentas/demandas/${id}?modelo=incompleto`)
    }
  }
  revalidatePath("/painel/ferramentas/demandas")
  redirect(`/painel/ferramentas/demandas/${id}?salvo=1`)
}

/**
 * Só o CRIADOR apaga a própria demanda.
 *
 * Exceção para as linhas antigas: elas nasceram antes da coluna `criado_por`
 * existir (vieram do Bubble), e sem uma saída ficariam impossíveis de remover.
 * Nesses casos quem responde pela demanda — o responsável — assume o papel.
 */
export async function excluirDemandaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("ferramentas_demandas")
  const id = texto(formData, "demanda_id")
  if (!id) return { erro: "Demanda inválida." }

  const demanda = await obterDemanda(id)
  if (!demanda) return { erro: "Demanda não encontrada." }

  const eu = sessao.usuario.id
  const podeApagar = demanda.criadoPorId
    ? demanda.criadoPorId === eu
    : demanda.responsavelId === eu

  if (!podeApagar) {
    return {
      erro: demanda.criadoPorId
        ? "Só quem criou a demanda pode excluí-la."
        : "Esta demanda não registra quem a criou (é anterior ao sistema atual). Só o responsável por ela pode excluí-la.",
    }
  }

  const { erro } = await excluirDemanda(id)
  if (erro) return { erro }

  revalidatePath("/painel/ferramentas/demandas")
  redirect("/painel/ferramentas/demandas?excluida=1")
}

export async function atualizarDemandaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("ferramentas_demandas")
  const id = texto(formData, "demanda_id")
  if (!id) return { erro: "Demanda inválida." }
  const dados = lerDados(formData)
  if (!dados.nome) return { erro: "Informe o nome da demanda." }

  const { erro } = await atualizarDemanda(id, dados)
  if (erro) return { erro }
  revalidatePath("/painel/ferramentas/demandas")
  revalidatePath(`/painel/ferramentas/demandas/${id}`)
  redirect(`/painel/ferramentas/demandas/${id}?salvo=1`)
}

/** A lista de Atendimentos do painel mostra a situação que a Demanda pode ter mudado. */
function revalidarAtendimento() {
  revalidatePath("/painel/filiados/atendimentos", "layout")
}

/** Mover no quadro de demandas. */
export async function definirSituacaoDemandaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("ferramentas_demandas")
  const id = texto(formData, "demanda_id")
  const nova = situacao(texto(formData, "situacao"))
  if (!id) return { erro: "Demanda inválida." }

  // Demanda que nasceu de uma solicitação do portal: a situação conversa com
  // a dela (A13) — "Feito" só respondendo ao filiado; "Fazendo" avisa que a
  // equipe começou.
  const recusa = await recusaDaSituacaoDaDemanda(id, nova)
  if (recusa) return { erro: recusa }

  // Com tarefas, a situação é a delas. Só "Feito" passa, porque conclui as abertas.
  if (nova !== "Feito") {
    const { situacao: atual, totalTarefas } = await situacaoCalculada(id)
    if (totalTarefas > 0 && atual !== nova) {
      return {
        erro: "A situação desta demanda segue as tarefas dela. Para mudar, conclua, reabra ou ponha em andamento uma tarefa.",
      }
    }
  }

  const { erro } = await definirSituacaoDemanda(id, nova)
  if (erro) return { erro }
  depoisDaResposta(() => avisarSituacaoAosSeguidores(id, nova, String(sessao.usuario.id)))
  let concluidas = 0
  if (nova === "Feito") {
    depoisDaResposta(() => avisarPedidoConcluido(id))
    const r = await concluirTarefasPendentes({ demandaId: id })
    if (r.erro) return { erro: r.erro }
    concluidas = r.concluidas
  }
  await sincronizarAtendimentoDaDemanda(id, nova)
  revalidarAtendimento()
  revalidatePath("/painel/ferramentas/demandas")
  revalidatePath(`/painel/ferramentas/demandas/${id}`)
  revalidatePath("/painel/ferramentas/tarefas")
  return {
    ok: concluidas
      ? `Situação atualizada. ${concluidas === 1 ? "1 tarefa foi concluída" : `${concluidas} tarefas foram concluídas`} junto.`
      : "Situação atualizada.",
  }
}
