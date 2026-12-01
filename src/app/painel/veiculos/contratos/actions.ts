"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  condutorDoDia,
  criarInfracao,
  obterEmailsCopiaInfracoes,
  criarContrato,
  desvincularVeiculoDoContrato,
  editarContrato,
  finalizarContrato,
  gerarOrdemAluguel,
  prorrogarContrato,
  trocarCondutorDedicado,
  validarUso,
  type UsoLocacao,
  reabrirContrato,
  subirArquivoVeiculos,
  vincularVeiculoAoContrato,
} from "@/lib/db/veiculos"
import {
  anexarDocumentosOrdemAluguel,
  editarOrdemAluguel,
  excluirOrdemAluguel,
} from "@/lib/db/veiculos-locacao-ordens"
import { CATEGORIAS_LOCACAO, type CategoriaLocacao } from "@/lib/locacao-periodo"
import { definirFranquia } from "@/lib/db/veiculos-franquia"
import { validarCentroDoDepartamento } from "@/lib/db/contratos"
import { parseMoedaBR } from "@/lib/valores"

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function arquivo(formData: FormData, campo: string): File | null {
  const f = formData.get(campo)
  return f instanceof File && f.size > 0 ? f : null
}

function lerCategoria(valor: string): CategoriaLocacao {
  return CATEGORIAS_LOCACAO.some((c) => c.valor === valor) ? (valor as CategoriaLocacao) : "locacao"
}

/** Uso do carro (dedicado/coletivo), justificativa e condutor do formulário. */
function lerUso(formData: FormData) {
  const uso = texto(formData, "uso")
  return {
    uso: uso === "dedicado" || uso === "coletivo" ? uso : null,
    uso_justificativa: texto(formData, "uso_justificativa") || null,
    condutor_dedicado_id: uso === "dedicado" ? texto(formData, "condutor_dedicado_id") || null : null,
  }
}

function dataISO(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null
}

export async function criarContratoAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const numero = texto(formData, "numero")
  const fornecedorId = texto(formData, "fornecedor_id")
  const inicio = dataISO(texto(formData, "vigencia_inicio"))
  if (!numero) return { erro: "Informe o número do contrato na locadora." }
  if (!fornecedorId) return { erro: "Busque e selecione a locadora." }
  if (!inicio) return { erro: "Informe o início da vigência." }
  const termino = dataISO(texto(formData, "vigencia_termino"))
  if (termino && termino < inicio) {
    return { erro: "O término da vigência não pode ser antes do início." }
  }
  const valorMensal = parseMoedaBR(texto(formData, "valor_mensal"))
  if (valorMensal !== null && valorMensal < 0) {
    return { erro: "O valor mensal não pode ser negativo." }
  }
  const uso = lerUso(formData)
  const erroUso = validarUso(uso)
  if (erroUso) return { erro: erroUso }
  const erroCentro = await validarCentroDoDepartamento(
    texto(formData, "centro_custo_id") || null,
    texto(formData, "departamento_id") || null,
  )
  if (erroCentro) return { erro: erroCentro }

  let arquivoUrl: string | null = null
  const arquivo = formData.get("arquivo_contrato")
  if (arquivo instanceof File && arquivo.size > 0) {
    const { caminho, erro } = await subirArquivoVeiculos("contratos", arquivo)
    if (erro) return { erro }
    arquivoUrl = caminho ?? null
  }

  const { id, erro } = await criarContrato({
    numero,
    fornecedor_id: fornecedorId,
    responsavel_id: texto(formData, "responsavel_id") || sessao.usuario.id,
    vigencia_inicio: inicio,
    vigencia_termino: termino,
    valor_mensal: valorMensal,
    finalidade: texto(formData, "finalidade") || null,
    centro_custo_id: texto(formData, "centro_custo_id") || null,
    departamento_id: texto(formData, "departamento_id") || null,
    arquivo_contrato_url: arquivoUrl,
    uso: uso.uso as UsoLocacao,
    uso_justificativa: uso.uso_justificativa ?? "",
    condutor_dedicado_id: uso.condutor_dedicado_id,
  })
  if (erro) return { erro }
  revalidatePath("/painel/veiculos/contratos")
  redirect(`/painel/veiculos/contratos/${id}?salvo=1`)
}

export async function finalizarContratoAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const id = texto(formData, "contrato_id")
  if (!id) return { erro: "Contrato inválido." }
  const { erro } = await finalizarContrato(id, sessao.usuario.id)
  if (erro) return { erro }
  revalidatePath(`/painel/veiculos/contratos/${id}`)
  revalidatePath("/painel/veiculos/contratos")
  revalidatePath("/painel/veiculos")
  redirect(`/painel/veiculos/contratos/${id}?salvo=1`)
}

export async function gerarOrdemAluguelAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const id = texto(formData, "contrato_id")
  const de = dataISO(texto(formData, "periodo_inicio"))
  const ate = dataISO(texto(formData, "periodo_fim"))
  const valor = parseMoedaBR(texto(formData, "valor"))
  if (!id) return { erro: "Contrato inválido." }
  if (!de || !ate) return { erro: "Informe o período cobrado (de/até)." }
  if (ate < de) return { erro: "O fim do período é anterior ao início." }
  if (valor === null || valor <= 0)
    return { erro: "Informe o valor da cobrança." }

  const br = (iso: string) => iso.split("-").reverse().join("/")
  const categoria = lerCategoria(texto(formData, "categoria"))

  // Multa que chega pela locadora: registra também a infração, com o condutor
  // do dia (histórico de uso) — conferida antes de gerar a cobrança.
  const comInfracao = categoria === "infracao" && formData.get("registrar_infracao") === "on"
  let infracao: Parameters<typeof criarInfracao>[0] | null = null
  if (comInfracao) {
    const veiculoId = texto(formData, "infracao_veiculo_id")
    const dataInf = dataISO(texto(formData, "infracao_data"))
    const tipo = texto(formData, "infracao_tipo")
    const orgao = texto(formData, "infracao_orgao")
    const descricao = texto(formData, "infracao_descricao")
    const naoSeAplica = formData.get("indicacao_nao_se_aplica") === "on"
    const prazo = dataISO(texto(formData, "indicacao_prazo"))
    if (!veiculoId) return { erro: "Infração: escolha o veículo da multa." }
    if (!dataInf) return { erro: "Infração: informe a data da infração." }
    if (!tipo) return { erro: "Infração: informe a gravidade." }
    if (!orgao) return { erro: "Infração: informe o órgão autuador." }
    if (!descricao) return { erro: "Infração: descreva a infração." }
    if (!naoSeAplica && !prazo) {
      return { erro: "Infração: informe até quando indicar o condutor ao órgão — ou marque que não se aplica." }
    }
    let condutorId = texto(formData, "infracao_condutor_id")
    if (!condutorId) {
      const doDia = await condutorDoDia(veiculoId, dataInf)
      if (!doDia.condutorId) {
        return {
          erro: `Infração: ninguém registrou saída com este carro em ${br(dataInf)}. Escolha o condutor — ou desmarque "registrar também a infração".`,
        }
      }
      condutorId = doDia.condutorId
    }
    const copia = await obterEmailsCopiaInfracoes()
    infracao = {
      veiculo_id: veiculoId,
      condutor_usuario_id: condutorId,
      infracao_data: dataInf,
      infracao_tipo: tipo,
      orgao_autuador: orgao,
      auto_de: texto(formData, "infracao_auto") || null,
      descricao,
      local: texto(formData, "infracao_local") || null,
      custo: valor,
      arquivo_notificacao_url: null,
      registrado_por_id: sessao.usuario.id,
      emails_copia: copia.emails,
      indicacao_prazo: naoSeAplica ? null : prazo,
      indicacaoNaoSeAplica: naoSeAplica,
    }
  }

  const { erro, id: ordemId } = await gerarOrdemAluguel(id, {
    periodo: `${br(de)} a ${br(ate)}`,
    valor,
    vencimento: dataISO(texto(formData, "vencimento")),
    fatura: arquivo(formData, "fatura"),
    boleto: arquivo(formData, "boleto"),
    linhaDigitavel:
      texto(formData, "linha_digitavel").replace(/\D/g, "") || null,
    categoria,
  })
  if (erro) return { erro }
  if (infracao) {
    // A ordem da cobrança é a que paga a multa: a infração nasce ligada a ela.
    const r = await criarInfracao({ ...infracao, ordem_pagamento_id: ordemId ?? null })
    revalidatePath("/painel/veiculos/infracoes")
    revalidatePath(`/painel/veiculos/contratos/${id}`)
    if (r.erro) {
      return { erro: `A cobrança foi gerada, mas a infração não foi registrada: ${r.erro}. Registre-a em Veículos → Infrações.` }
    }
    redirect(`/painel/veiculos/infracoes/${r.id}?salvo=1`)
  }
  revalidatePath(`/painel/veiculos/contratos/${id}`)
  redirect(`/painel/veiculos/contratos/${id}?salvo=1`)
}

function revalidarOrdemAluguel(contratoId: string, ordemId: string) {
  revalidatePath(`/painel/veiculos/contratos/${contratoId}`)
  revalidatePath(`/painel/financeiro/ordens/${ordemId}`)
  revalidatePath("/painel/financeiro/ordens")
}

/**
 * Edita uma cobrança da locação (descrição, valor, vencimento) ainda não paga
 * nem em processamento — mesmas travas do contrato de Compras. Mudar o valor
 * de ordem autorizada a devolve para autorização.
 */
export async function editarOrdemAluguelAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const contratoId = texto(formData, "contrato_id")
  const ordemId = texto(formData, "ordem_id")
  if (!contratoId || !ordemId) return { erro: "Ordem inválida." }
  const valorTexto = texto(formData, "valor")
  const valor = valorTexto ? parseMoedaBR(valorTexto) : null
  if (valorTexto && (valor === null || valor <= 0))
    return { erro: "Valor inválido." }
  const vencimento = texto(formData, "vencimento")
  if (vencimento && !dataISO(vencimento))
    return { erro: "Vencimento inválido." }
  const { erro, voltouParaAutorizacao } = await editarOrdemAluguel(
    contratoId,
    ordemId,
    {
      descricao: texto(formData, "descricao") || null,
      valor,
      vencimento: vencimento || null,
    },
    texto(formData, "motivo"),
  )
  if (erro) return { erro }
  revalidarOrdemAluguel(contratoId, ordemId)
  return {
    ok: voltouParaAutorizacao
      ? "Ordem alterada. Como o valor mudou, ela voltou para autorização."
      : "Ordem alterada — o antes e o depois ficaram no histórico.",
  }
}

/** Exclui UMA cobrança da locação que ainda não foi paga nem está em processamento. */
export async function excluirOrdemAluguelAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const contratoId = texto(formData, "contrato_id")
  const ordemId = texto(formData, "ordem_id")
  if (!contratoId || !ordemId) return { erro: "Ordem inválida." }
  const { erro, codigo } = await excluirOrdemAluguel(contratoId, ordemId)
  if (erro) return { erro }
  revalidarOrdemAluguel(contratoId, ordemId)
  return { ok: `Ordem ${codigo ?? ""} excluída.` }
}

/** Corrige os dados cadastrais do contrato; motivo obrigatório, antes/depois no histórico. */
export async function editarContratoAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const id = texto(formData, "contrato_id")
  const numero = texto(formData, "numero")
  const fornecedorId = texto(formData, "fornecedor_id")
  const inicio = dataISO(texto(formData, "vigencia_inicio"))
  if (!id) return { erro: "Contrato inválido." }
  if (!numero) return { erro: "Informe o número do contrato na locadora." }
  if (!fornecedorId) return { erro: "Busque e selecione a locadora." }
  if (!inicio) return { erro: "Informe o início da vigência." }
  // Contrato antigo (Bubble) sem uso informado pode ser corrigido sem isso;
  // escolhido o uso, valem as mesmas regras do cadastro.
  const uso = lerUso(formData)
  const erroUso = uso.uso || formData.get("uso_obrigatorio") === "1" ? validarUso(uso) : null
  if (erroUso) return { erro: erroUso }
  const valorTexto = texto(formData, "valor_mensal")
  const valorMensal = valorTexto ? parseMoedaBR(valorTexto) : null
  if (valorTexto && (valorMensal === null || valorMensal < 0))
    return { erro: "Valor mensal inválido." }
  // Centro × departamento só se confere quando um dos dois muda: contrato
  // antigo com o par desencontrado continua editável no resto.
  const centroId = texto(formData, "centro_custo_id") || null
  const deptoId = texto(formData, "departamento_id") || null
  if (
    centroId !== (texto(formData, "centro_custo_original") || null) ||
    deptoId !== (texto(formData, "departamento_original") || null)
  ) {
    const erroCentro = await validarCentroDoDepartamento(centroId, deptoId)
    if (erroCentro) return { erro: erroCentro }
  }

  let arquivoUrl: string | null = null
  const novoArquivo = arquivo(formData, "arquivo_contrato")
  if (novoArquivo) {
    const { caminho, erro } = await subirArquivoVeiculos(
      "contratos",
      novoArquivo,
    )
    if (erro) return { erro }
    arquivoUrl = caminho ?? null
  }

  const { erro } = await editarContrato(
    id,
    {
      numero,
      fornecedor_id: fornecedorId,
      responsavel_id: texto(formData, "responsavel_id") || null,
      vigencia_inicio: inicio,
      vigencia_termino: dataISO(texto(formData, "vigencia_termino")),
      valor_mensal: valorMensal,
      finalidade: texto(formData, "finalidade") || null,
      centro_custo_id: texto(formData, "centro_custo_id") || null,
      departamento_id: texto(formData, "departamento_id") || null,
      arquivo_contrato_url: arquivoUrl,
      uso: (uso.uso as UsoLocacao) || null,
      uso_justificativa: uso.uso_justificativa,
      condutor_dedicado_id: uso.condutor_dedicado_id,
    },
    sessao.usuario.id,
    texto(formData, "motivo"),
  )
  if (erro) return { erro }
  revalidatePath(`/painel/veiculos/contratos/${id}`)
  revalidatePath("/painel/veiculos/contratos")
  revalidatePath("/painel/veiculos")
  return { ok: "Contrato alterado — o antes e o depois ficaram no histórico." }
}

/** Prorroga o contrato vigente: novo término, valor (se mudou) e aditivo. */
export async function prorrogarContratoAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const id = texto(formData, "contrato_id")
  const termino = dataISO(texto(formData, "novo_termino"))
  if (!id) return { erro: "Contrato inválido." }
  if (!termino) return { erro: "Informe o novo término da vigência." }
  const valorTexto = texto(formData, "novo_valor_mensal")
  const valorMensal = valorTexto ? parseMoedaBR(valorTexto) : null
  if (valorTexto && (valorMensal === null || valorMensal < 0))
    return { erro: "Valor mensal inválido." }
  const { erro } = await prorrogarContrato(
    id,
    { termino, valorMensal, aditivo: arquivo(formData, "aditivo") },
    sessao.usuario.id,
    texto(formData, "motivo"),
  )
  if (erro) return { erro }
  revalidatePath(`/painel/veiculos/contratos/${id}`)
  revalidatePath("/painel/veiculos/contratos")
  revalidatePath("/painel/veiculos")
  return { ok: "Contrato prorrogado — registrado no histórico." }
}

/** Anexa ou troca a fatura e/ou o boleto de uma cobrança ainda não paga nem em processamento. */
export async function anexarDocumentosOrdemAluguelAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const contratoId = texto(formData, "contrato_id")
  const ordemId = texto(formData, "ordem_id")
  if (!contratoId || !ordemId) return { erro: "Ordem inválida." }
  const r = await anexarDocumentosOrdemAluguel(contratoId, ordemId, {
    fatura: arquivo(formData, "fatura"),
    boleto: arquivo(formData, "boleto"),
  })
  if (r.erro) return { erro: r.erro }
  revalidarOrdemAluguel(contratoId, ordemId)
  return { ok: r.ok }
}

function revalidarContrato(id: string) {
  revalidatePath(`/painel/veiculos/contratos/${id}`)
  revalidatePath("/painel/veiculos/contratos")
  revalidatePath("/painel/veiculos")
}

/** Desfaz a finalização do contrato, com motivo no histórico. */
export async function reabrirContratoAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const id = texto(formData, "contrato_id")
  if (!id) return { erro: "Contrato inválido." }
  const { erro } = await reabrirContrato(
    id,
    sessao.usuario.id,
    texto(formData, "motivo"),
  )
  if (erro) return { erro }
  revalidarContrato(id)
  return {
    ok: "Contrato reaberto, com os veículos que estavam nele — registrado no histórico.",
  }
}

/** Liga um veículo ao contrato vigente pela tela do contrato. */
export async function vincularVeiculoAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const id = texto(formData, "contrato_id")
  const veiculoId = texto(formData, "veiculo_id")
  if (!id) return { erro: "Contrato inválido." }
  if (!veiculoId) return { erro: "Escolha o veículo." }
  const franquiaTexto = texto(formData, "km_franquia").replace(/\D/g, "")
  const { erro } = await vincularVeiculoAoContrato(id, veiculoId)
  if (erro) return { erro }
  if (franquiaTexto) {
    const r = await definirFranquia(id, veiculoId, Number(franquiaTexto))
    if (r.erro) return { erro: `Veículo vinculado, mas a franquia não foi salva: ${r.erro}` }
  }
  revalidarContrato(id)
  revalidatePath(`/painel/veiculos/${veiculoId}`)
  return { ok: "Veículo vinculado." }
}

/** Franquia de km por mês do carro no contrato (vazio tira a franquia). */
export async function franquiaAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const id = texto(formData, "contrato_id")
  const veiculoId = texto(formData, "veiculo_id")
  if (!id || !veiculoId) return { erro: "Veículo inválido." }
  const bruto = texto(formData, "km_franquia").replace(/\D/g, "")
  const { erro } = await definirFranquia(id, veiculoId, bruto ? Number(bruto) : null)
  if (erro) return { erro }
  revalidarContrato(id)
  revalidatePath("/painel/veiculos")
  return { ok: bruto ? "Franquia salva." : "Franquia retirada." }
}

/** Tira um veículo do contrato pela tela do contrato. */
export async function desvincularVeiculoAction(
  _prev: EstadoForm,
  formData: FormData,
): Promise<EstadoForm> {
  await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const id = texto(formData, "contrato_id")
  const veiculoId = texto(formData, "veiculo_id")
  if (!id || !veiculoId) return { erro: "Veículo inválido." }
  const { erro } = await desvincularVeiculoDoContrato(id, veiculoId)
  if (erro) return { erro }
  revalidarContrato(id)
  revalidatePath(`/painel/veiculos/${veiculoId}`)
  return { ok: "Veículo desvinculado." }
}

/** Troca o condutor do contrato de uso dedicado, com motivo no histórico. */
export async function trocarCondutorAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_contratos", ["veiculos_gestao"])
  const id = texto(formData, "contrato_id")
  const condutorId = texto(formData, "condutor_dedicado_id")
  if (!id) return { erro: "Contrato inválido." }
  if (!condutorId) return { erro: "Escolha o novo condutor." }
  const { erro } = await trocarCondutorDedicado(id, condutorId, sessao.usuario.id, texto(formData, "motivo"))
  if (erro) return { erro }
  revalidarContrato(id)
  return { ok: "Condutor trocado — registrado no histórico." }
}
