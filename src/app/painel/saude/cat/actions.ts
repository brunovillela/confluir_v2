"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { decodificarCsv, parseCsv } from "@/lib/csv"
import { classificarCat, type EntradaCat } from "@/lib/db/cat-duplicidades"
import {
  atualizarCat,
  criarCat,
  gravarPdfCat,
  importarCats,
  marcarCatConferida,
  marcarPendenciaCat,
  numerosCatExistentes,
  vincularFiliadoCat,
  type RegistroCat,
} from "@/lib/db/saude"
import {
  acharCampo,
  CAMPOS_CAT,
  marcarTruncada,
  nomeCampo,
  valorParaColunas,
  type CampoCat,
} from "@/lib/saude-campos"
import { nz } from "@/lib/saude-normalizacao"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Estado do formulário da CAT: `confirmar` pede o "salvar mesmo assim";
 * `valores` devolve o que foi digitado quando há erro — o React limpa o form ao
 * fim da action, e sem isso os 50 campos se perdiam.
 */
export type EstadoCat = EstadoForm & {
  confirmar?: boolean
  valores?: Record<string, string>
  tentativa?: number
  /** CAT gravada sem sair da tela (modo "permanecer", usado no lote). */
  salvoId?: string
}

function comDigitado(formData: FormData, estado: EstadoCat): EstadoCat {
  const valores: Record<string, string> = {}
  for (const campo of CAMPOS_CAT) valores[nomeCampo(campo)] = String(formData.get(nomeCampo(campo)) ?? "")
  return { ...estado, valores, tentativa: Date.now() }
}

const PERMISSAO = "saude_cat"
const ALTERNATIVAS = ["saude_gestao"]

/** Lê os 50 campos do FormData do formulário individual. */
function registroDoFormulario(formData: FormData): RegistroCat {
  let registro: RegistroCat = {}
  for (const campo of CAMPOS_CAT) {
    const bruto = String(formData.get(nomeCampo(campo)) ?? "")
    registro = { ...registro, ...valorParaColunas(campo, bruto) }
  }
  return marcarTruncada(registro)
}

export async function criarCatAction(
  _prev: EstadoCat,
  formData: FormData
): Promise<EstadoCat> {
  await requirePermissao(PERMISSAO, ALTERNATIVAS)

  const registro = registroDoFormulario(formData)
  if (!registro.trabalhador_nome) {
    return comDigitado(formData, { erro: "Informe o nome do acidentado (campo 11)." })
  }
  if (!registro.data_acidente) {
    return comDigitado(formData, { erro: "Informe a data do acidente (campo 19) em DD/MM/AAAA." })
  }

  const numero = registro.numero_cat
  if (typeof numero === "string" && numero) {
    const existentes = await numerosCatExistentes([numero])
    if (existentes.has(numero)) {
      return comDigitado(formData, { erro: `Já existe uma CAT com o número ${numero}.` })
    }
  }

  // Nova, já lançada, atualização ou possível duplicidade — a mesma regra da
  // leitura por IA e da verificação do número, repetida aqui no servidor.
  const classificacao = await classificarCat(registro as EntradaCat)
  if (classificacao.classe === "duplicada") {
    return comDigitado(formData, { erro: `${classificacao.motivo} Abra a CAT existente em vez de lançar de novo.` })
  }
  if (classificacao.classe === "possivel_duplicada" && formData.get("confirmar_possivel") !== "on") {
    return comDigitado(formData, {
      erro: `${classificacao.motivo} Se for outra CAT, marque a confirmação e salve de novo.`,
      confirmar: true,
    })
  }
  const origemInformada = String(formData.get("cat_origem_id") ?? "")
  const origem = UUID.test(origemInformada)
    ? origemInformada
    : classificacao.classe === "atualizacao"
      ? classificacao.origemId
      : null
  if (origem) registro.cat_origem_id = origem

  const { id, erro } = await criarCat(registro)
  if (erro || !id) return comDigitado(formData, { erro: erro ?? "Não foi possível gravar a CAT." })

  // O PDF lido pela IA, quando veio da leitura: fica guardado na CAT. Falha
  // aqui não desfaz a CAT — ela já está gravada; o aviso vai na página.
  const pdf = formData.get("arquivo_pdf")
  const semPdf =
    pdf instanceof File && pdf.size > 0 ? (await gravarPdfCat(id, pdf)).erro : undefined

  revalidatePath("/painel/saude/cat")
  revalidatePath("/painel/saude")
  if (formData.get("permanecer") === "1") {
    return { ok: semPdf ? `CAT salva, mas o PDF não foi guardado: ${semPdf}` : "CAT salva.", salvoId: id }
  }
  redirect(`/painel/saude/cat/${id}?salvo=1${semPdf ? "&sem_pdf=1" : ""}`)
}

export async function atualizarCatAction(
  _prev: EstadoCat,
  formData: FormData
): Promise<EstadoCat> {
  const sessao = await requirePermissao(PERMISSAO, ALTERNATIVAS)

  const id = String(formData.get("id") ?? "")
  if (!id) return comDigitado(formData, { erro: "Registro não identificado." })
  // Conferência em fila: salva e já marca como conferida, no mesmo request.
  const conferir = formData.get("conferir") === "1"

  const registro = registroDoFormulario(formData)
  if (!registro.trabalhador_nome) {
    return comDigitado(formData, { erro: "Informe o nome do acidentado (campo 11)." })
  }
  if (conferir && !registro.data_acidente) {
    return comDigitado(formData, { erro: "Informe a data do acidente (campo 19) antes de validar." })
  }

  const { erro } = await atualizarCat(id, registro)
  if (erro) return comDigitado(formData, { erro })
  if (conferir) {
    const { erro: erroConferir } = await marcarCatConferida(id, sessao.usuario.id)
    if (erroConferir) return comDigitado(formData, { erro: `CAT salva, mas não foi marcada como conferida: ${erroConferir}` })
  }

  revalidatePath("/painel/saude/cat")
  revalidatePath(`/painel/saude/cat/${id}`)
  revalidatePath("/painel/saude")
  if (formData.get("permanecer") === "1") {
    return { ok: conferir ? "CAT conferida." : "CAT salva.", salvoId: id }
  }
  redirect(`/painel/saude/cat/${id}?salvo=1`)
}

/** Tira a marca de "registrada sem conferência" da CAT. */
export async function marcarCatConferidaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(PERMISSAO, ALTERNATIVAS)
  const id = String(formData.get("id") ?? "")
  if (!UUID.test(id)) return { erro: "Registro não identificado." }
  const { erro } = await marcarCatConferida(id, sessao.usuario.id)
  if (erro) return { erro }
  revalidatePath(`/painel/saude/cat/${id}`)
  revalidatePath("/painel/saude/cat")
  return { ok: "CAT marcada como conferida." }
}

/** Anota (ou tira, com motivo vazio) a pendência da conferência da CAT. */
export async function marcarPendenciaCatAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(PERMISSAO, ALTERNATIVAS)
  const id = String(formData.get("id") ?? "")
  if (!UUID.test(id)) return { erro: "Registro não identificado." }
  const motivo = String(formData.get("motivo") ?? "").trim()
  if (!motivo) return { erro: "Descreva a pendência." }
  const { erro } = await marcarPendenciaCat(id, motivo, sessao.usuario.id)
  if (erro) return { erro }
  revalidatePath(`/painel/saude/cat/${id}`)
  revalidatePath("/painel/saude/cat")
  return { ok: "Pendência anotada." }
}

/** Liga/desliga o vínculo da CAT com um filiado (campo vazio = desvincular). */
export async function vincularFiliadoCatAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(PERMISSAO, ALTERNATIVAS)

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Registro não identificado." }
  const filiadoId = String(formData.get("filiado_id") ?? "").trim() || null

  const { erro } = await vincularFiliadoCat(id, filiadoId, sessao.usuario.id as string)
  if (erro) return { erro }

  revalidatePath(`/painel/saude/cat/${id}`)
  return { ok: filiadoId ? "Filiado vinculado." : "Vínculo removido." }
}

/**
 * Importação em massa por CSV.
 *
 * Recusa o arquivo inteiro em qualquer problema, em vez de gravar o que deu
 * certo: carga parcial de CAT é pior que carga nenhuma, porque não há como
 * saber depois o que entrou sem conferir linha a linha.
 */
export async function importarCatsAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao(PERMISSAO, ALTERNATIVAS)

  const arquivo = formData.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Escolha o arquivo CSV." }
  }
  if (arquivo.size > 10 * 1024 * 1024) {
    return { erro: "O arquivo deve ter no máximo 10 MB." }
  }

  const linhas = parseCsv(decodificarCsv(await arquivo.arrayBuffer()))
  if (linhas.length < 2) {
    return { erro: "O arquivo está vazio (esperava cabeçalho + registros)." }
  }

  // --- Cabeçalhos -----------------------------------------------------
  const cabecalhos = linhas[0]
  const mapa = new Map<number, CampoCat>()
  const ignorados: string[] = []
  for (const [i, bruto] of cabecalhos.entries()) {
    const campo = acharCampo(bruto)
    if (campo && ![...mapa.values()].some((c) => c.n === campo.n)) {
      mapa.set(i, campo)
    } else if (nz(bruto)) {
      ignorados.push(bruto.trim())
    }
  }
  if (mapa.size === 0) {
    return {
      erro:
        "Nenhuma coluna reconhecida. O cabeçalho deve usar a numeração do formulário da CAT (ex.: “19 - Data do acidente”) ou os nomes do modelo. Baixe o modelo para conferir.",
    }
  }
  const temNome = [...mapa.values()].some((c) => c.n === 11)
  const temData = [...mapa.values()].some((c) => c.n === 19)
  if (!temNome || !temData) {
    return {
      erro: `Faltam colunas obrigatórias: ${!temNome ? "11 (nome do acidentado)" : ""}${!temNome && !temData ? " e " : ""}${!temData ? "19 (data do acidente)" : ""}.`,
    }
  }

  // --- Linhas ---------------------------------------------------------
  const registros: RegistroCat[] = []
  const problemas: string[] = []
  const numerosNoArquivo = new Map<string, number>()

  for (let l = 1; l < linhas.length; l++) {
    const valores = linhas[l]
    // +1 porque a linha 1 da planilha é o cabeçalho.
    const naPlanilha = l + 1

    let registro: RegistroCat = {}
    for (const [i, campo] of mapa) {
      registro = { ...registro, ...valorParaColunas(campo, valores[i] ?? "") }
    }

    if (!registro.trabalhador_nome) {
      problemas.push(`Linha ${naPlanilha}: sem o nome do acidentado.`)
      continue
    }
    if (!registro.data_acidente) {
      const bruto = valores[[...mapa].find(([, c]) => c.n === 19)![0]] ?? ""
      problemas.push(
        `Linha ${naPlanilha}: data do acidente inválida${nz(bruto) ? ` (“${bruto.trim()}”)` : " (vazia)"} — use DD/MM/AAAA.`
      )
      continue
    }

    const numero = registro.numero_cat
    if (typeof numero === "string" && numero) {
      const antes = numerosNoArquivo.get(numero)
      if (antes) {
        problemas.push(
          `Linha ${naPlanilha}: número de CAT ${numero} repetido (já aparece na linha ${antes}).`
        )
        continue
      }
      numerosNoArquivo.set(numero, naPlanilha)
    }

    registros.push(marcarTruncada(registro))
  }

  if (problemas.length > 0) {
    const amostra = problemas.slice(0, 8).join(" ")
    const resto =
      problemas.length > 8 ? ` (+${problemas.length - 8} outros problemas)` : ""
    return { erro: `Nada foi importado. ${amostra}${resto}` }
  }
  if (registros.length === 0) {
    return { erro: "Nenhum registro válido no arquivo." }
  }

  // --- Duplicatas contra o que já está no banco ------------------------
  const numeros = registros
    .map((r) => r.numero_cat)
    .filter((v): v is string => typeof v === "string" && v.length > 0)
  const jaExistem = await numerosCatExistentes(numeros)
  if (jaExistem.size > 0) {
    const lista = [...jaExistem].slice(0, 5).join(", ")
    const resto = jaExistem.size > 5 ? ` (+${jaExistem.size - 5})` : ""
    return {
      erro: `Nada foi importado: ${jaExistem.size} ${jaExistem.size === 1 ? "CAT já existe" : "CATs já existem"} na base — ${lista}${resto}. Remova essas linhas ou apague os registros antigos antes de importar.`,
    }
  }

  const { gravados, erro } = await importarCats(registros)
  if (erro) return { erro }

  revalidatePath("/painel/saude/cat")
  revalidatePath("/painel/saude")
  const aviso = ignorados.length > 0 ? `&ignoradas=${ignorados.length}` : ""
  redirect(`/painel/saude/cat?importadas=${gravados}${aviso}`)
}
