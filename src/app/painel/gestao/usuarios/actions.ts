"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { avisoServicoNaoConfigurado } from "@/lib/mensagens-sistema"
import { type EstadoForm } from "@/lib/contas"
import {
  atualizarAcesso,
  cadastrarPessoa,
  concederAcesso,
  concederLogin,
  emailConfigurado,
  gerarLinkRecuperacao,
  onboardingEmLote,
  obterAcesso,
  revogarAcesso,
  type ResultadoLogin,
  type ResultadoNovaPessoa,
} from "@/lib/db/acessos"
import { listarDepartamentos } from "@/lib/db/compras"
import {
  criarContaFuncao,
  encerrarOcupacao,
  excluirOcupacao,
  registrarOcupacao,
} from "@/lib/db/contas-funcao"
import { definirDepartamentosCompras } from "@/lib/db/compras-acesso"
import { atribuirPerfis } from "@/lib/db/perfis"
import { classificarPessoa } from "@/lib/db/quadro"
import { colunasDoNascimento } from "@/lib/nascimento"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { marcarRevogadoNaRevisao } from "@/lib/db/acessos-revisao-ciclo"
import { CHAVES_PERMISSAO } from "@/lib/permissoes-catalogo"
import { cpfConfiavel } from "@/lib/cpf"
import { mensagemErro } from "@/lib/erro-amigavel"

const CHAVE = "permissoes"
const ALT = ["gestao_sistema"]

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

/** Gestão redefine o 2FA de quem perdeu o celular (apaga os fatores). */
export async function redefinirSegundoFatorAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  const usuarioId = texto(formData, "usuario_id")
  const acessoId = texto(formData, "acesso_id")
  if (!usuarioId) return { erro: "Usuário inválido." }
  const { redefinirSegundoFator } = await import("@/lib/db/acessos-mfa")
  const r = await redefinirSegundoFator(usuarioId)
  if (r.erro) return { erro: r.erro }
  if (!r.removidos) return { ok: "Esta conta não tinha verificação em duas etapas ativa." }
  if (acessoId) {
    revalidatePath(`/painel/gestao/usuarios/${acessoId}`)
    // O cartão re-renderiza sem o formulário; o aviso vai pela URL.
    redirect(`/painel/gestao/usuarios/${acessoId}?mfa=redefinida`)
  }
  return { ok: "Verificação redefinida." }
}

/** Encerra as sessões de login da pessoa em todos os aparelhos. */
export async function encerrarSessoesAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  const usuarioId = texto(formData, "usuario_id")
  if (!usuarioId) return { erro: "Usuário inválido." }
  const { encerrarSessoes } = await import("@/lib/db/acessos-mfa")
  const r = await encerrarSessoes(usuarioId)
  if (r.erro) return { erro: r.erro }
  return {
    ok: r.encerradas
      ? `${r.encerradas} ${r.encerradas === 1 ? "sessão encerrada" : "sessões encerradas"}. A pessoa precisa entrar de novo em todos os aparelhos.`
      : "Não havia sessão aberta.",
  }
}

export async function salvarPerfisUsuarioAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  const usuarioId = texto(formData, "usuario_id")
  const acessoId = texto(formData, "acesso_id")
  if (!usuarioId) return { erro: "Usuário inválido." }

  const perfilIds = formData
    .getAll("perfil_id")
    .map((v) => String(v))
    .filter(Boolean)

  const r = await atribuirPerfis(usuarioId, perfilIds)
  if ("erro" in r) return { erro: r.erro }
  revalidatePath("/painel/gestao/usuarios")
  if (acessoId) revalidatePath(`/painel/gestao/usuarios/${acessoId}`)
  return { ok: "Perfis atualizados." }
}

export async function concederAcessoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  const usuarioId = texto(formData, "usuario_id")
  if (!usuarioId) return { erro: "Selecione a pessoa." }

  // Veio da Nova pessoa ("é esta pessoa", achada pelo nome): o CPF digitado
  // completa o cadastro antigo, se ele não tiver CPF.
  const cpf = cpfConfiavel(texto(formData, "cpf"))
  if (cpf) {
    const admin = await createAdminClient()
    await admin
      .from("usuarios")
      .update({ cpf, updated_at: new Date().toISOString() })
      .eq("id", usuarioId)
      .eq("emp_proprietaria_id", await tenantAtual())
      .is("cpf", null)
  }

  const { id, erro } = await concederAcesso(usuarioId)
  if (erro) return { erro }
  revalidatePath("/painel/gestao/usuarios")
  redirect(`/painel/gestao/usuarios/${id}`)
}

/**
 * Nova pessoa: cadastra em `usuarios` e já concede o acesso, levando à página
 * dela (perfis e convite). Se a pessoa já existe, devolve quem é para a tela
 * oferecer o acesso a ela em vez de duplicar.
 */
export async function novaPessoaAction(
  _prev: ResultadoNovaPessoa,
  formData: FormData
): Promise<ResultadoNovaPessoa> {
  await requirePermissao(CHAVE, ALT)
  const valores = {
    nome: texto(formData, "nome_completo"),
    cpf: texto(formData, "cpf"),
    email: texto(formData, "email"),
    vinculo: texto(formData, "vinculo_instituicao"),
  }
  // Quem só vai usar uma conta de função (recepcao@) é cadastrado sem acesso
  // próprio: o e-mail fica opcional e nada entra em Usuários e permissões.
  const soCadastro = formData.get("so_cadastro") === "1"
  const r = await cadastrarPessoa({
    ...valores,
    vinculo: valores.vinculo || null,
    emailOpcional: soCadastro,
    conferirNome: true,
    nomeConfirmado: formData.get("nome_confirmado") === "1",
  })
  if (r.erro || r.existente || !r.usuarioId) return { ...r, valores }
  if (soCadastro) {
    revalidatePath("/painel/gestao/usuarios")
    return { cadastrado: valores.nome.trim().replace(/\s+/g, " ") }
  }

  const { id, erro } = await concederAcesso(r.usuarioId)
  if (erro) return { erro }
  revalidatePath("/painel/gestao/usuarios")
  redirect(`/painel/gestao/usuarios/${id}?nova=1`)
}

export type ResultadoContaFuncao = {
  erro?: string
  valores?: { nome: string; email: string }
}

/** Conta de função (ex.: Recepção): cria a conta do posto e o acesso dela. */
export async function novaContaFuncaoAction(
  _prev: ResultadoContaFuncao,
  formData: FormData
): Promise<ResultadoContaFuncao> {
  await requirePermissao(CHAVE, ALT)
  const valores = { nome: texto(formData, "nome"), email: texto(formData, "email") }
  const r = await criarContaFuncao(valores)
  if (r.erro || !r.usuarioId) return { erro: r.erro ?? "Não foi possível criar a conta.", valores }

  const { id, erro } = await concederAcesso(r.usuarioId)
  if (erro) return { erro, valores }
  revalidatePath("/painel/gestao/usuarios")
  redirect(`/painel/gestao/usuarios/${id}?conta=1`)
}

export type ResultadoOcupante = {
  erro?: string
  /** A pessoa cadastrada (ou a já existente com o mesmo CPF), para já vir escolhida. */
  pessoa?: { id: string; nome: string | null; cpf: string; jaExistia: boolean }
}

/**
 * Cadastra, na página da conta de função, quem vai ocupar o posto: nome, CPF e
 * vínculo, sem e-mail e sem acesso próprio — a pessoa entra pela conta do
 * posto. CPF já cadastrado devolve a pessoa existente, sem duplicar.
 */
export async function cadastrarOcupanteAction(
  _prev: ResultadoOcupante,
  formData: FormData
): Promise<ResultadoOcupante> {
  await requirePermissao(CHAVE, ALT)
  const cpf = texto(formData, "cpf")
  const r = await cadastrarPessoa({
    nome: texto(formData, "nome_completo"),
    cpf,
    email: "",
    vinculo: texto(formData, "vinculo_instituicao") || null,
    emailOpcional: true,
  })
  if (r.erro) return { erro: r.erro }
  if (r.existente) {
    return { pessoa: { id: r.existente.usuarioId, nome: r.existente.nome, cpf, jaExistia: true } }
  }
  if (!r.usuarioId) return { erro: "Não foi possível cadastrar." }
  return {
    pessoa: { id: r.usuarioId, nome: texto(formData, "nome_completo"), cpf, jaExistia: false },
  }
}

/** Registra quem ocupa o posto de uma conta de função. */
export async function registrarOcupacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE, ALT)
  const acessoId = texto(formData, "acesso_id")
  const acesso = await obterAcesso(acessoId)
  if (!acesso?.usuarioId || !acesso.contaFuncao) return { erro: "Conta de função não encontrada." }
  const r = await registrarOcupacao(
    {
      contaId: acesso.usuarioId,
      pessoaId: texto(formData, "pessoa_id"),
      inicio: texto(formData, "inicio"),
      fim: texto(formData, "fim") || null,
      motivo: texto(formData, "motivo"),
      observacao: texto(formData, "observacao") || null,
    },
    sessao.usuario.id
  )
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/gestao/usuarios")
  revalidatePath(`/painel/gestao/usuarios/${acessoId}`)
  return { ok: r.ok }
}

export async function encerrarOcupacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  const acessoId = texto(formData, "acesso_id")
  const { erro } = await encerrarOcupacao(texto(formData, "ocupacao_id"), texto(formData, "fim"))
  if (erro) return { erro }
  revalidatePath("/painel/gestao/usuarios")
  revalidatePath(`/painel/gestao/usuarios/${acessoId}`)
  return { ok: "Período encerrado." }
}

export async function excluirOcupacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  const acessoId = texto(formData, "acesso_id")
  const { erro } = await excluirOcupacao(texto(formData, "ocupacao_id"))
  if (erro) return { erro }
  revalidatePath("/painel/gestao/usuarios")
  revalidatePath(`/painel/gestao/usuarios/${acessoId}`)
  return { ok: "Período excluído." }
}

/** Quadro da entidade: grava a classificação de uma pessoa. */
export async function classificarPessoaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  const r = await classificarPessoa({
    usuarioId: texto(formData, "usuario_id"),
    classificacao: texto(formData, "classificacao"),
    excluirVinculos: formData.get("excluir_vinculos") === "on",
  })
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/gestao/usuarios/quadro")
  revalidatePath("/painel/pessoal", "layout")
  revalidatePath("/painel")
  return { ok: r.ok }
}

/** Quadro da entidade: grava a data de nascimento de quem está sem (15/11/2026). */
export async function salvarNascimentoQuadroAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  const usuarioId = texto(formData, "usuario_id")
  const data = texto(formData, "data_nascimento")
  if (!usuarioId) return { erro: "Pessoa inválida." }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data de nascimento." }
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
  if (data > hoje || data < "1900-01-01") return { erro: "Data de nascimento inválida." }
  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("usuarios")
    .update({ ...colunasDoNascimento(data), updated_at: new Date().toISOString() }, { count: "exact" })
    .eq("id", usuarioId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Pessoa não encontrada." }
  revalidatePath("/painel/gestao/usuarios/quadro")
  revalidatePath("/painel/comunicacao/aniversariantes", "layout")
  return { ok: "Data de nascimento salva." }
}

export async function salvarPermissoesAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  const id = texto(formData, "acesso_id")
  if (!id) return { erro: "Acesso inválido." }

  const flags: Record<string, boolean> = {}
  for (const c of CHAVES_PERMISSAO) flags[c] = formData.get(c) === "1"

  const alcadaTxt = texto(formData, "alcada_aprovacao")
  const alcada = alcadaTxt ? Number(alcadaTxt.replace(",", ".")) : null

  const { erro } = await atualizarAcesso(
    id,
    flags,
    Number.isFinite(alcada) ? alcada : null
  )
  if (erro) return { erro }
  revalidatePath("/painel/gestao/usuarios")
  revalidatePath(`/painel/gestao/usuarios/${id}`)
  return { ok: "Permissões salvas." }
}

export async function concederLoginAction(
  _prev: ResultadoLogin,
  formData: FormData
): Promise<ResultadoLogin> {
  await requirePermissao(CHAVE, ALT)
  const id = texto(formData, "acesso_id")
  if (!id) return { erro: "Acesso inválido." }
  const r = await concederLogin(id)
  if (!r.erro) revalidatePath(`/painel/gestao/usuarios/${id}`)
  return r
}

export async function gerarLinkRecuperacaoAction(
  _prev: ResultadoLogin,
  formData: FormData
): Promise<ResultadoLogin> {
  await requirePermissao(CHAVE, ALT)
  const id = texto(formData, "acesso_id")
  if (!id) return { erro: "Acesso inválido." }
  return gerarLinkRecuperacao(id)
}

export async function onboardingEmLoteAction(): Promise<EstadoForm> {
  await requirePermissao(CHAVE, ALT)
  // Trava: sem e-mail configurado, criar dezenas de contas sem entregar os
  // convites só geraria links perdidos. Configure o BREVO antes de disparar.
  if (!emailConfigurado()) {
    return {
      // Faltam BREVO_API_KEY + EMAIL_REMETENTE.
      erro: `${avisoServicoNaoConfigurado("O envio de e-mail")} Sem ele, o onboarding em lote não pode ser disparado.`,
    }
  }
  const r = await onboardingEmLote()
  revalidatePath("/painel/gestao/usuarios")
  const partes = [
    `${r.convidados} convite(s) criado(s)`,
    `${r.emails} e-mail(s) enviado(s)`,
    r.jaTinham > 0 ? `${r.jaTinham} já tinham login` : null,
    r.falhas.length > 0 ? `${r.falhas.length} falha(s)` : null,
  ].filter(Boolean)
  return { ok: partes.join(" · ") + "." }
}

export async function revogarAcessoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE, ALT)
  const id = texto(formData, "acesso_id")
  if (!id) return { erro: "Acesso inválido." }

  // Na revisão periódica aberta, o item dessa pessoa fica resolvido.
  await marcarRevogadoNaRevisao(id, String(sessao.usuario.id))
  const { erro } = await revogarAcesso(id)
  if (erro) return { erro }
  revalidatePath("/painel/gestao/usuarios")
  // A revisão de acessos revoga da própria lista e volta para ela.
  const voltar = texto(formData, "voltar")
  if (voltar === "/painel/gestao/usuarios/revisao") {
    revalidatePath(voltar)
    revalidatePath("/painel/gestao")
    redirect(voltar)
  }
  redirect("/painel/gestao/usuarios")
}

/** Departamentos pelos quais a pessoa compra e vê compras (nenhum = todos). */
export async function salvarDepartamentosComprasAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE, ALT)
  const acessoId = texto(formData, "acesso_id")
  const usuarioId = texto(formData, "usuario_id")
  if (!acessoId || !usuarioId) return { erro: "Acesso inválido." }
  const acesso = await obterAcesso(acessoId)
  if (!acesso || acesso.usuarioId !== usuarioId) return { erro: "Acesso inválido." }

  const validos = new Set((await listarDepartamentos()).map((d) => d.id))
  const escolhidos = formData
    .getAll("departamento_id")
    .map(String)
    .filter((id) => validos.has(id))
  const { erro } = await definirDepartamentosCompras(usuarioId, [...new Set(escolhidos)], sessao.usuario.id)
  if (erro) return { erro }
  revalidatePath(`/painel/gestao/usuarios/${acessoId}`)
  return {
    ok: escolhidos.length
      ? `Compras restritas a ${escolhidos.length} departamento(s).`
      : "Sem restrição: a pessoa alcança todos os departamentos em Aquisição.",
  }
}
