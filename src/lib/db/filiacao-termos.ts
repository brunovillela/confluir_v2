import "server-only"
import { texto } from "@/lib/db/comum"
import {
  filtrosDeAceite,
  MOTIVO_EXCLUSAO_TERMO_ACEITO,
  MOTIVO_TERMO_ACEITO,
  termoFoiAceito,
} from "@/lib/filiacao-termos-aceite"
import { tenantAtual } from "@/lib/tenant"

import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * CRUD dos termos legais de filiação POR TENANT: LGPD (`filiacao_tl_lgpd`) e
 * autorização de desconto (`filiacao_tl_desconto`). Cada tenant tem seus textos;
 * há sempre no máximo UM `em_vigor` por tipo (é o exibido na ficha pública e o
 * gravado no cadastro do filiado que aceitou). O histórico são as versões
 * anteriores. Ver [[confluir-ficha-publica]].
 */

export type TipoTermo = "lgpd" | "desconto"

const TABELA: Record<TipoTermo, string> = {
  lgpd: "filiacao_tl_lgpd",
  desconto: "filiacao_tl_desconto",
}

export const ROTULO_TIPO_TERMO: Record<TipoTermo, string> = {
  lgpd: "Termo de proteção de dados (LGPD)",
  desconto: "Autorização de desconto em folha",
}

/** Código de versão AAAAMMDDHHmm (America/Sao_Paulo). */
function codigoVersao(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(new Date())
    .replace(/\D/g, "")
}

export type TermoVersao = {
  id: string
  texto: string | null
  codigo: string | null
  emVigor: boolean
  created_at: string | null
  /** Só no LGPD: o resumo do que mudou, mostrado no passo de renovação do primeiro acesso. */
  oQueMudou: string | null
}

/**
 * "O que mudou" (filiacao_tl_lgpd.o_que_mudou, migração 20261117223936). Até
 * o banco ter a coluna, ler e gravar seguem sem ela, como antes. A leitura
 * lembra a falta por 5 minutos; a gravação tenta SEMPRE com a coluna e, se
 * ela faltar, salva o termo sem o resumo e avisa quem publicou.
 */
const LEMBRAR_SEM_COLUNA_MS = 5 * 60_000
let semOQueMudouAte = 0
const leOQueMudou = (tipo: TipoTermo) => tipo === "lgpd" && Date.now() >= semOQueMudouAte
/** Aviso a quem publicou quando o resumo não coube no banco. */
// Falta aplicar a migração com a coluna do resumo "O que mudou".
export const AVISO_SEM_O_QUE_MUDOU =
  "O termo foi salvo, mas o resumo \"O que mudou\" não: esse campo ainda não está ativado nesta instalação. Avise o suporte do Confluir."
function colunaOQueMudouAusente(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === "42703" || error.code === "PGRST204" || (mensagemErro(error)).includes("o_que_mudou"))
}

export async function listarTermos(tipo: TipoTermo): Promise<TermoVersao[]> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const ler = (comOQueMudou: boolean) =>
    admin
      .from(TABELA[tipo])
      .select(comOQueMudou ? "id, texto, codigo, em_vigor, created_at, o_que_mudou" : "id, texto, codigo, em_vigor, created_at")
      .eq("emp_proprietaria_id", empId)
      .order("em_vigor", { ascending: false })
      .order("created_at", { ascending: false, nullsFirst: false })
  // A decisão fica numa const: outra requisição pode mudar a memória durante o await.
  const comColuna = leOQueMudou(tipo)
  let { data, error } = await ler(comColuna)
  if (error && comColuna && colunaOQueMudouAusente(error)) {
    semOQueMudouAte = Date.now() + LEMBRAR_SEM_COLUNA_MS
    ;({ data, error } = await ler(false))
  }
  if (error) throw new Error(`Falha ao listar termos: ${mensagemErro(error)}`)
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((t) => ({
    id: String(t.id),
    texto: texto(t.texto),
    codigo: texto(t.codigo),
    emVigor: t.em_vigor === true,
    created_at: texto(t.created_at),
    oQueMudou: texto(t.o_que_mudou),
  }))
}

/** O resumo do que mudou, limpo: em branco vira null; até 1.000 caracteres. */
function limparOQueMudou(v: string | null | undefined): string | null {
  return (v ?? "").trim().slice(0, 1000) || null
}

/** Nova versão do termo — passa a ser a vigente (desmarca as demais do tipo). */
export async function criarTermo(
  tipo: TipoTermo,
  textoNovo: string,
  oQueMudou?: string | null
): Promise<{ erro?: string; id?: string; aviso?: string }> {
  const t = textoNovo.trim()
  if (t.length < 10) return { erro: "Escreva o texto do termo." }
  const empId = await tenantAtual()
  const admin = await createAdminClient()

  // Nasce fora de vigor; a troca da vigente é uma transação só (itens 29/30).
  const linha: Record<string, unknown> = { texto: t, codigo: codigoVersao(), em_vigor: false, emp_proprietaria_id: empId }
  const resumo = limparOQueMudou(oQueMudou)
  const inserir = (comResumo: boolean) =>
    admin
      .from(TABELA[tipo])
      .insert(comResumo ? { ...linha, o_que_mudou: resumo } : linha)
      .select("id")
      .single()
  const comResumo = tipo === "lgpd" && resumo !== null
  let { data, error } = await inserir(comResumo)
  let aviso: string | undefined
  if (error && comResumo && colunaOQueMudouAusente(error)) {
    ;({ data, error } = await inserir(false))
    aviso = AVISO_SEM_O_QUE_MUDOU
  }
  if (error || !data) {
    return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  }
  const vigente = await tornarVigente(tipo, String(data.id))
  if (vigente.erro) {
    // Sem virar vigente, a versão nova não serve: sai, e a anterior segue valendo.
    await admin.from(TABELA[tipo]).delete().eq("id", data.id).eq("emp_proprietaria_id", empId)
    return { erro: `${vigente.erro} A versão anterior continua valendo.` }
  }
  return { id: String(data.id), ...(aviso ? { aviso } : {}) }
}

/** A versão já foi aceita por alguém? Ver lib/filiacao-termos-aceite.ts. */
export async function versaoAceita(tipo: TipoTermo, id: string): Promise<boolean> {
  const admin = await createAdminClient()
  return termoFoiAceito(
    filtrosDeAceite(tipo, id, await tenantAtual()),
    async ({ tabela, iguais }) => {
      let consulta = admin.from(tabela).select("id").limit(1)
      for (const [coluna, valor] of Object.entries(iguais)) {
        consulta = consulta.eq(coluna, valor)
      }
      const { data, error } = await consulta
      if (error) throw new Error(mensagemErro(error))
      return (data ?? []).length > 0
    }
  )
}

/** Corrige o texto de uma versão que ninguém aceitou; aceita, não se altera. */
export async function atualizarTermo(
  tipo: TipoTermo,
  id: string,
  textoNovo: string,
  oQueMudou?: string | null
): Promise<{ erro?: string; aviso?: string }> {
  const t = textoNovo.trim()
  if (t.length < 10) return { erro: "Escreva o texto do termo." }
  if (await versaoAceita(tipo, id)) return { erro: MOTIVO_TERMO_ACEITO }
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  // O resumo só muda quando o formulário o manda (undefined = não mexe).
  const comResumo = tipo === "lgpd" && oQueMudou !== undefined
  const atualizar = (resumo: boolean) =>
    admin
      .from(TABELA[tipo])
      .update(
        (resumo ? { texto: t, o_que_mudou: limparOQueMudou(oQueMudou) } : { texto: t }) as Record<string, unknown>,
        { count: "exact" }
      )
      .eq("id", id)
      .eq("emp_proprietaria_id", empId)
  let { error, count } = await atualizar(comResumo)
  let aviso: string | undefined
  if (error && comResumo && colunaOQueMudouAusente(error)) {
    ;({ error, count } = await atualizar(false))
    // Só avisa se havia o que guardar (o campo em branco não perde nada).
    if (limparOQueMudou(oQueMudou)) aviso = AVISO_SEM_O_QUE_MUDOU
  }
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Termo não encontrado." }
  return aviso ? { aviso } : {}
}

/** Marca uma versão como vigente (desmarca as demais do tipo). */
export async function definirVigente(
  tipo: TipoTermo,
  id: string
): Promise<{ erro?: string }> {
  return tornarVigente(tipo, id)
}

/**
 * Desmarca a vigente e marca a nova numa transação (RPC
 * filiacao_termo_tornar_vigente, migração 20261201192455): nunca fica sem
 * termo vigente nem com dois.
 */
async function tornarVigente(tipo: TipoTermo, id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin.rpc("filiacao_termo_tornar_vigente", {
    p_emp: await tenantAtual(),
    p_tipo: tipo,
    p_id: id,
  })
  if (error) return { erro: `Não foi possível tornar a versão vigente: ${mensagemErro(error)}.` }
  if (data !== true) return { erro: "Termo não encontrado." }
  return {}
}

export type TermoAceito = { codigo: string | null; texto: string | null }

/**
 * Resolve os termos que o filiado ACEITOU (por id gravado em
 * `filiacoes.tl_lgpd_id`/`tl_desconto_id`) — versão + texto, para exibir no
 * perfil. Retorna null quando não há id (aceite legado sem versão).
 */
export async function obterTermosAceitos(
  lgpdId: string | null | undefined,
  descontoId: string | null | undefined
): Promise<{ lgpd: TermoAceito | null; desconto: TermoAceito | null }> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const buscar = async (
    tabela: string,
    id: string | null | undefined
  ): Promise<TermoAceito | null> => {
    if (!id) return null
    const { data } = await admin
      .from(tabela)
      .select("codigo, texto")
      .eq("id", id)
      .eq("emp_proprietaria_id", empId)
      .maybeSingle()
    return data ? { codigo: texto(data.codigo), texto: texto(data.texto) } : null
  }
  const [lgpd, desconto] = await Promise.all([
    buscar("filiacao_tl_lgpd", lgpdId),
    buscar("filiacao_tl_desconto", descontoId),
  ])
  return { lgpd, desconto }
}

/**
 * Exclui uma versão que ninguém aceitou. A consulta vem antes do delete porque
 * `filiacao_tl_aceites` não tem chave estrangeira para a versão: sem ela, o
 * aceite registrado só ali ficaria apontando para um texto apagado.
 */
export async function excluirTermo(
  tipo: TipoTermo,
  id: string
): Promise<{ erro?: string }> {
  if (await versaoAceita(tipo, id)) return { erro: MOTIVO_EXCLUSAO_TERMO_ACEITO }
  const admin = await createAdminClient()
  // A vigente não sai: sem ela, a ficha online não tem o que mostrar (item 29).
  const { data: atual } = await admin
    .from(TABELA[tipo])
    .select("em_vigor")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (atual?.em_vigor === true) {
    return { erro: "Esta é a versão vigente. Torne outra versão vigente (ou publique uma nova) antes de excluí-la." }
  }
  const { error, count } = await admin
    .from(TABELA[tipo])
    .delete({ count: "exact" })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) {
    // FK de solicitações/filiações: um aceite gravado depois da consulta acima.
    if (error.code === "23503") return { erro: MOTIVO_EXCLUSAO_TERMO_ACEITO }
    return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  }
  if (count === 0) return { erro: "Termo não encontrado." }
  return {}
}
