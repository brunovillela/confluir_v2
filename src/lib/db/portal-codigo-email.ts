import "server-only"

import { createHash, randomInt } from "node:crypto"

import { enviarEmail } from "@/lib/email"
import { escaparHtml, paragrafo, tituloEmail } from "@/lib/email-layout"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * TROCA DO E-MAIL DE ACESSO NO PORTAL (revisão da Filiação, item 34). Antes o
 * portal mandava pedir à secretaria: um e-mail novo digitado errado trancaria a
 * pessoa do lado de fora (o código de entrada vai aos e-mails do cadastro).
 * Agora o novo endereço recebe um código; só com ele a troca é gravada — o
 * endereço errado nunca chega ao cadastro. Vale 15 minutos e 5 tentativas;
 * no máximo 3 códigos por hora.
 */

const TABELA = "portal_codigos_email"
const VALIDADE_MIN = 15
const MAX_TENTATIVAS = 5
const MAX_POR_HORA = 3

function hash(emp: string, filiacaoId: string, email: string, codigo: string): string {
  return createHash("sha256").update(`${emp}|${filiacaoId}|${email.toLowerCase()}|${codigo}`).digest("hex")
}

/** Manda o código ao novo e-mail. */
export async function enviarCodigoTrocaEmail(p: {
  filiacaoId: string
  email: string
  nome: string | null
}): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const umaHora = new Date(Date.now() - 60 * 60_000).toISOString()
  const { count } = await admin
    .from(TABELA)
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", emp)
    .eq("filiacao_id", p.filiacaoId)
    .gte("created_at", umaHora)
  if ((count ?? 0) >= MAX_POR_HORA) {
    return { erro: "Já enviamos vários códigos na última hora. Espere um pouco antes de pedir outro." }
  }
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, "0")
  const { error } = await admin.from(TABELA).insert({
    emp_proprietaria_id: emp,
    filiacao_id: p.filiacaoId,
    email: p.email.toLowerCase(),
    codigo_hash: hash(emp, p.filiacaoId, p.email, codigo),
    expira_em: new Date(Date.now() + VALIDADE_MIN * 60_000).toISOString(),
  })
  if (error) return { erro: "Não foi possível gerar o código agora. Tente de novo." }
  const ok = await enviarEmail({
    processo: "acesso.troca_email",
    email: p.email,
    nome: p.nome,
    assunto: "Código para confirmar o seu novo e-mail de acesso — {ENTIDADE}",
    html:
      tituloEmail("Confirme o seu novo e-mail") +
      paragrafo("Você pediu para usar este endereço como e-mail de acesso ao portal do associado de {ENTIDADE}.") +
      paragrafo(
        `Digite este código em Meu cadastro para confirmar a troca: <strong style="font-size:20px;letter-spacing:4px">${escaparHtml(codigo)}</strong>`
      ) +
      paragrafo(`O código vale por ${VALIDADE_MIN} minutos. Se não foi você, ignore este e-mail: nada muda.`),
  }).catch(() => false)
  if (!ok) return { erro: "O e-mail com o código não saiu. Confira o endereço digitado e tente de novo." }
  return {}
}

/** Confere o código do e-mail novo; certo, ele se esgota (uso único). */
export async function conferirCodigoTrocaEmail(p: {
  filiacaoId: string
  email: string
  codigo: string
}): Promise<{ ok?: true; erro?: string }> {
  const codigo = p.codigo.replace(/\D/g, "")
  if (codigo.length !== 6) return { erro: "Digite os 6 números do código." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from(TABELA)
    .select("id, codigo_hash, expira_em, tentativas")
    .eq("emp_proprietaria_id", emp)
    .eq("filiacao_id", p.filiacaoId)
    .eq("email", p.email.toLowerCase())
    .is("usado_em", null)
    .order("created_at", { ascending: false })
    .limit(1)
  const linha = data?.[0]
  if (!linha) return { erro: "Peça um código novo: salve de novo com o campo do código vazio." }
  if (Date.parse(String(linha.expira_em)) < Date.now()) return { erro: "O código venceu. Apague-o e salve de novo para receber outro." }
  if (Number(linha.tentativas) >= MAX_TENTATIVAS) return { erro: "Tentativas esgotadas. Apague o código e salve de novo para receber outro." }
  if (linha.codigo_hash !== hash(emp, p.filiacaoId, p.email, codigo)) {
    await admin.from(TABELA).update({ tentativas: Number(linha.tentativas) + 1 }).eq("id", linha.id)
    return { erro: "Código errado. Confira o que chegou no novo e-mail." }
  }
  const { data: usado } = await admin
    .from(TABELA)
    .update({ usado_em: new Date().toISOString() })
    .eq("id", linha.id)
    .is("usado_em", null)
    .select("id")
  if (!usado?.length) return { erro: "Este código já foi usado." }
  return { ok: true }
}
