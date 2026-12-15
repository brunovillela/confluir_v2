import "server-only"

import { cache } from "react"
import type { SupabaseClient } from "@supabase/supabase-js"

import { esquemaAusente, hojeSP, nomesDosUsuarios } from "@/lib/db/comum"
import { formatarDataHora } from "@/lib/formato"
import {
  CHAVES_PARTES,
  conferirContraOGravado,
  conferirPedidoDaParte,
  definicaoDaParte,
  ehChaveParte,
  estadoEfetivo,
  estadosPermitidos,
  mensagemDaSituacao,
  normalizarOpcoes,
  opcoesPadrao,
  outraParteDoCanal,
  PARTES_LIVRES_DO_PRIMEIRO_ACESSO,
  parteMudou,
  rotaDoMenu,
  voltaDoPedido,
  type ChaveParte,
  type DefinicaoParte,
  type EstadoParte,
  type OpcoesDe,
} from "@/lib/portal-partes-constantes"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"
import { avisoIndisponivel } from "@/lib/mensagens-sistema"

/**
 * Área do associado: o que cada entidade escolheu para as partes do portal
 * (tabela portal_partes, criada na linha de base das migrações,
 * supabase/migrations/20261018000000_linha_de_base.sql; catálogo em
 * src/lib/portal-partes-constantes.ts).
 *
 * Regra de ouro: na dúvida, a parte vale. Sem a tabela, sem linha ou com a
 * leitura falhando, tudo fica habilitado com as opções padrão — o portal
 * continua exatamente como era.
 *
 * Dentro de requisição: configDoPortal(). O cache() do React só divide a
 * leitura durante a renderização (casca, layout e página); em server action
 * e em route handler, cada chamada lê de novo — leia uma vez e passe adiante
 * (bloqueioDaParte(…, { cfg }), cfg.partes.<parte>.opcoes). Fora de
 * requisição (ticks), passe o client de serviço e o tenant: tenantAtual()
 * ali é o do .env, não o do laço (A19).
 */

type Ambiente = { client?: SupabaseClient; tenantId?: string }

export type SituacaoParte = {
  /**
   * A linha gravada (null = a parte nunca foi salva e vale o padrão). É o
   * registro na Auditoria: o painel monta o link "Ver histórico" com ele.
   */
  id: string | null
  /** O que vale hoje (o retorno previsto já alcançado devolve "habilitada"). */
  estado: EstadoParte
  /** O que está gravado (o painel mostra os dois). */
  estadoGravado: EstadoParte
  mensagem: string | null
  retornoPrevisto: string | null
  atualizadaEm: string | null
  atualizadaPor: string | null
  /**
   * true: a linha nunca teve updated_at, e `atualizadaEm` saiu do created_at.
   * A gravação condicional (salvarParte) confere a versão pela mesma coluna.
   */
  versaoPelaCriacao?: boolean
}

export type ConfigParte<K extends ChaveParte> = SituacaoParte & { opcoes: OpcoesDe<K> }

export type ConfigPortal = {
  /** false: falta rodar o SQL (tudo segue habilitado). */
  disponivel: boolean
  /**
   * false: a leitura falhou ou falta a tabela; as partes valem pelo padrão,
   * mas o primeiro acesso não trava e o painel não grava por cima.
   */
  lida: boolean
  /**
   * Só com a leitura que falhou (a tabela existe): o código do erro do banco,
   * para o registro da falha no Sentry (calcularPendencias) dizer a causa.
   */
  falha?: { codigo: string | null }
  partes: { [K in ChaveParte]: ConfigParte<K> }
}

function padraoDaParte<K extends ChaveParte>(chave: K): ConfigParte<K> {
  return {
    id: null,
    estado: "habilitada",
    estadoGravado: "habilitada",
    mensagem: null,
    retornoPrevisto: null,
    atualizadaEm: null,
    atualizadaPor: null,
    opcoes: opcoesPadrao(chave),
  }
}

function configPadrao(disponivel: boolean, lida: boolean): ConfigPortal {
  const partes = {} as Record<ChaveParte, ConfigParte<ChaveParte>>
  for (const chave of CHAVES_PARTES) partes[chave] = padraoDaParte(chave)
  return { disponivel, lida, partes: partes as ConfigPortal["partes"] }
}

const ESTADOS: readonly string[] = ["habilitada", "suspensa", "desabilitada"]

export async function lerConfigPortal(amb: Ambiente = {}): Promise<ConfigPortal> {
  const client = amb.client ?? (await createAdminClient())
  const tenantId = amb.tenantId ?? (await tenantAtual())
  const { data, error } = await client
    .from("portal_partes")
    .select("id, parte, estado, mensagem, retorno_previsto, opcoes, atualizada_por, updated_at, created_at")
    .eq("emp_proprietaria_id", tenantId)
  if (error) {
    // Sem a tabela (migração por aplicar) não é falha: nada a registrar.
    if (esquemaAusente(error)) return configPadrao(false, false)
    console.error("portal_partes:", error.code ?? "sem código", error.message)
    // Sem Sentry aqui: cada página do portal mandaria dois eventos (quem
    // registra é calcularPendencias, com o código).
    return { ...configPadrao(true, false), falha: { codigo: error.code ?? null } }
  }
  const config = configPadrao(true, true)
  const hoje = hojeSP()
  const partes = config.partes as Record<ChaveParte, ConfigParte<ChaveParte>>
  for (const linha of data ?? []) {
    const chave = linha.parte as unknown
    if (!ehChaveParte(chave)) continue
    const def = definicaoDaParte(chave)
    // Estado que a parte não admite (catálogo mudou depois de gravado) vale como habilitada.
    const gravado = ESTADOS.includes(linha.estado as string) ? (linha.estado as EstadoParte) : "habilitada"
    const estado = estadosPermitidos(def).includes(gravado) ? gravado : "habilitada"
    const retornoPrevisto = (linha.retorno_previsto as string | null) ?? null
    partes[chave] = {
      id: linha.id != null ? String(linha.id) : null,
      estado: estadoEfetivo(estado, retornoPrevisto, hoje),
      estadoGravado: estado,
      mensagem: ((linha.mensagem as string | null) ?? "").trim() || null,
      retornoPrevisto,
      atualizadaEm: (linha.updated_at as string | null) ?? (linha.created_at as string | null) ?? null,
      atualizadaPor: (linha.atualizada_por as string | null) ?? null,
      versaoPelaCriacao: linha.updated_at == null && linha.created_at != null,
      opcoes: normalizarOpcoes(chave, linha.opcoes),
    }
  }
  return config
}

/**
 * Uma leitura por renderização, dividida entre casca, layout, Início e
 * páginas. Em server action e route handler o cache() não vale: cada chamada
 * lê de novo — leia uma vez e passe adiante.
 */
export const configDoPortal = cache((): Promise<ConfigPortal> => lerConfigPortal())

function ler(amb?: Ambiente): Promise<ConfigPortal> {
  return amb ? lerConfigPortal(amb) : configDoPortal()
}

export async function configDaParte<K extends ChaveParte>(chave: K, amb?: Ambiente): Promise<ConfigParte<K>> {
  return (await ler(amb)).partes[chave] as ConfigParte<K>
}

export async function opcoesDaParte<K extends ChaveParte>(chave: K, amb?: Ambiente): Promise<OpcoesDe<K>> {
  return (await configDaParte(chave, amb)).opcoes
}

/** O estado que vale hoje (só da parte; o do portal inteiro é a parte "portal"). */
export async function estadoDaParte(chave: ChaveParte, amb?: Ambiente): Promise<EstadoParte> {
  return (await configDaParte(chave, amb)).estado
}

/** Partes desabilitadas hoje (sem a parte "portal"). */
export async function partesDesabilitadas(amb?: Ambiente): Promise<ChaveParte[]> {
  const cfg = await ler(amb)
  return CHAVES_PARTES.filter((c) => c !== "portal" && cfg.partes[c].estado === "desabilitada")
}

/** Rotas do menu das partes desabilitadas — o que sai da lateral, da barra e do Início. */
export async function rotasDesabilitadas(amb?: Ambiente): Promise<string[]> {
  return (await partesDesabilitadas(amb)).map(rotaDoMenu).filter((r): r is string => r !== null)
}

/**
 * A recusa das ações que GRAVAM em nome do associado: o texto para devolver
 * como erro, ou null quando pode gravar. Confere o portal inteiro (suspenso
 * = modo de consulta; desabilitado = fora do ar), a parte e, dentro de
 * requisição (sem `amb`), o primeiro acesso pendente da sessão real do
 * portal (src/lib/db/portal-primeiro-acesso.ts, por import dinâmico: aquele
 * módulo lê a configuração por aqui). As partes que o primeiro acesso não
 * trava: PARTES_LIVRES_DO_PRIMEIRO_ACESSO, no catálogo.
 *
 * Não use em: Sair, desligar avisos/comunicados (opt-out), contribuição
 * assistencial (direito com prazo) e cancelamentos que evitam punição — cada
 * ação decide; ver o catálogo.
 *
 * `ignorarPrimeiroAcesso`: pula só a conferência do primeiro acesso (o
 * portal e a parte continuam valendo). Para as rotas públicas fora de
 * /portal, que o portão não alcança (a oferta da lista de espera), e para o
 * pedido de desfiliação pelo Atendimento (direito do associado).
 *
 * `cfg` e `pessoa`: o que a ação ou a rota de arquivo já leu, para não ler de
 * novo (fora da renderização o cache() não divide nada). `cfg` é a
 * configuração de configDoPortal(); NUNCA vai por `amb`, cuja ausência é o
 * que liga a conferência do primeiro acesso. `pessoa`: o associado da sessão
 * real (requireSessaoPortal ou o getVisualizacaoPortal sem preview); no "Ver
 * como filiado", a conferência continua julgando o associado visto. Nas
 * páginas, não passe `pessoa`: lá o cache já divide a conta do primeiro
 * acesso com a casca, e a pessoa a faria de novo.
 *
 * `esperaPrimeiroAcesso`: o pedido espera o primeiro acesso mesmo numa parte
 * livre dele. Hoje, em Meu cadastro, pedir a conta bancária (incluir, trocar
 * ou excluir) e avisar a mudança de emprego (decisão de 15/12/2026: primeiro
 * o termo aceito e os dados completos). O resto da parte continua livre — é
 * por ela que a pessoa completa os dados — e cancelar um pedido também.
 */
export async function bloqueioDaParte(
  chave: ChaveParte,
  amb?: Ambiente,
  op: {
    ignorarPrimeiroAcesso?: boolean
    esperaPrimeiroAcesso?: boolean
    cfg?: ConfigPortal
    pessoa?: { cpf: string; filiacaoId: string }
  } = {}
): Promise<string | null> {
  const cfg = op.cfg ?? (await ler(amb))
  const geral = cfg.partes.portal
  if (geral.estado !== "habilitada") return mensagemDaSituacao("portal", geral)
  if (chave === "portal") return null
  const parte = cfg.partes[chave]
  if (parte.estado !== "habilitada") return mensagemDaSituacao(chave, parte)
  if (
    !amb &&
    !op.ignorarPrimeiroAcesso &&
    cfg.lida &&
    cfg.partes.primeiro_acesso.opcoes.exigir &&
    (op.esperaPrimeiroAcesso || !PARTES_LIVRES_DO_PRIMEIRO_ACESSO.includes(chave))
  ) {
    const { bloqueioDoPrimeiroAcesso } = await import("@/lib/db/portal-primeiro-acesso")
    return bloqueioDoPrimeiroAcesso(op.pessoa ? { pessoa: op.pessoa, cfg } : {})
  }
  return null
}

/** Só o portal inteiro: para a entrada (desabilitado barra o login). */
export async function situacaoDoPortal(amb?: Ambiente): Promise<SituacaoParte> {
  return (await ler(amb)).partes.portal
}

/**
 * Para o cartão do hub em Filiados. `lida` false com `disponivel`: a leitura
 * falhou e os números são os do padrão — o hub não mostra o indicador
 * (indicadorDoPortal devolve null) e diz que não carregou.
 */
export async function resumoDoPortal(): Promise<{
  disponivel: boolean
  lida: boolean
  portal: EstadoParte
  suspensas: number
  desabilitadas: number
}> {
  const cfg = await configDoPortal()
  const outras = CHAVES_PARTES.filter((c) => c !== "portal").map((c) => cfg.partes[c].estado)
  return {
    disponivel: cfg.disponivel,
    lida: cfg.lida,
    portal: cfg.partes.portal.estado,
    suspensas: outras.filter((e) => e === "suspensa").length,
    desabilitadas: outras.filter((e) => e === "desabilitada").length,
  }
}

// ── Escrita (painel) ────────────────────────────────────────────────────────

/** O texto da trava de versão: quem salvou a parte, e quando. */
async function recusaPorVersao(def: DefinicaoParte, gravada: SituacaoParte): Promise<{ erro: string }> {
  const autor = gravada.atualizadaPor
    ? (await nomesDosUsuarios([gravada.atualizadaPor]).catch(() => new Map<string, string>())).get(
        gravada.atualizadaPor
      )
    : undefined
  const quando = gravada.atualizadaEm ? ` em ${formatarDataHora(gravada.atualizadaEm)}` : ""
  return {
    erro: `${autor ?? "Outra pessoa"} salvou “${def.titulo}”${quando}, depois que esta página foi aberta. Recarregue a página para ver o que está valendo e refaça a sua mudança.`,
  }
}

/**
 * A gravação condicional não pegou a linha que esta requisição leu: outra
 * pessoa salvou a mesma parte no meio. Relê para dizer quem e quando.
 */
async function recusaPelaCorrida(def: DefinicaoParte, chave: ChaveParte): Promise<{ erro: string }> {
  const relida = await lerConfigPortal().catch(() => null)
  if (!relida?.lida) {
    return {
      erro: `Outra pessoa salvou “${def.titulo}” agora há pouco. Recarregue a página para ver o que está valendo e refaça a sua mudança.`,
    }
  }
  return recusaPorVersao(def, relida.partes[chave])
}

/**
 * Grava o estado e as opções de uma parte (uma linha por entidade + parte).
 * Valida aqui o que é regra, não tela: estado permitido pela parte, retorno
 * no futuro e Atendimento + O sindicato nunca desabilitados juntos. As
 * conferências são as funções puras do catálogo (conferirPedidoDaParte e
 * conferirContraOGravado), que o teste de unidade alcança; aqui ficam a
 * leitura, a frase da trava de versão (o nome do autor vem do banco) e a
 * gravação.
 *
 * `versaoLida`: quando a parte tinha sido gravada pela última vez na página
 * que enviou ("" = nunca). O formulário grava a parte INTEIRA — estado,
 * aviso, volta e opções —, então página aberta há tempo desfaria em silêncio
 * o que outra pessoa salvou depois (ex.: tirar o portal do modo de consulta
 * ao mudar só o aviso da entrada). Diferente do gravado, recusa. null = não
 * confere.
 *
 * A gravação também é condicionada à versão lida nesta requisição: update só
 * da linha com o mesmo updated_at (ou, sem ele, o mesmo created_at), e insert
 * puro para parte nunca gravada. Duas pessoas salvando a mesma parte ao mesmo
 * tempo não passam as duas: a segunda recebe a mesma recusa. Fica de fora a
 * regra Atendimento + O sindicato, que envolve duas linhas: duas pessoas
 * desabilitando uma de cada, na mesma fração de segundo, passam as duas.
 * Janela conhecida e aceita (décimos de segundo, e o efeito se desfaz
 * salvando de novo); fechá-la pediria uma função ou um gatilho no banco que
 * bloqueasse as duas linhas.
 *
 * Sem mudança (parteMudou, a mesma regra do Salvar na tela), não grava e
 * devolve `semMudanca`: regravar trocaria o autor e a data da última
 * alteração, deixaria uma linha vazia na Auditoria e faria recusar a página
 * de quem está editando a mesma parte. Compara com o que a página mostra —
 * o estado que vale hoje: depois da volta automática, salvar "Habilitada"
 * não grava (a linha antiga fica, sem efeito para o associado). Parte nunca
 * gravada compara com o padrão e continua "Nunca alterada".
 */
export async function salvarParte(p: {
  parte: ChaveParte
  estado: EstadoParte
  mensagem: string | null
  retornoPrevisto: string | null
  opcoes: unknown
  usuarioId: string
  versaoLida?: string | null
}): Promise<{ erro?: string; campo?: string; semMudanca?: boolean }> {
  const def = definicaoDaParte(p.parte)
  const recusaDoPedido = conferirPedidoDaParte({
    parte: p.parte,
    estado: p.estado,
    retornoPrevisto: p.retornoPrevisto,
    hoje: hojeSP(),
  })
  if (recusaDoPedido) return recusaDoPedido
  const habilitada = p.estado === "habilitada"
  const retorno = voltaDoPedido(p.estado, p.retornoPrevisto)
  const mensagem = habilitada ? null : p.mensagem?.trim().slice(0, 600) || null

  const atual = await lerConfigPortal()
  // Falta a migração da tabela portal_partes.
  if (!atual.disponivel) return { erro: avisoIndisponivel("A Área do associado") }
  // Leitura que falhou devolve o padrão: gravar por cima religaria, sem aviso,
  // uma parte desligada, e as regras abaixo seriam conferidas contra o padrão.
  if (!atual.lida) {
    return { erro: "Não foi possível ler a configuração atual do portal. Recarregue a página e tente de novo." }
  }
  const gravada = atual.partes[p.parte]
  const outra = outraParteDoCanal(p.parte)
  const recusaDoGravado = conferirContraOGravado({
    parte: p.parte,
    estado: p.estado,
    versaoLida: p.versaoLida,
    atualizadaEm: gravada.atualizadaEm,
    estadoDaOutraParteDoCanal: outra ? atual.partes[outra].estado : null,
  })
  if (recusaDoGravado === "versao") return recusaPorVersao(def, gravada)
  if (recusaDoGravado) return recusaDoGravado

  const opcoes = normalizarOpcoes(p.parte, p.opcoes)
  const mudou = parteMudou(
    p.parte,
    {
      estado: gravada.estado,
      mensagem: gravada.mensagem,
      // Como o formulário recebe: a volta já passada não volta ao campo.
      retornoPrevisto: gravada.estado === gravada.estadoGravado ? gravada.retornoPrevisto : null,
      opcoes: gravada.opcoes,
    },
    { estado: p.estado, mensagem, retornoPrevisto: retorno, opcoes }
  )
  if (!mudou) return { semMudanca: true }

  const admin = await createAdminClient()
  const tenant = await tenantAtual()
  const valores = {
    estado: p.estado,
    mensagem,
    retorno_previsto: retorno,
    opcoes,
    atualizada_por: p.usuarioId,
    updated_at: new Date().toISOString(),
  }
  // Grava só por cima da linha que esta requisição leu (a versão conferida
  // acima): no meio, entre a leitura e a gravação, outra pessoa pode ter
  // salvo a mesma parte (molde de hospedagem-garantida.ts).
  let error: { code?: string; message?: string } | null
  if (gravada.atualizadaEm === null) {
    // Parte nunca gravada: insert puro. Quem gravou no meio esbarra no índice
    // único (entidade + parte, ux_portal_partes_emp_parte).
    const { error: erroInsert } = await admin
      .from("portal_partes")
      .insert({ emp_proprietaria_id: tenant, parte: p.parte, ...valores })
    error = erroInsert
    if (error?.code === "23505") return recusaPelaCorrida(def, p.parte)
  } else {
    let gravacao = admin
      .from("portal_partes")
      .update(valores)
      .eq("emp_proprietaria_id", tenant)
      .eq("parte", p.parte)
    // A versão é o updated_at; linha que nunca o teve vale pelo created_at
    // (lerConfigPortal) — só .eq("updated_at") recusaria essa linha para sempre.
    gravacao = gravada.versaoPelaCriacao
      ? gravacao.is("updated_at", null).eq("created_at", gravada.atualizadaEm)
      : gravacao.eq("updated_at", gravada.atualizadaEm)
    const { data, error: erroUpdate } = await gravacao.select("id")
    error = erroUpdate
    if (!error && !data?.length) return recusaPelaCorrida(def, p.parte)
  }
  if (error) {
    // Falta a migração da tabela portal_partes.
    return { erro: esquemaAusente(error) ? avisoIndisponivel("A Área do associado") : mensagemErro(error) }
  }
  return {}
}
