"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  atualizarCampanha,
  atualizarRodada,
  criarAssembleia,
  criarCampanha,
  criarPergunta,
  criarRodada,
  listarAssembleiasDaRodada,
  obterCampanha,
  obterRodada,
  subirArquivoAssembleias,
  validarEdicaoAssembleias,
  validarEdicaoPerguntas,
  validarJanelaDaAssembleia,
  validarPeriodoDaRodada,
} from "@/lib/db/assembleias"
import { dataISO, lerDadosAssembleia } from "@/lib/votacao-assembleia-dados"
import { limparOpcoes, periodoQueCobre } from "@/lib/votacao-guiado"

/**
 * Ações do cadastro guiado (Onda 1). Cada etapa grava na hora e devolve o id
 * do que criou, para o assistente seguir sem sair da tela. As regras são as
 * mesmas do cadastro completo: mesmas funções do banco e mesmos validadores.
 */
export type EstadoGuiado = EstadoForm & { id?: string }

const RAIZ = "/painel/representacao/votacoes"

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function revalidar(rodadaId?: string, campanhaId?: string) {
  revalidatePath(RAIZ)
  if (campanhaId) revalidatePath(`${RAIZ}/campanhas/${campanhaId}`)
  if (rodadaId) revalidatePath(`${RAIZ}/rodadas/${rodadaId}`)
}

/** Etapas 1 e 2: tema e fontes pagadoras (cria ou atualiza a campanha). */
export async function guiadoSalvarCampanha(_prev: EstadoGuiado, formData: FormData): Promise<EstadoGuiado> {
  await requirePermissao("assembleias")
  const tema = texto(formData, "tema")
  if (!tema) return { erro: "Informe o tema da campanha." }
  const fonteIds = formData.getAll("fonte_id").map(String).filter(Boolean)
  if (fonteIds.length === 0) return { erro: "Escolha pelo menos uma fonte pagadora: não há votação sem fonte." }
  const id = texto(formData, "campanha_id")
  if (id) {
    const atual = await obterCampanha(id)
    if (!atual) return { erro: "Campanha não encontrada." }
    const { erro } = await atualizarCampanha(id, { tema, finalizado: atual.finalizado, fonteIds })
    if (erro) return { erro }
    revalidar(undefined, id)
    return { ok: "Campanha salva.", id }
  }
  const { id: novoId, erro } = await criarCampanha({ tema, fonteIds })
  if (erro || !novoId) return { erro: erro ?? "Falha ao criar a campanha." }
  revalidar(undefined, novoId)
  return { ok: "Campanha criada.", id: novoId }
}

/**
 * Etapas 4 e 5: nome e período (cria a rodada ou atualiza os dois campos).
 * Com `sem_periodo`, a rodada nasce sem período e a primeira assembleia o define.
 */
export async function guiadoSalvarRodada(_prev: EstadoGuiado, formData: FormData): Promise<EstadoGuiado> {
  await requirePermissao("assembleias")
  const campanhaId = texto(formData, "campanha_id")
  const nome = texto(formData, "nome")
  if (!nome) return { erro: "Informe o nome da rodada." }
  const semPeriodo = texto(formData, "sem_periodo") === "1"
  const inicio = semPeriodo ? null : dataISO(texto(formData, "inicio"))
  const termino = semPeriodo ? null : dataISO(texto(formData, "termino"))
  if (!semPeriodo) {
    if (!inicio || !termino) return { erro: "Informe o início e o término do período da rodada." }
    if (inicio > termino) return { erro: "O término do período não pode ser antes do início." }
  }

  const id = texto(formData, "rodada_id")
  if (id) {
    const atual = await obterRodada(id)
    if (!atual) return { erro: "Rodada não encontrada." }
    if (semPeriodo && (await listarAssembleiasDaRodada(id)).linhas.length > 0) {
      return { erro: "Esta rodada já tem assembleia: informe o período." }
    }
    const fora = await validarPeriodoDaRodada(id, inicio, termino)
    if (fora) return { erro: fora }
    const { erro } = await atualizarRodada(id, {
      nome,
      descricao: atual.descricao,
      inicio,
      termino,
      video_indicativo_url: atual.video_indicativo_url,
    })
    if (erro) return { erro }
    revalidar(id, atual.campanha_id ?? undefined)
    return { ok: "Rodada salva.", id }
  }
  if (!campanhaId) return { erro: "Campanha inválida." }
  const { id: novoId, erro } = await criarRodada({
    campanha_id: campanhaId,
    nome,
    descricao: null,
    inicio,
    termino,
    clausula_filiacao_coletiva: false,
    filiacao_coletiva_dias: null,
  })
  if (erro || !novoId) return { erro: erro ?? "Falha ao criar a rodada." }
  revalidar(novoId, campanhaId)
  return { ok: "Rodada criada.", id: novoId }
}

/** Etapa 7: edital da rodada (PDF). */
export async function guiadoEnviarEdital(_prev: EstadoGuiado, formData: FormData): Promise<EstadoGuiado> {
  await requirePermissao("assembleias")
  const id = texto(formData, "rodada_id")
  const atual = id ? await obterRodada(id) : null
  if (!atual) return { erro: "Rodada não encontrada." }
  const edital = formData.get("edital")
  if (!(edital instanceof File) || edital.size === 0) return { erro: "Escolha o arquivo do edital." }
  const { caminho, erro } = await subirArquivoAssembleias(`rodadas/${id}/edital`, edital)
  if (erro || !caminho) return { erro: erro ?? "Falha ao enviar o edital." }
  const r = await atualizarRodada(id, {
    nome: atual.nome ?? "Rodada",
    descricao: atual.descricao,
    inicio: atual.inicio,
    termino: atual.termino,
    video_indicativo_url: atual.video_indicativo_url,
    edital_url: caminho,
  })
  if (r.erro) return { erro: r.erro }
  revalidar(id, atual.campanha_id ?? undefined)
  return { ok: "Edital enviado.", id }
}

/** Etapas 8 e 9: pergunta com as opções (no mínimo duas). */
export async function guiadoCriarPergunta(_prev: EstadoGuiado, formData: FormData): Promise<EstadoGuiado> {
  await requirePermissao("assembleias")
  const rodadaId = texto(formData, "rodada_id")
  if (!rodadaId) return { erro: "Rodada inválida." }
  const pergunta = texto(formData, "pergunta")
  if (!pergunta) return { erro: "Escreva a pergunta." }
  const opcoes = limparOpcoes(String(formData.get("opcoes") ?? ""))
  if (opcoes.length < 2) return { erro: "Informe pelo menos duas opções de resposta." }
  const bloqueio = await validarEdicaoPerguntas(rodadaId)
  if (bloqueio) return { erro: bloqueio }
  const { erro } = await criarPergunta({ rod_assembleia_id: rodadaId, pergunta, ordem: null, opcoes })
  if (erro) return { erro }
  revalidar(rodadaId)
  return { ok: "Pergunta salva." }
}

/**
 * Etapas 13 a 16: cria a assembleia. Com `ajustar_periodo`, estende antes o
 * período da rodada para cobrir a janela dela (a tela pergunta antes).
 */
export async function guiadoCriarAssembleia(_prev: EstadoGuiado, formData: FormData): Promise<EstadoGuiado> {
  await requirePermissao("assembleias")
  const rodadaId = texto(formData, "rodada_id")
  const rodada = rodadaId ? await obterRodada(rodadaId) : null
  if (!rodada) return { erro: "Rodada não encontrada." }
  const { dados, erro: erroDados } = lerDadosAssembleia(formData)
  if (erroDados || !dados) return { erro: erroDados }
  const reuniao = !dados.online && !dados.urnas_de_votacao

  if (!rodada.inicio || !rodada.termino) {
    // Rodada criada sem período ("Definir pela primeira assembleia"): a janela
    // desta assembleia completa o que falta.
    const r = await atualizarRodada(rodadaId, {
      nome: rodada.nome ?? "Rodada",
      descricao: rodada.descricao,
      inicio: rodada.inicio ?? dados.data_inicio,
      termino: rodada.termino ?? dados.data_termino ?? dados.data_inicio,
      video_indicativo_url: rodada.video_indicativo_url,
    })
    if (r.erro) return { erro: r.erro }
  } else if (texto(formData, "ajustar_periodo") === "1") {
    const novo = periodoQueCobre(
      { inicio: rodada.inicio, termino: rodada.termino },
      { inicio: dados.data_inicio, termino: dados.data_termino }
    )
    if (novo) {
      const fora = await validarPeriodoDaRodada(rodadaId, novo.inicio, novo.termino)
      if (fora) return { erro: fora }
      const r = await atualizarRodada(rodadaId, {
        nome: rodada.nome ?? "Rodada",
        descricao: rodada.descricao,
        inicio: novo.inicio,
        termino: novo.termino,
        video_indicativo_url: rodada.video_indicativo_url,
      })
      if (r.erro) return { erro: r.erro }
    }
  }

  const bloqueio = await validarEdicaoAssembleias(rodadaId, { reuniao })
  if (bloqueio) return { erro: bloqueio }
  const foraDaJanela = await validarJanelaDaAssembleia(rodadaId, dados)
  if (foraDaJanela) return { erro: foraDaJanela }
  const { id, erro } = await criarAssembleia({ rod_assembleia_id: rodadaId, ...dados })
  if (erro || !id) return { erro: erro ?? "Falha ao criar a assembleia." }
  revalidar(rodadaId, rodada.campanha_id ?? undefined)
  revalidatePath(`${RAIZ}/assembleias/[id]`, "page")
  return { ok: "Assembleia criada.", id }
}
