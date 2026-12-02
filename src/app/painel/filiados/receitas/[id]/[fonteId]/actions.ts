"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { limparCpf, validarCpf } from "@/lib/cpf"
import { decodificarCsv, normalizarCabecalho, parseCsv } from "@/lib/csv"
import { depoisDaResposta } from "@/lib/db/avisos"
import { avisarMudancasDeCondicao } from "@/lib/db/filiacao-condicao-avisos"
import { anotarNoProntuarioEmLote } from "@/lib/db/prontuario"
import { grupoParaRecebimento, type GrupoRecebimento } from "@/lib/db/grupos-empresariais"
import { regrasFiliacao } from "@/lib/db/organizacao"
import {
  invalidarCacheRemessa,
  registrarFormaNoCadastro,
  resolverFiliadosLote,
  resolverParaGravar,
} from "@/lib/db/receitas"
import {
  cadastrarNaoEncontrados,
  type ItemCadastro,
  MAX_CADASTRO_LOTE,
  type ResultadoCadastro,
} from "@/lib/db/receitas-nao-encontrados"
import { type FormaRecebimento, formaRecebimento } from "@/lib/filiacao"
import {
  gravarRelacao,
  jaLancadoNaRemessa,
  type JaLancado,
  lerModoExistente,
  separarRepetidas,
  textoJaLancado,
} from "@/lib/db/receitas-gravacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { parseValorBR } from "@/lib/valores"
import { mensagemErro } from "@/lib/erro-amigavel"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_COMPROVANTE = 3 * 1024 * 1024 // 3mb
const TIPOS_COMPROVANTE: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

/** A mesma leitura da IA, com negativo de relatório ("12,34-"). */
const parseValor = parseValorBR

/** Segmento da URL (e valor de `fonte_id` nos forms) dos lançamentos sem fonte. */
const SEM_FONTE = "sem-fonte"

/**
 * `fonteId` é o segmento da URL (uuid ou "sem-fonte"); `fonteDb` é o que vai
 * para `fonte_pg_id` (null nos lançamentos sem fonte pagadora).
 */
function idsDoForm(
  formData: FormData
): { remessaId: string; fonteId: string; fonteDb: string | null } | null {
  const remessaId = String(formData.get("remessa_id") ?? "")
  const fonteId = String(formData.get("fonte_id") ?? "")
  if (!UUID.test(remessaId)) return null
  if (fonteId === SEM_FONTE) return { remessaId, fonteId, fonteDb: null }
  if (!UUID.test(fonteId)) return null
  return { remessaId, fonteId, fonteDb: fonteId }
}

/**
 * Forma escolhida para a lista e, se for sem fonte, a regra da entidade:
 * com "a filiação depende de fonte", todo recebimento entra por uma fonte.
 */
async function formaDaLista(
  formData: FormData,
  fonteDb: string | null
): Promise<{ forma: FormaRecebimento } | { erro: string }> {
  const forma = formaRecebimento(String(formData.get("forma_recebimento") ?? ""))
  if (!forma) return { erro: "Escolha a forma de recebimento desta lista." }
  if (!fonteDb && (await regrasFiliacao()).exigeFonte) {
    return {
      erro: "Pela regra da entidade, todo recebimento fica vinculado a uma fonte pagadora — envie a lista pela fonte.",
    }
  }
  return { forma }
}

/**
 * Relação do GRUPO empresarial (contribuição centralizada): o form traz
 * `grupo_id`; as linhas são casadas no grupo e cada uma vai para a fonte
 * do trabalhador. Sem `grupo_id`, null (fluxo de sempre, por fonte).
 */
async function grupoDoForm(
  formData: FormData
): Promise<GrupoRecebimento | null | { erro: string }> {
  const grupoId = String(formData.get("grupo_id") ?? "")
  if (!grupoId) return null
  if (!UUID.test(grupoId)) return { erro: "Grupo inválido." }
  return grupoParaRecebimento(grupoId)
}

/** Revalida a remessa, as fontes tocadas e a página do grupo. */
function revalidarRecebimento(remessaId: string, fonteIds: string[], grupoId?: string) {
  revalidatePath(`/painel/filiados/receitas/${remessaId}`)
  for (const f of new Set(fonteIds)) revalidatePath(`/painel/filiados/receitas/${remessaId}/${f}`)
  if (grupoId) revalidatePath(`/painel/filiados/receitas/${remessaId}/grupo/${grupoId}`)
}

function voltar(remessaId: string, fonteId: string, flag: string): never {
  revalidatePath(`/painel/filiados/receitas/${remessaId}`)
  revalidatePath(`/painel/filiados/receitas/${remessaId}/${fonteId}`)
  redirect(`/painel/filiados/receitas/${remessaId}/${fonteId}?${flag}=1`)
}

// ── Recebimento (depósito) ─────────────────────────────────────────────────

/**
 * Registra um depósito da fonte (pode haver mais de um: quem paga em duas
 * transferências) ou corrige um já registrado (`comprovacao_id`), com
 * comprovante no Supabase Storage. Depósito conciliado com o extrato não se
 * corrige aqui — o valor tem de bater com o crédito do banco.
 */
export async function registrarRecebimento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])

  const ids = idsDoForm(formData)
  if (!ids?.fonteDb) return { erro: "Remessa ou fonte inválida." }
  const { remessaId, fonteId } = ids

  const data = String(formData.get("data") ?? "")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    return { erro: "Informe a data do depósito." }
  }
  const valor = parseValor(String(formData.get("valor") ?? ""))
  if (valor === null || valor <= 0) {
    return { erro: "Informe o valor depositado." }
  }

  const admin = await createAdminClient()

  // Comprovante (opcional): arquivo de até 3mb no bucket privado
  let comprovante: string | undefined
  const arquivo = formData.get("comprovante")
  if (arquivo instanceof File && arquivo.size > 0) {
    if (arquivo.size > MAX_COMPROVANTE) {
      return { erro: "O comprovante deve ter no máximo 3 MB." }
    }
    const extensao = TIPOS_COMPROVANTE[arquivo.type]
    if (!extensao) {
      return { erro: "Comprovante deve ser PDF, JPG, PNG ou WebP." }
    }
    const caminho = `${remessaId}/${fonteId}/${Date.now()}.${extensao}`
    const { error: erroUpload } = await admin.storage
      .from("comprovantes")
      .upload(caminho, arquivo, { contentType: arquivo.type })
    if (erroUpload) {
      return { erro: `Falha ao subir o comprovante: ${mensagemErro(erroUpload)}` }
    }
    comprovante = caminho
  }

  const emp = await tenantAtual()
  const editarId = String(formData.get("comprovacao_id") ?? "")
  const dados = { data, valor, modified_at: new Date().toISOString(), ...(comprovante ? { comprovante } : {}) }
  let error: { message: string } | null = null
  if (editarId) {
    if (!UUID.test(editarId)) return { erro: "Depósito inválido." }
    const trava = await travaDoDeposito(editarId, remessaId, fonteId, emp)
    if (trava) return { erro: trava }
    ;({ error } = await admin
      .from("filiacao_recebe_comprovacao")
      .update(dados)
      .eq("id", editarId)
      .eq("emp_proprietaria_id", emp))
  } else {
    ;({ error } = await admin.from("filiacao_recebe_comprovacao").insert({
      ...dados,
      remessa_id: remessaId,
      fonte_pg_id: fonteId,
      emp_proprietaria_id: emp,
    }))
  }
  if (error) return { erro: `Não foi possível registrar: ${mensagemErro(error)}` }
  invalidarCacheRemessa(remessaId)

  voltar(remessaId, fonteId, "salvo")
}

/**
 * Por que um depósito não pode ser corrigido ou excluído aqui (null = pode):
 * precisa ser desta remessa, fonte e organização, e não estar conciliado com
 * um crédito do extrato (nem ter nascido de um).
 */
async function travaDoDeposito(id: string, remessaId: string, fonteId: string, emp: string): Promise<string | null> {
  const admin = await createAdminClient()
  const [{ data: dep }, { data: usado }] = await Promise.all([
    admin
      .from("filiacao_recebe_comprovacao")
      .select("id, banco_lancamento_id")
      .eq("id", id)
      .eq("remessa_id", remessaId)
      .eq("fonte_pg_id", fonteId)
      .eq("emp_proprietaria_id", emp)
      .maybeSingle(),
    admin
      .from("banco_lancamentos")
      .select("id")
      .eq("comprovacao_id", id)
      .eq("situacao", "conciliado")
      .eq("emp_proprietaria_id", emp)
      .limit(1),
  ])
  if (!dep) return "Depósito não encontrado nesta fonte."
  if (dep.banco_lancamento_id || usado?.length) {
    return "Este depósito está conciliado com o extrato bancário: para mudá-lo, desfaça a conciliação em Financeiro › Conciliação."
  }
  return null
}

/** Exclui um depósito registrado à mão (e o comprovante). */
export async function excluirDeposito(formData: FormData): Promise<void> {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])
  const ids = idsDoForm(formData)
  const id = String(formData.get("comprovacao_id") ?? "")
  if (!ids?.fonteDb || !UUID.test(id)) return
  const { remessaId, fonteId } = ids
  const emp = await tenantAtual()
  const trava = await travaDoDeposito(id, remessaId, fonteId, emp)
  if (trava) {
    revalidatePath(`/painel/filiados/receitas/${remessaId}/${fonteId}`)
    redirect(`/painel/filiados/receitas/${remessaId}/${fonteId}?erroDeposito=${encodeURIComponent(trava)}`)
  }
  const admin = await createAdminClient()
  const { data: apagado } = await admin
    .from("filiacao_recebe_comprovacao")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .select("comprovante")
    .maybeSingle()
  const arquivo = apagado?.comprovante as string | null | undefined
  if (arquivo && !/^https?:\/\//.test(arquivo)) {
    await admin.storage.from("comprovantes").remove([arquivo]).catch(() => undefined)
  }
  invalidarCacheRemessa(remessaId)
  voltar(remessaId, fonteId, "depositoExcluido")
}

// ── Contribuições ──────────────────────────────────────────────────────────

export type ResultadoContribuicoes = {
  identificados: number
  naoEncontrados: number
  erros: { linha: number; motivo: string }[]
}

export type EstadoContribuicoes = {
  erro?: string
  ok?: string
  resultado?: ResultadoContribuicoes & { substituidos?: number }
  /** A fonte (ou o grupo) já tem lançamentos na remessa: substituir ou somar? */
  jaLancado?: JaLancado
}

const CABECALHOS: Record<string, string> = {
  cpf: "cpf",
  matricula: "matricula",
  matriculafonte: "matricula",
  matriculadafonte: "matricula",
  matriculadafontepagadora: "matricula",
  valor: "valor",
  nome: "nome",
  nomecompleto: "nome",
  empregado: "nome",
  trabalhador: "nome",
}

const MAX_LINHAS = 10_000

/** Importa a relação de pagamentos (CSV: cpf e/ou matrícula da fonte + valor). */
export async function importarContribuicoes(
  _prev: EstadoContribuicoes,
  formData: FormData
): Promise<EstadoContribuicoes> {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])

  const ids = idsDoForm(formData)
  if (!ids) return { erro: "Remessa ou fonte inválida." }
  const { remessaId, fonteId, fonteDb } = ids
  const escolha = await formaDaLista(formData, fonteDb)
  if ("erro" in escolha) return { erro: escolha.erro }
  const { forma } = escolha
  const grupo = await grupoDoForm(formData)
  if (grupo && "erro" in grupo) return { erro: grupo.erro }

  const arquivo = formData.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Selecione um arquivo CSV ou TXT." }
  }

  const linhasCsv = parseCsv(decodificarCsv(await arquivo.arrayBuffer()))
  if (linhasCsv.length < 2) {
    return { erro: "A planilha está vazia (só o cabeçalho ou nada)." }
  }
  if (linhasCsv.length - 1 > MAX_LINHAS) {
    return {
      erro: `A planilha tem ${(linhasCsv.length - 1).toLocaleString("pt-BR")} linhas — o limite é ${MAX_LINHAS.toLocaleString("pt-BR")}.`,
    }
  }

  const colunas = linhasCsv[0].map(
    (c) => CABECALHOS[normalizarCabecalho(c)] ?? null
  )
  if (!colunas.includes("valor") || (!colunas.includes("cpf") && !colunas.includes("matricula"))) {
    return {
      erro: "A planilha precisa da coluna “valor” e de “cpf” ou “matricula” — baixe o modelo.",
    }
  }
  if (!fonteDb && !colunas.includes("cpf")) {
    return { erro: "Sem fonte pagadora não há matrícula: a planilha precisa da coluna “cpf”." }
  }

  const erros: { linha: number; motivo: string }[] = []
  const itens: {
    linha: number
    cpf: string | null
    matriculaFonte: string | null
    nome: string | null
    valor: number
  }[] = []

  for (let i = 1; i < linhasCsv.length; i++) {
    const numeroLinha = i + 1
    const valores: Record<string, string> = {}
    linhasCsv[i].forEach((v, j) => {
      const campo = colunas[j]
      if (campo) valores[campo] = v.trim()
    })

    const cpfBruto = valores.cpf ?? ""
    const cpf = cpfBruto ? limparCpf(cpfBruto) : ""
    if (cpfBruto && !validarCpf(cpf)) {
      erros.push({ linha: numeroLinha, motivo: `CPF inválido (“${cpfBruto}”)` })
      continue
    }
    const matricula = (valores.matricula ?? "").replace(/\D/g, "") || null
    if (!cpf && !matricula) {
      erros.push({ linha: numeroLinha, motivo: "Sem CPF nem matrícula" })
      continue
    }
    const valor = parseValor(valores.valor ?? "")
    if (valor === null) {
      erros.push({
        linha: numeroLinha,
        motivo: `Valor inválido (“${valores.valor ?? ""}”)`,
      })
      continue
    }
    itens.push({
      linha: numeroLinha,
      cpf: cpf || null,
      matriculaFonte: matricula,
      nome: valores.nome?.replace(/\s+/g, " ").slice(0, 160) || null,
      valor,
    })
  }

  // Linha repetida no próprio arquivo (mesma pessoa, mesmo valor) não entra.
  const { unicos, repetidas } = separarRepetidas(itens)
  for (const r of repetidas) {
    erros.push({ linha: r.item.linha, motivo: `Repetida (igual à linha ${r.primeira.linha}) — não lançada` })
  }

  // Nenhuma linha válida: nada a gravar nem a perguntar.
  if (unicos.length === 0) {
    return { resultado: { identificados: 0, naoEncontrados: 0, erros: erros.sort((x, y) => x.linha - y.linha) } }
  }

  // A fonte (ou o grupo) já tem lançamentos nesta remessa: pergunta antes.
  const modo = lerModoExistente(formData.get("modo_existente"))
  if (!modo) {
    const ja = await jaLancadoNaRemessa(remessaId, fonteDb, grupo?.id)
    if (ja.qtd > 0) return { erro: textoJaLancado(ja), jaLancado: ja }
  }

  let resolvidos: Awaited<ReturnType<typeof resolverParaGravar>>
  try {
    resolvidos = await resolverParaGravar(fonteDb, grupo, remessaId, unicos)
  } catch (e) {
    return { erro: `Não foi possível identificar as pessoas da relação: ${mensagemErro(e)} Nada foi gravado.` }
  }
  let identificados = 0
  let naoEncontrados = 0
  const gravacao = await gravarRelacao({
    remessaId,
    fonteDb,
    grupoId: grupo?.id,
    substituir: modo === "substituir",
    linhas: unicos.map((item, j) => {
      const r = resolvidos[j]
      if (r.filiadoId) identificados++
      else naoEncontrados++
      return {
        fonte_pg_id: r.fonteId,
        filiado_id: r.filiadoId,
        cpf: item.cpf,
        fonte_pg_matricula: item.matriculaFonte,
        nome: item.nome,
        valor: item.valor,
        forma_recebimento: forma,
      }
    }),
  })
  if (gravacao.erro) return { erro: gravacao.erro }
  await registrarFormaNoCadastro(
    remessaId,
    resolvidos.map((r) => r.filiadoId),
    forma
  )

  invalidarCacheRemessa(remessaId)
  revalidarRecebimento(
    remessaId,
    [fonteId, ...resolvidos.flatMap((r) => (r.fonteId ? [r.fonteId] : []))],
    grupo?.id
  )
  return {
    resultado: {
      identificados,
      naoEncontrados,
      erros: erros.sort((a, b) => a.linha - b.linha),
      ...(gravacao.removidos ? { substituidos: gravacao.removidos } : {}),
    },
  }
}

/** Inclui a contribuição de UM filiado (CPF ou matrícula da fonte). */
export async function incluirContribuicao(
  _prev: EstadoContribuicoes,
  formData: FormData
): Promise<EstadoContribuicoes> {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])

  const ids = idsDoForm(formData)
  if (!ids) return { erro: "Remessa ou fonte inválida." }
  const { remessaId, fonteId, fonteDb } = ids
  const escolha = await formaDaLista(formData, fonteDb)
  if ("erro" in escolha) return { erro: escolha.erro }
  const { forma } = escolha

  const valor = parseValor(String(formData.get("valor") ?? ""))
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const escolhido = String(formData.get("filiado_id") ?? "").trim()

  let filiadoId: string
  let cpf: string | null
  let matricula: string | null

  if (escolhido && fonteDb) {
    // Filiado escolhido na lista de ativos da fonte fora da relação. A lista
    // veio da página, então o servidor reconfere: o registro é desta
    // organização e ainda não está na relação desta fonte nesta remessa.
    if (!UUID.test(escolhido)) return { erro: "Filiado inválido." }
    if (valor === null) return { erro: "Informe o valor da contribuição." }
    const [{ data: registro }, { data: jaNaRelacao }, { data: vinculo }] =
      await Promise.all([
        admin
          .from("filiacoes")
          .select("id, cpf")
          .eq("id", escolhido)
          .eq("emp_proprietaria_id", empId)
          .maybeSingle(),
        admin
          .from("filiacao_recebe")
          .select("id")
          .eq("remessa_id", remessaId)
          .eq("fonte_pg_id", fonteDb)
          .eq("filiado_id", escolhido)
          .eq("emp_proprietaria_id", empId)
          .limit(1)
          .maybeSingle(),
        admin
          .from("filiacao_vinculos")
          .select("matricula, fonte_pg_matricula")
          .eq("filiado_id", escolhido)
          .eq("fonte_pagadora_id", fonteDb)
          .eq("emp_proprietaria_id", empId)
          .is("data_desfiliacao", null)
          .is("filiacao_data_saida", null)
          .limit(1)
          .maybeSingle(),
      ])
    if (!registro) return { erro: "Filiado não encontrado nesta organização." }
    if (jaNaRelacao) {
      return {
        erro: "Este filiado já está na relação desta fonte. Recarregue a página para atualizar a lista.",
      }
    }
    filiadoId = escolhido
    cpf = (registro.cpf as string | null) ?? null
    // Mesma normalização do envio por matrícula: só dígitos.
    const matriculaVinculo =
      (vinculo?.matricula as string | null) ??
      (vinculo?.fonte_pg_matricula as string | null) ??
      ""
    matricula = matriculaVinculo.replace(/\D/g, "") || null
  } else {
    const cpfBruto = String(formData.get("cpf") ?? "").trim()
    const cpfLimpo = cpfBruto ? limparCpf(cpfBruto) : ""
    if (cpfBruto && !validarCpf(cpfLimpo)) return { erro: "CPF inválido." }
    // Sem fonte não há matrícula na fonte: casa só pelo CPF.
    matricula = fonteDb
      ? String(formData.get("matricula") ?? "").replace(/\D/g, "") || null
      : null
    if (!fonteDb && !cpfLimpo) return { erro: "Informe o CPF do filiado." }
    if (!cpfLimpo && !matricula) {
      return {
        erro: "Escolha um filiado na lista ou informe o CPF ou a matrícula na fonte.",
      }
    }
    if (valor === null) return { erro: "Informe o valor da contribuição." }
    cpf = cpfLimpo || null

    let resolvido: string | null | undefined
    try {
      ;[resolvido] = await resolverFiliadosLote(fonteDb, remessaId, [{ cpf, matriculaFonte: matricula }])
    } catch (e) {
      return { erro: `Não foi possível identificar o filiado: ${mensagemErro(e)} Nada foi gravado.` }
    }
    if (!resolvido) {
      return {
        erro: "Filiado não encontrado pelo CPF/matrícula — confira os dados ou use a importação em massa (que aceita não encontrados).",
      }
    }
    filiadoId = resolvido
  }

  const { error } = await admin.from("filiacao_recebe").insert({
    remessa_id: remessaId,
    fonte_pg_id: fonteDb,
    filiado_id: filiadoId,
    cpf,
    fonte_pg_matricula: matricula,
    valor,
    forma_recebimento: forma,
    emp_proprietaria_id: empId,
  })
  if (error) return { erro: `Não foi possível incluir: ${mensagemErro(error)}` }
  await registrarFormaNoCadastro(remessaId, [filiadoId], forma)

  invalidarCacheRemessa(remessaId)
  voltar(remessaId, fonteId, "contribuicao")
}

/**
 * Move os recebimentos desta fonte (lançamentos + comprovação de depósito)
 * para outra remessa — corrige importações feitas na remessa errada.
 */
export async function trocarRemessa(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])

  const ids = idsDoForm(formData)
  // Só a fonte move junto a comprovação do depósito; sem fonte não se aplica.
  if (!ids?.fonteDb) return { erro: "Remessa ou fonte inválida." }
  const destino = String(formData.get("remessa_destino") ?? "")
  if (!UUID.test(destino)) return { erro: "Escolha a remessa de destino." }
  if (destino === ids.remessaId) {
    return { erro: "A remessa de destino é a mesma remessa atual." }
  }

  const admin = await createAdminClient()

  // Lançamentos e depósitos juntos, numa transação; recusa se o destino já
  // tem lançamentos desta fonte (somaria) ou se uma remessa está fechada
  // (revisão da Filiação, item 10).
  const { data: movido, error } = await admin.rpc("filiacao_recebe_mover_fonte", {
    p_emp: await tenantAtual(),
    p_origem: ids.remessaId,
    p_destino: destino,
    p_fonte: ids.fonteId,
  })
  if (error) return { erro: `Não foi possível mover: ${mensagemErro(error)}` }
  const r = (movido ?? {}) as { erro?: string }
  if (r.erro) return { erro: r.erro }

  invalidarCacheRemessa(ids.remessaId)
  invalidarCacheRemessa(destino)
  revalidatePath(`/painel/filiados/receitas/${ids.remessaId}`)
  revalidatePath(`/painel/filiados/receitas/${destino}`)
  redirect(`/painel/filiados/receitas/${destino}/${ids.fonteId}?salvo=1`)
}

/**
 * Muda a condição dos cadastros marcados nas listas de conferência
 * (tornar ativos os pagantes não ativos / inativar ativos não pagantes).
 */
export async function definirCondicaoMarcados(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_receitas", ["filiacao_gestao"])

  const ids = idsDoForm(formData)
  if (!ids) return { erro: "Remessa ou fonte inválida." }

  const condicao = String(formData.get("condicao") ?? "")
  if (!["Ativo", "Inativo"].includes(condicao)) {
    return { erro: "Condição inválida." }
  }

  const marcados = formData
    .getAll("ids")
    .map(String)
    .filter((id) => UUID.test(id))
  if (marcados.length === 0) {
    return { erro: "Nenhum cadastro marcado." }
  }
  if (marcados.length > 1000) {
    return { erro: "Marque no máximo 1.000 cadastros por vez." }
  }

  const admin = await createAdminClient()
  // Aviso à pessoa (A58) só com a caixa marcada — correção em massa não manda
  // e-mail a ninguém. A condição de antes decide quem fechou uma trilha.
  const avisar = formData.get("avisar") === "on"
  const emp = await tenantAtual()
  // Condição de antes: decide quem muda de fato (como em Editar cadastro, só
  // quem muda ganha carimbo e nota no prontuário) e quem fechou uma trilha.
  const anteriores = new Map<string, string | null>()
  for (let de = 0; de < marcados.length; de += 100) {
    const { data, error } = await admin
      .from("filiacoes")
      .select("id, filiacao_condicao")
      .in("id", marcados.slice(de, de + 100))
      .eq("emp_proprietaria_id", emp)
    if (error) return { erro: `Não foi possível atualizar: ${mensagemErro(error)}` }
    for (const f of data ?? []) {
      const antes = (f.filiacao_condicao as string | null) ?? null
      if (antes !== condicao) anteriores.set(String(f.id), antes)
    }
  }
  const mudam = [...anteriores.keys()]
  // Carimba o momento da condição e a data do marco final (Ativo/Inativo) só
  // onde ainda está vazia, como Editar cadastro: uma correção não apaga
  // quando a pessoa ficou ativa de verdade, que conta para a carência.
  const agora = new Date().toISOString()
  const colData = condicao === "Ativo" ? "ativo_em" : "inativo_em"
  for (let de = 0; de < mudam.length; de += 100) {
    const bloco = mudam.slice(de, de + 100)
    const { error } = await admin
      .from("filiacoes")
      .update({ filiacao_condicao: condicao, condicao_desde: agora })
      .in("id", bloco)
      .eq("emp_proprietaria_id", emp)
    if (error) {
      return { erro: `Não foi possível atualizar: ${mensagemErro(error)}` }
    }
    const { error: erroData } = await admin
      .from("filiacoes")
      .update({ [colData]: agora })
      .in("id", bloco)
      .eq("emp_proprietaria_id", emp)
      .is(colData, null)
    if (erroData) {
      return { erro: `Não foi possível atualizar: ${mensagemErro(erroData)}` }
    }
  }
  await anotarNoProntuarioEmLote(
    [...anteriores].map(([id, anterior]) => ({
      filiacaoId: id,
      tipo: condicao === "Inativo" ? "Desfiliação" : "Filiação",
      descricao: `Condição alterada na conferência da remessa: ${anterior ?? "sem condição"} → ${condicao}.`,
    })),
    sessao.usuario.id as string
  )
  if (avisar && anteriores.size > 0) {
    depoisDaResposta(() =>
      avisarMudancasDeCondicao([...anteriores].map(([id, anterior]) => ({ id, anterior, nova: condicao })))
    )
  }

  // A condição vive no snapshot de fontes — invalida para refletir já
  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados")
  revalidatePath("/painel/filiados/lista")
  voltar(ids.remessaId, ids.fonteId, "condicoes")
}

/** Atualiza o valor de um lançamento. */
export async function atualizarContribuicao(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])

  const ids = idsDoForm(formData)
  const lancamentoId = String(formData.get("lancamento_id") ?? "")
  if (!ids || !UUID.test(lancamentoId)) return { erro: "Lançamento inválido." }

  const valor = parseValor(String(formData.get("valor") ?? ""))
  if (valor === null) return { erro: "Informe o valor." }

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("filiacao_recebe")
    .update({ valor }, { count: "exact" })
    .eq("id", lancamentoId)
    .eq("remessa_id", ids.remessaId)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Lançamento não encontrado." }

  invalidarCacheRemessa(ids.remessaId)
  voltar(ids.remessaId, ids.fonteId, "salvo")
}

/** Exclui um lançamento da remessa. */
export async function excluirContribuicao(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])

  const ids = idsDoForm(formData)
  const lancamentoId = String(formData.get("lancamento_id") ?? "")
  if (!ids || !UUID.test(lancamentoId)) return { erro: "Lançamento inválido." }

  const admin = await createAdminClient()
  const { error } = await admin
    .from("filiacao_recebe")
    .delete()
    .eq("id", lancamentoId)
    .eq("remessa_id", ids.remessaId)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }

  invalidarCacheRemessa(ids.remessaId)
  voltar(ids.remessaId, ids.fonteId, "excluido")
}

/**
 * Exclui TODOS os lançamentos desta fonte nesta remessa (desfazer uma
 * importação errada). Não toca no depósito nem em outras fontes/remessas.
 */
export async function excluirLancamentosDaFonte(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])
  const ids = idsDoForm(formData)
  if (!ids) return { erro: "Remessa ou fonte inválida." }

  const admin = await createAdminClient()
  const apagar = admin
    .from("filiacao_recebe")
    .delete({ count: "exact" })
    .eq("remessa_id", ids.remessaId)
    .eq("emp_proprietaria_id", await tenantAtual())
  const { error, count } = ids.fonteDb
    ? await apagar.eq("fonte_pg_id", ids.fonteDb)
    : await apagar.is("fonte_pg_id", null)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }

  invalidarCacheRemessa(ids.remessaId)
  revalidatePath(`/painel/filiados/receitas/${ids.remessaId}`)
  revalidatePath(`/painel/filiados/receitas/${ids.remessaId}/${ids.fonteId}`)
  redirect(
    `/painel/filiados/receitas/${ids.remessaId}/${ids.fonteId}?fonte_limpa=${count ?? 0}`
  )
}

export type EstadoCadastroNaoEncontrados = {
  erro?: string
  resultado?: ResultadoCadastro
}

/**
 * Cadastra como filiados ATIVOS da fonte os "não encontrados" marcados, com
 * os dados da relação (ver lib/db/receitas-nao-encontrados.ts). Criar
 * cadastro é da gestão de filiação.
 */
export async function cadastrarNaoEncontradosAction(
  _prev: EstadoCadastroNaoEncontrados,
  formData: FormData
): Promise<EstadoCadastroNaoEncontrados> {
  const sessao = await requirePermissao("filiacao_gestao")
  const ids = idsDoForm(formData)
  if (!ids?.fonteDb) return { erro: "Remessa ou fonte inválida." }

  let itens: ItemCadastro[] = []
  try {
    const bruto = JSON.parse(String(formData.get("itens") ?? "[]")) as unknown
    if (Array.isArray(bruto)) {
      itens = bruto
        .filter(
          (i): i is ItemCadastro =>
            typeof i?.lancamentoId === "string" && UUID.test(i.lancamentoId) && typeof i?.nome === "string"
        )
        .map((i) => ({ lancamentoId: i.lancamentoId, nome: i.nome }))
    }
  } catch {
    return { erro: "Seleção inválida." }
  }
  if (itens.length === 0) return { erro: "Marque ao menos uma pessoa." }
  if (itens.length > MAX_CADASTRO_LOTE) {
    return { erro: `Marque no máximo ${MAX_CADASTRO_LOTE} pessoas por vez.` }
  }

  const r = await cadastrarNaoEncontrados(ids.remessaId, ids.fonteDb, itens, sessao.usuario.id)
  if (r.erro) return { erro: r.erro }
  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados")
  revalidatePath("/painel/filiados/lista")
  revalidatePath(`/painel/filiados/receitas/${ids.remessaId}`)
  revalidatePath(`/painel/filiados/receitas/${ids.remessaId}/${ids.fonteId}`)
  return { resultado: r.resultado }
}
