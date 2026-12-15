import "server-only"

import { createHash, createHmac, timingSafeEqual } from "node:crypto"

import type { SupabaseClient } from "@supabase/supabase-js"

import { hojeSP, texto } from "@/lib/db/comum"
import { avisarSetorFiliacao } from "@/lib/db/notificacoes"
import { enviarEmail } from "@/lib/email"
import { emailsDeEnvio } from "@/lib/email-cadastro"
import { botaoEmail, caixaAviso, escaparHtml, linkReserva, paragrafo, textoSuave, tituloEmail } from "@/lib/email-layout"
import { DEPOIS_DO_PRAZO, EM_DESFILIACAO, estadoDoLink } from "@/lib/desistencia-coletiva-link"
import { CONDICAO_COLETIVA } from "@/lib/filiacao"
import { formatarData } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { origemAtual } from "@/lib/tenant-url"
import { capitalizarNome } from "@/lib/texto"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Desistência da FILIAÇÃO COLETIVA — a regra num lugar só (A4/A26).
 *
 * Duas portas gravam pela MESMA função (`registrarDesistenciaColetiva`):
 *  - a área do filiado (/portal/desfiliacao), para quem já entra no portal;
 *  - o link assinado (/desistir/<token>), sem login. Quem entrou pelo lote
 *    coletivo costuma ter um único registro, ainda fora de "Ativo", e o
 *    portal não o deixa entrar — sem o link, o prazo legal de desistência
 *    corria sem caminho online.
 *
 * Quem desiste segue a trilha NORMAL de desfiliação ("Desfiliação não
 * informada à fonte"): o empregador precisa ser avisado. Ver
 * [[confluir-filiacao-coletiva]].
 *
 * O token leva o tenant, a filiação, o lote e o último dia do prazo — nada de
 * CPF ou nome, porque aparece na URL — e é assinado com chave derivada do
 * segredo do servidor por finalidade (padrão de tokenDescadastro, em
 * comunicacao-descadastro.ts). Vale até o fim do prazo; a cada abertura o
 * banco é conferido de novo (condição, lote e prazo), então um lote revertido
 * ou uma filiação que já seguiu adiante desligam o link sozinhos.
 */

export type OrigemDesistencia = "portal" | "link"

const NOVA_CONDICAO = "Desfiliação não informada à fonte"
// EM_DESFILIACAO e DEPOIS_DO_PRAZO moram em lib/desistencia-coletiva-link.ts,
// com a decisão da página do link (estadoDoLink), para valer nos testes.

const PRONTUARIO: Record<OrigemDesistencia, string> = {
  portal:
    "Desistência da filiação coletiva solicitada pelo próprio trabalhador na área do filiado, dentro do prazo.",
  link: "Desistência da filiação coletiva solicitada pelo próprio trabalhador pelo link de desistência (sem login), dentro do prazo.",
}

/** "CONFIRMO" digitado, sem exigir caixa alta (o teclado do celular capitaliza). */
export function confirmouDesistencia(valor: FormDataEntryValue | null): boolean {
  return String(valor ?? "").trim().toUpperCase() === "CONFIRMO"
}

/**
 * O que acontece depois de desistir — o mesmo texto nas duas portas. Quem
 * desistiu pelo link em geral não entra no portal, então lá a última linha
 * aponta a entidade em vez de "Meu cadastro".
 */
export function oQueAcontece(origem: OrigemDesistencia): string[] {
  return [
    "A entidade avisa a sua empresa para encerrar o desconto da mensalidade.",
    "Se o desconto já tiver começado, o do mês em curso ainda pode aparecer no contracheque — é esperado: ele para quando a empresa processa o aviso, e essa data depende dela.",
    "Você deixa de ter acesso aos serviços exclusivos dos filiados.",
    origem === "portal"
      ? "Você acompanha o andamento em Meu cadastro."
      : "Se o desconto continuar depois disso, fale com a entidade.",
  ]
}

// ── Token assinado ───────────────────────────────────────────────────────────

/** Chave por finalidade: o segredo do projeto não assina dois tipos de link iguais. */
function segredo(): Buffer {
  const s = process.env.SUPABASE_JWT_SECRET
  if (!s) throw new Error("SUPABASE_JWT_SECRET ausente — link de desistência indisponível")
  return createHash("sha256").update(`desistencia-coletiva:${s}`).digest()
}

function assinar(corpo: string): string {
  // Prefixo próprio: um token de outra finalidade nunca vale aqui.
  return createHmac("sha256", segredo()).update(`desistencia:${corpo}`).digest("base64url")
}

type Carga = { emp: string; filiacaoId: string; coletivaId: string; prazo: string }

const DATA = /^\d{4}-\d{2}-\d{2}$/

function gerarToken(c: Carga): string {
  const corpo = Buffer.from(
    JSON.stringify({ e: c.emp, i: c.filiacaoId, c: c.coletivaId, p: c.prazo })
  ).toString("base64url")
  return `${corpo}.${assinar(corpo)}`
}

/**
 * Confere a assinatura e o tenant da requisição (o link de um tenant não abre
 * em outro subdomínio). O prazo NÃO é conferido aqui: fora dele a página
 * ainda explica o que fazer.
 */
async function lerToken(token: string | null | undefined): Promise<Carga | null> {
  if (!token || token.length > 600) return null
  const [corpo, sig, ...resto] = token.split(".")
  if (!corpo || !sig || resto.length > 0) return null
  let esperado: Buffer
  try {
    esperado = Buffer.from(assinar(corpo))
  } catch {
    return null // sem segredo configurado, nenhum link vale
  }
  const veio = Buffer.from(sig)
  if (esperado.length !== veio.length || !timingSafeEqual(esperado, veio)) return null
  let carga: Carga
  try {
    const o = JSON.parse(Buffer.from(corpo, "base64url").toString()) as Record<string, unknown>
    if (
      typeof o.e !== "string" ||
      typeof o.i !== "string" ||
      typeof o.c !== "string" ||
      typeof o.p !== "string" ||
      !DATA.test(o.p)
    ) {
      return null
    }
    carga = { emp: o.e, filiacaoId: o.i, coletivaId: o.c, prazo: o.p }
  } catch {
    return null
  }
  return carga.emp === (await tenantAtual()) ? carga : null
}

// ── Gravação (a regra) ───────────────────────────────────────────────────────

/**
 * Registra a desistência. Confere no banco a condição coletiva e o prazo; com
 * `coletivaId` (o link), também o lote do token. A troca de condição só vale
 * se a pessoa ainda está na condição coletiva: dois envios seguidos não
 * registram duas vezes.
 *
 * `comprovanteEnviado`: o e-mail com o comprovante saiu de fato (false sem
 * e-mail no cadastro, com o envio barrado ou com falha). As portas levam só
 * essa marca à tela, para não prometer um e-mail que não foi.
 */
export async function registrarDesistenciaColetiva(
  filiacaoId: string,
  origem: OrigemDesistencia,
  coletivaId?: string
): Promise<{ erro?: string; protocolo?: string; em?: string; comprovanteEnviado?: boolean }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const hoje = hojeSP()

  const { data: f } = await admin
    .from("filiacoes")
    .select("id, filiacao_condicao, filiacao_coletiva_prazo, filiacao_coletiva_id, nome_completo, email_pessoal, email_corporativo")
    .eq("id", filiacaoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!f) return { erro: "Cadastro não encontrado." }
  const lote = texto(f.filiacao_coletiva_id)
  const prazo = texto(f.filiacao_coletiva_prazo)
  const mesmoLote = !coletivaId || lote === coletivaId
  if (f.filiacao_condicao !== CONDICAO_COLETIVA || !mesmoLote) {
    // Já maturada no último dia (ver situacaoDoLink): o motivo é o prazo.
    if (
      mesmoLote &&
      prazo &&
      prazo.slice(0, 10) <= hoje &&
      DEPOIS_DO_PRAZO.has(String(f.filiacao_condicao))
    ) {
      return {
        erro: `O prazo de desistência terminou em ${formatarData(prazo)}. A desfiliação agora é pedida à entidade.`,
      }
    }
    return {
      erro: "A desistência online vale apenas durante o processo de filiação coletiva.",
    }
  }
  if (prazo && prazo < hoje) {
    return {
      erro: `O prazo de desistência terminou em ${formatarData(prazo)}. A desfiliação agora é pedida à entidade.`,
    }
  }

  // Entra na trilha normal de desfiliação (a fonte precisa ser informada).
  const agora = new Date().toISOString()
  const { data: mudou, error } = await admin
    .from("filiacoes")
    .update({
      filiacao_condicao: NOVA_CONDICAO,
      condicao_desde: agora,
      updated_at: agora,
    })
    .eq("id", filiacaoId)
    .eq("emp_proprietaria_id", emp)
    .eq("filiacao_condicao", CONDICAO_COLETIVA)
    .select("id")
  if (error) {
    console.error("[desistencia] falha ao gravar a condição:", error.message)
    return { erro: "Não foi possível registrar o pedido agora. Tente de novo em instantes." }
  }
  if (!mudou?.length) {
    return {
      erro: "A situação da filiação mudou enquanto a página estava aberta. Recarregue a página para ver como está.",
    }
  }

  // Marca o item do lote e registra no prontuário (acessórios: a condição já mudou).
  let item = admin
    .from("filiacao_coletiva_itens")
    .update({ resultado: "desistiu", desistencia_em: agora, updated_at: agora })
    .eq("filiacao_id", filiacaoId)
    .eq("emp_proprietaria_id", emp)
    .is("desistencia_em", null)
  if (lote) item = item.eq("coletiva_id", lote)
  const { error: erroItem } = await item
  if (erroItem) console.warn("[desistencia] item do lote não marcado:", erroItem.message)

  const { error: erroProntuario } = await admin.from("filiacao_prontuario").insert({
    filiacao_id: filiacaoId,
    data: agora,
    tipo: "Desfiliação",
    descricao: PRONTUARIO[origem],
    diretor_funcionario_id: null,
    emp_proprietaria_id: emp,
    created_at: agora,
    modified_at: agora,
  })
  if (erroProntuario) {
    console.warn("[desistencia] prontuário não registrado:", erroProntuario.message)
  }

  // Comprovante para o trabalhador e aviso para a equipe (item 28): sem eles,
  // a desistência só aparecia para quem abrisse o cadastro.
  const protocolo = protocoloDaDesistencia(filiacaoId, agora)
  const nome = texto(f.nome_completo)
  const quando = dataHoraBR(agora)
  const emails = emailsDeEnvio([f.email_pessoal, f.email_corporativo])
  let comprovanteEnviado = false
  if (emails[0]) {
    comprovanteEnviado = await enviarEmail({
      processo: "filiados.coletiva_desistencia_comprovante",
      email: emails[0],
      nome,
      assunto: "Comprovante: desistência da filiação coletiva",
      html:
        tituloEmail("Desistência registrada") +
        paragrafo(
          `${nome ? `${escaparHtml(capitalizarNome(nome.split(" ")[0]))}, r` : "R"}ecebemos a sua desistência da filiação coletiva a {ENTIDADE} em <strong>${quando}</strong>.`
        ) +
        caixaAviso(`Protocolo: <strong>${protocolo}</strong> — guarde este e-mail como comprovante.`) +
        paragrafo("O que acontece agora:") +
        paragrafo(oQueAcontece("link").map((l) => `• ${escaparHtml(l)}`).join("<br>")),
    }).catch(() => false)
  }
  await avisarSetorFiliacao(
    `Desistência da filiação coletiva: ${nome ?? "trabalhador"} desistiu ${origem === "link" ? "pelo link do e-mail" : "pelo portal"} (protocolo ${protocolo}). Informe a empresa para não iniciar ou encerrar o desconto.`,
    `/painel/filiados/${filiacaoId}`
  )
  return { protocolo, em: agora, comprovanteEnviado }
}

/** "DC-20261130-3F2A9C": dia da desistência + início do id do cadastro. */
export function protocoloDaDesistencia(filiacaoId: string, em: string): string {
  return `DC-${hojeSPde(em).replaceAll("-", "")}-${filiacaoId.replace(/-/g, "").slice(0, 6).toUpperCase()}`
}

/**
 * A desistência registrada mais recente entre estes cadastros: quando e o
 * protocolo, recalculados do item do lote (desistencia_em) — a mesma fonte de
 * situacaoDoLink. Não sai de condicao_desde, que a trilha regrava quando
 * avança. Para o aviso do acompanhamento, que não confia no que vem pela URL.
 *
 * O item do lote é acessório em registrarDesistenciaColetiva e pode não ter
 * sido marcado. Aí, como situacaoDoLink, vale a regra do prazo: dentro dele,
 * a filiação de um lote coletivo só chega à desfiliação pela desistência —
 * registrada, sem data nem protocolo. null: nenhuma desistência.
 */
export async function desistenciaRegistrada(
  filiacaoIds: string[]
): Promise<{ em: string | null; protocolo: string | null } | null> {
  if (filiacaoIds.length === 0) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from("filiacao_coletiva_itens")
    .select("filiacao_id, desistencia_em")
    .in("filiacao_id", filiacaoIds)
    .eq("emp_proprietaria_id", emp)
    .not("desistencia_em", "is", null)
    .order("desistencia_em", { ascending: false })
    .limit(1)
    .maybeSingle()
  const id = texto(data?.filiacao_id)
  const em = texto(data?.desistencia_em)
  if (id && em) return { em, protocolo: protocoloDaDesistencia(id, em) }

  const { data: filiacoes } = await admin
    .from("filiacoes")
    .select("filiacao_condicao, filiacao_coletiva_id, filiacao_coletiva_prazo")
    .in("id", filiacaoIds)
    .eq("emp_proprietaria_id", emp)
  const hoje = hojeSP()
  const pelaDesistencia = (filiacoes ?? []).some((f) => {
    const prazo = texto(f.filiacao_coletiva_prazo)?.slice(0, 10)
    return (
      Boolean(texto(f.filiacao_coletiva_id)) &&
      EM_DESFILIACAO.has(String(f.filiacao_condicao)) &&
      prazo != null &&
      prazo >= hoje
    )
  })
  return pelaDesistencia ? { em: null, protocolo: null } : null
}

function hojeSPde(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso))
}

function dataHoraBR(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso))
}

// ── E-mail com o caminho da desistência (item 28) ────────────────────────────

/**
 * Manda a quem entrou "Em processo de filiação coletiva" por este lote o
 * e-mail com o prazo, o link de desistência (sem login) e o caminho do
 * portal. Só quem ainda não recebeu (aviso_desistencia_em vazio), ainda está
 * na condição coletiva e dentro do prazo. Cinco por vez.
 */
export async function enviarAvisosDeDesistencia(
  coletivaId: string
): Promise<{ enviados: number; semEmail: number; falhas: number; erro?: string }> {
  const r = { enviados: 0, semEmail: 0, falhas: 0 }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const hoje = hojeSP()
  const { data: itens, error } = await admin
    .from("filiacao_coletiva_itens")
    .select("id, filiacao_id")
    .eq("coletiva_id", coletivaId)
    .eq("emp_proprietaria_id", emp)
    .is("aviso_desistencia_em", null)
    .is("desistencia_em", null)
    .not("filiacao_id", "is", null)
  if (error) return { ...r, erro: mensagemErro(error) }
  const ids = [...new Set((itens ?? []).map((i) => String(i.filiacao_id)))]
  if (ids.length === 0) return r

  const pessoas: Record<string, unknown>[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin
      .from("filiacoes")
      .select("id, nome_completo, email_pessoal, email_corporativo, filiacao_condicao, filiacao_coletiva_prazo, filiacao_coletiva_id")
      .eq("emp_proprietaria_id", emp)
      .in("id", ids.slice(i, i + 200))
      .not("filiacao_excluida", "is", true)
    pessoas.push(...((data ?? []) as Record<string, unknown>[]))
  }
  const empresa = await empresaDoLote(admin, emp, coletivaId)
  const origem = await origemAtual()

  const elegiveis = pessoas.filter(
    (f) =>
      f.filiacao_condicao === CONDICAO_COLETIVA &&
      texto(f.filiacao_coletiva_id) === coletivaId &&
      (texto(f.filiacao_coletiva_prazo)?.slice(0, 10) ?? "") >= hoje
  )
  for (let i = 0; i < elegiveis.length; i += 5) {
    await Promise.all(
      elegiveis.slice(i, i + 5).map(async (f) => {
        const id = String(f.id)
        const email = emailsDeEnvio([f.email_pessoal as string | null, f.email_corporativo as string | null])[0]
        if (!email) {
          r.semEmail++
          return
        }
        const { link } = await linkDesistencia(id)
        if (!link) {
          r.falhas++
          return
        }
        const prazo = formatarData(String(f.filiacao_coletiva_prazo).slice(0, 10))
        const nome = texto(f.nome_completo)
        const ok = await enviarEmail({
          processo: "filiados.coletiva_desistencia",
          email,
          nome,
          assunto: "Sua filiação coletiva a {ENTIDADE} — prazo para desistir",
          html:
            tituloEmail("Filiação coletiva") +
            paragrafo(
              `${nome ? `${escaparHtml(capitalizarNome(nome.split(" ")[0]))}, a` : "A"} assembleia${
                empresa ? ` dos trabalhadores de <strong>${escaparHtml(empresa)}</strong>` : ""
              } aprovou a filiação coletiva a {ENTIDADE}, e você foi incluído(a) nela.`
            ) +
            paragrafo(
              `Se não quiser ser filiado(a), você pode desistir até <strong>${prazo}</strong>, sem precisar justificar. Depois desse dia, a filiação segue e a entidade informa a empresa para começar o desconto da mensalidade.`
            ) +
            botaoEmail(link, "Quero desistir") +
            linkReserva(link) +
            paragrafo(
              `Para acompanhar a sua filiação ou falar com a entidade, entre no portal do associado com o seu CPF.`
            ) +
            botaoEmail(`${origem}/portal`, "Abrir o portal do associado") +
            textoSuave("Se você quer continuar filiado(a), não precisa fazer nada."),
        }).catch(() => false)
        if (!ok) {
          r.falhas++
          return
        }
        r.enviados++
        await admin
          .from("filiacao_coletiva_itens")
          .update({ aviso_desistencia_em: new Date().toISOString() })
          .eq("coletiva_id", coletivaId)
          .eq("filiacao_id", id)
          .eq("emp_proprietaria_id", emp)
      })
    )
  }
  return r
}

// ── Link para a gestão enviar ────────────────────────────────────────────────

/**
 * Link de desistência de UMA filiação em processo coletivo, para a gestão
 * copiar e mandar ao trabalhador. Só existe dentro do prazo e com prazo
 * definido — um link sem validade não é gerado.
 */
export async function linkDesistencia(
  filiacaoId: string
): Promise<{ erro?: string; link?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: f } = await admin
    .from("filiacoes")
    .select("filiacao_condicao, filiacao_coletiva_prazo, filiacao_coletiva_id")
    .eq("id", filiacaoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  const lote = texto(f?.filiacao_coletiva_id)
  if (!f || f.filiacao_condicao !== CONDICAO_COLETIVA || !lote) {
    return { erro: "Este cadastro não está no processo de filiação coletiva." }
  }
  const prazo = texto(f.filiacao_coletiva_prazo)
  if (!prazo || !DATA.test(prazo.slice(0, 10))) {
    return { erro: "O lote não tem prazo de desistência definido — sem prazo, o link não é gerado." }
  }
  if (prazo.slice(0, 10) < hojeSP()) {
    return { erro: `O prazo de desistência terminou em ${formatarData(prazo)}.` }
  }
  let token: string
  try {
    token = gerarToken({ emp, filiacaoId, coletivaId: lote, prazo: prazo.slice(0, 10) })
  } catch {
    return { erro: "Link de desistência indisponível: falta configurar o segredo do servidor." }
  }
  return { link: `${await origemAtual()}/desistir/${token}` }
}

// ── Página pública do link ───────────────────────────────────────────────────

export type SituacaoDoLink =
  | { estado: "invalido" }
  | { estado: "registrado"; em: string | null; protocolo: string | null }
  | { estado: "vencido"; prazo: string }
  | { estado: "encerrado" }
  | {
      estado: "aberto"
      /** Primeiro nome + inicial do último sobrenome — o link pode ter sido repassado. */
      nome: string | null
      empresa: string | null
      prazo: string
    }

/** "MARIA DA SILVA SANTOS" → "Maria S." */
function nomeParcial(nome: string | null): string | null {
  const partes = (nome ?? "").trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return null
  const primeiro = capitalizarNome(partes[0])
  if (partes.length === 1) return primeiro
  return `${primeiro} ${partes[partes.length - 1].charAt(0).toLocaleUpperCase("pt-BR")}.`
}

/** Empresa(s) da rodada que originou o lote; sem empresa na rodada, as da campanha. */
async function empresaDoLote(
  admin: SupabaseClient,
  emp: string,
  coletivaId: string
): Promise<string | null> {
  const { data: lote } = await admin
    .from("filiacao_coletiva")
    .select("rod_assembleia_id")
    .eq("id", coletivaId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  const rodadaId = texto(lote?.rod_assembleia_id)
  if (!rodadaId) return null
  const { data: rodada } = await admin
    .from("voto_rod_assembleias")
    .select("empresa_id, campanha_id")
    .eq("id", rodadaId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  let ids = [texto(rodada?.empresa_id)].filter((v): v is string => !!v)
  const campanha = texto(rodada?.campanha_id)
  if (ids.length === 0 && campanha) {
    const { data: fontes } = await admin
      .from("voto_campanha_fontes")
      .select("empresa_id")
      .eq("campanha_id", campanha)
    ids = (fontes ?? []).map((f) => texto(f.empresa_id)).filter((v): v is string => !!v)
  }
  if (ids.length === 0) return null
  const { data: empresas } = await admin
    .from("empresa")
    .select("nome_fantasia, nome_razao")
    .in("id", [...new Set(ids)])
  const nomes = (empresas ?? [])
    .map((e) => texto(e.nome_fantasia)?.trim() || texto(e.nome_razao)?.trim())
    .filter((n): n is string => !!n)
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
  return nomes.length > 0 ? nomes.join(" / ") : null
}

/**
 * O que a página do link mostra. Nada além disto sai por ele: nome parcial,
 * empresa e prazo — nenhum outro dado do cadastro nem do portal.
 */
export async function situacaoDoLink(token: string): Promise<SituacaoDoLink> {
  const carga = await lerToken(token)
  if (!carga) return { estado: "invalido" }

  const admin = await createAdminClient()
  const [{ data: f }, { data: item }] = await Promise.all([
    admin
      .from("filiacoes")
      .select("nome_completo, filiacao_condicao, filiacao_coletiva_prazo, filiacao_coletiva_id")
      .eq("id", carga.filiacaoId)
      .eq("emp_proprietaria_id", carga.emp)
      .not("filiacao_excluida", "is", true)
      .maybeSingle(),
    admin
      .from("filiacao_coletiva_itens")
      .select("desistencia_em")
      .eq("filiacao_id", carga.filiacaoId)
      .eq("coletiva_id", carga.coletivaId)
      .eq("emp_proprietaria_id", carga.emp)
      .not("desistencia_em", "is", null)
      .limit(1)
      .maybeSingle(),
  ])

  // A decisão (ordem dos testes, prazo que vale) é pura e tem teste de
  // unidade: lib/desistencia-coletiva-link.ts. Aqui só se lê e se completa.
  const estado = estadoDoLink({
    link: { coletivaId: carga.coletivaId, prazo: carga.prazo },
    filiacao: f
      ? {
          condicao: texto(f.filiacao_condicao),
          prazo: texto(f.filiacao_coletiva_prazo)?.slice(0, 10) ?? null,
          coletivaId: texto(f.filiacao_coletiva_id),
        }
      : null,
    desistencia: item ? { em: texto(item.desistencia_em) } : null,
    hoje: hojeSP(),
  })

  if (estado.estado === "registrado") {
    const em = estado.em
    return { estado: "registrado", em, protocolo: em ? protocoloDaDesistencia(carga.filiacaoId, em) : null }
  }
  if (estado.estado === "vencido" || estado.estado === "encerrado") return estado
  // "aberto" só sai com o cadastro lido (estadoDoLink); a guarda é para o tipo.
  if (!f) return { estado: "encerrado" }
  return {
    estado: "aberto",
    nome: nomeParcial(texto(f.nome_completo)),
    empresa: await empresaDoLote(admin, carga.emp, carga.coletivaId),
    prazo: estado.prazo,
  }
}

/**
 * Confirmação na página do link: confere o token e o prazo dele, e grava pela
 * regra única. Devolve também se o comprovante saiu por e-mail.
 */
export async function desistirPeloLink(
  token: string
): Promise<{ erro?: string; comprovanteEnviado?: boolean }> {
  const carga = await lerToken(token)
  if (!carga) {
    return { erro: "Este link não é válido. Use o link que você recebeu, sem cortar nenhuma parte." }
  }
  if (carga.prazo < hojeSP()) {
    return {
      erro: `O prazo de desistência terminou em ${formatarData(carga.prazo)}. A desfiliação agora é pedida à entidade.`,
    }
  }
  return registrarDesistenciaColetiva(carga.filiacaoId, "link", carga.coletivaId)
}
