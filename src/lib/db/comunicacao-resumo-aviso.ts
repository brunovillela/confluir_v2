import "server-only"

import { avisar, type Destinatario } from "@/lib/db/avisos"
import { texto } from "@/lib/db/comum"
import { contextoDoTenant } from "@/lib/db/comunicacao-mensagens"
import { escaparHtml, paragrafo, textoSuave } from "@/lib/email-layout"
import { createServiceClient } from "@/lib/supabase/admin"

/**
 * Resumo de notícias por IA (Comunicação) para quem pediu recebê-lo em
 * Meu perfil → Avisos ("Resumo de notícias do dia"): Telegram, e-mail ou
 * celular. Sai logo depois que o agendador gera o resumo, no máximo uma vez
 * por dia por pessoa — se a entidade gera mais de um resumo no dia, vale o
 * primeiro. É opt-in: só entra quem ligou o aviso em algum canal.
 */
export async function enviarResumoNoticias(
  tenantId: string,
  resumo: { titulo: string | null; resumo: string }
): Promise<number> {
  const svc = createServiceClient()
  const ligado = ["telegram_notif_prefs", "notif_email_prefs", "push_notif_prefs"]
    .map((c) => `${c}->>resumo_noticias.eq.true`)
    .join(",")
  const { data: usuarios, error } = await svc
    .from("usuarios")
    .select("id, nome_completo, nome_guerra, email")
    .eq("emp_proprietaria_id", tenantId)
    .not("inativo", "is", true)
    .not("deletado", "is", true)
    .or(ligado)
  if (error || !usuarios?.length) return 0

  const contexto = await contextoDoTenant(tenantId, svc)
  const titulo = texto(resumo.titulo) ?? "Resumo de notícias"
  const destinatarios: Destinatario[] = usuarios.map((u) => ({
    id: String(u.id),
    nome: texto(u.nome_completo) ?? texto(u.nome_guerra),
    email: texto(u.email),
    // O resumo é o mesmo para todos: nenhuma área a filtrar.
    permissoes: {},
  }))

  return avisar(
    destinatarios,
    {
      // Telegram e celular levam o texto puro: título, linha em branco e o resumo.
      texto: `${titulo}\n\n${resumo.resumo.trim()}`,
      link: "/painel",
      evento: "resumo_noticias",
      assunto: `${titulo} — ${contexto.entidade}`,
      html:
        `<p style="margin:0 0 8px;font-weight:600;">${escaparHtml(titulo)}</p>` +
        paragrafo(escaparHtml(resumo.resumo.trim()).replaceAll("\n", "<br>")) +
        textoSuave("Resumo de notícias gerado por IA. Para deixar de receber, abra Meu perfil → Avisos."),
      umaVezPorDia: true,
    },
    { client: svc, tenantId, contexto }
  )
}
