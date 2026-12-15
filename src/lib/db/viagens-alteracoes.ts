import "server-only"

import { avisarQuemPode, depoisDaResposta, querEmail } from "@/lib/db/avisos"
import { esquemaAusente, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { criarNotificacao } from "@/lib/db/notificacoes"
import { enviarPushTelegram } from "@/lib/db/telegram"
import { buscarViagem } from "@/lib/db/viagens"
import { enviarEmail } from "@/lib/email"
import { botaoEmail, escaparHtml, paragrafo, tituloEmail } from "@/lib/email-layout"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { origemAtual } from "@/lib/tenant-url"
import { AVISO_INDISPONIVEL } from "@/lib/mensagens-sistema"

/**
 * Pedidos de alteração ou cancelamento (01/12/2026). Depois que a equipe
 * começa a atender, quem viaja (ou quem pediu) não edita nem cancela mais
 * sozinho: pede pela viagem, a equipe é avisada e responde ao marcar como
 * resolvido. Fica o histórico na viagem.
 */

export type TipoAlteracao = "alteracao" | "cancelamento"

export type AlteracaoViagem = {
  id: string
  tipo: TipoAlteracao
  texto: string
  pedidoPorNome: string | null
  createdAt: string
  resolvidoEm: string | null
  resolvidoPorNome: string | null
  resposta: string | null
}

export const ROTULO_ALTERACAO: Record<TipoAlteracao, string> = {
  alteracao: "Alteração",
  cancelamento: "Cancelamento",
}

/** Pedidos de uma viagem, do mais recente. Sem a tabela, lista vazia. */
export async function alteracoesDaViagem(viagemId: string): Promise<AlteracaoViagem[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("viagens_alteracoes")
    .select("id, tipo, texto, pedido_por, created_at, resolvido_em, resolvido_por, resposta")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("solicitacao_id", viagemId)
    .order("created_at", { ascending: false })
  if (error) {
    if (!esquemaAusente(error)) console.error("alteracoesDaViagem:", error.message)
    return []
  }
  const linhas = (data ?? []) as Record<string, unknown>[]
  const nomes = await nomesDosUsuarios(
    linhas.flatMap((l) => [texto(l.pedido_por), texto(l.resolvido_por)]).filter((v): v is string => !!v)
  )
  return linhas.map((l) => ({
    id: String(l.id),
    tipo: l.tipo === "cancelamento" ? "cancelamento" : "alteracao",
    texto: String(l.texto ?? ""),
    pedidoPorNome: texto(l.pedido_por) ? (nomes.get(String(l.pedido_por)) ?? null) : null,
    createdAt: String(l.created_at),
    resolvidoEm: texto(l.resolvido_em),
    resolvidoPorNome: texto(l.resolvido_por) ? (nomes.get(String(l.resolvido_por)) ?? null) : null,
    resposta: texto(l.resposta),
  }))
}

/** Ids das viagens com pedido ainda sem resposta (marca e filtro da lista). */
export async function viagensComAlteracaoAberta(): Promise<Set<string>> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("viagens_alteracoes")
    .select("solicitacao_id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .is("resolvido_em", null)
  if (error) {
    if (!esquemaAusente(error)) console.error("viagensComAlteracaoAberta:", error.message)
    return new Set()
  }
  return new Set((data ?? []).map((l) => String(l.solicitacao_id)))
}

export async function pedirAlteracao(
  viagemId: string,
  tipo: TipoAlteracao,
  textoPedido: string,
  usuarioId: string
): Promise<{ erro?: string }> {
  const t = textoPedido.trim()
  if (!t) return { erro: tipo === "cancelamento" ? "Diga por que a viagem não vai mais acontecer." : "Descreva o que precisa mudar." }
  if (t.length > 2000) return { erro: "O texto passa de 2.000 caracteres." }
  const v = await buscarViagem(viagemId)
  if (!v || (v.beneficiarioUsuarioId !== usuarioId && v.solicitanteId !== usuarioId)) {
    return { erro: "Viagem não encontrada." }
  }
  if (v.situacao !== "em_atendimento" && v.situacao !== "atendida") {
    return {
      erro:
        v.situacao === "solicitada"
          ? "A equipe ainda não começou: edite ou cancele o pedido direto."
          : "Esta viagem já foi encerrada.",
    }
  }
  const admin = await createAdminClient()
  const { error } = await admin.from("viagens_alteracoes").insert({
    emp_proprietaria_id: await tenantAtual(),
    solicitacao_id: v.id,
    tipo,
    texto: t,
    pedido_por: usuarioId,
  })
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_INDISPONIVEL }
    return { erro: `Não foi possível enviar o pedido: ${mensagemErro(error)}` }
  }

  const quem = (await nomesDosUsuarios([usuarioId])).get(usuarioId) ?? "Quem viaja"
  depoisDaResposta(() =>
    avisarQuemPode("viagens_gestao", [], {
      // O texto livre fica atrás do link: pode citar saúde, e o aviso vai ao Telegram.
      texto: `${quem} pediu ${tipo === "cancelamento" ? "o cancelamento" : "uma alteração"} da viagem nº ${v.numero ?? "—"} (${v.beneficiarioNome}).`,
      link: `/painel/institucional/viagens/${v.id}`,
      evento: "pendencia_viagens",
      fila: "viagens",
      assunto: `Viagem nº ${v.numero ?? ""}: pedido de ${tipo === "cancelamento" ? "cancelamento" : "alteração"}`,
      exceto: usuarioId,
    })
  )
  return {}
}

/**
 * A equipe responde e marca como resolvido. A resposta vai a quem pediu
 * (sino, Telegram e, se a pessoa quiser, e-mail).
 */
export async function resolverAlteracao(
  alteracaoId: string,
  resposta: string,
  usuarioId: string
): Promise<{ erro?: string; viagemId?: string }> {
  const r = resposta.trim()
  if (r.length > 2000) return { erro: "A resposta passa de 2.000 caracteres." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("viagens_alteracoes")
    .update({ resolvido_em: new Date().toISOString(), resolvido_por: usuarioId, resposta: r || null })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", alteracaoId)
    .is("resolvido_em", null)
    .select("solicitacao_id, pedido_por, tipo")
  if (error) return { erro: `Não foi possível marcar como resolvido: ${mensagemErro(error)}` }
  const linha = data?.[0]
  if (!linha) return { erro: "Este pedido já foi resolvido — recarregue a página." }

  const viagemId = String(linha.solicitacao_id)
  const pedidoPor = texto(linha.pedido_por)
  if (pedidoPor && pedidoPor !== usuarioId) {
    const v = await buscarViagem(viagemId)
    const curta = `Seu pedido de ${linha.tipo === "cancelamento" ? "cancelamento" : "alteração"} da viagem nº ${v?.numero ?? "—"} foi resolvido.${r ? " Veja a resposta na viagem." : ""}`
    const link = `/painel/perfil/viagens/${viagemId}`
    // Fora do after: lá dentro, ler os cabeçalhos da requisição pode falhar.
    const origem = await origemAtual()
    depoisDaResposta(async () => {
      await criarNotificacao({ usuarioId: pedidoPor, texto: curta, link }).catch((e) => console.error("aviso:", e))
      await enviarPushTelegram(pedidoPor, curta, "viagens")
      if (!(await querEmail(pedidoPor, "viagens"))) return
      const { data: u } = await admin.from("usuarios").select("email, nome_guerra, nome_completo").eq("id", pedidoPor).maybeSingle()
      const email = texto(u?.email)
      if (!email) return
      const nome = texto(u?.nome_guerra) ?? texto(u?.nome_completo)
      await enviarEmail({
        processo: "viagens.atendimento",
        email,
        nome,
        assunto: `Viagem nº ${v?.numero ?? ""}: seu pedido foi resolvido — {ENTIDADE}`,
        html: [
          tituloEmail("Seu pedido foi resolvido"),
          paragrafo(`Olá${nome ? `, ${escaparHtml(nome.split(" ")[0])}` : ""}!`),
          paragrafo(
            `A equipe de viagens resolveu o seu pedido de ${linha.tipo === "cancelamento" ? "cancelamento" : "alteração"} da viagem nº ${v?.numero ?? "—"}.`
          ),
          r ? paragrafo(`<strong>Resposta:</strong> ${escaparHtml(r)}`) : "",
          botaoEmail(`${origem}${link}`, "Ver a viagem no Confluir"),
        ].join("\n"),
      })
    })
  }
  return { viagemId }
}
