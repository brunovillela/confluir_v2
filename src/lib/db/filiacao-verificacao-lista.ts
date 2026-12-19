import "server-only"

import { lerEmLotes, lerEmLotesPorIds, texto } from "@/lib/db/comum"
import { criarEnvioLista, MAX_ARQUIVO_LISTA } from "@/lib/db/filiacao-atualizacao-lista"
import { mensagemErro } from "@/lib/erro-amigavel"
import { type EsquemaJsonIA } from "@/lib/ia"
import { type ConfigLeituraLista, lerListaPorIA, MAX_LINHAS_LISTA } from "@/lib/ia-lista-trabalhadores"
import type { SupabaseClient } from "@supabase/supabase-js"

import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import {
  type CadastroBase,
  casarLinhas,
  CHAVES_PESSOA,
  ehProvavel,
  type LinhaVerificada,
  type MatriculaBase,
  padronizarPessoa,
  type PessoaBruta,
  type Situacao,
  situacaoDaLinha,
} from "@/lib/verificacao-lista"

/**
 * Verificar filiação por lista (19/12/2026). O navegador sobe o arquivo ao
 * bucket (o mesmo da atualização por lista); `iniciarVerificacao` cria a
 * verificação em 'lendo' e `processarVerificacao` (em `after()`) lê com a
 * IA, confere com os cadastros e guarda o resultado. O arquivo é apagado ao
 * fim, dê certo ou não. Só leitura: nada muda nos cadastros.
 */

const TABELA = "filiacao_verificacoes_lista"
const BUCKET = "listas-trabalhadores"
/** Prazo de guarda do resultado (pedido do usuário, 19/12/2026); depois é apagado sozinho (RT39). */
export const DIAS_GUARDA_VERIFICACAO = 90
const DIA_MS = 86_400_000

/** Até quando a verificação criada em `criadoEm` fica guardada. */
export function apagadaEm(criadoEm: string): string {
  return new Date(new Date(criadoEm).getTime() + DIAS_GUARDA_VERIFICACAO * DIA_MS).toISOString()
}

const corteGuarda = () => new Date(Date.now() - DIAS_GUARDA_VERIFICACAO * DIA_MS).toISOString()

/**
 * Apaga as verificações de todas as entidades criadas há mais de 90 dias
 * (e o arquivo, se uma leitura morta ainda o guardava). Roda no tick diário
 * /api/filiacao/verificacoes/tick, que passa o service client (é rotina de
 * todas as entidades).
 */
export async function apagarVerificacoesVencidas(client: SupabaseClient): Promise<{ apagadas: number; erro?: string }> {
  const { data, error } = await client
    .from(TABELA)
    .select("id, arquivo_caminho")
    .lt("created_at", corteGuarda())
    .limit(5000)
  if (error) return { apagadas: 0, erro: mensagemErro(error) }
  const linhas = data ?? []
  const arquivos = linhas.map((l) => texto(l.arquivo_caminho)).filter((c): c is string => Boolean(c))
  if (arquivos.length) await client.storage.from(BUCKET).remove(arquivos).then(() => {}, () => {})
  let apagadas = 0
  for (let i = 0; i < linhas.length; i += 200) {
    const ids = linhas.slice(i, i + 200).map((l) => String(l.id))
    const { error: e } = await client.from(TABELA).delete().in("id", ids)
    if (e) return { apagadas, erro: mensagemErro(e) }
    apagadas += ids.length
  }
  return { apagadas }
}

/** Leitura que não terminou nesse tempo morreu com a função (tempo da página: 300 s). */
const LEITURA_EXPIRA_MS = 8 * 60 * 1000

export { MAX_ARQUIVO_LISTA }
export const criarEnvioVerificacao = criarEnvioLista

const SISTEMA = `Você transcreve listas de pessoas enviadas a um sindicato para conferir quem é filiado: listas de presença, relações de empregados, inscritos em eventos, abaixo-assinados. A lista pode vir em qualquer layout.

Para CADA pessoa, devolva um objeto com estes campos (texto; use "" quando a informação não estiver na lista — NUNCA invente nem deduza):
- nome: nome completo, como escrito.
- cpf: só os dígitos.
- matricula: matrícula do empregado na empresa ou no sindicato (não confundir com CPF, PIS ou RG).
- nascimento: data de nascimento em AAAA-MM-DD.

Ignore cabeçalhos, títulos, totais, rodapés, assinaturas sem nome legível e linhas que não sejam de pessoa. Uma entrada por pessoa, na ordem da lista.`

const CAMPO = { type: "string" }
const ESQUEMA: EsquemaJsonIA = {
  nome: "lista_pessoas",
  schema: {
    type: "object",
    properties: {
      pessoas: {
        type: "array",
        items: {
          type: "object",
          properties: Object.fromEntries(CHAVES_PESSOA.map((k) => [k, CAMPO])),
          required: [...CHAVES_PESSOA],
          additionalProperties: false,
        },
      },
    },
    required: ["pessoas"],
    additionalProperties: false,
  },
}

const LEITURA: ConfigLeituraLista = {
  processo: "filiados.verificar_lista",
  sistema: SISTEMA,
  esquema: ESQUEMA,
  chave: "pessoas",
  itens: "pessoas",
  // Quatro campos por pessoa: blocos maiores que os da lista de trabalhadores.
  linhasPorBloco: 200,
}

export type Verificacao = {
  id: string
  arquivoNome: string
  situacao: "lendo" | "pronta" | "erro"
  progresso: { lidos: number; total: number } | null
  erro: string | null
  linhas: LinhaVerificada[]
  avisos: string[]
  criadoPorNome: string | null
  criadoEm: string
}

/** Cria a verificação em 'lendo' para o arquivo já enviado. */
export async function iniciarVerificacao(entrada: {
  caminho: string
  arquivo: string
  usuario: { id: string; nome: string | null }
}): Promise<{ id?: string; erro?: string }> {
  const emp = await tenantAtual()
  const prefixo = `${emp}/`
  if (!entrada.caminho.startsWith(prefixo) || !/^[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i.test(entrada.caminho.slice(prefixo.length))) {
    return { erro: "Envio inválido." }
  }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from(TABELA)
    .insert({
      emp_proprietaria_id: emp,
      arquivo_nome: entrada.arquivo.slice(0, 200),
      arquivo_caminho: entrada.caminho,
      situacao: "lendo",
      criado_por: entrada.usuario.id,
      criado_por_nome: entrada.usuario.nome,
    })
    .select("id")
    .single()
  if (error || !data) return { erro: `Falha ao registrar a lista: ${mensagemErro(error)}` }
  return { id: String(data.id) }
}

/** Cadastros e matrículas do tenant, para casar as linhas. */
async function baseDeCadastros(): Promise<{ cadastros: CadastroBase[]; matriculas: MatriculaBase[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [cadastros, vinculos] = await Promise.all([
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("filiacoes")
        .select("id, cpf, nome_completo, nascimento_data, filiacao_condicao, created_at")
        .eq("emp_proprietaria_id", emp)
        .not("filiacao_excluida", "is", true)
        .is("mesclado_em", null)
        .order("id", { ascending: true })
        .range(de, ate)
    ),
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("filiacao_vinculos")
        .select("id, filiado_id, matricula, fonte_pg_matricula")
        .eq("emp_proprietaria_id", emp)
        .not("filiado_id", "is", null)
        .order("id", { ascending: true })
        .range(de, ate)
    ),
  ])
  return {
    cadastros: cadastros.map((c) => ({
      id: String(c.id),
      cpf: texto(c.cpf),
      nome: texto(c.nome_completo),
      nascimento: texto(c.nascimento_data)?.slice(0, 10) ?? null,
      condicao: texto(c.filiacao_condicao),
      criadoEm: texto(c.created_at),
    })),
    matriculas: vinculos.flatMap((v) =>
      [v.matricula, v.fonte_pg_matricula]
        .map(texto)
        .filter((m): m is string => Boolean(m))
        .map((m) => ({ filiadoId: String(v.filiado_id), matricula: m }))
    ),
  }
}

/**
 * A leitura em si (chamada em `after()`): baixa o arquivo, a IA lê, o
 * código padroniza e confere. O arquivo é apagado ao fim.
 */
export async function processarVerificacao(id: string): Promise<void> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: v } = await admin
    .from(TABELA)
    .select("id, arquivo_nome, arquivo_caminho, situacao")
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!v || v.situacao !== "lendo" || !v.arquivo_caminho) return
  const caminho = String(v.arquivo_caminho)

  const falhar = async (erro: string) => {
    await admin.from(TABELA).update({ situacao: "erro", erro, progresso: null }).eq("id", id).eq("situacao", "lendo")
  }
  try {
    const { data: blob, error } = await admin.storage.from(BUCKET).download(caminho)
    if (error || !blob) return await falhar("O arquivo enviado não foi encontrado. Envie de novo.")
    if (blob.size > MAX_ARQUIVO_LISTA) return await falhar("Arquivo grande demais — até 25 MB.")
    const arquivo = new File([blob], String(v.arquivo_nome), { type: blob.type })

    const leitura = await lerListaPorIA<PessoaBruta>(LEITURA, arquivo, (lidos, total) => {
      admin
        .from(TABELA)
        .update({ progresso: { lidos, total } })
        .eq("id", id)
        .eq("situacao", "lendo")
        .then(
          () => {},
          () => {}
        )
    })
    if (leitura.erro || !leitura.linhas) return await falhar(leitura.erro ?? "Falha na leitura.")
    if (leitura.linhas.length === 0) return await falhar("A IA não encontrou pessoas neste arquivo.")
    if (leitura.linhas.length > MAX_LINHAS_LISTA) {
      return await falhar(`Lista grande demais (${leitura.linhas.length} pessoas). Divida em arquivos de até ${MAX_LINHAS_LISTA}.`)
    }

    const padronizadas = leitura.linhas
      .map((bruta, i) => padronizarPessoa(bruta, i + 1))
      .filter((l): l is NonNullable<typeof l> => l !== null)
    if (padronizadas.length === 0) return await falhar("A lista não tem nome, CPF nem matrícula legíveis.")
    const avisos = [...(leitura.avisos ?? [])]
    const semDados = leitura.linhas.length - padronizadas.length
    if (semDados > 0) avisos.push(`${semDados} linha(s) sem nome, CPF nem matrícula ficaram de fora.`)
    const cpfsInvalidos = padronizadas.filter((l) => l.cpfLido).length
    if (cpfsInvalidos > 0) avisos.push(`${cpfsInvalidos} CPF(s) fora do padrão na lista (dígito verificador não confere): conferidos assim mesmo contra os cadastros e depois pela matrícula e pelo nome.`)

    const { cadastros, matriculas } = await baseDeCadastros()
    const linhas = casarLinhas(padronizadas, cadastros, matriculas)
    const { error: erroGravar } = await admin
      .from(TABELA)
      .update({ situacao: "pronta", linhas, avisos, progresso: null, concluida_em: new Date().toISOString() })
      .eq("id", id)
      .eq("situacao", "lendo")
    if (erroGravar) {
      console.error("[verificacao-lista] gravar resultado", erroGravar)
      await falhar("Não foi possível guardar o resultado. Tente de novo.")
    }
  } catch (e) {
    console.error("[verificacao-lista] leitura", e)
    await falhar("A leitura falhou. Tente de novo; se persistir, salve o arquivo como PDF.")
  } finally {
    await admin.storage.from(BUCKET).remove([caminho]).then(
      () => {},
      () => {}
    )
    await admin.from(TABELA).update({ arquivo_caminho: null }).eq("id", id)
  }
}

function leituraExpirada(v: Record<string, unknown>): boolean {
  return v.situacao === "lendo" && Date.now() - new Date(String(v.created_at)).getTime() > LEITURA_EXPIRA_MS
}

function mapear(v: Record<string, unknown>): Verificacao {
  const expirada = leituraExpirada(v)
  return {
    id: String(v.id),
    arquivoNome: String(v.arquivo_nome ?? ""),
    situacao: expirada ? "erro" : (v.situacao as Verificacao["situacao"]),
    progresso: (v.progresso as Verificacao["progresso"]) ?? null,
    erro: expirada ? "A leitura não terminou a tempo. Envie de novo ou divida a lista." : texto(v.erro),
    linhas: Array.isArray(v.linhas) ? (v.linhas as LinhaVerificada[]) : [],
    avisos: Array.isArray(v.avisos) ? (v.avisos as string[]) : [],
    criadoPorNome: texto(v.criado_por_nome),
    criadoEm: String(v.created_at ?? ""),
  }
}

export type CadastroAtual = { nome: string | null; condicao: string | null }

/**
 * A verificação e, de cada cadastro achado, o nome e a condição de agora.
 * Cadastro que sumiu (excluído ou mesclado) fica fora do mapa.
 */
export async function lerVerificacao(
  id: string
): Promise<{ verificacao: Verificacao; cadastros: Map<string, CadastroAtual> } | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from(TABELA)
    .select("*")
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .gte("created_at", corteGuarda())
    .maybeSingle()
  if (!data) return null
  const verificacao = mapear(data)
  const ids = verificacao.linhas.map((l) => l.filiadoId).filter((x): x is string => Boolean(x))
  const atuais = await lerEmLotesPorIds<Record<string, unknown>>(ids, (fatia, de, ate) =>
    admin
      .from("filiacoes")
      .select("id, nome_completo, filiacao_condicao")
      .eq("emp_proprietaria_id", emp)
      .in("id", fatia)
      .not("filiacao_excluida", "is", true)
      .is("mesclado_em", null)
      .order("id", { ascending: true })
      .range(de, ate)
  )
  const cadastros = new Map<string, CadastroAtual>(
    atuais.map((c) => [String(c.id), { nome: texto(c.nome_completo), condicao: texto(c.filiacao_condicao) }])
  )
  return { verificacao, cadastros }
}

export type ResumoVerificacao = Omit<Verificacao, "linhas">

/** As verificações recentes, sem as linhas (a lista da tela inicial). */
export async function listarVerificacoes(limite = 30): Promise<ResumoVerificacao[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from(TABELA)
    .select("id, arquivo_nome, situacao, progresso, erro, avisos, criado_por_nome, created_at")
    .eq("emp_proprietaria_id", await tenantAtual())
    .gte("created_at", corteGuarda())
    .order("created_at", { ascending: false })
    .limit(limite)
  return (data ?? []).map((v) => {
    const { linhas: _linhas, ...resto } = mapear(v)
    void _linhas
    return resto
  })
}

/** Apaga a verificação (e o arquivo, se a leitura ainda o guardava). */
export async function apagarVerificacao(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin.from(TABELA).select("arquivo_caminho").eq("id", id).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!data) return { erro: "Verificação não encontrada." }
  if (data.arquivo_caminho) {
    await admin.storage.from(BUCKET).remove([String(data.arquivo_caminho)]).then(
      () => {},
      () => {}
    )
  }
  const { error } = await admin.from(TABELA).delete().eq("id", id).eq("emp_proprietaria_id", emp)
  return error ? { erro: `Não foi possível apagar: ${mensagemErro(error)}` } : {}
}

export type LinhaComSituacao = LinhaVerificada & {
  situacao: Situacao
  provavel: boolean
  cadastroNome: string | null
  condicao: string | null
}

/** Cada linha com a situação de agora (pela condição atual do cadastro achado). */
export function linhasComSituacao(linhas: LinhaVerificada[], cadastros: Map<string, CadastroAtual>): LinhaComSituacao[] {
  return linhas.map((l) => {
    const c = l.filiadoId ? cadastros.get(l.filiadoId) : undefined
    const situacao = situacaoDaLinha(l, c ? c.condicao : undefined)
    return {
      ...l,
      situacao,
      provavel: Boolean(c) && ehProvavel(l),
      cadastroNome: c?.nome ?? null,
      condicao: c?.condicao ?? null,
    }
  })
}
