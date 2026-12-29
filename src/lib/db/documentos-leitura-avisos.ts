import "server-only"

import { avisar, depoisDaResposta, type Destinatario } from "@/lib/db/avisos"
import { hojeSP, lerEmLotesPorIds, texto } from "@/lib/db/comum"
import { leiturasEmFalta, type Exigido, type LeituraPendente } from "@/lib/db/documentos-ciencia"
import {
  lembrarAtraso,
  linhaDoAviso,
  prazoDaLeitura,
  textoDoAviso,
  tituloDoAviso,
  type DocumentoDoAviso,
  type TipoAvisoLeitura,
} from "@/lib/documentos-leitura"
import type { ContextoEmail } from "@/lib/email"
import { botaoEmail, escaparHtml, paragrafo, textoSuave } from "@/lib/email-layout"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { origemAtual } from "@/lib/tenant-url"

/**
 * AVISO, COBRANÇA E PRAZO da confirmação de leitura. Não importa por qual
 * caminho a leitura ficou pendente (aprovação, pedido no documento, acesso
 * novo, regra nova, pessoa que entrou no departamento): `pedirLeituras`
 * compara quem falta ler com quem já foi avisado e avisa só a diferença. O
 * banco grava antes e devolve o que era novo, então duas execuções juntas não
 * repetem o aviso.
 */

type Par = { doc: Exigido; usuarioId: string; prazo: string | null }
type Falta = Awaited<ReturnType<typeof leiturasEmFalta>>[number]

const BASE = "/painel/perfil/documentos"

/** Grava os avisos e devolve só os que entraram agora. */
async function registrar(tipo: TipoAvisoLeitura, pares: Par[], prazo: string | null = null, por: string | null = null): Promise<Par[]> {
  if (pares.length === 0) return []
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const novos = new Set<string>()
  // Em partes: a resposta do banco tem teto de linhas.
  for (let i = 0; i < pares.length; i += 500) {
    const { data, error } = await admin.rpc("fa_documento_leitura_registrar", {
      p_emp: emp,
      p_tipo: tipo,
      p_itens: pares.slice(i, i + 500).map((p) => ({ versao: p.doc.versaoId, usuario: p.usuarioId })),
      p_prazo: prazo,
      p_por: por,
    })
    if (error) throw error
    for (const l of (data ?? []) as { versao_id: string; usuario_id: string }[]) novos.add(`${l.versao_id}:${l.usuario_id}`)
  }
  return pares.filter((p) => novos.has(`${p.doc.versaoId}:${p.usuarioId}`))
}

/** Um aviso por pessoa, com todos os documentos dela. */
async function enviar(tipo: TipoAvisoLeitura, pares: Par[], contexto?: ContextoEmail): Promise<number> {
  const porPessoa = new Map<string, Par[]>()
  for (const p of pares) porPessoa.set(p.usuarioId, [...(porPessoa.get(p.usuarioId) ?? []), p])
  if (porPessoa.size === 0) return 0
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const usuarios = await lerEmLotesPorIds<Record<string, unknown>>([...porPessoa.keys()], (f, de, ate) =>
    admin.from("usuarios").select("id, nome_completo, nome_guerra, email").in("id", f).eq("emp_proprietaria_id", emp).order("id").range(de, ate)
  )
  const origem = contexto?.origem ?? (await origemAtual().catch(() => ""))
  // Mesmos documentos e prazos = mesmo texto: vai num envio só.
  const grupos = new Map<string, { docs: DocumentoDoAviso[]; link: string; pessoas: Destinatario[] }>()
  for (const u of usuarios) {
    const meus = porPessoa.get(String(u.id)) ?? []
    const chave = meus.map((p) => `${p.doc.versaoId}:${p.prazo}`).sort().join()
    const g = grupos.get(chave) ?? {
      docs: meus.map(({ doc, prazo }) => ({ titulo: doc.titulo, codigo: doc.codigo, restrito: doc.restrito, prazo })),
      link: meus.length === 1 ? `${BASE}/${meus[0].doc.versaoId}` : BASE,
      pessoas: [],
    }
    g.pessoas.push({ id: String(u.id), nome: texto(u.nome_completo) ?? texto(u.nome_guerra), email: texto(u.email), permissoes: {} })
    grupos.set(chave, g)
  }
  let total = 0
  for (const g of grupos.values()) {
    const titulo = tituloDoAviso(tipo, g.docs.length)
    total += await avisar(
      g.pessoas,
      {
        texto: textoDoAviso(tipo, g.docs),
        link: g.link,
        evento: "documento_leitura",
        assunto: titulo,
        emailSempre: true,
        html:
          paragrafo(`${escaparHtml(titulo)}:`) +
          `<ul style="margin:0 0 16px;padding-left:20px;">${g.docs.map((d) => `<li style="margin:0 0 8px;">${escaparHtml(linhaDoAviso(tipo, d))}</li>`).join("")}</ul>` +
          paragrafo("Abra o documento, leia e, no fim da página, clique em <strong>Li este documento</strong>.") +
          (origem ? botaoEmail(`${origem}${g.link}`, g.docs.length === 1 ? "Ler o documento" : "Ver os documentos") : "") +
          textoSuave("Você recebe este e-mail porque a entidade pede a confirmação de leitura deste conteúdo."),
      },
      { contexto }
    )
  }
  return total
}

const paresDe = (faltas: Falta[], prazo: (d: Exigido) => string | null): Par[] =>
  faltas.flatMap(({ doc, pessoas }) => pessoas.map((p) => ({ doc, usuarioId: p.id, prazo: prazo(doc) })))

/** Registra o pedido a quem ainda não recebeu. O prazo é o das regras em vigor, igual para todos os documentos. */
async function registrarPedidos(faltas: Falta[]): Promise<Par[]> {
  if (faltas.length === 0) return []
  const prazo = prazoDaLeitura(hojeSP(), faltas[0].doc.prazoDias)
  return registrar("pedido", paresDe(faltas, () => prazo), prazo)
}

/** Avisa quem passou a ter leitura pendente e ainda não foi avisado. */
export async function pedirLeituras(documentoId?: string, contexto?: ContextoEmail): Promise<number> {
  return enviar("pedido", await registrarPedidos(await leiturasEmFalta(documentoId)), contexto)
}

/** Na tela da gestão: registra na hora (a página já mostra a data) e envia depois da resposta. */
export async function pedirLeiturasDaTela(documentoId: string): Promise<void> {
  try {
    const novos = await registrarPedidos(await leiturasEmFalta(documentoId))
    if (novos.length > 0) depoisDaResposta(() => enviar("pedido", novos))
  } catch (e) {
    // O que mudou no documento já foi gravado; a rotina diária avisa.
    console.error("documentos: pedir leituras", e)
  }
}

type Historico = { prazo: string | null; ultimo: string | null }

/** Prazo do pedido e dia do último lembrete ou cobrança, por documento e pessoa. */
async function historicoDosAvisos(faltas: Falta[]): Promise<(doc: Exigido, usuarioId: string) => Historico> {
  const admin = await createAdminClient()
  const linhas = await lerEmLotesPorIds<Record<string, unknown>>(
    faltas.flatMap((f) => f.doc.leituras),
    (f, de, ate) => admin.from("fa_documentos_leitura_avisos").select("id, leitura_id, usuario_id, tipo, prazo, dia").in("leitura_id", f).order("id").range(de, ate)
  )
  const mapa = new Map<string, Historico>()
  for (const l of linhas) {
    const k = `${l.leitura_id}:${l.usuario_id}`
    const h = mapa.get(k) ?? { prazo: null, ultimo: null }
    if (l.tipo === "pedido") h.prazo = texto(l.prazo)
    else if (h.ultimo === null || String(l.dia) > h.ultimo) h.ultimo = String(l.dia)
    mapa.set(k, h)
  }
  return (doc, usuarioId) => doc.leituras.map((v) => mapa.get(`${v}:${usuarioId}`)).find(Boolean) ?? { prazo: null, ultimo: null }
}

/** A gestão cobra quem falta neste documento. */
export async function cobrarLeitura(documentoId: string, porId: string): Promise<{ quantos: number; erro?: string }> {
  try {
    const faltas = await leiturasEmFalta(documentoId)
    if (faltas.length === 0) return { quantos: 0, erro: "Ninguém está com a leitura pendente." }
    // Quem ainda não tinha sido avisado recebe só a cobrança, e o prazo começa a contar.
    await registrarPedidos(faltas)
    const historico = await historicoDosAvisos(faltas)
    const pares = faltas.flatMap(({ doc, pessoas }) => pessoas.map((p) => ({ doc, usuarioId: p.id, prazo: historico(doc, p.id).prazo })))
    const novos = await registrar("cobranca", pares, null, porId)
    if (novos.length === 0) return { quantos: 0, erro: "Quem falta já foi cobrado hoje. Tente de novo amanhã." }
    depoisDaResposta(() => enviar("cobranca", novos))
    return { quantos: novos.length }
  } catch (e) {
    return { quantos: 0, erro: mensagemErro(e) }
  }
}

/** Todo dia (dentro de `comTenant`): avisa quem faltou avisar e lembra quem passou do prazo. */
export async function rotinaDeLeituras(contexto: ContextoEmail): Promise<{ pedidos: number; atrasos: number }> {
  const faltas = await leiturasEmFalta()
  if (faltas.length === 0) return { pedidos: 0, atrasos: 0 }
  const pedidos = await enviar("pedido", await registrarPedidos(faltas), contexto)
  const historico = await historicoDosAvisos(faltas)
  const hoje = hojeSP()
  const atrasadas = faltas
    .flatMap(({ doc, pessoas }) => pessoas.map((p) => ({ doc, usuarioId: p.id, ...historico(doc, p.id) })))
    .filter((p) => lembrarAtraso(p, hoje))
  const atrasos = await enviar("atraso", await registrar("atraso", atrasadas), contexto)
  return { pedidos, atrasos }
}

/** Até quando a pessoa deve ler cada pendência (só as que têm prazo), pela revisão em vigor. */
export async function prazosDaPessoa(usuarioId: string, pendentes: LeituraPendente[]): Promise<Map<string, string>> {
  if (pendentes.length === 0) return new Map()
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_leitura_avisos")
    .select("leitura_id, prazo")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("usuario_id", usuarioId)
    .eq("tipo", "pedido")
    .not("prazo", "is", null)
    .order("created_at", { ascending: false })
    .limit(500)
  if (error) throw error
  const porLeitura = new Map((data ?? []).map((l) => [String(l.leitura_id), String(l.prazo)]))
  return new Map(pendentes.flatMap((p) => p.leituras.flatMap((v) => (porLeitura.has(v) ? [[p.versaoId, porLeitura.get(v)!] as const] : []))))
}
