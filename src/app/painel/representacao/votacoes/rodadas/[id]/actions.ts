"use server"

import { revalidatePath } from "next/cache"

import {
  assembleiaEditavel,
  flagsDaModalidade,
  MODALIDADES,
  MOTIVO_REUNIAO_ENCERRADA,
  temUrna,
} from "@/lib/assembleias-constantes"
import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { conferirLinhaApto, type CamposApto, type LinhaApto } from "@/lib/aptos-linhas"
import { lerAptosDaLista, type LeituraAptos } from "@/lib/db/aptos-lista-ia"
import { criarEnvioLista, MAX_ARQUIVO_LISTA } from "@/lib/db/filiacao-atualizacao-lista"
import { MAX_LINHAS_LISTA } from "@/lib/ia-lista-trabalhadores"
import { limparCpf, validarCpf } from "@/lib/cpf"
import { decodificarCsv, normalizarCabecalho, parseCsv } from "@/lib/csv"
import {
  atualizarAssembleia,
  atualizarApto,
  atualizarPergunta,
  atualizarRodada,
  cadastrarApto,
  criarAssembleia,
  criarOpcao,
  criarPergunta,
  excluirAssembleia,
  excluirOpcao,
  excluirPergunta,
  gravarAtaDaAssembleia,
  importarAptos,
  MOTIVO_ASSEMBLEIA_INICIADA,
  obterRodada,
  prorrogarAssembleia,
  removerApto,
  removerAptosEmMassa,
  situacaoAssembleiaPorId,
  subirArquivoAssembleias,
  validarEdicaoAssembleias,
  validarEdicaoPerguntas,
  validarJanelaDaAssembleia,
  validarPeriodoDaRodada,
  type ResultadoImportacaoAptos,
} from "@/lib/db/assembleias"

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function dataISO(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null
}

/** "14:30" do <input type="time"> → "14:30:00". */
function horaISO(valor: string): string | null {
  return /^\d{2}:\d{2}$/.test(valor) ? `${valor}:00` : null
}

function revalidarRodada(rodadaId: string) {
  revalidatePath(`/painel/representacao/votacoes/rodadas/${rodadaId}`)
  // A página da assembleia (17/10/2026) mostra prorrogação, ata e dados.
  revalidatePath("/painel/representacao/votacoes/assembleias/[id]", "page")
}

// ── Dados da rodada ────────────────────────────────────────────────────────


function inteiroPositivo(v: string | null): number | null {
  const n = Number((v ?? "").replace(/\D/g, ""))
  return Number.isFinite(n) && n > 0 ? n : null
}

export async function salvarRodada(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "rodada_id")
  if (!id) return { erro: "Rodada inválida." }
  const nome = texto(formData, "nome")
  if (!nome) return { erro: "Informe o nome da rodada." }

  const dados: Parameters<typeof atualizarRodada>[1] = {
    nome,
    descricao: texto(formData, "descricao") || null,
    inicio: dataISO(texto(formData, "inicio")),
    termino: dataISO(texto(formData, "termino")),
    video_indicativo_url: texto(formData, "video_indicativo_url") || null,
    clausula_filiacao_coletiva:
      texto(formData, "clausula_filiacao_coletiva") === "on",
    filiacao_coletiva_dias: inteiroPositivo(
      texto(formData, "filiacao_coletiva_dias")
    ),
  }
  // As assembleias já cadastradas têm de continuar dentro do período.
  const foraDoPeriodo = await validarPeriodoDaRodada(id, dados.inicio, dados.termino)
  if (foraDoPeriodo) return { erro: foraDoPeriodo }

  const edital = formData.get("edital")
  if (edital instanceof File && edital.size > 0) {
    const { caminho, erro } = await subirArquivoAssembleias(
      `rodadas/${id}/edital`,
      edital
    )
    if (erro) return { erro }
    dados.edital_url = caminho
  }
  const card = formData.get("card_grafico")
  if (card instanceof File && card.size > 0) {
    const { caminho, erro } = await subirArquivoAssembleias(
      `rodadas/${id}/card`,
      card
    )
    if (erro) return { erro }
    dados.card_grafico_url = caminho
  }

  const { erro } = await atualizarRodada(id, dados)
  if (erro) return { erro }
  revalidarRodada(id)
  return { ok: "Rodada salva." }
}

// ── Perguntas e opções ─────────────────────────────────────────────────────

export async function novaPergunta(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const rodadaId = texto(formData, "rodada_id")
  if (!rodadaId) return { erro: "Rodada inválida." }
  const bloqueio = await validarEdicaoPerguntas(rodadaId)
  if (bloqueio) return { erro: bloqueio }
  const pergunta = texto(formData, "pergunta")
  if (!pergunta) return { erro: "Escreva a pergunta." }
  const ordemBruta = texto(formData, "ordem")
  const ordem = /^\d+$/.test(ordemBruta) ? Number(ordemBruta) : null
  const opcoes = texto(formData, "opcoes")
    .split("\n")
    .map((o) => o.trim())
    .filter((o) => o.length > 0)

  const { erro } = await criarPergunta({
    rod_assembleia_id: rodadaId,
    pergunta,
    ordem,
    opcoes,
  })
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Pergunta criada." }
}

export async function salvarPergunta(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "pergunta_id")
  const rodadaId = texto(formData, "rodada_id")
  const pergunta = texto(formData, "pergunta")
  if (!id || !rodadaId) return { erro: "Pergunta inválida." }
  const bloqueio = await validarEdicaoPerguntas(rodadaId)
  if (bloqueio) return { erro: bloqueio }
  if (!pergunta) return { erro: "Escreva a pergunta." }
  const ordemBruta = texto(formData, "ordem")
  const ordem = /^\d+$/.test(ordemBruta) ? Number(ordemBruta) : null

  const { erro } = await atualizarPergunta(id, { pergunta, ordem })
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Pergunta salva." }
}

export async function removerPergunta(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "pergunta_id")
  const rodadaId = texto(formData, "rodada_id")
  if (!id || !rodadaId) return { erro: "Pergunta inválida." }
  const bloqueio = await validarEdicaoPerguntas(rodadaId)
  if (bloqueio) return { erro: bloqueio }

  const { erro } = await excluirPergunta(id)
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Pergunta excluída." }
}

export async function novaOpcao(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const perguntaId = texto(formData, "pergunta_id")
  const rodadaId = texto(formData, "rodada_id")
  const opcao = texto(formData, "opcao_resposta")
  if (!perguntaId || !rodadaId) return { erro: "Pergunta inválida." }
  const bloqueio = await validarEdicaoPerguntas(rodadaId)
  if (bloqueio) return { erro: bloqueio }
  if (!opcao) return { erro: "Escreva o texto da opção." }

  const { erro } = await criarOpcao({
    pergunta_id: perguntaId,
    opcao_resposta: opcao,
  })
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Opção adicionada." }
}

export async function removerOpcao(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "opcao_id")
  const rodadaId = texto(formData, "rodada_id")
  if (!id || !rodadaId) return { erro: "Opção inválida." }
  const bloqueio = await validarEdicaoPerguntas(rodadaId)
  if (bloqueio) return { erro: bloqueio }

  const { erro } = await excluirOpcao(id)
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Opção excluída." }
}

// ── Assembleias da rodada ──────────────────────────────────────────────────

function dadosAssembleia(formData: FormData): {
  dados?: {
    nome: string
    descricao: string | null
    online: boolean
    urnas_de_votacao: boolean
    voto_em_separado: boolean
    somente_filiados: boolean
    data_inicio: string | null
    data_termino: string | null
    hora_inicio: string | null
    hora_termino: string | null
    sala_link: string | null
    sala_data: string | null
    sala_hora: string | null
  }
  erro?: string
} {
  const nome = texto(formData, "nome")
  if (!nome) return { erro: "Informe o nome da assembleia." }
  const modalidadeBruta = texto(formData, "modalidade")
  const modalidade = (MODALIDADES as readonly string[]).includes(
    modalidadeBruta
  )
    ? (modalidadeBruta as (typeof MODALIDADES)[number])
    : null
  if (!modalidade) return { erro: "Escolha a modalidade da assembleia." }

  // Sala da assembleia virtual: link com data e hora, ou nada.
  const salaLink = texto(formData, "sala_link") || null
  const salaData = dataISO(texto(formData, "sala_data"))
  const salaHora = horaISO(texto(formData, "sala_hora"))
  if (salaLink) {
    let url: URL | null = null
    try {
      url = new URL(salaLink)
    } catch {
      url = null
    }
    if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) {
      return { erro: "O link da sala virtual precisa ser um endereço completo, começando com https://." }
    }
    if (!salaData || !salaHora) return { erro: "Informe a data e a hora da reunião na sala virtual." }
  } else if (salaData || salaHora) {
    return { erro: "Informe o link da sala virtual, ou deixe a data e a hora em branco." }
  }

  return {
    dados: {
      nome,
      descricao: texto(formData, "descricao") || null,
      ...flagsDaModalidade(modalidade),
      // Voto em separado só existe nas urnas (16/10/2026).
      voto_em_separado: temUrna(modalidade) && texto(formData, "voto_em_separado") === "on",
      somente_filiados: texto(formData, "somente_filiados") === "on",
      data_inicio: dataISO(texto(formData, "data_inicio")),
      data_termino: dataISO(texto(formData, "data_termino")),
      hora_inicio: horaISO(texto(formData, "hora_inicio")),
      hora_termino: horaISO(texto(formData, "hora_termino")),
      sala_link: salaLink,
      sala_data: salaLink ? salaData : null,
      sala_hora: salaLink ? salaHora : null,
    },
  }
}

export async function novaAssembleia(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const rodadaId = texto(formData, "rodada_id")
  if (!rodadaId) return { erro: "Rodada inválida." }
  const rodada = await obterRodada(rodadaId)
  if (!rodada) return { erro: "Rodada não encontrada." }
  const { dados, erro: erroDados } = dadosAssembleia(formData)
  if (erroDados || !dados) return { erro: erroDados }
  // Reunião já realizada pode ser cadastrada depois do fim do período.
  const reuniao = !dados.online && !dados.urnas_de_votacao
  const bloqueio = await validarEdicaoAssembleias(rodadaId, { reuniao })
  if (bloqueio) return { erro: bloqueio }
  const foraDaJanela = await validarJanelaDaAssembleia(rodadaId, dados)
  if (foraDaJanela) return { erro: foraDaJanela }

  const { erro } = await criarAssembleia({ rod_assembleia_id: rodadaId, ...dados })
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Assembleia criada." }
}

export async function salvarAssembleia(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "assembleia_id")
  const rodadaId = texto(formData, "rodada_id")
  if (!id || !rodadaId) return { erro: "Assembleia inválida." }
  const atual = await situacaoAssembleiaPorId(id)
  if (!atual) return { erro: "Assembleia não encontrada." }
  const { dados, erro: erroDados } = dadosAssembleia(formData)
  if (erroDados || !dados) return { erro: erroDados }
  const erroEdicao = motivoSemEdicao(atual)
  if (erroEdicao) return { erro: erroEdicao }
  // Reunião já realizada continua reunião: virar online ou urna depois do
  // início abriria uma cédula com a janela já passada.
  const continuaReuniao = atual.modalidade === "reuniao" && !dados.online && !dados.urnas_de_votacao
  if (atual.situacao !== "antes" && !continuaReuniao) return { erro: MOTIVO_ASSEMBLEIA_INICIADA }
  const bloqueio = await validarEdicaoAssembleias(rodadaId, { reuniao: continuaReuniao })
  if (bloqueio) return { erro: bloqueio }
  const foraDaJanela = await validarJanelaDaAssembleia(rodadaId, dados)
  if (foraDaJanela) return { erro: foraDaJanela }

  const completos: Parameters<typeof atualizarAssembleia>[1] = { ...dados }
  const edital = formData.get("edital")
  if (edital instanceof File && edital.size > 0) {
    const { caminho, erro } = await subirArquivoAssembleias(
      `assembleias/${id}/edital`,
      edital
    )
    if (erro) return { erro }
    completos.edital = caminho
  }
  const ata = formData.get("ata")
  if (ata instanceof File && ata.size > 0) {
    const { caminho, erro } = await subirArquivoAssembleias(
      `assembleias/${id}/ata`,
      ata
    )
    if (erro) return { erro }
    completos.ata = caminho
  }

  const { erro } = await atualizarAssembleia(id, completos)
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Assembleia salva." }
}

export async function apagarAssembleia(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "assembleia_id")
  const rodadaId = texto(formData, "rodada_id")
  if (!id || !rodadaId) return { erro: "Assembleia inválida." }
  const atual = await situacaoAssembleiaPorId(id)
  if (!atual) return { erro: "Assembleia não encontrada." }
  const erroEdicao = motivoSemEdicao(atual)
  if (erroEdicao) return { erro: erroEdicao }

  const { erro } = await excluirAssembleia(id)
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Assembleia excluída." }
}

/** Por que a assembleia não pode ser editada nem excluída (null = pode). */
function motivoSemEdicao(a: NonNullable<Awaited<ReturnType<typeof situacaoAssembleiaPorId>>>): string | null {
  if (assembleiaEditavel(a)) return null
  return a.modalidade === "reuniao" ? MOTIVO_REUNIAO_ENCERRADA : MOTIVO_ASSEMBLEIA_INICIADA
}

/** Ata da assembleia — vale a qualquer momento, inclusive depois do início. */
export async function anexarAtaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "assembleia_id")
  const rodadaId = texto(formData, "rodada_id")
  if (!id || !rodadaId) return { erro: "Assembleia inválida." }
  if (!(await situacaoAssembleiaPorId(id))) return { erro: "Assembleia não encontrada." }
  const ata = formData.get("ata")
  if (!(ata instanceof File) || ata.size === 0) return { erro: "Escolha o arquivo da ata." }

  const { caminho, erro } = await subirArquivoAssembleias(`assembleias/${id}/ata`, ata)
  if (erro || !caminho) return { erro: erro ?? "Falha ao subir a ata." }
  const r = await gravarAtaDaAssembleia(id, caminho)
  if (r.erro) return { erro: r.erro }
  revalidarRodada(rodadaId)
  return { ok: "Ata anexada." }
}

/** Depois do início, só o término muda (data + hora). */
export async function prorrogarAssembleiaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "assembleia_id")
  const rodadaId = texto(formData, "rodada_id")
  if (!id || !rodadaId) return { erro: "Assembleia inválida." }
  const data = dataISO(texto(formData, "data_termino"))
  if (!data) return { erro: "Informe a nova data de término." }

  const r = await prorrogarAssembleia(id, {
    data_termino: data,
    hora_termino: horaISO(texto(formData, "hora_termino")),
    motivo: texto(formData, "motivo"),
  })
  if (r.erro) return { erro: r.erro }
  revalidarRodada(rodadaId)
  return {
    ok: r.rodadaEstendida
      ? "Assembleia prorrogada. O período da rodada foi estendido até a nova data."
      : "Assembleia prorrogada.",
  }
}

// ── Aptos a votar ──────────────────────────────────────────────────────────

export type EstadoImportacaoAptos = EstadoForm & {
  resultado?: ResultadoImportacaoAptos
}

const MAX_LINHAS = 20_000

const SINONIMOS: Record<
  string,
  "cpf" | "nome" | "matricula" | "email" | "telefone"
> = {
  cpf: "cpf",
  nome: "nome",
  nomecompleto: "nome",
  matricula: "matricula",
  email: "email",
  emailcorporativo: "email",
  telefone: "telefone",
  celular: "telefone",
  whatsapp: "telefone",
}

export async function importarAptosCsv(
  _prev: EstadoImportacaoAptos,
  formData: FormData
): Promise<EstadoImportacaoAptos> {
  await requirePermissao("assembleias")

  const rodadaId = texto(formData, "rodada_id")
  if (!rodadaId) return { erro: "Rodada inválida." }
  const rodada = await obterRodada(rodadaId)
  if (!rodada) return { erro: "Rodada não encontrada." }

  const arquivo = formData.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Selecione um arquivo CSV." }
  }

  const linhasCsv = parseCsv(decodificarCsv(await arquivo.arrayBuffer()))
  if (linhasCsv.length < 2) {
    return { erro: "A planilha está vazia (só o cabeçalho ou nada)." }
  }
  if (linhasCsv.length - 1 > MAX_LINHAS) {
    return {
      erro: `A planilha tem ${(linhasCsv.length - 1).toLocaleString("pt-BR")} linhas — o limite por importação é ${MAX_LINHAS.toLocaleString("pt-BR")}.`,
    }
  }

  const colunas = new Map<
    number,
    "cpf" | "nome" | "matricula" | "email" | "telefone"
  >()
  linhasCsv[0].forEach((titulo, i) => {
    const campo = SINONIMOS[normalizarCabecalho(titulo)]
    if (campo && ![...colunas.values()].includes(campo)) colunas.set(i, campo)
  })
  // A empresa nem sempre envia o CPF. A planilha precisa de PELO MENOS uma
  // coluna que identifique a pessoa (cpf, nome ou matrícula) — a conciliação
  // da filiação coletiva casa por cpf → matrícula → e-mail → nome.
  if (
    ![...colunas.values()].some((c) =>
      ["cpf", "nome", "matricula"].includes(c)
    )
  ) {
    return {
      erro: "A planilha precisa de ao menos uma coluna de identificação: cpf, nome ou matrícula.",
    }
  }

  const erros: { linha: number; motivo: string }[] = []
  const linhas: LinhaApto[] = []
  let exemplos = 0
  for (let i = 1; i < linhasCsv.length; i++) {
    const bruta = linhasCsv[i]
    if (bruta.every((c) => c.trim() === "")) continue
    const campos: CamposApto = {}
    for (const [indice, campo] of colunas) {
      campos[campo] = (bruta[indice] ?? "").trim()
    }
    // A mesma conferência da lista lida pela IA (lib/aptos-linhas.ts).
    const c = conferirLinhaApto(campos, i + 1)
    if ("exemplo" in c) exemplos++
    else if ("erro" in c) erros.push({ linha: i + 1, motivo: c.erro })
    else linhas.push(c.linha)
  }

  const { resultado, erro } = await importarAptos(rodadaId, linhas)
  if (erro || !resultado) return { erro: erro ?? "Falha na importação." }
  resultado.erros = [...erros, ...resultado.erros]
  resultado.totalLinhas += erros.length + exemplos
  resultado.ignorados += exemplos
  revalidarRodada(rodadaId)
  return { resultado }
}

// ── Lista de aptos lida pela IA (17/11/2026) ────────────────────────────────

/** 1º passo: URL assinada para o navegador subir a lista direto ao armazenamento. */
export async function prepararEnvioAptosAction(
  nomeArquivo: string,
  tamanho: number
): Promise<{ caminho?: string; token?: string; erro?: string }> {
  await requirePermissao("assembleias")
  if (!(tamanho > 0)) return { erro: "Escolha o arquivo da lista (planilha, CSV, PDF ou imagem)." }
  if (tamanho > MAX_ARQUIVO_LISTA) return { erro: "Arquivo grande demais — até 25 MB. Divida a lista." }
  return criarEnvioLista(nomeArquivo)
}

/** 2º passo: a IA lê o arquivo enviado e devolve a prévia. Nada entra na rodada ainda. */
export async function lerAptosComIAAction(entrada: {
  rodadaId: string
  caminho: string
  arquivo: string
}): Promise<LeituraAptos> {
  await requirePermissao("assembleias")
  if (!(await obterRodada(entrada.rodadaId))) return { erro: "Rodada não encontrada." }
  return lerAptosDaLista(entrada.caminho, entrada.arquivo)
}

/** 3º passo: inclui na rodada as linhas da prévia, conferidas de novo aqui. */
export async function incluirAptosLidosAction(entrada: {
  rodadaId: string
  linhas: CamposApto[]
}): Promise<EstadoImportacaoAptos> {
  await requirePermissao("assembleias")
  if (!(await obterRodada(entrada.rodadaId))) return { erro: "Rodada não encontrada." }
  if (!Array.isArray(entrada.linhas) || entrada.linhas.length === 0) return { erro: "Nenhum apto para incluir." }
  if (entrada.linhas.length > MAX_LINHAS_LISTA) return { erro: "Lista grande demais." }
  const linhas: LinhaApto[] = []
  const erros: { linha: number; motivo: string }[] = []
  entrada.linhas.forEach((campos, i) => {
    const c = conferirLinhaApto(
      {
        cpf: String(campos?.cpf ?? ""),
        nome: String(campos?.nome ?? ""),
        matricula: String(campos?.matricula ?? ""),
        email: String(campos?.email ?? ""),
        telefone: String(campos?.telefone ?? ""),
      },
      i + 1
    )
    if ("linha" in c) linhas.push(c.linha)
    else if ("erro" in c) erros.push({ linha: i + 1, motivo: c.erro })
  })
  const { resultado, erro } = await importarAptos(entrada.rodadaId, linhas)
  if (erro || !resultado) return { erro: erro ?? "Falha na importação." }
  resultado.erros = [...erros, ...resultado.erros]
  resultado.totalLinhas += erros.length
  revalidarRodada(entrada.rodadaId)
  return { resultado }
}

export async function excluirApto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "apto_id")
  const rodadaId = texto(formData, "rodada_id")
  if (!id || !rodadaId) return { erro: "Registro inválido." }

  const { erro } = await removerApto(id)
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Apto removido da lista." }
}

export async function excluirAptosEmMassa(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const rodadaId = texto(formData, "rodada_id")
  if (!rodadaId) return { erro: "Rodada inválida." }
  const todos = texto(formData, "modo") === "todos"
  const ids = formData
    .getAll("apto_ids")
    .map(String)
    .filter((v) => /^[0-9a-f-]{36}$/i.test(v))
  if (!todos && ids.length === 0) return { erro: "Marque ao menos um apto." }

  const r = await removerAptosEmMassa(rodadaId, todos ? { todos: true } : { ids })
  if (r.erro) return { erro: r.erro }
  revalidarRodada(rodadaId)
  const n = (v: number) => v.toLocaleString("pt-BR")
  if (r.removidos === 0) {
    return { erro: "Nenhum apto foi removido: os escolhidos já votaram ou tiveram presença registrada." }
  }
  return {
    ok:
      `${n(r.removidos)} apto(s) removido(s) da lista.` +
      (r.mantidos > 0
        ? ` ${n(r.mantidos)} ficaram por já terem votado ou registrado presença.`
        : ""),
  }
}

/** Lê e valida os campos comuns do formulário de eleitor. */
function dadosEleitor(formData: FormData):
  | {
      cpf: string | null
      nome_completo: string | null
      matricula: string | null
      email: string | null
      telefone: string | null
    }
  | { erro: string } {
  // CPF é OPCIONAL: nenhuma empregadora envia o dado (LGPD). O eleitor informa
  // no primeiro acesso à votação. Sem CPF, é preciso outro jeito de achá-lo.
  const cpfBruto = texto(formData, "cpf")
  const cpf = cpfBruto ? limparCpf(cpfBruto) : null
  if (cpf && !validarCpf(cpf)) return { erro: "CPF inválido." }
  const nome_completo = texto(formData, "nome") || null
  const matricula = texto(formData, "matricula") || null
  const email = texto(formData, "email") || null
  const telefone = texto(formData, "telefone") || null
  if (!cpf && !email && !matricula && !nome_completo) {
    return { erro: "Informe ao menos o e-mail, a matrícula ou o nome do eleitor." }
  }
  return { cpf, nome_completo, matricula, email, telefone }
}

export async function cadastrarEleitor(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const rodadaId = texto(formData, "rodada_id")
  if (!rodadaId) return { erro: "Rodada inválida." }
  const dados = dadosEleitor(formData)
  if ("erro" in dados) return { erro: dados.erro }

  const { erro } = await cadastrarApto(rodadaId, dados)
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Eleitor cadastrado." }
}

export async function salvarEleitor(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")

  const id = texto(formData, "apto_id")
  const rodadaId = texto(formData, "rodada_id")
  if (!id || !rodadaId) return { erro: "Eleitor inválido." }
  const dados = dadosEleitor(formData)
  if ("erro" in dados) return { erro: dados.erro }

  const { erro } = await atualizarApto(id, dados)
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: "Eleitor atualizado." }
}

// ── Aviso por e-mail aos aptos ─────────────────────────────────────────────

export async function enviarLoteAvisoAptos(
  rodadaId: string
): Promise<{ resultado?: import("@/lib/db/votacao-aviso").ResultadoLoteAviso; erro?: string }> {
  const sessao = await requirePermissao("assembleias")
  const { enviarLoteAviso } = await import("@/lib/db/votacao-aviso")
  const r = await enviarLoteAviso(rodadaId)
  const enviados = (r.resultado?.enviados ?? 0) + (r.resultado?.contatos ?? 0)
  if (enviados > 0) {
    // Lotes seguidos do mesmo clique somam numa linha só do rastro.
    const { registrarAcaoAviso } = await import("@/lib/db/votacao-aviso-acoes")
    await registrarAcaoAviso({ rodadaId, acao: "enviar_aviso", quantidade: enviados, usuario: { id: sessao.usuario.id, nome: sessao.usuario.nome_completo ?? null }, acumular: true })
  }
  if (r.resultado && r.resultado.restantes === 0) revalidarRodada(rodadaId)
  return r
}

/** Mantém uma linha de cada pessoa repetida na lista de aptos (fase 2). */
export async function unificarDuplicadosAction(rodadaId: string): Promise<EstadoForm> {
  await requirePermissao("assembleias")
  const { unificarDuplicados } = await import("@/lib/db/aptos-duplicados")
  const r = await unificarDuplicados(rodadaId)
  if (r.erro) return { erro: r.erro }
  revalidarRodada(rodadaId)
  const n = (v: number) => v.toLocaleString("pt-BR")
  return {
    ok:
      `${n(r.unificados)} linha(s) repetida(s) removida(s); fica uma de cada pessoa.` +
      (r.mantidos > 0 ? ` ${n(r.mantidos)} ficaram (comprovante próprio ou ligadas a outro registro).` : ""),
  }
}

/** Liga (horas antes da abertura) ou desliga o envio automático dos links (fase 2). */
export async function configurarAvisoAutoAction(rodadaId: string, horas: number | null): Promise<EstadoForm> {
  const sessao = await requirePermissao("assembleias")
  const { configurarAvisoAuto } = await import("@/lib/db/votacao-aviso-auto")
  const { erro } = await configurarAvisoAuto(rodadaId, horas)
  if (erro) return { erro }
  const { registrarAcaoAviso } = await import("@/lib/db/votacao-aviso-acoes")
  await registrarAcaoAviso({ rodadaId, acao: "aviso_auto", detalhe: horas === null ? "desligado" : `${horas} h antes da abertura`, usuario: { id: sessao.usuario.id, nome: sessao.usuario.nome_completo ?? null } })
  revalidarRodada(rodadaId)
  return {
    ok:
      horas === null
        ? "Envio automático desligado."
        : `Envio automático ligado: os links saem sozinhos ${horas} h antes da abertura.`,
  }
}

export async function enviarAvisoAptosTeste(rodadaId: string): Promise<EstadoForm> {
  const sessao = await requirePermissao("assembleias")
  const email = sessao.user.email
  if (!email) return { erro: "A sua conta não tem e-mail." }
  const { enviarAvisoTeste } = await import("@/lib/db/votacao-aviso")
  const { erro } = await enviarAvisoTeste(rodadaId, {
    email,
    nome: sessao.usuario.nome_completo ?? null,
  })
  return erro ? { erro } : { ok: `E-mail de teste enviado para ${email}.` }
}

/**
 * Reenvio só pelo contato escolhido no link geral (e-mail pessoal/Telegram) a
 * quem não votou — sem repetir o e-mail corporativo que não chega (fase 1,
 * 21/10/2026). O próximo "Avisar pendentes" (ou o tick) manda.
 */
export async function reabrirAvisosContatoAction(rodadaId: string): Promise<EstadoForm> {
  const sessao = await requirePermissao("assembleias")
  const { reabrirAvisosContato } = await import("@/lib/db/votacao-aviso-contato")
  const { erro, quantidade } = await reabrirAvisosContato(rodadaId, "nao_votaram")
  if (erro) return { erro }
  const { registrarAcaoAviso } = await import("@/lib/db/votacao-aviso-acoes")
  await registrarAcaoAviso({ rodadaId, acao: "reabrir_contato", quantidade: quantidade ?? 0, usuario: { id: sessao.usuario.id, nome: sessao.usuario.nome_completo ?? null } })
  revalidarRodada(rodadaId)
  return { ok: "Quem não votou e tem e-mail pessoal ou Telegram voltou para a fila — clique em Avisar pendentes." }
}

export async function reabrirAvisosAptos(
  rodadaId: string,
  quais: "falhas" | "todos" | "nao_votaram"
): Promise<EstadoForm> {
  const sessao = await requirePermissao("assembleias")
  const { reabrirAvisos } = await import("@/lib/db/votacao-aviso")
  const { erro, quantidade, contatos } = await reabrirAvisos(rodadaId, quais)
  if (erro) return { erro }
  // Rastro: quem devolveu quantos aptos para a fila (Halliburton, 21/10/2026).
  const { registrarAcaoAviso } = await import("@/lib/db/votacao-aviso-acoes")
  await registrarAcaoAviso({
    rodadaId,
    acao: quais === "falhas" ? "reabrir_falhas" : quais === "nao_votaram" ? "reabrir_nao_votaram" : "reabrir_todos",
    quantidade: quantidade ?? 0,
    detalhe: contatos ? `${contatos} também pelo e-mail pessoal/Telegram` : null,
    usuario: { id: sessao.usuario.id, nome: sessao.usuario.nome_completo ?? null },
  })
  revalidarRodada(rodadaId)
  return {
    ok:
      quais === "falhas"
        ? `${(quantidade ?? 0).toLocaleString("pt-BR")} falha(s) voltaram para a fila de envio.`
        : quais === "nao_votaram"
          ? `${(quantidade ?? 0).toLocaleString("pt-BR")} apto(s) que ainda não votaram voltaram para a fila — o envio só acontece quando você clicar em Avisar pendentes.`
          : `${(quantidade ?? 0).toLocaleString("pt-BR")} apto(s) voltaram para a fila — o envio só acontece quando você clicar em Avisar pendentes.`,
  }
}

/**
 * Link pessoal de voto de UM apto, para a secretaria mandar por WhatsApp,
 * Telegram ou ditar ao telefone quando o e-mail não chega. É o mesmo link do
 * aviso: pessoal, vale só para aquela assembleia e para de servir depois do
 * voto.
 */
export async function linkDeVotoDoApto(aptoId: string): Promise<{
  link?: string
  mensagem?: string
  nome?: string | null
  erro?: string
}> {
  await requirePermissao("assembleias")
  const { linkPessoalDoApto } = await import("@/lib/db/votacao-aviso")
  return await linkPessoalDoApto(aptoId)
}

/** Prazo de guarda dos contatos dos aptos depois da apuração (RIPD V4). */
export async function configurarGuardaContatosAction(rodadaId: string, dias: number): Promise<EstadoForm> {
  await requirePermissao("assembleias")
  const { configurarGuardaContatos } = await import("@/lib/db/votacao-expurgo")
  const { erro } = await configurarGuardaContatos(rodadaId, dias)
  if (erro) return { erro }
  revalidarRodada(rodadaId)
  return { ok: `Os contatos dos aptos serão apagados ${dias} dias depois do encerramento da apuração.` }
}

// ── Teste de entrega: aviso prévio (fase 3 do plano de 21/10/2026) ──────────

export async function enviarLoteAvisoPrevioAction(
  rodadaId: string
): Promise<{ resultado?: import("@/lib/db/votacao-teste-entrega").ResultadoLotePrevio; erro?: string }> {
  const sessao = await requirePermissao("assembleias")
  const { enviarLoteAvisoPrevio } = await import("@/lib/db/votacao-teste-entrega")
  const r = await enviarLoteAvisoPrevio(rodadaId)
  if (r.resultado?.enviados) {
    const { registrarAcaoAviso } = await import("@/lib/db/votacao-aviso-acoes")
    await registrarAcaoAviso({ rodadaId, acao: "enviar_aviso_previo", quantidade: r.resultado.enviados, usuario: { id: sessao.usuario.id, nome: sessao.usuario.nome_completo ?? null }, acumular: true })
  }
  if (r.resultado && r.resultado.restantes === 0) revalidarRodada(rodadaId)
  return r
}

/** Liga (dias antes da abertura) ou desliga o aviso prévio automático. */
export async function configurarAvisoPrevioAction(rodadaId: string, dias: number | null): Promise<EstadoForm> {
  const sessao = await requirePermissao("assembleias")
  const { configurarAvisoPrevio } = await import("@/lib/db/votacao-teste-entrega")
  const { erro } = await configurarAvisoPrevio(rodadaId, dias)
  if (erro) return { erro }
  const { registrarAcaoAviso } = await import("@/lib/db/votacao-aviso-acoes")
  await registrarAcaoAviso({ rodadaId, acao: "aviso_previo_auto", detalhe: dias === null ? "desligado" : `${dias} dias antes da abertura`, usuario: { id: sessao.usuario.id, nome: sessao.usuario.nome_completo ?? null } })
  revalidarRodada(rodadaId)
  return {
    ok: dias === null ? "Aviso prévio automático desligado." : `Aviso prévio automático ligado: sai ${dias} dias antes da abertura.`,
  }
}
