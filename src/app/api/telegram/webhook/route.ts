import {
  asosTelegram,
  buscarFiliadoTelegram,
  diariasRecentesTelegram,
  informesTelegram,
  permissoesEfetivasPorUsuario,
  resumoFeriasTelegram,
  ultimoContrachequeTelegram,
  usuarioPorChat,
  frotaTelegram,
  vincularTelegramPorCodigo,
  type UsuarioTelegram,
} from "@/lib/db/telegram"
import { gerarTextoIA } from "@/lib/ia"
import { contextoDoTenant } from "@/lib/db/comunicacao-mensagens"
import { createServiceClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { comTenant } from "@/lib/tenant-contexto"
import { podeAcessar } from "@/lib/permissoes"
import { iniciarConfirmacaoPeloBot, PREFIXO_START, registrarContatoPeloBot } from "@/lib/db/votacao-telegram"
import { enviarTelegram } from "@/lib/telegram"
import { responderAprovar, tratarCallbackAprovacao, tratarTextoDevolucao } from "@/lib/telegram-aprovacoes"
import { mensagemFrota } from "@/lib/telegram-frota"
import { responderPendencias, tratarCallbackPendencia, tratarTextoMotivoPendencia } from "@/lib/telegram-pendencias"
import { linhasDaAjuda } from "@/lib/telegram-pendencias-fluxo"
import { tratarArquivoTelegram, tratarCallbackArquivo, tratarTextoArquivo } from "@/lib/telegram-arquivo"
import { descartarPedidoViagem, iniciarPedidoViagem, responderMinhasViagens, tratarCallbackViagem, tratarTextoViagem } from "@/lib/telegram-viagem"
import { descartarPedidoDiaria, iniciarPedidoDiaria, tratarCallbackDiaria, tratarTextoDiaria } from "@/lib/telegram-diaria"
import { descartarChecklist, iniciarChecklistDedicado, tratarCallbackChecklist, tratarTextoChecklist } from "@/lib/telegram-checklist"

export const runtime = "nodejs"

/**
 * Webhook do bot do Telegram. O Telegram faz POST aqui a cada mensagem.
 * Autenticado pelo header `X-Telegram-Bot-Api-Secret-Token` (o `secret_token`
 * passado no setWebhook) = `TELEGRAM_WEBHOOK_SECRET`. SEMPRE responde 200 para
 * o Telegram não reenviar; erros viram mensagem ao usuário.
 *
 * Não precisa de n8n nem Edge Function — esta rota é o backend do bot.
 */
export async function POST(req: Request): Promise<Response> {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET
  const enviado = req.headers.get("x-telegram-bot-api-secret-token") ?? ""
  if (!secret || enviado !== secret) {
    return new Response("não autorizado", { status: 401 })
  }

  let update: Record<string, unknown>
  try {
    update = (await req.json()) as Record<string, unknown>
  } catch {
    return Response.json({ ok: true })
  }

  // Várias entidades, um bot só (30/11/2026): o endereço do webhook é o de uma
  // entidade, e as ações (aprovar, comprovante, diária, checklist, viagem,
  // pendências) recusavam quem é de outra. Agora a conversa roda na entidade
  // de quem escreveu, como a rodada diária faz com cada uma (comTenant).
  try {
    const emp = await entidadeDoChat(update)
    if (emp && emp !== (await tenantAtual())) {
      const { origem } = await contextoDoTenant(emp, createServiceClient())
      return await comTenant({ tenantId: emp, origem }, () => processarUpdate(update))
    }
  } catch (e) {
    console.error("Telegram: entidade do chat:", e)
  }
  return processarUpdate(update)
}

/** A entidade do usuário vinculado ao chat da mensagem ou do botão (null: não vinculado). */
async function entidadeDoChat(update: Record<string, unknown>): Promise<string | null> {
  const cb = update.callback_query as { message?: { chat?: { id?: number | string } } } | undefined
  const msg = (update.message ?? update.edited_message) as { chat?: { id?: number | string } } | undefined
  const chatId = cb?.message?.chat?.id ?? msg?.chat?.id
  if (chatId === undefined) return null
  const { data } = await createServiceClient()
    .from("usuarios")
    .select("emp_proprietaria_id")
    .eq("telegram_chat_id", String(chatId))
    .maybeSingle()
  return typeof data?.emp_proprietaria_id === "string" ? data.emp_proprietaria_id : null
}

async function processarUpdate(update: Record<string, unknown>): Promise<Response> {
  // Botão inline tocado (aprovar/devolver ordem — onda 4, D3; pedido de viagem;
  // pendências de pessoal, viagens, dados bancários e caixa — 31/10).
  const cb = update.callback_query as Record<string, unknown> | undefined
  if (cb && typeof cb.id === "string") {
    const cbMsg = cb.message as
      | {
          chat?: { id?: number | string }
          message_id?: number
          text?: string
          reply_markup?: { inline_keyboard?: { text?: string; url?: string }[][] }
        }
      | undefined
    const cbChat = cbMsg?.chat?.id
    if (cbChat !== undefined) {
      try {
        const u = await usuarioPorChat(String(cbChat))
        if (!u || !u.telefoneConfirmado) {
          await enviarTelegram({ chatId: String(cbChat), texto: "Vincule e confirme seu telefone em Meu perfil → Telegram antes de aprovar por aqui." })
        } else if (
          !(await tratarCallbackPendencia({
            callbackId: cb.id,
            chatId: String(cbChat),
            messageId: typeof cbMsg?.message_id === "number" ? cbMsg.message_id : null,
            textoDaMensagem: typeof cbMsg?.text === "string" ? cbMsg.text : null,
            links: (cbMsg?.reply_markup?.inline_keyboard ?? []).flat(),
            dado: typeof cb.data === "string" ? cb.data : "",
            u,
          })) &&
          !(await tratarCallbackArquivo({
            callbackId: cb.id,
            chatId: String(cbChat),
            messageId: typeof cbMsg?.message_id === "number" ? cbMsg.message_id : null,
            textoDaMensagem: typeof cbMsg?.text === "string" ? cbMsg.text : null,
            dado: typeof cb.data === "string" ? cb.data : "",
            u,
          })) &&
          !(await tratarCallbackViagem({
            callbackId: cb.id,
            chatId: String(cbChat),
            messageId: typeof cbMsg?.message_id === "number" ? cbMsg.message_id : null,
            textoDaMensagem: typeof cbMsg?.text === "string" ? cbMsg.text : null,
            dado: typeof cb.data === "string" ? cb.data : "",
            u,
          })) &&
          !(await tratarCallbackDiaria({
            callbackId: cb.id,
            chatId: String(cbChat),
            messageId: typeof cbMsg?.message_id === "number" ? cbMsg.message_id : null,
            textoDaMensagem: typeof cbMsg?.text === "string" ? cbMsg.text : null,
            dado: typeof cb.data === "string" ? cb.data : "",
            u,
          })) &&
          !(await tratarCallbackChecklist({
            callbackId: cb.id,
            chatId: String(cbChat),
            messageId: typeof cbMsg?.message_id === "number" ? cbMsg.message_id : null,
            textoDaMensagem: typeof cbMsg?.text === "string" ? cbMsg.text : null,
            dado: typeof cb.data === "string" ? cb.data : "",
            u,
          }))
        ) {
          await tratarCallbackAprovacao({
            callbackId: cb.id,
            chatId: String(cbChat),
            messageId: typeof cbMsg?.message_id === "number" ? cbMsg.message_id : null,
            dado: typeof cb.data === "string" ? cb.data : "",
            u,
          })
        }
      } catch (e) {
        console.error("Erro no callback do Telegram:", e)
      }
    }
    return Response.json({ ok: true })
  }

  const msg = (update.message ?? update.edited_message) as
    | Record<string, unknown>
    | undefined
  const chat = msg?.chat as { id?: number | string } | undefined

  // Contato compartilhado (link único de votação): confirma o número.
  const contato = msg?.contact as { phone_number?: string; user_id?: number; first_name?: string } | undefined
  if (chat?.id && contato?.phone_number) {
    try {
      await tratarContatoVotacao(String(chat.id), contato, (msg?.from as { id?: number } | undefined)?.id)
    } catch (e) {
      console.error("Erro no contato do Telegram:", e)
    }
    return Response.json({ ok: true })
  }

  // Foto ou PDF: comprovante de reembolso, cupom de abastecimento ou atestado.
  // Só mensagem nova: legenda editada não lê o arquivo de novo.
  if (chat?.id && msg && msg === update.message && (msg.photo || msg.document)) {
    try {
      await tratarArquivo(String(chat.id), msg)
    } catch (e) {
      console.error("Erro no arquivo do Telegram:", e)
    }
    return Response.json({ ok: true })
  }

  const texto = typeof msg?.text === "string" ? msg.text.trim() : ""
  if (!chat?.id || !texto) return Response.json({ ok: true })

  // Resposta a uma mensagem do bot: o pedido de motivo leva a referência do item.
  const respondida = (msg?.reply_to_message as { text?: string } | undefined)?.text ?? null
  try {
    await tratar(String(chat.id), texto, respondida)
  } catch (e) {
    console.error("Erro no webhook do Telegram:", e)
  }
  return Response.json({ ok: true })
}

/** /start lu_<token>: liga o token ao chat e pede o número. */
async function tratarStartVotacao(chatId: string, token: string): Promise<void> {
  const r = await iniciarConfirmacaoPeloBot(token, chatId)
  if (r !== "ok") {
    await enviarTelegram({
      chatId,
      texto:
        r === "expirado"
          ? "Este link de confirmação expirou (vale 15 minutos). Volte à página de votação e toque de novo em <b>Confirmar pelo Telegram</b>."
          : "Este link de confirmação não vale mais. Volte à página de votação e toque de novo em <b>Confirmar pelo Telegram</b>.",
    })
    return
  }
  await enviarTelegram({
    chatId,
    texto:
      "Olá! Para confirmar a sua identidade na votação, toque no botão <b>📱 Compartilhar meu número</b> aqui embaixo.\n\nDepois, volte à página de votação — ela segue sozinha.",
    teclado: "pedir_contato",
  })
}

/** Contato compartilhado: só vale o próprio número. */
async function tratarContatoVotacao(
  chatId: string,
  contato: { phone_number?: string; user_id?: number; first_name?: string },
  remetenteId: number | undefined
): Promise<void> {
  const r = await registrarContatoPeloBot({
    chatId,
    telefone: contato.phone_number ?? "",
    contatoDoProprio: contato.user_id !== undefined && contato.user_id === remetenteId,
    nome: contato.first_name ?? null,
  })
  if (r === null) return
  if (r === "outro_contato") {
    await enviarTelegram({
      chatId,
      texto: "Esse não é o seu número. Toque em <b>📱 Compartilhar meu número</b> — o botão manda o número desta conta.",
      teclado: "pedir_contato",
    })
    return
  }
  if (r === "expirado") {
    await enviarTelegram({
      chatId,
      texto: "A confirmação expirou (vale 15 minutos). Volte à página de votação e toque de novo em <b>Confirmar pelo Telegram</b>.",
      teclado: "remover",
    })
    return
  }
  await enviarTelegram({
    chatId,
    texto: "✅ Pronto, número confirmado! Volte à página de votação para continuar — ela já segue sozinha.",
    teclado: "remover",
  })
}

/** Foto ou PDF: mesmo portão dos comandos (vinculado e telefone confirmado). */
async function tratarArquivo(chatId: string, msg: Record<string, unknown>): Promise<void> {
  const u = await usuarioPorChat(chatId)
  if (!u || !u.telefoneConfirmado) {
    await enviarTelegram({
      chatId,
      texto: "Para mandar comprovantes por aqui, vincule a conta e confirme seu telefone em <b>Meu perfil → Telegram</b> no Confluir.",
    })
    return
  }
  await tratarArquivoTelegram(chatId, msg, u)
}

function primeiroNome(n: string | null | undefined): string {
  return (n ?? "").trim().split(/\s+/)[0] || "por aí"
}

async function tratar(chatId: string, texto: string, respondida: string | null = null): Promise<void> {
  // /start [codigo] — vínculo (deep link t.me/<bot>?start=<codigo>).
  if (texto === "/start" || texto.startsWith("/start ")) {
    const codigo = texto.split(/\s+/)[1]
    // Link único de votação: t.me/<bot>?start=lu_<token>.
    if (codigo?.startsWith(PREFIXO_START)) {
      await tratarStartVotacao(chatId, codigo.slice(PREFIXO_START.length))
      return
    }
    if (!codigo) {
      await enviarTelegram({
        chatId,
        texto:
          "Olá! Para usar o bot do Confluir, vincule sua conta em <b>Meu perfil → Telegram</b> no painel — você recebe um link que abre esta conversa já vinculada.",
      })
      return
    }
    const r = await vincularTelegramPorCodigo(codigo, chatId)
    if (r.erro === "codigo_invalido") {
      await enviarTelegram({
        chatId,
        texto: "Código inválido. Gere um novo em Meu perfil → Telegram.",
      })
      return
    }
    if (r.erro === "codigo_expirado") {
      await enviarTelegram({
        chatId,
        texto: "Código expirado. Gere um novo em Meu perfil → Telegram.",
      })
      return
    }
    if (r.erro) {
      await enviarTelegram({
        chatId,
        texto: "Não consegui vincular agora. Tente novamente em instantes.",
      })
      return
    }
    await enviarTelegram({
      chatId,
      texto: `Pronto, ${primeiroNome(r.nome)}! Seu Telegram foi vinculado ao Confluir${r.entidade ? ` · ${r.entidade}` : ""}. Agora confirme seu telefone em Meu perfil → Telegram para ativar o bot.`,
    })
    return
  }

  const u = await usuarioPorChat(chatId)
  if (!u) {
    await enviarTelegram({
      chatId,
      texto:
        "Sua conta ainda não está vinculada. Abra o Confluir → Meu perfil → Telegram e siga o link.",
    })
    return
  }

  // Gate: o bot só responde a quem confirmou o telefone no Confluir.
  if (!u.telefoneConfirmado) {
    await enviarTelegram({
      chatId,
      texto:
        "Para usar o bot, confirme seu telefone em <b>Meu perfil → Telegram</b> no Confluir: informe o número e digite o código que eu enviar aqui.",
    })
    return
  }

  if (texto === "/ajuda" || texto === "/help") {
    await enviarTelegram({
      chatId,
      texto: [
        `Olá, ${primeiroNome(u.nome)}!${u.entidade ? ` Bot do Confluir · ${u.entidade}.` : ""}`,
        "",
        "Comandos disponíveis (também no botão / do Telegram):",
        ...linhasDaAjuda(),
        "",
        "<i>/pendencias, /aprovar, /carros e /filiado dependem da sua permissão no painel. Os avisos de pendência chegam com botões para resolver aqui mesmo.</i>",
        "",
        "📎 <b>Comprovantes:</b> mande a foto ou o PDF (até 5 MB) de um recibo de reembolso do ACT, cupom de abastecimento ou atestado. Eu leio, mostro o que entendi e você confirma ou corrige.",
        "",
        "Você também pode escrever uma dúvida em texto que eu tento ajudar.",
      ].join("\n"),
    })
    return
  }

  // Motivo de uma devolução/recusa de pendência (resposta ao pedido do bot).
  if (await tratarTextoMotivoPendencia(chatId, texto, u, respondida)) return

  if (texto === "/pendencias" || texto === "/pendências" || texto === "/pendentes") {
    await responderPendencias(chatId, u)
    return
  }
  if (texto === "/aprovar" || texto === "/aprovacoes" || texto === "/aprovações") {
    await responderAprovar(chatId, u)
    return
  }
  // Motivo de uma devolução pendente ou /devolver <id> <motivo>.
  if (await tratarTextoDevolucao(chatId, texto, u)) return

  if (texto === "/eu") {
    await enviarTelegram({
      chatId,
      texto: `Você está vinculado como <b>${u.nome ?? "usuário"}</b>${u.entidade ? ` · ${u.entidade}` : ""}.`,
    })
    return
  }

  if (texto === "/contracheque") {
    await responderContracheque(chatId, u)
    return
  }
  if (texto === "/ferias" || texto === "/férias") {
    await responderFerias(chatId, u)
    return
  }
  if (texto === "/diarias" || texto === "/diárias") {
    await responderDiarias(chatId, u)
    return
  }
  if (texto === "/diaria" || texto === "/diária") {
    // Um pedido guiado por vez: a viagem pela metade não pega as respostas da diária.
    await descartarPedidoViagem(chatId)
    await descartarChecklist(chatId)
    await iniciarPedidoDiaria(chatId, u)
    return
  }
  if (texto === "/viagem" || texto === "/passagem" || texto === "/hospedagem") {
    await descartarPedidoDiaria(chatId)
    await descartarChecklist(chatId)
    await iniciarPedidoViagem(chatId, u)
    return
  }
  if (texto === "/checklist") {
    // Checklist do carro dedicado (locação): um pedido guiado por vez.
    await descartarPedidoDiaria(chatId)
    await descartarPedidoViagem(chatId)
    await iniciarChecklistDedicado(chatId, u)
    return
  }
  if (texto === "/viagens") {
    await responderMinhasViagens(chatId, u)
    return
  }
  if (texto === "/informes" || texto === "/informe") {
    await responderInformes(chatId, u)
    return
  }
  if (texto === "/asos" || texto === "/aso") {
    await responderAsos(chatId, u)
    return
  }
  if (texto === "/carros" || texto === "/carro" || texto === "/veiculos") {
    await responderCarros(chatId, u)
    return
  }
  if (
    texto.startsWith("/filiado") ||
    texto.startsWith("/filiada") ||
    texto.startsWith("/filiacao") ||
    texto.startsWith("/filiação")
  ) {
    await responderFiliado(chatId, u, texto.replace(/^\/\S+\s*/, "").trim())
    return
  }

  // Correção de um comprovante em andamento (foto/PDF) ou /cancelar.
  if (await tratarTextoArquivo(chatId, texto, u)) return

  // Resposta de um pedido de diária (/diaria) ou de viagem (/viagem) em
  // andamento, ou /cancelar.
  if (await tratarTextoDiaria(chatId, texto, u)) return
  if (await tratarTextoViagem(chatId, texto, u)) return
  // Resposta do checklist do carro dedicado (/checklist) em andamento.
  if (await tratarTextoChecklist(chatId, texto, u)) return

  // Texto livre → assistente por IA (sem acesso a dados sensíveis da pessoa).
  const { texto: resposta, erro } = await gerarTextoIA({ processo: "telegram.conversa", usuarioId: u.id, entidadeId: u.emp,
    system: `Você é o assistente do Confluir${u.entidade ? ` da entidade ${u.entidade}` : ""}, sistema de gestão de um sindicato, conversando pelo Telegram com um funcionário ou filiado. Responda em português do Brasil, de forma breve e cordial. O bot tem comandos: o que espera pela pessoa, com botões para resolver → /pendencias, contracheque → /contracheque, férias → /ferias, ver as diárias → /diarias, pedir diária → /diaria, pedir passagem aérea ou rodoviária e hospedagem → /viagem, ver os pedidos de viagem → /viagens, informes de rendimentos → /informes, checklist e km do carro de uso dedicado à pessoa → /checklist, atestados de saúde ocupacional (ASO) → /asos, veículos disponíveis por sede e com quem estão os carros → /carros, aprovar ou devolver ordens de pagamento na alçada → /aprovar, consulta de filiação por nome/CPF → /filiado <termo>. Para lançar recibo de reembolso do ACT, cupom de abastecimento ou atestado, a pessoa manda a foto ou o PDF aqui na conversa (o bot lê e pede confirmação). Oriente a usar o comando adequado. Para o restante (treinamentos, ASO detalhado etc.), oriente a consultar o painel do Confluir (área Meu perfil). Você NÃO tem acesso direto a esses dados nesta conversa em texto livre. Nunca invente informações.`,
    prompt: texto,
  })
  await enviarTelegram({
    chatId,
    texto:
      erro || !resposta
        ? "Não consegui responder agora. Consulte o painel do Confluir."
        : resposta,
    formato: null,
  })
}

// ── Comandos de relatório (dados do próprio usuário, escopados por emp) ───────

const REAL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

/** "2024-05-10" → "10/05/2024"; devolve o valor cru se não casar. */
function dataBR(iso: string | null): string {
  const m = (iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso ?? "—")
}

function capitalizar(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

/** Sem emp não dá para escopar com segurança — nega em vez de vazar. */
function semEmp(u: UsuarioTelegram): boolean {
  return !u.emp
}

async function responderContracheque(
  chatId: string,
  u: UsuarioTelegram
): Promise<void> {
  if (semEmp(u)) {
    await enviarTelegram({ chatId, texto: "Não consegui identificar sua entidade. Refaça o vínculo em Meu perfil → Telegram." })
    return
  }
  const { disponivel, item } = await ultimoContrachequeTelegram(u.id, u.emp!)
  if (!disponivel) {
    await enviarTelegram({ chatId, texto: "Contracheques indisponíveis no momento. Tente pelo painel." })
    return
  }
  if (!item) {
    await enviarTelegram({ chatId, texto: "Você ainda não tem contracheque liberado." })
    return
  }
  if (!item.url) {
    await enviarTelegram({ chatId, texto: `Encontrei seu contracheque${item.remessaNome ? ` (${item.remessaNome})` : ""}, mas o arquivo está indisponível. Veja no painel → Meu perfil.` })
    return
  }
  await enviarTelegram({
    chatId,
    texto: [
      `Seu contracheque mais recente${item.remessaNome ? ` — <b>${item.remessaNome}</b>` : ""}:`,
      item.url,
      "",
      "<i>O link é pessoal e expira em 1 hora.</i>",
    ].join("\n"),
  })
}

async function responderFerias(
  chatId: string,
  u: UsuarioTelegram
): Promise<void> {
  if (semEmp(u)) {
    await enviarTelegram({ chatId, texto: "Não consegui identificar sua entidade. Refaça o vínculo em Meu perfil → Telegram." })
    return
  }
  const { disponivel, periodos, saldoTotal } = await resumoFeriasTelegram(u.id, u.emp!)
  if (!disponivel) {
    await enviarTelegram({ chatId, texto: "Férias indisponíveis no momento. Tente pelo painel." })
    return
  }
  if (periodos.length === 0) {
    await enviarTelegram({ chatId, texto: "Não encontrei períodos de férias no seu cadastro." })
    return
  }
  const abertos = periodos.filter((p) => !p.finalizado)
  const linhas = abertos.map(
    (p) =>
      `• Aquisitivo ${dataBR(p.aquisitivo)}: <b>${p.saldo}</b> dia(s) de saldo (${p.gozados} de ${p.descanso} gozados)`
  )
  await enviarTelegram({
    chatId,
    texto: [
      `Saldo de férias: <b>${saldoTotal}</b> dia(s) em ${abertos.length} período(s) em aberto.`,
      ...(linhas.length ? ["", ...linhas] : []),
      "",
      "<i>Para solicitar férias, use o painel → Meu perfil → Férias.</i>",
    ].join("\n"),
  })
}

async function responderDiarias(
  chatId: string,
  u: UsuarioTelegram
): Promise<void> {
  if (semEmp(u)) {
    await enviarTelegram({ chatId, texto: "Não consegui identificar sua entidade. Refaça o vínculo em Meu perfil → Telegram." })
    return
  }
  const { disponivel, itens } = await diariasRecentesTelegram(u.id, u.emp!)
  if (!disponivel) {
    await enviarTelegram({ chatId, texto: "As diárias ainda não estão disponíveis no sistema." })
    return
  }
  if (itens.length === 0) {
    await enviarTelegram({ chatId, texto: "Você não tem solicitações de diária. Para pedir, mande /diaria." })
    return
  }
  const linhas = itens.map((d) => {
    const periodo = d.data_inicio ? `${dataBR(d.data_inicio)}${d.data_termino ? ` a ${dataBR(d.data_termino)}` : ""}` : "—"
    const valor = d.valor_total != null ? ` · ${REAL.format(d.valor_total)}` : ""
    const qtd = d.quantidade != null ? `${d.quantidade}× ` : ""
    return `• ${qtd}${d.tipoNome ?? "Diária"} — ${periodo} — <b>${capitalizar(d.situacao)}</b>${valor}`
  })
  await enviarTelegram({
    chatId,
    texto: [`Suas últimas ${itens.length} solicitação(ões) de diária:`, "", ...linhas].join("\n"),
  })
}

async function responderInformes(chatId: string, u: UsuarioTelegram): Promise<void> {
  if (semEmp(u)) {
    await enviarTelegram({ chatId, texto: "Não consegui identificar sua entidade. Refaça o vínculo em Meu perfil → Telegram." })
    return
  }
  const { disponivel, itens } = await informesTelegram(u.id, u.emp!)
  if (!disponivel) {
    await enviarTelegram({ chatId, texto: "Informes indisponíveis no momento. Tente pelo painel." })
    return
  }
  if (itens.length === 0) {
    await enviarTelegram({ chatId, texto: "Você não tem informe de rendimentos liberado." })
    return
  }
  const linhas = itens.map((i) =>
    i.url
      ? `• <b>${i.ano ?? "—"}</b>: ${i.url}`
      : `• <b>${i.ano ?? "—"}</b>: arquivo indisponível`
  )
  await enviarTelegram({
    chatId,
    texto: [
      "Seus informes de rendimentos:",
      "",
      ...linhas,
      "",
      "<i>Links pessoais — não compartilhe.</i>",
    ].join("\n"),
  })
}

async function responderAsos(chatId: string, u: UsuarioTelegram): Promise<void> {
  const { disponivel, itens } = await asosTelegram(u.id)
  if (!disponivel) {
    await enviarTelegram({ chatId, texto: "ASOs indisponíveis no momento. Tente pelo painel." })
    return
  }
  if (itens.length === 0) {
    await enviarTelegram({ chatId, texto: "Você não tem ASO registrado." })
    return
  }
  const linhas = itens.map((a) => {
    const status = a.vencido ? "⚠️ vencido" : "✅ válido"
    const venc = a.vencimento ? ` — vence ${dataBR(a.vencimento)}` : ""
    const atual = a.ultimo ? " (atual)" : ""
    return `• ${a.tipo ?? "ASO"}${atual} — realizado ${dataBR(a.data)}${venc} — ${status}`
  })
  await enviarTelegram({
    chatId,
    texto: [`Seus ASOs (${itens.length}):`, "", ...linhas].join("\n"),
  })
}

// ── Comandos institucionais (gateados por permissão) ─────────────────────────

/** CPF só dígitos → "123.***.***-01" (mostra 3 primeiros e 2 últimos). */
function cpfMascarado(cpf: string | null): string {
  const d = (cpf ?? "").replace(/\D/g, "")
  if (d.length !== 11) return cpf ?? "—"
  return `${d.slice(0, 3)}.***.***-${d.slice(9)}`
}

async function responderCarros(chatId: string, u: UsuarioTelegram): Promise<void> {
  if (semEmp(u)) {
    await enviarTelegram({ chatId, texto: "Não consegui identificar sua entidade. Refaça o vínculo em Meu perfil → Telegram." })
    return
  }
  const perms = await permissoesEfetivasPorUsuario(u.id)
  if (!podeAcessar(perms, "veiculos", ["veiculos_gestao", "veiculos_condutores"])) {
    await enviarTelegram({ chatId, texto: "Você não tem permissão para consultar a frota." })
    return
  }
  const frota = await frotaTelegram(u.emp!)
  if (!frota.disponivel) {
    await enviarTelegram({ chatId, texto: "A frota está indisponível no momento. Tente pelo painel." })
    return
  }
  await enviarTelegram({ chatId, texto: mensagemFrota(frota, new Date()) })
}


async function responderFiliado(
  chatId: string,
  u: UsuarioTelegram,
  termo: string
): Promise<void> {
  if (semEmp(u)) {
    await enviarTelegram({ chatId, texto: "Não consegui identificar sua entidade. Refaça o vínculo em Meu perfil → Telegram." })
    return
  }
  const perms = await permissoesEfetivasPorUsuario(u.id)
  if (!podeAcessar(perms, "filiacao_filiados", ["filiacao_gestao", "filiacao_receitas"])) {
    await enviarTelegram({ chatId, texto: "Você não tem permissão para consultar filiações." })
    return
  }
  if (termo.length < 3) {
    await enviarTelegram({ chatId, texto: "Envie o nome ou CPF a consultar. Ex.: <code>/filiado Maria Silva</code> ou <code>/filiado 12345678900</code>." })
    return
  }
  const { disponivel, itens } = await buscarFiliadoTelegram(termo, u.emp!)
  if (!disponivel) {
    await enviarTelegram({ chatId, texto: "A consulta de filiados está indisponível no momento." })
    return
  }
  if (itens.length === 0) {
    await enviarTelegram({ chatId, texto: `Nenhum filiado encontrado para “${termo}”.` })
    return
  }
  const linhas = itens.map((f) => {
    const status = f.ativo ? "✅ Ativo" : `⚠️ ${f.condicao ?? "Não ativo"}`
    const doc = f.cpf ? ` — CPF ${cpfMascarado(f.cpf)}` : f.matricula ? ` — matr. ${f.matricula}` : ""
    return `• <b>${f.nome ?? "Sem nome"}</b>${doc} — ${status}`
  })
  await enviarTelegram({
    chatId,
    texto: [`Resultado para “${termo}” (${itens.length}):`, "", ...linhas].join("\n"),
  })
}
