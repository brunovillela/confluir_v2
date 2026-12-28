"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { sincronizarSituacaoDaDemanda } from "@/lib/db/demanda-situacao"
import { concluirTarefasPendentes, definirSituacaoDemanda, demandaDoProjeto } from "@/lib/db/nucleo"
import { rotuloCentroCusto } from "@/lib/centros-custo-rotulo"
import { validarCentroDoDepartamento } from "@/lib/db/contratos"
import { listarCentrosCusto } from "@/lib/db/financeiro"
import { podeAcessar } from "@/lib/permissoes"
import {
  aplicarCentroDoProjetoNasOrdens,
  atualizarProjeto,
  centroDoProjeto,
  projetoTemOrdemPagaOuProcessando,
  criarMarco,
  criarProjeto,
  definirFinalizado,
  definirMarcoConcluido,
  editarMarco,
  excluirMarco,
  transferirDespesa,
  type DadosProjeto,
} from "@/lib/db/projetos"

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

function lerDados(formData: FormData): DadosProjeto {
  return {
    titulo: texto(formData, "titulo"),
    tipo: texto(formData, "tipo") || null,
    detalhamento: texto(formData, "detalhamento") || null,
    orcamento: moeda(texto(formData, "orcamento")),
    inicio: dataISO(texto(formData, "inicio")),
    termino_previsao: dataISO(texto(formData, "termino_previsao")),
    centro_custo_id: texto(formData, "centro_custo_id") || null,
    departamento_id: texto(formData, "departamento_id") || null,
    estrategico: texto(formData, "estrategico") === "1",
  }
}

export async function criarProjetoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("ferramentas_projetos_edicao")
  const dados = lerDados(formData)
  if (!dados.titulo) return { erro: "Informe o título do projeto." }
  if (!dados.tipo) return { erro: "Selecione o tipo do projeto." }
  const erroCentro = await validarCentroDoDepartamento(dados.centro_custo_id, dados.departamento_id)
  if (erroCentro) return { erro: erroCentro }

  const { id, erro } = await criarProjeto(dados)
  if (erro) return { erro }
  revalidatePath("/painel/ferramentas/projetos")
  redirect(`/painel/ferramentas/projetos/${id}?salvo=1`)
}

export async function atualizarProjetoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("ferramentas_projetos_edicao")
  const id = texto(formData, "projeto_id")
  if (!id) return { erro: "Projeto inválido." }
  const dados = lerDados(formData)
  if (!dados.titulo) return { erro: "Informe o título do projeto." }
  if (!dados.tipo) return { erro: "Selecione o tipo do projeto." }

  const centroAntes = await centroDoProjeto(id)
  // Confere o par departamento/centro quando um deles foi escolhido agora; o
  // projeto antigo que guarda um centro sem departamento salva sem perdê-lo.
  if ((dados.centro_custo_id ?? null) !== centroAntes || dados.departamento_id) {
    const erroCentro = await validarCentroDoDepartamento(dados.centro_custo_id, dados.departamento_id)
    if (erroCentro) return { erro: erroCentro }
  }
  // Com ordem em Processando ou paga, o centro (que vai para as ordens) é
  // decisão do Financeiro — a mesma chave da reclassificação da ordem.
  if (
    (dados.centro_custo_id ?? null) !== centroAntes &&
    !podeAcessar(sessao.permissoes, "financeiro_pagamento") &&
    (await projetoTemOrdemPagaOuProcessando(id))
  ) {
    return {
      erro: "Este projeto tem ordem de pagamento em Processando ou paga: o centro de custo só pode ser trocado pelo Financeiro.",
    }
  }
  const { erro } = await atualizarProjeto(id, dados)
  if (erro) return { erro }
  // Centro trocado: as ordens do projeto vão junto (ver aplicarCentroDoProjetoNasOrdens).
  let resumo = ""
  if (dados.centro_custo_id && dados.centro_custo_id !== centroAntes) {
    const centros = await listarCentrosCusto()
    const nome = (cid: string | null) => {
      const c = cid ? centros.find((x) => x.id === cid) : undefined
      return c ? rotuloCentroCusto(c) : "sem centro"
    }
    const r = await aplicarCentroDoProjetoNasOrdens(
      id,
      dados.centro_custo_id,
      sessao.usuario.id,
      `Centro de custo do projeto trocado (${nome(centroAntes)} → ${nome(dados.centro_custo_id)})`
    )
    resumo = `&ordens=${r.trocadas}&ficaram=${r.ficaram.length}`
    if (r.ficaram.length) {
      resumo += `&quais=${encodeURIComponent(
        r.ficaram
          .slice(0, 5)
          .map((f) => `${f.codigo ?? "ordem"}: ${f.motivo}`)
          .join(" | ")
      )}`
    }
    revalidatePath("/painel/financeiro/ordens")
  }
  revalidatePath("/painel/ferramentas/projetos")
  revalidatePath(`/painel/ferramentas/projetos/${id}`)
  redirect(`/painel/ferramentas/projetos/${id}?salvo=1${resumo}`)
}

export async function alternarFinalizadoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("ferramentas_projetos_edicao")
  const id = texto(formData, "projeto_id")
  const finalizado = texto(formData, "finalizado") === "1"
  if (!id) return { erro: "Projeto inválido." }

  const { erro } = await definirFinalizado(id, finalizado)
  if (erro) return { erro }
  // A demanda do projeto acompanha: finalizar conclui as tarefas abertas (a
  // tela avisa antes) e fecha a demanda; ao reabrir, a demanda volta à
  // situação que as tarefas pedem (não as reabre).
  const demanda = await demandaDoProjeto(id)
  if (finalizado) {
    const r = await concluirTarefasPendentes({ projetoId: id, demandaId: demanda?.id ?? null })
    if (r.erro) return { erro: r.erro }
  }
  if (demanda) {
    if (finalizado) await definirSituacaoDemanda(demanda.id, "Feito")
    else await sincronizarSituacaoDaDemanda(demanda.id, String(sessao.usuario.id))
    revalidatePath(`/painel/ferramentas/demandas/${demanda.id}`)
    revalidatePath("/painel/ferramentas/demandas")
  }
  revalidatePath("/painel/ferramentas/tarefas")
  revalidatePath("/painel/ferramentas/projetos")
  revalidatePath(`/painel/ferramentas/projetos/${id}`)
  redirect(`/painel/ferramentas/projetos/${id}?salvo=1`)
}

// ── Marcos (etapas com data) ────────────────────────────────────────────────

function revalidarMarcos(projetoId: string | undefined): void {
  revalidatePath("/painel/ferramentas/projetos")
  if (projetoId) revalidatePath(`/painel/ferramentas/projetos/${projetoId}`)
}

function lerMarco(formData: FormData): { titulo: string; dataPrevista: string | null } {
  return { titulo: texto(formData, "titulo"), dataPrevista: dataISO(texto(formData, "data_prevista")) }
}

export async function criarMarcoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao("ferramentas_projetos_edicao")
  const projetoId = texto(formData, "projeto_id")
  const { titulo, dataPrevista } = lerMarco(formData)
  if (!projetoId) return { erro: "Projeto inválido." }
  if (!titulo) return { erro: "Diga o que deve estar pronto no marco." }
  if (!dataPrevista) return { erro: "Informe a data prevista do marco." }
  const { erro } = await criarMarco(projetoId, { titulo, dataPrevista })
  if (erro) return { erro }
  revalidarMarcos(projetoId)
  return { ok: "Marco criado." }
}

export async function editarMarcoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao("ferramentas_projetos_edicao")
  const id = texto(formData, "marco_id")
  const { titulo, dataPrevista } = lerMarco(formData)
  if (!id) return { erro: "Marco inválido." }
  if (!titulo) return { erro: "Diga o que deve estar pronto no marco." }
  if (!dataPrevista) return { erro: "Informe a data prevista do marco." }
  const { erro, projetoId } = await editarMarco(id, { titulo, dataPrevista })
  if (erro) return { erro }
  revalidarMarcos(projetoId)
  return { ok: "Marco salvo." }
}

export async function alternarMarcoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao("ferramentas_projetos_edicao")
  const id = texto(formData, "marco_id")
  if (!id) return { erro: "Marco inválido." }
  const { erro, projetoId } = await definirMarcoConcluido(id, texto(formData, "concluir") === "1")
  if (erro) return { erro }
  revalidarMarcos(projetoId)
  return { ok: "Marco atualizado." }
}

export async function excluirMarcoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao("ferramentas_projetos_edicao")
  const id = texto(formData, "marco_id")
  if (!id) return { erro: "Marco inválido." }
  const { erro, projetoId } = await excluirMarco(id)
  if (erro) return { erro }
  revalidarMarcos(projetoId)
  return { ok: "Marco excluído." }
}

/** Transfere a compra (com as ordens dela) ou a ordem para outro projeto aberto. */
export async function transferirDespesaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("ferramentas_projetos_edicao")
  const origemId = texto(formData, "origem_id")
  const bruto = texto(formData, "tipo")
  const tipo = bruto === "ordem" ? "ordem" : bruto === "custeio" ? "custeio" : bruto === "viagem" ? "viagem" : "compra"
  const r = await transferirDespesa({
    origemId,
    destinoId: texto(formData, "destino_id"),
    tipo,
    itemId: texto(formData, "item_id"),
    motivo: texto(formData, "motivo"),
    usuarioId: sessao.usuario.id,
  })
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/ferramentas/projetos")
  revalidatePath(`/painel/ferramentas/projetos/${origemId}`)
  return { ok: r.ok }
}
