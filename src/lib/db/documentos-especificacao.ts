import "server-only"

import { texto } from "@/lib/db/comum"
import { abrirRevisao, controleAtivo, obterRevisao, recusaDeElaborar } from "@/lib/db/documentos-controlados"
import { definirCodigo, regrasEmVigor } from "@/lib/db/documentos-regras"
import { SITUACOES_ABERTAS, type SituacaoVersao } from "@/lib/documentos-constantes"
import { especificacaoIgual, TEXTOS_INICIAIS, textosDaEspecificacao, type DadosDoTreinamento } from "@/lib/documentos-especificacao"
import { partesPelasRegras } from "@/lib/documentos-regras"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * ESPECIFICAÇÃO DE TREINAMENTO: documento controlado cujo conteúdo vem de
 * Pessoal › Treinamentos. Mudou o cadastro, o rascunho acompanha; se a
 * especificação já vigora, nasce uma revisão nova. Nada aqui envia nem aprova.
 */

const TIPO = "especificacao_treinamento" as const
const MOTIVO = "Mudança no cadastro do treinamento"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function dadosDoTreinamento(id: string): Promise<DadosDoTreinamento | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_treinamentos")
    .select("treinamento, carga_horaria, vencimento_meses, publico_alvo, objetivos, conteudo, metodologia, avaliacao")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) throw error
  return data as DadosDoTreinamento | null
}

export type Especificacao = {
  documentoId: string
  codigo: string | null
  /** A revisão de que se fala: a aberta ou, sem ela, a vigente. */
  situacao: SituacaoVersao | null
  /** Tem revisão valendo. */
  vigora: boolean
  /** O texto está diferente do cadastro. */
  desatualizada: boolean
}

/** A especificação em uso do treinamento. */
export async function especificacaoDoTreinamento(treinamentoId: string): Promise<Especificacao | null> {
  if (!UUID.test(treinamentoId)) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: d, error } = await admin
    .from("fa_documentos")
    .select("id")
    .eq("treinamento_id", treinamentoId)
    .eq("emp_proprietaria_id", emp)
    .eq("situacao", "ativo")
    .maybeSingle()
  if (error) throw error
  if (!d) return null
  const [{ data: versoes, error: erroVersoes }, treinamento] = await Promise.all([
    admin
      .from("fa_documentos_versao")
      .select("id, situacao, codigo")
      .eq("documento_id", d.id)
      .in("situacao", ["vigente", ...SITUACOES_ABERTAS]),
    dadosDoTreinamento(treinamentoId),
  ])
  if (erroVersoes) throw erroVersoes
  const v = versoes?.find((x) => x.situacao !== "vigente") ?? versoes?.[0]
  const r = v ? await obterRevisao(String(v.id)) : null
  return {
    documentoId: String(d.id),
    codigo: texto(v?.codigo),
    situacao: (v?.situacao as SituacaoVersao | undefined) ?? null,
    vigora: Boolean(versoes?.some((x) => x.situacao === "vigente")),
    desatualizada: Boolean(r && treinamento && !especificacaoIgual(r, treinamento)),
  }
}

/** A mesma conferência, a partir do documento (null = não é especificação). */
export async function treinamentoDaEspecificacao(documentoId: string): Promise<{ id: string; nome: string; desatualizada: boolean } | null> {
  if (!UUID.test(documentoId)) return null
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos")
    .select("treinamento_id, situacao")
    .eq("id", documentoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) throw error
  const id = texto(data?.treinamento_id)
  if (!id) return null
  const [t, e] = await Promise.all([dadosDoTreinamento(id), data!.situacao === "ativo" ? especificacaoDoTreinamento(id) : null])
  return { id, nome: t?.treinamento ?? "(sem nome)", desatualizada: e?.documentoId === documentoId && e.desatualizada }
}

export async function criarEspecificacao(
  treinamentoId: string,
  d: { departamentos: string[]; gestao: boolean },
  usuarioId: string
): Promise<{ documentoId?: string; erro?: string }> {
  if (!(await controleAtivo())) return { erro: "Os documentos controlados não estão ativos nesta entidade." }
  const [treinamento, vigor] = await Promise.all([UUID.test(treinamentoId) ? dadosDoTreinamento(treinamentoId) : null, regrasEmVigor()])
  if (!treinamento) return { erro: "Treinamento não encontrado." }
  if (!treinamento.treinamento?.trim()) return { erro: "Informe o nome do treinamento." }
  if (!vigor) return { erro: "Antes de criar documentos controlados, a entidade precisa aprovar o procedimento com as regras." }
  const departamentos = d.departamentos.filter((x) => UUID.test(x))
  if (departamentos.length === 0) return { erro: "Escolha pelo menos um departamento." }
  const recusa = await recusaDeElaborar(usuarioId, departamentos)
  if (recusa) return { erro: recusa }
  const c = await definirCodigo({ regras: vigor.regras, tipo: TIPO, departamentos, informado: null, atual: { codigo: null, numero: null }, gestao: d.gestao })
  if (c.erro !== undefined) return { erro: c.erro }
  const admin = await createAdminClient()
  const { data, error } = await admin.rpc("fa_documento_criar_especificacao", {
    p_emp: await tenantAtual(),
    p_usuario: usuarioId,
    p_treinamento: treinamentoId,
    p_titulo: treinamento.treinamento.trim(),
    p_codigo: c.codigo ?? "",
    p_numero: c.numero,
    p_departamentos: departamentos,
    p_partes: partesPelasRegras(vigor.regras, TIPO).map((p) => ({ ...p, texto: TEXTOS_INICIAIS[p.chave] ?? "" })),
    p_textos: textosDaEspecificacao(treinamento),
  })
  return error ? { erro: mensagemErro(error) } : { documentoId: String(data) }
}

/** Leva o cadastro ao rascunho aberto. Quem chama já sabe que há um. */
export async function preencherRascunho(documentoId: string, usuarioId: string | null): Promise<{ resultado?: string; erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: d, error: erroDoc } = await admin.from("fa_documentos").select("treinamento_id").eq("id", documentoId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (erroDoc) return { erro: mensagemErro(erroDoc) }
  const treinamento = d?.treinamento_id ? await dadosDoTreinamento(String(d.treinamento_id)) : null
  if (!treinamento) return { resultado: "igual" }
  const { data, error } = await admin.rpc("fa_documento_sincronizar_especificacao", {
    p_emp: emp,
    p_documento: documentoId,
    p_usuario: usuarioId,
    p_titulo: treinamento.treinamento?.trim(),
    p_textos: textosDaEspecificacao(treinamento),
    p_motivo: MOTIVO,
  })
  return error ? { erro: mensagemErro(error) } : { resultado: String(data) }
}

/**
 * Depois de salvar o treinamento: atualiza o rascunho ou, se a especificação já
 * vigora, abre a revisão. Nunca impede o cadastro: devolve o que dizer na tela.
 */
export async function acompanharTreinamento(treinamentoId: string, usuarioId: string): Promise<{ mudou: boolean; erro?: string }> {
  try {
    const e = await especificacaoDoTreinamento(treinamentoId)
    if (!e?.desatualizada) return { mudou: false }
    if (e.situacao === "vigente") {
      const { erro } = await abrirRevisao(e.documentoId, MOTIVO, usuarioId, false)
      return { mudou: !erro, erro }
    }
    const { erro } = await preencherRascunho(e.documentoId, usuarioId)
    return { mudou: !erro, erro }
  } catch (e) {
    console.error("documentos: especificação não acompanhou o treinamento:", e)
    return { mudou: false, erro: mensagemErro(e) }
  }
}
