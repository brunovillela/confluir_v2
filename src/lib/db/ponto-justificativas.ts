import "server-only"

import type { SessaoPainel } from "@/lib/auth"
import { esquemaAusente, hojeSP, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { feriadosPorPessoa } from "@/lib/db/feriados"
import { afastamentosDoPeriodo } from "@/lib/db/uso-fora-expediente"
import { comAfastamentos } from "@/lib/ponto-afastamentos"
import { coordenaFuncionario } from "@/lib/db/coordenador"
import { criarNotificacao } from "@/lib/db/notificacoes"
import { limitesJornada, listarAutorizacoes, quemPodeAutorizar } from "@/lib/db/ponto-autorizacoes"
import { competenciaDaRemessa } from "@/lib/db/ponto-analise"
import { regrasApuracaoPonto } from "@/lib/db/ponto-config"
import { enviarPushTelegram } from "@/lib/db/telegram"
import { podeAcessar } from "@/lib/permissoes"
import type { AutorizacaoHE } from "@/lib/ponto-autorizacoes"
import type { MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import {
  normalizarMotivos,
  ocorrenciasDoMes,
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
  }
}

const COLUNAS_J = "id, funcionario_id, data, ocorrencias, motivo, texto, anexo, situacao, enviada_em, fora_do_prazo, decidida_por, decidida_em, decisao_obs, historico, registro_id, marcacoes_propostas, tratamento"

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
  const ateFeriados = new Date(Date.parse(`${libs[libs.length - 1] ?? hoje}T12:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10)
  const feriadosDe = await feriadosPorPessoa(pessoas, libs[0] ?? hoje, ateFeriados).catch(() => new Map<string, Map<string, string>>())
  // Ausências cadastradas hoje (01/12/2026): atestado, falta justificada, férias… lançados depois do
  // AFD também valem — o dia coberto não pede justificativa.
  const datasDias = comMarcacoes.flatMap((r) => ((r.marcacoes as MarcacoesEspelho).dias ?? []).map((d) => d.data)).sort()
  // O mesmo período cobre o prazo: quem está de férias, atestado ou licença depois da liberação
  // não perde o prazo — esses dias não contam (01/12/2026).
  const deAfast = [datasDias[0], libs[0]].filter(Boolean).sort()[0] ?? hoje
  const ateAfast = [datasDias[datasDias.length - 1], ateFeriados].filter(Boolean).sort().reverse()[0] ?? ateFeriados
  const afastamentos = await afastamentosDoPeriodo(pessoas, { de: deAfast, ate: ateAfast }).catch(() => new Map<string, Map<string, string>>())
  /** Dias que não contam no prazo da pessoa: feriados e ausências (menos trabalho externo, em que ela trabalha). */
  const foraDoPrazo = (f: string) => {
    const s = new Set<string>(feriadosDe.get(f)?.keys() ?? [])
    for (const [d, motivo] of afastamentos.get(f) ?? []) if (!/trabalho externo/i.test(motivo)) s.add(d)
    return s
  }
  const dias: DiaParaJustificar[] = []
  const semJornada: string[] = []
  for (const r of comMarcacoes) {
    const f = String(r.funcionario_id)
    const m = comAfastamentos(r.marcacoes as MarcacoesEspelho, afastamentos.get(f))
    // A jornada prevista: o quadro do espelho, a jornada vinculada ou a carga (como o recálculo).
    const vinc = vinculadas.get(f)
    const jornada = escolherJornada(m, vinc ? { nome: vinc.nome, dias: vinc.dias } : null)
    const res = ocorrenciasDoMes(m, f, regras, auts.autorizacoes, limites, jornada?.dias ?? null)
    if (res.semJornada) semJornada.push(f)
    const marcDe = new Map((m.dias ?? []).map((d) => [d.data, d.marcacoes]))
    const liberadoEm = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(String(r.liberado_em)))
    const prazo = somarDiasUteis(liberadoEm, limites.prazoJustificativaDias, foraDoPrazo(f))
    const rem = remDe.get(String(r.remessa_id))!
    for (const o of res.pendentes) {
      const j = jDe.get(`${f}|${o.data}`) ?? null
      const situacao: SituacaoJustificativa = j ? j.situacao : "pendente"
      dias.push({
        ...o,
        funcionarioId: f,
        nome: nomes.get(f) ?? "(sem nome)",
        registroId: String(r.id),
        remessa: rem.nome,
        competencia: rem.competencia,
        prazo,
        vencida: (situacao === "pendente" || situacao === "recusada") && hoje > prazo,
        situacao,
        justificativa: j,
        marcacoes: marcDe.get(o.data) ?? [],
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
  return gravarJustificativa(uid, dia, motivo.chave, explicacao, anexo, propostas)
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
  }
  const j = dia.justificativa
  const { error } = j
    ? await admin
        .from("pessoal_ponto_justificativas")
        .update({
          ...campos,
          historico:
            j.situacao === "recusada"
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

  // Tratamento do dia (só na aprovação).
  let tratamento: Justificativa["tratamento"] = null
  let aviso: string | undefined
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
    const motivoRotulo = (await motivosJustificativa()).find((m) => m.chave === j.motivo)?.rotulo ?? j.motivo
    const t = tratamentoDoDia(diaAtual ? { marcacoes: diaAtual.marcacoes, ocorrencia: diaAtual.ocorrencia } : null, {
      marcacoes: horarios,
      abonar: opcoes.abonar === true,
      motivoRotulo,
    })
    if ("erro" in t) return { erro: t.erro }
    if (t.tratamento) {
      const nome = String(sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra ?? "") || null
      const trat = t.tratamento
      const quem = { id: uid, nome, motivo: `Justificativa aprovada: ${motivoRotulo}${obs.trim() ? ` — ${obs.trim()}` : ""}`.slice(0, 300), em: new Date().toISOString() }
      // Trava otimista (04/12/2026): o tratamento vale sobre o que estiver gravado agora.
      const g = await atualizarMarcacoes(j.registroId, (m) => aplicarAjuste(m, { data: j.data, marcacoes: trat.marcacoes, ocorrencia: trat.ocorrencia }, quem))
      if (g.erro) return { erro: `Não foi possível tratar o dia: ${g.erro}` }
      let recalculado = false
      if (opcoes.recalcular !== false) {
        const r = await recalcularRegistroPelasMarcacoes(j.registroId, true, { origem: "justificativa", motivo: `Justificativa de ${rotuloDia(j.data)} aprovada: ${motivoRotulo}` })
        if (r.erro) aviso = `O dia foi tratado, mas as horas não foram recalculadas: ${r.erro}`
        else recalculado = true
      }
      tratamento = { ...t.tratamento, recalculado, aviso: aviso ?? null }
    }
  }

  const { error } = await admin
    .from("pessoal_ponto_justificativas")
    .update({
      situacao: aprovar ? "aprovada" : "recusada",
      decidida_por: uid,
      decidida_em: new Date().toISOString(),
      decisao_obs: obs.trim() || null,
      ...(tratamento ? { tratamento } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .eq("situacao", "enviada")
  if (error) return { erro: `Não foi possível decidir: ${mensagemErro(error)}` }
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
  await enviarPushTelegram(j.funcionarioId, mensagem, "ponto_justificativa", undefined, undefined, "/painel/perfil/ponto#justificativas").catch(() => undefined)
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
    const r = await decidirJustificativa(sessao, id, aprovar, obs, { avisar: false })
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
    await enviarPushTelegram(f, mensagem, "ponto_justificativa", undefined, undefined, "/painel/perfil/ponto#justificativas").catch(() => undefined)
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
  const ehSaude = (c: unknown) => {
    const m = motivos.find((x) => x.chave === c)
    return !m || m.saude === true
  }
  const anteriores = Array.isArray(data.historico) ? (data.historico as { motivo?: string }[]) : []
  const saude = ehSaude(data.motivo) || anteriores.some((h) => ehSaude(h.motivo))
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
  const prazo = doRegistro[0].prazo.split("-").reverse().join("/")
  const mensagem = `${doRegistro.length} dia(s) do seu ponto de ${doRegistro[0].remessa} pedem justificativa (hora extra, marcação ou ausência), até ${prazo}. Veja em Meu perfil → Ponto.`
  try {
    await criarNotificacao({ usuarioId: f, texto: mensagem, link: "/painel/perfil/ponto#justificativas" })
  } catch {
    /* best-effort */
  }
  await enviarPushTelegram(f, mensagem, "ponto_justificativa", undefined, undefined, "/painel/perfil/ponto#justificativas").catch(() => undefined)
}

/** Quantas justificativas esperam decisão (das pessoas dadas, ou de todas). Consulta leve, para contadores. */
export async function contarJustificativasADecidir(funcionarioIds?: string[], excetoId?: string): Promise<number> {
  const { admin, emp } = await ctx()
  if (funcionarioIds && !funcionarioIds.length) return 0
  let q = admin.from("pessoal_ponto_justificativas").select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", emp).eq("situacao", "enviada")
  if (funcionarioIds) q = q.in("funcionario_id", funcionarioIds)
  if (excetoId) q = q.neq("funcionario_id", excetoId)
  const { count, error } = await q
  return error ? 0 : (count ?? 0)
}
