import "server-only"

import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { cpfConfiavel, formatarCpf, limparCpf } from "@/lib/cpf"
import { formatarMomentoAssinatura, hashTexto, mascararEmailAssinatura } from "@/lib/db/assinatura-comum"
import { avisar, avisarQuemPode, depoisDaResposta, usuariosComPermissao } from "@/lib/db/avisos"
import { esquemaAusente, hojeSP, texto } from "@/lib/db/comum"
import { somarDias } from "@/lib/db/ferias"
import { nomesDeEmpresas } from "@/lib/db/fontes"
import { criarProcesso, nomesDeUsuarios, paginar, termoBusca, todas, type PaginaJuridico, type ResultadoPagina } from "@/lib/db/juridico"
import { logoDataUri } from "@/lib/db/oficios-assinatura"
import { listarSedes, nomeEntidade, obterOrganizacao, urlLogo } from "@/lib/db/organizacao"
import { anotarNoProntuarioEmLote } from "@/lib/db/prontuario"
import { enviarEmail } from "@/lib/email"
import { botaoEmail, escaparHtml, linkReserva, paragrafo, textoSuave, tituloEmail } from "@/lib/email-layout"
import { mensagemErro } from "@/lib/erro-amigavel"
import { formatarCnpjCpf, formatarData, formatarTelefone } from "@/lib/formato"
import {
  DIAS_LINK_AUTORIZACAO,
  MAX_TENTATIVAS_CPF,
  primeiroNome,
  rotuloDesfecho,
  textoAutorizacao,
  type Desfecho,
  type SituacaoEncaminhamento,
  type TipoPessoa,
} from "@/lib/juridico-encaminhamento"
import { CartaEncaminhamentoPDF, TermoAutorizacaoPDF, type OrgCarta } from "@/lib/pdf/carta-encaminhamento"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { origemAtual } from "@/lib/tenant-url"

/**
 * ENCAMINHAMENTOS A ESCRITÓRIOS DE ADVOCACIA.
 *
 * O caminho: cadastro → autorização da pessoa (pelo link, com o CPF, ou termo
 * em papel) → envio da carta → retornos → desfecho. O banco recusa enviar sem
 * autorização. Ela vale para o texto exato que a pessoa leu: mudou o
 * escritório, o assunto ou o relato, precisa autorizar de novo.
 *
 * Nada sai sozinho para o trabalhador nem para o escritório: todo envio é um
 * clique da equipe. Avisos à equipe não levam nome nem assunto.
 */

const TABELA = "juridico_encaminhamentos"
const BUCKET = "juridico"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const AVISO_SQL = "Os encaminhamentos ainda não estão ativados nesta instalação. Avise o suporte do Confluir."
const MUDOU = "O encaminhamento mudou enquanto você estava na tela. Recarregue a página."

const erroBanco = (e: { code?: string; message: string }) => (esquemaAusente(e) ? AVISO_SQL : mensagemErro(e))

const COLUNAS =
  "id, pessoa_tipo, filiado_id, pessoa_nome, pessoa_cpf, pessoa_email, pessoa_telefone, parentesco, escritorio_id, " +
  "empregador_id, area, assunto, relato, situacao, desfecho, desfecho_obs, encerrado_em, encaminhado_em, " +
  "cobrar_retorno_em, carta_caminho, responsavel_id, registrado_por, atendimento_id, processo_id, autorizacao_token, " +
  "autorizacao_expira_em, autorizacao_tentativas, autorizacao_texto, autorizado_em, autorizacao_forma, " +
  "autorizacao_documento, autorizacao_recusada_em, created_at"

type Linha = {
  id: string
  pessoa_tipo: TipoPessoa
  filiado_id: string | null
  pessoa_nome: string | null
  pessoa_cpf: string | null
  pessoa_email: string | null
  pessoa_telefone: string | null
  parentesco: string | null
  escritorio_id: string | null
  empregador_id: string | null
  area: string | null
  assunto: string
  relato: string | null
  situacao: SituacaoEncaminhamento
  desfecho: string | null
  desfecho_obs: string | null
  encerrado_em: string | null
  encaminhado_em: string | null
  cobrar_retorno_em: string | null
  carta_caminho: string | null
  responsavel_id: string | null
  registrado_por: string | null
  atendimento_id: string | null
  processo_id: string | null
  autorizacao_token: string | null
  autorizacao_expira_em: string | null
  autorizacao_tentativas: number
  autorizacao_texto: string | null
  autorizado_em: string | null
  autorizacao_forma: "link" | "presencial" | null
  autorizacao_documento: string | null
  autorizacao_recusada_em: string | null
  created_at: string
}

export type Encaminhamento = Linha & {
  /** Quem é encaminhado: o filiado, o dependente ou o não filiado. */
  nome: string
  cpf: string | null
  email: string | null
  telefone: string | null
  /** O filiado (ou o titular do dependente). */
  filiadoNome: string | null
  escritorio: string | null
  empregador: string | null
  responsavel: string | null
}

async function enriquecer(linhas: Linha[]): Promise<Encaminhamento[]> {
  const admin = await createAdminClient()
  const filiadoIds = [...new Set(linhas.map((l) => l.filiado_id).filter((v): v is string => !!v))]
  const [filiados, empresas, usuarios] = await Promise.all([
    filiadoIds.length
      ? admin
          .from("filiacoes")
          .select("id, nome_completo, cpf, email_pessoal, telefone_1, telefone_2")
          .eq("emp_proprietaria_id", await tenantAtual())
          .in("id", filiadoIds)
          .then((r) => r.data ?? [])
      : [],
    nomesDeEmpresas([...new Set(linhas.flatMap((l) => [l.escritorio_id, l.empregador_id]).filter((v): v is string => !!v))]),
    nomesDeUsuarios(linhas.map((l) => l.responsavel_id).filter((v): v is string => !!v)),
  ])
  const porId = new Map(filiados.map((f) => [String(f.id), f]))
  return linhas.map((l) => {
    const f = l.filiado_id ? porId.get(l.filiado_id) : undefined
    const proprio = l.pessoa_tipo === "filiado" ? f : undefined
    return {
      ...l,
      nome: (proprio ? texto(proprio.nome_completo) : l.pessoa_nome) ?? "(sem nome)",
      cpf: cpfConfiavel(proprio ? texto(proprio.cpf) : l.pessoa_cpf),
      email: l.pessoa_email ?? texto(proprio?.email_pessoal),
      telefone: l.pessoa_telefone ?? texto(proprio?.telefone_1) ?? texto(proprio?.telefone_2),
      filiadoNome: texto(f?.nome_completo),
      escritorio: l.escritorio_id ? (empresas.get(l.escritorio_id) ?? null) : null,
      empregador: l.empregador_id ? (empresas.get(l.empregador_id) ?? null) : null,
      responsavel: l.responsavel_id ? (usuarios.get(l.responsavel_id) ?? null) : null,
    }
  })
}

// ── Leitura ──────────────────────────────────────────────────────────────────

export type FiltrosEncaminhamento = {
  busca?: string
  situacao?: string
  escritorioId?: string
  empregadorId?: string
  filiadoId?: string
}

const uuidOuNulo = (v: string | undefined) => (v && UUID.test(v) ? v : null)

async function ler(f: FiltrosEncaminhamento, limite: number, deslocamento: number): Promise<{ linhas: Encaminhamento[]; total: number; disponivel: boolean }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin.rpc("juridico_encaminhamentos_pagina", {
    p_emp: emp,
    p_hoje: hojeSP(),
    p_busca: termoBusca(f.busca),
    p_situacao: f.situacao || null,
    p_escritorio: uuidOuNulo(f.escritorioId),
    p_empregador: uuidOuNulo(f.empregadorId),
    p_filiado: uuidOuNulo(f.filiadoId),
    p_limite: limite,
    p_deslocamento: deslocamento,
  })
  if (error) {
    if (esquemaAusente(error)) return { linhas: [], total: 0, disponivel: false }
    throw new Error(`Falha ao listar encaminhamentos: ${mensagemErro(error)}`)
  }
  const ids = (data ?? []) as { id: string; total: number }[]
  if (ids.length === 0) return { linhas: [], total: 0, disponivel: true }
  const { data: linhas, error: erroLinhas } = await admin
    .from(TABELA)
    .select(COLUNAS)
    .eq("emp_proprietaria_id", emp)
    .in("id", ids.map((i) => i.id))
  if (erroLinhas) throw new Error(`Falha ao listar encaminhamentos: ${mensagemErro(erroLinhas)}`)
  const porId = new Map(((linhas ?? []) as unknown as Linha[]).map((l) => [l.id, l]))
  const ordenadas = ids.map((i) => porId.get(i.id)).filter((l): l is Linha => Boolean(l))
  return { linhas: await enriquecer(ordenadas), total: Number(ids[0].total), disponivel: true }
}

export function listarEncaminhamentos(filtros: FiltrosEncaminhamento, pagina: PaginaJuridico): Promise<ResultadoPagina<Encaminhamento>> {
  return paginar((limite, de) => ler(filtros, limite, de), pagina)
}

export function listarEncaminhamentosParaExportar(filtros: FiltrosEncaminhamento): Promise<Encaminhamento[]> {
  return todas((limite, de) => ler(filtros, limite, de))
}

export type ResumoEncaminhamentos = {
  total: number
  sem_autorizacao: number
  a_enviar: number
  em_curso: number
  sem_retorno: number
  por_escritorio: { id: string; nome: string | null; total: number; abertos: number; favoraveis: number; concluidos: number }[]
  por_empregador: { id: string; nome: string | null; total: number }[]
}

/** Números da área; null = ainda não ativada nesta instalação (ou falhou: a lista segue de pé). */
export async function resumoEncaminhamentos(): Promise<ResumoEncaminhamentos | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin.rpc("juridico_encaminhamentos_resumo", { p_emp: await tenantAtual(), p_hoje: hojeSP() })
  if (error) {
    if (!esquemaAusente(error)) console.error("[juridico] resumo dos encaminhamentos:", error)
    return null
  }
  return data as ResumoEncaminhamentos
}

export async function obterEncaminhamento(id: string): Promise<Encaminhamento | null> {
  if (!UUID.test(id)) return null
  const admin = await createAdminClient()
  const { data, error } = await admin.from(TABELA).select(COLUNAS).eq("id", id).eq("emp_proprietaria_id", await tenantAtual()).maybeSingle()
  if (error && !esquemaAusente(error)) throw new Error(`Falha ao carregar o encaminhamento: ${mensagemErro(error)}`)
  return data ? (await enriquecer([data as unknown as Linha]))[0] : null
}

export type EventoEncaminhamento = { id: string; tipo: "sistema" | "anotacao" | "retorno"; texto: string; autor: string | null; created_at: string }

export async function historicoDoEncaminhamento(id: string): Promise<EventoEncaminhamento[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("juridico_encaminhamento_eventos")
    .select("id, tipo, texto, registrado_por, created_at")
    .eq("encaminhamento_id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("created_at", { ascending: false })
    .limit(300)
  if (error) throw new Error(`Falha ao carregar o histórico: ${mensagemErro(error)}`)
  const nomes = await nomesDeUsuarios((data ?? []).map((e) => e.registrado_por).filter((v): v is string => !!v))
  return (data ?? []).map((e) => ({
    id: String(e.id),
    tipo: e.tipo,
    texto: String(e.texto),
    autor: e.registrado_por ? (nomes.get(String(e.registrado_por)) ?? null) : null,
    created_at: String(e.created_at),
  }))
}

/** Encaminhamento já aberto a partir de uma solicitação do portal. */
export async function encaminhamentoDoAtendimento(atendimentoId: string): Promise<string | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from(TABELA)
    .select("id")
    .eq("atendimento_id", atendimentoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  return data ? String(data.id) : null
}

export async function urlArquivoEncaminhamento(caminho: string | null): Promise<string | null> {
  if (!caminho?.startsWith("encaminhamentos/")) return null
  const admin = await createAdminClient()
  const { data } = await admin.storage.from(BUCKET).createSignedUrl(caminho, 3600)
  return data?.signedUrl ?? null
}

// ── Gravação ─────────────────────────────────────────────────────────────────

async function anotar(id: string, tipo: "sistema" | "anotacao" | "retorno", textoEvento: string, usuarioId: string | null): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("juridico_encaminhamento_eventos")
    .insert({ emp_proprietaria_id: await tenantAtual(), encaminhamento_id: id, tipo, texto: textoEvento, registrado_por: usuarioId })
  if (error) console.error("[juridico] histórico do encaminhamento:", error)
  return error ? { erro: erroBanco(error) } : {}
}

/** Muda a linha só se ela ainda estiver como a tela mostrou. */
async function mudar(id: string, de: SituacaoEncaminhamento[], campos: Record<string, unknown>, autorizado?: boolean): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  let q = admin
    .from(TABELA)
    .update({ ...campos, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("situacao", de)
  if (autorizado === true) q = q.not("autorizado_em", "is", null)
  if (autorizado === false) q = q.is("autorizado_em", null)
  const { data, error } = await q.select("id")
  if (error) return { erro: erroBanco(error) }
  return data?.length ? {} : { erro: MUDOU }
}

export type DadosEncaminhamento = {
  pessoa_tipo: TipoPessoa
  filiado_id: string | null
  pessoa_nome: string | null
  pessoa_cpf: string | null
  pessoa_email: string | null
  pessoa_telefone: string | null
  parentesco: string | null
  escritorio_id: string | null
  empregador_id: string | null
  area: string | null
  assunto: string
  relato: string | null
  responsavel_id: string | null
}

/** Os ids vêm do formulário: confere se são mesmo desta entidade. */
async function conferirVinculos(d: DadosEncaminhamento): Promise<string | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const empresas = [...new Set([d.escritorio_id, d.empregador_id].filter((v): v is string => !!v))]
  const [f, e, u] = await Promise.all([
    d.filiado_id ? admin.from("filiacoes").select("id").eq("id", d.filiado_id).eq("emp_proprietaria_id", emp).maybeSingle() : null,
    empresas.length ? admin.from("empresa").select("id").eq("emp_proprietaria_id", emp).in("id", empresas) : null,
    d.responsavel_id ? admin.from("usuarios").select("id").eq("id", d.responsavel_id).eq("emp_proprietaria_id", emp).maybeSingle() : null,
  ])
  if (f && !f.data) return "Filiado não encontrado. Escolha de novo."
  if (e && (e.data?.length ?? 0) !== empresas.length) return "Escritório ou empregador não encontrado. Escolha de novo."
  if (u && !u.data) return "Responsável não encontrado. Escolha de novo."
  return null
}

export async function criarEncaminhamento(d: DadosEncaminhamento, atendimentoId: string | null, usuarioId: string): Promise<{ id?: string; erro?: string }> {
  const invalido = await conferirVinculos(d)
  if (invalido) return { erro: invalido }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from(TABELA)
    .insert({ ...d, atendimento_id: atendimentoId, emp_proprietaria_id: await tenantAtual(), registrado_por: usuarioId })
    .select("id")
    .single()
  if (error) return { erro: erroBanco(error) }
  const id = String(data.id)
  await anotar(id, "sistema", atendimentoId ? "Encaminhamento aberto a partir de uma solicitação do portal." : "Encaminhamento aberto.", usuarioId)
  return { id }
}

const LIMPAR_AUTORIZACAO = {
  autorizacao_token: null,
  autorizacao_expira_em: null,
  autorizacao_tentativas: 0,
  autorizacao_texto: null,
  autorizado_em: null,
  autorizacao_forma: null,
  autorizacao_documento: null,
  autorizacao_registrada_por: null,
  autorizacao_recusada_em: null,
}

/** O termo digitalizado de uma autorização que caiu: nada foi enviado com ela, então o arquivo sai. */
async function apagarTermo(e: Encaminhamento): Promise<void> {
  if (!e.autorizacao_documento) return
  const { error } = await (await createAdminClient()).storage.from(BUCKET).remove([e.autorizacao_documento])
  if (error) console.error("[juridico] termo não saiu do armazenamento:", error.message)
}

/** Só antes do envio: depois, o que foi ao escritório não muda mais. */
export async function atualizarEncaminhamento(id: string, d: DadosEncaminhamento, usuarioId: string): Promise<{ erro?: string; perdeuAutorizacao?: boolean; linkCaiu?: boolean }> {
  const antes = await obterEncaminhamento(id)
  if (!antes) return { erro: "Encaminhamento não encontrado." }
  if (antes.situacao !== "aberto") return { erro: "Este encaminhamento já foi enviado e não pode mais ser alterado. Registre a novidade no histórico." }
  const invalido = await conferirVinculos(d)
  if (invalido) return { erro: invalido }
  const [depois] = await enriquecer([{ ...antes, ...d }])
  const entidade = await nomeEntidade()
  const mudouTexto = textoDe(antes, entidade) !== textoDe(depois, entidade) || antes.cpf !== depois.cpf
  // O link aberto também cai: a pessoa leria um texto que já não é este.
  const { erro } = await mudar(id, ["aberto"], { ...d, ...(mudouTexto ? LIMPAR_AUTORIZACAO : {}) })
  if (erro) return { erro }
  if (mudouTexto) await apagarTermo(antes)
  const perdeu = mudouTexto && antes.autorizado_em !== null
  const linkCaiu = mudouTexto && !perdeu && antes.autorizacao_token !== null && !antes.autorizacao_recusada_em
  await anotar(id, "sistema", `Dados alterados.${perdeu ? " A autorização anterior deixou de valer." : linkCaiu ? " O link de autorização deixou de valer." : ""}`, usuarioId)
  return { perdeuAutorizacao: perdeu, linkCaiu }
}

export async function excluirEncaminhamento(id: string): Promise<{ erro?: string }> {
  const e = await obterEncaminhamento(id)
  if (!e) return { erro: "Encaminhamento não encontrado." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from(TABELA)
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("situacao", ["aberto", "cancelado"])
    .is("encaminhado_em", null)
    .select("id")
  if (error) return { erro: erroBanco(error) }
  if (!data?.length) return { erro: "Este encaminhamento já foi enviado ao escritório. Cancele em vez de excluir, para o histórico ficar." }
  await apagarTermo(e)
  return {}
}

/**
 * LGPD: na anonimização do filiado, o que nunca foi enviado é apagado. O que já
 * foi ao escritório fica (defesa de direitos, prazo da RT17), sem o contato
 * informado aqui e sem link aberto. O de dependente é de outra pessoa: não muda.
 */
export async function limparEncaminhamentosDoFiliado(filiadoIds: string[]): Promise<{ erro?: string }> {
  if (!filiadoIds.length) return {}
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from(TABELA)
    .delete()
    .eq("emp_proprietaria_id", emp)
    .eq("pessoa_tipo", "filiado")
    .in("filiado_id", filiadoIds)
    .is("encaminhado_em", null)
    .select("autorizacao_documento")
  if (error) return { erro: erroBanco(error) }
  const termos = (data ?? []).map((l) => l.autorizacao_documento).filter((v): v is string => !!v)
  if (termos.length) {
    const { error: e } = await admin.storage.from(BUCKET).remove(termos)
    if (e) return { erro: `Termos de autorização: ${mensagemErro(e)}` }
  }
  const { error: erroContato } = await admin
    .from(TABELA)
    .update({ pessoa_email: null, pessoa_telefone: null, autorizacao_token: null })
    .eq("emp_proprietaria_id", emp)
    .eq("pessoa_tipo", "filiado")
    .in("filiado_id", filiadoIds)
  return erroContato ? { erro: erroBanco(erroContato) } : {}
}

// ── Autorização da pessoa ────────────────────────────────────────────────────

/** O texto que a pessoa autoriza hoje; null enquanto não há escritório. */
export function textoDe(e: Encaminhamento, entidade: string): string | null {
  if (!e.escritorio) return null
  return textoAutorizacao({
    entidade,
    pessoa: e.nome,
    tipo: e.pessoa_tipo,
    titular: e.pessoa_tipo === "dependente" ? e.filiadoNome : null,
    parentesco: e.parentesco,
    escritorio: e.escritorio,
    empregador: e.empregador,
    area: e.area,
    assunto: e.assunto,
    relato: e.relato,
  })
}

/** Link de 7 dias para a própria pessoa autorizar; o anterior deixa de valer. */
export async function gerarLinkAutorizacao(id: string, enviarPara: string | null, usuarioId: string): Promise<{ link?: string; erro?: string }> {
  const e = await obterEncaminhamento(id)
  if (!e) return { erro: "Encaminhamento não encontrado." }
  if (e.autorizado_em) return { erro: "A pessoa já autorizou." }
  if (!e.escritorio) return { erro: "Escolha o escritório antes: a autorização diz a quem os dados vão." }
  if (!e.cpf) return { erro: "Informe um CPF válido: é com ele que a pessoa confirma quem é. Sem CPF, use o termo em papel." }
  if (enviarPara !== null && !EMAIL.test(enviarPara)) return { erro: "Informe um e-mail válido." }

  const token = crypto.randomUUID()
  const { erro } = await mudar(
    id,
    ["aberto"],
    {
      autorizacao_token: token,
      autorizacao_expira_em: new Date(Date.now() + DIAS_LINK_AUTORIZACAO * 86_400_000).toISOString(),
      autorizacao_tentativas: 0,
      autorizacao_recusada_em: null,
    },
    false
  )
  if (erro) return { erro }
  const link = `${await origemAtual()}/autorizar/${token}`

  if (enviarPara) {
    const entidade = await nomeEntidade()
    const ok = await enviarEmail({
      processo: "juridico.encaminhamento_autorizacao",
      email: enviarPara,
      nome: e.nome,
      assunto: "{ENTIDADE}: precisamos da sua autorização",
      html:
        tituloEmail("Autorização para encaminhar seu caso") +
        paragrafo(`Olá, ${escaparHtml(primeiroNome(e.nome))}.`) +
        paragrafo(`${escaparHtml(entidade)} quer encaminhar seu caso a um escritório de advocacia e precisa da sua autorização para passar seus dados a ele.`) +
        paragrafo("Abra a página, confirme seu CPF e leia o que será enviado antes de decidir.") +
        botaoEmail(link, "Ler e decidir") +
        linkReserva(link) +
        textoSuave(`O link vale por ${DIAS_LINK_AUTORIZACAO} dias. Se você não falou com ${escaparHtml(entidade)} sobre isso, ignore esta mensagem.`),
    })
    if (!ok) return { link, erro: "O link foi criado, mas o e-mail não saiu. Copie o link e mande por outro meio." }
  }
  await anotar(id, "sistema", enviarPara ? `Link de autorização enviado por e-mail a ${mascararEmailAssinatura(enviarPara)}.` : "Link de autorização gerado para enviar à pessoa.", usuarioId)
  return { link }
}

/** Termo em papel, assinado e digitalizado. `textoLido` = resumo do texto que estava na tela. */
export async function registrarTermoPresencial(id: string, arquivo: File, textoLido: string, usuarioId: string): Promise<{ erro?: string }> {
  const e = await obterEncaminhamento(id)
  if (!e) return { erro: "Encaminhamento não encontrado." }
  if (e.situacao !== "aberto" || e.autorizado_em) return { erro: MUDOU }
  const t = textoDe(e, await nomeEntidade())
  if (!t) return { erro: "Escolha o escritório antes: a autorização diz a quem os dados vão." }
  if (hashTexto(t) !== textoLido) return { erro: "O encaminhamento mudou depois que você abriu a página. Recarregue, imprima o termo de novo e colha outra assinatura." }
  const admin = await createAdminClient()
  const caminho = `encaminhamentos/${id}/termo-assinado-${crypto.randomUUID()}-${arquivo.name.replace(/[^\w.-]/g, "_").slice(-60)}`
  const { error } = await admin.storage.from(BUCKET).upload(caminho, arquivo, { contentType: arquivo.type, upsert: false })
  if (error) return { erro: `Falha no envio do arquivo: ${mensagemErro(error)}` }
  const { erro } = await mudar(
    id,
    ["aberto"],
    {
      ...LIMPAR_AUTORIZACAO,
      autorizacao_texto: t,
      autorizado_em: new Date().toISOString(),
      autorizacao_forma: "presencial",
      autorizacao_documento: caminho,
      autorizacao_registrada_por: usuarioId,
    },
    false
  )
  if (erro) {
    await admin.storage.from(BUCKET).remove([caminho])
    return { erro }
  }
  await anotar(id, "sistema", "Autorização registrada: termo assinado em papel.", usuarioId)
  return {}
}

// ── Página pública (/autorizar/<token>) ──────────────────────────────────────

export type EstadoLink = "aberto" | "autorizado" | "recusado" | "expirado" | "bloqueado"
export type AutorizacaoPublica = { estado: EstadoLink; entidade: string; primeiroNome: string }

function estadoDoLink(e: Encaminhamento): EstadoLink {
  if (e.autorizado_em) return "autorizado"
  if (e.autorizacao_recusada_em) return "recusado"
  if (e.autorizacao_tentativas >= MAX_TENTATIVAS_CPF) return "bloqueado"
  if (e.situacao !== "aberto" || !e.autorizacao_expira_em || Date.parse(e.autorizacao_expira_em) < Date.now()) return "expirado"
  return "aberto"
}

/** O link só vale no endereço da própria entidade. */
async function porToken(token: string): Promise<Encaminhamento | null> {
  if (!UUID.test(token)) return null
  const admin = await createAdminClient()
  const { data } = await admin.from(TABELA).select(COLUNAS).eq("autorizacao_token", token).eq("emp_proprietaria_id", await tenantAtual()).maybeSingle()
  return data ? (await enriquecer([data as unknown as Linha]))[0] : null
}

export async function autorizacaoPublica(token: string): Promise<AutorizacaoPublica | null> {
  const e = await porToken(token)
  return e ? { estado: estadoDoLink(e), entidade: await nomeEntidade(), primeiroNome: primeiroNome(e.nome) } : null
}

const RECUSA_LINK: Record<Exclude<EstadoLink, "aberto">, string> = {
  autorizado: "Você já autorizou este encaminhamento.",
  recusado: "Você já respondeu que não autoriza. Se mudou de ideia, fale com a entidade.",
  expirado: "Este link não vale mais. Peça outro à entidade.",
  bloqueado: "Este link foi bloqueado depois de várias tentativas com CPF diferente. Peça outro à entidade.",
}

/** Confere o CPF; cada erro conta, e o limite bloqueia o link. */
async function conferirPessoa(token: string, cpf: string): Promise<{ e?: Encaminhamento; erro?: string }> {
  const e = await porToken(token)
  if (!e) return { erro: "Link inválido." }
  const estado = estadoDoLink(e)
  if (estado !== "aberto") return { erro: RECUSA_LINK[estado] }
  if (e.cpf && limparCpf(cpf) === e.cpf) return { e }
  // Conta a partir do valor lido: duas tentativas ao mesmo tempo não passam as duas.
  const admin = await createAdminClient()
  const { data } = await admin
    .from(TABELA)
    .update({ autorizacao_tentativas: e.autorizacao_tentativas + 1 })
    .eq("id", e.id)
    .eq("autorizacao_tentativas", e.autorizacao_tentativas)
    .select("id")
  if (!data?.length) return { erro: "Tente de novo em instantes." }
  const restam = MAX_TENTATIVAS_CPF - e.autorizacao_tentativas - 1
  return {
    erro: restam > 0 ? `O CPF não confere com o deste encaminhamento. ${restam === 1 ? "Resta 1 tentativa." : `Restam ${restam} tentativas.`}` : RECUSA_LINK.bloqueado,
  }
}

/** Depois do CPF certo, o texto por inteiro e o resumo que prende a resposta a ele. */
export async function lerAutorizacao(token: string, cpf: string): Promise<{ texto?: string; hash?: string; erro?: string }> {
  const { e, erro } = await conferirPessoa(token, cpf)
  if (!e) return { erro }
  const t = textoDe(e, await nomeEntidade())
  return t ? { texto: t, hash: hashTexto(t) } : { erro: RECUSA_LINK.expirado }
}

export async function responderAutorizacao(token: string, cpf: string, hash: string, autoriza: boolean): Promise<{ erro?: string }> {
  const { e, erro } = await conferirPessoa(token, cpf)
  if (!e) return { erro }
  const t = textoDe(e, await nomeEntidade())
  if (!t || hashTexto(t) !== hash) return { erro: "Os dados do encaminhamento mudaram. Abra o link de novo e leia o texto atual." }
  const agora = new Date().toISOString()
  // O token na condição: um link novo ou uma edição no meio invalidam esta resposta.
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from(TABELA)
    .update({
      updated_at: agora,
      ...(autoriza ? { autorizado_em: agora, autorizacao_forma: "link", autorizacao_texto: t } : { autorizacao_recusada_em: agora }),
    })
    .eq("id", e.id)
    .eq("autorizacao_token", token)
    .eq("situacao", "aberto")
    .is("autorizado_em", null)
    .is("autorizacao_recusada_em", null)
    .select("id")
  if (error) return { erro: erroBanco(error) }
  if (!data?.length) return { erro: "Este link não vale mais. Peça outro à entidade." }
  await anotar(e.id, "sistema", autoriza ? "A pessoa autorizou pelo link, depois de confirmar o CPF." : "A pessoa não autorizou o encaminhamento.", null)
  depoisDaResposta(() => avisarEquipe(e, autoriza))
  return {}
}

/** Sem nome nem assunto: o aviso sai por e-mail e Telegram. */
async function avisarEquipe(e: Encaminhamento, autorizou: boolean): Promise<void> {
  const aviso = {
    texto: autorizou
      ? "A autorização de um encaminhamento jurídico chegou. Já dá para enviar ao escritório."
      : "Uma pessoa não autorizou o encaminhamento jurídico dela.",
    link: `/painel/juridico/encaminhamentos/${e.id}`,
    evento: "juridico_encaminhamento" as const,
    assunto: "Resposta sobre encaminhamento jurídico",
  }
  const responsavel = e.responsavel_id
    ? (await usuariosComPermissao("juridico_geral", ["juridico_gestao", "juridico_homologacoes"])).filter((u) => u.id === e.responsavel_id)
    : []
  if (responsavel.length) await avisar(responsavel, aviso)
  else await avisarQuemPode("juridico_geral", ["juridico_gestao"], aviso)
}

// ── Carta e envio ────────────────────────────────────────────────────────────

async function orgDaCarta(): Promise<OrgCarta> {
  const [org, sedes, nome] = await Promise.all([
    obterOrganizacao().catch(() => null),
    listarSedes().catch(() => ({ sedes: [] as { cidade: string | null }[] })),
    nomeEntidade(),
  ])
  return {
    nome,
    cnpj: org?.cnpjCpf ? formatarCnpjCpf(org.cnpjCpf) : null,
    cidade: sedes.sedes.find((x) => x.cidade)?.cidade ?? null,
    logoDataUri: await logoDataUri(urlLogo(org?.logomarca ?? null)),
  }
}

async function pdf(elemento: unknown): Promise<Uint8Array> {
  return new Uint8Array(await renderToBuffer(elemento as Parameters<typeof renderToBuffer>[0]))
}

/** A carta: só o que o texto da autorização enumera. */
export async function pdfCarta(e: Encaminhamento): Promise<Uint8Array> {
  const org = await orgDaCarta()
  const dados: [string, string][] = [
    ["Nome", e.nome],
    ...(e.cpf ? [["CPF", formatarCpf(e.cpf)] as [string, string]] : []),
    ...(e.telefone ? [["Telefone", formatarTelefone(e.telefone)] as [string, string]] : []),
    ...(e.email ? [["E-mail", e.email] as [string, string]] : []),
    ...(e.pessoa_tipo === "filiado" ? [["Vínculo", `Filiado(a) a ${org.nome}`] as [string, string]] : []),
    ...(e.pessoa_tipo === "dependente"
      ? [["Vínculo", `Dependente de ${e.filiadoNome ?? "pessoa filiada"} (${e.parentesco})`] as [string, string]]
      : []),
    ...(e.empregador ? [["Empregador", e.empregador] as [string, string]] : []),
    ...(e.area ? [["Área do direito", e.area] as [string, string]] : []),
  ]
  return pdf(
    createElement(CartaEncaminhamentoPDF, {
      org,
      data: hojeSP(),
      escritorio: e.escritorio ?? "(a escolher)",
      pessoa: e.nome,
      dados,
      assunto: e.assunto,
      relato: e.relato,
      autorizacao: e.autorizado_em
        ? `em ${formatarMomentoAssinatura(e.autorizado_em)}, ${e.autorizacao_forma === "link" ? "por link, com confirmação do CPF" : "em termo assinado, guardado pela entidade"}`
        : null,
      responsavel: e.responsavel,
    })
  )
}

export async function pdfTermo(e: Encaminhamento): Promise<Uint8Array | null> {
  const org = await orgDaCarta()
  const t = e.autorizacao_texto ?? textoDe(e, org.nome)
  if (!t) return null
  return pdf(createElement(TermoAutorizacaoPDF, { org, data: hojeSP(), texto: t, pessoa: e.nome, cpf: e.cpf ? formatarCpf(e.cpf) : null, dependente: e.pessoa_tipo === "dependente" }))
}

export async function emailDoEscritorio(id: string | null): Promise<string | null> {
  if (!id) return null
  const admin = await createAdminClient()
  const { data } = await admin.from("empresa").select("email_contato").eq("id", id).eq("emp_proprietaria_id", await tenantAtual()).maybeSingle()
  return texto(data?.email_contato)
}

/**
 * Envia a carta (por e-mail) ou registra que foi entregue por outro meio. A
 * linha é reservada antes do e-mail: dois cliques não mandam duas cartas. Se
 * o e-mail não sai, volta para "pronto para enviar".
 */
export async function encaminhar(
  id: string,
  p: { email: string | null; cobrarEm: string; avisarPessoa: boolean },
  usuarioId: string
): Promise<{ erro?: string; aviso?: string }> {
  const e = await obterEncaminhamento(id)
  if (!e) return { erro: "Encaminhamento não encontrado." }
  if (!e.autorizado_em) return { erro: "A pessoa ainda não autorizou o envio dos dados." }
  if (e.situacao !== "aberto") return { erro: MUDOU }
  if (p.email !== null && !EMAIL.test(p.email)) return { erro: "Informe um e-mail válido do escritório." }
  const entidade = await nomeEntidade()
  // Nome da pessoa, do escritório ou do empregador mudado no cadastro depois da autorização.
  if (textoDe(e, entidade) !== e.autorizacao_texto) {
    const { erro } = await mudar(id, ["aberto"], LIMPAR_AUTORIZACAO, true)
    if (erro) return { erro }
    await apagarTermo(e)
    await anotar(id, "sistema", "Os cadastros mudaram depois da autorização, que deixou de valer.", usuarioId)
    return { erro: "O cadastro da pessoa, do escritório ou do empregador mudou depois da autorização. Peça outra antes de enviar." }
  }

  const carta = await pdfCarta(e)
  const caminho = `encaminhamentos/${id}/carta-${crypto.randomUUID()}.pdf`
  const admin = await createAdminClient()
  const { error } = await admin.storage.from(BUCKET).upload(caminho, new Blob([new Uint8Array(carta)], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false })
  if (error) return { erro: `Não foi possível guardar a carta: ${mensagemErro(error)}` }
  const { erro } = await mudar(
    id,
    ["aberto"],
    { situacao: "encaminhado", encaminhado_em: new Date().toISOString(), cobrar_retorno_em: p.cobrarEm, carta_caminho: caminho },
    true
  )
  if (erro) {
    await admin.storage.from(BUCKET).remove([caminho])
    return { erro }
  }

  if (p.email) {
    const ok = await enviarEmail({
      processo: "juridico.encaminhamento_escritorio",
      email: p.email,
      nome: e.escritorio,
      assunto: "{ENTIDADE}: encaminhamento para atendimento jurídico",
      html:
        tituloEmail("Encaminhamento para atendimento") +
        paragrafo(`${escaparHtml(entidade)} encaminha uma pessoa para atendimento jurídico. Os dados e o assunto estão na carta em anexo (PDF).`) +
        paragrafo("A pessoa autorizou o envio destes dados só para este atendimento. Pedimos que nos informem o andamento e o resultado."),
      anexos: [{ nome: "carta-de-encaminhamento.pdf", base64: Buffer.from(carta).toString("base64") }],
    })
    if (!ok) {
      const volta = await mudar(id, ["encaminhado"], { situacao: "aberto", encaminhado_em: null, cobrar_retorno_em: null, carta_caminho: null })
      const cliente = await createAdminClient()
      if (!volta.erro) await cliente.storage.from(BUCKET).remove([caminho])
      return { erro: "O e-mail não saiu e nada foi registrado. Confira o endereço do escritório ou entregue a carta por outro meio." }
    }
  }
  await anotar(
    id,
    "sistema",
    `${p.email ? `Carta enviada por e-mail a ${e.escritorio}` : `Carta entregue a ${e.escritorio} por outro meio`}. Cobrar retorno em ${formatarData(p.cobrarEm)}.`,
    usuarioId
  )
  // O prontuário é lido por outras equipes: sem o assunto.
  if (e.pessoa_tipo === "filiado" && e.filiado_id) {
    await anotarNoProntuarioEmLote(
      [{ filiacaoId: e.filiado_id, tipo: "Jurídico", descricao: "Encaminhado a escritório de advocacia (Jurídico › Encaminhamentos)." }],
      usuarioId
    )
  }

  if (p.avisarPessoa) {
    const ok =
      !!e.email &&
      EMAIL.test(e.email) &&
      (await enviarEmail({
        processo: "juridico.encaminhamento_pessoa",
        email: e.email,
        nome: e.nome,
        assunto: "{ENTIDADE}: seu caso foi encaminhado",
        html:
          tituloEmail("Seu caso foi encaminhado") +
          paragrafo(`Olá, ${escaparHtml(primeiroNome(e.nome))}.`) +
          paragrafo(`${escaparHtml(entidade)} encaminhou seu caso ao escritório <strong>${escaparHtml(e.escritorio ?? "")}</strong>, como você autorizou.`) +
          paragrafo(`Se o escritório não procurar você nos próximos dias, fale com ${escaparHtml(entidade)}.`),
      }))
    if (!ok) await anotar(id, "sistema", "O aviso por e-mail à pessoa não saiu. Avise por outro meio.", usuarioId)
    if (!ok) return { aviso: "A carta foi registrada, mas o aviso à pessoa não saiu. Avise por outro meio." }
    await anotar(id, "sistema", "Pessoa avisada por e-mail.", usuarioId)
  }
  return {}
}

// ── Acompanhamento e desfecho ────────────────────────────────────────────────

const EM_CURSO: SituacaoEncaminhamento[] = ["encaminhado", "em_atendimento"]

export async function registrarNoHistorico(
  id: string,
  p: { retorno: boolean; texto: string; cobrarEm: string | null },
  usuarioId: string
): Promise<{ erro?: string }> {
  const e = await obterEncaminhamento(id)
  if (!e) return { erro: "Encaminhamento não encontrado." }
  if (p.retorno) {
    if (!EM_CURSO.includes(e.situacao)) return { erro: "O retorno do escritório só se registra depois do envio e antes da conclusão." }
    const { erro } = await mudar(id, EM_CURSO, { situacao: "em_atendimento", cobrar_retorno_em: p.cobrarEm })
    if (erro) return { erro }
  }
  return anotar(id, p.retorno ? "retorno" : "anotacao", p.texto, usuarioId)
}

export async function concluirEncaminhamento(id: string, desfecho: Desfecho, obs: string | null, usuarioId: string): Promise<{ erro?: string }> {
  const { erro } = await mudar(id, EM_CURSO, { situacao: "concluido", desfecho, desfecho_obs: obs, encerrado_em: new Date().toISOString(), cobrar_retorno_em: null })
  if (erro) return { erro }
  await anotar(id, "sistema", `Concluído: ${rotuloDesfecho(desfecho)}.`, usuarioId)
  return {}
}

export async function cancelarEncaminhamento(id: string, motivo: string, usuarioId: string): Promise<{ erro?: string }> {
  // O link cai junto: a pessoa não autoriza o que não vai mais acontecer.
  const { erro } = await mudar(id, ["aberto", ...EM_CURSO], {
    situacao: "cancelado",
    encerrado_em: new Date().toISOString(),
    cobrar_retorno_em: null,
    autorizacao_token: null,
    autorizacao_expira_em: null,
  })
  if (erro) return { erro }
  await anotar(id, "sistema", `Cancelado: ${motivo}`, usuarioId)
  return {}
}

/** Volta à etapa em que estava. O que nunca foi enviado recomeça sem autorização. */
export async function reabrirEncaminhamento(id: string, usuarioId: string): Promise<{ erro?: string }> {
  const e = await obterEncaminhamento(id)
  if (!e) return { erro: "Encaminhamento não encontrado." }
  const { erro } = await mudar(id, ["concluido", "cancelado"], {
    encerrado_em: null,
    desfecho: null,
    desfecho_obs: null,
    ...(e.encaminhado_em
      ? { situacao: "em_atendimento", cobrar_retorno_em: somarDias(hojeSP(), 15) }
      : { situacao: "aberto", ...LIMPAR_AUTORIZACAO }),
  })
  if (erro) return { erro }
  if (!e.encaminhado_em) await apagarTermo(e)
  await anotar(id, "sistema", "Reaberto.", usuarioId)
  return {}
}

/** Liga ao processo com este número; se ele não existe, cadastra com o que já se sabe. */
export async function ligarProcesso(id: string, numero: string, usuarioId: string): Promise<{ processoId?: string; criado?: boolean; erro?: string }> {
  const e = await obterEncaminhamento(id)
  if (!e) return { erro: "Encaminhamento não encontrado." }
  if (!e.encaminhado_em || e.situacao === "cancelado") return { erro: "Ligue o processo depois de enviar o caso ao escritório." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("juridico_processos")
    .select("id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("numero_processo", numero)
    .limit(1)
    .maybeSingle()
  if (error) return { erro: erroBanco(error) }
  let processoId = data ? String(data.id) : null
  const criado = !processoId
  if (!processoId) {
    const r = await criarProcesso(
      {
        numero_processo: numero,
        tipo: e.area,
        coletivo: false,
        status_processo: "Em andamento",
        data_abertura: null,
        parte_assessorada: e.nome,
        outras_partes: e.empregador ? [e.empregador] : [],
        observacoes: null,
        assessoria_id: e.escritorio_id,
        responsavel_id: e.responsavel_id,
        empregador_id: e.empregador_id,
        objeto: e.assunto,
        valor_causa: null,
        valor_obtido: null,
        data_resultado: null,
        trabalhadores_alcancados: null,
        acompanhar_publicacoes: true,
        filiadoIds: e.pessoa_tipo === "filiado" && e.filiado_id ? [e.filiado_id] : [],
      },
      usuarioId
    )
    if (!r.id) return { erro: r.erro ?? "Não foi possível cadastrar o processo." }
    processoId = r.id
  }
  const { erro } = await mudar(id, [...EM_CURSO, "concluido"], { processo_id: processoId })
  if (erro) return { erro }
  await anotar(id, "sistema", `Ligado ao processo ${numero}.`, usuarioId)
  return { processoId, criado }
}
