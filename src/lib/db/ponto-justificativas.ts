import "server-only"

import type { SessaoPainel } from "@/lib/auth"
import { esquemaAusente, hojeSP, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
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
} from "@/lib/ponto-ocorrencias"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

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
  return error ? { erro: `Não foi possível salvar: ${error.message}` } : {}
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
  }
}

const COLUNAS_J = "id, funcionario_id, data, ocorrencias, motivo, texto, anexo, situacao, enviada_em, fora_do_prazo, decidida_por, decidida_em, decisao_obs, historico"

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
  const [regras, limites, auts, nomes, js] = await Promise.all([
    regrasApuracaoPonto(),
    limitesJornada(),
    listarAutorizacoes({ funcionarioIds: pessoas }).catch(() => ({ disponivel: false, autorizacoes: [] as AutorizacaoHE[] })),
    nomesDosUsuarios(pessoas),
    admin.from("pessoal_ponto_justificativas").select(COLUNAS_J).eq("emp_proprietaria_id", emp).in("funcionario_id", pessoas),
  ])
  if (js.error && esquemaAusente(js.error)) return { disponivel: false, dias: [], semJornada: [] }
  const justificativas = ((js.data ?? []) as Record<string, unknown>[]).map(daLinha)
  const decisores = await nomesDosUsuarios([...new Set(justificativas.map((j) => j.decididaPor).filter((x): x is string => Boolean(x)))])
  const jDe = new Map(justificativas.map((j) => [`${j.funcionarioId}|${j.data}`, { ...j, decididaPorNome: j.decididaPor ? (decisores.get(j.decididaPor) ?? null) : null }]))
  const hoje = hojeSP()
  const dias: DiaParaJustificar[] = []
  const semJornada: string[] = []
  for (const r of comMarcacoes) {
    const f = String(r.funcionario_id)
    const res = ocorrenciasDoMes(r.marcacoes as MarcacoesEspelho, f, regras, auts.autorizacoes, limites)
    if (res.semJornada) semJornada.push(f)
    const liberadoEm = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(String(r.liberado_em)))
    const prazo = somarDiasUteis(liberadoEm, limites.prazoJustificativaDias)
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
  dados: { data: string; motivo: string; texto: string; anexo: FormDataEntryValue | null }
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

  let anexo: string | null = dia.justificativa?.anexo ?? null
  if (dados.anexo instanceof File && dados.anexo.size > 0) {
    const ext = TIPOS_ANEXO[dados.anexo.type]
    if (!ext) return { erro: "O comprovante deve ser PDF ou foto (JPG, PNG ou WebP).", campo: "anexo" }
    if (dados.anexo.size > 3.8 * 1024 * 1024) return { erro: "O comprovante deve ter no máximo 3,5 MB (tire a foto em resolução menor).", campo: "anexo" }
    const caminho = `ponto-justificativas/${uid}/${dados.data}-${Date.now()}.${ext}`
    const { admin } = await ctx()
    const up = await admin.storage.from("pessoal").upload(caminho, dados.anexo, { contentType: dados.anexo.type })
    if (up.error) return { erro: `Falha ao enviar o comprovante: ${up.error.message}` }
    anexo = caminho
  }
  if (motivo.anexo && !anexo) return { erro: `"${motivo.rotulo}" pede o comprovante.`, campo: "anexo" }

  const { admin, emp } = await ctx()
  const agora = new Date().toISOString()
  const campos = {
    registro_id: dia.registroId,
    ocorrencias: dia.itens,
    motivo: motivo.chave,
    texto: explicacao || null,
    anexo,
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
    : await admin.from("pessoal_ponto_justificativas").insert({ ...campos, emp_proprietaria_id: emp, funcionario_id: uid, data: dados.data })
  if (error) return { erro: `Não foi possível enviar: ${error.message}` }
  return {}
}

// ── Decisão ─────────────────────────────────────────────────────────────────

export async function decidirJustificativa(sessao: SessaoPainel, id: string, aprovar: boolean, obs: string): Promise<{ erro?: string }> {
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
  const { error } = await admin
    .from("pessoal_ponto_justificativas")
    .update({
      situacao: aprovar ? "aprovada" : "recusada",
      decidida_por: uid,
      decidida_em: new Date().toISOString(),
      decisao_obs: obs.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .eq("situacao", "enviada")
  if (error) return { erro: `Não foi possível decidir: ${error.message}` }
  const mensagem = aprovar
    ? `Sua justificativa do ponto de ${rotuloDia(j.data)} foi aprovada.`
    : `Sua justificativa do ponto de ${rotuloDia(j.data)} foi recusada: ${obs.trim().slice(0, 140)}. Justifique de novo em Meu perfil → Ponto.`
  try {
    await criarNotificacao({ usuarioId: j.funcionarioId, texto: mensagem, link: "/painel/perfil/ponto#justificativas" })
  } catch {
    /* best-effort */
  }
  await enviarPushTelegram(j.funcionarioId, mensagem, "ponto_justificativa", undefined, undefined, "/painel/perfil/ponto#justificativas").catch(() => undefined)
  return {}
}

// ── Anexo (acesso restrito) ─────────────────────────────────────────────────

/** URL assinada (10 min) do comprovante, para quem pode ver. */
export async function urlAnexoJustificativa(sessao: SessaoPainel, id: string): Promise<{ url?: string; erro?: string }> {
  const uid = String(sessao.usuario.id)
  const { admin, emp } = await ctx()
  const { data } = await admin.from("pessoal_ponto_justificativas").select("funcionario_id, motivo, anexo").eq("emp_proprietaria_id", emp).eq("id", id).maybeSingle()
  if (!data?.anexo) return { erro: "Sem comprovante." }
  const motivos = await motivosJustificativa()
  const saude = motivos.find((m) => m.chave === data.motivo)?.saude === true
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
