"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { getSessaoAcompanhamento } from "@/lib/auth"
import { confirmouDesistencia, registrarDesistenciaColetiva } from "@/lib/db/desistencia-coletiva"
import { processosDaPessoa } from "@/lib/db/portal-acompanhamento"
import { abrirAtendimento, responderComoFiliado } from "@/lib/db/portal-atendimentos"
import { bloqueioDaParte } from "@/lib/db/portal-partes"

/**
 * Ações da página de acompanhamento (quem está em processo, item 24). Só a
 * própria pessoa: a sessão é conferida de novo em cada ação.
 */

const PAGINA = "/portal/acompanhamento"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function voltar(params: Record<string, string>, ancora = ""): never {
  revalidatePath(PAGINA)
  redirect(`${PAGINA}?${new URLSearchParams(params)}${ancora}`)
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
  if (recusa) voltar({ erro: recusa }, "#atendimento")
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
  if (r.erro) voltar({ erro: r.erro }, "#atendimento")
  voltar({ ok: "Pedido enviado. A resposta da entidade aparece aqui e chega por e-mail." }, "#atendimento")
}

export async function responderAction(fd: FormData): Promise<void> {
  const { filiado } = await sessao()
  const id = String(fd.get("id") ?? "")
  if (!UUID.test(id)) voltar({ erro: "Pedido inválido." }, "#atendimento")
  const recusa = await bloqueioDoAtendimento()
  if (recusa) voltar({ erro: recusa }, "#atendimento")
  const r = await responderComoFiliado({
    id,
    cpf: filiado.cpf,
    nome: filiado.nome_completo,
    texto: String(fd.get("texto") ?? ""),
    anexo: null,
  })
  if (r.erro) voltar({ erro: r.erro }, "#atendimento")
  voltar({ ok: "Mensagem enviada." }, "#atendimento")
}

/** Desistência da filiação coletiva dentro do prazo (item 28), pela mesma regra do link. */
export async function desistirAction(fd: FormData): Promise<void> {
  const { filiado } = await sessao()
  if (!confirmouDesistencia(fd.get("confirmacao"))) voltar({ erro: "Digite CONFIRMO para concluir a desistência." })
  const id = String(fd.get("filiacao_id") ?? "")
  const processo = (await processosDaPessoa(filiado.cpf)).find((p) => p.filiacaoId === id && p.podeDesistir)
  if (!processo) voltar({ erro: "A desistência online vale apenas durante o prazo da filiação coletiva." })
  const r = await registrarDesistenciaColetiva(id, "portal")
  if (r.erro) voltar({ erro: r.erro })
  revalidatePath("/painel/filiados/coletivas")
  voltar({ desistencia: r.protocolo ?? "registrada" })
}
