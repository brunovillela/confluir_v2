"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { voltarNaLista } from "@/lib/lista-estado-servidor"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { MESES_REMESSA, nomeRemessaContracheques } from "@/lib/contracheque-leitura"
import {
  cancelarOrdemDoContracheque,
  gerarOrdemDoContracheque,
  obterConfigContracheques,
} from "@/lib/db/contracheques-ordens"
import {
  ehFuncionarioDaEntidade,
  naturezaRemessaContracheques,
  notificarLiberacaoPessoal,
  proximaOrdemRemessa,
} from "@/lib/db/pessoal"
import { hojeSP } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { parseValorBR } from "@/lib/valores"
import { mensagemErro } from "@/lib/erro-amigavel"

async function exigirAcesso() {
  await requirePermissao("pessoal_gestao", ["pessoal_contracheque"])
}

function revalidar(remessaId?: string) {
  // "layout": a área inteira — inclui as páginas do funcionário e do contracheque.
  revalidatePath("/painel/pessoal/contracheques", "layout")
  if (remessaId) revalidatePath(`/painel/pessoal/contracheques/${remessaId}`)
  revalidatePath("/painel/perfil/contracheques")
  revalidatePath("/painel/financeiro/ordens")
}

const NATUREZAS = [
  "mensal",
  "adiantamento",
  "decimo_terceiro",
  "ferias",
  "complementar_mensal",
] as const

/**
 * Data da liberação automática (rotina diária, lib/db/pessoal-liberacao-automatica).
 * Marcar uma data futura zera a marca de "já liberada", para a rotina rodar de novo.
 */
function lerLiberarEm(formData: FormData) {
  if (!formData.has("liberar_em")) return {}
  const liberarEm = String(formData.get("liberar_em") ?? "")
  if (liberarEm && !/^\d{4}-\d{2}-\d{2}$/.test(liberarEm)) return { erro: "Data de liberação automática inválida." }
  return {
    liberar_em: liberarEm || null,
    ...(liberarEm && liberarEm > hojeSP() ? { liberada_automaticamente_em: null } : {}),
  }
}

/**
 * Mês, ano e natureza são obrigatórios; a natureza é ÚNICA por remessa. O nome
 * não é digitado: sai deles ("Março/2026 - Mensal").
 */
function lerCamposRemessa(formData: FormData) {
  const mes = String(formData.get("mes") ?? "")
  const ano = String(formData.get("ano") ?? "").trim()
  const natureza = String(formData.get("natureza") ?? "")
  if (!MESES_REMESSA.includes(mes)) return { erro: "Escolha o mês da remessa." }
  if (!/^\d{4}$/.test(ano)) return { erro: "Informe o ano da remessa (AAAA)." }
  if (!(NATUREZAS as readonly string[]).includes(natureza)) {
    return { erro: "Escolha a natureza da remessa." }
  }
  const dataPagamento = String(formData.get("data_pagamento") ?? "")
  if (dataPagamento && !/^\d{4}-\d{2}-\d{2}$/.test(dataPagamento)) {
    return { erro: "Data de pagamento inválida." }
  }
  const liberacao = lerLiberarEm(formData)
  if ("erro" in liberacao) return { erro: liberacao.erro as string }
  const flags = {
    decimo_terceiro: natureza === "decimo_terceiro",
    ferias: natureza === "ferias",
    adiantamento: natureza === "adiantamento",
    complementar_mensal: natureza === "complementar_mensal",
  }
  return {
    ...liberacao,
    // Só vai ao banco quando o campo existe no formulário (SQL da folha).
    ...(formData.has("data_pagamento") ? { data_pagamento: dataPagamento || null } : {}),
    nome_remessa: nomeRemessaContracheques(mes, ano, naturezaRemessaContracheques(flags)),
    ...flags,
    finalizada: formData.get("finalizada") === "on",
  }
}

/** Remessa finalizada não aceita inclusão, edição ou exclusão de itens. */
async function remessaAberta(
  remessaId: string
): Promise<{ ordem: number | null } | { erro: string }> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_contracheques_remessas")
    .select("id, ordem, finalizada")
    .eq("id", remessaId)
    .maybeSingle()
  if (!data) return { erro: "Remessa não encontrada." }
  if (data.finalizada === true) {
    return {
      erro: "A remessa está finalizada — reabra a remessa para mexer nos contracheques.",
    }
  }
  return { ordem: data.ordem }
}

export async function criarRemessaContracheques(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const dados = lerCamposRemessa(formData)
  if ("erro" in dados) return dados

  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_contracheques_remessas")
    .insert({
      ...dados,
      ordem: await proximaOrdemRemessa("pessoal_contracheques_remessas"),
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error || !data) {
    return { erro: `Não foi possível criar a remessa: ${mensagemErro(error)}` }
  }

  revalidar(data.id)
  redirect(`/painel/pessoal/contracheques/${data.id}?salvo=1`)
}

export async function atualizarRemessaContracheques(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Remessa inválida." }

  const dados = lerCamposRemessa(formData)
  if ("erro" in dados) return dados

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("pessoal_contracheques_remessas")
    .update(dados, { count: "exact" })
    .eq("id", id)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Remessa não encontrada." }

  revalidar(id)
  redirect(`/painel/pessoal/contracheques/${id}?salvo=1`)
}

/** Exclusão só de remessa VAZIA — com contracheques, o caminho é excluí-los antes. */
export async function excluirRemessaContracheques(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Remessa inválida." }

  const admin = await createAdminClient()
  const { data: remessa } = await admin
    .from("pessoal_contracheques_remessas")
    .select("id, finalizada")
    .eq("id", id)
    .maybeSingle()
  if (!remessa) return { erro: "Remessa não encontrada." }

  const { count } = await admin
    .from("pessoal_contracheques")
    .select("id", { count: "exact", head: true })
    .eq("remessa_id", id)
  if ((count ?? 0) > 0) {
    return {
      erro: `A remessa tem ${count} contracheque${count === 1 ? "" : "s"} — exclua os contracheques antes.`,
    }
  }

  const { error } = await admin
    .from("pessoal_contracheques_remessas")
    .delete()
    .eq("id", id)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }

  revalidar()
  redirect("/painel/pessoal/contracheques?excluida=1")
}

// ── Contracheques da remessa ───────────────────────────────────────────────

export async function criarContracheque(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const remessaId = String(formData.get("remessa_id") ?? "")
  const funcionarioId = String(formData.get("funcionario_id") ?? "")
  const liberado = formData.get("liberado") === "on"
  if (!remessaId) return { erro: "Remessa inválida." }
  if (!funcionarioId) return { erro: "Escolha o funcionário." }
  // 30/11/2026: só de quem tem (ou teve) vínculo com a entidade — o
  // contracheque gera ordem de pagamento já autorizada.
  if (!(await ehFuncionarioDaEntidade(funcionarioId))) return { erro: "Esta pessoa não é funcionária da entidade." }

  const remessa = await remessaAberta(remessaId)
  if ("erro" in remessa) return remessa

  // A ordem de pagamento exige o valor líquido (quando a geração está ligada
  // e o registro não pediu para pular).
  const config = await obterConfigContracheques()
  const gerarOrdem = config.gerarOrdem && formData.get("gerar_ordem") !== "nao"
  const valorBruto = String(formData.get("valor_liquido") ?? "").trim()
  const valorLiquido = valorBruto ? parseValorBR(valorBruto) : null
  if (valorBruto && (valorLiquido === null || valorLiquido <= 0)) {
    return { erro: "Valor líquido inválido." }
  }
  if (gerarOrdem && !config.centroCustoId) {
    return {
      erro: "Defina o centro de custo da folha em Contracheques → Configuração antes de registrar (ou desligue ali a geração de ordens).",
    }
  }
  if (gerarOrdem && valorLiquido === null) {
    return { erro: "Informe o valor líquido — ele vira o valor da ordem de pagamento." }
  }

  const admin = await createAdminClient()
  // Um contracheque por funcionário na remessa.
  const { data: existente } = await admin
    .from("pessoal_contracheques")
    .select("id")
    .eq("remessa_id", remessaId)
    .eq("funcionario_id", funcionarioId)
    .limit(1)
  if ((existente ?? []).length > 0) {
    return { erro: "Este funcionário já tem contracheque nesta remessa." }
  }

  const arquivo = formData.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Envie o contracheque em PDF." }
  }
  if (arquivo.type !== "application/pdf") {
    return { erro: "O contracheque deve ser um arquivo PDF." }
  }
  if (arquivo.size > 5 * 1024 * 1024) {
    return { erro: "O arquivo deve ter no máximo 5 MB." }
  }

  const caminho = `contracheques/${remessaId}/${funcionarioId}-${Date.now()}.pdf`
  const { error: erroUpload } = await admin.storage
    .from("pessoal")
    .upload(caminho, arquivo, { contentType: "application/pdf" })
  if (erroUpload) return { erro: `Falha ao subir o arquivo: ${mensagemErro(erroUpload)}` }

  const { data: criado, error } = await admin
    .from("pessoal_contracheques")
    .insert({
      remessa_id: remessaId,
      funcionario_id: funcionarioId,
      ordem: remessa.ordem,
      liberado,
      arquivo: caminho,
      ...(valorLiquido !== null && config.disponivel ? { valor_liquido: valorLiquido } : {}),
    })
    .select("id")
    .single()
  if (error || !criado) {
    await admin.storage.from("pessoal").remove([caminho])
    return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
  }

  const dadosRemessa = await dadosDaRemessa(remessaId)

  let aviso = ""
  if (gerarOrdem && valorLiquido !== null) {
    const ordem = await gerarOrdemDoContracheque({
      contrachequeId: criado.id,
      funcionarioId,
      remessa: dadosRemessa,
      valorLiquido,
      pdf: arquivo,
    })
    if (ordem.erro) {
      // Sem ordem, o registro não vale: o pedido é que um gere o outro.
      await admin.from("pessoal_contracheques").delete().eq("id", criado.id)
      await admin.storage.from("pessoal").remove([caminho])
      return { erro: ordem.erro }
    }
    aviso = ordem.semDadosBancarios
      ? " Ordem de pagamento gerada — o funcionário não tem conta nem Pix cadastrados; complete na ficha dele antes do pagamento."
      : " Ordem de pagamento gerada."
  }

  if (liberado) {
    await notificarLiberacaoPessoal(
      funcionarioId,
      "contracheque",
      dadosRemessa.nome,
      criado.id
    )
  }

  revalidar(remessaId)
  return { ok: `Contracheque adicionado.${aviso}` }
}

async function dadosDaRemessa(remessaId: string) {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_contracheques_remessas")
    .select("*")
    .eq("id", remessaId)
    .maybeSingle()
  return {
    id: remessaId,
    nome: (data?.nome_remessa as string | null) ?? null,
    natureza: data ? naturezaRemessaContracheques(data) : "Mensal",
    dataPagamento: (data?.data_pagamento as string | null) ?? null,
  }
}

/**
 * Gera a ordem de um contracheque que ficou sem (registrado antes da
 * configuração ou com a geração pulada). Reusa o PDF que já está no bucket.
 */
export async function gerarOrdemContrachequeAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()
  const id = String(formData.get("id") ?? "")
  const remessaId = String(formData.get("remessa_id") ?? "")
  if (!id || !remessaId) return { erro: "Contracheque inválido." }
  const valorLiquido = parseValorBR(String(formData.get("valor_liquido") ?? ""))
  if (valorLiquido === null || valorLiquido <= 0) return { erro: "Informe o valor líquido." }

  const admin = await createAdminClient()
  const { data: item } = await admin
    .from("pessoal_contracheques")
    .select("id, funcionario_id, arquivo, ordem_pagamento_id")
    .eq("id", id)
    .eq("remessa_id", remessaId)
    .maybeSingle()
  if (!item?.funcionario_id) return { erro: "Contracheque não encontrado." }
  if (item.ordem_pagamento_id) return { erro: "Este contracheque já tem ordem de pagamento." }
  if (!(await obterConfigContracheques()).centroCustoId) {
    return { erro: "Defina o centro de custo da folha em Contracheques → Configuração." }
  }
  if (!item.arquivo || /^(https?:)?\/\//.test(item.arquivo)) {
    return { erro: "O PDF deste contracheque é do sistema antigo — envie-o de novo para gerar a ordem." }
  }
  const { data: pdf, error: erroPdf } = await admin.storage.from("pessoal").download(item.arquivo)
  if (erroPdf || !pdf) return { erro: `Não foi possível ler o PDF: ${mensagemErro(erroPdf)}` }

  const ordem = await gerarOrdemDoContracheque({
    contrachequeId: id,
    funcionarioId: item.funcionario_id,
    remessa: await dadosDaRemessa(remessaId),
    valorLiquido,
    pdf,
  })
  if (ordem.erro) return { erro: ordem.erro }
  revalidar(remessaId)
  return { ok: "Ordem de pagamento gerada." }
}

export async function alternarLiberadoContracheque(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  const remessaId = String(formData.get("remessa_id") ?? "")
  const liberado = String(formData.get("liberado") ?? "") === "true"
  if (!id || !remessaId) return { erro: "Contracheque inválido." }

  const remessa = await remessaAberta(remessaId)
  if ("erro" in remessa) return remessa

  const admin = await createAdminClient()
  const { data: alterados, error } = await admin
    .from("pessoal_contracheques")
    .update({ liberado })
    .eq("id", id)
    .eq("remessa_id", remessaId)
    .select("funcionario_id")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if ((alterados ?? []).length === 0) {
    return { erro: "Contracheque não encontrado." }
  }

  // Liberar dispara aviso ao funcionário (notificação interna + email).
  if (liberado && alterados![0].funcionario_id) {
    const { data: r } = await admin
      .from("pessoal_contracheques_remessas")
      .select("nome_remessa")
      .eq("id", remessaId)
      .maybeSingle()
    await notificarLiberacaoPessoal(
      alterados![0].funcionario_id,
      "contracheque",
      r?.nome_remessa ?? null,
      id
    )
  }

  revalidar(remessaId)
  return { ok: liberado ? "Contracheque liberado." : "Contracheque bloqueado." }
}

export async function excluirContracheque(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  const remessaId = String(formData.get("remessa_id") ?? "")
  if (!id || !remessaId) return { erro: "Contracheque inválido." }

  const remessa = await remessaAberta(remessaId)
  if ("erro" in remessa) return remessa

  const admin = await createAdminClient()
  const { data: item } = await admin
    .from("pessoal_contracheques")
    .select("*")
    .eq("id", id)
    .eq("remessa_id", remessaId)
    .maybeSingle()
  if (!item) return { erro: "Contracheque não encontrado." }

  // A ordem gerada cai junto (cancelada, não apagada); se já foi paga, trava.
  const ordemId = typeof item.ordem_pagamento_id === "string" ? item.ordem_pagamento_id : null
  if (ordemId) {
    const { erro } = await cancelarOrdemDoContracheque(
      ordemId,
      "contracheque excluído na remessa de contracheques do Pessoal."
    )
    if (erro) return { erro }
  }

  const { error, count } = await admin
    .from("pessoal_contracheques")
    .delete({ count: "exact" })
    .eq("id", id)
    .eq("remessa_id", remessaId)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Contracheque não encontrado." }

  revalidar(remessaId)
  return { ok: ordemId ? "Contracheque excluído e ordem de pagamento cancelada." : "Contracheque excluído." }
}

/**
 * Liberar ou bloquear em massa: os marcados (ids) ou todos da remessa. Só
 * muda quem está do outro lado; liberar avisa cada funcionário, como o
 * liberar de um a um (components/liberacao-em-massa).
 */
export async function liberacaoEmMassaContracheques(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()
  const remessaId = String(formData.get("remessa_id") ?? "")
  const liberar = formData.get("modo") === "liberar"
  const todos = formData.get("escopo") === "todos"
  const ids = formData.getAll("ids").map(String).filter(Boolean)
  if (!remessaId) return { erro: "Remessa inválida." }
  if (!todos && ids.length === 0) return { erro: "Marque ao menos um contracheque." }

  const remessa = await remessaAberta(remessaId)
  if ("erro" in remessa) return remessa

  const admin = await createAdminClient()
  // Só quem está do outro lado; bloqueado pode estar como null (legado).
  let consulta = admin.from("pessoal_contracheques").select("id, funcionario_id").eq("remessa_id", remessaId)
  consulta = liberar ? consulta.or("liberado.is.null,liberado.eq.false") : consulta.eq("liberado", true)
  if (!todos) consulta = consulta.in("id", ids)
  const { data: alvo, error: erroAlvo } = await consulta
  if (erroAlvo) return { erro: `Não foi possível ler os contracheques: ${mensagemErro(erroAlvo)}` }
  const mudar = alvo ?? []
  if (mudar.length === 0) return { ok: liberar ? "Nenhum precisava ser liberado." : "Nenhum precisava ser bloqueado." }

  const { error } = await admin
    .from("pessoal_contracheques")
    .update({ liberado: liberar })
    .in("id", mudar.map((m) => m.id))
    .eq("remessa_id", remessaId)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }

  if (liberar) {
    const { data: r } = await admin
      .from("pessoal_contracheques_remessas")
      .select("nome_remessa")
      .eq("id", remessaId)
      .maybeSingle()
    for (const m of mudar) {
      if (m.funcionario_id) {
        await notificarLiberacaoPessoal(m.funcionario_id, "contracheque", r?.nome_remessa ?? null, m.id)
      }
    }
  }

  revalidar(remessaId)
  return {
    ok: liberar
      ? `${mudar.length} contracheque(s) liberado(s); cada funcionário foi avisado.`
      : `${mudar.length} contracheque(s) bloqueado(s).`,
  }
}

/**
 * Transfere o contracheque para outra remessa ABERTA (as duas precisam estar
 * abertas). O PDF, o líquido, a liberação e a ordem de pagamento vão junto;
 * só muda a remessa. Um contracheque por funcionário em cada remessa.
 */
export async function transferirContracheque(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirAcesso()

  const id = String(formData.get("id") ?? "")
  const origemId = String(formData.get("remessa_id") ?? "")
  const destinoId = String(formData.get("destino_id") ?? "")
  if (!id || !origemId) return { erro: "Contracheque inválido." }
  if (!destinoId) return { erro: "Escolha a remessa de destino." }
  if (destinoId === origemId) return { erro: "Escolha outra remessa." }

  const origem = await remessaAberta(origemId)
  if ("erro" in origem) return origem
  const destino = await remessaAberta(destinoId)
  if ("erro" in destino) return { erro: "A remessa de destino está finalizada ou não existe — escolha uma remessa aberta." }

  const admin = await createAdminClient()
  const { data: cc } = await admin
    .from("pessoal_contracheques")
    .select("id, funcionario_id")
    .eq("id", id)
    .eq("remessa_id", origemId)
    .maybeSingle()
  if (!cc) return { erro: "Contracheque não encontrado." }
  if (cc.funcionario_id) {
    const { data: existente } = await admin
      .from("pessoal_contracheques")
      .select("id")
      .eq("remessa_id", destinoId)
      .eq("funcionario_id", cc.funcionario_id)
      .limit(1)
    if ((existente ?? []).length > 0) {
      return { erro: "O funcionário já tem contracheque na remessa de destino — exclua um dos dois antes." }
    }
  }

  const { error } = await admin
    .from("pessoal_contracheques")
    .update({ remessa_id: destinoId, ordem: destino.ordem })
    .eq("id", id)
    .eq("remessa_id", origemId)
  if (error) return { erro: `Não foi possível transferir: ${mensagemErro(error)}` }

  const { data: nomeDestino } = await admin
    .from("pessoal_contracheques_remessas")
    .select("nome_remessa")
    .eq("id", destinoId)
    .maybeSingle()
  revalidar(origemId)
  revalidar(destinoId)
  redirect(await voltarNaLista(`/painel/pessoal/contracheques/${origemId}`, { transferido: nomeDestino?.nome_remessa ?? "outra remessa" }, "registros"))
}
