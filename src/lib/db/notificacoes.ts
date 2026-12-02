import "server-only"

import { tenantAtual } from "@/lib/tenant"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Notificações internas — tabela `notificacoes` MIGRADA do Bubble (veio
 * vazia): `notificacao` é o texto, `notificado` marca a leitura e as FKs
 * `contracheque_id_fk`/`registro_ponto_id_fk` apontam o item que originou o
 * aviso (o destino ao clicar é derivado delas). `notificacao_data` é a data
 * do aviso. Sino no header do painel + histórico em /painel/notificacoes.
 */

export type Notificacao = {
  id: string
  usuario_id: string | null
  notificacao: string | null
  notificado: boolean | null
  notificacao_data: string | null
  contracheque_id_fk: string | null
  registro_ponto_id_fk: string | null
  /** Destino explícito (supabase/ordens-estorno.sql); vence o derivado. */
  link?: string | null
  created_at: string | null
}

/** Destino ao abrir a notificação, derivado da origem do aviso. */
export function destinoDaNotificacao(n: Notificacao): string {
  if (n.link?.startsWith("/painel/")) return n.link
  if (n.registro_ponto_id_fk) return "/painel/perfil/ponto"
  if (n.contracheque_id_fk) return "/painel/perfil/contracheques"
  return "/painel/notificacoes"
}

export async function criarNotificacao(dados: {
  usuarioId: string
  texto: string
  contrachequeId?: string | null
  registroPontoId?: string | null
  /** Caminho no painel aberto ao clicar (só se a coluna existir). */
  link?: string | null
}): Promise<void> {
  const admin = await createAdminClient()
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date())
  const { error } = await admin.from("notificacoes").insert({
    usuario_id: dados.usuarioId,
    notificacao: dados.texto,
    notificado: false,
    notificacao_data: hoje,
    contracheque_id_fk: dados.contrachequeId ?? null,
    registro_ponto_id_fk: dados.registroPontoId ?? null,
    ...(dados.link ? { link: dados.link } : {}),
  })
  if (error) {
    throw new Error(`Falha ao criar notificação: ${mensagemErro(error)}`)
  }
}

export async function listarNotificacoes(
  usuarioId: string,
  limite = 100
): Promise<Notificacao[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("notificacoes")
    .select(
      "*"
    )
    .eq("usuario_id", usuarioId)
    .order("created_at", { ascending: false })
    .limit(limite)
  if (error) throw new Error(`Falha ao listar notificações: ${mensagemErro(error)}`)
  return (data ?? []) as Notificacao[]
}

export async function contarNaoLidas(usuarioId: string): Promise<number> {
  const admin = await createAdminClient()
  const { count, error } = await admin
    .from("notificacoes")
    .select("id", { count: "exact", head: true })
    .eq("usuario_id", usuarioId)
    .eq("notificado", false)
  if (error) return 0
  return count ?? 0
}

/** Marca como lida (só do próprio usuário) e devolve o destino da notificação. */
export async function marcarLida(
  id: string,
  usuarioId: string
): Promise<string | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("notificacoes")
    .update({ notificado: true })
    .eq("id", id)
    .eq("usuario_id", usuarioId)
    .select(
      "*"
    )
    .maybeSingle()
  if (error || !data) return null
  return destinoDaNotificacao(data as Notificacao)
}

/** Há aviso de contracheque liberado ainda não lido? (o topo do Meu perfil some com ele) */
export async function temContrachequeNaoLido(usuarioId: string): Promise<boolean> {
  const admin = await createAdminClient()
  const { count, error } = await admin
    .from("notificacoes")
    .select("id", { count: "exact", head: true })
    .eq("usuario_id", usuarioId)
    .eq("notificado", false)
    .not("contracheque_id_fk", "is", null)
  if (error) return false
  return (count ?? 0) > 0
}

/** Abriu Meus contracheques: os avisos de contracheque liberado ficam lidos (sino e topo do perfil). */
export async function marcarContrachequesLidos(usuarioId: string): Promise<void> {
  const admin = await createAdminClient()
  await admin
    .from("notificacoes")
    .update({ notificado: true })
    .eq("usuario_id", usuarioId)
    .eq("notificado", false)
    .not("contracheque_id_fk", "is", null)
}

export async function marcarTodasLidas(usuarioId: string): Promise<void> {
  const admin = await createAdminClient()
  await admin
    .from("notificacoes")
    .update({ notificado: true })
    .eq("usuario_id", usuarioId)
    .eq("notificado", false)
}

/**
 * Aviso para o SETOR DE FILIAÇÃO (quem tem a permissão de filiados). Usado
 * quando a votação encontra uma divergência de cadastro que só esse setor
 * resolve — por exemplo, o nome na lista da empregadora diferente do nome da
 * ficha de filiação. Best-effort: nunca derruba a ação que originou o aviso.
 */
export async function avisarSetorFiliacao(texto: string, link?: string | null): Promise<number> {
  try {
    const admin = await createAdminClient()
    const { data } = await admin
      .from("permissoes")
      .select("usuario_id")
      .or("filiacao_filiados.eq.true,filiacao_gestao.eq.true")
      .limit(50)
    const ids = [...new Set((data ?? []).map((p) => String(p.usuario_id)).filter(Boolean))]
    if (ids.length === 0) return 0
    const { data: ativos } = await admin
      .from("usuarios")
      .select("id")
      .in("id", ids)
      .not("inativo", "is", true)
      .not("deletado", "is", true)
      .eq("emp_proprietaria_id", await tenantAtual())
    for (const u of ativos ?? []) {
      await criarNotificacao({ usuarioId: String(u.id), texto, link })
    }
    return (ativos ?? []).length
  } catch {
    return 0
  }
}
