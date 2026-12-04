"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import { apurarRegistroPelasMarcacoes, recalcularRegistroPelasMarcacoes, type PreviaRecalculo } from "@/lib/db/ponto-recalculo-registro"
import { avisar, depoisDaResposta } from "@/lib/db/avisos"
import { atualizarMarcacoes } from "@/lib/db/ponto-marcacoes-gravar"
import { aplicarAjuste, conferirDia, conferirUsoSemDia, desfazerAjustes, lerBatidas, mesmoDia, type MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Ajuste das marcações do espelho (16/11/2026): corrigir um dia lido pela IA,
 * incluir um dia que faltou, retirar um dia e voltar ao lido. Só a gestão de
 * pessoal; as horas lançadas no registro não mudam (as marcações alimentam os
 * indicadores e os alertas).
 */

const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim()

/** O registro (da entidade atual) com a competência e as marcações. */
async function registroDaEntidade(registroId: string) {
  const admin = await createAdminClient()
  const { data: reg } = await admin
    .from("pessoal_registro_ponto")
    .select("id, funcionario_id, remessa_id, marcacoes, liberado")
    .eq("id", registroId)
    .maybeSingle()
  if (!reg) return null
  const { data: rem } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, emp_proprietaria_id, finalizada")
    .eq("id", String(reg.remessa_id))
    .maybeSingle()
  if (!rem || String(rem.emp_proprietaria_id) !== (await tenantAtual())) return null
  return { admin, reg, finalizada: rem.finalizada === true }
}

/**
 * 30/11/2026: o mês fechado não se mexe (reabra a remessa, com o motivo) e
 * ninguém ajusta as próprias marcações — como ninguém decide a própria
 * justificativa.
 */
function bloqueio(achado: { reg: { funcionario_id: unknown }; finalizada: boolean }, uid: string): string | null {
  if (achado.finalizada) return "A remessa está finalizada: reabra-a (com o motivo) para ajustar as marcações."
  if (String(achado.reg.funcionario_id) === uid) return "Ninguém ajusta o próprio ponto: peça a outra pessoa do Pessoal."
  return null
}

/** Começo fixo do aviso: com `umaVezPorDia`, vários ajustes no mesmo dia viram um aviso só. */
const AVISO_AJUSTE = "O departamento de pessoal ajustou marcações do seu controle de ponto"

/**
 * Mês já liberado ao funcionário: avisa que houve ajuste (sino, e-mail,
 * Telegram e celular, conforme as preferências de "ponto"). Sem horários na
 * mensagem — o antes e o depois ficam em Meu perfil → Ponto.
 */
function avisarFuncionario(reg: Record<string, unknown>) {
  if (reg.liberado !== true || !reg.funcionario_id) return
  const funcionarioId = String(reg.funcionario_id)
  depoisDaResposta(async () => {
    const admin = await createAdminClient()
    const [{ data: u }, { data: rem }] = await Promise.all([
      admin.from("usuarios").select("id, nome_completo, nome_guerra, email").eq("id", funcionarioId).maybeSingle(),
      admin.from("pessoal_registro_ponto_remessas").select("nome_remessa").eq("id", String(reg.remessa_id)).maybeSingle(),
    ])
    if (!u) return
    const remessa = (rem?.nome_remessa as string | null) ?? null
    await avisar(
      [{ id: funcionarioId, nome: (u.nome_completo ?? u.nome_guerra ?? null) as string | null, email: (u.email ?? null) as string | null, permissoes: {} }],
      {
        texto: `${AVISO_AJUSTE}${remessa ? ` (${remessa})` : ""}. Veja como estava e como ficou em Meu perfil → Ponto.`,
        link: "/painel/perfil/ponto",
        evento: "ponto",
        assunto: "Ajuste nas suas marcações de ponto",
        umaVezPorDia: true,
        prefixoDoDia: AVISO_AJUSTE,
        chaveEntrega: `ponto-ajuste:${String(reg.id)}`,
      }
    )
  })
}

function revalidar(funcionarioId: string, registroId: string, remessaId: string) {
  revalidatePath(`/painel/pessoal/ponto/funcionario/${funcionarioId}/${registroId}`)
  revalidatePath(`/painel/pessoal/ponto/funcionario/${funcionarioId}`)
  revalidatePath(`/painel/pessoal/ponto/${remessaId}`)
  revalidatePath("/painel/pessoal/ponto/analise")
}

/** Corrige ou inclui um dia (`retirar=1` tira o dia). */
export async function salvarDiaMarcacaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const registroId = texto(formData, "registro_id")
  const data = texto(formData, "data")
  const competencia = texto(formData, "competencia")
  const retirar = texto(formData, "retirar") === "1"
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe o dia." }
  if (texto(formData, "conferir") === "1") return conferir(registroId, data, sessao, texto(formData, "motivo"))
  // 04/12/2026: o ajuste vai ao funcionário e à fiscalização: precisa dizer por quê.
  if (!texto(formData, "motivo")) return { erro: retirar ? "Diga por que o dia sai das marcações." : "Diga o motivo do ajuste (ex.: conferido no espelho, esqueceu de bater)." }
  if (competencia && !data.startsWith(competencia)) return { erro: "O dia precisa ser do mês do registro." }
  const lidas = retirar ? { batidas: [] } : lerBatidas(texto(formData, "batidas"))
  if ("erro" in lidas) return { erro: lidas.erro }
  const ocorrencia = texto(formData, "ocorrencia").slice(0, 60) || null
  if (!retirar && lidas.batidas.length === 0 && !ocorrencia) {
    return { erro: "Informe as batidas ou a ocorrência do dia (Folga, Feriado, Atestado…)." }
  }

  const achado = await registroDaEntidade(registroId)
  if (!achado) return { erro: "Registro não encontrado." }
  const travaS = bloqueio(achado, String(sessao.usuario.id))
  if (travaS) return { erro: travaS }
  const { reg } = achado
  const atual = (reg.marcacoes ?? null) as MarcacoesEspelho | null
  if (retirar && !atual?.dias.some((d) => d.data === data)) return { erro: "Esse dia não está nas marcações." }
  const quem = {
    id: String(sessao.usuario.id),
    nome: String(sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra ?? "") || null,
    motivo: texto(formData, "motivo").slice(0, 300) || null,
    em: new Date().toISOString(),
  }
  // Trava otimista (04/12/2026): o ajuste vale sobre o que estiver gravado agora.
  const g = await atualizarMarcacoes(registroId, (m) => aplicarAjuste(m, { data, marcacoes: lidas.batidas, ocorrencia, retirar }, quem))
  if (g.erro) return { erro: `Não foi possível salvar: ${g.erro}` }
  revalidar(String(reg.funcionario_id), registroId, String(reg.remessa_id))
  avisarFuncionario(reg)
  const dia = data.split("-").reverse().slice(0, 2).join("/")
  return { ok: retirar ? `Dia ${dia} retirado das marcações.` : `Marcações de ${dia} salvas.` }
}

/** Volta o dia ao que o espelho trazia antes dos ajustes. */
export async function desfazerAjusteDiaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const registroId = texto(formData, "registro_id")
  const data = texto(formData, "data")
  const achado = await registroDaEntidade(registroId)
  if (!achado) return { erro: "Registro não encontrado." }
  const travaD = bloqueio(achado, String(sessao.usuario.id))
  if (travaD) return { erro: travaD }
  const { reg } = achado
  if (!reg.marcacoes) return { erro: "Sem marcações." }
  const quem = {
    id: String(sessao.usuario.id),
    nome: String(sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra ?? "") || null,
    em: new Date().toISOString(),
  }
  const g = await atualizarMarcacoes(registroId, (m) => (m ? desfazerAjustes(m, data, quem) : m))
  if (g.erro) return { erro: `Não foi possível desfazer: ${g.erro}` }
  if (g.semMudanca || !g.novo) return { erro: "Esse dia não foi ajustado." }
  revalidar(String(reg.funcionario_id), registroId, String(reg.remessa_id))
  const ultimo = g.novo.ajustes?.at(-1)
  if (ultimo && !mesmoDia(ultimo.antes, ultimo.depois)) avisarFuncionario(reg)
  return { ok: "O dia voltou ao que o espelho trazia." }
}

type Sessao = Awaited<ReturnType<typeof requirePermissao>>
const quemE = (sessao: Sessao) => ({
  id: String(sessao.usuario.id),
  nome: String(sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra ?? "") || null,
})

/** O dia está certo como está (o alerta é real): sai da fila "Dias para conferir". */
async function conferir(registroId: string, data: string, sessao: Sessao, motivo: string): Promise<EstadoForm> {
  const achado = await registroDaEntidade(registroId)
  if (!achado) return { erro: "Registro não encontrado." }
  const travaC = bloqueio(achado, String(sessao.usuario.id))
  if (travaC) return { erro: travaC }
  const { reg } = achado
  const atual = (reg.marcacoes ?? null) as MarcacoesEspelho | null
  if (!atual) return { erro: "Esse registro não tem marcações." }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Dia inválido." }
  const quem = { ...quemE(sessao), motivo: motivo.slice(0, 300) || null, em: new Date().toISOString() }
  // Dia fora do espelho (entrou na fila pelo uso do sistema): fica marcado como visto.
  const g = await atualizarMarcacoes(registroId, (m) =>
    !m ? m : m.dias.some((d) => d.data === data) ? conferirDia(m, data, quem) : conferirUsoSemDia(m, data)
  )
  if (g.erro) return { erro: `Não foi possível salvar: ${g.erro}` }
  if (g.semMudanca) return { ok: "Esse dia já estava conferido." }
  revalidar(String(reg.funcionario_id), registroId, String(reg.remessa_id))
  return { ok: `${data.split("-").reverse().slice(0, 2).join("/")} conferido como está.` }
}

// ── Recalcular as horas pelas marcações ──────────────────────────────────────

export type { PreviaRecalculo } from "@/lib/db/ponto-recalculo-registro"
export type EstadoRecalculo = EstadoForm & { previa?: PreviaRecalculo }

/** Mostra o que o recálculo daria (nada é gravado). */
export async function previaRecalculoAction(_prev: EstadoRecalculo, formData: FormData): Promise<EstadoRecalculo> {
  await requirePermissao("pessoal_gestao")
  const r = await apurarRegistroPelasMarcacoes(texto(formData, "registro_id"))
  return "erro" in r ? { erro: r.erro } : { previa: r.previa }
}

/** Grava as realizadas que as marcações dão, refaz o saldo e, se pedido, as remessas seguintes. */
export async function aplicarRecalculoAction(_prev: EstadoRecalculo, formData: FormData): Promise<EstadoRecalculo> {
  const sessaoR = await requirePermissao("pessoal_gestao")
  const registroId = texto(formData, "registro_id")
  const antes = await registroDaEntidade(registroId)
  if (!antes) return { erro: "Registro não encontrado." }
  const travaR = bloqueio(antes, String(sessaoR.usuario.id))
  if (travaR) return { erro: travaR }
  const r = await recalcularRegistroPelasMarcacoes(registroId, texto(formData, "recalcular_posteriores") === "1")
  if (r.erro) return { erro: r.erro }
  const achado = await registroDaEntidade(registroId)
  if (achado) {
    if (texto(formData, "recalcular_posteriores") === "1") revalidatePath("/painel/pessoal/ponto", "layout")
    revalidar(String(achado.reg.funcionario_id), registroId, String(achado.reg.remessa_id))
  }
  return { ok: r.ok }
}
