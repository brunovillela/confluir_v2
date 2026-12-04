"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { voltarNaLista } from "@/lib/lista-estado-servidor"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { depoisDaResposta } from "@/lib/db/avisos"
import { notificarLiberacaoPessoal, proximaOrdemRemessa } from "@/lib/db/pessoal"
import { regrasApuracaoPonto, salvarPercentuaisHoraExtra, salvarRegrasApuracaoPonto } from "@/lib/db/ponto-config"
import { lerCartaoPdf } from "@/lib/db/ponto-cartao-ia"
import { regraNegativas, type RegrasApuracao } from "@/lib/ponto-apuracao"
import { apurarLeitura } from "@/lib/db/ponto-importacao"
import { lerEspelhoDoRegistro } from "@/lib/db/ponto-marcacoes"
import { recalcularPosteriores } from "@/lib/db/ponto-cascata"
import { horasDaLinha, registrarMudancaHoras } from "@/lib/db/ponto-horas-historico"
import { registrarFechamento } from "@/lib/db/ponto-ciencia"
import { hojeSP, nomesDosUsuarios } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { duasCasas, lerHoras } from "@/lib/horas"
import { saldoRemanescente } from "@/lib/ponto-saldo"
import { mensagemErro } from "@/lib/erro-amigavel"

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
]

async function exigirGestao() {
  await requirePermissao("pessoal_gestao")
}

function revalidar(remessaId?: string) {
  revalidatePath("/painel/pessoal/ponto")
  if (remessaId) revalidatePath(`/painel/pessoal/ponto/${remessaId}`)
  revalidatePath("/painel/perfil/contracheques")
}

/** Remessa finalizada não aceita inclusão, edição ou exclusão de itens. */
async function remessaAberta(
  remessaId: string
): Promise<{ ordem: number | null; nome: string | null } | { erro: string }> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, ordem, nome_remessa, finalizada")
    .eq("id", remessaId)
    .maybeSingle()
  if (!data) return { erro: "Remessa não encontrada." }
  if (data.finalizada === true) {
    return {
      erro: "A remessa está finalizada — reabra a remessa para mexer nos registros.",
    }
  }
  return { ordem: data.ordem, nome: data.nome_remessa }
}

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

function lerCamposRemessa(formData: FormData) {
  const mes = String(formData.get("mes_referencia_os") ?? "")
  const ano = String(formData.get("ano_referencia_os") ?? "").trim()
  if (!MESES.includes(mes)) return { erro: "Escolha o mês de referência." }
  if (!/^\d{4}$/.test(ano)) return { erro: "Informe o ano de referência (AAAA)." }
  const liberacao = lerLiberarEm(formData)
  if ("erro" in liberacao) return { erro: liberacao.erro as string }
  return {
    ...liberacao,
    mes_referencia_os: mes,
    ano_referencia_os: ano,
    nome_remessa: `${mes}/${ano}`,
    finalizada: formData.get("finalizada") === "on",
  }
}

/**
 * Uma remessa por mês/ano: confere antes de gravar, para a mensagem sair
 * clara. O índice único do banco (pessoal_registro_ponto_remessas_mes_unico)
 * barra a corrida de dois envios. `exceto` é a própria remessa, na edição.
 */
async function remessaDoMesJaExiste(mes: string, ano: string, exceto?: string): Promise<boolean> {
  const admin = await createAdminClient()
  let consulta = admin
    .from("pessoal_registro_ponto_remessas")
    .select("id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("mes_referencia_os", mes)
    .eq("ano_referencia_os", ano)
    .limit(1)
  if (exceto) consulta = consulta.neq("id", exceto)
  const { data } = await consulta
  return (data ?? []).length > 0
}

export async function criarRemessaPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirGestao()

  const dados = lerCamposRemessa(formData)
  if ("erro" in dados) return dados
  if (await remessaDoMesJaExiste(dados.mes_referencia_os, dados.ano_referencia_os)) {
    return { erro: `Já existe a remessa de ${dados.nome_remessa}. Abra a remessa existente na lista.` }
  }

  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_registro_ponto_remessas")
    .insert({
      ...dados,
      ordem: await proximaOrdemRemessa("pessoal_registro_ponto_remessas"),
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error?.code === "23505") {
    return { erro: `Já existe a remessa de ${dados.nome_remessa}. Abra a remessa existente na lista.` }
  }
  if (error || !data) {
    return { erro: `Não foi possível criar a remessa: ${mensagemErro(error)}` }
  }

  revalidar(data.id)
  redirect(`/painel/pessoal/ponto/${data.id}?salvo=1`)
}

export async function atualizarRemessaPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Remessa inválida." }

  const dados = lerCamposRemessa(formData)
  if ("erro" in dados) return dados

  const admin = await createAdminClient()
  // Fechamento do mês (Onda 4, 29/11/2026): finalizar e reabrir deixam rastro;
  // reabrir exige o motivo.
  const { data: antes } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("finalizada, mes_referencia_os, ano_referencia_os")
    .eq("id", id)
    .maybeSingle()
  // Só confere ao mudar o mês/ano: duplicada antiga continua editável.
  const mudouMes =
    antes?.mes_referencia_os !== dados.mes_referencia_os || antes?.ano_referencia_os !== dados.ano_referencia_os
  if (mudouMes && (await remessaDoMesJaExiste(dados.mes_referencia_os, dados.ano_referencia_os, id))) {
    return { erro: `Já existe outra remessa de ${dados.nome_remessa}.` }
  }
  const estavaFinalizada = antes?.finalizada === true
  const motivoReabertura = String(formData.get("motivo_reabertura") ?? "").trim()
  if (estavaFinalizada && !dados.finalizada && motivoReabertura.length < 5) {
    return { erro: "Para reabrir a remessa finalizada, informe o motivo (fica registrado)." }
  }
  const { error, count } = await admin
    .from("pessoal_registro_ponto_remessas")
    .update(dados, { count: "exact" })
    .eq("id", id)
  if (error?.code === "23505") return { erro: `Já existe outra remessa de ${dados.nome_remessa}.` }
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Remessa não encontrada." }
  if (estavaFinalizada !== dados.finalizada) {
    await registrarFechamento(id, dados.finalizada ? "finalizada" : "reaberta", dados.finalizada ? null : motivoReabertura, String(sessao.usuario.id)).catch(() => undefined)
  }

  revalidar(id)
  redirect(`/painel/pessoal/ponto/${id}?salvo=1`)
}

/** Exclusão só de remessa VAZIA. */
/**
 * Apaga registros de ponto por inteiro: desliga deles os avisos de liberação
 * (o aviso continua no histórico do funcionário, sem link), apaga as linhas e
 * os PDFs dos espelhos guardados no Storage (os do Bubble são links externos).
 */
async function apagarRegistrosPonto(ids: string[]): Promise<{ erro?: string }> {
  if (!ids.length) return {}
  const admin = await createAdminClient()
  const { data: registros } = await admin.from("pessoal_registro_ponto").select("id, arquivo").in("id", ids)
  const { error: erroAvisos } = await admin
    .from("notificacoes")
    .update({ registro_ponto_id_fk: null })
    .in("registro_ponto_id_fk", ids)
  if (erroAvisos) return { erro: `Não foi possível desligar os avisos: ${mensagemErro(erroAvisos)}` }
  const { error } = await admin.from("pessoal_registro_ponto").delete().in("id", ids)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  const arquivos = (registros ?? [])
    .map((r) => r.arquivo as string | null)
    .filter((a): a is string => !!a && !/^(https?:)?\/\//.test(a))
  // Falha ao apagar o PDF não desfaz a exclusão: no máximo sobra o arquivo.
  if (arquivos.length) await admin.storage.from("pessoal").remove(arquivos)
  return {}
}

export async function excluirRemessaPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirGestao()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Remessa inválida." }

  const admin = await createAdminClient()
  const { data: remessa } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, finalizada")
    .eq("id", id)
    .maybeSingle()
  if (!remessa) return { erro: "Remessa não encontrada." }

  // Com registros, só com a confirmação explícita ("excluir a remessa inteira").
  const { data: registros } = await admin.from("pessoal_registro_ponto").select("id").eq("remessa_id", id)
  const ids = (registros ?? []).map((r) => r.id as string)
  // Vazia sai mesmo finalizada; com registros, só reabrindo antes.
  if (ids.length > 0 && remessa.finalizada === true) {
    return { erro: "Remessa finalizada com registros não pode ser excluída — reabra antes." }
  }
  if (ids.length > 0 && formData.get("com_registros") !== "1") {
    return {
      erro: `A remessa tem ${ids.length} registro${ids.length === 1 ? "" : "s"} de ponto — confirme a exclusão da remessa inteira.`,
    }
  }
  const apagados = await apagarRegistrosPonto(ids)
  if (apagados.erro) return apagados

  const { error } = await admin
    .from("pessoal_registro_ponto_remessas")
    .delete()
    .eq("id", id)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  // A resenha da IA da remessa perde o objeto.
  await admin
    .from("pessoal_ponto_resenhas")
    .delete()
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("escopo", "remessa")
    .eq("chave", id)

  revalidar()
  redirect("/painel/pessoal/ponto?excluida=1")
}

// ── Registros de ponto da remessa ──────────────────────────────────────────

const CAMPOS_HORAS = [
  ["horas_realizadas_70", "Realizadas (faixa 1)"],
  ["horas_pagas_70", "Pagas (faixa 1)"],
  ["saldo_remessa_anterior_70", "Saldo da remessa anterior (faixa 1)"],
  ["horas_realizadas_100", "Realizadas (faixa 2)"],
  ["horas_pagas_100", "Pagas (faixa 2)"],
  ["saldo_remessa_anterior_100", "Saldo da remessa anterior (faixa 2)"],
] as const

/**
 * Horas digitadas em HH:MM (ou decimal) → decimais com duas casas. O saldo
 * remanescente não vem do formulário: é a conta saldo anterior + realizadas −
 * pagas, para cada percentual.
 */
function lerCamposHoras(formData: FormData): Record<string, number | null> | { erro: string } {
  const horas: Record<string, number | null> = {}
  for (const [campo, rotulo] of CAMPOS_HORAS) {
    const valor = lerHoras(String(formData.get(campo) ?? ""))
    if (valor !== null && Number.isNaN(valor)) {
      return { erro: `Valor inválido em "${rotulo}" — use horas e minutos (ex.: 10:30).` }
    }
    horas[campo] = valor === null ? null : duasCasas(valor)
  }
  for (const pct of ["70", "100"] as const) {
    const partes = [horas[`saldo_remessa_anterior_${pct}`], horas[`horas_realizadas_${pct}`], horas[`horas_pagas_${pct}`]]
    horas[`saldo_remanescente_${pct}`] = saldoRemanescente(partes[0], partes[1], partes[2])
  }
  return horas
}

/** Upload opcional do espelho de ponto (PDF) — retorna caminho ou null. */
async function subirArquivoPonto(
  formData: FormData,
  remessaId: string
): Promise<{ caminho: string | null } | { erro: string }> {
  const arquivo = formData.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) return { caminho: null }
  if (arquivo.type !== "application/pdf") {
    return { erro: "O espelho de ponto deve ser um arquivo PDF." }
  }
  if (arquivo.size > 5 * 1024 * 1024) {
    return { erro: "O arquivo deve ter no máximo 5 MB." }
  }
  const admin = await createAdminClient()
  const caminho = `ponto/${remessaId}/${Date.now()}.pdf`
  const { error } = await admin.storage
    .from("pessoal")
    .upload(caminho, arquivo, { contentType: "application/pdf" })
  if (error) return { erro: `Falha ao subir o arquivo: ${mensagemErro(error)}` }
  return { caminho }
}

export async function criarRegistroPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirGestao()

  const remessaId = String(formData.get("remessa_id") ?? "")
  const funcionarioId = String(formData.get("funcionario_id") ?? "")
  if (!remessaId) return { erro: "Remessa inválida." }
  if (!funcionarioId) return { erro: "Escolha o funcionário." }

  const horas = lerCamposHoras(formData)
  if ("erro" in horas) return horas

  const remessa = await remessaAberta(remessaId)
  if ("erro" in remessa) return remessa

  const admin = await createAdminClient()
  // Um registro por funcionário na remessa.
  const { data: existente } = await admin
    .from("pessoal_registro_ponto")
    .select("id")
    .eq("remessa_id", remessaId)
    .eq("funcionario_id", funcionarioId)
    .limit(1)
  if ((existente ?? []).length > 0) {
    return { erro: "Este funcionário já tem registro de ponto nesta remessa." }
  }

  const upload = await subirArquivoPonto(formData, remessaId)
  if ("erro" in upload) return upload

  const liberado = formData.get("liberado") === "on"
  const { data: criado, error } = await admin
    .from("pessoal_registro_ponto")
    .insert({
      remessa_id: remessaId,
      funcionario_id: funcionarioId,
      ordem: remessa.ordem,
      liberado,
      arquivo: upload.caminho,
      ...horas,
    })
    .select("id")
    .single()
  if (error || !criado) {
    // Dois cliques ou duas abas (04/12/2026): o índice único barra o segundo.
    if (error?.code === "23505") return { erro: "Este funcionário já tem registro de ponto nesta remessa." }
    return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
  }

  // Criação à mão entra no histórico das horas (Onda 4, 04/12/2026).
  await registrarMudancaHoras({
    registroId: String(criado.id),
    funcionarioId,
    origem: "edicao",
    motivo: "Registro criado à mão",
    antes: {},
    depois: horasDaLinha(horas as Record<string, unknown>),
  })
  if (liberado) {
    await notificarLiberacaoPessoal(funcionarioId, "ponto", remessa.nome, criado.id)
  }
  // Marcações do espelho para os indicadores (lib/db/ponto-marcacoes), sem fazer esperar.
  if (upload.caminho) depoisDaResposta(() => lerEspelhoDoRegistro(criado.id))

  const cascata = await cascataSePedida(formData, remessaId, funcionarioId)
  revalidar(remessaId)
  redirect(await voltarNaLista(`/painel/pessoal/ponto/${remessaId}`, `salvo=1&linha=${criado.id}${cascata}`, `registro-${criado.id}`))
}

export async function atualizarRegistroPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirGestao()

  const id = String(formData.get("id") ?? "")
  const remessaId = String(formData.get("remessa_id") ?? "")
  if (!id || !remessaId) return { erro: "Registro inválido." }

  const horas = lerCamposHoras(formData)
  if ("erro" in horas) return horas

  const remessa = await remessaAberta(remessaId)
  if ("erro" in remessa) return remessa

  const upload = await subirArquivoPonto(formData, remessaId)
  if ("erro" in upload) return upload

  const admin = await createAdminClient()
  const { data: anterior } = await admin
    .from("pessoal_registro_ponto")
    .select("liberado, funcionario_id, horas_realizadas_70, horas_realizadas_100, horas_pagas_70, horas_pagas_100, saldo_remessa_anterior_70, saldo_remessa_anterior_100, saldo_remanescente_70, saldo_remanescente_100")
    .eq("id", id)
    .eq("remessa_id", remessaId)
    .maybeSingle()
  if (!anterior) return { erro: "Registro não encontrado." }
  // Horas pagas mudadas à mão deixam de ser "do contracheque" (Fase 2, 28/11/2026):
  // o valor pago da faixa mudada some, para não ficar um R$ que não bate com as horas.
  const mudou = (a: unknown, b: number | null) => Number(a ?? 0).toFixed(2) !== Number(b ?? 0).toFixed(2)
  const pagas70 = mudou(anterior.horas_pagas_70, horas.horas_pagas_70)
  const pagas100 = mudou(anterior.horas_pagas_100, horas.horas_pagas_100)
  const origemPagas =
    pagas70 || pagas100
      ? { pagas_contracheque_id: null, pagas_lidas_em: null, ...(pagas70 ? { valor_pago_70: null } : {}), ...(pagas100 ? { valor_pago_100: null } : {}) }
      : {}

  const liberado = formData.get("liberado") === "on"
  const { error, count } = await admin
    .from("pessoal_registro_ponto")
    .update(
      {
        liberado,
        ...(upload.caminho ? { arquivo: upload.caminho } : {}),
        ...horas,
        ...origemPagas,
      },
      { count: "exact" }
    )
    .eq("id", id)
    .eq("remessa_id", remessaId)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Registro não encontrado." }
  await registrarMudancaHoras({
    registroId: id,
    funcionarioId: anterior.funcionario_id ? String(anterior.funcionario_id) : null,
    origem: "edicao",
    motivo: null,
    antes: horasDaLinha(anterior as Record<string, unknown>),
    depois: horasDaLinha(horas),
  })

  if (upload.caminho) depoisDaResposta(() => lerEspelhoDoRegistro(id))

  // Aviso só na TRANSIÇÃO para liberado (não repete a cada edição).
  if (liberado && anterior.liberado !== true && anterior.funcionario_id) {
    await notificarLiberacaoPessoal(
      anterior.funcionario_id,
      "ponto",
      remessa.nome,
      id
    )
  }

  const cascata = anterior.funcionario_id ? await cascataSePedida(formData, remessaId, anterior.funcionario_id) : ""
  revalidar(remessaId)
  redirect(await voltarNaLista(`/painel/pessoal/ponto/${remessaId}`, `salvo=1&linha=${id}${cascata}`, `registro-${id}`))
}

/**
 * O gestor respondeu "Recalcular" no formulário: refaz os saldos do
 * funcionário nas remessas posteriores (lib/db/ponto-cascata). Devolve os
 * parâmetros da mensagem na volta à remessa.
 */
async function cascataSePedida(formData: FormData, remessaId: string, funcionarioId: string): Promise<string> {
  if (formData.get("recalcular_posteriores") !== "1") return ""
  try {
    const r = await recalcularPosteriores(remessaId, funcionarioId)
    revalidatePath("/painel/pessoal/ponto", "layout")
    return `&recalculadas=${encodeURIComponent(r.recalculadas.join("|"))}${r.paradaEm ? `&parada=${encodeURIComponent(r.paradaEm)}` : ""}${r.paradaNoAcerto ? `&parada_acerto=${r.paradaNoAcerto}` : ""}`
  } catch (e) {
    return `&erro_cascata=${encodeURIComponent(mensagemErro(e))}`
  }
}

export async function excluirRegistroPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirGestao()

  const id = String(formData.get("id") ?? "")
  const remessaId = String(formData.get("remessa_id") ?? "")
  if (!id || !remessaId) return { erro: "Registro inválido." }

  const remessa = await remessaAberta(remessaId)
  if ("erro" in remessa) return remessa

  const admin = await createAdminClient()
  const { data: registro } = await admin
    .from("pessoal_registro_ponto")
    .select("id, funcionario_id")
    .eq("id", id)
    .eq("remessa_id", remessaId)
    .maybeSingle()
  if (!registro) return { erro: "Registro não encontrado." }
  const apagado = await apagarRegistrosPonto([id])
  if (apagado.erro) return apagado

  // Sem este registro, as remessas seguintes partem do saldo da remessa
  // anterior a esta (se o gestor pediu para recalcular).
  const cascata = registro.funcionario_id ? await cascataSePedida(formData, remessaId, registro.funcionario_id) : ""
  revalidar(remessaId)
  if (cascata) redirect(await voltarNaLista(`/painel/pessoal/ponto/${remessaId}`, `excluido=1${cascata}`, "registros"))
  return { ok: "Registro excluído." }
}

// ── Regras de hora extra da entidade (percentuais e apuração) ──────────────

export async function salvarRegrasHoraExtraAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirGestao()
  const ler = (campo: string) => Number(String(formData.get(campo) ?? "").trim().replace(",", "."))
  const faixa1 = ler("faixa1")
  const faixa2 = ler("faixa2")
  if (![faixa1, faixa2].every((p) => Number.isFinite(p) && p > 0 && p <= 300)) {
    return { erro: "Informe os dois percentuais entre 1 e 300 (ex.: 50 e 100)." }
  }
  const tolerancia = ler("tolerancia")
  if (!Number.isInteger(tolerancia) || tolerancia < 0 || tolerancia > 60) {
    return { erro: "A tolerância diária vai de 0 a 60 minutos." }
  }
  const regras: RegrasApuracao = {
    faixa2Sabado: formData.get("faixa2_sabado") === "on",
    faixa2Domingo: formData.get("faixa2_domingo") === "on",
    faixa2Feriado: formData.get("faixa2_feriado") === "on",
    negativas: regraNegativas(formData.get("negativas")),
    toleranciaDiariaMin: tolerancia,
    ocorrenciasAbonam: [
      ...new Set(
        String(formData.get("abonam") ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      ),
    ],
    mesSemBatidas: formData.get("mes_sem_batidas") === "lancar" ? "lancar" : "alertar",
  }
  const p = await salvarPercentuaisHoraExtra(faixa1, faixa2)
  if (p.erro) return { erro: p.erro }
  const r = await salvarRegrasApuracaoPonto(regras)
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/pessoal", "layout")
  revalidatePath("/painel/perfil/ponto")
  return { ok: "Regras salvas. Valem para as próximas apurações; importações já lidas podem ser reapuradas." }
}

// ── Isenção de registro de ponto ────────────────────────────────────────────

const DATA = /^\d{4}-\d{2}-\d{2}$/

function revalidarIsencoes(funcionarioId?: string) {
  revalidatePath("/painel/pessoal/ponto", "layout")
  if (funcionarioId) revalidatePath(`/painel/pessoal/ponto/funcionario/${funcionarioId}`)
}

export async function criarIsencaoPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const funcionarioId = String(formData.get("funcionario_id") ?? "")
  const inicio = String(formData.get("inicio") ?? "")
  const fim = String(formData.get("fim") ?? "").trim()
  const justificativa = String(formData.get("justificativa") ?? "").trim()
  if (!funcionarioId) return { erro: "Escolha o funcionário.", campo: "funcionario_id" }
  if (!DATA.test(inicio)) return { erro: "Informe o início da isenção.", campo: "inicio" }
  if (fim && !DATA.test(fim)) return { erro: "Data de fim inválida.", campo: "fim" }
  if (fim && fim < inicio) return { erro: "O fim não pode ser antes do início.", campo: "fim" }
  if (justificativa.length < 5) return { erro: "Escreva a justificativa.", campo: "justificativa" }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // Sobreposição com outra isenção do mesmo funcionário confunde o histórico.
  const { data: outras } = await admin
    .from("pessoal_ponto_isencoes")
    .select("inicio, fim")
    .eq("emp_proprietaria_id", emp)
    .eq("funcionario_id", funcionarioId)
  const fimNovo = fim || "9999-12-31"
  const choca = (outras ?? []).find((o) => o.inicio <= fimNovo && (o.fim ?? "9999-12-31") >= inicio)
  if (choca) {
    return {
      erro: "Este funcionário já tem uma isenção que cobre parte desse período. Encerre ou exclua a anterior antes.",
      campo: "inicio",
    }
  }

  const { error } = await admin.from("pessoal_ponto_isencoes").insert({
    emp_proprietaria_id: emp,
    funcionario_id: funcionarioId,
    inicio,
    fim: fim || null,
    justificativa,
    registrado_por: sessao.usuario.id,
  })
  if (error) return { erro: `Não foi possível registrar: ${mensagemErro(error)}` }
  revalidarIsencoes(funcionarioId)
  // Volta para onde a isenção foi aberta (a aba Isenções ou a página do funcionário).
  const voltar = String(formData.get("voltar") ?? "")
  const destino = voltar.startsWith("/painel/pessoal/ponto") ? voltar : "/painel/pessoal/ponto?aba=isencoes"
  redirect(`${destino}${destino.includes("?") ? "&" : "?"}salvo=1`)
}

/** Encerra uma isenção sem prazo (ou antecipa o fim): o histórico fica. */
export async function encerrarIsencaoPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const id = String(formData.get("id") ?? "")
  const fim = String(formData.get("fim") ?? "")
  if (!id || !DATA.test(fim)) return { erro: "Informe o último dia da isenção." }
  const admin = await createAdminClient()
  const { data: atual } = await admin
    .from("pessoal_ponto_isencoes")
    .select("funcionario_id, inicio, fim")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .maybeSingle()
  if (!atual) return { erro: "Isenção não encontrada." }
  if (fim < atual.inicio) return { erro: "O fim não pode ser antes do início." }
  if (atual.fim && fim > atual.fim) return { erro: "Para estender, registre uma nova isenção." }
  const { error } = await admin
    .from("pessoal_ponto_isencoes")
    .update({ fim, encerrado_por: sessao.usuario.id, encerrado_em: new Date().toISOString() })
    .eq("id", id)
  if (error) return { erro: `Não foi possível encerrar: ${mensagemErro(error)}` }
  revalidarIsencoes(atual.funcionario_id)
  return { ok: "Isenção encerrada." }
}

/** Exclui uma isenção lançada por engano. */
export async function excluirIsencaoPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirGestao()
  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Isenção inválida." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_ponto_isencoes")
    .delete()
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .select("funcionario_id")
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  if (!data?.length) return { erro: "Isenção não encontrada." }
  revalidarIsencoes(data[0].funcionario_id)
  return { ok: "Isenção excluída." }
}

export type ApuracaoEspelho =
  | { erro: string }
  | { faixa1: number; faixa2: number; alertas: string[] }

/**
 * Apura as horas do mês pelas BATIDAS do espelho escolhido no registro
 * individual (as mesmas regras da importação do relatório): a IA transcreve
 * jornada, batidas e ocorrências e o código faz a conta — os totais impressos
 * no relatório servem só de conferência. Não grava nada; o formulário preenche
 * as realizadas e o gestor confere antes de salvar.
 */
export async function apurarEspelhoAction(formData: FormData): Promise<ApuracaoEspelho> {
  await exigirGestao()
  const arquivo = formData.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o espelho de ponto (PDF)." }
  if (arquivo.type !== "application/pdf") return { erro: "O espelho deve ser um PDF." }
  if (arquivo.size > 4 * 1024 * 1024) return { erro: "O PDF deve ter no máximo 4 MB." }
  let lidos: [Awaited<ReturnType<typeof lerCartaoPdf>>, Awaited<ReturnType<typeof regrasApuracaoPonto>>]
  try {
    lidos = await Promise.all([lerCartaoPdf(new Uint8Array(await arquivo.arrayBuffer())), regrasApuracaoPonto({ estrito: true })])
  } catch (e) {
    console.error("[ponto] apurar espelho", e)
    return { erro: "Não foi possível ler as regras do ponto. Tente de novo." }
  }
  const [{ leitura, erro }, regras] = lidos
  if (!leitura) return { erro: erro ?? "Não foi possível ler o espelho." }
  let a: Awaited<ReturnType<typeof apurarLeitura>>
  try {
    a = await apurarLeitura(leitura, String(formData.get("funcionario_id") ?? "") || null, regras)
  } catch (e) {
    console.error("[ponto] apurar espelho: ausências/feriados", e)
    return { erro: "Não foi possível ler as ausências e os feriados da pessoa. Tente de novo." }
  }
  if (a.semBatidas) return { erro: "O espelho não tem batidas no mês: informe as horas à mão, se houver." }
  return {
    faixa1: duasCasas(a.realizadasFaixa1Min / 60),
    faixa2: duasCasas(a.realizadasFaixa2Min / 60),
    alertas: a.alertas,
  }
}

/**
 * Liberar ou bloquear em massa: os marcados (ids) ou todos da remessa. Só
 * muda quem está do outro lado; liberar avisa cada funcionário, como a
 * edição do registro (components/liberacao-em-massa).
 */
export async function liberacaoEmMassaPonto(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await exigirGestao()
  const remessaId = String(formData.get("remessa_id") ?? "")
  const liberar = formData.get("modo") === "liberar"
  const todos = formData.get("escopo") === "todos"
  const ids = formData.getAll("ids").map(String).filter(Boolean)
  if (!remessaId) return { erro: "Remessa inválida." }
  if (!todos && ids.length === 0) return { erro: "Marque ao menos um registro." }

  const remessa = await remessaAberta(remessaId)
  if ("erro" in remessa) return remessa

  const admin = await createAdminClient()
  // Só quem está do outro lado; bloqueado pode estar como null (legado).
  let consulta = admin.from("pessoal_registro_ponto").select("id, funcionario_id").eq("remessa_id", remessaId)
  consulta = liberar ? consulta.or("liberado.is.null,liberado.eq.false") : consulta.eq("liberado", true)
  if (!todos) consulta = consulta.in("id", ids)
  const { data: alvo, error: erroAlvo } = await consulta
  if (erroAlvo) return { erro: `Não foi possível ler os registros: ${mensagemErro(erroAlvo)}` }
  const mudar = alvo ?? []
  if (mudar.length === 0) return { ok: liberar ? "Nenhum precisava ser liberado." : "Nenhum precisava ser bloqueado." }

  const { error } = await admin
    .from("pessoal_registro_ponto")
    .update({ liberado: liberar })
    .in("id", mudar.map((m) => m.id))
    .eq("remessa_id", remessaId)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }

  // Um aviso que falha não interrompe os outros (04/12/2026); quem ficou sem aviso vai na mensagem.
  const semAviso: string[] = []
  const semData: string[] = []
  if (liberar) {
    for (const m of mudar) {
      if (!m.funcionario_id) continue
      try {
        await notificarLiberacaoPessoal(m.funcionario_id, "ponto", remessa.nome, m.id)
      } catch (e) {
        console.error("[ponto] aviso de liberação", m.id, e)
        // Sem a data da liberação o prazo das justificativas não começa; sem o aviso, só a pessoa não sabe.
        ;((e as { semDataDaLiberacao?: boolean })?.semDataDaLiberacao ? semData : semAviso).push(String(m.funcionario_id))
      }
    }
  }

  revalidar(remessaId)
  if (semAviso.length || semData.length) {
    const nomes = await nomesDosUsuarios([...semAviso, ...semData]).catch(() => new Map<string, string>())
    const lista = (ids: string[]) => ids.map((id) => nomes.get(id) ?? "?").join(", ")
    const partes = [`${mudar.length} registro(s) liberado(s).`]
    if (semAviso.length) partes.push(`O aviso não chegou a: ${lista(semAviso)} — avise por outro meio (o prazo das justificativas já está contando).`)
    if (semData.length) partes.push(`Não deu para registrar a liberação de: ${lista(semData)} — bloqueie e libere de novo só esses, senão o prazo das justificativas não começa.`)
    return { erro: partes.join(" ") }
  }
  return {
    ok: liberar
      ? `${mudar.length} registro(s) liberado(s); cada funcionário foi avisado.`
      : `${mudar.length} registro(s) bloqueado(s).`,
  }
}

/**
 * Transfere o registro de ponto para outra remessa ABERTA (as duas precisam
 * estar abertas). Horas, saldos, espelho e liberação vão como estão: os
 * saldos não são recalculados. Um registro por funcionário em cada remessa.
 */
export async function transferirRegistroPonto(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await exigirGestao()

  const id = String(formData.get("id") ?? "")
  const origemId = String(formData.get("remessa_id") ?? "")
  const destinoId = String(formData.get("destino_id") ?? "")
  if (!id || !origemId) return { erro: "Registro inválido." }
  if (!destinoId) return { erro: "Escolha a remessa de destino." }
  if (destinoId === origemId) return { erro: "Escolha outra remessa." }

  const origem = await remessaAberta(origemId)
  if ("erro" in origem) return origem
  const destino = await remessaAberta(destinoId)
  if ("erro" in destino) return { erro: "A remessa de destino está finalizada ou não existe — escolha uma remessa aberta." }

  const admin = await createAdminClient()
  const { data: reg } = await admin
    .from("pessoal_registro_ponto")
    .select("id, funcionario_id, horas_realizadas_70, horas_realizadas_100, horas_pagas_70, horas_pagas_100, saldo_remessa_anterior_70, saldo_remessa_anterior_100, saldo_remanescente_70, saldo_remanescente_100")
    .eq("id", id)
    .eq("remessa_id", origemId)
    .maybeSingle()
  if (!reg) return { erro: "Registro não encontrado." }
  if (reg.funcionario_id) {
    const { data: existente } = await admin
      .from("pessoal_registro_ponto")
      .select("id")
      .eq("remessa_id", destinoId)
      .eq("funcionario_id", reg.funcionario_id)
      .limit(1)
    if ((existente ?? []).length > 0) {
      return { erro: "O funcionário já tem registro de ponto na remessa de destino — exclua um dos dois antes." }
    }
  }

  const { error } = await admin
    .from("pessoal_registro_ponto")
    .update({ remessa_id: destinoId, ordem: destino.ordem })
    .eq("id", id)
    .eq("remessa_id", origemId)
  if (error) return { erro: `Não foi possível transferir: ${mensagemErro(error)}` }
  // A transferência fica no histórico das horas (Onda 4, 04/12/2026).
  const horasReg = horasDaLinha(reg as Record<string, unknown>)
  await registrarMudancaHoras({
    registroId: id,
    funcionarioId: reg.funcionario_id ? String(reg.funcionario_id) : null,
    origem: "edicao",
    motivo: `Registro transferido de ${origem.nome ?? "outra remessa"} para ${destino.nome ?? "outra remessa"}`,
    antes: horasReg,
    depois: horasReg,
    sempre: true,
  })

  revalidar(origemId)
  revalidar(destinoId)
  redirect(await voltarNaLista(`/painel/pessoal/ponto/${origemId}`, { transferido: destino.nome ?? "outra remessa" }, "registros"))
}
