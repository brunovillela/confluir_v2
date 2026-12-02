import {
  configsAtivasParaTick,
  estaNaHoraDeGerar,
  gerarResumo,
} from "@/lib/db/comunicacao"
import { executarAniversarios, executarMalasDiretas } from "@/lib/db/comunicacao-mensagens"
import { enviarResumoNoticias } from "@/lib/db/comunicacao-resumo-aviso"
import { rodarFilasDeEspera, type ResultadoFilasDeEspera } from "@/lib/db/hospedagem-garantida"
import { createServiceClient } from "@/lib/supabase/admin"

export const runtime = "nodejs"
// O parabéns de um dia pode ter dezenas de e-mails em lotes.
export const maxDuration = 300

/**
 * Tick diário da Comunicação. Protegido por `CRON_SECRET` (header
 * `x-cron-secret` ou `Authorization: Bearer`). Faz quatro coisas:
 *
 * 1. Resumo de notícias — percorre os tenants com config ativa e, para os que
 *    estão na hora, gera o resumo e o envia a quem ligou "Resumo de notícias
 *    do dia" em Meu perfil → Avisos (lib/db/comunicacao-resumo-aviso.ts).
 * 2. Aniversariantes — a partir da hora configurada de cada tenant, prepara o
 *    parabéns do dia (mensagem padrão ou específica por pessoa), envia os
 *    e-mails quando automático e manda o aviso à equipe
 *    (lib/db/comunicacao-mensagens.ts).
 * 3. Lista de espera da hospedagem — a oferta vencida cai, a vaga liberada
 *    (por ela ou pela trava do último quarto) vai ao próximo da fila e o
 *    lembrete da oferta perto de vencer sai a tempo (lib/db/hospedagem-
 *    garantida.ts, `rodarFilasDeEspera`). A tela do portal só lê a fila.
 * 4. Mala direta — as agendadas cuja hora chegou começam a sair; as que
 *    ficaram pela metade continuam. Para perto do limite da função; o resto
 *    segue no próximo disparo.
 *
 * `?tenant=<uuid>` roda só um tenant (disparo manual e testes na demo).
 * O vercel.json chama esta rota a cada 15 minutos (plano Pro da Vercel). Cada
 * parte decide sozinha se é hora: o resumo pela agenda da config, o parabéns
 * pela hora de início, a mala direta pela data e hora do agendamento.
 */
async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const enviado =
    req.headers.get("x-cron-secret") ??
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    ""
  if (!secret || enviado !== secret) {
    return new Response("Não autorizado", { status: 401 })
  }

  const inicio = Date.now()
  const unico = new URL(req.url).searchParams.get("tenant")
  const agora = new Date()
  const configs = (await configsAtivasParaTick()).filter((c) => !unico || c.tenantId === unico)
  const resultados: { tenant: string; id?: string; erro?: string; enviados?: number }[] = []
  for (const c of configs) {
    if (!estaNaHoraDeGerar(c, agora)) continue
    const r = await gerarResumo(c.tenantId, "agendador")
    // Quem ligou "Resumo de notícias do dia" em Meu perfil → Avisos recebe já (uma vez por dia).
    let enviados: number | undefined
    if (r.id && r.resumo) {
      enviados = await enviarResumoNoticias(c.tenantId, r.resumo).catch((e) => {
        console.error("[comunicacao/tick] envio do resumo:", e)
        return 0
      })
    }
    resultados.push({ tenant: c.tenantId, id: r.id, erro: r.erro, enviados })
  }

  // Aniversários primeiro (poucos e-mails por dia); a mala direta usa o resto do tempo.
  const aniversarios = await executarAniversarios(inicio + 120_000, unico)
  // A fila da hospedagem é curta (poucos hotéis); isolada: se falhar, a mala
  // direta sai do mesmo jeito.
  let hospedagem: ResultadoFilasDeEspera
  try {
    hospedagem = await rodarFilasDeEspera({
      client: createServiceClient(),
      limite: inicio + 180_000,
      tenant: unico,
    })
  } catch (e) {
    hospedagem = { entidades: 0, hoteis: 0, lembretes: 0, erros: [e instanceof Error ? e.message : String(e)] }
  }
  if (hospedagem.erros.length) console.error("[comunicacao/tick] fila da hospedagem:", hospedagem.erros.join(" · "))
  // Folga de 40 s antes do maxDuration para gravar a situação do último lote.
  const malasDiretas = await executarMalasDiretas(inicio + 260_000, unico)
  return Response.json({ verificados: configs.length, gerados: resultados, aniversarios, hospedagem, malasDiretas })
}

export const GET = handler
export const POST = handler
