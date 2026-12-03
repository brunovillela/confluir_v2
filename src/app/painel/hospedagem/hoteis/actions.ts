"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { SITE_URL } from "@/lib/env"
import { createAdminClient } from "@/lib/supabase/admin"
import { avisoIndisponivel } from "@/lib/mensagens-sistema"
import { mensagemErro, textoDoErro } from "@/lib/erro-amigavel"
import { cobrancaValida } from "@/lib/hospedagem-garantida-constantes"

function lerCampos(formData: FormData) {
  const texto = (campo: string) => {
    const v = String(formData.get(campo) ?? "").trim()
    return v === "" ? null : v
  }
  const inteiro = (campo: string) => {
    const v = texto(campo)
    if (v === null) return null
    const n = Number(v)
    return Number.isInteger(n) && n >= 0 ? n : null
  }
  return {
    nome: texto("nome"),
    ativo: formData.get("ativo") === "on",
    // A marcação antiga acompanha a modalidade (telas e relatórios legados).
    demanda_garantida: formData.get("modalidade") === "garantida",
    quant_quartos_dedicados: inteiro("quant_quartos_dedicados"),
    max_hospedes_por_quarto: inteiro("max_hospedes_por_quarto"),
    max_hospedes_por_dia: inteiro("max_hospedes_por_dia"),
    exige_relatorio_para_faturar:
      formData.get("exige_relatorio_para_faturar") === "on",
    // A vigência do hotel vem do CONTRATO — vínculo obrigatório.
    contrato_id: texto("contrato_id"),
  }
}

/**
 * Telefone da recepção (opcional), que o associado vê no portal com toque
 * para ligar (Hospedagem e página da reserva — supabase/hospedagem-hotel-telefone.sql).
 * Mesma regra do telefone no cadastro do filiado: DDD + número, 10 ou 11
 * dígitos, sem o zero na frente. Chega mascarado da tela; guarda só os dígitos.
 */
function telefoneDaRecepcao(formData: FormData): { valor: string | null } | { erro: string } {
  const digitos = String(formData.get("telefone") ?? "").replace(/\D/g, "")
  if (digitos === "") return { valor: null }
  if (digitos.length < 10 || digitos.length > 11 || digitos.startsWith("0")) {
    return {
      erro: "Telefone da recepção: informe o DDD (sem o zero) e o número, ex.: (22) 2772-1234 ou (22) 99999-9999.",
    }
  }
  return { valor: digitos }
}

/**
 * Campos da modalidade. Demanda garantida valida e grava os parâmetros; ao
 * voltar para pagamento por uso, só a modalidade muda (os parâmetros ficam,
 * para uma eventual volta). Hotel que nunca foi garantido não envia nada —
 * assim o cadastro segue funcionando antes do SQL da demanda garantida.
 */
function camposDaModalidade(
  formData: FormData,
  dados: ReturnType<typeof lerCampos>
): { campos: Record<string, unknown> } | { erro: string } {
  const modalidade = formData.get("modalidade") === "garantida" ? "garantida" : "uso"
  if (modalidade === "uso") {
    return formData.get("modalidade_anterior") === "garantida"
      ? { campos: { modalidade: "uso" } }
      : { campos: {} }
  }

  const inteiro = (campo: string, min: number, max: number, padrao: number) => {
    const v = String(formData.get(campo) ?? "").trim()
    if (v === "") return padrao
    const n = Number(v)
    return Number.isInteger(n) && n >= min && n <= max ? n : Number.NaN
  }
  const hora = (campo: string, padrao: string) => {
    const v = String(formData.get(campo) ?? "").trim() || padrao
    return /^\d{2}:\d{2}$/.test(v) ? v : null
  }

  const semana = Array.from({ length: 7 }, (_, i) => {
    const v = String(formData.get(`quartos_dia_${i}`) ?? "").trim()
    if (v === "") return null
    const n = Number(v)
    return Number.isInteger(n) && n >= 0 && n <= 500 ? n : Number.NaN
  })
  if (semana.some((n) => Number.isNaN(n))) {
    return { erro: "Quartos por dia da semana: use números inteiros de 0 a 500 ou deixe em branco." }
  }
  if (!dados.max_hospedes_por_quarto || dados.max_hospedes_por_quarto < 1) {
    return { erro: "Na demanda garantida, informe o máximo de hóspedes por quarto (as vagas de cada quarto)." }
  }
  const algumQuarto =
    (dados.quant_quartos_dedicados ?? 0) > 0 || semana.some((n) => (n ?? 0) > 0)
  if (!algumQuarto) {
    return { erro: "Na demanda garantida, informe os quartos dedicados." }
  }

  const travaDias = inteiro("trava_dias_antes", 0, 60, 3)
  const maxNoites = inteiro("max_noites", 1, 60, 7)
  const cancelamento = inteiro("cancelamento_horas", 0, 720, 24)
  const espera = inteiro("espera_prazo_horas", 1, 168, 12)
  const travaHora = hora("trava_hora", "12:00")
  const checkin = hora("horario_checkin", "14:00")
  if ([travaDias, maxNoites, cancelamento, espera].some((n) => Number.isNaN(n))) {
    return { erro: "Confira os números da demanda garantida: dias da trava (0 a 60), noites (1 a 60), cancelamento (0 a 720 horas) e confirmação da espera (1 a 168 horas)." }
  }
  if (!travaHora || !checkin) return { erro: "Informe os horários no formato HH:MM." }

  return {
    campos: {
      modalidade: "garantida",
      quartos_por_dia_semana: semana.every((n) => n === null) ? null : semana,
      regra_distribuicao: formData.get("regra_distribuicao") === "distribuicao" ? "distribuicao" : "lotacao",
      cobranca_garantida: cobrancaValida(String(formData.get("cobranca_garantida") ?? "")),
      trava_ultimo_quarto: formData.get("trava_ultimo_quarto") === "on",
      trava_dias_antes: travaDias,
      trava_hora: travaHora,
      max_noites: maxNoites,
      horario_checkin: checkin,
      cancelamento_horas: cancelamento,
      espera_prazo_horas: espera,
    },
  }
}

/** Coluna ausente = SQL da demanda garantida ainda não rodado. */
function mensagemDeErroHotel(error: { code?: string; message: string }): string {
  if ((error.code === "PGRST204" || error.code === "42703") && /telefone/.test(error.message)) {
    // Falta supabase/hospedagem-hotel-telefone.sql.
    return "o telefone da recepção ainda não está ativado nesta instalação. Avise o suporte do Confluir."
  }
  if (error.code === "PGRST204" || error.code === "42703") {
    // Falta supabase/hospedagem-demanda-garantida.sql.
    return "a demanda garantida ainda não está ativada nesta instalação. Avise o suporte do Confluir."
  }
  return mensagemErro(error)
}

export async function criarHotel(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_hospedagens_gestao")

  const dados = lerCampos(formData)
  if (!dados.nome) return { erro: "O nome do hotel é obrigatório." }
  if (!dados.contrato_id) {
    return { erro: "Vincule um contrato ao hotel (obrigatório)." }
  }
  const telefone = telefoneDaRecepcao(formData)
  if ("erro" in telefone) return { erro: telefone.erro, campo: "telefone" }

  const modalidade = camposDaModalidade(formData, dados)
  if ("erro" in modalidade) return { erro: modalidade.erro }

  const admin = await createAdminClient()
  const { error } = await admin.from("hospedagem_hotel").insert({
    ...dados,
    telefone: telefone.valor,
    ...modalidade.campos,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) return { erro: `Não foi possível criar: ${mensagemDeErroHotel(error)}` }

  revalidatePath("/painel/hospedagem/hoteis")
  revalidatePath("/painel/hospedagem")
  redirect("/painel/hospedagem/hoteis?salvo=1")
}

export async function atualizarHotel(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_hospedagens_gestao")

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Hotel inválido." }

  const dados = lerCampos(formData)
  if (!dados.nome) return { erro: "O nome do hotel é obrigatório." }
  if (!dados.contrato_id) {
    return { erro: "Vincule um contrato ao hotel (obrigatório)." }
  }
  const telefone = telefoneDaRecepcao(formData)
  if ("erro" in telefone) return { erro: telefone.erro, campo: "telefone" }

  const modalidade = camposDaModalidade(formData, dados)
  if ("erro" in modalidade) return { erro: modalidade.erro }

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("hospedagem_hotel")
    .update({ ...dados, telefone: telefone.valor, ...modalidade.campos }, { count: "exact" })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível salvar: ${mensagemDeErroHotel(error)}` }
  if (count === 0) return { erro: "Hotel não encontrado." }

  revalidatePath("/painel/hospedagem/hoteis")
  revalidatePath(`/painel/hospedagem/hoteis/${id}`)
  revalidatePath("/painel/hospedagem")
  // A edição abre do hotel (?editar=1): volta para ele, já fechada.
  redirect(`/painel/hospedagem/hoteis/${id}?salvo=1`)
}

export async function criarTarifa(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_hospedagens_gestao")

  const hotelId = String(formData.get("hotel_id") ?? "")
  if (!hotelId) return { erro: "Hotel inválido." }

  const numero = (campo: string) => {
    const v = String(formData.get(campo) ?? "").trim().replace(",", ".")
    if (v === "") return null
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 ? n : null
  }
  const pessoas = numero("pessoas_por_quarto")
  const custoFiliado = numero("custo_por_filiado")
  const custoEntidade = numero("custo_entidade")

  if (pessoas === null || !Number.isInteger(pessoas) || pessoas < 1) {
    return { erro: "Informe quantas pessoas por quarto (número inteiro)." }
  }
  if (custoFiliado === null && custoEntidade === null) {
    return { erro: "Informe pelo menos um dos custos (filiado ou entidade)." }
  }

  const admin = await createAdminClient()
  const { error } = await admin.from("hospedagem_tarifas").insert({
    hotel_id: hotelId,
    pessoas_por_quarto: pessoas,
    custo_por_filiado: custoFiliado,
    custo_entidade: custoEntidade,
  })
  if (error) return { erro: `Não foi possível criar a tarifa: ${mensagemErro(error)}` }

  revalidatePath(`/painel/hospedagem/hoteis/${hotelId}`)
  revalidatePath("/painel/hospedagem/hoteis")
  return { ok: "Tarifa adicionada." }
}

// ── Usuários do hotel (interface do hotel — Porta 4) ──────────────────────

/**
 * Cria o acesso do pessoal do hotel: registro em hospedagem_hotel_usuarios +
 * convite por email (define a senha em /definir-senha e cai em /hotel/inicio).
 * Se o email já tiver conta no Auth, o vínculo vale mesmo assim — a pessoa
 * entra em /hotel com a senha que já tem.
 */
export async function criarUsuarioHotel(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_hospedagens_gestao")

  const hotelId = String(formData.get("hotel_id") ?? "")
  const nome = String(formData.get("nome") ?? "").trim() || null
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase()
  if (!hotelId) return { erro: "Hotel inválido." }
  if (!/^\S+@\S+\.\S+$/.test(email)) return { erro: "Informe um email válido." }

  const admin = await createAdminClient()

  const { data: hotel } = await admin
    .from("hospedagem_hotel")
    .select("id")
    .eq("id", hotelId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!hotel) return { erro: "Hotel não encontrado." }

  const { enviarConvitePrimeiroAcesso } = await import("@/lib/codigo-acesso")
  const convite = await enviarConvitePrimeiroAcesso({
    email,
    nome,
    metadata: { tipo: "hotel" },
    origem: SITE_URL,
  })
  const erroConvite = convite.erro ? { message: convite.erro } : null

  const { error } = await admin.from("hospedagem_hotel_usuarios").insert({
    hotel_id: hotelId,
    email,
    nome,
    auth_user_id: convite.usuarioId ?? null,
    ativo: true,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") {
      return {
        // Falta supabase/hospedagem-hotel.sql.
        erro: avisoIndisponivel("A área do hotel"),
      }
    }
    if (error.code === "23505") {
      return { erro: "Este email já tem acesso de hotel cadastrado." }
    }
    return { erro: `Não foi possível criar o acesso: ${mensagemErro(error)}` }
  }

  revalidatePath(`/painel/hospedagem/hoteis/${hotelId}`)
  return {
    ok: erroConvite
      ? "Acesso criado. O email já tinha conta — a pessoa entra em /hotel com a senha existente (ou usa a recuperação de senha)."
      : "Acesso criado — convite enviado por email para definição de senha.",
  }
}

/** O acesso de hotel desta entidade (o hotel tem de ser do tenant). */
async function acessoHotel(id: string) {
  if (!id) return null
  const admin = await createAdminClient()
  const { data: u } = await admin
    .from("hospedagem_hotel_usuarios")
    .select("id, email, nome, ativo, hotel_id, auth_user_id")
    .eq("id", id)
    .maybeSingle()
  if (!u) return null
  const { data: hotel } = await admin
    .from("hospedagem_hotel")
    .select("id")
    .eq("id", u.hotel_id as string)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return hotel ? u : null
}

/** Guarda a conta do Auth quando o acesso foi criado sem ela (convite falhou). */
async function vincularConta(id: string, atual: unknown, usuarioId: string | undefined) {
  if (atual || !usuarioId) return
  const admin = await createAdminClient()
  await admin.from("hospedagem_hotel_usuarios").update({ auth_user_id: usuarioId }).eq("id", id)
}

/** Reenvia o e-mail de acesso (link novo de criar/redefinir a senha). */
export async function reenviarAcessoHotelAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_hospedagens_gestao")
  const u = await acessoHotel(String(formData.get("id") ?? ""))
  if (!u) return { erro: "Usuário não encontrado." }
  if (u.ativo === false) return { erro: "Este acesso está desativado — reative antes de reenviar." }
  const { reenviarEmailDeAcesso } = await import("@/lib/codigo-acesso")
  const r = await reenviarEmailDeAcesso({
    email: u.email as string,
    nome: (u.nome as string | null) ?? null,
    metadata: { tipo: "hotel" },
    origem: SITE_URL,
    destino: "/hotel/inicio",
  })
  await vincularConta(u.id as string, u.auth_user_id, r.usuarioId)
  if (r.erro) return { erro: r.erro }
  return { ok: `E-mail de acesso reenviado para ${u.email}.` }
}

/** Link de acesso para mandar por WhatsApp ou outro meio (não envia e-mail). */
export async function linkAcessoHotelAction(id: string): Promise<{ erro?: string; link?: string }> {
  await requirePermissao("filiacao_hospedagens_gestao")
  const u = await acessoHotel(id)
  if (!u) return { erro: "Usuário não encontrado." }
  if (u.ativo === false) return { erro: "Este acesso está desativado — reative antes." }
  const { gerarLinkDeAcesso } = await import("@/lib/codigo-acesso")
  const r = await gerarLinkDeAcesso({
    email: u.email as string,
    metadata: { tipo: "hotel" },
    origem: SITE_URL,
    destino: "/hotel/inicio",
  })
  await vincularConta(u.id as string, u.auth_user_id, r.usuarioId)
  return r.erro ? { erro: r.erro } : { link: r.link }
}

export async function alternarUsuarioHotel(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_hospedagens_gestao")

  const id = String(formData.get("id") ?? "")
  const hotelId = String(formData.get("hotel_id") ?? "")
  const ativo = String(formData.get("ativo") ?? "") === "true"
  if (!id) return { erro: "Usuário inválido." }

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("hospedagem_hotel_usuarios")
    .update({ ativo }, { count: "exact" })
    .eq("id", id)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Usuário não encontrado." }

  if (hotelId) revalidatePath(`/painel/hospedagem/hoteis/${hotelId}`)
  return { ok: ativo ? "Acesso reativado." : "Acesso desativado." }
}

export async function excluirTarifa(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_hospedagens_gestao")

  const id = String(formData.get("id") ?? "")
  const hotelId = String(formData.get("hotel_id") ?? "")
  if (!id) return { erro: "Tarifa inválida." }

  const admin = await createAdminClient()
  const { error } = await admin.from("hospedagem_tarifas").delete().eq("id", id)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }

  if (hotelId) revalidatePath(`/painel/hospedagem/hoteis/${hotelId}`)
  revalidatePath("/painel/hospedagem/hoteis")
  return { ok: "Tarifa excluída." }
}

/**
 * Permissões do usuário do hotel por área (ver/editar), como no painel
 * administrativo. "Acesso completo" grava null (mesmo efeito de nunca ter
 * configurado). Ver lib/hotel-permissoes.ts.
 */
export async function salvarPermissoesUsuarioHotel(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_hospedagens_gestao")
  const u = await acessoHotel(String(formData.get("id") ?? ""))
  if (!u) return { erro: "Usuário não encontrado." }

  const { AREAS_HOTEL, lerPermissoesHotel, resumoPermissoesHotel } = await import("@/lib/hotel-permissoes")
  const bruto: Record<string, string> = {}
  for (const a of AREAS_HOTEL) {
    const v = String(formData.get(`area_${a.chave}`) ?? "")
    if (v === "ver" || (v === "editar" && a.temEdicao)) bruto[a.chave] = v
  }
  const permissoes = lerPermissoesHotel(bruto)
  const completo = resumoPermissoesHotel(permissoes) === "Acesso completo"

  const admin = await createAdminClient()
  const { error } = await admin
    .from("hospedagem_hotel_usuarios")
    .update({ permissoes: completo ? null : permissoes })
    .eq("id", u.id as string)
  if (error) {
    return {
      erro: /permissoes/.test(textoDoErro(error))
        ? // Falta supabase/hotel-permissoes.sql.
          "As permissões por usuário do hotel ainda não estão ativadas nesta instalação. Avise o suporte do Confluir."
        : `Não foi possível salvar: ${mensagemErro(error)}`,
    }
  }
  revalidatePath(`/painel/hospedagem/hoteis/${u.hotel_id}`)
  return { ok: `Permissões de ${u.email} salvas: ${resumoPermissoesHotel(completo ? null : permissoes)}.` }
}
