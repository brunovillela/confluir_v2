"use server"

import { revalidatePath } from "next/cache"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { redirect } from "next/navigation"

import { requirePermissao, requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { depoisDaResposta } from "@/lib/db/avisos"
import { enviarAvisosDeDesistencia } from "@/lib/db/desistencia-coletiva"
import {
  aplicarProcesso,
  buscarProcesso,
  maturarFiliacoesColetivas,
  reverterProcesso,
} from "@/lib/db/filiacao-coletiva"
import { avisarEmpresasDaReversao, empresasDaReversao } from "@/lib/db/filiacao-coletiva-reversao"
import { impactoDaReversao, marcaDoImpacto, reversaoDepoisDoPrazo } from "@/lib/filiacao-coletiva-reversao"
import { createAdminClient } from "@/lib/supabase/admin"
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env"
import { tenantAtual } from "@/lib/tenant"
import { bloqueioAtivo, chaveDeLogin, limparFalhasLogin, registrarFalhaLogin } from "@/lib/login-bloqueio"
import { tokenHumano } from "@/lib/turnstile"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Filiação coletiva — escrita. O cadastro nasce de uma RODADA com cláusula;
 * a aplicação do lote e, principalmente, a REVERSÃO são ações de peso: a
 * reversão exige a senha do usuário logado (confirmação forte).
 */

async function exigir() {
  return requirePermissao("assembleias")
}

function txt(fd: FormData, campo: string): string | null {
  const v = String(fd.get(campo) ?? "").trim()
  return v === "" ? null : v
}

export async function criarProcessoColetivo(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await exigir()
  const rodadaId = txt(fd, "rod_assembleia_id")
  const titulo = txt(fd, "titulo")
  if (!rodadaId) return { erro: "Escolha a rodada de assembleia." }
  if (!titulo) return { erro: "Dê um título ao processo." }
  const dias = Number((txt(fd, "dias_desistencia") ?? "").replace(/\D/g, ""))
  if (!Number.isFinite(dias) || dias <= 0) {
    return { erro: "Informe o prazo de desistência em dias." }
  }

  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("filiacao_coletiva")
    .insert({
      emp_proprietaria_id: await tenantAtual(),
      rod_assembleia_id: rodadaId,
      acordo_id: txt(fd, "acordo_id"),
      titulo,
      observacoes: txt(fd, "observacoes"),
      dias_desistencia: dias,
      situacao: "rascunho",
      criado_por: sessao.usuario.id,
    })
    .select("id")
    .single()
  if (error || !data) {
    if ((error?.code ?? "") === "23505") {
      return { erro: "Esta rodada já tem um processo de filiação coletiva." }
    }
    return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
  }
  revalidatePath("/painel/representacao/filiacao-coletiva")
  redirect(`/painel/representacao/filiacao-coletiva/${data.id}`)
}

/** Aplica o lote conciliado (decisões das dúvidas vêm como duvida_<aptoId>). */
export async function aplicarProcessoAction(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  await exigir()
  const id = txt(fd, "id")
  if (!id) return { erro: "Processo inválido." }
  if (txt(fd, "confirmacao") !== "APLICAR") {
    return { erro: 'Digite APLICAR para confirmar o processamento.' }
  }
  const decisoes: Record<string, string> = {}
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("duvida_") && typeof v === "string" && v) {
      decisoes[k.slice("duvida_".length)] = v
    }
  }
  const { erro, resumo } = await aplicarProcesso(id, decisoes)
  if (erro) return { erro }
  // Cada pessoa em processo recebe o link e o prazo de desistência (item 28),
  // depois da resposta: o lote pode ter centenas.
  depoisDaResposta(() => enviarAvisosDeDesistencia(id).then(() => undefined))
  invalidarCachesDaFiliacao()
  revalidatePath(`/painel/representacao/filiacao-coletiva/${id}`)
  revalidatePath("/painel/filiados/coletivas")
  return {
    ok: `Processo aplicado: ${resumo?.criados ?? 0} filiação(ões) criada(s), ${resumo?.recarimbados ?? 0} atualizada(s), ${resumo?.mantidos ?? 0} mantida(s) como ativa(s)${resumo?.ignorados ? `, ${resumo.ignorados} ignorada(s)` : ""}. O e-mail com o link e o prazo de desistência está saindo para quem entrou no processo — recarregue a página em alguns minutos para ver quem recebeu.`,
  }
}

/** Manda o e-mail de desistência a quem ainda não recebeu (item 28). */
export async function enviarAvisosDesistenciaAction(fd: FormData): Promise<void> {
  await exigir()
  const id = txt(fd, "id")
  if (!id) redirect("/painel/representacao/filiacao-coletiva")
  const r = await enviarAvisosDeDesistencia(id)
  revalidatePath(`/painel/representacao/filiacao-coletiva/${id}`)
  const msg = r.erro
    ? `Não foi possível enviar: ${r.erro}`
    : `${r.enviados} e-mail(s) enviado(s)${r.semEmail ? `; ${r.semEmail} sem e-mail no cadastro` : ""}${r.falhas ? `; ${r.falhas} não saíram (tente de novo)` : ""}.`
  redirect(`/painel/representacao/filiacao-coletiva/${id}?avisos=${encodeURIComponent(msg)}`)
}

/**
 * REVERSÃO — desfaz o lote inteiro. Confirmação forte: além de digitar
 * REVERTER, o usuário reautentica com a própria senha (mitiga o "foi sem
 * querer"). A senha é validada contra o Supabase Auth e não é gravada.
 *
 * Com gente que já passou do prazo (Ativa ou informada à empresa), pede a
 * confirmação das contagens que a tela mostrou e avisa a empresa.
 */
export async function reverterProcessoAction(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await exigir()
  const id = txt(fd, "id")
  const senha = txt(fd, "senha")
  if (!id) return { erro: "Processo inválido." }
  if (txt(fd, "confirmacao") !== "REVERTER") {
    return { erro: "Digite REVERTER para confirmar." }
  }
  if (!senha) return { erro: "Informe sua senha para confirmar a reversão." }

  const atual = await buscarProcesso(id)
  if (!atual) return { erro: "Processo não encontrado." }
  // Leitura incompleta diria "ninguém Ativo": sem a lista inteira, não reverte.
  const lidas =
    atual.itens.length === atual.processo.totais.total &&
    atual.itens.every((i) => !i.filiacao_id || i.condicaoAtual !== null)
  if (!lidas) return { erro: "Não foi possível ler a situação de todas as pessoas agora. Nada foi revertido; tente de novo em instantes." }
  const impacto = impactoDaReversao(atual.itens)
  const depoisDoPrazo = reversaoDepoisDoPrazo(impacto)
  if (txt(fd, "impacto") !== marcaDoImpacto(impacto)) {
    return { erro: "A situação das pessoas mudou desde que a página abriu. Recarregue a página, confira as contagens e confirme de novo." }
  }
  if (depoisDoPrazo && fd.get("ciente") !== "on") {
    return { erro: "Marque que você conferiu quantas pessoas a reversão alcança." }
  }

  const email = String(sessao.usuario.email ?? sessao.user.email ?? "")
  if (!email) return { erro: "Não foi possível identificar seu e-mail de acesso." }

  // reautenticação isolada (não toca nos cookies da sessão atual)
  const { createClient } = await import("@supabase/supabase-js")
  const verificador = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const chave = chaveDeLogin("senha", email)
  const bloqueio = await bloqueioAtivo(chave)
  if (bloqueio) return { erro: bloqueio }
  const { error: erroLogin } = await verificador.auth.signInWithPassword({
    email,
    password: senha,
    options: { captchaToken: tokenHumano(fd) },
  })
  if (erroLogin) {
    await registrarFalhaLogin(chave)
    return { erro: "Senha incorreta — a reversão não foi feita." }
  }
  await limparFalhasLogin(chave)

  const { erro, revertidos } = await reverterProcesso(id, sessao.usuario.id)
  if (erro) return { erro }
  let msg = `Processo revertido: ${revertidos ?? 0} registro(s) desfeito(s).`
  if (depoisDoPrazo) {
    try {
      const empresas = await empresasDaReversao(atual.processo)
      const r = await avisarEmpresasDaReversao(empresas, {
        titulo: atual.processo.titulo,
        rodada: atual.processo.rodadaNome,
        pessoas: impacto.ativos + impacto.aguardando,
      })
      if (r.avisadas.length) msg += ` Empresa avisada por e-mail: ${r.avisadas.join(", ")}.`
      if (r.naoAvisadas.length) msg += ` O e-mail não saiu para: ${r.naoAvisadas.join(", ")}. Avise por outro meio.`
      if (empresas.length === 0) msg += " A rodada não tem empresa vinculada: avise a empresa por outro meio."
    } catch (e) {
      console.error("[filiacao-coletiva] aviso da reversão:", e)
      msg += " O aviso à empresa não saiu: avise por outro meio."
    }
  }
  invalidarCachesDaFiliacao()
  revalidatePath(`/painel/representacao/filiacao-coletiva/${id}`)
  revalidatePath("/painel/filiados/coletivas")
  // O formulário some com o processo revertido: a resposta vai na página.
  redirect(`/painel/representacao/filiacao-coletiva/${id}?reversao=${encodeURIComponent(msg)}`)
}

export async function excluirProcessoAction(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  await exigir()
  const id = txt(fd, "id")
  if (!id) return { erro: "Processo inválido." }
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacao_coletiva")
    .select("situacao")
    .eq("id", id)
    .maybeSingle()
  if (data?.situacao === "processado") {
    return {
      erro: "Um processo aplicado não pode ser excluído — use a reversão.",
    }
  }
  const { error } = await admin
    .from("filiacao_coletiva")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  revalidatePath("/painel/representacao/filiacao-coletiva")
  redirect("/painel/representacao/filiacao-coletiva?excluido=1")
}

/** Botão "processar agora" — roda a maturação sem esperar o tick diário. */
export async function maturarAgoraAction(
  _prev: EstadoForm,
  _fd: FormData
): Promise<EstadoForm> {
  await exigir()
  const { avancados, ativados } = await maturarFiliacoesColetivas()
  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados/coletivas")
  revalidatePath("/painel/representacao/filiacao-coletiva")
  if (avancados === 0 && ativados === 0) {
    return { ok: "Nada a fazer — ninguém venceu o prazo hoje." }
  }
  return {
    ok: `${avancados} filiação(ões) informada(s) à fonte e ${ativados} ativada(s).`,
  }
}
