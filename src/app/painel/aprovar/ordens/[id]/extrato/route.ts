import { requireSessaoPainel } from "@/lib/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { podeAcessar } from "@/lib/permissoes"
import { custeioVisivelPara, veTodosOsCusteios } from "@/lib/custeio-constantes"
import { autorDoCusteio } from "@/lib/db/custeio"
import { respostaPdfExtratoOrdem } from "@/lib/pdf/extrato-ordem-resposta"

export const runtime = "nodejs"

/**
 * Extrato da ordem para QUEM AUTORIZA (11/12/2026): o mesmo PDF do Financeiro,
 * aberto a quem tem Aquisição — avaliações sem nenhuma permissão do Financeiro.
 *
 * POR QUÊ: o link de Avaliações e de Aprovar apontava para
 * /painel/financeiro/ordens/[id]/extrato, e o proxy barra todo
 * /painel/financeiro/… para quem não tem o módulo Financeiro — o autorizador
 * caía em "sem acesso". /painel/aprovar não tem trava de módulo: a conferência
 * fica aqui.
 *
 * Recorte, para quem não tem o Financeiro:
 * - quem avalia ordens: a ordem em autorização (qualquer valor — as "acima da
 *   alçada" e as "fora do seu alcance" também aparecem em Avaliações) ou a que
 *   a própria pessoa decidiu;
 * - quem vê contratos: as ordens de um contrato (a página do contrato as lista);
 * - quem vê custeios: as ordens de um custeio (idem).
 * Folha, reembolsos e o resto do Financeiro seguem fechados.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await requireSessaoPainel()
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Não encontrada", { status: 404 })

  const financeiro = podeAcessar(sessao.permissoes, "financeiro_pagamento", ["financeiro_leitura"])
  if (!financeiro) {
    const avalia = podeAcessar(sessao.permissoes, "aquisicoes_avaliacoes")
    const veContratos = podeAcessar(sessao.permissoes, "aquisicoes_contratos", ["aquisicoes_contratos_edicao"])
    const veCusteios = podeAcessar(sessao.permissoes, "custeio_institucional", [
      "custeio_institucional_edicao",
      "custeio_institucional_autorizacao",
      "custeio_institucional_todos",
    ])
    if (!avalia && !veContratos && !veCusteios) {
      return new Response("Sem acesso a esta ordem.", { status: 403 })
    }
    const admin = await createAdminClient()
    const { data: o } = await admin
      .from("ordens_pagamento")
      .select("situacao, autorizacao_autorizador_id, contrato_id, custeio_id")
      .eq("id", id)
      .eq("emp_proprietaria_id", await tenantAtual())
      .not("excluido", "is", true)
      .maybeSingle()
    if (!o) return new Response("Não encontrada", { status: 404 })
    const pelaAvaliacao =
      avalia && (o.situacao === "Em autorização" || o.autorizacao_autorizador_id === sessao.usuario.id)
    const peloContrato = veContratos && Boolean(o.contrato_id)
    // Quem vê só os custeios que cadastrou não abre a ordem do custeio de outra pessoa.
    const peloCusteio =
      veCusteios &&
      Boolean(o.custeio_id) &&
      (veTodosOsCusteios(sessao.permissoes) ||
        custeioVisivelPara(sessao.permissoes, String(sessao.usuario.id), await autorDoCusteio(String(o.custeio_id))))
    if (!pelaAvaliacao && !peloContrato && !peloCusteio) {
      return new Response("Sem acesso a esta ordem.", { status: 403 })
    }
  }
  return respostaPdfExtratoOrdem(id, req)
}
