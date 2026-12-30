import "server-only"

import { cache } from "react"
import type { SupabaseClient } from "@supabase/supabase-js"
import { DIAS_PARADA as DIAS_FICHA_PARADA } from "@/lib/ficha-filiacao"
import { EM_ANDAMENTO_DESFILIACAO, EM_ANDAMENTO_FILIACAO } from "@/lib/filiacao"

import type { SessaoPainel } from "@/lib/auth"
import { alcadaDoUsuario } from "@/lib/db/compras"
import { hojeSP } from "@/lib/db/comum"
import { contarCadeiaParada, contarParaAprovar, documentosAVerificar, documentosSemNumero } from "@/lib/db/documentos-acesso"
import { leiturasPendentes } from "@/lib/db/documentos-ciencia"
import { contarGuardaVencida } from "@/lib/db/documentos-guarda"
import { documentosComFonteAlterada } from "@/lib/db/documentos-fontes"
import { contagemPendenciasDesconto, exclusoesNaoCumpridas } from "@/lib/db/desconto-comunicacoes"
import { contagemDiasParaConferir } from "@/lib/db/ponto-marcacoes"
import { funcionariosSemJornada } from "@/lib/db/jornada-pendentes"
import { avisosDeUsoDoMes } from "@/lib/db/uso-fora-expediente"
import { avisosPlanoSaude } from "@/lib/db/plano-saude"
import { avisosExperiencia } from "@/lib/db/pessoal-roteiro"
import { competenciasComAcerto, configAcerto } from "@/lib/db/ponto-acertos"
import { acertosRecorrentesPendentes } from "@/lib/ponto-acertos"
import { LIMITE_AVISO_MES_MIN } from "@/lib/uso-fora-expediente"
import { DIAS_SILENCIO_COBRANCA, empresasParaCobrar, relacoesDoRhALancar } from "@/lib/db/repasse"
import { cobrancasAutomaticasParadas } from "@/lib/db/repasse-automatico"
import { SITUACAO_EM_AUTORIZACAO } from "@/lib/db/ordens-ciclo"
import { situacaoDosPlanos } from "@/lib/db/veiculos-manutencoes"
import { rodadasComAptosSemLink, semLinkUrgente } from "@/lib/db/votacao-sem-link"
import { rodadasComLinkNaoUsado } from "@/lib/db/votacao-link-nao-usado"
import { rodadasComEntregaRuim } from "@/lib/db/votacao-teste-entrega"
import { ATENDIMENTO_AGUARDANDO_EQUIPE, EQUIPE_ATENDIMENTO_SAUDE, LEITURA_ATENDIMENTO_GERAL } from "@/lib/atendimento-constantes"
import { DIAS_AVISO_PRAZO, nivelSigilo, sigilosVisiveis, somarDias } from "@/lib/deliberacoes-constantes"
import { podeAcessar, type Permissoes } from "@/lib/permissoes"
import { separarPorResponsavel } from "@/lib/caixa-filas"
import { filasAcompanhadas, lerResponsaveis } from "@/lib/db/caixa-responsaveis"
import { contarPropostas } from "@/lib/db/juridico-homologacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { comLimiteDeLeitura, comTeto } from "@/lib/supabase/leitura-limitada"
import { tenantAtual } from "@/lib/tenant"
import { DIAS_OFICIO_PARADO } from "@/lib/oficios-constantes"

/** Mesmo valor de permissoes-resolver.ts: alçada sem teto. */
const ALCADA_SEM_TETO = Number.MAX_SAFE_INTEGER

/** Tipo das demandas criadas pelo menu de ajuda (lib/db/feedback.ts). */
const TIPO_DEMANDA_FEEDBACK = "Feedback do sistema"

/** A partir de quantos dias uma pendência conta como "parada". */
export const DIAS_PARADA = 7

/**
 * CAIXA DE ENTRADA DE PENDÊNCIAS (onda 2, U1): tudo que espera a pessoa
 * agir, reunido na home. Cada fonte é um head-count barato, gateado pela
 * permissão de quem vê, e tolerante a tabela/coluna ausente (a fonte some
 * em vez de derrubar a home). Nada aqui grava.
 *
 * `pendenciasPara` recebe o ambiente explícito (cliente, tenant, permissões)
 * para servir também ao lembrete diário (cron, sem requisição —
 * lib/db/pendencias-lembrete.ts); `pendenciasDoUsuario` é a versão da
 * requisição, cacheada.
 */

export type Pendencia = {
  chave: string
  titulo: string
  descricao: string
  quantidade: number
  href: string
  /** Quantas estão paradas há mais de DIAS_PARADA dias (só quando pedido). */
  antigas?: number
  /** Fila de equipe sem responsável nomeado: vai a todos com acesso. */
  semResponsavel?: boolean
  /** Fila com outro responsável que a pessoa escolheu acompanhar. */
  acompanhada?: boolean
}

type Consulta = ReturnType<SupabaseClient["from"]>
/**
 * Consulta já com select(head) e filtros: aguardável (devolve a contagem) e
 * ainda filtrável. Interface mínima para não arrastar os genéricos do
 * PostgrestFilterBuilder (que estouram a inferência do TypeScript).
 */
type Filtro = PromiseLike<{ count: number | null; error: unknown }> & {
  lt: (coluna: string, valor: string) => Filtro
}
type Montar = (q: Consulta) => Filtro
type Fonte = {
  chave: string
  titulo: string
  descricao: string
  href: string
  tabela: string
  montar: Montar
  /** Contagem que não é um head-count (ex.: preventivas, calculadas a partir dos planos). */
  contarCom?: () => Promise<number | null>
}

export type AmbientePendencias = {
  client: SupabaseClient
  emp: string
  permissoes: Permissoes
  /** E-mail da pessoa: identifica as assinaturas pendentes dela. */
  email: string | null
  /** Quem vê: identifica a equipe que a pessoa coordena (pedidos a decidir). */
  usuarioId?: string | null
  /** Conta também as paradas há mais de DIAS_PARADA dias (uma consulta a mais por fonte). */
  comAntigas?: boolean
}

/** Cada leitura das contagens: passou disto, corta e repete uma vez em outra conexão. */
const LIMITE_LEITURA_MS = 6_000
/** Cada fila inteira: passou disto, sai da lista desta vez. */
const TETO_FILA_MS = 15_000

async function contar(client: SupabaseClient, tabela: string, montar: Montar): Promise<number | null> {
  try {
    const { count, error } = await montar(client.from(tabela))
    if (error) return null
    return count ?? 0
  } catch {
    return null
  }
}

function dataLimiteParada(): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - DIAS_PARADA)
  return d.toISOString()
}

/**
 * O que vai para a Caixa da pessoa. Fila de equipe com responsável nomeado
 * que não é ela (nem acompanhada por ela) fica de fora — ver
 * pendenciasSeparadas e lib/caixa-filas.ts. Lembrete diário, resumo semanal,
 * bot e contadores leem daqui: continuam batendo entre si.
 */
export async function pendenciasPara(amb: AmbientePendencias): Promise<Pendencia[]> {
  return (await pendenciasSeparadas(amb)).minhas
}

/** A Caixa (minhas) e as filas que a pessoa só pode ver (outras). */
export async function pendenciasSeparadas(
  amb: AmbientePendencias
): Promise<{ minhas: Pendencia[]; outras: Pendencia[]; /** Alguma contagem ficou sem resposta no tempo limite. */ incompleta: boolean }> {
  const { valor, estourou: incompleta } = await comLimiteDeLeitura(LIMITE_LEITURA_MS, () =>
    Promise.all([
      todasAsPendencias(amb),
      lerResponsaveis(amb.client, amb.emp),
      amb.usuarioId ? filasAcompanhadas(amb.client, amb.emp, amb.usuarioId) : Promise.resolve(new Set<string>()),
    ])
  )
  const [lista, responsaveis, acompanha] = valor
  const { minhas, outras } = separarPorResponsavel(lista, amb.usuarioId, responsaveis, acompanha)
  // A marca "sem responsável" é um recado para quem pode nomear; para os
  // outros seria só ruído (no começo, toda fila de equipe está assim).
  if (podeAcessar(amb.permissoes, "permissoes", ["gestao_sistema"])) return { minhas, outras, incompleta }
  return { minhas: minhas.map((p) => (p.semResponsavel ? { ...p, semResponsavel: undefined } : p)), outras, incompleta }
}

/** Todas as fontes a que a pessoa tem acesso, sem olhar o responsável. */
async function todasAsPendencias(amb: AmbientePendencias): Promise<Pendencia[]> {
  const { client, emp, permissoes } = amb
  const p = permissoes as Record<string, unknown>
  const pode = (chave: string, alternativas: string[] = []) => podeAcessar(permissoes, chave, alternativas)
  const fontes: Fonte[] = []
  const head = (q: Consulta) => q.select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", emp)
  // Remessas de diárias esperando decisão: novas, não aprovadas, abertas ou reenviadas, com valor.
  const remessasAAvaliar = (q: Consulta) =>
    head(q).is("bubble_id", null).not("enviado", "is", true).in("situacao", ["aberta", "reenviada"]).gt("valor_total", 0)

  // Cada fonte usa O MESMO critério e a MESMA permissão da tela para onde
  // leva — senão a caixa mostra um número e a tela, outro (06/10/2026).

  // Ordens de pagamento dentro da minha alçada (= fila de avaliação: não
  // excluídas e com valor — sem valor não há como conferir a alçada).
  const alcada = alcadaDoUsuario(p)
  if (alcada > 0 && pode("aquisicoes_avaliacoes")) {
    // Mesmo recorte da tela (26/11/2026): ordem de custeio só conta para quem
    // tem a permissão de autorizar custeio — as outras ficam "fora do alcance".
    // Idem a ordem de contrato (30/11/2026; = exigenciaDaOrdem): tipo Contrato,
    // com contrato, sem compra e sem custeio exige "Contratos — autorizar",
    // salvo contrato de apoio institucional. Separa essas ordens (poucas) e as
    // tira da conta — a lista de contratos de apoio é grande demais para a URL.
    let exigemContratos: string[] = []
    if (p.aquisicoes_contratos_autorizacao !== true) {
      const { data: os } = await client
        .from("ordens_pagamento")
        .select("id, contrato_id")
        .eq("emp_proprietaria_id", emp)
        .eq("situacao", SITUACAO_EM_AUTORIZACAO)
        .eq("tipo", "Contrato")
        .not("excluido", "is", true)
        .not("contrato_id", "is", null)
        .is("processo_compra_id", null)
        .is("custeio_id", null)
        .limit(500)
      const lista = (os ?? []) as { id: string; contrato_id: string }[]
      const contratos = [...new Set(lista.map((o) => String(o.contrato_id)))]
      const apoio = new Set<string>()
      for (let i = 0; i < contratos.length; i += 100) {
        const { data: cs } = await client
          .from("contratos")
          .select("id")
          .eq("apoio_institucional", true)
          .in("id", contratos.slice(i, i + 100))
        for (const c of (cs ?? []) as { id: string }[]) apoio.add(String(c.id))
      }
      exigemContratos = lista.filter((o) => !apoio.has(String(o.contrato_id))).map((o) => String(o.id))
    }
    const naFila = (q: Consulta) => {
      let c = head(q)
        .eq("situacao", SITUACAO_EM_AUTORIZACAO)
        .not("excluido", "is", true)
        .not("valor_inicial_cobranca", "is", null)
      if (alcada < ALCADA_SEM_TETO) c = c.lte("valor_inicial_cobranca", alcada)
      if (p.custeio_institucional_autorizacao !== true) c = c.is("custeio_id", null)
      if (exigemContratos.length) c = c.filter("id", "not.in", `(${exigemContratos.join(",")})`)
      return c
    }
    // Vencida e ainda sem autorização (26/11/2026): o custeio de 18/11 ficou
    // parado sem ninguém ser avisado. Item próprio, à frente da fila comum.
    fontes.push({
      chave: "ordens_vencidas_autorizacao",
      titulo: "Ordens vencidas esperando sua autorização",
      descricao: "O vencimento já passou — aprove ou devolva",
      href: pode("aquisicoes_avaliacoes") ? "/painel/compras/avaliacoes" : "/painel/aprovar",
      tabela: "ordens_pagamento",
      montar: (q) => naFila(q).lt("vencimento", hojeSP()),
    })
    fontes.push({
      chave: "ordens",
      titulo: "Ordens aguardando sua autorização",
      descricao: alcada >= ALCADA_SEM_TETO ? "Todas as ordens em autorização" : "Dentro da sua alçada",
      // A tela de avaliações exige a chave de avaliação; "Aprovar" serve aos dois.
      href: pode("aquisicoes_avaliacoes") ? "/painel/compras/avaliacoes" : "/painel/aprovar",
      tabela: "ordens_pagamento",
      montar: (q) => naFila(q),
    })
  }

  // Pessoal
  if (pode("pessoal_gestao")) {
    fontes.push({
      chave: "ferias",
      titulo: "Férias a autorizar",
      descricao: "Gozos pedidos pelos funcionários",
      href: "/painel/pessoal/ferias",
      tabela: "pessoal_ferias_gozo",
      // = gozoAguardandoAutorizacao (tela de Férias): sem decisão e com início.
      // As próprias férias ninguém autoriza (30/11/2026): não contam.
      montar: (q) => {
        const b = head(q).not("autorizado", "is", true).is("data_autorizacao", null).is("cancelado_em", null).not("inicio", "is", null)
        return amb.usuarioId ? b.neq("funcionario_id", amb.usuarioId) : b
      },
    })
  }
  // Reembolsos do ACT: Gestão de Pessoal ou a chave dedicada (17/10).
  if (pode("pessoal_gestao", ["pessoal_reembolsos"])) {
    fontes.push({
      chave: "reembolsos_pessoal",
      titulo: "Reembolsos do ACT a avaliar",
      descricao: "Pedidos dos funcionários",
      href: "/painel/pessoal/reembolsos",
      tabela: "pessoal_reembolsos_act",
      montar: (q) => (amb.usuarioId ? head(q).eq("situacao", "aguardando").neq("funcionario_id", amb.usuarioId) : head(q).eq("situacao", "aguardando")),
    })
  }
  // Diárias: cada porta conta só o seu quadro, com a permissão dela.
  if (pode("pessoal_gestao", ["pessoal_diarias"])) {
    fontes.push({
      chave: "diarias",
      titulo: "Remessas de diárias a avaliar",
      descricao: "Remessas de funcionários aguardando aprovação",
      href: "/painel/pessoal/diarias/remessas",
      tabela: "pessoal_diarias_remessas",
      // 08/10: a avaliação é da remessa (abertas e reenviadas, com valor).
      montar: (q) =>
        amb.usuarioId
          ? remessasAAvaliar(q).eq("beneficiario_tipo", "funcionario").neq("beneficiario_id", amb.usuarioId)
          : remessasAAvaliar(q).eq("beneficiario_tipo", "funcionario"),
    })
  }
  if (pode("diretoria_diarias", ["configuracoes"])) {
    fontes.push({
      chave: "diarias_diretoria",
      titulo: "Remessas de diárias da diretoria",
      descricao: "Remessas de diretores aguardando aprovação",
      href: "/painel/institucional/diretoria/diarias/remessas",
      tabela: "pessoal_diarias_remessas",
      montar: (q) => remessasAAvaliar(q).eq("beneficiario_tipo", "diretor"),
    })
  }
  // Movimento da folha (16/10): a contabilidade recebe; quem envia, depois do corte.
  if (p["pessoal_contabilidade"] === true) {
    fontes.push({
      chave: "folha_receber",
      titulo: "Movimento da folha a receber",
      descricao: "Competência enviada pela entidade, aguardando o recebimento da contabilidade",
      href: "/painel/pessoal/contabilidade",
      tabela: "pessoal_folha_competencias",
      montar: (q) => head(q).is("recebida_em", null),
    })
  }
  if (p["pessoal_contabilidade_envio"] === true) {
    const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
    if (Number(hoje.slice(8, 10)) >= 15) {
      fontes.push({
        chave: "folha_enviar",
        titulo: "Movimento da folha a enviar",
        descricao: "Passou o dia 15: confira e envie a competência à contabilidade",
        href: `/painel/pessoal/contabilidade/${hoje.slice(0, 7)}`,
        tabela: "pessoal_folha_competencias",
        montar: (q) => head(q),
        contarCom: async () => {
          const { count, error } = await client
            .from("pessoal_folha_competencias")
            .select("id", { count: "exact", head: true })
            .eq("emp_proprietaria_id", emp)
            .eq("competencia", hoje.slice(0, 7))
          if (error) return null
          return (count ?? 0) > 0 ? 0 : 1
        },
      })
    }
  }
  // Ponto (16/11): dias com alerta nas marcações sem ajuste nem conferência,
  // nas remessas abertas — a fila "Dias para conferir" da remessa.
  if (pode("pessoal_gestao")) {
    const fonte: Fonte = {
      chave: "ponto_conferir",
      titulo: "Dias do ponto para conferir",
      descricao: "Alertas nas marcações das remessas abertas, sem ajuste nem conferência",
      href: "/painel/pessoal/ponto",
      tabela: "pessoal_registro_ponto",
      montar: (q) => head(q),
      contarCom: async () => {
        const c = await contagemDiasParaConferir(client, emp).catch(() => null)
        if (!c) return null
        // Uma remessa só: o link vai direto à fila dela; várias, à lista.
        if (c.remessas.length === 1) {
          fonte.href = `/painel/pessoal/ponto/${c.remessas[0].id}?aba=indicadores#dias-para-conferir`
          fonte.descricao = `${c.remessas[0].nome}: alertas nas marcações sem ajuste nem conferência`
        } else if (c.remessas.length > 1) {
          fonte.descricao = c.remessas.map((r) => `${r.nome} (${r.dias})`).join(" · ")
        }
        return c.total
      },
    }
    fontes.push(fonte)
    fontes.push({
      chave: "sem_jornada",
      titulo: "Funcionários sem jornada vinculada",
      descricao: "Sem jornada, o uso fora do expediente não é registrado e o ponto não tem com o que comparar",
      href: "/painel/pessoal/atribuicoes/jornadas",
      tabela: "pessoal_jornada_funcionarios",
      montar: (q) => head(q),
      contarCom: async () => (await funcionariosSemJornada(client, emp))?.total ?? null,
    })
    const usoFora: Fonte = {
      chave: "uso_fora_aviso",
      titulo: "Uso fora do expediente para olhar",
      descricao: `Neste mês, ainda não vistos: acima de ${LIMITE_AVISO_MES_MIN / 60} h fora do expediente ou uso em férias e afastamentos`,
      href: "/painel/pessoal/ponto/fora-do-expediente",
      tabela: "pessoal_uso_painel",
      montar: (q) => head(q),
      contarCom: async () => {
        const a = await avisosDeUsoDoMes(amb.usuarioId).catch(() => null)
        if (!a) return null
        const partes = [
          a.acimaDoLimite ? `${a.acimaDoLimite} acima de ${LIMITE_AVISO_MES_MIN / 60} h no mês` : "",
          a.emAfastamento ? `${a.emAfastamento} com uso em férias ou afastamento` : "",
        ].filter(Boolean)
        if (partes.length) usoFora.descricao = partes.join(" · ")
        return a.total
      },
    }
    fontes.push(usoFora)
    // Plano de saúde (25/11): reajuste anual sem tabela nova, alertas da
    // conferência do mês (perda do direito pela idade, desligado ou
    // dependente inativo ainda no plano, comprovante de estudante vencido,
    // falta de dado, tabela ou regra) e quem muda de faixa no mês seguinte.
    const planoSaude: Fonte = {
      chave: "plano_saude",
      titulo: "Plano de saúde para conferir",
      descricao: "Reajuste anual, alertas do mês e mudanças de faixa etária no mês seguinte",
      href: "/painel/pessoal/plano-saude/mes",
      tabela: "pessoal_saude_beneficiarios",
      montar: (q) => head(q),
      contarCom: async () => {
        const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
        const a = await avisosPlanoSaude(hoje).catch(() => null)
        if (!a) return null
        const partes = [
          a.comAlerta ? `${a.comAlerta} beneficiário${a.comAlerta === 1 ? "" : "s"} com alerta neste mês` : "",
          a.mudamDeFaixa ? `${a.mudamDeFaixa} muda${a.mudamDeFaixa === 1 ? "" : "m"} de faixa no mês que vem` : "",
          ...a.reajustes.map((r) => `${r.contrato}: reajuste anual sem a tabela nova (${r.produtos.join(", ")})`),
        ].filter(Boolean)
        if (partes.length) planoSaude.descricao = partes.join(" · ")
        planoSaude.href = `/painel/pessoal/plano-saude/mes?mes=${a.competencia}`
        return a.total
      },
    }
    fontes.push(planoSaude)
    // Acerto recorrente do banco de horas (27/11): mês configurado (o ACT
    // costuma fixá-lo) sem o acerto lançado, no próprio mês e no seguinte.
    const acertoRec: Fonte = {
      chave: "ponto_acerto_recorrente",
      titulo: "Acerto do banco de horas a lançar",
      descricao: "Mês de zeramento do banco de horas configurado para a entidade",
      href: "/painel/pessoal/ponto?aba=acertos",
      tabela: "pessoal_ponto_acertos",
      montar: (q) => head(q),
      contarCom: async () => {
        const [config, lancados] = await Promise.all([configAcerto(), competenciasComAcerto()]).catch(() => [null, null] as const)
        if (!config || !lancados) return null
        const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
        const pend = acertosRecorrentesPendentes(config.meses, lancados, hoje)
        if (pend.length === 1) {
          acertoRec.href = `/painel/pessoal/ponto/acertos/novo?competencia=${pend[0]}`
          acertoRec.descricao = `Zeramento de ${pend[0].slice(5, 7)}/${pend[0].slice(0, 4)} previsto e ainda não lançado`
        }
        return pend.length
      },
    }
    fontes.push(acertoRec)
    // Justificativas do ponto a decidir (Onda B, 29/11/2026).
    fontes.push({
      chave: "ponto_justificativas",
      titulo: "Justificativas do ponto a decidir",
      descricao: "O que os funcionários responderam sobre os dias com ocorrência",
      href: "/painel/pessoal/ponto/justificativas",
      tabela: "pessoal_ponto_justificativas",
      // A própria justificativa ninguém decide: não conta.
      montar: (q) => (amb.usuarioId ? head(q).eq("situacao", "enviada").neq("funcionario_id", amb.usuarioId) : head(q).eq("situacao", "enviada")),
      // O mesmo corte da lista (Onda 3, 04/12/2026): remessa aberta, registro liberado, funcionário ativo.
      contarCom: async () => {
        try {
          const { contarJustificativasADecidir } = await import("@/lib/db/ponto-justificativas")
          return await contarJustificativasADecidir(undefined, amb.usuarioId ?? undefined)
        } catch {
          return null
        }
      },
    })
    // Pedidos de compensação do banco de horas (19/12/2026).
    fontes.push({
      chave: "ponto_compensacoes",
      titulo: "Compensações do banco de horas a autorizar",
      descricao: "Funcionários que pediram para compensar o banco de horas",
      href: "/painel/pessoal/ponto/compensacoes",
      tabela: "pessoal_ponto_compensacoes",
      // O próprio pedido ninguém decide: não conta.
      montar: (q) => (amb.usuarioId ? head(q).eq("situacao", "aguardando").neq("funcionario_id", amb.usuarioId) : head(q).eq("situacao", "aguardando")),
    })
    // Contestações do espelho sem resposta (Onda 4, 29/11/2026).
    fontes.push({
      chave: "ponto_contestacoes",
      titulo: "Contestações do espelho de ponto",
      descricao: "Funcionários que não concordaram com o espelho do mês",
      href: "/painel/pessoal/ponto/ciencia",
      tabela: "pessoal_ponto_ciencias",
      // A própria contestação ninguém responde: não conta.
      montar: (q) =>
        amb.usuarioId
          ? head(q).eq("resposta", "contesto").is("decisao", null).neq("funcionario_id", amb.usuarioId)
          : head(q).eq("resposta", "contesto").is("decisao", null),
    })
    // Admissões e desligamentos (30/11/2026): roteiros abertos e experiência terminando.
    fontes.push({
      chave: "pessoal_roteiros",
      titulo: "Roteiros de admissão e desligamento abertos",
      descricao: "Entradas e saídas com itens a resolver",
      href: "/painel/pessoal/roteiros",
      tabela: "pessoal_roteiros",
      montar: (q) => head(q).is("concluido_em", null),
    })
    fontes.push({
      chave: "pessoal_experiencia",
      titulo: "Contrato de experiência terminando",
      descricao: "Prorrogar, efetivar ou desligar",
      href: "/painel/pessoal/roteiros",
      tabela: "pessoal_roteiros",
      montar: (q) => head(q),
      contarCom: async () => (await avisosExperiencia().catch(() => null))?.length ?? null,
    })
  }
  if (pode("pessoal_gestao", ["pessoal_faltas_justificadas"])) {
    fontes.push({
      chave: "faltas",
      titulo: "Faltas justificadas a autorizar",
      descricao: "Pedidos sem decisão",
      href: "/painel/pessoal/faltas",
      tabela: "pessoal_faltas_justificadas",
      // Aguardando = nem autorizada nem recusada (falso conta como sem decisão).
      montar: (q) => {
        const b = head(q).not("autorizado", "is", true).not("recusado", "is", true).is("cancelado_em", null)
        return amb.usuarioId ? b.neq("funcionario_id", amb.usuarioId) : b
      },
    })
  }

  // Filiação
  if (pode("filiacao_gestao")) {
    fontes.push({
      chave: "filiacao_solicitacoes",
      titulo: "Solicitações de filiação",
      descricao: "Fichas públicas aguardando avaliação",
      href: "/painel/filiados/solicitacoes",
      tabela: "filiacao_solicitacoes",
      montar: (q) => head(q).eq("situacao", "nao_avaliada"),
    })
    // Ficha enviada há mais tempo que o prazo da entidade (revisão da Filiação, item 31).
    fontes.push({
      chave: "filiacao_solicitacoes_atrasadas",
      titulo: "Fichas de filiação fora do prazo",
      descricao: "Passaram do prazo que a entidade se deu para avaliar",
      href: "/painel/filiados/solicitacoes?situacao=nao_avaliada",
      tabela: "filiacao_solicitacoes",
      montar: (q) => head(q),
      contarCom: () =>
        import("@/lib/db/filiacao-publica")
          .then((m) => m.contarForaDoPrazo())
          .catch(() => null),
    })
    // Quem começou a ficha e parou (sem concluir ou sem o PDF assinado): um
    // contato da secretaria costuma destravar. Registrar o contato renova a data.
    fontes.push({
      chave: "filiacao_fichas_paradas",
      titulo: "Fichas de filiação paradas",
      descricao: `Começaram a ficha e não enviaram a ficha assinada há ${DIAS_FICHA_PARADA} dias ou mais`,
      href: "/painel/filiados/solicitacoes#paradas",
      tabela: "filiacao_solicitacoes",
      montar: (q) =>
        head(q)
          .in("situacao", ["em_preenchimento", "aguardando_assinatura"])
          .lt("updated_at", new Date(Date.now() - DIAS_FICHA_PARADA * 86_400_000).toISOString()),
    })
    // Processo de filiação ou desfiliação parado numa etapa há mais de 30 dias
    // (revisão da Filiação, item 31): a desfiliação "aguarda fonte" por dois
    // meses enquanto o desconto segue, sem ninguém ser avisado. Conta pela data
    // em que entrou na etapa; cadastro antigo SEM a data conta também — veio
    // do sistema anterior já na etapa, então está nela há meses.
    fontes.push({
      chave: "filiacao_processos_parados",
      titulo: "Processos de filiação parados",
      descricao: "Filiações e desfiliações na mesma etapa do Acompanhamento há mais de 30 dias (ou sem data, do sistema anterior)",
      href: "/painel/filiados/acompanhamento",
      tabela: "filiacoes",
      montar: (q) =>
        head(q)
          .in("filiacao_condicao", [...EM_ANDAMENTO_FILIACAO, ...EM_ANDAMENTO_DESFILIACAO])
          .not("filiacao_excluida", "is", true)
          .is("anonimizada_em", null)
          .or(`condicao_desde.is.null,condicao_desde.lt.${new Date(Date.now() - 30 * 86_400_000).toISOString()}`),
    })
    // Pedidos do portal (desfiliação, mudança de emprego) esperando a equipe
    // (revisão da Filiação, itens 32 e 34) e o e-mail informado na Oposição
    // que aguarda a confirmação (15/12/2026).
    fontes.push({
      chave: "filiacao_pedidos_portal",
      titulo: "Pedidos do portal",
      descricao: "Desfiliações e mudanças de emprego pedidas pelos filiados no portal, e e-mails informados na Oposição",
      href: "/painel/filiados/pedidos-portal",
      tabela: "filiacao_solicitacoes_portal",
      montar: (q) => head(q).eq("situacao", "pendente"),
    })
    // Rescisão homologada no Jurídico com o vínculo ainda aberto (30/12/2026).
    fontes.push({
      chave: "homologacao_desfiliacao",
      titulo: "Desfiliações por homologação",
      descricao: "Filiados com a rescisão homologada e o vínculo com a empresa ainda aberto",
      href: "/painel/filiados/homologacoes",
      tabela: "juridico_homologacoes",
      montar: (q) => head(q),
      contarCom: () => contarPropostas({ client, emp }).catch(() => null),
    })
  }

  // Controle de envio das relações de desconto: empresas atrasadas (sem
  // cobrança registrada há DIAS_SILENCIO_COBRANCA dias) e inclusões/exclusões
  // de desconto ainda não comunicadas. Só com o controle ativado.
  if (pode("filiacao_receitas", ["filiacao_gestao"])) {
    fontes.push({
      chave: "repasse_atrasado",
      titulo: "Relações de desconto atrasadas",
      descricao: `Empresas sem relação ou sem depósito no prazo, sem cobrança nos últimos ${DIAS_SILENCIO_COBRANCA} dias`,
      href: "/painel/filiados/receitas/controle",
      tabela: "filiacao_repasse_eventos",
      montar: (q) => head(q),
      contarCom: () => empresasParaCobrar().catch(() => null),
    })
    // A cobrança automática parou sem resposta, ou não consegue cobrar (revisão
    // da Filiação, item 37).
    fontes.push({
      chave: "repasse_automatica_parada",
      titulo: "Cobrança automática parada",
      descricao: "Empresas em atraso que já receberam todas as cobranças automáticas, ou sem contato da folha com e-mail",
      href: "/painel/filiados/receitas/controle",
      tabela: "filiacao_repasse_eventos",
      montar: (q) => head(q),
      contarCom: () =>
        cobrancasAutomaticasParadas()
          .then((l) => l.length)
          .catch(() => null),
    })
    fontes.push({
      chave: "repasse_rh_lancar",
      titulo: "Relações enviadas pelo RH a lançar",
      descricao: "Arquivos que as empresas mandaram pelo link e ainda não foram lançados em Receitas",
      href: "/painel/filiados/receitas/controle?ver=pendentes",
      tabela: "filiacao_repasse_envios",
      montar: (q) => head(q),
      contarCom: () => relacoesDoRhALancar().catch(() => null),
    })
    fontes.push({
      chave: "desconto_exclusao_nao_cumprida",
      titulo: "Exclusões de desconto não cumpridas",
      descricao: "Pessoas comunicadas como excluir o desconto que continuam sendo descontadas pela empresa",
      href: "/painel/filiados/receitas/controle",
      tabela: "filiacao_desconto_comunicacoes",
      montar: (q) => head(q),
      contarCom: () =>
        exclusoesNaoCumpridas()
          .then((l) => l.length)
          .catch(() => null),
    })
    fontes.push({
      chave: "desconto_comunicar",
      titulo: "Inclusões e exclusões a comunicar",
      descricao: "Empresas que ainda não sabem de filiações ou desfiliações",
      href: "/painel/filiados/receitas/controle",
      tabela: "filiacao_desconto_comunicacoes",
      montar: (q) => head(q),
      contarCom: () =>
        contagemPendenciasDesconto()
          .then((m) => m.size)
          .catch(() => null),
    })
  }

  // Jurídico: reembolsos ao escritório (o reembolso a filiado não passa por
  // avaliação — nasce com a ordem).
  if (pode("juridico_gestao", ["juridico_geral"])) {
    fontes.push({
      chave: "reembolsos_juridico",
      titulo: "Reembolsos jurídicos a avaliar",
      descricao: "Despesas do escritório aguardando aprovação",
      href: "/painel/juridico/reembolsos",
      tabela: "juridico_reembolsos",
      montar: (q) => head(q).or("situacao.is.null,situacao.not.in.(aprovado,reprovado)"),
    })
  }

  // Espaços
  if (pode("espacos", ["espacos_gestao"])) {
    fontes.push({
      chave: "espacos",
      titulo: "Pedidos de espaço em análise",
      descricao: "Solicitados ou em análise",
      href: "/painel/espacos/pedidos",
      tabela: "cessao_solicitacoes",
      montar: (q) => head(q).in("situacao", ["solicitada", "em_analise"]),
    })
  }

  // Viagens
  if (pode("viagens_gestao")) {
    fontes.push({
      chave: "viagens",
      titulo: "Viagens a atender",
      descricao: "Pedidos solicitados ou em atendimento",
      href: "/painel/institucional/viagens",
      tabela: "viagens_solicitacoes",
      montar: (q) => head(q).in("situacao", ["solicitada", "em_atendimento"]),
    })
  }

  // Custeio institucional (21/12/2026): custeio submetido espera quem autoriza.
  if (p["custeio_institucional_autorizacao"] === true) {
    const aguardando = (q: Consulta) => head(q).eq("situacao", "aguardando_autorizacao").not("excluido", "is", true)
    const hoje = hojeSP()
    // Parado (21/12/2026): à frente da fila comum, como as ordens vencidas.
    // Vencido = o primeiro vencimento já passou e ninguém decidiu.
    fontes.push({
      chave: "custeios_vencidos_autorizacao",
      titulo: "Custeios vencidos esperando sua autorização",
      descricao: "O primeiro vencimento já passou — autorize ou reprove",
      href: "/painel/institucional/custeios?situacao=aguardando_autorizacao",
      tabela: "institucional_custeios",
      montar: (q) => aguardando(q).lt("primeiro_vencimento", hoje),
    })
    // Sem decisão há mais de DIAS_PARADA dias (e ainda não vencido, para não
    // contar duas vezes), contados da submissão (submetido_em, 21/12/2026):
    // anexar a formalização depois não reinicia o prazo.
    fontes.push({
      chave: "custeios_parados_autorizacao",
      titulo: `Custeios esperando autorização há mais de ${DIAS_PARADA} dias`,
      descricao: "Submetidos e ainda sem decisão",
      href: "/painel/institucional/custeios?situacao=aguardando_autorizacao",
      tabela: "institucional_custeios",
      montar: (q) =>
        aguardando(q)
          .lt("submetido_em", dataLimiteParada())
          .or(`primeiro_vencimento.is.null,primeiro_vencimento.gte.${hoje}`),
    })
    fontes.push({
      chave: "custeios_autorizar",
      titulo: "Custeios aguardando sua autorização",
      descricao: "Custeios institucionais submetidos — autorize ou reprove",
      href: "/painel/institucional/custeios?situacao=aguardando_autorizacao",
      tabela: "institucional_custeios",
      montar: (q) => aguardando(q),
    })
  }

  // Aquisição: ordens de compra que EU lancei e o avaliador devolveu (16/11).
  if (amb.usuarioId && pode("aquisicoes_compras_edicao", ["aquisicoes_compra_direta", "aquisicoes_comprador"])) {
    const usuarioId = amb.usuarioId
    fontes.push({
      chave: "compras_devolvidas",
      titulo: "Compras devolvidas para você",
      descricao: "Ordens que o avaliador devolveu pedindo ajuste: corrija ou responda e reenvie",
      href: "/painel/compras/minhas#devolvidas",
      tabela: "ordens_pagamento",
      montar: (q) => head(q),
      contarCom: async () => {
        const { ordensDevolvidasDe } = await import("@/lib/db/compras-ordens-devolvidas")
        return (await ordensDevolvidasDe(usuarioId, { client, tenantId: emp }).catch(() => null))?.length ?? null
      },
    })
  }

  // Ordens de OUTRAS origens (reembolso, diária, custeio…) que eu lancei e
  // foram devolvidas (26/11/2026): antes ninguém era avisado.
  if (amb.usuarioId) {
    const usuarioId = amb.usuarioId
    fontes.push({
      chave: "ordens_devolvidas",
      titulo: "Ordens devolvidas para você",
      descricao: "Reembolsos, diárias e outras ordens que você lançou e o avaliador devolveu: corrija na origem",
      href: "/painel/devolvidas",
      tabela: "ordens_pagamento",
      montar: (q) => head(q),
      contarCom: async () => {
        const { ordensDevolvidasDe } = await import("@/lib/db/compras-ordens-devolvidas")
        return (await ordensDevolvidasDe(usuarioId, { client, tenantId: emp }, "outras").catch(() => null))?.length ?? null
      },
    })
  }

  // Aquisição: a fila do comprador (mesmo critério da Área do comprador):
  // Via Aquisição, não cancelada, não comprada — a cotar, em cotação ou cotada.
  if (pode("aquisicoes_comprador")) {
    fontes.push({
      chave: "compras_comprador",
      titulo: "Aquisições aguardando o comprador",
      descricao: "Solicitações a cotar, cotações abertas e cotadas a comprar",
      href: "/painel/compras/comprador",
      tabela: "compras_solicitacoes",
      montar: (q) => head(q).eq("aquisicao_direta", false).eq("cancelado", false).eq("comprado", false),
    })
  }

  // Aquisição: fornecimentos a receber
  if (pode("aquisicoes_recebimentos", ["aquisicoes_compras_edicao"])) {
    fontes.push({
      chave: "recebimentos",
      titulo: "Fornecimentos a receber",
      descricao: "Compras entregues ou a entregar sem recebimento",
      href: "/painel/compras/recebimentos",
      tabela: "compras_fornecimentos",
      // Compra cancelada pelo vendedor não tem o que receber.
      montar: (q) => head(q).eq("recebido", false).or("cancelamento_desfecho.is.null,cancelamento_parcial.eq.true"),
    })
  }

  // Compras em marketplace que EU fiz e cuja nota do vendedor não chegou
  // (supabase/compras-marketplace.sql; sem a coluna, a fonte some).
  if (amb.usuarioId && pode("aquisicoes_compras_edicao", ["aquisicoes_compra_direta", "aquisicoes_comprador"])) {
    const usuarioId = amb.usuarioId
    fontes.push({
      chave: "notas_marketplace",
      titulo: "Notas fiscais a receber",
      descricao: "Suas compras em marketplace sem a nota do vendedor",
      href: "/painel/compras/notas-a-receber",
      tabela: "compras_fornecimentos",
      // Como a página Notas a receber: processo cancelado não conta.
      montar: (q) =>
        q
          .select("id, compras_solicitacoes!inner(cancelado)", { count: "exact", head: true })
          .eq("emp_proprietaria_id", emp)
          .eq("nota_a_receber", true)
          .eq("comprador_id", usuarioId)
          .not("compras_solicitacoes.cancelado", "is", true),
    })
    // Crédito de compra cancelada vencendo nos próximos 30 dias sem uso.
    const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
    const limite = new Date(Date.now() + 30 * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
    fontes.push({
      chave: "creditos_vencendo",
      titulo: "Créditos com fornecedor perto de vencer",
      descricao: "Compras canceladas que viraram crédito e vencem em até 30 dias",
      href: "/painel/compras/notas-a-receber#creditos",
      tabela: "compras_fornecimentos",
      montar: (q) =>
        head(q)
          .eq("cancelamento_desfecho", "credito")
          .is("credito_usado_em", null)
          .gte("credito_validade", hoje)
          .lte("credito_validade", limite),
    })
  }

  // Minhas assinaturas pendentes (ofícios, termos, minutas) — o signatário é
  // identificado pelo e-mail do convite. "Aprovar" lista todas elas.
  const email = (amb.email ?? "").trim().toLowerCase()
  if (email) {
    fontes.push({
      chave: "assinaturas",
      titulo: "Documentos aguardando sua assinatura",
      descricao: "Ofícios, termos e minutas enviados para você",
      href: "/painel/aprovar",
      tabela: "documento_assinaturas",
      montar: (q) => head(q).eq("situacao", "pendente").ilike("email", email),
    })
  }

  // Atendimentos do portal esperando a equipe (novos ou com resposta nova).
  // Saúde (RIPD de saúde, R2) conta só para a equipe de saúde, como na tela.
  const lerGeral = pode(LEITURA_ATENDIMENTO_GERAL[0], [...LEITURA_ATENDIMENTO_GERAL.slice(1)])
  const lerSaude = pode(EQUIPE_ATENDIMENTO_SAUDE.chave, [...EQUIPE_ATENDIMENTO_SAUDE.alternativas])
  if (lerGeral || lerSaude) {
    fontes.push({
      chave: "atendimentos",
      titulo: "Atendimentos do portal",
      descricao: lerGeral ? "Solicitações de filiados esperando a equipe" : "Pedidos de saúde esperando a equipe",
      href: "/painel/filiados/atendimentos?situacao=aguardando",
      tabela: "portal_atendimentos",
      montar: (q) => {
        const base = head(q).in("situacao", ATENDIMENTO_AGUARDANDO_EQUIPE)
        if (lerGeral && lerSaude) return base
        return lerGeral ? base.neq("assunto", "saude") : base.eq("assunto", "saude")
      },
    })
  }

  // Deliberações das atas com prazo vencido e ainda não cumpridas — para quem
  // registra as atas e acompanha as decisões, só até o nível de sigilo dele
  // (o lembrete diário leva só a contagem, nunca o assunto).
  const sigilosDeliberacoes = sigilosVisiveis(nivelSigilo(p))
  const hojeDeliberacoes = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
  // As que estão sob a responsabilidade da própria pessoa (responsável usuário).
  if (amb.usuarioId && sigilosDeliberacoes.length > 0) {
    const usuarioId = amb.usuarioId
    fontes.push({
      chave: "deliberacoes_minhas_vencidas",
      titulo: "Deliberações sob sua responsabilidade vencidas",
      descricao: "Decisões das atas que cabe a você cumprir, com o prazo passado",
      href: "/painel/institucional/deliberacoes?prazo=vencido&responsavel=eu",
      tabela: "reuniao_deliberacao",
      montar: (q) =>
        head(q)
          .eq("responsavel_id", usuarioId)
          .in("situacao", ["a_cumprir", "em_execucao"])
          .in("sigilo", sigilosDeliberacoes)
          .lt("prazo", hojeDeliberacoes),
    })
  }
  // Lembrete ANTES do prazo, só para o responsável: vence de hoje até DIAS_AVISO_PRAZO.
  if (amb.usuarioId && sigilosDeliberacoes.length > 0) {
    const usuarioId = amb.usuarioId
    fontes.push({
      chave: "deliberacoes_minhas_proximas",
      titulo: `Deliberações sob sua responsabilidade que vencem em até ${DIAS_AVISO_PRAZO} dias`,
      descricao: "Decisões das atas que cabe a você cumprir, com o prazo chegando",
      href: "/painel/institucional/deliberacoes?prazo=proximo&responsavel=eu",
      tabela: "reuniao_deliberacao",
      montar: (q) =>
        head(q)
          .eq("responsavel_id", usuarioId)
          .in("situacao", ["a_cumprir", "em_execucao"])
          .in("sigilo", sigilosDeliberacoes)
          .gte("prazo", hojeDeliberacoes)
          .lte("prazo", somarDias(hojeDeliberacoes, DIAS_AVISO_PRAZO)),
    })
  }
  if (pode("diretoria_reunioes") && sigilosDeliberacoes.length > 0) {
    fontes.push({
      chave: "deliberacoes_vencidas",
      titulo: "Deliberações com prazo vencido",
      descricao: "Decisões das atas a cumprir ou em execução com o prazo passado",
      href: "/painel/institucional/deliberacoes?prazo=vencido",
      tabela: "reuniao_deliberacao",
      montar: (q) =>
        head(q)
          .in("situacao", ["a_cumprir", "em_execucao"])
          .in("sigilo", sigilosDeliberacoes)
          .lt("prazo", hojeDeliberacoes),
    })
  }

  // Dias do meu ponto a justificar (Onda B, 29/11/2026): sai das marcações
  // do registro liberado; só conta para quem tem registro de ponto.
  if (amb.usuarioId) {
    const usuarioId = amb.usuarioId
    fontes.push({
      chave: "ponto_meus_dias",
      titulo: "Dias do seu ponto a justificar",
      descricao: "Hora extra sem autorização, marcação faltando ou ausência",
      href: "/painel/perfil/ponto#justificativas",
      tabela: "pessoal_ponto_justificativas",
      montar: (q) => head(q),
      contarCom: async () => {
        try {
          const { diasParaJustificar } = await import("@/lib/db/ponto-justificativas")
          const { dias } = await diasParaJustificar([usuarioId])
          return dias.filter((d) => d.situacao === "pendente" || d.situacao === "recusada").length
        } catch {
          return null
        }
      },
    })
    // Espelhos do meu ponto esperando a minha ciência (Onda 4, 29/11/2026).
    fontes.push({
      chave: "ponto_minha_ciencia",
      titulo: "Espelho de ponto para dar ciência",
      descricao: "Confira o mês e responda: de acordo ou contestar",
      href: "/painel/perfil/ponto#ciencia",
      tabela: "pessoal_ponto_ciencias",
      montar: (q) => head(q),
      contarCom: async () => {
        try {
          const [{ cienciasDoFuncionario }, { cienciaAFazer }] = await Promise.all([import("@/lib/db/ponto-ciencia"), import("@/lib/ponto-ciencia")])
          const { disponivel, espelhos } = await cienciasDoFuncionario(usuarioId)
          return disponivel ? espelhos.filter((e) => cienciaAFazer(e.situacao)).length : null
        } catch {
          return null
        }
      },
    })
  }

  // Minhas tarefas com o prazo vencido ou vencendo (19/11/2026). Responsável
  // pode ser qualquer pessoa do painel: sem gate de permissão — o link abre
  // Meu perfil → Minhas tarefas, aberto a todos.
  if (amb.usuarioId) {
    const usuarioId = amb.usuarioId
    const hojeTarefas = hojeDeliberacoes
    const minhasAbertas = (q: Consulta) => head(q).eq("demandado_id", usuarioId).not("concluido", "is", true)
    fontes.push({
      chave: "tarefas_minhas_atrasadas",
      titulo: "Suas tarefas atrasadas",
      descricao: "Tarefas de que você é o responsável com o prazo vencido",
      href: "/painel/perfil/tarefas?status=atrasadas",
      tabela: "demandas_check_tarefas",
      montar: (q) => minhasAbertas(q).lt("data_prazo_entrega", hojeTarefas),
    })
    fontes.push({
      chave: "tarefas_minhas_proximas",
      titulo: "Suas tarefas que vencem hoje ou amanhã",
      descricao: "Tarefas de que você é o responsável com o prazo chegando",
      href: "/painel/perfil/tarefas",
      tabela: "demandas_check_tarefas",
      montar: (q) =>
        minhasAbertas(q).gte("data_prazo_entrega", hojeTarefas).lte("data_prazo_entrega", somarDias(hojeTarefas, 1)),
    })
  }

  // Sugestões de anomalia do sistema esperando quem tem Anomalias (19/11/2026).
  if (pode("ferramentas_anomalias")) {
    fontes.push({
      chave: "anomalias_sugeridas",
      titulo: "Sugestões de anomalia a avaliar",
      descricao: "O sistema achou ocorrências que podem ser anomalias: abra ou descarte",
      href: "/painel/ferramentas/anomalias#sugestoes",
      tabela: "ferramentas_anomalias_sugestoes",
      montar: (q) => head(q).eq("situacao", "pendente"),
    })
  }

  // Ofícios que a pessoa enviou e ainda esperam assinatura (23/11/2026): o
  // mesmo prazo do primeiro lembrete (lib/db/oficios-lembrete.ts).
  if (amb.usuarioId && pode("ferramentas_oficios")) {
    const usuarioId = amb.usuarioId
    const limite = new Date(Date.now() - DIAS_OFICIO_PARADO * 86_400_000).toISOString()
    fontes.push({
      chave: "oficios_parados_assinatura",
      titulo: "Seus ofícios esperando assinatura",
      descricao: `Enviados há mais de ${DIAS_OFICIO_PARADO} dias e ainda sem assinatura: reenvie o convite ou finalize com o PDF assinado`,
      href: "/painel/ferramentas/oficios?situacao=Aguardando%20assinatura",
      tabela: "oficios",
      montar: (q) => head(q).eq("enviado_por_id", usuarioId).eq("situacao", "Aguardando assinatura").lte("updated_at", limite),
    })
  }

  // Relatos de problema ou sugestão sobre o sistema (viram demandas).
  if (pode("ferramentas_demandas", ["ferramentas_tarefas"])) {
    fontes.push({
      chave: "relatos_sistema",
      titulo: "Relatos do sistema a tratar",
      descricao: "Problemas e sugestões enviados pelo menu de ajuda",
      href: `/painel/ferramentas/demandas?tipo=${encodeURIComponent(TIPO_DEMANDA_FEEDBACK)}&situacao=abertas`,
      tabela: "demandas",
      montar: (q) => head(q).eq("tipo", TIPO_DEMANDA_FEEDBACK).neq("situacao", "Feito"),
    })
  }

  // Revisões preventivas da frota próximas ou vencidas (mesmo critério do aviso diário).
  if (pode("veiculos_gestao")) {
    fontes.push({
      chave: "preventivas",
      titulo: "Revisões preventivas da frota",
      descricao: "Próximas ou vencidas",
      href: "/painel/veiculos/manutencoes",
      tabela: "veiculos_manutencao_planos",
      montar: (q) => head(q),
      contarCom: async () => {
        try {
          const { ativo, linhas } = await situacaoDosPlanos(undefined, { admin: client, emp })
          return ativo ? linhas.filter((l) => l.vencido || l.proximo).length : null
        } catch {
          return null
        }
      },
    })
  }

  // Possível SEGUNDO PAGAMENTO (30/11/2026): par de possível duplicidade em
  // que uma das ordens já está paga ou em Processando — o dinheiro pode sair
  // duas vezes. Conta na entidade do item (comTenant): o lembrete diário roda
  // fora de uma requisição dela.
  if (pode("financeiro_pagamento")) {
    fontes.push({
      chave: "ordens_segundo_pagamento",
      titulo: "Possível segundo pagamento",
      descricao: "Ordem a pagar parecida com outra já paga ou em Processando",
      href: "/painel/financeiro/ordens?pendencia=duplicadas",
      tabela: "ordens_pagamento",
      montar: (q) => head(q),
      contarCom: async () => {
        try {
          const [{ comTenant }, { paresDuplicadasAPagar }, { SITUACOES_JA_PAGAS }] = await Promise.all([
            import("@/lib/tenant-contexto"),
            import("@/lib/db/ordens-pendencias"),
            import("@/lib/db/ordens-duplicidade"),
          ])
          const pares = await comTenant({ tenantId: emp, origem: "" }, () => paresDuplicadasAPagar())
          return pares.filter((p) => [p.a, p.b].some((o) => SITUACOES_JA_PAGAS.includes(String(o.situacao)))).length
        } catch {
          return null
        }
      },
    })
  }

  // Contas bancárias que o funcionário/diretor incluiu, alterou ou excluiu no
  // Meu perfil: só valem depois que quem paga ordens confirma.
  if (pode("financeiro_pagamento")) {
    fontes.push({
      chave: "dados_bancarios_alteracoes",
      titulo: "Dados bancários a confirmar",
      descricao: "Contas incluídas, alteradas ou excluídas por funcionários, diretores e filiados",
      href: "/painel/financeiro/contas-bancarias/alteracoes",
      tabela: "financeiro_dados_bancarios_alteracoes",
      montar: (q) => head(q).eq("situacao", "aguardando"),
    })
  }

  // Tributos: guias previstas que vencem em até 7 dias (ou já venceram) sem a
  // guia lançada — o mesmo vermelho da tela. As previstas se completam antes
  // de contar (também no lembrete diário, sem requisição).
  if (pode("financeiro_tributos")) {
    const ate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + 7 * 86400000))
    const guiasAVencer: Montar = (q) =>
      head(q).eq("situacao", "aguardando_guia").not("vencimento", "is", null).lte("vencimento", ate)
    fontes.push({
      chave: "tributos_guias",
      titulo: "Guias de tributos a vencer",
      descricao: "Vencem em até 7 dias (ou venceram) e a guia não foi lançada",
      href: "/painel/financeiro/tributos",
      tabela: "financeiro_tributos_lancamentos",
      montar: guiasAVencer,
      contarCom: async () => {
        try {
          const { garantirGuiasPrevistas } = await import("@/lib/db/tributos")
          await garantirGuiasPrevistas(undefined, { admin: client, emp })
        } catch {
          // sem a migração ou fora do ar: conta o que houver
        }
        return contar(client, "financeiro_tributos_lancamentos", guiasAVencer)
      },
    })
  }

  // Coordenação: os pedidos dos funcionários dos departamentos que a pessoa
  // coordena (mesmo critério de lib/db/coordenador.ts). Só entra o que a
  // permissão de Pessoal ainda não traz — senão o mesmo pedido contaria duas vezes.
  const equipe = amb.usuarioId ? await equipeCoordenada(client, emp, amb.usuarioId) : []
  if (equipe.length > 0) {
    if (!pode("pessoal_gestao")) {
      fontes.push({
        chave: "coord_ferias",
        titulo: "Férias da equipe a autorizar",
        descricao: "Pedidos dos funcionários que você coordena",
        href: "/painel?aba=coordenacao#pedidos",
        tabela: "pessoal_ferias_gozo",
        montar: (q) =>
          head(q)
            .in("funcionario_id", equipe)
            .not("autorizado", "is", true)
            .is("data_autorizacao", null)
            .is("cancelado_em", null)
            .not("inicio", "is", null),
      })
    }
    if (!pode("pessoal_gestao", ["pessoal_faltas_justificadas"])) {
      fontes.push({
        chave: "coord_faltas",
        titulo: "Faltas justificadas da equipe",
        descricao: "Pedidos dos funcionários que você coordena",
        href: "/painel?aba=coordenacao#pedidos",
        tabela: "pessoal_faltas_justificadas",
        montar: (q) =>
          head(q).in("funcionario_id", equipe).not("autorizado", "is", true).not("recusado", "is", true).is("cancelado_em", null),
      })
    }
    if (!pode("pessoal_gestao", ["pessoal_diarias"])) {
      fontes.push({
        chave: "coord_diarias",
        titulo: "Remessas de diárias da equipe",
        descricao: "Dos funcionários que você coordena",
        href: "/painel?aba=coordenacao#pedidos",
        tabela: "pessoal_diarias_remessas",
        montar: (q) => remessasAAvaliar(q).eq("beneficiario_tipo", "funcionario").in("beneficiario_id", equipe),
      })
    }
    if (!pode("pessoal_gestao")) {
      fontes.push({
        chave: "coord_ponto_compensacoes",
        titulo: "Compensações do banco de horas da equipe",
        descricao: "Dos funcionários que você coordena, a autorizar",
        href: "/painel/pessoal/ponto/compensacoes",
        tabela: "pessoal_ponto_compensacoes",
        montar: (q) => head(q).eq("situacao", "aguardando").in("funcionario_id", equipe),
      })
      fontes.push({
        chave: "coord_ponto_justificativas",
        titulo: "Justificativas do ponto da equipe",
        descricao: "Dos funcionários que você coordena, a decidir",
        href: "/painel/pessoal/ponto/justificativas",
        tabela: "pessoal_ponto_justificativas",
        montar: (q) => head(q).eq("situacao", "enviada").in("funcionario_id", equipe),
        contarCom: async () => {
          try {
            const { contarJustificativasADecidir } = await import("@/lib/db/ponto-justificativas")
            return await contarJustificativasADecidir(equipe)
          } catch {
            return null
          }
        },
      })
    }
  }

  // Caixa: despesa lançada por outra pessoa numa conta de que a pessoa é
  // responsável (reconhecer) e despesa que ela lançou e não foi reconhecida
  // (transferir para a conta certa) — lib/db/caixa-reconhecimento.ts.
  if (amb.usuarioId) {
    const uid = amb.usuarioId
    const contas = await contasDoResponsavel(client, emp, uid)
    if (contas.length > 0) {
      fontes.push({
        chave: "caixa_reconhecer",
        titulo: "Despesas no seu caixa para reconhecer",
        descricao: "Lançadas por outras pessoas na sua conta",
        href: "/painel/perfil/caixa#reconhecer",
        tabela: "caixa_movimentacoes",
        montar: (q) => head(q).in("conta_id", contas).eq("situacao", "confirmada").eq("reconhecimento", "pendente"),
      })
    }
    fontes.push({
      chave: "caixa_nao_reconhecidas",
      titulo: "Despesas de caixa não reconhecidas",
      descricao: "Transfira para a conta de caixa certa",
      href: "/painel/perfil/despesas-caixa",
      tabela: "caixa_movimentacoes",
      montar: (q) => head(q).eq("criada_por_usuario_id", uid).eq("situacao", "confirmada").eq("reconhecimento", "nao_reconhecida"),
    })
  }

  // Documento controlado esperando a decisão da pessoa. Quem aprova é
  // calculado na hora (coordenação, cargo máximo, substituto).
  if (amb.usuarioId) {
    const uid = amb.usuarioId
    fontes.push({
      chave: "documentos_aprovar",
      titulo: "Documentos para você aprovar",
      descricao: "Políticas, manuais e procedimentos enviados para a sua decisão",
      href: "/painel/perfil/documentos",
      tabela: "fa_documentos_versao",
      montar: head,
      contarCom: () =>
        contarParaAprovar(client, emp, uid).catch((e) => {
          console.error("pendências: documentos a aprovar", e)
          return null
        }),
    })
  }

  // Documento em vigor que pede a confirmação de leitura.
  if (amb.usuarioId) {
    const uid = amb.usuarioId
    fontes.push({
      chave: "documentos_ler",
      titulo: "Documentos para você ler",
      descricao: "Leia e confirme a leitura",
      href: "/painel/perfil/documentos",
      tabela: "fa_documentos_versao",
      montar: head,
      contarCom: () =>
        leiturasPendentes(uid, { client, emp }).then(
          (d) => d.length,
          (e) => {
            console.error("pendências: documentos a ler", e)
            return null
          }
        ),
    })
  }

  // Rascunhos da revisão em cadeia: quem pode elaborar confere e envia.
  if (amb.usuarioId && pode("ferramentas_documentos_edicao")) {
    const uid = amb.usuarioId
    fontes.push({
      chave: "documentos_verificar",
      titulo: "Documentos a verificar",
      descricao: "As regras mudaram: confira o rascunho e envie para aprovação",
      href: "/painel/ferramentas/documentos?aba=verificar",
      tabela: "fa_documentos_versao",
      montar: head,
      contarCom: () =>
        documentosAVerificar(client, emp, uid).then(
          (d) => d.size,
          (e) => {
            console.error("pendências: documentos a verificar", e)
            return null
          }
        ),
    })
  }

  // A fonte que sustenta o texto mudou ou saiu de vigor.
  if (amb.usuarioId && pode("ferramentas_documentos_edicao")) {
    const uid = amb.usuarioId
    fontes.push({
      chave: "documentos_fonte",
      titulo: "Documentos com fonte alterada",
      descricao: "Um estatuto, acordo ou documento citado mudou: confira se o texto continua valendo",
      href: "/painel/ferramentas/documentos?aba=fonte",
      tabela: "fa_documentos_versao",
      montar: head,
      contarCom: () =>
        documentosComFonteAlterada(client, emp, uid).then(
          (d) => d.size,
          (e) => {
            console.error("pendências: documentos com fonte alterada", e)
            return null
          }
        ),
    })
  }

  // Rascunho que não pode ser enviado enquanto a gestão não confirma o número.
  if (pode("ferramentas_documentos_gestao")) {
    fontes.push({
      chave: "documentos_numero",
      titulo: "Documentos aguardando número",
      descricao: "Sem o número, não podem ser enviados para aprovação",
      href: "/painel/ferramentas/documentos?aba=numero",
      tabela: "fa_documentos_versao",
      montar: head,
      contarCom: () =>
        documentosSemNumero(client, emp).then(
          (d) => d.size,
          (e) => {
            console.error("pendências: documentos sem número", e)
            return null
          }
        ),
    })
    fontes.push({
      chave: "documentos_cadeia",
      titulo: "Revisão em cadeia parada",
      descricao: "O sistema não conseguiu preparar a revisão de alguns documentos",
      href: "/painel/ferramentas/documentos/regras",
      tabela: "fa_documentos_versao",
      montar: head,
      contarCom: () =>
        contarCadeiaParada(client, emp).catch((e) => {
          console.error("pendências: revisão em cadeia parada", e)
          return null
        }),
    })
    if (amb.usuarioId) {
      const uid = amb.usuarioId
      fontes.push({
        chave: "documentos_guarda",
        titulo: "Arquivos com prazo de guarda vencido",
        descricao: "Decida se podem ser apagados",
        href: "/painel/ferramentas/documentos/guarda",
        tabela: "fa_documentos_versao",
        montar: head,
        contarCom: () =>
          contarGuardaVencida(client, emp, uid).catch((e) => {
            console.error("pendências: prazo de guarda vencido", e)
            return null
          }),
      })
    }
  }

  const limite = dataLimiteParada()
  // Votação pela internet aberta ou abrindo em até 48 h com aptos sem o link
  // pessoal (plano de 16/10/2026): sem ele, o eleitor depende do código por
  // e-mail, que o firewall da empresa barra. Vai também no lembrete diário.
  if (pode("assembleias")) {
    const urgentes = (await rodadasComAptosSemLink({ client, emp })).filter((r) => semLinkUrgente(r))
    if (urgentes.length > 0) {
      fontes.push({
        chave: "votacao_sem_link",
        titulo: "Aptos sem link pessoal de voto",
        descricao:
          urgentes.length === 1
            ? `${urgentes[0].rodadaNome ?? "Rodada"}: votação pela internet ${urgentes[0].aberta ? "aberta" : "abre em até 48 h"}`
            : `${urgentes.length} rodadas com votação pela internet aberta ou abrindo em até 48 h`,
        href:
          urgentes.length === 1
            ? `/painel/representacao/votacoes/rodadas/${urgentes[0].rodadaId}?aba=aptos&link=sem_link`
            : "/painel/representacao/votacoes",
        tabela: "voto_assembleias_aptos",
        montar: (q) => head(q),
        contarCom: async () => urgentes.reduce((s, r) => s + r.semLink, 0),
      })
    }
    // Votação aberta em que o link pessoal saiu e os votos entram pelo código
    // (caso Halliburton, 21/10/2026): o e-mail corporativo não chega a quem vota.
    const naoUsado = await rodadasComLinkNaoUsado({ client, emp })
    if (naoUsado.length > 0) {
      fontes.push({
        chave: "votacao_link_nao_usado",
        titulo: "Link pessoal de voto não está sendo usado",
        descricao:
          naoUsado.length === 1
            ? `${naoUsado[0].rodadaNome ?? "Rodada"}: ${naoUsado[0].peloCodigo.toLocaleString("pt-BR")} de ${naoUsado[0].votantes.toLocaleString("pt-BR")} votos pelo código por e-mail`
            : `${naoUsado.length} rodadas com os votos entrando pelo código por e-mail`,
        href:
          naoUsado.length === 1
            ? `/painel/representacao/votacoes/rodadas/${naoUsado[0].rodadaId}`
            : "/painel/representacao/votacoes",
        tabela: "voto_assembleias_aptos",
        montar: (q) => head(q),
        contarCom: async () => naoUsado.length,
      })
    }
    // E-mail corporativo que não chega a quem vota, medido antes da votação
    // (aviso prévio) ou numa votação anterior da mesma empresa (22/10/2026).
    const entregaRuim = await rodadasComEntregaRuim({ client, emp })
    if (entregaRuim.length > 0) {
      fontes.push({
        chave: "votacao_entrega_ruim",
        titulo: "E-mail da empresa não chega a quem vota",
        descricao:
          entregaRuim.length === 1
            ? `${entregaRuim[0].rodadaNome ?? "Rodada"}: @${entregaRuim[0].dominio} — divulgue o pré-cadastro`
            : `${entregaRuim.length} rodadas com o e-mail da empresa sem chegar`,
        href:
          entregaRuim.length === 1
            ? `/painel/representacao/votacoes/rodadas/${entregaRuim[0].rodadaId}?aba=divulgacao`
            : "/painel/representacao/votacoes",
        tabela: "voto_assembleias_aptos",
        montar: (q) => head(q),
        contarCom: async () => entregaRuim.length,
      })
    }
  }

  const contarFonte = async (f: Fonte): Promise<{ quantidade: number | null; antigas?: number }> => {
    if (f.contarCom) return { quantidade: await f.contarCom() }
    const quantidade = await contar(client, f.tabela, f.montar)
    if (!amb.comAntigas || !quantidade) return { quantidade }
    // Tabela sem created_at → a consulta falha → sem a informação (não derruba).
    const antigas = await contar(client, f.tabela, (q) => f.montar(q).lt("created_at", limite))
    return { quantidade, antigas: antigas ?? undefined }
  }
  const contagens = await Promise.all(
    fontes.map(
      async (f) =>
        (await comTeto(TETO_FILA_MS, contarFonte(f), () => console.error(`pendências: ${f.chave} sem resposta no tempo limite`))) ?? { quantidade: null }
    )
  )
  return fontes
    .map((f, i) => ({
      chave: f.chave,
      titulo: f.titulo,
      descricao: f.descricao,
      href: f.href,
      quantidade: contagens[i].quantidade ?? 0,
      ...(contagens[i].antigas !== undefined ? { antigas: contagens[i].antigas } : {}),
    }))
    .filter((f, i) => contagens[i].quantidade !== null && f.quantidade > 0)
}

/** Contas de caixa (ativas) de que a pessoa é responsável. */
async function contasDoResponsavel(client: SupabaseClient, emp: string, usuarioId: string): Promise<string[]> {
  try {
    const { data } = await client
      .from("caixa_contas")
      .select("id")
      .eq("emp_proprietaria_id", emp)
      .eq("responsavel_usuario_id", usuarioId)
      .eq("ativa", true)
    return (data ?? []).map((c) => String(c.id))
  } catch {
    return []
  }
}

/**
 * Integrantes dos departamentos (não legados) que a pessoa coordena, sem ela
 * mesma — ninguém decide o próprio pedido. Duas consultas leves, só para quem
 * coordena algo.
 */
async function equipeCoordenada(client: SupabaseClient, emp: string, usuarioId: string): Promise<string[]> {
  try {
    const { data: deptos } = await client
      .from("empresa_departamentos")
      .select("id, legado")
      .eq("emp_proprietaria_id", emp)
      .eq("coordenador_id", usuarioId)
    const ids = (deptos ?? []).filter((d) => d.legado !== true).map((d) => String(d.id))
    if (!ids.length) return []
    const { data: integrantes } = await client
      .from("empresa_departamentos_integrantes")
      .select("usuario_id")
      .in("departamento_id", ids)
    return [...new Set((integrantes ?? []).map((i) => String(i.usuario_id)))].filter((id) => id !== usuarioId)
  } catch {
    return []
  }
}

/** Cacheada por requisição: o layout (contador) e a home (cartão) dividem a conta. */
export const pendenciasDoUsuario = cache(async (sessao: SessaoPainel): Promise<Pendencia[]> => {
  return (await pendenciasSeparadasDoUsuario(sessao)).minhas
})

/** Cacheada por requisição: a Caixa e o bloco "Outras filas" saem da mesma conta. */
export const pendenciasSeparadasDoUsuario = cache(
  async (sessao: SessaoPainel): Promise<{ minhas: Pendencia[]; outras: Pendencia[]; incompleta: boolean }> => {
    return pendenciasSeparadas({
      client: await createAdminClient(),
      emp: await tenantAtual(),
      permissoes: sessao.permissoes,
      email: String(sessao.usuario.email ?? sessao.user.email ?? ""),
      usuarioId: String(sessao.usuario.id),
    })
  }
)

export function totalPendencias(lista: Pendencia[]): number {
  return lista.reduce((s, p) => s + p.quantidade, 0)
}
