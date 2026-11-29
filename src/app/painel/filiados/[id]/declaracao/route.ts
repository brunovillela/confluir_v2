import { NextResponse } from "next/server"

import { requirePermissao } from "@/lib/auth"
import { dadosCarteirinhaDoCadastro } from "@/lib/db/carteirinha"
import { opcoesDaParte } from "@/lib/db/portal-partes"
import { pdfDeclaracaoFiliacao } from "@/lib/declaracao-filiacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { origemAtual } from "@/lib/tenant-url"

export const runtime = "nodejs"
export const maxDuration = 30

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Declaração de filiação emitida pela ENTIDADE, na ficha do filiado no painel
 * (29/11/2026): o mesmo documento da área do associado (mesmos dados, QR de
 * verificação e a opção "mostrar fontes" da Carteirinha), com a frase de que
 * a entidade a emitiu. Não depende de a área do associado estar habilitada:
 * é o atendimento emitindo. Cada emissão fica no prontuário.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const sessao = await requirePermissao("filiacao_filiados", ["filiacao_gestao", "filiacao_receitas"])
  const { id } = await params
  const origem = await origemAtual()
  if (!UUID.test(id)) return NextResponse.redirect(`${origem}/painel/filiados/lista`)
  const [lidos, opcoes] = await Promise.all([dadosCarteirinhaDoCadastro(id), opcoesDaParte("carteirinha")])
  if (!lidos) return NextResponse.redirect(`${origem}/painel/filiados/${id}`)
  const dados = opcoes.mostrar_fontes ? lidos : { ...lidos, fontes: [] }
  const pdf = await pdfDeclaracaoFiliacao(dados, "entidade")

  const agora = new Date().toISOString()
  await (await createAdminClient()).from("filiacao_prontuario").insert({
    emp_proprietaria_id: await tenantAtual(),
    filiacao_id: id,
    data: agora,
    tipo: "Filiação",
    descricao: `Declaração de filiação emitida pela entidade (condição "${dados.condicao ?? "—"}").`,
    diretor_funcionario_id: (sessao.usuario.id as string) ?? null,
    created_at: agora,
    modified_at: agora,
  })

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="declaracao-filiacao.pdf"`,
      "Cache-Control": "no-store",
    },
  })
}
