import "server-only"

import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"
import QRCode from "qrcode"

import type { ValidacaoAssinatura } from "@/lib/assinatura-pdf"
import {
  conferirCodigo,
  formatarMomentoAssinatura,
  gerarCodigoAssinatura,
  hashCodigo,
  mascararEmailAssinatura,
  MAX_TENTATIVAS_CODIGO,
  novoCertificado,
  VALIDADE_CODIGO_MIN,
} from "@/lib/db/assinatura-comum"
import { avisarQuemPode, depoisDaResposta } from "@/lib/db/avisos"
import { esquemaAusente, texto } from "@/lib/db/comum"
import {
  obterSolicitacaoPorToken,
  obterTextosDosTermos,
  proximoProtocolo,
  registrarEventoFicha,
  type SolicitacaoPublica,
} from "@/lib/db/filiacao-publica"
import { mascararCpf, type CertificacaoPDF, type VerificacaoMinuta } from "@/lib/db/minuta-assinatura"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { enviarEmail } from "@/lib/email"
import { botaoEmail, caixaAviso, caixaCodigo, escaparHtml, paragrafo, textoSuave, tituloEmail } from "@/lib/email-layout"
import { mensagemErro } from "@/lib/erro-amigavel"
import { assinaturaConfluirCabe, conteudoDaFicha, hashDaFicha, type AssinaturaFicha, type TermosDaFicha } from "@/lib/ficha-assinatura"
import { FichaFiliacaoPDF } from "@/lib/pdf/ficha-filiacao"
import { logoDataUri } from "@/lib/pdf/logo-pdf"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { origemAtual } from "@/lib/tenant-url"

/**
 * FICHA DE FILIAÇÃO ASSINADA PELO PRÓPRIO CONFLUIR (revisão da Filiação, item
 * 33). Quando a entidade aceita, a pessoa assina na página da ficha, sem
 * baixar nem reenviar PDF. A mecânica é a da carta de oposição, dos ofícios e
 * do RPA (documento_assinaturas, tipo `filiacao`): resumo SHA-256 do conteúdo,
 * certificado público com QR code (/verificar/<certificado>) e o PDF com a
 * página de certificado guardado como a ficha assinada.
 *
 * A PROVA é o e-mail da ficha: sempre um código de uso único, pedido na hora.
 * Quem disse "não tenho mais acesso ao e-mail do cadastro" não assina por
 * aqui — o e-mail é novo e a identidade depende do CPF do certificado gov.br.
 */

const PAPEL = "Trabalhador(a) — ficha de filiação"
const COLUNAS = "id, token, certificado, codigo_hash, codigo_expira_em, codigo_tentativas"
/** Espera entre dois pedidos de código. */
const ESPERA_CODIGO_SEG = 60

const ROTULO_EVENTO: Record<string, string> = {
  codigo_enviado: "Código de assinatura enviado ao e-mail",
  codigo_conferido: "Identidade: código de assinatura conferido",
  assinatura: "Ficha assinada",
}

type Ctx = { ip: string | null; userAgent: string | null }

// ── O que a entidade aceita ──────────────────────────────────────────────────

/** null = a opção ainda não existe nesta instalação. */
export async function assinaturaDaFicha(): Promise<AssinaturaFicha | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa")
    .select("filiacao_assinatura_ficha")
    .eq("id", await tenantAtual())
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao ler como a ficha é assinada: ${mensagemErro(error)}`)
  }
  return data?.filiacao_assinatura_ficha === "govbr_ou_confluir" ? "govbr_ou_confluir" : "govbr"
}

export async function salvarAssinaturaDaFicha(valor: AssinaturaFicha): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("empresa")
    .update({ filiacao_assinatura_ficha: valor, updated_at: new Date().toISOString() })
    .eq("id", await tenantAtual())
  return error ? { erro: `Não foi possível salvar: ${mensagemErro(error)}` } : {}
}

// ── Estado para a página da ficha ────────────────────────────────────────────

export type EstadoAssinaturaFicha = { disponivel: boolean; emailMascarado: string | null; codigoPendente: boolean }

export async function estadoDaAssinaturaFicha(s: SolicitacaoPublica): Promise<EstadoAssinaturaFicha> {
  const indisponivel = { disponivel: false, emailMascarado: null, codigoPendente: false }
  try {
    if (!assinaturaConfluirCabe(await assinaturaDaFicha(), s)) return indisponivel
    const e = await envelopePendente(s.id)
    return {
      disponivel: true,
      emailMascarado: mascararEmailAssinatura(s.email),
      codigoPendente: Boolean(e?.codigo_hash && e.codigo_expira_em && Date.parse(String(e.codigo_expira_em)) > Date.now()),
    }
  } catch (e) {
    // Sem esta leitura, a página segue com o gov.br.
    console.error("[ficha] assinatura na página:", e)
    return indisponivel
  }
}

// ── Envelope ─────────────────────────────────────────────────────────────────

async function envelopePendente(solicitacaoId: string) {
  const db = await createAdminClient()
  const { data, error } = await db
    .from("documento_assinaturas")
    .select(COLUNAS)
    .eq("documento_tipo", "filiacao")
    .eq("documento_id", solicitacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "pendente")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`Falha ao ler a assinatura: ${mensagemErro(error)}`)
  return data
}

async function evento(assinaturaId: string, tipo: string, detalhe: string | null, ctx: Ctx, quando?: string) {
  const db = await createAdminClient()
  const { error } = await db.from("documento_assinatura_eventos").insert({
    assinatura_id: assinaturaId,
    tipo,
    detalhe,
    ip: ctx.ip,
    user_agent: ctx.userAgent,
    emp_proprietaria_id: await tenantAtual(),
    ...(quando ? { created_at: quando } : {}),
  })
  if (error) console.error("[ficha] trilha da assinatura:", error.message)
}

async function conferirFicha(token: string): Promise<{ erro: string } | { s: SolicitacaoPublica; termos: TermosDaFicha }> {
  const s = await obterSolicitacaoPorToken(token)
  if (!s) return { erro: "Ficha não encontrada." }
  if (s.situacao !== "aguardando_assinatura") {
    return { erro: "Esta ficha não está aguardando assinatura. Recarregue a página." }
  }
  if (!assinaturaConfluirCabe(await assinaturaDaFicha(), s)) {
    return { erro: "Esta ficha precisa ser assinada no gov.br. Recarregue a página e siga os passos." }
  }
  return { s, termos: await obterTextosDosTermos(s.tlLgpdId, s.tlDescontoId) }
}

// ── Código ───────────────────────────────────────────────────────────────────

export async function solicitarCodigoFicha(token: string, ctx: Ctx): Promise<{ erro?: string; destino?: string }> {
  const r = await conferirFicha(token)
  if ("erro" in r) return r
  const { s, termos } = r
  const db = await createAdminClient()
  const hash = hashDaFicha(conteudoDaFicha(s, termos))
  let envelope = await envelopePendente(s.id)
  if (envelope?.codigo_expira_em) {
    const pedidoEm = Date.parse(String(envelope.codigo_expira_em)) - VALIDADE_CODIGO_MIN * 60_000
    if (Date.now() - pedidoEm < ESPERA_CODIGO_SEG * 1000) {
      return { erro: "O código acabou de ser enviado. Espere um minuto antes de pedir outro." }
    }
  }
  if (!envelope) {
    const { data, error } = await db
      .from("documento_assinaturas")
      .insert({
        emp_proprietaria_id: await tenantAtual(),
        documento_tipo: "filiacao",
        documento_id: s.id,
        nome: s.nome,
        email: s.email,
        cpf: (s.cpf ?? "").replace(/\D/g, ""),
        papel: "assinante",
        certificado: novoCertificado(),
        hash_documento: hash,
        situacao: "pendente",
        enviado_em: new Date().toISOString(),
      })
      .select(COLUNAS)
      .single()
    if (error || !data) {
      console.error("[ficha] envelope da assinatura:", error?.message)
      return { erro: "Não foi possível preparar a assinatura. Tente de novo." }
    }
    envelope = data
  }
  const codigo = gerarCodigoAssinatura()
  const { error } = await db
    .from("documento_assinaturas")
    .update({
      codigo_hash: hashCodigo(codigo, String(envelope.token)),
      codigo_expira_em: new Date(Date.now() + VALIDADE_CODIGO_MIN * 60_000).toISOString(),
      codigo_tentativas: 0,
      email: s.email,
      hash_documento: hash,
    })
    .eq("id", envelope.id)
  if (error) return { erro: "Não foi possível gerar o código. Tente de novo." }
  const enviado = await enviarEmail({
    processo: "filiados.ficha_assinatura_codigo",
    email: s.email!,
    nome: s.nome,
    assunto: "Código para assinar a ficha de filiação",
    html:
      tituloEmail("Seu código de assinatura") +
      paragrafo("Digite o código abaixo na página da sua ficha de filiação para assinar:") +
      caixaCodigo(codigo) +
      textoSuave(`O código vale por ${VALIDADE_CODIGO_MIN} minutos. Se não foi você que pediu, ignore este e-mail.`),
  })
  if (!enviado) {
    // Sem isto, a espera de um minuto contaria um e-mail que não saiu.
    await db.from("documento_assinaturas").update({ codigo_hash: null, codigo_expira_em: null }).eq("id", envelope.id)
    return { erro: "O e-mail com o código não saiu. Tente de novo em instantes ou assine no gov.br." }
  }
  await evento(String(envelope.id), "codigo_enviado", null, ctx)
  return { destino: mascararEmailAssinatura(s.email) }
}

// ── Assinar ──────────────────────────────────────────────────────────────────

export async function assinarFichaPeloConfluir(
  token: string,
  entrada: { codigo: string; nome: string; aceiteConteudo: boolean; aceiteEletronico: boolean },
  ctx: Ctx
): Promise<{ erro?: string }> {
  if (!entrada.aceiteConteudo) return { erro: "Confirme que leu a ficha e quer se filiar." }
  if (!entrada.aceiteEletronico) return { erro: "Confirme que aceita assinar eletronicamente." }
  const nome = entrada.nome.trim().replace(/\s+/g, " ")
  if (nome.split(" ").length < 2) return { erro: "Digite o seu nome completo." }

  const r = await conferirFicha(token)
  if ("erro" in r) return r
  const { s, termos } = r
  const emp = await tenantAtual()
  const db = await createAdminClient()
  const hash = hashDaFicha(conteudoDaFicha(s, termos))

  const envelope = await envelopePendente(s.id)
  if (!envelope?.codigo_hash) return { erro: "Peça o código de assinatura primeiro." }
  const usadas = Number(envelope.codigo_tentativas ?? 0)
  if (usadas >= MAX_TENTATIVAS_CODIGO) return { erro: "Muitas tentativas. Peça um novo código." }
  if (!envelope.codigo_expira_em || Date.parse(String(envelope.codigo_expira_em)) < Date.now()) {
    return { erro: "O código expirou. Peça um novo." }
  }
  // A tentativa é contada antes de conferir, e só por quem leu este número:
  // duas ao mesmo tempo não valem por uma.
  const { data: contou } = await db
    .from("documento_assinaturas")
    .update({ codigo_tentativas: usadas + 1 })
    .eq("id", envelope.id)
    .eq("codigo_tentativas", usadas)
    .select("id")
  if (!contou?.length) return { erro: "Outra tentativa estava em andamento. Tente de novo." }
  const codigo = entrada.codigo.replace(/\D/g, "")
  if (codigo.length !== 6 || !conferirCodigo(codigo, String(envelope.token), String(envelope.codigo_hash))) {
    await evento(String(envelope.id), "codigo_invalido", null, ctx)
    return { erro: "Código errado." }
  }

  const assinaturaId = String(envelope.id)
  const certificado = String(envelope.certificado)
  const agora = new Date().toISOString()
  const { data: assinado } = await db
    .from("documento_assinaturas")
    .update({
      situacao: "assinado",
      assinado_em: agora,
      codigo_hash: null,
      nome: s.nome,
      nome_declarado: nome,
      email: s.email,
      cpf: (s.cpf ?? "").replace(/\D/g, ""),
      hash_documento: hash,
      ip: ctx.ip,
      user_agent: ctx.userAgent,
      updated_at: agora,
    })
    .eq("id", envelope.id)
    .eq("situacao", "pendente")
    .select("id")
  if (!assinado?.length) return { erro: "A assinatura mudou enquanto você assinava. Recarregue a página." }
  await evento(assinaturaId, "codigo_conferido", null, ctx, agora)
  await evento(assinaturaId, "assinatura", certificado, ctx, agora)

  const desfazer = async () => {
    await db
      .from("documento_assinaturas")
      .update({ situacao: "cancelado", updated_at: new Date().toISOString() })
      .eq("id", assinaturaId)
  }
  const caminho = `assinados/confluir-${s.id}-${certificado}.pdf`
  let protocolo: number
  let pdf: Buffer
  try {
    protocolo = s.protocolo ?? (await proximoProtocolo(db, emp))
    const org = await obterOrganizacao()
    const elemento = createElement(FichaFiliacaoPDF, {
      dados: { ...s, protocolo },
      org: {
        nomeRazao: org?.nomeRazao ?? null,
        nomeFantasia: org?.nomeFantasia ?? null,
        cnpjCpf: org?.cnpjCpf ?? null,
        logoDataUri: await logoDataUri(org?.logoUrl ?? null),
      },
      termos,
      certificacao: await certificacaoDaFicha(s, termos),
    }) as Parameters<typeof renderToBuffer>[0]
    pdf = Buffer.from(await renderToBuffer(elemento))
    const up = await db.storage.from("filiacao").upload(caminho, new Uint8Array(pdf), { contentType: "application/pdf", upsert: true })
    if (up.error) throw new Error(mensagemErro(up.error))
  } catch (e) {
    console.error("[ficha] ficha assinada pelo Confluir (PDF):", e)
    await desfazer()
    return { erro: "Não foi possível gerar a ficha assinada. Peça outro código e tente de novo." }
  }

  const validacao: ValidacaoAssinatura = {
    situacao: "valida",
    resumo: `Assinada pelo Confluir em ${formatarMomentoAssinatura(agora)}, com código enviado ao e-mail ${mascararEmailAssinatura(s.email)} — certificado ${certificado}. O código comprova o e-mail, não o CPF.`,
    assinaturas: [],
    cpfEsperado: (s.cpf ?? "").replace(/\D/g, ""),
    // Não há certificado digital com o CPF para comparar.
    cpfConfere: null,
    verificadoEm: agora,
    versao: 1,
    origem: "confluir",
    certificado,
  }
  const { data: gravado, error } = await db
    .from("filiacao_solicitacoes")
    .update({
      documento_assinado_url: caminho,
      situacao: "nao_avaliada",
      protocolo,
      assinatura_validacao: validacao,
      updated_at: agora,
    })
    .eq("id", s.id)
    .eq("emp_proprietaria_id", emp)
    .eq("situacao", "aguardando_assinatura")
    .select("id")
  if (error || !gravado?.length) {
    await db.storage.from("filiacao").remove([caminho]).catch(() => undefined)
    await desfazer()
    return { erro: "A situação da sua ficha mudou enquanto você assinava. Recarregue a página e confira." }
  }
  await registrarEventoFicha(s.id, "ficha_assinada_confluir", `certificado ${certificado}`, ctx.ip, ctx.userAgent)

  depoisDaResposta(() =>
    avisarQuemPode("filiacao_gestao", [], {
      texto: `Nova solicitação de filiação (protocolo ${protocolo}) aguardando avaliação.`,
      link: "/painel/filiados/solicitacoes",
      evento: "pendencia_filiacao",
      fila: "filiacao_solicitacoes",
      assunto: "Solicitação de filiação a avaliar",
    })
  )
  const origem = await origemAtual().catch(() => "")
  await enviarEmail({
    processo: "filiados.ficha_assinada",
    email: s.email!,
    nome: s.nome,
    assunto: "Ficha de filiação assinada",
    html:
      tituloEmail("Ficha de filiação assinada") +
      paragrafo(
        `Sua ficha de filiação foi assinada em ${escaparHtml(formatarMomentoAssinatura(agora))} (horário de Brasília), protocolo ${protocolo}. A entidade agora avalia o seu pedido.`
      ) +
      paragrafo("A ficha assinada, com a página do certificado, vai anexa a este e-mail: guarde-a.") +
      botaoEmail(`${origem}/ficha/${s.token}`, "Ver a minha ficha") +
      caixaAviso(`Certificado da assinatura: ${certificado}. Qualquer pessoa pode conferir em ${origem}/verificar/${certificado}.`),
    anexos: [{ nome: `ficha-filiacao-${protocolo}.pdf`, base64: pdf.toString("base64") }],
  }).catch((e) => console.error("[ficha] e-mail da ficha assinada:", e))
  return {}
}

// ── Certificado no PDF e verificação pública ─────────────────────────────────

/** A assinatura pelo Confluir do conteúdo ATUAL da ficha, ou null. */
export async function certificacaoDaFicha(s: SolicitacaoPublica, termos: TermosDaFicha): Promise<CertificacaoPDF | null> {
  const hash = hashDaFicha(conteudoDaFicha(s, termos))
  const db = await createAdminClient()
  const { data: a } = await db
    .from("documento_assinaturas")
    .select("id, nome, nome_declarado, cpf, email, certificado, situacao, assinado_em, ip, user_agent")
    .eq("documento_tipo", "filiacao")
    .eq("documento_id", s.id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "assinado")
    .eq("hash_documento", hash)
    .order("assinado_em", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!a) return null
  const { data: eventos } = await db
    .from("documento_assinatura_eventos")
    .select("tipo, ip, created_at")
    .eq("assinatura_id", a.id)
    .order("created_at")
  const origem = await origemAtual().catch(() => "")
  const url = a.certificado ? `${origem}/verificar/${a.certificado}` : ""
  return {
    hash,
    concluida: true,
    assinantes: [
      {
        papel: PAPEL,
        nome: texto(a.nome_declarado) ?? texto(a.nome) ?? "—",
        cpf: mascararCpf(texto(a.cpf)),
        email: mascararEmailAssinatura(texto(a.email)),
        certificado: texto(a.certificado) ?? "—",
        situacao: String(a.situacao),
        assinadoEm: a.assinado_em ? formatarMomentoAssinatura(String(a.assinado_em)) : null,
        ip: texto(a.ip),
        navegador: texto(a.user_agent),
        url,
        qr: url ? await QRCode.toDataURL(url, { margin: 0, width: 200, errorCorrectionLevel: "M" }) : null,
        trilha: (eventos ?? [])
          .filter((e) => e.tipo !== "codigo_invalido")
          .map((e) => ({
            quando: formatarMomentoAssinatura(String(e.created_at)),
            evento: ROTULO_EVENTO[String(e.tipo)] ?? String(e.tipo),
            ip: texto(e.ip),
          })),
      },
    ],
  }
}

/** /verificar/<certificado> para a ficha de filiação. Não mostra o conteúdo. */
export async function verificarCertificadoFicha(certificado: string): Promise<VerificacaoMinuta | null> {
  const c = certificado.trim().toUpperCase()
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c)) return null
  const db = await createAdminClient()
  const { data } = await db
    .from("documento_assinaturas")
    .select("emp_proprietaria_id, documento_id, nome, nome_declarado, cpf, situacao, assinado_em, hash_documento")
    .eq("certificado", c)
    .eq("documento_tipo", "filiacao")
    .maybeSingle()
  if (!data) return null
  const { data: org } = await db
    .from("empresa")
    .select("nome_razao, nome_fantasia")
    .eq("id", String(data.emp_proprietaria_id))
    .maybeSingle()
  // Integridade: só no domínio da própria entidade. A ficha eliminada pela
  // guarda de dados não invalida a assinatura que existiu.
  let conteudoIntegro = data.situacao === "assinado"
  if (String(data.emp_proprietaria_id) === (await tenantAtual()) && data.documento_id) {
    const { data: f } = await db.from("filiacao_solicitacoes").select("token").eq("id", String(data.documento_id)).maybeSingle()
    const s = f ? await obterSolicitacaoPorToken(String(f.token)) : null
    if (s) {
      const termos = await obterTextosDosTermos(s.tlLgpdId, s.tlDescontoId)
      conteudoIntegro = conteudoIntegro && hashDaFicha(conteudoDaFicha(s, termos)) === data.hash_documento
    }
  }
  const situacao = String(data.situacao)
  return {
    certificado: c,
    titulo: "Ficha de filiação",
    entidade: texto(org?.nome_razao) ?? texto(org?.nome_fantasia),
    nome: texto(data.nome_declarado) ?? texto(data.nome),
    papel: PAPEL,
    cpf: mascararCpf(texto(data.cpf)),
    situacao: situacao as VerificacaoMinuta["situacao"],
    assinadoEm: texto(data.assinado_em),
    hash: texto(data.hash_documento),
    conteudoIntegro,
    concluida: situacao === "assinado",
  }
}
