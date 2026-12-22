import "server-only"

import {
  CRITERIOS_DESCRICAO_PADRAO,
  origemDoTipo,
  PARAMETRO_JUSTIFICATIVA,
  REGRAS_AUDITORIA,
  type OrigemOrdem,
  type Severidade,
} from "@/lib/auditoria-regras-catalogo"
import { JUSTIFICATIVA_MINIMA, motivoJustificativaFraca, type Apontamento, type OrdemRelacionada } from "@/lib/auditoria-confirmacao"
import { contaConferida } from "@/lib/bancos"
import { mesmoTitular, validarCnpj, validarCpf } from "@/lib/cpf"
import { regrasConfiguradas, type RegraConfigurada } from "@/lib/db/auditoria-regras"
import { avisarOrdensEmAutorizacao, depoisDaResposta } from "@/lib/db/avisos"
import { conferirNotaDaOrdem, notaGuardada } from "@/lib/db/nota-leitura"
import { rotuloNota, type NotaLida } from "@/lib/nota-conferencia"
import { esquemaAusente, hojeSP } from "@/lib/db/comum"
import { FORMA_PAGA_NO_ATO } from "@/lib/db/financeiro"
import { completarFormaPadrao, destinoDaForma, faltaDestinoBancario } from "@/lib/db/ordens-destino"
import {
  registrarEvento,
  SITUACAO_AGUARDANDO_DOCUMENTO,
  SITUACAO_EM_AUTORIZACAO,
  usuarioDaTrilha,
} from "@/lib/db/ordens-ciclo"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { DIAS_VENCIMENTO_ANTIGO, vencimentoAntigo } from "@/lib/ordens-vencimento"
import { gerarJsonIA } from "@/lib/ia"
import { periodoDaDescricao } from "@/lib/locacao-periodo"
import { ehDispensa } from "@/lib/compras-cotacao-direta"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * VERIFICAÇÃO NA CRIAÇÃO das ordens de pagamento. Todo gatilho que cria ordem
 * passa por `inserirOrdensVerificadas`: as regras da origem (configuradas em
 * Financeiro → Auditoria das ordens) são conferidas sobre a linha que vai ser
 * gravada. Regra "bloquear" que falha impede a criação; "alertar" cria a
 * ordem e registra o alerta; "aceitar" não verifica. O resultado de cada
 * verificação fica em `ordens_pagamento_verificacoes`.
 *
 * CONFIRMAÇÃO (03/10/2026 — Compras, RPA e Contratos): com `ctx.confirmacao`,
 * nada é gravado enquanto houver apontamento que quem registra não viu. O
 * gatilho desfaz o que já fez e devolve os `apontamentos` para a tela de
 * confirmação: quem registra ajusta (e a análise roda de novo) ou confirma os
 * alertas — os códigos confirmados voltam em `confirmacao.codigos`. Bloqueio
 * nunca se confirma: só some ajustando.
 */

type Linha = Record<string, unknown>

const CODIGOS_DO_CATALOGO = new Set(REGRAS_AUDITORIA.map((r) => r.codigo))

/** Dados da origem que não estão na linha da ordem. */
export type ContextoVerificacao = {
  /** Diária: início do período. */
  dataInicio?: string | null
  /** Multa: condutor infrator (presente = regra se aplica). */
  condutorId?: string | null
  /** Reembolso: comprovante da despesa (presente = regra se aplica). */
  comprovante?: string | null
  /** Hospedagem: a nota fica na fatura, não na ordem. Tributo: a guia. */
  notaFiscal?: string | null
  /** Contrato/ajuda: o que a IA leu na nota anexada agora. Sem o contexto, vale a leitura guardada na trilha. */
  notaLida?: NotaLida | null
  /**
   * Tributo: a guia ainda não está ligada à ordem quando ela é criada. Sem o
   * contexto (reavaliação), as regras leem a guia de tributo_lancamento_id.
   */
  tributo?: { tributoId: string; competenciaInicio: string; valorEsperado: number | null; guiaId: string | null }
  /**
   * Fluxo com tela de confirmação: os alertas que quem registra já viu e
   * aceitou. Presente (mesmo vazio) = alerta não confirmado impede a gravação.
   */
  confirmacao?: Confirmacao
}

export type { Apontamento }

/** Os códigos de alerta confirmados por quem registra (e, desde 17/11/2026, por quê). */
export type Confirmacao = {
  codigos: string[]
  justificativas?: Record<string, string>
  /** Fluxo sem tela (aceita os alertas sozinho): não há a quem pedir justificativa. */
  semJustificativa?: boolean
}


/** Lê a confirmação do formulário (campo oculto "confirmados", códigos por vírgula). */
export function lerConfirmacao(fd: FormData): Confirmacao {
  const bruto = String(fd.get("confirmados") ?? "")
  const justificativas: Record<string, string> = {}
  try {
    const j = JSON.parse(String(fd.get("justificativas") ?? "") || "{}") as Record<string, unknown>
    for (const [k, v] of Object.entries(j)) if (typeof v === "string" && v.trim()) justificativas[k] = v.trim().slice(0, 500)
  } catch {
    // Campo ausente ou adulterado: sem justificativas.
  }
  return { codigos: bruto.split(",").map((c) => c.trim()).filter(Boolean), justificativas }
}

/** As falhas de um lote, uma por regra (parcelas repetem a mesma). */
function apontamentosDe(
  resultados: ResultadoVerificacao[][],
  confirmacao: Confirmacao,
  /** Descrições das ordens: justificativa que só as repete não vale (23/11/2026). */
  descricoes: (string | null | undefined)[] = []
): Apontamento[] {
  const vistos = new Map<string, Apontamento>()
  for (const lista of resultados) {
    for (const v of lista) {
      if (v.status !== "falha" || vistos.has(v.codigo)) continue
      const bloqueia = v.severidade === "bloquear"
      const pedeJustificativa = !bloqueia && v.justificar !== false
      const justificativa = confirmacao.justificativas?.[v.codigo]
      const recusada =
        pedeJustificativa && !confirmacao.semJustificativa && justificativa
          ? motivoJustificativaFraca(justificativa, descricoes)
          : null
      vistos.set(v.codigo, {
        codigo: v.codigo,
        titulo: v.titulo,
        detalhe: v.detalhe,
        bloqueia,
        // Regra que pede justificativa só vale como confirmada com ela.
        confirmado:
          !bloqueia &&
          confirmacao.codigos.includes(v.codigo) &&
          (!pedeJustificativa ||
            confirmacao.semJustificativa === true ||
            ((justificativa?.length ?? 0) >= JUSTIFICATIVA_MINIMA && !recusada)),
        pedeJustificativa,
        ...(justificativa ? { justificativa } : {}),
        ...(recusada ? { justificativaRecusada: recusada } : {}),
        ...(v.relacionadas?.length ? { relacionadas: v.relacionadas } : {}),
      })
    }
  }
  return [...vistos.values()]
}

/** As justificativas dos alertas desta ordem, para o evento "verificada". */
function justificativasDosAlertas(
  confirmacao: Confirmacao,
  lista: ResultadoVerificacao[]
): { justificativas?: Record<string, string> } {
  const j = Object.fromEntries(
    lista
      .filter((v) => v.status === "falha" && confirmacao.justificativas?.[v.codigo])
      .map((v) => [v.codigo, confirmacao.justificativas![v.codigo]])
  )
  return Object.keys(j).length ? { justificativas: j } : {}
}

/** Há o que mostrar antes de gravar? (bloqueio, ou alerta ainda não confirmado) */
function precisaConfirmar(apontamentos: Apontamento[]): boolean {
  return apontamentos.some((a) => a.bloqueia || !a.confirmado)
}

export type StatusVerificacao = "ok" | "falha" | "na"

export type ResultadoVerificacao = {
  codigo: string
  titulo: string
  severidade: Severidade
  status: StatusVerificacao
  detalhe: string
  /** Confirmar sem ajustar pede justificativa (padrão: sim). */
  justificar?: boolean
  /** Ordens citadas pelo alerta (duplicidade), para a tela de confirmação. */
  relacionadas?: OrdemRelacionada[]
}

const t = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null)
const n = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null
  const x = Number(v)
  return Number.isFinite(x) ? x : null
}
const digitos = (v: string | null) => (v ?? "").replace(/\D/g, "")

function documentoValido(d: string): boolean {
  return d.length === 11 ? validarCpf(d) : d.length === 14 ? validarCnpj(d) : false
}

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + dias)
  return d.toISOString().slice(0, 10)
}

function diasEntre(de: string, ate: string): number {
  return Math.round((new Date(`${ate}T12:00:00`).getTime() - new Date(`${de}T12:00:00`).getTime()) / 864e5)
}

/** Chave Pix de dentro de um BR Code (EMV: campo 26, subcampo 01). */
export function chaveDoBrCode(payload: string): string | null {
  const ler = (s: string): Map<string, string> => {
    const m = new Map<string, string>()
    let i = 0
    while (i + 4 <= s.length) {
      const id = s.slice(i, i + 2)
      const tam = Number(s.slice(i + 2, i + 4))
      if (!Number.isFinite(tam)) break
      m.set(id, s.slice(i + 4, i + 4 + tam))
      i += 4 + tam
    }
    return m
  }
  const conta = ler(payload.replace(/\s/g, "")).get("26")
  return conta ? (ler(conta).get("01") ?? null) : null
}

/** A chave é um CPF/CNPJ? Devolve os dígitos, senão null. */
function chaveComoDocumento(chave: string, tipo: string | null): string | null {
  if (/@/.test(chave) || /^\+/.test(chave.trim())) return null
  const d = digitos(chave)
  if (tipo && /cpf|cnpj/i.test(tipo)) return d || null
  if (/^[\d.\-/\s]+$/.test(chave) && documentoValido(d)) return d
  return null
}

/** Cache de consultas de uma verificação (uma ordem ou um lote). */
function cache() {
  const m = new Map<string, Promise<Linha | null>>()
  return async (tabela: string, id: unknown): Promise<Linha | null> => {
    const s = t(id)
    if (!s) return null
    const k = `${tabela}:${s}`
    if (!m.has(k)) {
      m.set(
        k,
        (async () => {
          const admin = await createAdminClient()
          const { data } = await admin.from(tabela).select("*").eq("id", s).maybeSingle()
          return (data as Linha | null) ?? null
        })()
      )
    }
    return m.get(k)!
  }
}

const SISTEMA_DESCRICAO = `Você audita ordens de pagamento de um sindicato. Avalie se a DESCRIÇÃO da despesa atende aos critérios mínimos informados — como faria um auditor: ela precisa se sustentar sozinha para quem autoriza o pagamento e para a auditoria.
Seja objetivo. Não exija o que os critérios não pedem. Considere o tipo da ordem e o valor.
Devolva um JSON com: "atende" (true/false), "faltando" (lista curta do que falta, vazia se atende) e "comentario" (uma frase).`

/**
 * Pareceres recentes da IA (30 min, por instância): quem vê o alerta e
 * confirma reenvia a mesma compra — a análise roda de novo sem nova chamada.
 */
const PARECERES_IA = new Map<string, { em: number; parecer: { status: StatusVerificacao; detalhe: string } }>()
const PARECER_IA_MS = 30 * 60 * 1000

async function avaliarDescricaoIA(
  descricao: string,
  criterios: string,
  tipo: string,
  valor: number | null,
  /** Compra de projeto (26/11/2026): a finalidade é a do projeto — não se cobra. */
  projeto: string | null = null
): Promise<{ status: StatusVerificacao; detalhe: string }> {
  const chave = JSON.stringify([await tenantAtual(), descricao, criterios, tipo, valor, projeto])
  const guardado = PARECERES_IA.get(chave)
  if (guardado && Date.now() - guardado.em < PARECER_IA_MS) return guardado.parecer
  const parecer = await consultarIA(descricao, criterios, tipo, valor, projeto)
  // Falha da IA não fica guardada: a próxima análise tenta de novo.
  if (parecer.status !== "na") {
    if (PARECERES_IA.size > 500) PARECERES_IA.clear()
    PARECERES_IA.set(chave, { em: Date.now(), parecer })
  }
  return parecer
}

async function consultarIA(
  descricao: string,
  criterios: string,
  tipo: string,
  valor: number | null,
  projeto: string | null = null
): Promise<{ status: StatusVerificacao; detalhe: string }> {
  const { dados, erro } = await gerarJsonIA({ processo: "financeiro.ordens_verificacao",
    system: SISTEMA_DESCRICAO,
    prompt: [
      `Critérios mínimos: ${criterios}`,
      `Tipo da ordem: ${tipo}`,
      `Valor: ${valor === null ? "—" : formatarMoeda(valor)}`,
      `Descrição: ${descricao}`,
      ...(projeto
        ? [
            `Compra vinculada ao projeto "${projeto}". A finalidade é a do projeto: NÃO aponte falta de finalidade, justificativa ou "para quê" — avalie só o restante dos critérios (o quê, a quantidade…).`,
          ]
        : []),
    ].join("\n"),
  })
  if (erro || !dados) return { status: "na", detalhe: `IA indisponível — não avaliada (${erro ?? "sem resposta"}).` }
  const faltando = Array.isArray(dados.faltando) ? dados.faltando.map(String).filter(Boolean) : []
  const comentario = typeof dados.comentario === "string" ? dados.comentario : ""
  return dados.atende === true
    ? { status: "ok", detalhe: comentario || "A descrição atende aos critérios." }
    : { status: "falha", detalhe: `${faltando.length ? `Falta: ${faltando.join("; ")}.` : ""} ${comentario}`.trim() }
}

/**
 * A regra "Qualidade da descrição (IA)" das compras, como a entidade a
 * configurou (17/11/2026): o "Melhorar com IA" do cadastro redige com estes
 * critérios e a conferência antes de gravar usa a mesma régua da auditoria.
 */
export async function regraDescricaoCompras(): Promise<{ ativa: boolean; criterios: string; valorMinimo: number }> {
  const regra = (await regrasConfiguradas("compras")).find((r) => r.regra.codigo === "descricao_ia")
  const criterios = String(regra?.parametros.criterios || CRITERIOS_DESCRICAO_PADRAO)
  const valorMinimo = Number(regra?.parametros.valor_minimo) || 0
  return { ativa: !!regra && regra.severidade !== "aceitar", criterios, valorMinimo }
}

/**
 * Confere a descrição de uma compra ainda não gravada, com os critérios e o
 * parecer (em cache) da auditoria. "na" quando a regra está desligada, o valor
 * fica abaixo do mínimo ou a IA não respondeu.
 */
export async function conferirDescricaoCompra(
  descricao: string,
  valor: number | null,
  projeto: string | null = null
): Promise<{ status: StatusVerificacao; detalhe: string }> {
  const { ativa, criterios, valorMinimo } = await regraDescricaoCompras()
  if (!ativa) return { status: "na", detalhe: "A auditoria não avalia a descrição." }
  if (valor !== null && valor < valorMinimo) return { status: "na", detalhe: `Abaixo de ${formatarMoeda(valorMinimo)} — não avaliada.` }
  return avaliarDescricaoIA(descricao, criterios, "Compras", valor, projeto)
}

/** A descrição-base avaliada pela IA (sem o "parcela x/y" do lote nem o "(pagamento n)" da compra). */
function chaveDaDescricao(descricao: string): string {
  return descricao
    .replace(/parcela \d+\/\d+.*$/i, "")
    .replace(/\s*\(pagamento \d+\)\s*$/i, "")
    .trim()
}

const PALAVRAS_VAZIAS = new Set(["ltda", "me", "epp", "eireli", "sa", "s", "a", "de", "da", "do", "das", "dos", "e", "cia", "mei", "slu"])

function palavras(nome: string): string[] {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((p) => p.length > 1 && !PALAVRAS_VAZIAS.has(p) && !/^\d+$/.test(p))
}

/**
 * O titular da conta é o favorecido? CPF/CNPJ no texto do titular decide;
 * senão, os nomes: ao menos 60% das palavras de um contidas no outro (cobre
 * "MARIA SILVA" × "Maria da Silva Souza" e razão social × fantasia).
 * null = sem como comparar.
 */
function titularConfere(titular: string, nomes: string[], docFavorecido: string | null): boolean | null {
  const doc = (titular.match(/\d[\d./-]{9,}\d/)?.[0] ?? "").replace(/\D/g, "")
  if ((doc.length === 11 || doc.length === 14) && docFavorecido) return mesmoTitular(doc, docFavorecido)
  const dele = palavras(titular)
  if (dele.length === 0 || nomes.length === 0) return null
  return nomes.some((nome) => {
    const fav = palavras(nome)
    if (fav.length === 0) return false
    const emComum = dele.filter((p) => fav.includes(p)).length
    return emComum / Math.min(dele.length, fav.length) >= 0.6
  })
}

async function verificarLinha(
  linha: Linha,
  regras: RegraConfigurada[],
  ctx: ContextoVerificacao,
  buscar: ReturnType<typeof cache>,
  memoIA: Map<string, { status: StatusVerificacao; detalhe: string }>
): Promise<ResultadoVerificacao[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const hoje = hojeSP()
  const tipo = t(linha.tipo) ?? ""
  const valor = n(linha.valor_inicial_cobranca)
  const venc = t(linha.vencimento)
  const fornId = t(linha.beneficiario_fornecedor_id) ?? t(linha.fornecedor_id)
  const usuarioId = t(linha.beneficiario_usuario_id)

  const fornecedor = fornId ? await buscar("empresa", fornId) : null
  const usuario = usuarioId ? await buscar("usuarios", usuarioId) : null
  const docFavorecido = digitos(t(fornecedor?.cnpj_cpf) ?? t(usuario?.cpf) ?? t(linha.beneficiario_doc_avulso))

  const saida: ResultadoVerificacao[] = []
  for (const { regra, severidade, parametros: p } of regras) {
    const r = (status: StatusVerificacao, detalhe: string, relacionadas?: OrdemRelacionada[]) =>
      saida.push({
        codigo: regra.codigo,
        titulo: regra.titulo,
        severidade,
        status,
        detalhe,
        justificar: p[PARAMETRO_JUSTIFICATIVA] !== false,
        ...(relacionadas?.length ? { relacionadas } : {}),
      })

    switch (regra.codigo) {
      case "favorecido_documento": {
        if (!docFavorecido) r("falha", "Favorecido sem CPF/CNPJ no cadastro.")
        else if (!documentoValido(docFavorecido)) r("falha", `CPF/CNPJ inválido (${docFavorecido}).`)
        else r("ok", "CPF/CNPJ válido.")
        break
      }
      case "fornecedor_bloqueado": {
        if (!fornecedor) r("na", "A ordem não é para um fornecedor.")
        else if (fornecedor.fornecedor_bloqueado === true || fornecedor.bloqueado === true) r("falha", "O fornecedor está BLOQUEADO no cadastro.")
        else r("ok", "Fornecedor ativo.")
        break
      }
      case "fornecedor_recente": {
        const criado = t(fornecedor?.created_at)?.slice(0, 10)
        const dias = n(p.dias) ?? 30
        const minimo = n(p.valor_minimo) ?? 0
        if (!fornecedor || !criado) r("na", "Sem data de cadastro do fornecedor.")
        else if (minimo > 0 && valor !== null && valor < minimo) r("na", `Abaixo de ${formatarMoeda(minimo)} — não avaliada.`)
        else if (diasEntre(criado, hoje) < dias) r("falha", `Fornecedor cadastrado em ${formatarData(criado)}, há ${diasEntre(criado, hoje)} dia(s).`)
        else r("ok", `Cadastrado em ${formatarData(criado)}.`)
        break
      }
      case "pix_divergente": {
        let chave: string | null = null
        let tipoChave: string | null = null
        const db = await buscar("dados_bancarios", linha.dados_bancarios_id)
        if (db && t(db.pix)) {
          chave = t(db.pix)
          tipoChave = t(db.pix_tipo)
        } else if (t(linha.pix_codigo)) {
          const c = t(linha.pix_codigo)!
          chave = c.replace(/\s/g, "").startsWith("000201") ? chaveDoBrCode(c) : c
        }
        if (!chave) {
          r("na", /pix/i.test(t(linha.forma_pagamento) ?? "") ? "Pagamento por Pix sem chave informada na ordem." : "A ordem não tem chave Pix.")
          break
        }
        const doc = chaveComoDocumento(chave, tipoChave)
        if (doc) {
          if (!docFavorecido) r("falha", `Chave Pix ${doc}, mas o favorecido não tem CPF/CNPJ para comparar.`)
          else if (doc === docFavorecido) r("ok", "A chave Pix é o CPF/CNPJ do favorecido.")
          else r("falha", `A chave Pix (${doc}) é de outro CPF/CNPJ — o favorecido é ${docFavorecido}.`)
        } else if (p.exigir_documento === true) {
          r("falha", `A chave Pix (${chave}) não é o CPF/CNPJ do favorecido.`)
        } else {
          r("ok", "Chave de e-mail, telefone ou aleatória — não comparável com o CPF/CNPJ.")
        }
        break
      }
      case "sem_centro_custo": {
        r(t(linha.centro_custo_despesa_id) ? "ok" : "falha", t(linha.centro_custo_despesa_id) ? "Informado." : "Sem centro de custo da despesa.")
        break
      }
      case "duplicidade": {
        if (valor === null || (!fornId && !usuarioId)) {
          r("na", "Sem valor ou favorecido para comparar.")
          break
        }
        const dias = n(p.dias) ?? 7
        const base = venc ?? hoje
        let q = admin
          .from("ordens_pagamento")
          .select("id, codigo, descricao, vencimento, situacao, valor_inicial_cobranca")
          .eq("emp_proprietaria_id", emp)
          .eq("valor_inicial_cobranca", valor)
          .not("situacao", "in", '("Cancelada","Estornado")')
          .not("excluido", "is", true)
          .gte("vencimento", somarDias(base, -dias))
          .lte("vencimento", somarDias(base, dias))
        // Reverificação de uma ordem já gravada: ela mesma não é duplicidade.
        if (t(linha.id)) q = q.neq("id", t(linha.id)!)
        q = fornId ? q.eq("beneficiario_fornecedor_id", fornId) : q.eq("beneficiario_usuario_id", usuarioId!)
        const { data } = await q.limit(5)
        const parecidas = (data ?? []) as Linha[]
        // Compra (23/11/2026): também pela DATA DA COMPRA. A compra lançada dias
        // depois tem vencimento novo e escapava (táxi de 06/11 lançado em 23/11
        // não encontrava o outro táxi de 06/11, de mesmo valor).
        const proc = await buscar("compras_solicitacoes", linha.processo_compra_id)
        const dataCompra = t(proc?.compra_data)
        if (proc && dataCompra) {
          const { data: compras } = await admin
            .from("compras_solicitacoes")
            .select("id")
            .eq("emp_proprietaria_id", emp)
            .eq("cancelado", false)
            .neq("id", String(proc.id))
            .gte("compra_data", somarDias(dataCompra, -dias))
            .lte("compra_data", somarDias(dataCompra, dias))
            .limit(1000)
          const ids = (compras ?? []).map((c) => String(c.id))
          for (let i = 0; i < ids.length && parecidas.length < 5; i += 200) {
            let qc = admin
              .from("ordens_pagamento")
              .select("id, codigo, descricao, vencimento, situacao, valor_inicial_cobranca")
              .eq("emp_proprietaria_id", emp)
              .eq("valor_inicial_cobranca", valor)
              .not("situacao", "in", '("Cancelada","Estornado")')
              .not("excluido", "is", true)
              .in("processo_compra_id", ids.slice(i, i + 200))
            if (t(linha.id)) qc = qc.neq("id", t(linha.id)!)
            qc = fornId ? qc.eq("beneficiario_fornecedor_id", fornId) : qc.eq("beneficiario_usuario_id", usuarioId!)
            const { data: pelaCompra } = await qc.limit(5)
            for (const o of (pelaCompra ?? []) as Linha[]) {
              if (parecidas.length < 5 && !parecidas.some((x) => String(x.id) === String(o.id))) parecidas.push(o)
            }
          }
        }
        const cods = parecidas.map((o) => t(o.codigo)).filter(Boolean)
        // As parecidas vão junto, para a tela de confirmação mostrar lado a lado (17/11/2026).
        const relacionadas: OrdemRelacionada[] = parecidas.map((o) => ({
          id: String(o.id),
          codigo: t(o.codigo),
          descricao: t(o.descricao),
          vencimento: t(o.vencimento),
          situacao: t(o.situacao),
          valor: n(o.valor_inicial_cobranca),
        }))
        r(
          parecidas.length ? "falha" : "ok",
          parecidas.length
            ? `Mesmo favorecido e valor em ±${dias} dias${dataCompra ? " (do vencimento ou da data da compra)" : ""}: ${cods.join(", ") || "(sem código)"}.`
            : "Nenhuma ordem parecida.",
          relacionadas
        )
        break
      }
      case "vencimento_distante": {
        const limite = n(p.dias) ?? 120
        if (!venc) r("na", "A ordem não tem vencimento.")
        else if (venc > somarDias(hoje, limite)) r("falha", `Vencimento ${formatarData(venc)} — mais de ${limite} dias à frente. Confira o ano.`)
        else r("ok", `Vence em ${formatarData(venc)}.`)
        break
      }
      case "vencimento_ano": {
        const limite = n(p.dias) ?? DIAS_VENCIMENTO_ANTIGO
        if (!venc) r("na", "A ordem não tem vencimento.")
        else if (vencimentoAntigo(venc, hoje, limite)) r("falha", `Vencimento ${formatarData(venc)} — mais de ${limite} dias atrás. Confira o ano.`)
        else r("ok", `Vence em ${formatarData(venc)}.`)
        break
      }
      case "vencimento_passado": {
        const tol = n(p.tolerancia) ?? 3
        const pagaEm = t(linha.data_pagamento)?.slice(0, 10) ?? null
        if (!venc) r("na", "A ordem não tem vencimento.")
        // Dinheiro é pago no ato da compra: a data é a da compra, não atraso.
        else if (t(linha.forma_pagamento) === FORMA_PAGA_NO_ATO) r("na", "Dinheiro — pago no ato da compra.")
        // Já paga (26/11/2026): na reavaliação de ordem paga e na regularização
        // lançada depois do pagamento, o vencimento passado é o do pagamento
        // feito, não atraso. A tolerância (padrão 3 dias) cobre a compra lançada
        // logo depois de vencer — ~80 dos 183 alertas desde 01/10.
        else if (pagaEm || t(linha.situacao) === "Paga")
          r("na", `Já paga${pagaEm ? ` em ${formatarData(pagaEm)}` : ""} — lançada depois do pagamento.`)
        else if (venc < somarDias(hoje, -tol)) r("falha", `Vencimento ${formatarData(venc)} já passou.`)
        else r("ok", `Vence em ${formatarData(venc)}.`)
        break
      }
      case "descricao_ia": {
        const minimo = n(p.valor_minimo) ?? 0
        const descricao = t(linha.descricao)
        if (!descricao) {
          r("falha", "A ordem não tem descrição.")
          break
        }
        if (valor !== null && valor < minimo) {
          r("na", `Abaixo de ${formatarMoeda(minimo)} — não avaliada.`)
          break
        }
        // Compra de projeto (26/11/2026): a finalidade é a do projeto — a IA
        // recebe o nome dele e não cobra a finalidade na descrição.
        const procIA = t(linha.processo_compra_id) ? await buscar("compras_solicitacoes", linha.processo_compra_id) : null
        const projetoId = t(linha.projeto_id) ?? t(procIA?.solicitacao_projeto_id)
        const projeto = projetoId ? await buscar("projeto", projetoId) : null
        const nomeProjeto = t(projeto?.descricao_sumaria)
        // Parcelas de um lote têm a mesma descrição-base: avalia uma vez.
        const chaveMemo = `${chaveDaDescricao(descricao)}|${nomeProjeto ?? ""}`
        if (!memoIA.has(chaveMemo)) {
          memoIA.set(chaveMemo, await avaliarDescricaoIA(descricao, String(p.criterios || CRITERIOS_DESCRICAO_PADRAO), tipo, valor, nomeProjeto))
        }
        const v = memoIA.get(chaveMemo)!
        r(v.status, v.detalhe)
        break
      }
      case "proposta_unica": {
        const proc = await buscar("compras_solicitacoes", linha.processo_compra_id)
        if (!proc || proc.aquisicao_direta !== false) {
          r("na", "Não é compra pelo setor de Aquisição.")
          break
        }
        // Conta fornecedores, não propostas: duas do mesmo fornecedor (versões,
        // marcas) não são cotação.
        const { data: props } = await admin
          .from("compras_propostas")
          .select("fornecedor_id")
          .eq("processo_compra_id", String(proc.id))
        const count = (props ?? []).length
        const fornecedores = new Set((props ?? []).map((x, i) => (x.fornecedor_id as string | null) ?? `sem-${i}`)).size
        const limite = n(p.valor) ?? 0
        const unica = count > 1 ? `${count} propostas, todas do mesmo fornecedor,` : "Uma só proposta"
        if (fornecedores > 1) r("ok", count > fornecedores ? `${count} propostas de ${fornecedores} fornecedores.` : `${count} propostas.`)
        else if (valor !== null && valor > limite) {
          const porque = t(proc.proposta_unica_justificativa)
          r(
            "falha",
            `${unica} para ${formatarMoeda(valor)} — aceito até ${formatarMoeda(limite)}.${porque ? ` Justificativa do comprador: ${porque}` : " Sem justificativa registrada."}`
          )
        }
        else r("ok", `${unica}, dentro do limite de ${formatarMoeda(limite)}.`)
        break
      }
      case "fracionamento": {
        // Só aquisição direta: a compra cotada pelo setor de Aquisição não é fracionamento.
        const proc = await buscar("compras_solicitacoes", linha.processo_compra_id)
        if (proc && proc.aquisicao_direta === false) {
          r("na", "Compra cotada pelo setor de Aquisição.")
          break
        }
        if (valor === null || !fornId) {
          r("na", "Sem valor ou fornecedor para comparar.")
          break
        }
        // Marketplace reúne vendedores diferentes: somar a plataforma não indica fracionamento.
        if (fornecedor?.marketplace === true) {
          r("na", "Marketplace: cada compra é de um vendedor.")
          break
        }
        const limiteDireta = n(regras.find((x) => x.regra.codigo === "direta_limite")?.parametros.valor) ?? 0
        const limite = (n(p.valor) ?? 0) > 0 ? (n(p.valor) as number) : limiteDireta
        if (!(limite > 0)) {
          r("na", "Sem limite configurado.")
          break
        }
        if (valor > limite) {
          r("na", `A compra sozinha já passa de ${formatarMoeda(limite)} (regra da aquisição direta).`)
          break
        }
        const dias = n(p.dias) ?? 30
        const depto = t(linha.departamento_id)
        let q = admin
          .from("ordens_pagamento")
          .select("id, codigo, valor_inicial_cobranca, processo_compra_id, created_at")
          .eq("emp_proprietaria_id", emp)
          .in("tipo", ["Compras", "Aquisição direta pelo Departamento"])
          .eq("beneficiario_fornecedor_id", fornId)
          .not("situacao", "in", '("Cancelada","Estornado")')
          .not("excluido", "is", true)
          .gte("created_at", `${somarDias(hoje, -dias)}T00:00:00-03:00`)
          .limit(200)
        if (t(linha.id)) q = q.neq("id", t(linha.id)!)
        q = depto ? q.eq("departamento_id", depto) : q.is("departamento_id", null)
        const { data: outras } = await q
        // Parcelas da mesma compra não são outra compra.
        const meuProc = t(linha.processo_compra_id)
        const deOutrasCompras = ((outras ?? []) as Linha[]).filter((o) => !meuProc || t(o.processo_compra_id) !== meuProc)
        let soma = valor
        const cods: string[] = []
        for (const o of deOutrasCompras) {
          const pid = t(o.processo_compra_id)
          if (pid) {
            const po = await buscar("compras_solicitacoes", pid)
            if (po && po.aquisicao_direta === false) continue
          }
          soma += n(o.valor_inicial_cobranca) ?? 0
          if (t(o.codigo)) cods.push(t(o.codigo)!)
        }
        if (cods.length > 0 && soma > limite) {
          r(
            "falha",
            `Com esta, ${cods.length + 1} compras do mesmo fornecedor para o departamento em ${dias} dias somam ${formatarMoeda(soma)}, acima de ${formatarMoeda(limite)}: ${cods.slice(0, 6).join(", ")}${cods.length > 6 ? "…" : ""}.`
          )
        } else {
          r("ok", cods.length ? `${cods.length + 1} compras somam ${formatarMoeda(soma)} em ${dias} dias — dentro de ${formatarMoeda(limite)}.` : "Nenhuma outra compra do fornecedor para o departamento na janela.")
        }
        break
      }
      case "direta_limite": {
        const proc = await buscar("compras_solicitacoes", linha.processo_compra_id)
        const limite = n(p.valor) ?? 0
        if (!proc || proc.aquisicao_direta !== true) r("na", "Não é aquisição direta.")
        else if (valor !== null && valor > limite) {
          // Acima do limite (25/11/2026): com orçamentos de outros fornecedores
          // (propostas do processo), está cotada; com a dispensa, o alerta
          // segue com o motivo — já explicado, não pede justificativa de novo.
          const { data: props } = await admin
            .from("compras_propostas")
            .select("fornecedor_id")
            .eq("processo_compra_id", String(proc.id))
          const fornecedores = new Set((props ?? []).map((x) => x.fornecedor_id as string | null).filter(Boolean)).size
          const dispensa = ehDispensa(t(proc.proposta_unica_justificativa)) ? t(proc.proposta_unica_justificativa) : null
          if (fornecedores > 1) {
            r("ok", `Acima de ${formatarMoeda(limite)}, cotada: ${fornecedores - 1} orçamento(s) de outros fornecedores.`)
          } else if (dispensa) {
            r("falha", `Aquisição direta de ${formatarMoeda(valor)} — aceita até ${formatarMoeda(limite)}. ${dispensa}`)
            saida[saida.length - 1].justificar = false
          } else {
            r("falha", `Aquisição direta de ${formatarMoeda(valor)} — aceita até ${formatarMoeda(limite)}. Sem orçamentos de outros fornecedores nem motivo de dispensa.`)
          }
        } else r("ok", `Dentro do limite de ${formatarMoeda(limite)}.`)
        break
      }
      case "sem_documento_fiscal": {
        // Parcela recorrente de contrato: a nota vem depois, e a ordem só
        // segue para autorização com ela (reanalisada nesse momento).
        if (t(linha.situacao) === SITUACAO_AGUARDANDO_DOCUMENTO) {
          r("na", "A nota da competência vem depois — a ordem aguarda o documento fiscal.")
          break
        }
        const tem = Boolean(t(linha.arquivo_nota_fiscal) || t(ctx.notaFiscal))
        // Marketplace: a nota vem depois, emitida pelo vendedor — prevista,
        // não faltando (a compra fica em Notas a receber).
        if (!tem && fornecedor?.marketplace === true) {
          r("na", "Compra em marketplace: a nota fiscal do vendedor vem depois (Notas a receber).")
          break
        }
        r(tem ? "ok" : "falha", tem ? "Anexado." : "Sem nota fiscal ou documento equivalente.")
        break
      }
      case "nota_divergente": {
        const arquivo = t(linha.arquivo_nota_fiscal)
        if (!arquivo) {
          r("na", "A ordem ainda não tem nota.")
          break
        }
        const nota = "notaLida" in ctx ? ctx.notaLida : t(linha.id) ? await notaGuardada(t(linha.id)!, arquivo) : null
        if (!nota) {
          r("na", "A nota não foi lida pela IA: confira o valor e o emitente no arquivo.")
          break
        }
        const { problemas, relacionadas } = await conferirNotaDaOrdem(nota, {
          id: t(linha.id),
          valor,
          fornecedorId: fornId,
          docFavorecido,
        })
        if (problemas.length) r("falha", `${rotuloNota(nota)}. ${problemas.join(" ")}`, relacionadas)
        else if (nota.valorTotal === null && nota.valorLiquido === null) r("na", `${rotuloNota(nota)}: a IA não encontrou o valor; confira no arquivo.`)
        else r("ok", `${rotuloNota(nota)}: o que foi lido confere com a ordem.`)
        break
      }
      case "contrato_vencido": {
        const aluguel = await buscar("veiculo_contratos_aluguel", linha.contrato_aluguel_id)
        const contrato = aluguel ? null : await buscar("contratos", linha.contrato_id)
        const c = aluguel ?? contrato
        if (!c) {
          r("na", "A ordem não tem contrato vinculado.")
          break
        }
        const inicio = t(c.vigencia_inicio)
        const fim = t(c.vigencia_termino)
        const tol = n(p.tolerancia) ?? 0
        // Locação cobra o período já rodado: a fatura vence depois do término.
        // Vale o período da descrição — "(dd/mm/aaaa a dd/mm/aaaa)", ou a
        // competência "(MM/AAAA)" das ordens antigas —, não o vencimento.
        const periodo = aluguel ? periodoDaDescricao(t(linha.descricao)) : null
        if (periodo) {
          const { de, ate, rotulo } = periodo
          if (aluguel?.finalizado === true) r("falha", "O contrato de locação está finalizado.")
          else if (fim && de > somarDias(fim, tol)) r("falha", `${rotulo} depois do fim da vigência (${formatarData(fim)}).`)
          else if (inicio && ate < inicio) r("falha", `${rotulo} antes do início da vigência (${formatarData(inicio)}).`)
          else r("ok", `${rotulo} dentro da vigência${fim ? ` (até ${formatarData(fim)})` : ""}.`)
          break
        }
        const ref = venc ?? hoje
        if (aluguel?.finalizado === true) r("falha", "O contrato de locação está finalizado.")
        else if (fim && ref > somarDias(fim, tol)) r("falha", `Vencimento ${formatarData(ref)} depois do fim da vigência (${formatarData(fim)}).`)
        else if (inicio && ref < inicio) r("falha", `Vencimento ${formatarData(ref)} antes do início da vigência (${formatarData(inicio)}).`)
        else r("ok", `Dentro da vigência${fim ? ` (até ${formatarData(fim)})` : ""}.`)
        break
      }
      case "valor_diferente_contrato": {
        // TAG, multa, seguro e taxas do contrato de locação não têm valor
        // contratado: só a locação se compara com a mensalidade.
        const categoria = t(linha.categoria_locacao)
        if (categoria && categoria !== "locacao") {
          r("na", "Pagamento do contrato de locação fora da mensalidade (TAG, infração, seguro ou taxa).")
          break
        }
        const aluguel = await buscar("veiculo_contratos_aluguel", linha.contrato_aluguel_id)
        const contrato = aluguel ? null : await buscar("contratos", linha.contrato_id)
        const contratado = aluguel ? n(aluguel.valor_mensal) : n(contrato?.valor)
        if ((!aluguel && !contrato) || contratado === null || valor === null) r("na", "Sem valor contratado para comparar.")
        else if (Math.abs(contratado - valor) >= 0.01) r("falha", `Parcela de ${formatarMoeda(valor)} × contratado ${formatarMoeda(contratado)}.`)
        else r("ok", `Igual ao contratado (${formatarMoeda(contratado)}).`)
        break
      }
      case "contrato_sem_documento": {
        const aluguel = await buscar("veiculo_contratos_aluguel", linha.contrato_aluguel_id)
        const contrato = aluguel ? null : await buscar("contratos", linha.contrato_id)
        if (!aluguel && !contrato) r("na", "A ordem não tem contrato vinculado.")
        else {
          const doc = aluguel ? t(aluguel.arquivo_contrato_url) : t(contrato?.arquivo_contrato)
          r(doc ? "ok" : "falha", doc ? "Contrato assinado anexado." : "O contrato não tem o documento assinado anexado.")
        }
        break
      }
      case "rpa_teto_mensal": {
        if (!fornId || valor === null) {
          r("na", "Sem prestador ou valor.")
          break
        }
        const ref = venc ?? hoje
        const ini = `${ref.slice(0, 7)}-01`
        const fimMes = somarDias(somarDias(ini, 32).slice(0, 7) + "-01", -1)
        let qRpa = admin
          .from("ordens_pagamento")
          .select("valor_inicial_cobranca")
          .eq("emp_proprietaria_id", emp)
          .eq("tipo", "RPA")
          .eq("beneficiario_fornecedor_id", fornId)
          .not("situacao", "in", '("Cancelada","Estornado")')
          .not("excluido", "is", true)
          .gte("vencimento", ini)
          .lte("vencimento", fimMes)
        // Reavaliação de uma ordem já gravada: ela entra como "esta ordem".
        if (t(linha.id)) qRpa = qRpa.neq("id", t(linha.id)!)
        const { data } = await qRpa
        const soma = (data ?? []).reduce((a, o) => a + (n(o.valor_inicial_cobranca) ?? 0), 0) + valor
        const teto = n(p.valor) ?? 0
        r(soma > teto ? "falha" : "ok", `${formatarMoeda(soma)} no mês ${ref.slice(5, 7)}/${ref.slice(0, 4)} com esta ordem — teto ${formatarMoeda(teto)}.`)
        break
      }
      case "conta_outro_titular": {
        if (destinoDaForma(linha.forma_pagamento) !== "ted") {
          r("na", "A ordem não é por TED.")
          break
        }
        // A conta da ordem; sem ela, a do cadastro que a remessa usaria.
        let conta = await buscar("dados_bancarios", linha.dados_bancarios_id)
        if (!t(conta?.conta)) {
          const dono = fornId ? ["fornecedor_id", fornId] : usuarioId ? ["usuario_id", usuarioId] : null
          if (dono) {
            const { data } = await admin
              .from("dados_bancarios")
              .select("conta, favorecido, titular_documento, favorito, conferida_em, conferida_titular, conferida_obs")
              .eq(dono[0], dono[1])
              .not("conta", "is", null)
              .order("favorito", { ascending: false, nullsFirst: false })
              .limit(1)
            conta = (data?.[0] as Linha | undefined) ?? null
          }
        }
        const titular = t(conta?.favorecido)
        const docTitular = digitos(t(conta?.titular_documento))
        // Conferida em Financeiro › Contas bancárias (e o titular não mudou): aceita.
        if (contaConferida(conta)) {
          r("ok", `Conta conferida no Financeiro em ${formatarData(t(conta?.conferida_em))}${t(conta?.conferida_obs) ? `: ${t(conta?.conferida_obs)}` : ""}.`)
          break
        }
        // Com o CPF/CNPJ do titular no cadastro da conta, a comparação é exata.
        if (conta && docTitular && docFavorecido) {
          if (docTitular === docFavorecido) r("ok", `Titular da conta: ${titular ?? docTitular} (mesmo CPF/CNPJ do favorecido).`)
          else if (mesmoTitular(docTitular, docFavorecido)) r("ok", `Titular da conta: ${titular ?? docTitular} (matriz/filial do favorecido — mesma raiz de CNPJ).`)
          else r("falha", `A conta é de ${titular ? `${titular} — ` : ""}${docTitular}, mas o favorecido é ${docFavorecido}.`)
          break
        }
        if (!conta || !titular) {
          r("na", "A conta não informa o titular.")
          break
        }
        const nomes = [
          t(fornecedor?.empresa),
          t(fornecedor?.nome_fantasia),
          t(fornecedor?.nome_razao),
          t(usuario?.nome_completo),
          t(usuario?.nome_guerra),
          t(linha.beneficiario_nome_avulso),
        ].filter((v): v is string => Boolean(v))
        const veredito = titularConfere(titular, nomes, docFavorecido)
        if (veredito === null) r("na", "Favorecido sem nome para comparar.")
        else if (veredito) r("ok", `Titular da conta: ${titular}.`)
        else r("falha", `A conta é de ${titular}, mas o favorecido é ${nomes[0] ?? docFavorecido ?? "outro"}.`)
        break
      }
      case "folha_sem_conta": {
        if (!usuarioId) {
          r("na", "Sem funcionário.")
          break
        }
        const { data } = await admin.from("dados_bancarios").select("pix, conta").eq("usuario_id", usuarioId)
        const tem = (data ?? []).some((d) => t(d.pix) || t(d.conta))
        r(tem ? "ok" : "falha", tem ? "Conta ou chave Pix cadastrada." : "Funcionário sem conta bancária nem chave Pix.")
        break
      }
      case "diaria_retroativa": {
        const ini = t(ctx.dataInicio)
        const dias = n(p.dias) ?? 30
        if (!ini) r("na", "Sem data de início do período.")
        else if (diasEntre(ini, hoje) > dias) r("falha", `Período iniciado em ${formatarData(ini)}, há ${diasEntre(ini, hoje)} dias.`)
        else r("ok", `Período iniciado em ${formatarData(ini)}.`)
        break
      }
      case "multa_sem_condutor": {
        if (!("condutorId" in ctx)) r("na", "—")
        else r(t(ctx.condutorId) ? "ok" : "falha", t(ctx.condutorId) ? "Condutor identificado." : "Multa sem condutor infrator identificado.")
        break
      }
      case "reembolso_sem_comprovante": {
        if (!("comprovante" in ctx)) r("na", "Este reembolso não tem comprovante previsto (reembolso a filiado).")
        else r(t(ctx.comprovante) ? "ok" : "falha", t(ctx.comprovante) ? "Comprovante anexado." : "Sem comprovante da despesa.")
        break
      }
      case "tributo_valor_esperado": {
        const trib = await tributoDaLinha(linha, ctx, buscar)
        if (!trib || trib.valorEsperado === null) r("na", "Tributo sem valor esperado cadastrado.")
        else if (valor === null) r("na", "Ordem sem valor.")
        else if (Math.abs(valor - trib.valorEsperado) >= 0.01) {
          r("falha", `Guia de ${formatarMoeda(valor)} × esperado ${formatarMoeda(trib.valorEsperado)} (diferença ${formatarMoeda(valor - trib.valorEsperado)}).`)
        } else r("ok", `No valor esperado (${formatarMoeda(trib.valorEsperado)}).`)
        break
      }
      case "tributo_competencia_repetida": {
        const trib = await tributoDaLinha(linha, ctx, buscar)
        if (!trib) {
          r("na", "A ordem não está ligada a uma guia de tributo.")
          break
        }
        const { data: guias } = await admin
          .from("financeiro_tributos_lancamentos")
          .select("id, ordem_pagamento_id, ordem:ordem_pagamento_id (codigo, situacao)")
          .eq("tributo_id", trib.tributoId)
          .eq("competencia_inicio", trib.competenciaInicio)
          .eq("situacao", "lancado")
        const outras = (guias ?? []).filter((g) => {
          const o = g.ordem as { codigo?: string; situacao?: string } | null
          return g.id !== trib.guiaId && g.ordem_pagamento_id !== t(linha.id) && o?.situacao !== "Cancelada" && o?.situacao !== "Estornado"
        })
        const comp = `${trib.competenciaInicio.slice(5, 7)}/${trib.competenciaInicio.slice(0, 4)}`
        if (outras.length) {
          const codigos = outras.map((g) => (g.ordem as { codigo?: string } | null)?.codigo ?? "—").join(", ")
          r("falha", `Já há guia lançada deste tributo para a competência ${comp} (ordem ${codigos}).`)
        } else r("ok", `Primeira guia da competência ${comp}.`)
        break
      }
      default:
        r("na", "Regra sem verificação implementada.")
    }
  }
  return saida
}

/** Tributo e competência da ordem: do contexto (criação) ou da guia ligada (reavaliação). */
async function tributoDaLinha(
  linha: Linha,
  ctx: ContextoVerificacao,
  buscar: ReturnType<typeof cache>
): Promise<{ tributoId: string; competenciaInicio: string; valorEsperado: number | null; guiaId: string | null } | null> {
  if (ctx.tributo) return ctx.tributo
  const guia = await buscar("financeiro_tributos_lancamentos", linha.tributo_lancamento_id)
  if (!guia || !t(guia.competencia_inicio)) return null
  const trib = await buscar("financeiro_tributos", guia.tributo_id)
  if (!trib) return null
  return { tributoId: String(trib.id), competenciaInicio: String(guia.competencia_inicio), valorEsperado: n(trib.valor_esperado), guiaId: String(guia.id) }
}

/** Confere as regras de uma ordem (ou lote) sem gravar nada. */
export async function verificarOrdens(
  linhas: Linha[],
  ctx: ContextoVerificacao = {},
  /**
   * Pareceres da IA já dados (reavaliação, ou várias ordens da mesma compra):
   * a mesma descrição não volta à IA. O mapa recebe os pareceres novos.
   */
  iaAnterior?: Map<string, { status: StatusVerificacao; detalhe: string }>
): Promise<{ origem: OrigemOrdem | null; resultados: ResultadoVerificacao[][] }> {
  const origem = origemDoTipo(t(linhas[0]?.tipo))
  if (!origem) return { origem: null, resultados: linhas.map(() => []) }
  const regras = (await regrasConfiguradas(origem)).filter((r) => r.severidade !== "aceitar")
  const buscar = cache()
  const memoIA = iaAnterior ?? new Map<string, { status: StatusVerificacao; detalhe: string }>()
  const resultados: ResultadoVerificacao[][] = []
  for (const l of linhas) resultados.push(await verificarLinha(l, regras, ctx, buscar, memoIA))
  return { origem, resultados }
}

/**
 * Insere ordem(ns) de pagamento DEPOIS de conferir as regras da origem.
 * Regra "bloquear" que falha → nada é gravado e volta o motivo. Senão grava as
 * ordens e o resultado de cada verificação.
 */
export async function inserirOrdensVerificadas(
  linhas: Linha[],
  ctx: ContextoVerificacao = {}
): Promise<{ ids?: string[]; alertas?: number; erro?: string; apontamentos?: Apontamento[] }> {
  if (linhas.length === 0) return { ids: [] }
  // Sem forma, vem a do cadastro do favorecido; Pix/TED sem a conta do
  // favorecido registrada não vira ordem (ordens-destino.ts).
  const semForma = await completarFormaPadrao(linhas)
  if (semForma) return { erro: semForma }
  const semDestino = await faltaDestinoBancario(linhas)
  if (semDestino) return { erro: semDestino }
  const { origem, resultados } = await verificarOrdens(linhas, ctx)

  // Fluxo com confirmação: nada se grava enquanto houver o que mostrar.
  if (ctx.confirmacao) {
    const apontamentos = apontamentosDe(resultados, ctx.confirmacao, linhas.map((l) => t(l.descricao)))
    if (precisaConfirmar(apontamentos)) {
      return { apontamentos, erro: "A análise encontrou apontamentos — confirme ou ajuste antes de registrar." }
    }
  }

  const bloqueios = new Map<string, string>()
  for (const lista of resultados) {
    for (const v of lista) {
      if (v.status === "falha" && v.severidade === "bloquear" && !bloqueios.has(v.codigo)) {
        bloqueios.set(v.codigo, `${v.titulo}: ${v.detalhe}`)
      }
    }
  }
  if (bloqueios.size) {
    return {
      erro: `bloqueada pela auditoria do Financeiro — ${[...bloqueios.values()].join(" | ")}. Corrija a origem ou peça a revisão da regra em Financeiro → Auditoria das ordens.`,
    }
  }

  const admin = await createAdminClient()
  const { data, error } = await admin.from("ordens_pagamento").insert(linhas).select("id")
  if (error || !data) {
    return { erro: `Não foi possível gerar a ordem de pagamento: ${mensagemErro(error)}` }
  }
  const ids = data.map((o) => String(o.id))

  // Paga com cartão de crédito: entra na fatura aberta do cartão (19/10/2026).
  const noCartao = ids.filter((_, i) => linhas[i]?.cartao_id)
  if (noCartao.length) {
    const { vincularOrdensAoCartao } = await import("@/lib/db/cartao-faturas")
    await vincularOrdensAoCartao(noCartao).catch((e) => console.error("vincularOrdensAoCartao:", e))
  }

  // Onda 2 (U2): quem tem alçada fica sabendo na hora que a ordem entrou na
  // fila — depois da resposta, para não atrasar quem registrou.
  const naFila = ids.filter((_, i) => linhas[i]?.situacao === SITUACAO_EM_AUTORIZACAO)
  if (naFila.length) depoisDaResposta(() => avisarOrdensEmAutorizacao(naFila))

  let alertas = 0
  if (origem) {
    const emp = await tenantAtual()
    const registros = ids.flatMap((ordemId, i) =>
      (resultados[i] ?? []).map((v) => {
        if (v.status === "falha") alertas++
        return {
          emp_proprietaria_id: emp,
          ordem_id: ordemId,
          origem,
          codigo: v.codigo,
          titulo: v.titulo,
          severidade: v.severidade,
          status: v.status === "falha" ? "alerta" : v.status,
          detalhe: v.detalhe,
        }
      })
    )
    if (registros.length) {
      const { error: erroReg } = await admin.from("ordens_pagamento_verificacoes").insert(registros)
      if (erroReg && !esquemaAusente(erroReg)) console.error("verificações:", erroReg.message)
    }
    const usuario = await usuarioDaTrilha()
    for (const [i, ordemId] of ids.entries()) {
      const lista = resultados[i] ?? []
      const al = lista.filter((v) => v.status === "falha").length
      const confirmados = ctx.confirmacao && al ? " — confirmados por quem registrou, sem ajuste" : ""
      await registrarEvento(
        ordemId,
        "verificada",
        usuario,
        `${lista.length} verificação(ões) na criação — ${al ? `${al} alerta(s)` : "sem alertas"}${confirmados}.`,
        {
          alertas: lista.filter((v) => v.status === "falha").map((v) => v.codigo),
          ...(ctx.confirmacao && al ? { confirmados: ctx.confirmacao.codigos, ...justificativasDosAlertas(ctx.confirmacao, lista) } : {}),
          ...descricaoAvaliada(linhas[i], lista),
        }
      )
    }
  }
  return { ids, alertas }
}

/** Grava o resultado das verificações de uma ordem (cada rodada soma linhas; vale a mais recente por regra). */
async function gravarVerificacoes(ordemId: string, origem: OrigemOrdem, lista: ResultadoVerificacao[]): Promise<void> {
  if (!lista.length) return
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { error } = await admin.from("ordens_pagamento_verificacoes").insert(
    lista.map((v) => ({
      emp_proprietaria_id: emp,
      ordem_id: ordemId,
      origem,
      codigo: v.codigo,
      titulo: v.titulo,
      severidade: v.severidade,
      status: v.status === "falha" ? "alerta" : v.status,
      detalhe: v.detalhe,
    }))
  )
  if (error && !esquemaAusente(error)) console.error("verificações:", error.message)
}

/**
 * Para o evento "verificada": a descrição que a IA avaliou. Na reavaliação,
 * descrição igual reaproveita o parecer (sem nova chamada à IA).
 */
function descricaoAvaliada(linha: Linha | undefined, lista: ResultadoVerificacao[]): { descricao_avaliada?: string } {
  const d = t(linha?.descricao)
  const avaliou = lista.some((v) => v.codigo === "descricao_ia" && (v.status === "ok" || v.status === "falha"))
  return d && avaliou ? { descricao_avaliada: chaveDaDescricao(d) } : {}
}

/** O último parecer da IA sobre a ordem — só se foi sobre esta mesma descrição. */
async function parecerAnteriorDaIA(
  ordemId: string,
  descricao: unknown
): Promise<Map<string, { status: StatusVerificacao; detalhe: string }> | undefined> {
  const d = t(descricao)
  if (!d) return undefined
  const chave = chaveDaDescricao(d)
  const admin = await createAdminClient()
  const [ev, ver] = await Promise.all([
    admin
      .from("ordens_pagamento_eventos")
      .select("dados")
      .eq("ordem_id", ordemId)
      .eq("tipo", "verificada")
      .order("created_at", { ascending: false })
      .limit(1),
    admin
      .from("ordens_pagamento_verificacoes")
      .select("status, detalhe")
      .eq("ordem_id", ordemId)
      .eq("codigo", "descricao_ia")
      .order("created_at", { ascending: false })
      .limit(1),
  ])
  const ultimo = (ev.data?.[0]?.dados ?? null) as Record<string, unknown> | null
  const v = ver.data?.[0]
  if (!v || ultimo?.descricao_avaliada !== chave || (v.status !== "ok" && v.status !== "alerta")) return undefined
  return new Map([[chave, { status: v.status === "alerta" ? "falha" : "ok", detalhe: String(v.detalhe ?? "") }]])
}

/**
 * Regras que dependem de dados da origem que a ordem não guarda (início da
 * diária, condutor da multa, comprovante do reembolso, nota na fatura do
 * hotel). Sem esse contexto, a reavaliação não as refaz: vale o resultado
 * anterior.
 */
function dependeDaOrigem(codigo: string, origem: OrigemOrdem, ctx: ContextoVerificacao): boolean {
  if (codigo === "diaria_retroativa") return !("dataInicio" in ctx)
  if (codigo === "multa_sem_condutor") return !("condutorId" in ctx)
  if (codigo === "reembolso_sem_comprovante") return !("comprovante" in ctx)
  if (codigo === "sem_documento_fiscal") return origem === "hospedagem" && !("notaFiscal" in ctx)
  return false
}

/**
 * Reanálise de uma ordem JÁ GRAVADA que vai mudar (ex.: a parcela recorrente
 * que recebe a nota e segue para autorização, a compra editada por quem a
 * registrou). Confere a ordem como ficará; com apontamento não confirmado,
 * devolve-os sem mexer em nada. Senão, a gravação fica com quem chamou —
 * depois dela, `registrar` guarda o resultado na ordem, como na criação.
 */
export async function reverificarOrdem(
  ordemId: string,
  mudancas: Linha,
  ctx: ContextoVerificacao & { confirmacao: Confirmacao },
  /** Pareceres da IA compartilhados entre as ordens de uma mesma edição. */
  memoIA: Map<string, { status: StatusVerificacao; detalhe: string }> = new Map()
): Promise<{ apontamentos?: Apontamento[]; registrar: (motivo: string) => Promise<void> }> {
  const admin = await createAdminClient()
  const { data: atual } = await admin.from("ordens_pagamento").select("*").eq("id", ordemId).maybeSingle()
  const linha: Linha = { ...((atual as Linha | null) ?? {}), ...mudancas, id: ordemId }
  const anterior = await parecerAnteriorDaIA(ordemId, linha.descricao)
  anterior?.forEach((v, k) => memoIA.set(k, v))
  const { origem, resultados } = await verificarOrdens([linha], ctx, memoIA)
  const apontamentos = apontamentosDe(resultados, ctx.confirmacao, [t(linha.descricao)])
  const registrar = async (motivo: string) => {
    const lista = (resultados[0] ?? []).filter((v) => !origem || !dependeDaOrigem(v.codigo, origem, ctx))
    if (!origem || !lista.length) return
    await gravarVerificacoes(ordemId, origem, lista)
    const al = lista.filter((v) => v.status === "falha")
    await registrarEvento(
      ordemId,
      "verificada",
      await usuarioDaTrilha(),
      `${lista.length} verificação(ões) ${motivo} — ${al.length ? `${al.length} alerta(s) confirmados por quem registrou` : "sem alertas"}.`,
      {
        alertas: al.map((v) => v.codigo),
        confirmados: ctx.confirmacao.codigos,
        ...justificativasDosAlertas(ctx.confirmacao, lista),
        ...descricaoAvaliada(linha, lista),
      }
    )
  }
  return precisaConfirmar(apontamentos) ? { apontamentos, registrar } : { registrar }
}

/**
 * REAVALIAÇÃO depois de uma alteração (15/10/2026): toda ordem corrigida —
 * pela compra, pelo Financeiro, por nota/boleto/Pix novos, pelo estorno —
 * passa de novo pelas regras e pela IA, e os alertas passam a refletir a
 * ordem como está. A IA só é chamada de novo se a descrição mudou. A trilha
 * registra o que surgiu e o que deixou de ser alerta.
 */
export async function reavaliarOrdens(
  ordemIds: string[],
  motivo: string,
  usuarioId?: string | null
): Promise<void> {
  const ids = [...new Set(ordemIds.filter(Boolean))]
  if (!ids.length) return
  const admin = await createAdminClient()
  const { data } = await admin
    .from("ordens_pagamento")
    .select("*")
    .in("id", ids)
    .eq("emp_proprietaria_id", await tenantAtual())
  const usuario = usuarioId === undefined ? await usuarioDaTrilha() : usuarioId
  const vigentes = await apontamentosPorOrdem(ids)
  const porque = motivo.length > 140 ? `${motivo.slice(0, 137)}…` : motivo
  for (const linha of (data ?? []) as Linha[]) {
    if (linha.excluido === true || linha.situacao === "Cancelada") continue
    const ordemId = String(linha.id)
    const { origem, resultados } = await verificarOrdens([linha], {}, await parecerAnteriorDaIA(ordemId, linha.descricao))
    if (!origem) continue
    const todas = resultados[0] ?? []
    const lista = todas.filter((v) => !dependeDaOrigem(v.codigo, origem, {}))
    // Alerta de regra que não vale mais para a ordem (a origem mudou — ex.:
    // compra que virou RPA — ou a regra passou a "aceitar"): sai da lista.
    // Só regras do catálogo: apontamentos de outros fluxos (valor acima do
    // escolhido, reconhecimento do caixa) seguem com quem os registrou.
    const obsoletos: ResultadoVerificacao[] = (vigentes.get(ordemId) ?? [])
      .filter((a) => CODIGOS_DO_CATALOGO.has(a.codigo) && !todas.some((v) => v.codigo === a.codigo))
      .filter((a) => !dependeDaOrigem(a.codigo, origem, {}))
      .map((a) => ({
        codigo: a.codigo,
        titulo: a.titulo,
        severidade: a.severidade as Severidade,
        status: "na",
        detalhe: "Regra que não se aplica mais a esta ordem.",
      }))
    lista.push(...obsoletos)
    if (!lista.length) continue
    await gravarVerificacoes(ordemId, origem, lista)

    const antes = new Set((vigentes.get(ordemId) ?? []).map((a) => a.codigo))
    const agora = lista.filter((v) => v.status === "falha")
    const novos = agora.filter((v) => !antes.has(v.codigo))
    const resolvidos = lista.filter((v) => v.status !== "falha" && antes.has(v.codigo))
    const partes = [
      agora.length ? `${agora.length} alerta(s)` : "sem alertas",
      novos.length ? `novo(s): ${novos.map((v) => v.titulo).join("; ")}` : null,
      resolvidos.length ? `resolvido(s): ${resolvidos.map((v) => v.titulo).join("; ")}` : null,
    ].filter(Boolean)
    await registrarEvento(
      ordemId,
      "verificada",
      usuario,
      `Reavaliada após alteração (${porque}) — ${partes.join(" · ")}.`,
      {
        alertas: agora.map((v) => v.codigo),
        reavaliacao: true,
        ...(novos.length ? { novos: novos.map((v) => v.codigo) } : {}),
        ...(resolvidos.length ? { resolvidos: resolvidos.map((v) => v.codigo) } : {}),
        ...descricaoAvaliada(linha, lista),
      }
    )
  }
}

export type VerificacaoGravada = {
  codigo: string
  titulo: string
  severidade: string
  status: "ok" | "alerta" | "na"
  detalhe: string | null
  /** A verificação vigente desta regra (a mais recente). */
  quando: string
  /** A primeira verificação da ordem (na criação). */
  criadaEm: string
}

export async function verificacoesDaOrdem(ordemId: string): Promise<VerificacaoGravada[]> {
  const admin = await createAdminClient()
  const [{ data, error }, justificativas] = await Promise.all([
    admin
      .from("ordens_pagamento_verificacoes")
      .select("codigo, titulo, severidade, status, detalhe, created_at")
      .eq("ordem_id", ordemId)
      .order("created_at"),
    justificativasPorOrdem([ordemId]),
  ])
  if (error) return []
  // Cada regra pela última verificação (a ordem reavaliada depois de uma
  // alteração substitui o resultado anterior), na ordem em que apareceram.
  const ultima = new Map<string, VerificacaoGravada>()
  const criadaEm = String(data?.[0]?.created_at ?? "")
  for (const v of data ?? []) {
    // Alerta confirmado com justificativa: ela vai junto do detalhe (ordem e extrato).
    const j = v.status === "alerta" ? justificativas.get(ordemId)?.get(String(v.codigo)) : undefined
    const vale = j && j.em >= String(v.created_at) ? j.texto : null
    const detalhe = (v.detalhe as string | null) ?? null
    ultima.set(String(v.codigo), {
      codigo: String(v.codigo),
      titulo: String(v.titulo),
      severidade: String(v.severidade),
      status: v.status as VerificacaoGravada["status"],
      detalhe: vale ? `${detalhe ?? ""} Justificativa de quem registrou: ${vale}`.trim() : detalhe,
      quando: String(v.created_at),
      criadaEm,
    })
  }
  return [...ultima.values()]
}

/** Um apontamento da auditoria para quem avalia a ordem. */
export type ApontamentoDaOrdem = {
  codigo: string
  titulo: string
  detalhe: string | null
  severidade: string
  /** Quem lançou viu o alerta e confirmou sem ajustar. */
  confirmado: boolean
  /** Por que confirmou (17/11/2026), quando a regra pede. */
  justificativa?: string | null
}

/**
 * As justificativas dos alertas confirmados, por ordem e regra, com o momento
 * da confirmação (vale a mais recente), lidas dos eventos "verificada".
 */
async function justificativasPorOrdem(ordemIds: string[]): Promise<Map<string, Map<string, { texto: string; em: string }>>> {
  const m = new Map<string, Map<string, { texto: string; em: string }>>()
  if (!ordemIds.length) return m
  const admin = await createAdminClient()
  const { data } = await admin
    .from("ordens_pagamento_eventos")
    .select("ordem_id, dados, created_at")
    .in("ordem_id", ordemIds)
    .eq("tipo", "verificada")
  for (const e of (data ?? []) as { ordem_id: string; dados: Record<string, unknown> | null; created_at: string }[]) {
    const j = e.dados?.justificativas
    if (!j || typeof j !== "object") continue
    const porRegra = m.get(e.ordem_id) ?? new Map<string, { texto: string; em: string }>()
    for (const [codigo, texto] of Object.entries(j as Record<string, unknown>)) {
      if (typeof texto !== "string" || !texto.trim()) continue
      const atual = porRegra.get(codigo)
      if (!atual || atual.em < e.created_at) porRegra.set(codigo, { texto: texto.trim(), em: e.created_at })
    }
    m.set(e.ordem_id, porRegra)
  }
  return m
}

/**
 * Os alertas de cada ordem, com título e detalhe — o avaliador precisa saber
 * do que se tratam. Uma regra reavaliada (ex.: a parcela que recebeu a nota)
 * vale pela última verificação: a mais recente substitui as anteriores, e um
 * "ok" posterior tira o alerta da lista.
 */
export async function apontamentosPorOrdem(
  ordemIds: string[]
): Promise<Map<string, ApontamentoDaOrdem[]>> {
  const m = new Map<string, ApontamentoDaOrdem[]>()
  if (!ordemIds.length) return m
  const admin = await createAdminClient()
  const [verif, eventos, justificativas] = await Promise.all([
    admin
      .from("ordens_pagamento_verificacoes")
      .select("ordem_id, codigo, titulo, severidade, status, detalhe, created_at")
      .in("ordem_id", ordemIds)
      .order("created_at", { ascending: true }),
    admin
      .from("ordens_pagamento_eventos")
      .select("ordem_id, dados, created_at")
      .in("ordem_id", ordemIds)
      .eq("tipo", "verificada"),
    justificativasPorOrdem(ordemIds),
  ])
  if (verif.error) return m
  // Quando cada alerta foi confirmado por quem registrou. Vale a confirmação
  // feita depois da verificação que o gerou: alerta que reaparece numa
  // reavaliação (ordem alterada) volta a ser novidade para quem avalia.
  const confirmados = new Map<string, Map<string, string>>()
  for (const e of (eventos.data ?? []) as { ordem_id: string; dados: Record<string, unknown> | null; created_at: string }[]) {
    const lista = Array.isArray(e.dados?.confirmados) ? (e.dados.confirmados as unknown[]).map(String) : []
    if (!lista.length) continue
    const m = confirmados.get(e.ordem_id) ?? new Map<string, string>()
    for (const c of lista) if (!m.has(c) || String(m.get(c)) < e.created_at) m.set(c, e.created_at)
    confirmados.set(e.ordem_id, m)
  }
  // Última verificação de cada regra, por ordem.
  const ultima = new Map<string, Map<string, Record<string, unknown>>>()
  for (const v of (verif.data ?? []) as Record<string, unknown>[]) {
    const ordem = String(v.ordem_id)
    const porCodigo = ultima.get(ordem) ?? new Map<string, Record<string, unknown>>()
    porCodigo.set(String(v.codigo), v)
    ultima.set(ordem, porCodigo)
  }
  for (const [ordem, porCodigo] of ultima) {
    const lista = [...porCodigo.values()]
      .filter((v) => v.status === "alerta")
      .map((v) => ({
        codigo: String(v.codigo),
        titulo: String(v.titulo),
        detalhe: (v.detalhe as string | null) ?? null,
        severidade: String(v.severidade),
        confirmado: (confirmados.get(ordem)?.get(String(v.codigo)) ?? "") >= String(v.created_at),
        justificativa: (() => {
          const j = justificativas.get(ordem)?.get(String(v.codigo))
          return j && j.em >= String(v.created_at) ? j.texto : null
        })(),
      }))
    if (lista.length) m.set(ordem, lista)
  }
  return m
}

// ── Adaptadores com o formato do cliente Supabase ───────────────────────────
// Os gatilhos trocam `admin.from("ordens_pagamento").insert(…)` por estes e
// seguem tratando `{ data, error }` como antes — o erro de bloqueio chega na
// mesma mensagem de falha que já existia.

type ErroCompat = { message: string; code?: string; apontamentos?: Apontamento[] }

/** Uma ordem: equivale a `.insert(linha).select("id").single()`. */
export async function inserirOrdemVerificada(
  linha: Linha,
  ctx: ContextoVerificacao = {}
): Promise<{ data: { id: string } | null; error: ErroCompat | null }> {
  const r = await inserirOrdensVerificadas([linha], ctx)
  if (r.erro || !r.ids?.[0]) {
    return { data: null, error: { message: r.erro ?? "Ordem não gravada.", apontamentos: r.apontamentos } }
  }
  return { data: { id: r.ids[0] }, error: null }
}

/** Várias ordens: equivale a `.insert(linhas).select("id")`. */
export async function inserirOrdensVerificadasCompat(
  linhas: Linha | Linha[],
  ctx: ContextoVerificacao = {}
): Promise<{ data: { id: string }[] | null; error: ErroCompat | null }> {
  const r = await inserirOrdensVerificadas(Array.isArray(linhas) ? linhas : [linhas], ctx)
  if (r.erro || !r.ids) {
    return { data: null, error: { message: r.erro ?? "Ordens não gravadas.", apontamentos: r.apontamentos } }
  }
  return { data: r.ids.map((id) => ({ id })), error: null }
}
