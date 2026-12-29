"use server"

import { revalidatePath } from "next/cache"

import { cadastrarAgente, desligarAgente, novoCodigoAgente, salvarConfigAgente, solicitarVerificacao } from "@/lib/acesso-agente"
import { lerConfigAcesso } from "@/lib/acesso-pessoas-regras"
import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"

const ROTA = "/painel/gestao/controle-acesso"

function campo(fd: FormData, nome: string): string {
  return String(fd.get(nome) ?? "").trim()
}

export type EstadoCodigo = EstadoForm & { codigo?: string }

export async function cadastrarAgenteAction(_prev: EstadoCodigo, fd: FormData): Promise<EstadoCodigo> {
  const sessao = await requirePermissao("gestao_sistema")
  const r = await cadastrarAgente({ nome: campo(fd, "nome"), sedeId: campo(fd, "sede_id"), conector: campo(fd, "conector") }, sessao.usuario.id as string)
  if (r.erro) return { erro: r.erro, campo: r.campo }
  revalidatePath(ROTA)
  return { ok: "Computador cadastrado. Digite este código no assistente do agente:", codigo: r.codigo }
}

export async function novoCodigoAction(_prev: EstadoCodigo, fd: FormData): Promise<EstadoCodigo> {
  await requirePermissao("gestao_sistema")
  const r = await novoCodigoAgente(campo(fd, "agente_id"))
  if (r.erro) return { erro: r.erro }
  revalidatePath(ROTA)
  return { codigo: r.codigo }
}

export async function verificarAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("gestao_sistema")
  const r = await solicitarVerificacao(campo(fd, "agente_id"), sessao.usuario.id as string)
  if (r.erro) return { erro: r.erro }
  revalidatePath(ROTA)
  return { ok: "Pedido enviado ao agente." }
}

/** Regras da recepção: grupo, foto, QR e antecedência. Salvou, o agente confere de novo. */
export async function salvarRegrasAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("gestao_sistema")
  const id = campo(fd, "agente_id")
  const numero = (nome: string) => (campo(fd, nome) === "" ? null : Number(campo(fd, nome)))
  const lido = {
    grupoId: numero("grupo_id"),
    enviarFoto: fd.get("enviar_foto") === "on",
    enviarQr: fd.get("enviar_qr") === "on",
    antecedenciaHoras: numero("antecedencia_horas"),
    antesMin: numero("antes_min"),
    depoisMin: numero("depois_min"),
  }
  const config = lerConfigAcesso(lido)
  // Fora da faixa, lerConfigAcesso trocaria pelo padrão sem avisar.
  if (lido.grupoId !== config.grupoId) return { erro: "O número do grupo deve ser inteiro e maior que zero.", campo: "grupo_id" }
  if (lido.antecedenciaHoras !== config.antecedenciaHoras) return { erro: "A antecedência vai de 1 a 720 horas.", campo: "antecedencia_horas" }
  if (lido.antesMin !== config.antesMin) return { erro: "A folga antes do evento vai de 0 a 1440 minutos.", campo: "antes_min" }
  if (lido.depoisMin !== config.depoisMin) return { erro: "A folga depois do evento vai de 0 a 1440 minutos.", campo: "depois_min" }
  const r = await salvarConfigAgente(id, config)
  if (r.erro) return { erro: r.erro }
  await solicitarVerificacao(id, sessao.usuario.id as string)
  revalidatePath(ROTA)
  return { ok: "Regras salvas. O agente confere a conexão de novo com elas." }
}

export async function desligarAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await requirePermissao("gestao_sistema")
  const r = await desligarAgente(campo(fd, "agente_id"))
  if (r.erro) return { erro: r.erro }
  revalidatePath(ROTA)
  return { ok: "Agente desligado." }
}
