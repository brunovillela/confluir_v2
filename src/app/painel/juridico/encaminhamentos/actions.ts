"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import { cpfConfiavel } from "@/lib/cpf"
import { hojeSP } from "@/lib/db/comum"
import {
  atualizarEncaminhamento,
  cancelarEncaminhamento,
  concluirEncaminhamento,
  criarEncaminhamento,
  encaminhar,
  excluirEncaminhamento,
  gerarLinkAutorizacao,
  ligarProcesso,
  reabrirEncaminhamento,
  registrarNoHistorico,
  registrarTermoPresencial,
  type DadosEncaminhamento,
} from "@/lib/db/juridico-encaminhamentos"
import { obterAtendimentoPara } from "@/lib/db/portal-atendimentos"
import { normalizarNumeroProcesso } from "@/lib/djen"
import { tipoProcessoValido } from "@/lib/juridico-constantes"
import { desfechoValido, tipoPessoaValido } from "@/lib/juridico-encaminhamento"

const CHAVES: [string, string[]] = ["juridico_geral", ["juridico_gestao", "juridico_homologacoes"]]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TIPOS_ARQUIVO = ["application/pdf", "image/jpeg", "image/png", "image/webp"]
const LISTA = "/painel/juridico/encaminhamentos"

const texto = (fd: FormData, campo: string) => String(fd.get(campo) ?? "").trim()
const uuid = (fd: FormData, campo: string) => {
  const v = texto(fd, campo)
  return UUID.test(v) ? v : null
}

function revalidar(id: string) {
  revalidatePath("/painel/juridico")
  revalidatePath(LISTA)
  revalidatePath(`${LISTA}/${id}`)
}

function lerDados(fd: FormData): { dados?: DadosEncaminhamento; erro?: string } {
  const tipo = texto(fd, "pessoa_tipo")
  if (!tipoPessoaValido(tipo)) return { erro: "Diga quem é a pessoa: filiado, dependente ou não filiado." }
  const filiadoId = tipo === "nao_filiado" ? null : uuid(fd, "filiado_id")
  if (tipo !== "nao_filiado" && !filiadoId) return { erro: tipo === "filiado" ? "Busque e escolha o filiado." : "Busque e escolha o filiado de quem a pessoa é dependente." }
  const nome = tipo === "filiado" ? null : texto(fd, "pessoa_nome").slice(0, 200)
  if (nome === "") return { erro: "Informe o nome da pessoa." }
  const cpfBruto = tipo === "filiado" ? "" : texto(fd, "pessoa_cpf")
  const cpf = cpfBruto ? cpfConfiavel(cpfBruto) : null
  if (cpfBruto && !cpf) return { erro: "CPF inválido. Confira os números." }
  const parentesco = tipo === "dependente" ? texto(fd, "parentesco").slice(0, 60) : null
  if (parentesco === "") return { erro: "Informe o parentesco com o filiado." }
  const email = texto(fd, "pessoa_email")
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { erro: "E-mail inválido." }
  const area = texto(fd, "area")
  if (area && !tipoProcessoValido(area)) return { erro: "Área do direito inválida." }
  const assunto = texto(fd, "assunto")
  if (!assunto) return { erro: "Informe o assunto." }
  return {
    dados: {
      pessoa_tipo: tipo,
      filiado_id: filiadoId,
      pessoa_nome: nome,
      pessoa_cpf: cpf,
      pessoa_email: email || null,
      pessoa_telefone: texto(fd, "pessoa_telefone").slice(0, 30) || null,
      parentesco,
      escritorio_id: uuid(fd, "escritorio_id"),
      empregador_id: uuid(fd, "empregador_id"),
      area: area || null,
      assunto: assunto.slice(0, 200),
      // O navegador manda \r\n; o texto da autorização compara com \n.
      relato: texto(fd, "relato").replace(/\r\n/g, "\n").slice(0, 8000) || null,
      responsavel_id: uuid(fd, "responsavel_id"),
    },
  }
}

export async function criarEncaminhamentoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const { dados, erro } = lerDados(fd)
  if (!dados) return { erro }
  // A solicitação do portal só se liga por quem pode lê-la, e só a do Jurídico.
  const atendimentoId = uuid(fd, "atendimento_id")
  if (atendimentoId) {
    const lido = await obterAtendimentoPara(sessao.permissoes, atendimentoId)
    if (lido?.atendimento.assunto !== "juridico") return { erro: "Solicitação do portal não encontrada." }
  }
  const r = await criarEncaminhamento(dados, atendimentoId, sessao.usuario.id)
  if (!r.id) return { erro: r.erro }
  revalidar(r.id)
  redirect(`${LISTA}/${r.id}`)
}

export async function atualizarEncaminhamentoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const { dados, erro } = lerDados(fd)
  if (!dados) return { erro }
  const r = await atualizarEncaminhamento(id, dados, sessao.usuario.id)
  if (r.erro) return { erro: r.erro }
  revalidar(id)
  if (r.perdeuAutorizacao) return { ok: "Salvo. Como os dados mudaram, a pessoa precisa autorizar de novo." }
  return { ok: r.linkCaiu ? "Salvo. O link que você já mandou deixou de valer: envie outro." : "Salvo." }
}

/** Gera o link para copiar (sem e-mail). */
export async function linkAutorizacaoAction(id: string): Promise<{ erro?: string; link?: string }> {
  const sessao = await requirePermissao(...CHAVES)
  if (!UUID.test(id)) return { erro: "Encaminhamento inválido." }
  const r = await gerarLinkAutorizacao(id, null, sessao.usuario.id)
  if (!r.erro) revalidar(id)
  return r
}

export async function enviarLinkAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const r = await gerarLinkAutorizacao(id, texto(fd, "email"), sessao.usuario.id)
  revalidar(id)
  return r.erro ? { erro: r.erro } : { ok: "E-mail enviado. O link vale por 7 dias." }
}

export async function registrarTermoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const arquivo = fd.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o termo assinado." }
  if (!TIPOS_ARQUIVO.includes(arquivo.type)) return { erro: "Envie um PDF ou uma imagem." }
  const r = await registrarTermoPresencial(id, arquivo, texto(fd, "texto_lido"), sessao.usuario.id)
  if (r.erro) return r
  revalidar(id)
  return { ok: "Autorização registrada." }
}

/** Data de cobrança: hoje ou depois. */
function dataFutura(v: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= hojeSP() ? v : null
}

export async function encaminharAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const cobrarEm = dataFutura(texto(fd, "cobrar_em"))
  if (!cobrarEm) return { erro: "Informe quando cobrar o retorno: hoje ou uma data futura." }
  const modo = texto(fd, "modo")
  if (modo !== "email" && modo !== "entregue") return { erro: "Diga como a carta vai ao escritório." }
  const r = await encaminhar(
    id,
    { email: modo === "email" ? texto(fd, "email") : null, cobrarEm, avisarPessoa: fd.get("avisar_pessoa") === "sim" },
    sessao.usuario.id
  )
  revalidar(id)
  if (r.erro) return { erro: r.erro }
  return { ok: r.aviso ?? "Encaminhamento registrado." }
}

export async function registrarHistoricoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const t = texto(fd, "texto")
  if (!t) return { erro: "Escreva o que aconteceu." }
  const retorno = texto(fd, "tipo") === "retorno"
  const dataBruta = texto(fd, "cobrar_em")
  const cobrarEm = dataBruta ? dataFutura(dataBruta) : null
  if (retorno && dataBruta && !cobrarEm) return { erro: "A próxima cobrança precisa ser hoje ou uma data futura." }
  const r = await registrarNoHistorico(id, { retorno, texto: t.slice(0, 4000), cobrarEm }, sessao.usuario.id)
  if (r.erro) return r
  revalidar(id)
  return { ok: "Registrado." }
}

export async function concluirAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const desfecho = texto(fd, "desfecho")
  if (!desfechoValido(desfecho)) return { erro: "Escolha o desfecho." }
  const r = await concluirEncaminhamento(id, desfecho, texto(fd, "obs").slice(0, 2000) || null, sessao.usuario.id)
  if (r.erro) return r
  revalidar(id)
  return { ok: "Encaminhamento concluído." }
}

export async function cancelarAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const motivo = texto(fd, "motivo")
  if (!motivo) return { erro: "Informe o motivo." }
  const r = await cancelarEncaminhamento(id, motivo.slice(0, 500), sessao.usuario.id)
  if (r.erro) return r
  revalidar(id)
  return { ok: "Encaminhamento cancelado." }
}

export async function reabrirAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const r = await reabrirEncaminhamento(id, sessao.usuario.id)
  if (r.erro) return r
  revalidar(id)
  return { ok: "Encaminhamento reaberto." }
}

export async function excluirAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const r = await excluirEncaminhamento(id)
  if (r.erro) return r
  revalidatePath("/painel/juridico")
  revalidatePath(LISTA)
  redirect(LISTA)
}

export async function ligarProcessoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = uuid(fd, "id")
  if (!id) return { erro: "Encaminhamento inválido." }
  const bruto = texto(fd, "numero")
  if (!bruto) return { erro: "Informe o número do processo." }
  const { numero, erro } = normalizarNumeroProcesso(bruto)
  if (!numero) return { erro: erro ?? "Número do processo inválido." }
  const r = await ligarProcesso(id, numero, sessao.usuario.id)
  if (r.erro) return { erro: r.erro }
  revalidar(id)
  revalidatePath("/painel/juridico/processos")
  return { ok: r.criado ? "Processo cadastrado e ligado." : "Processo ligado." }
}
