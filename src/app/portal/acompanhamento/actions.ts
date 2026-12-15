"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { getSessaoAcompanhamento } from "@/lib/auth"
import { confirmouDesistencia, registrarDesistenciaColetiva } from "@/lib/db/desistencia-coletiva"
import { processosDaPessoa } from "@/lib/db/portal-acompanhamento"
import { abrirAtendimento, responderComoFiliado } from "@/lib/db/portal-atendimentos"
import { bloqueioDaParte } from "@/lib/db/portal-partes"

import { codigoDoErro, type CodigoErro, type CodigoOk } from "./avisos"

/**
 * Ações da página de acompanhamento (quem está em processo, item 24). Só a
 * própria pessoa: a sessão é conferida de novo em cada ação.
 */

const PAGINA = "/portal/acompanhamento"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A volta à página leva só CÓDIGOS (avisos.ts), nunca texto: a página traduz
 * e ignora o que não conhece. A desistência volta com "1", e a página confere
 * no banco o que mostrar (data e protocolo); email=1 marca que o comprovante
 * saiu por e-mail (valor fechado, nunca o endereço).
 */
type Volta = { ok: CodigoOk } | { erro: CodigoErro } | { desistencia: "1"; email?: "1" }

function voltar(params: Volta, ancora = ""): never {
  revalidatePath(PAGINA)
  redirect(`${PAGINA}?${new URLSearchParams(params as Record<string, string>)}${ancora}`)
}

async function sessao() {
  const s = await getSessaoAcompanhamento()
  if (!s) redirect("/portal")
  return s
}

/** Atendimento suspenso, desabilitado ou o portal fora do ar: a recusa, antes de gravar. */
async function bloqueioDoAtendimento(): Promise<string | null> {
  return bloqueioDaParte("atendimento", undefined, { ignorarPrimeiroAcesso: true }).catch(() => null)
}

export async function novoPedidoAction(fd: FormData): Promise<void> {
  const { filiado } = await sessao()
  const recusa = await bloqueioDoAtendimento()
  // O texto da pausa a página recalcula: pela URL vai só o código.
  if (recusa) voltar({ erro: "atendimento" }, "#atendimento")
  const r = await abrirAtendimento({
    cpf: filiado.cpf,
    filiacaoId: filiado.filiacaoId,
    nome: filiado.nome_completo,
    email: filiado.email,
    assunto: String(fd.get("assunto") ?? ""),
    titulo: String(fd.get("titulo") ?? ""),
    texto: String(fd.get("texto") ?? ""),
    anexo: null,
  })
  if (r.erro) voltar({ erro: codigoDoErro(r, "pedido") }, "#atendimento")
  voltar({ ok: "pedido" }, "#atendimento")
}

export async function responderAction(fd: FormData): Promise<void> {
  const { filiado } = await sessao()
  const id = String(fd.get("id") ?? "")
  if (!UUID.test(id)) voltar({ erro: "invalido" }, "#atendimento")
  const recusa = await bloqueioDoAtendimento()
  if (recusa) voltar({ erro: "atendimento" }, "#atendimento")
  const r = await responderComoFiliado({
    id,
    cpf: filiado.cpf,
    nome: filiado.nome_completo,
    texto: String(fd.get("texto") ?? ""),
    anexo: null,
  })
  if (r.erro) voltar({ erro: codigoDoErro(r, "resposta") }, "#atendimento")
  voltar({ ok: "mensagem" }, "#atendimento")
}

/** Desistência da filiação coletiva dentro do prazo (item 28), pela mesma regra do link. */
export async function desistirAction(fd: FormData): Promise<void> {
  const { filiado } = await sessao()
  if (!confirmouDesistencia(fd.get("confirmacao"))) voltar({ erro: "confirmacao" })
  const id = String(fd.get("filiacao_id") ?? "")
  const processo = (await processosDaPessoa(filiado.cpf)).find((p) => p.filiacaoId === id && p.podeDesistir)
  if (!processo) voltar({ erro: "prazo" })
  const r = await registrarDesistenciaColetiva(id, "portal")
  // A recusa do registro (prazo que acabou de vencer, situação que mudou) se
  // vê ao recarregar: o cartão mostra a etapa de agora.
  if (r.erro) voltar({ erro: "desistencia" })
  revalidatePath("/painel/filiados/coletivas")
  // O protocolo não vai na URL: a página o recalcula do registro no banco.
  // A marca email=1 só quando o comprovante saiu por e-mail de fato; sem
  // ela, a página pede para anotar o protocolo (fraseDoComprovante).
  if (r.comprovanteEnviado) voltar({ desistencia: "1", email: "1" })
  voltar({ desistencia: "1" })
}
