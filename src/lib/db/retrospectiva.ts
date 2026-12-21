import "server-only"

import { avisar, type Destinatario } from "@/lib/db/avisos"
import { esquemaAusente, hojeSP } from "@/lib/db/comum"
import { lerAcoesDoAno, lerAgregadosDoAno, lerPublico } from "@/lib/db/retrospectiva-fontes"
import { mensagemErro } from "@/lib/erro-amigavel"
import { calcularRetrospectiva, totaisDaEdicao, type Marco, type ResumoRetrospectiva } from "@/lib/retrospectiva/calculo"
import { avisoPainelAte, mostrarAvisoNoPainel, VERSAO_RESUMO, type Publico } from "@/lib/retrospectiva/config"
import { createAdminClient, createClienteDaPropriaPessoa } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Retrospectiva do ano — dados (migração 20261219134347_retrospectiva.sql).
 *
 * PRIVACIDADE: o resumo de cada pessoa só é lido por `meuResumo`, pelo
 * cliente com a claim da própria pessoa (RLS). A Gestão só recebe TOTAIS
 * (pessoas e quantas abaixo do piso) — nenhuma função aqui lista resumos
 * individuais, nem contagens por perfil (com poucas pessoas, identificariam).
 */

export const ANO_RETROSPECTIVA = 2026
export const PUBLICO_RETROSPECTIVA: Publico = "funcionario"

export type Edicao = {
  ano: number
  calculadaEm: string | null
  calculadaAte: string | null
  liberadaEm: string | null
  avisoEm: string | null
  /** Último dia da faixa no painel (o definido pela Gestão ou o padrão). */
  avisoPainelAte: string
  avisoPainelAteDefinido: boolean
}

export type MarcoCadastrado = Marco & { id: string }

export type SituacaoGestao = {
  disponivel: boolean
  edicao: Edicao | null
  marcos: MarcoCadastrado[]
  totais: { pessoas: number; abaixoDoPiso: number } | null
}

function edicaoDe(l: Record<string, unknown> | null): Edicao | null {
  if (!l) return null
  return {
    ano: Number(l.ano),
    calculadaEm: (l.calculada_em as string) ?? null,
    calculadaAte: (l.calculada_ate as string) ?? null,
    liberadaEm: (l.liberada_em as string) ?? null,
    avisoEm: (l.aviso_em as string) ?? null,
    avisoPainelAte: avisoPainelAte(Number(l.ano), (l.aviso_painel_ate as string | null) ?? null),
    avisoPainelAteDefinido: Boolean(l.aviso_painel_ate),
  }
}

export async function lerMarcos(ano = ANO_RETROSPECTIVA): Promise<MarcoCadastrado[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("retrospectiva_marcos")
    .select("id, titulo, inicio, fim")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("ano", ano)
    .order("inicio")
  if (error) throw error
  return (data ?? []).map((m) => ({ id: String(m.id), titulo: String(m.titulo), inicio: String(m.inicio), fim: String(m.fim) }))
}

/** Situação para a tela de Gestão: edição, marcos e só TOTAIS. */
export async function situacaoDaRetrospectiva(ano = ANO_RETROSPECTIVA): Promise<SituacaoGestao> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const { data, error } = await admin
    .from("retrospectiva_edicoes")
    .select("ano, calculada_em, calculada_ate, liberada_em, aviso_em, aviso_painel_ate, total_pessoas, total_abaixo_do_piso")
    .eq("emp_proprietaria_id", empId)
    .eq("ano", ano)
    .eq("publico", PUBLICO_RETROSPECTIVA)
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, edicao: null, marcos: [], totais: null }
    throw error
  }
  const marcos = await lerMarcos(ano)
  const edicao = edicaoDe(data)
  const totais =
    data && data.total_pessoas != null
      ? { pessoas: Number(data.total_pessoas), abaixoDoPiso: Number(data.total_abaixo_do_piso ?? 0) }
      : null
  return { disponivel: true, edicao, marcos, totais }
}

export async function criarMarco(dados: { titulo: string; inicio: string; fim: string; usuarioId: string }, ano = ANO_RETROSPECTIVA): Promise<string | null> {
  const titulo = dados.titulo.trim()
  if (titulo.length < 3 || titulo.length > 120) return "O título precisa ter de 3 a 120 caracteres."
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dados.inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(dados.fim)) return "Informe o início e o fim."
  if (dados.fim < dados.inicio) return "O fim não pode ser antes do início."
  if (!dados.inicio.startsWith(`${ano}-`)) return `O marco precisa começar em ${ano}.`
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const { count } = await admin
    .from("retrospectiva_marcos")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", empId)
    .eq("ano", ano)
  if ((count ?? 0) >= 10) return "Já há 10 marcos neste ano. Exclua um para cadastrar outro."
  const { error } = await admin.from("retrospectiva_marcos").insert({
    emp_proprietaria_id: empId,
    ano,
    titulo,
    inicio: dados.inicio,
    fim: dados.fim,
    criado_por: dados.usuarioId,
  })
  return error ? mensagemErro(error) : null
}

export async function excluirMarco(id: string): Promise<string | null> {
  const admin = await createAdminClient()
  const { error } = await admin.from("retrospectiva_marcos").delete().eq("id", id).eq("emp_proprietaria_id", await tenantAtual())
  return error ? mensagemErro(error) : null
}

/**
 * Calcula (ou recalcula) a edição: lê as fontes, calcula e regrava o resumo
 * de cada pessoa (upsert pela chave única: recalcular não duplica). Quem saiu
 * do público desde o último cálculo, ou não tem nenhum registro no ano, fica
 * sem resumo. Devolve só totais.
 */
export async function calcularEdicao(
  usuarioId: string,
  ano = ANO_RETROSPECTIVA
): Promise<{ erro: string } | { pessoas: number; abaixoDoPiso: number; semRegistro: number }> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const hoje = hojeSP()
  const ate = `${ano}-12-31` < hoje ? `${ano}-12-31` : hoje
  try {
    const [acoes, publico, marcos, agregados] = [
      await lerAcoesDoAno(admin, empId, ano),
      await lerPublico(admin, empId, PUBLICO_RETROSPECTIVA),
      await lerMarcos(ano),
      await lerAgregadosDoAno(admin, empId, ano, ate),
    ]
    const resumos = calcularRetrospectiva({ ano, ate, acoes, publico, marcos, agregados })
    const agora = new Date().toISOString()
    const linhas = [...resumos].map(([pessoaId, cards]) => ({
      emp_proprietaria_id: empId,
      ano,
      publico: PUBLICO_RETROSPECTIVA,
      usuario_id: pessoaId,
      cards,
      calculado_em: agora,
    }))
    // Resumos: fora de TABELAS_TENANT, a escrita vai pelo service role (com
    // a entidade explícita).
    for (let i = 0; i < linhas.length; i += 200) {
      const { error } = await admin
        .from("retrospectiva_resumos")
        .upsert(linhas.slice(i, i + 200), { onConflict: "emp_proprietaria_id,ano,publico,usuario_id" })
      if (error) return { erro: mensagemErro(error) }
    }
    const ids = linhas.map((l) => l.usuario_id)
    let sobra = admin
      .from("retrospectiva_resumos")
      .delete()
      .eq("emp_proprietaria_id", empId)
      .eq("ano", ano)
      .eq("publico", PUBLICO_RETROSPECTIVA)
    if (ids.length) sobra = sobra.not("usuario_id", "in", `(${ids.join(",")})`)
    const { error: erroSobra } = await sobra
    if (erroSobra) return { erro: mensagemErro(erroSobra) }
    const totais = totaisDaEdicao(resumos.values())

    const { error } = await admin.from("retrospectiva_edicoes").upsert(
      {
        emp_proprietaria_id: empId,
        ano,
        publico: PUBLICO_RETROSPECTIVA,
        calculada_em: agora,
        calculada_por: usuarioId,
        calculada_ate: ate,
        total_pessoas: totais.pessoas,
        total_abaixo_do_piso: totais.abaixoDoPiso,
      },
      { onConflict: "emp_proprietaria_id,ano,publico" }
    )
    if (error) return { erro: mensagemErro(error) }
    return { ...totais, semRegistro: publico.length - totais.pessoas }
  } catch (e) {
    return { erro: mensagemErro(e) }
  }
}

/** Libera (ou recolhe) a edição: só liberada a pessoa vê a sua. */
export async function liberarEdicao(usuarioId: string, liberar: boolean, ano = ANO_RETROSPECTIVA): Promise<string | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("retrospectiva_edicoes")
    .update(liberar ? { liberada_em: new Date().toISOString(), liberada_por: usuarioId } : { liberada_em: null, liberada_por: null })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("ano", ano)
    .eq("publico", PUBLICO_RETROSPECTIVA)
    .not("calculada_em", "is", null)
    .select("id")
  if (error) return mensagemErro(error)
  if (!data?.length) return "Calcule a retrospectiva antes de liberar."
  return null
}

/**
 * Aviso de lançamento, disparado à mão pela Gestão: entra no sino de quem tem
 * resumo e sai por Telegram, e-mail ou celular só para quem ligou o aviso
 * "Retrospectiva" em Meu perfil → Avisos. Repetir não avisa de novo.
 */
export async function enviarAvisoDaEdicao(usuarioId: string, ano = ANO_RETROSPECTIVA): Promise<{ erro: string } | { avisados: number }> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const { data: edicao } = await admin
    .from("retrospectiva_edicoes")
    .select("liberada_em")
    .eq("emp_proprietaria_id", empId)
    .eq("ano", ano)
    .eq("publico", PUBLICO_RETROSPECTIVA)
    .maybeSingle()
  if (!edicao?.liberada_em) return { erro: "Libere a retrospectiva antes de avisar." }
  // Destinatários: quem tem retrospectiva, isto é, quem do público tem algum
  // registro no ano. Refaz a conta (os resumos só a própria pessoa lê); o
  // conteúdo dos resumos não é lido aqui.
  let pessoas: { id: string }[]
  try {
    const hoje = hojeSP()
    const ate = `${ano}-12-31` < hoje ? `${ano}-12-31` : hoje
    const [acoes, publico] = [await lerAcoesDoAno(admin, empId, ano), await lerPublico(admin, empId, PUBLICO_RETROSPECTIVA)]
    const comResumo = calcularRetrospectiva({ ano, ate, acoes, publico, marcos: [] })
    pessoas = [...comResumo.keys()].map((id) => ({ id }))
  } catch (e) {
    return { erro: mensagemErro(e) }
  }
  if (pessoas.length === 0) return { avisados: 0 }
  const { data: contatos, error } = await admin.from("usuarios").select("id, nome_guerra, email").in("id", pessoas.map((p) => p.id))
  if (error) return { erro: mensagemErro(error) }
  const destinatarios: Destinatario[] = (contatos ?? []).map((p) => ({
    id: String(p.id),
    nome: (p.nome_guerra as string) ?? null,
    email: (p.email as string) ?? null,
    permissoes: {},
  }))
  const avisados = await avisar(destinatarios, {
    texto: `Sua Retrospectiva ${ano} chegou! Veja como foi o seu ano no sindicato.`,
    assunto: `Sua Retrospectiva ${ano} chegou`,
    link: "/painel/retrospectiva",
    evento: "retrospectiva",
    chaveEntrega: `retrospectiva:${ano}`,
  })
  await admin
    .from("retrospectiva_edicoes")
    .update({ aviso_em: new Date().toISOString(), aviso_por: usuarioId })
    .eq("emp_proprietaria_id", empId)
    .eq("ano", ano)
    .eq("publico", PUBLICO_RETROSPECTIVA)
  return { avisados }
}

/**
 * O resumo da PRÓPRIA pessoa logada — o único caminho de leitura do conteúdo.
 * O RLS só devolve a linha se a claim da sessão for a dela e a edição
 * estiver liberada; qualquer outro caso dá null.
 */
export async function meuResumo(ano = ANO_RETROSPECTIVA): Promise<ResumoRetrospectiva | null> {
  const cliente = await createClienteDaPropriaPessoa()
  if (!cliente) return null
  const { data, error } = await cliente
    .from("retrospectiva_resumos")
    .select("cards")
    .eq("ano", ano)
    .eq("publico", PUBLICO_RETROSPECTIVA)
    .maybeSingle()
  if (error) {
    if (!esquemaAusente(error)) console.error("retrospectiva (meu resumo):", error)
    return null
  }
  const cards = data?.cards as ResumoRetrospectiva | undefined
  return cards && cards.versao === VERSAO_RESUMO ? cards : null
}

/**
 * A pessoa logada tem retrospectiva liberada, e a faixa do painel ainda
 * aparece para ela? Lê só a existência e a data em que abriu, nunca o
 * conteúdo. A faixa sai quando ela abre a sua ou passa o último dia definido.
 */
export async function minhaRetrospectiva(ano = ANO_RETROSPECTIVA): Promise<{ tem: boolean; avisar: boolean }> {
  const cliente = await createClienteDaPropriaPessoa()
  if (!cliente) return { tem: false, avisar: false }
  const [{ data, error }, { data: edicao }] = await Promise.all([
    cliente.from("retrospectiva_resumos").select("vista_em").eq("ano", ano).eq("publico", PUBLICO_RETROSPECTIVA).maybeSingle(),
    cliente.from("retrospectiva_edicoes").select("aviso_painel_ate").eq("ano", ano).eq("publico", PUBLICO_RETROSPECTIVA).maybeSingle(),
  ])
  if (error || !data) return { tem: false, avisar: false }
  const ate = avisoPainelAte(ano, (edicao?.aviso_painel_ate as string | null) ?? null)
  const avisar = mostrarAvisoNoPainel({ tem: true, vistaEm: (data.vista_em as string | null) ?? null, hoje: hojeSP(), ate })
  return { tem: true, avisar }
}

/** Marca que a pessoa abriu a sua retrospectiva (só a primeira vez conta). */
export async function marcarMinhaRetrospectivaVista(usuarioId: string, ano = ANO_RETROSPECTIVA): Promise<void> {
  // Resumos não têm política de escrita: grava o servidor, com a entidade e a
  // pessoa da sessão explícitas.
  const admin = await createAdminClient()
  const { error } = await admin
    .from("retrospectiva_resumos")
    .update({ vista_em: new Date().toISOString() })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("ano", ano)
    .eq("publico", PUBLICO_RETROSPECTIVA)
    .eq("usuario_id", usuarioId)
    .is("vista_em", null)
  if (error && !esquemaAusente(error)) console.error("retrospectiva (marcar vista):", error)
}

/** Gestão: último dia da faixa no painel (null volta ao padrão). */
export async function definirAvisoPainelAte(data: string | null, ano = ANO_RETROSPECTIVA): Promise<string | null> {
  if (data !== null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return "Informe uma data válida."
    if (data < `${ano}-12-01` || data > `${ano + 1}-12-31`) return `Escolha um dia entre 01/12/${ano} e 31/12/${ano + 1}.`
  }
  const admin = await createAdminClient()
  const { data: linhas, error } = await admin
    .from("retrospectiva_edicoes")
    .update({ aviso_painel_ate: data })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("ano", ano)
    .eq("publico", PUBLICO_RETROSPECTIVA)
    .select("id")
  if (error) return mensagemErro(error)
  if (!linhas?.length) return "Calcule a retrospectiva antes de definir o prazo do aviso."
  return null
}
