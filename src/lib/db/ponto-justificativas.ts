import "server-only"

import type { SessaoPainel } from "@/lib/auth"
import { esquemaAusente, hojeSP, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { feriadosPorPessoa } from "@/lib/db/feriados"
import { afastamentosDoPeriodo } from "@/lib/db/uso-fora-expediente"
import { compensacoesAutorizadas } from "@/lib/db/ponto-compensacoes"
import { semOcorrenciasCompensadas } from "@/lib/ponto-compensacao"
import { comAfastamentos } from "@/lib/ponto-afastamentos"
import { coordenaFuncionario } from "@/lib/db/coordenador"
import { avisar, coordenadoresDe } from "@/lib/db/avisos"
import { criarNotificacao } from "@/lib/db/notificacoes"
import { limitesJornada, listarAutorizacoes, quemPodeAutorizar } from "@/lib/db/ponto-autorizacoes"
import { competenciaDaRemessa } from "@/lib/db/ponto-analise"
import { regrasApuracaoPonto } from "@/lib/db/ponto-config"
import { enviarPushTelegram } from "@/lib/db/telegram"
import { podeAcessar } from "@/lib/permissoes"
import type { AutorizacaoHE } from "@/lib/ponto-autorizacoes"
import type { MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import {
  diaMaisTarde,
  justificativaDeSaude,
  normalizarMotivos,
  ocorrenciaNova,
  ocorrenciasDoMes,
  pedeTratamento,
  uniaoOcorrencias,
  rotuloDia,
  somarDiasUteis,
  type ItemOcorrencia,
  type MotivoJustificativa,
  type OcorrenciaDia,
  type SituacaoJustificativa,
  type TratamentoDia,
  tratamentoDoDia,
} from "@/lib/ponto-ocorrencias"
import { jornadasVinculadas } from "@/lib/db/pessoal-sst"
import { funcionariosDaArea } from "@/lib/db/pessoal-area"
import { atualizarMarcacoes } from "@/lib/db/ponto-marcacoes-gravar"
import { recalcularRegistroPelasMarcacoes } from "@/lib/db/ponto-recalculo-registro"
import { aplicarAjuste, lerBatidas } from "@/lib/ponto-marcacoes-ajuste"
import { escolherJornada } from "@/lib/ponto-recalculo"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * JUSTIFICATIVA DO FUNCIONÁRIO NAS OCORRÊNCIAS DO PONTO (Onda B — 29/11/2026).
 *
 * As ocorrências saem das marcações (lib/ponto-ocorrencias) dos registros
 * LIBERADOS das remessas ABERTAS; aqui ficam a justificativa e a decisão. O
 * funcionário justifica no Meu perfil → Ponto, no prazo (dias úteis desde a
 * liberação — pessoal_registro_ponto.liberado_em, gravada em
 * notificarLiberacaoPessoal); decide o coordenador do departamento dele ou a gestão do Pessoal
 * (nunca o próprio). Anexo de motivo de saúde (atestado, consulta): só a
 * gestão do Pessoal e o próprio funcionário abrem; o coordenador vê só o motivo.
 */

async function ctx() {
  return { admin: await createAdminClient(), emp: await tenantAtual() }
}

// ── Catálogo de motivos ─────────────────────────────────────────────────────

export async function motivosJustificativa(): Promise<MotivoJustificativa[]> {
  const { admin, emp } = await ctx()
  const { data, error } = await admin.from("pessoal_folha_config").select("ponto_motivos").eq("emp_proprietaria_id", emp).maybeSingle()
  return error ? normalizarMotivos(null) : normalizarMotivos(data?.ponto_motivos)
}

export async function salvarMotivosJustificativa(motivos: MotivoJustificativa[]): Promise<{ erro?: string }> {
  const { admin, emp } = await ctx()
  const { error } = await admin
    .from("pessoal_folha_config")
    .upsert({ emp_proprietaria_id: emp, ponto_motivos: motivos }, { onConflict: "emp_proprietaria_id" })
  return error ? { erro: `Não foi possível salvar: ${mensagemErro(error)}` } : {}
}

// ── Leitura ─────────────────────────────────────────────────────────────────

export type Justificativa = {
  id: string
  funcionarioId: string
  data: string
  ocorrencias: ItemOcorrencia[]
  motivo: string
  texto: string | null
  anexo: string | null
  situacao: Exclude<SituacaoJustificativa, "pendente">
  enviadaEm: string
  foraDoPrazo: boolean
  decididaPor: string | null
  decididaPorNome: string | null
  decididaEm: string | null
  decisaoObs: string | null
  historico: { motivo: string; texto: string | null; decisaoObs: string | null; decididaEm: string | null }[]
  registroId: string | null
  /** Horários do dia propostos pelo funcionário (Onda C). */
  marcacoesPropostas: string[] | null
  /** O que a aprovação fez no dia (Onda C). */
  tratamento: (TratamentoDia & { recalculado: boolean; aviso?: string | null }) | null
  /** Quando o dia aprovado voltou a pedir justificativa (ocorrência nova — Onda 3). */
  reabertaEm: string | null
}

export type DiaParaJustificar = OcorrenciaDia & {
  funcionarioId: string
  nome: string
  registroId: string
  remessa: string
  competencia: string | null
  /** Último dia para justificar (AAAA-MM-DD). */
  prazo: string
  vencida: boolean
  situacao: SituacaoJustificativa
  justificativa: Justificativa | null
  /** As marcações do dia hoje (com os ajustes). */
  marcacoes: string[]
  /** O dia não tem mais ocorrência (corrigido ou abonado): aparece pela justificativa. */
  semOcorrenciaAgora?: boolean
  /** Estava aprovado e ganhou uma ocorrência que a justificativa não cobria (Onda 3, 04/12/2026). */
  reaberta?: boolean
  /**
   * Compensação do banco AUTORIZADA para o dia (19/12/2026): pedida antes
   * (ou lançada depois, com o alerta). Sem ela, a justificativa com o motivo
   * "compensação" foi informada depois da compensação.
   */
  compensacao?: { id: string; informadaDepois: boolean; periodo: string } | null
}

function daLinha(l: Record<string, unknown>): Justificativa {
  const sit = l.situacao === "aprovada" ? "aprovada" : l.situacao === "recusada" ? "recusada" : "enviada"
  return {
    id: String(l.id),
    funcionarioId: String(l.funcionario_id),
    data: String(l.data),
    ocorrencias: Array.isArray(l.ocorrencias) ? (l.ocorrencias as ItemOcorrencia[]) : [],
    motivo: String(l.motivo ?? ""),
    texto: texto(l.texto),
    anexo: texto(l.anexo),
    situacao: sit,
    enviadaEm: String(l.enviada_em),
    foraDoPrazo: l.fora_do_prazo === true,
    decididaPor: texto(l.decidida_por),
    decididaPorNome: null,
    decididaEm: texto(l.decidida_em),
    decisaoObs: texto(l.decisao_obs),
    historico: Array.isArray(l.historico) ? (l.historico as Justificativa["historico"]) : [],
    registroId: texto(l.registro_id),
    marcacoesPropostas: Array.isArray(l.marcacoes_propostas) ? (l.marcacoes_propostas as string[]) : null,
    tratamento: l.tratamento && typeof l.tratamento === "object" ? (l.tratamento as Justificativa["tratamento"]) : null,
    reabertaEm: texto(l.reaberta_em),
  }
}

const COLUNAS_J = "id, funcionario_id, data, ocorrencias, motivo, texto, anexo, situacao, enviada_em, fora_do_prazo, decidida_por, decidida_em, decisao_obs, historico, registro_id, marcacoes_propostas, tratamento, reaberta_em"

/**
 * Os dias com ocorrência nas remessas abertas, de cada pessoa (ou de todas),
 * com o prazo e a justificativa. `disponivel` = a tabela existe.
 */
export async function diasParaJustificar(funcionarioIds?: string[]): Promise<{ disponivel: boolean; dias: DiaParaJustificar[]; semJornada: string[] }> {
  const { admin, emp } = await ctx()
  if (funcionarioIds && !funcionarioIds.length) return { disponivel: true, dias: [], semJornada: [] }
  const { data: rems } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, nome_remessa, mes_referencia_os, ano_referencia_os, finalizada")
    .eq("emp_proprietaria_id", emp)
  const abertas = ((rems ?? []) as Record<string, unknown>[]).filter((r) => r.finalizada !== true)
  if (!abertas.length) return { disponivel: true, dias: [], semJornada: [] }
  const remDe = new Map(abertas.map((r) => [String(r.id), { nome: texto(r.nome_remessa) ?? "(sem nome)", competencia: competenciaDaRemessa(r) }]))
  const regs = await lerEmLotesPorIds<Record<string, unknown>>([...remDe.keys()], (fatia, de, ate) => {
    let q = admin.from("pessoal_registro_ponto").select("id, remessa_id, funcionario_id, marcacoes, liberado, liberado_em").in("remessa_id", fatia)
    if (funcionarioIds) q = q.in("funcionario_id", funcionarioIds)
    return q.order("id").range(de, ate)
  })
  // Só o registro LIBERADO ao funcionário (a gestão já conferiu), desde a liberação.
  const comMarcacoes = regs.filter((r) => texto(r.funcionario_id) && r.marcacoes && r.liberado === true && texto(r.liberado_em))
  if (!comMarcacoes.length) return { disponivel: true, dias: [], semJornada: [] }
  const pessoas = [...new Set(comMarcacoes.map((r) => String(r.funcionario_id)))]
  const [regras, limites, auts, nomes, js, vinculadas] = await Promise.all([
    regrasApuracaoPonto(),
    limitesJornada(),
    listarAutorizacoes({ funcionarioIds: pessoas }).catch(() => ({ disponivel: false, autorizacoes: [] as AutorizacaoHE[] })),
    nomesDosUsuarios(pessoas),
    // Em lotes (30/11/2026): passado de 1.000, o PostgREST cortava e justificativas enviadas sumiam da fila.
    lerEmLotesPorIds<Record<string, unknown>>(pessoas, (fatia, de, ate) =>
      admin.from("pessoal_ponto_justificativas").select(COLUNAS_J).eq("emp_proprietaria_id", emp).in("funcionario_id", fatia).order("id").range(de, ate)
    ).then(
      (data) => ({ data, error: null as { code?: string; message: string } | null }),
      (e: { code?: string; message: string }) => ({ data: [] as Record<string, unknown>[], error: e })
    ),
    jornadasVinculadas(pessoas).catch(() => new Map()),
  ])
  if (js.error && esquemaAusente(js.error)) return { disponivel: false, dias: [], semJornada: [] }
  if (js.error) throw new Error(`Falha ao ler as justificativas: ${mensagemErro(js.error)}`)
  const justificativas = (js.data as Record<string, unknown>[]).map(daLinha)
  const decisores = await nomesDosUsuarios([...new Set(justificativas.map((j) => j.decididaPor).filter((x): x is string => Boolean(x)))])
  const jDe = new Map(justificativas.map((j) => [`${j.funcionarioId}|${j.data}`, { ...j, decididaPorNome: j.decididaPor ? (decisores.get(j.decididaPor) ?? null) : null }]))
  const hoje = hojeSP()
  // Feriados locais de cada pessoa no período dos prazos (30/11/2026).
  const libs = comMarcacoes.map((r) => String(r.liberado_em).slice(0, 10)).sort()
  // Até 60 dias depois da última liberação ou de hoje: a recusa dá prazo novo a
  // partir da decisão, que pode ser bem depois da liberação (Onda 3, 04/12/2026).
  const ateFeriados = new Date(Date.parse(`${diaMaisTarde(libs[libs.length - 1] ?? hoje, hoje)}T12:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10)
  const feriadosDe = await feriadosPorPessoa(pessoas, libs[0] ?? hoje, ateFeriados).catch(() => new Map<string, Map<string, string>>())
  // Ausências cadastradas hoje (01/12/2026): atestado, falta justificada, férias… lançados depois do
  // AFD também valem — o dia coberto não pede justificativa.
  const datasDias = comMarcacoes.flatMap((r) => ((r.marcacoes as MarcacoesEspelho).dias ?? []).map((d) => d.data)).sort()
  // O mesmo período cobre o prazo: quem está de férias, atestado ou licença depois da liberação
  // não perde o prazo — esses dias não contam (01/12/2026).
  const deAfast = [datasDias[0], libs[0]].filter(Boolean).sort()[0] ?? hoje
  const ateAfast = [datasDias[datasDias.length - 1], ateFeriados].filter(Boolean).sort().reverse()[0] ?? ateFeriados
  const [afastamentos, compensadas] = await Promise.all([
    afastamentosDoPeriodo(pessoas, { de: deAfast, ate: ateAfast }).catch(() => new Map<string, Map<string, string>>()),
    compensacoesAutorizadas(pessoas, deAfast, ateAfast),
  ])
  const compensacaoDe = (f: string, d: string) => {
    const c = compensadas.get(`${f}|${d}`)
    return c ? { id: c.id, informadaDepois: c.informadaDepois, periodo: c.diaInteiro ? "dia inteiro" : `das ${c.horaInicio} às ${c.horaFim}` } : null
  }
  /** Dias que não contam no prazo da pessoa: feriados e ausências (menos trabalho externo, em que ela trabalha). */
  const foraDoPrazo = (f: string) => {
    const s = new Set<string>(feriadosDe.get(f)?.keys() ?? [])
    for (const [d, motivo] of afastamentos.get(f) ?? []) if (!/trabalho externo/i.test(motivo)) s.add(d)
    return s
  }
  const diaSP = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso))
  const N = limites.prazoJustificativaDias
  // Licença longa (Onda 3, 04/12/2026): passados os 60 dias lidos, os dias
  // voltavam a contar no prazo. Quem bate no fim da janela ganha uma janela
  // maior — só essa pessoa, não todo mundo a cada página aberta.
  {
    const noLimite = new Set<string>()
    for (const r of comMarcacoes) {
      const f = String(r.funcionario_id)
      if (somarDiasUteis(diaSP(String(r.liberado_em)), N, foraDoPrazo(f)) >= ateFeriados) noLimite.add(f)
    }
    for (const j of justificativas) {
      if (j.situacao === "recusada" && j.decididaEm && somarDiasUteis(diaSP(j.decididaEm), N, foraDoPrazo(j.funcionarioId)) >= ateFeriados) noLimite.add(j.funcionarioId)
    }
    if (noLimite.size) {
      const quem = [...noLimite]
      const ateLonga = new Date(Date.parse(`${ateFeriados}T12:00:00Z`) + 400 * 86_400_000).toISOString().slice(0, 10)
      const [fer, afs] = await Promise.all([
        feriadosPorPessoa(quem, libs[0] ?? hoje, ateLonga).catch(() => null),
        afastamentosDoPeriodo(quem, { de: deAfast, ate: ateLonga }).catch(() => null),
      ])
      for (const f of quem) {
        if (fer?.get(f)) feriadosDe.set(f, fer.get(f)!)
        if (afs?.get(f)) afastamentos.set(f, afs.get(f)!)
      }
    }
  }
  const dias: DiaParaJustificar[] = []
  const semJornada: string[] = []
  for (const r of comMarcacoes) {
    const f = String(r.funcionario_id)
    const m = comAfastamentos(r.marcacoes as MarcacoesEspelho, afastamentos.get(f))
    // A jornada prevista: o quadro do espelho, a jornada vinculada ou a carga (como o recálculo).
    const vinc = vinculadas.get(f)
    const jornada = escolherJornada(m, vinc ? { nome: vinc.nome, dias: vinc.dias } : null)
    const bruto = ocorrenciasDoMes(m, f, regras, auts.autorizacoes, limites, jornada?.dias ?? null)
    // Compensação autorizada (19/12/2026): a jornada a menos e a falta do dia já estão combinadas.
    const res = {
      ...bruto,
      pendentes: bruto.pendentes
        .map((o) => ({ ...o, itens: semOcorrenciasCompensadas(o.itens, compensadas.get(`${f}|${o.data}`) ?? null) }))
        .filter((o) => o.itens.length > 0),
    }
    if (res.semJornada) semJornada.push(f)
    const marcDe = new Map((m.dias ?? []).map((d) => [d.data, d.marcacoes]))
    const fora = foraDoPrazo(f)
    const prazo = somarDiasUteis(diaSP(String(r.liberado_em)), N, fora)
    const rem = remDe.get(String(r.remessa_id))!
    for (const o of res.pendentes) {
      const j = jDe.get(`${f}|${o.data}`) ?? null
      // Aprovada, mas com uma ocorrência que a justificativa não cobria (Onda 3,
      // 04/12/2026): o dia volta a pedir justificativa. Antes herdava o "Aprovada".
      const reaberta = j?.situacao === "aprovada" && ocorrenciaNova(j.ocorrencias, o.itens)
      const situacao: SituacaoJustificativa = reaberta ? "pendente" : j ? j.situacao : "pendente"
      // A recusa dá prazo novo, contado da decisão (Onda 3, 04/12/2026): antes,
      // recusada depois do prazo, já nascia vencida.
      let prazoDia = situacao === "recusada" && j?.decididaEm ? diaMaisTarde(prazo, somarDiasUteis(diaSP(j.decididaEm), N, fora)) : prazo
      // Reaberta: o prazo conta de quando a rotina diária notou (e avisou); até lá, de hoje.
      if (reaberta) prazoDia = diaMaisTarde(prazoDia, somarDiasUteis(j?.reabertaEm ? diaSP(j.reabertaEm) : hoje, N, fora))
      // Autorização de hora extra cancelada depois do trabalho (Onda 3): o dia
      // passa a pedir justificativa — com prazo contado do cancelamento.
      if (o.itens.some((i) => i.chave === "he_sem_autorizacao")) {
        const cancelada = auts.autorizacoes
          .filter((a) => a.funcionarioId === f && a.canceladaEm && a.inicio <= o.data && o.data <= a.fim)
          .map((a) => String(a.canceladaEm))
          .sort()
          .pop()
        if (cancelada) prazoDia = diaMaisTarde(prazoDia, somarDiasUteis(diaSP(cancelada), N, fora))
      }
      dias.push({
        ...o,
        funcionarioId: f,
        nome: nomes.get(f) ?? "(sem nome)",
        registroId: String(r.id),
        remessa: rem.nome,
        competencia: rem.competencia,
        prazo: prazoDia,
        vencida: (situacao === "pendente" || situacao === "recusada") && hoje > prazoDia,
        situacao,
        justificativa: j,
        marcacoes: marcDe.get(o.data) ?? [],
        ...(reaberta ? { reaberta: true } : {}),
        compensacao: compensacaoDe(f, o.data),
      })
    }
    // Justificativas deste registro cujo dia já não tem ocorrência (corrigido,
    // abonado): continuam visíveis, com as ocorrências de quando foram enviadas.
    const jaListados = new Set(res.pendentes.map((o) => o.data))
    for (const j of justificativas) {
      if (j.funcionarioId !== f || jaListados.has(j.data) || (j.registroId ? j.registroId !== String(r.id) : !marcDe.has(j.data))) continue
      const jj = jDe.get(`${f}|${j.data}`)!
      dias.push({
        data: j.data,
        itens: j.ocorrencias,
        heMin: 0,
        autorizacaoId: null,
        funcionarioId: f,
        nome: nomes.get(f) ?? "(sem nome)",
        registroId: String(r.id),
        remessa: rem.nome,
        competencia: rem.competencia,
        prazo,
        vencida: false,
        situacao: jj.situacao,
        justificativa: jj,
        marcacoes: marcDe.get(j.data) ?? [],
        semOcorrenciaAgora: true,
        compensacao: compensacaoDe(f, j.data),
      })
    }
  }
  dias.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.data.localeCompare(b.data))
  return { disponivel: true, dias, semJornada: [...new Set(semJornada)] }
}

// ── Quem decide ─────────────────────────────────────────────────────────────

/** Ids que a sessão decide (gestão: todos os funcionários ativos; coordenador: a equipe, sem ele). Null = ninguém. */
export async function quemDecideJustificativas(sessao: SessaoPainel): Promise<{ papel: "pessoal" | "coordenador"; ids: string[] } | null> {
  const p = await quemPodeAutorizar(sessao)
  return p ? { papel: p.papel, ids: p.pessoas.map((x) => x.usuarioId) } : null
}

// ── Envio pelo funcionário ──────────────────────────────────────────────────

const TIPOS_ANEXO: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }

export async function enviarJustificativa(
  sessao: SessaoPainel,
  dados: { data: string; motivo: string; texto: string; anexo: FormDataEntryValue | null; marcacoes?: string }
): Promise<{ erro?: string; campo?: string }> {
  const uid = String(sessao.usuario.id)
  const { disponivel, dias } = await diasParaJustificar([uid])
  if (!disponivel) return { erro: "A justificativa do ponto ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados)." }
  const dia = dias.find((d) => d.data === dados.data)
  if (!dia) return { erro: "Este dia não tem ocorrência para justificar (ou a remessa já foi fechada)." }
  if (dia.situacao === "aprovada") return { erro: "A justificativa deste dia já foi aprovada." }
  const motivos = await motivosJustificativa()
  const motivo = motivos.find((m) => m.chave === dados.motivo && m.ativo)
  if (!motivo) return { erro: "Escolha o motivo.", campo: "motivo" }
  const explicacao = dados.texto.trim().slice(0, 1000)
  if (motivo.texto && !explicacao) return { erro: "Explique o que aconteceu.", campo: "texto" }
  // Horários certos do dia, se o funcionário propôs (Onda C).
  let propostas: string[] | null = null
  if (dados.marcacoes?.trim()) {
    const lidas = lerBatidas(dados.marcacoes)
    if ("erro" in lidas) return { erro: lidas.erro, campo: "marcacoes" }
    if (lidas.batidas.length % 2 === 1) return { erro: "Informe os horários em pares: entrada e saída de cada período.", campo: "marcacoes" }
    propostas = lidas.batidas
  }

  // O comprovante anterior só segue junto quando o motivo é o mesmo: trocar de
  // "Atestado" para outro motivo não pode deixar o atestado à vista do
  // coordenador (30/11/2026).
  let anexo: string | null = dia.justificativa && dia.justificativa.motivo === motivo.chave ? (dia.justificativa.anexo ?? null) : null
  if (dados.anexo instanceof File && dados.anexo.size > 0) {
    const ext = TIPOS_ANEXO[dados.anexo.type]
    if (!ext) return { erro: "O comprovante deve ser PDF ou foto (JPG, PNG ou WebP).", campo: "anexo" }
    if (dados.anexo.size > 3.8 * 1024 * 1024) return { erro: "O comprovante deve ter no máximo 3,5 MB (tire a foto em resolução menor).", campo: "anexo" }
    const caminho = `ponto-justificativas/${uid}/${dados.data}-${Date.now()}.${ext}`
    const { admin } = await ctx()
    const up = await admin.storage.from("pessoal").upload(caminho, dados.anexo, { contentType: dados.anexo.type })
    if (up.error) return { erro: `Falha ao enviar o comprovante: ${mensagemErro(up.error)}` }
    anexo = caminho
  }
  if (motivo.anexo && !anexo) return { erro: `"${motivo.rotulo}" pede o comprovante.`, campo: "anexo" }
  const r = await gravarJustificativa(uid, dia, motivo.chave, explicacao, anexo, propostas)
  if (!r.erro) await avisarCoordenadores(sessao, [dia.data])
  return r
}

/**
 * Chegou justificativa (Onda 3, 04/12/2026): o coordenador do departamento é
 * avisado — antes só sabia se abrisse a página. Só o nome e o dia: o motivo
 * pode ser de saúde, e fora do painel não vai.
 */
async function avisarCoordenadores(sessao: SessaoPainel, datas: string[]): Promise<void> {
  try {
    const uid = String(sessao.usuario.id)
    const nome = String(sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra ?? "") || "Um funcionário"
    const quem = await coordenadoresDe(uid)
    if (!quem.length || !datas.length) return
    const dias = datas.length === 1 ? `de ${rotuloDia(datas[0])}` : `de ${datas.length} dias`
    await avisar(quem, {
      texto: `${nome} enviou justificativa do ponto ${dias}. Decida em Justificativas do ponto.`,
      link: "/painel/pessoal/ponto/justificativas",
      evento: "ponto_justificativa_equipe",
      exceto: uid,
    })
  } catch (e) {
    console.error("[ponto] aviso ao coordenador", e)
  }
}

/** Grava (ou reenvia) a justificativa de um dia já conferido. */
async function gravarJustificativa(
  uid: string,
  dia: DiaParaJustificar,
  motivoChave: string,
  explicacao: string,
  anexo: string | null,
  propostas: string[] | null
): Promise<{ erro?: string; campo?: string }> {
  const { admin, emp } = await ctx()
  const agora = new Date().toISOString()
  const campos = {
    registro_id: dia.registroId,
    ocorrencias: dia.itens,
    motivo: motivoChave,
    texto: explicacao || null,
    anexo,
    marcacoes_propostas: propostas,
    situacao: "enviada",
    enviada_em: agora,
    enviada_por: uid,
    fora_do_prazo: hojeSP() > dia.prazo,
    decidida_por: null,
    decidida_em: null,
    decisao_obs: null,
    updated_at: agora,
    reaberta_em: null,
  }
  const j = dia.justificativa
  const { error } = j
    ? await admin
        .from("pessoal_ponto_justificativas")
        .update({
          ...campos,
          // A recusada e a aprovada que voltou a pedir justificativa (Onda 3) vão para o histórico.
          historico:
            j.situacao === "recusada" || j.situacao === "aprovada"
              ? [...j.historico, { motivo: j.motivo, texto: j.texto, decisaoObs: j.decisaoObs, decididaEm: j.decididaEm }]
              : j.historico,
        })
        .eq("emp_proprietaria_id", emp)
        .eq("id", j.id)
    : await admin.from("pessoal_ponto_justificativas").insert({ ...campos, emp_proprietaria_id: emp, funcionario_id: uid, data: dia.data })
  if (error) return { erro: `Não foi possível enviar: ${mensagemErro(error)}` }
  return {}
}

/**
 * Vários dias de uma vez (30/11/2026): o mesmo motivo, a mesma explicação e,
 * se houver, o mesmo comprovante (um atestado de vários dias) para os dias
 * escolhidos. Os horários certos de um dia continuam no formulário do dia.
 * Confere todos antes de gravar: dia inválido não deixa metade enviada.
 */
export async function enviarJustificativasEmLote(
  sessao: SessaoPainel,
  dados: { datas: string[]; motivo: string; texto: string; anexo: FormDataEntryValue | null }
): Promise<{ erro?: string; campo?: string; enviadas?: number }> {
  const uid = String(sessao.usuario.id)
  const datas = [...new Set(dados.datas.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort()
  if (!datas.length) return { erro: "Marque os dias que quer justificar.", campo: "datas" }
  if (datas.length > 62) return { erro: "Marque no máximo 62 dias de uma vez." }
  const { disponivel, dias } = await diasParaJustificar([uid])
  if (!disponivel) return { erro: "A justificativa do ponto ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados)." }
  const escolhidos: DiaParaJustificar[] = []
  for (const data of datas) {
    const dia = dias.find((d) => d.data === data)
    if (!dia) return { erro: `${rotuloDia(data)} não tem ocorrência para justificar (ou a remessa já foi fechada).` }
    if (dia.situacao === "aprovada") return { erro: `A justificativa de ${rotuloDia(data)} já foi aprovada.` }
    escolhidos.push(dia)
  }
  const motivos = await motivosJustificativa()
  const motivo = motivos.find((m) => m.chave === dados.motivo && m.ativo)
  if (!motivo) return { erro: "Escolha o motivo.", campo: "motivo" }
  const explicacao = dados.texto.trim().slice(0, 1000)
  if (motivo.texto && !explicacao) return { erro: "Explique o que aconteceu.", campo: "texto" }
  let anexo: string | null = null
  if (dados.anexo instanceof File && dados.anexo.size > 0) {
    const ext = TIPOS_ANEXO[dados.anexo.type]
    if (!ext) return { erro: "O comprovante deve ser PDF ou foto (JPG, PNG ou WebP).", campo: "anexo" }
    if (dados.anexo.size > 3.8 * 1024 * 1024) return { erro: "O comprovante deve ter no máximo 3,5 MB (tire a foto em resolução menor).", campo: "anexo" }
    // Um arquivo só, para todos os dias do lote.
    const caminho = `ponto-justificativas/${uid}/lote-${datas[0]}-${Date.now()}.${ext}`
    const { admin } = await ctx()
    const up = await admin.storage.from("pessoal").upload(caminho, dados.anexo, { contentType: dados.anexo.type })
    if (up.error) return { erro: `Falha ao enviar o comprovante: ${mensagemErro(up.error)}` }
    anexo = caminho
  }
  // Sem arquivo novo: cada dia mantém o comprovante que já tinha, se o motivo é o mesmo.
  const anexoDe = (d: DiaParaJustificar) => anexo ?? (d.justificativa && d.justificativa.motivo === motivo.chave ? (d.justificativa.anexo ?? null) : null)
  if (motivo.anexo && escolhidos.some((d) => !anexoDe(d))) return { erro: `"${motivo.rotulo}" pede o comprovante.`, campo: "anexo" }
  let enviadas = 0
  for (const d of escolhidos) {
    // Mantém os horários que a pessoa já tinha proposto no dia.
    const r = await gravarJustificativa(uid, d, motivo.chave, explicacao, anexoDe(d), d.justificativa?.marcacoesPropostas ?? null)
    if (r.erro) return { erro: enviadas ? `${enviadas} enviada(s); ${rotuloDia(d.data)}: ${r.erro}` : r.erro, enviadas }
    enviadas++
  }
  await avisarCoordenadores(sessao, escolhidos.map((d) => d.data))
  return { enviadas }
}

// ── Decisão ─────────────────────────────────────────────────────────────────

export type OpcoesDecisao = {
  /** Horários a aplicar no dia (texto "08:00 12:00 …"); vazio = não corrigir. */
  marcacoes?: string
  /** Abonar o dia sem batidas. */
  abonar?: boolean
  /** Recalcular as horas do mês depois de tratar o dia (e as remessas seguintes). */
  recalcular?: boolean
  /** Avisar a pessoa (o lote avisa uma vez só, no fim). Padrão: sim. */
  avisar?: boolean
  /** Decisão em lote: recusa aprovar o que pede tratamento do dia. */
  lote?: boolean
}

/**
 * Aprova ou recusa. Aprovar pode tratar o dia (Onda C): corrigir as
 * marcações ou abonar o dia sem batidas — um ajuste rastreado nas marcações
 * (a original fica no histórico) — e recalcular as horas do mês. Recusar não
 * mexe nas horas: hora trabalhada é devida mesmo sem autorização.
 */
export async function decidirJustificativa(
  sessao: SessaoPainel,
  id: string,
  aprovar: boolean,
  obs: string,
  opcoes: OpcoesDecisao = {}
): Promise<{ erro?: string; aviso?: string; funcionarioId?: string; data?: string }> {
  const uid = String(sessao.usuario.id)
  const { admin, emp } = await ctx()
  const { data } = await admin.from("pessoal_ponto_justificativas").select(COLUNAS_J).eq("emp_proprietaria_id", emp).eq("id", id).maybeSingle()
  if (!data) return { erro: "Justificativa não encontrada." }
  const j = daLinha(data as Record<string, unknown>)
  if (j.funcionarioId === uid) return { erro: "Ninguém decide a própria justificativa." }
  if (!podeAcessar(sessao.permissoes, "pessoal_gestao") && !(await coordenaFuncionario(uid, j.funcionarioId))) {
    return { erro: "Só o coordenador do departamento da pessoa ou a gestão do Pessoal decide." }
  }
  if (j.situacao !== "enviada") return { erro: "Esta justificativa já foi decidida." }
  if (!aprovar && !obs.trim()) return { erro: "Diga por que a justificativa foi recusada: a pessoa vai ler e justificar de novo." }
  const motivos = await motivosJustificativa()
  const motivoRotulo = motivos.find((m) => m.chave === j.motivo)?.rotulo ?? j.motivo

  // Lote (Onda 3, 04/12/2026): a trava era só na tela. Aprovar no lote o que
  // pede tratamento do dia aprovaria sem corrigir nem abonar.
  if (opcoes.lote && aprovar) {
    const abona = motivos.find((m) => m.chave === j.motivo)?.abona === true
    let semMarcacoes = false
    if (abona && j.registroId) {
      const { data: reg } = await admin.from("pessoal_registro_ponto").select("marcacoes").eq("id", j.registroId).maybeSingle()
      const dia = ((reg?.marcacoes ?? null) as MarcacoesEspelho | null)?.dias?.find((d) => d.data === j.data)
      semMarcacoes = !dia || dia.marcacoes.length === 0
    }
    if (pedeTratamento({ marcacoesPropostas: j.marcacoesPropostas, motivoAbona: abona, diaSemMarcacoes: semMarcacoes })) {
      return { erro: `${rotuloDia(j.data)}: pede corrigir ou abonar o dia — decida esta uma a uma.` }
    }
  }

  // Tudo o que pode dar errado no tratamento é conferido ANTES de decidir.
  let plano: { registroId: string; tratamento: TratamentoDia } | null = null
  if (aprovar && (opcoes.marcacoes?.trim() || opcoes.abonar)) {
    if (!j.registroId) return { erro: "A justificativa não está ligada a um registro de ponto: trate o dia no registro." }
    let horarios: string[] | null = null
    if (opcoes.marcacoes?.trim()) {
      const lidas = lerBatidas(opcoes.marcacoes)
      if ("erro" in lidas) return { erro: lidas.erro }
      horarios = lidas.batidas
    }
    const { data: reg } = await admin.from("pessoal_registro_ponto").select("id, remessa_id, marcacoes").eq("id", j.registroId).maybeSingle()
    if (!reg) return { erro: "Registro de ponto não encontrado." }
    const { data: rem } = await admin
      .from("pessoal_registro_ponto_remessas")
      .select("finalizada, emp_proprietaria_id")
      .eq("id", String(reg.remessa_id))
      .maybeSingle()
    if (!rem || String(rem.emp_proprietaria_id) !== emp) return { erro: "Registro de ponto não encontrado." }
    if (rem.finalizada === true) return { erro: "A remessa está finalizada: reabra para tratar o dia." }
    const atual = (reg.marcacoes ?? null) as MarcacoesEspelho | null
    const diaAtual = atual?.dias.find((d) => d.data === j.data) ?? null
    const t = tratamentoDoDia(diaAtual ? { marcacoes: diaAtual.marcacoes, ocorrencia: diaAtual.ocorrencia } : null, {
      marcacoes: horarios,
      abonar: opcoes.abonar === true,
      motivoRotulo,
    })
    if ("erro" in t) return { erro: t.erro }
    if (t.tratamento) plano = { registroId: j.registroId, tratamento: t.tratamento }
  }

  // Reserva a decisão (Onda 3, 04/12/2026): duas pessoas decidindo ao mesmo
  // tempo tratavam o dia e avisavam as duas vezes (aprovada e recusada). Só
  // quem vira a situação de "enviada" segue.
  const decididaEm = new Date().toISOString()
  const { data: reservada, error } = await admin
    .from("pessoal_ponto_justificativas")
    .update({ situacao: aprovar ? "aprovada" : "recusada", decidida_por: uid, decidida_em: decididaEm, decisao_obs: obs.trim() || null, updated_at: decididaEm })
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .eq("situacao", "enviada")
    .select("id")
  if (error) return { erro: `Não foi possível decidir: ${mensagemErro(error)}` }
  if (!reservada?.length) return { erro: "Esta justificativa acabou de ser decidida por outra pessoa." }

  let tratamento: Justificativa["tratamento"] = null
  let aviso: string | undefined
  if (plano) {
    const nome = String(sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra ?? "") || null
    const trat = plano.tratamento
    const quem = { id: uid, nome, motivo: `Justificativa aprovada: ${motivoRotulo}${obs.trim() ? ` — ${obs.trim()}` : ""}`.slice(0, 300), em: decididaEm }
    // Trava otimista (04/12/2026): o tratamento vale sobre o que estiver gravado agora.
    const g = await atualizarMarcacoes(plano.registroId, (m) => aplicarAjuste(m, { data: j.data, marcacoes: trat.marcacoes, ocorrencia: trat.ocorrencia }, quem))
    if (g.erro) {
      // O dia não foi tratado: a justificativa volta a esperar a decisão.
      await admin
        .from("pessoal_ponto_justificativas")
        .update({ situacao: "enviada", decidida_por: null, decidida_em: null, decisao_obs: null, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("decidida_por", uid)
        .eq("decidida_em", decididaEm)
      return { erro: `Não foi possível tratar o dia: ${g.erro}` }
    }
    let recalculado = false
    if (opcoes.recalcular !== false) {
      const r = await recalcularRegistroPelasMarcacoes(plano.registroId, true, { origem: "justificativa", motivo: `Justificativa de ${rotuloDia(j.data)} aprovada: ${motivoRotulo}` })
      if (r.erro) aviso = `O dia foi tratado, mas as horas não foram recalculadas: ${r.erro}`
      else recalculado = true
    }
    tratamento = { ...trat, recalculado, aviso: aviso ?? null }
    // O que sobrou no dia depois do tratamento também fica coberto pela
    // aprovação (Onda 3, 04/12/2026): senão a própria correção reabria o dia.
    let ocorrencias = j.ocorrencias
    try {
      const { dias } = await diasParaJustificar([j.funcionarioId])
      const d = dias.find((x) => x.data === j.data && x.registroId === plano!.registroId && !x.semOcorrenciaAgora)
      if (d) ocorrencias = uniaoOcorrencias(j.ocorrencias, d.itens)
    } catch (e) {
      console.error("[ponto] ocorrências depois do tratamento", e)
    }
    await admin.from("pessoal_ponto_justificativas").update({ tratamento, ocorrencias }).eq("id", id)
  }

  if (opcoes.avisar === false) return { ...(aviso ? { aviso } : {}), funcionarioId: j.funcionarioId, data: j.data }
  const efeito = tratamento
    ? tratamento.tipo === "abono"
      ? " O dia foi abonado."
      : " As marcações do dia foram corrigidas; veja o antes e o depois em Meu perfil → Ponto."
    : ""
  const mensagem = aprovar
    ? `Sua justificativa do ponto de ${rotuloDia(j.data)} foi aprovada.${efeito}`
    : `Sua justificativa do ponto de ${rotuloDia(j.data)} foi recusada: ${obs.trim().slice(0, 140)}. Justifique de novo em Meu perfil → Ponto.`
  try {
    await criarNotificacao({ usuarioId: j.funcionarioId, texto: mensagem, link: "/painel/perfil/ponto#justificativas" })
  } catch {
    /* best-effort */
  }
  // O Telegram nunca leva texto livre (Onda 3, 04/12/2026): o motivo da recusa fica no sino e no Meu perfil.
  const curta = aprovar ? mensagem : `Sua justificativa do ponto de ${rotuloDia(j.data)} foi recusada. Veja o motivo e justifique de novo em Meu perfil → Ponto.`
  await enviarPushTelegram(j.funcionarioId, curta, "ponto_justificativa", undefined, undefined, "/painel/perfil/ponto#justificativas").catch(() => undefined)
  return aviso ? { aviso } : {}
}

/**
 * Decidir várias de uma vez (30/11/2026), sem mexer nos dias: o lote é para
 * as justificativas que só pedem o sim ou o não. Cada uma passa pelas mesmas
 * conferências da decisão individual; a pessoa recebe um aviso só, com os dias.
 */
export async function decidirJustificativasEmLote(
  sessao: SessaoPainel,
  ids: string[],
  aprovar: boolean,
  obs: string
): Promise<{ erro?: string; decididas: number; falhas: string[] }> {
  const unicos = [...new Set(ids.filter(Boolean))]
  if (!unicos.length) return { erro: "Marque as justificativas.", decididas: 0, falhas: [] }
  if (unicos.length > 300) return { erro: "Marque no máximo 300 de uma vez.", decididas: 0, falhas: [] }
  if (!aprovar && !obs.trim()) return { erro: "Diga por que as justificativas foram recusadas: as pessoas vão ler e justificar de novo.", decididas: 0, falhas: [] }
  const porPessoa = new Map<string, string[]>()
  const falhas: string[] = []
  for (const id of unicos) {
    const r = await decidirJustificativa(sessao, id, aprovar, obs, { avisar: false, lote: true })
    if (r.erro) falhas.push(r.erro)
    else if (r.funcionarioId && r.data) (porPessoa.get(r.funcionarioId) ?? porPessoa.set(r.funcionarioId, []).get(r.funcionarioId)!).push(r.data)
  }
  for (const [f, datas] of porPessoa) {
    const lista = datas
      .sort()
      .map((d) => d.split("-").reverse().slice(0, 2).join("/"))
      .join(", ")
    const varias = datas.length > 1
    const mensagem = aprovar
      ? `${varias ? `${datas.length} justificativas do seu ponto foram aprovadas` : "Sua justificativa do ponto foi aprovada"}: ${lista}.`
      : `${varias ? `${datas.length} justificativas do seu ponto foram recusadas` : "Sua justificativa do ponto foi recusada"} (${lista}): ${obs.trim().slice(0, 140)}. Justifique de novo em Meu perfil → Ponto.`
    try {
      await criarNotificacao({ usuarioId: f, texto: mensagem, link: "/painel/perfil/ponto#justificativas" })
    } catch {
      /* best-effort */
    }
    // Sem o texto livre no Telegram (Onda 3, 04/12/2026).
    const curta = aprovar ? mensagem : `${varias ? `${datas.length} justificativas do seu ponto foram recusadas` : "Sua justificativa do ponto foi recusada"} (${lista}). Veja o motivo e justifique de novo em Meu perfil → Ponto.`
    await enviarPushTelegram(f, curta, "ponto_justificativa", undefined, undefined, "/painel/perfil/ponto#justificativas").catch(() => undefined)
  }
  return { decididas: [...porPessoa.values()].reduce((n, d) => n + d.length, 0), falhas }
}

// ── Anexo (acesso restrito) ─────────────────────────────────────────────────

/** URL assinada (10 min) do comprovante, para quem pode ver. */
export async function urlAnexoJustificativa(sessao: SessaoPainel, id: string): Promise<{ url?: string; erro?: string }> {
  const uid = String(sessao.usuario.id)
  const { admin, emp } = await ctx()
  const { data } = await admin.from("pessoal_ponto_justificativas").select("funcionario_id, motivo, anexo, historico").eq("emp_proprietaria_id", emp).eq("id", id).maybeSingle()
  if (!data?.anexo) return { erro: "Sem comprovante." }
  const motivos = await motivosJustificativa()
  // Na dúvida, é de saúde (30/11/2026): motivo fora do catálogo, ou algum envio
  // anterior desta justificativa com motivo de saúde.
  const anteriores = Array.isArray(data.historico) ? (data.historico as { motivo?: string }[]) : []
  const saude = justificativaDeSaude(String(data.motivo ?? ""), anteriores, motivos)
  const proprio = data.funcionario_id === uid
  const gestao = podeAcessar(sessao.permissoes, "pessoal_gestao")
  const coord = !gestao && !proprio ? await coordenaFuncionario(uid, String(data.funcionario_id)) : false
  if (!proprio && !gestao && !(coord && !saude)) return { erro: "Este comprovante é de saúde: só a gestão do Pessoal o abre." }
  const { data: s } = await admin.storage.from("pessoal").createSignedUrl(String(data.anexo), 600)
  return s?.signedUrl ? { url: s.signedUrl } : { erro: "Não foi possível abrir o comprovante." }
}

// ── Aviso ao funcionário quando o espelho é lido ────────────────────────────

/**
 * Depois da PRIMEIRA leitura do espelho de um registro: se há dias para
 * justificar, avisa o funcionário (sino e Telegram) com o prazo.
 */
export async function avisarDiasParaJustificar(registroId: string): Promise<void> {
  const { admin, emp } = await ctx()
  const { data: r } = await admin.from("pessoal_registro_ponto").select("funcionario_id, remessa_id").eq("id", registroId).maybeSingle()
  const f = texto(r?.funcionario_id)
  if (!f) return
  const { data: rem } = await admin.from("pessoal_registro_ponto_remessas").select("id").eq("id", String(r!.remessa_id)).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!rem) return
  const { dias } = await diasParaJustificar([f]).catch(() => ({ dias: [] as DiaParaJustificar[] }))
  const doRegistro = dias.filter((d) => d.registroId === registroId && d.situacao === "pendente")
  if (!doRegistro.length) return
  // O prazo pode variar por dia (recusa, autorização cancelada): vale o primeiro.
  const prazo = doRegistro.map((d) => d.prazo).sort()[0].split("-").reverse().join("/")
  const mensagem = `${doRegistro.length} dia(s) do seu ponto de ${doRegistro[0].remessa} pedem justificativa (hora extra, marcação ou ausência), até ${prazo}. Veja em Meu perfil → Ponto.`
  try {
    await criarNotificacao({ usuarioId: f, texto: mensagem, link: "/painel/perfil/ponto#justificativas" })
  } catch {
    /* best-effort */
  }
  await enviarPushTelegram(f, mensagem, "ponto_justificativa", undefined, undefined, "/painel/perfil/ponto#justificativas").catch(() => undefined)
}

/**
 * Quantas justificativas esperam decisão (das pessoas dadas, ou de todos os
 * funcionários ativos) — com o mesmo corte da lista (Onda 3, 04/12/2026):
 * registro liberado, remessa aberta. Antes contava também a de remessa
 * finalizada, registro bloqueado ou pessoa desligada, que a lista não mostra:
 * uma pendência que ninguém conseguia resolver.
 */
export async function contarJustificativasADecidir(funcionarioIds?: string[], excetoId?: string): Promise<number> {
  const { admin, emp } = await ctx()
  try {
    const pessoas = new Set(funcionarioIds ?? (await funcionariosDaArea()).filter((f) => f.ativo).map((f) => f.usuarioId))
    if (excetoId) pessoas.delete(excetoId)
    if (!pessoas.size) return 0
    const { data: js, error } = await admin
      .from("pessoal_ponto_justificativas")
      .select("funcionario_id, registro_id")
      .eq("emp_proprietaria_id", emp)
      .eq("situacao", "enviada")
      .range(0, 9999)
    if (error) return 0
    const minhas = (js ?? []).filter((j) => pessoas.has(String(j.funcionario_id)) && j.registro_id)
    if (!minhas.length) return 0
    const regs = await lerEmLotesPorIds<Record<string, unknown>>([...new Set(minhas.map((j) => String(j.registro_id)))], (fatia, de, ate) =>
      admin.from("pessoal_registro_ponto").select("id, remessa_id, liberado, liberado_em").in("id", fatia).order("id").range(de, ate)
    )
    const remIds = [...new Set(regs.map((r) => String(r.remessa_id)))]
    const abertas = new Set(
      (
        await lerEmLotesPorIds<Record<string, unknown>>(remIds, (fatia, de, ate) =>
          admin.from("pessoal_registro_ponto_remessas").select("id, finalizada").eq("emp_proprietaria_id", emp).in("id", fatia).order("id").range(de, ate)
        )
      )
        .filter((r) => r.finalizada !== true)
        .map((r) => String(r.id))
    )
    const validos = new Set(regs.filter((r) => r.liberado === true && texto(r.liberado_em) && abertas.has(String(r.remessa_id))).map((r) => String(r.id)))
    return minhas.filter((j) => validos.has(String(j.registro_id))).length
  } catch (e) {
    console.error("[ponto] contar justificativas", e)
    return 0
  }
}
