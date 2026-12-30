import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { painelPolitico } from "@/lib/db/juridico-painel"
import { registrarExportacao } from "@/lib/exportacoes"
import { lerPeriodo } from "@/lib/juridico-painel"
import { podeAcessar } from "@/lib/permissoes"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Os números por empregador do painel político, no período e no filtro da tela. */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "juridico_geral", ["juridico_gestao", "juridico_homologacoes"])) {
    return new Response("Sem acesso", { status: 403 })
  }
  const sp = request.nextUrl.searchParams
  const periodo = lerPeriodo({ de: sp.get("de") ?? undefined, ate: sp.get("ate") ?? undefined }, hojeSP())
  const empregador = sp.get("empregador") ?? ""
  const { painel, nomes } = await painelPolitico(periodo, UUID.test(empregador) ? empregador : null)
  await registrarExportacao(request, {
    usuarioId: sessao.usuario.id,
    recurso: "juridico_painel",
    formato: "csv",
    quantidade: painel.porEmpregador.length,
  })

  const escapar = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const reais = (v: number) => v.toFixed(2).replace(".", ",")
  const linhas = painel.porEmpregador.map(({ empregadorId, resumo: r }) => [
    empregadorId ? (nomes.get(empregadorId) ?? "Sem nome") : "Não informado",
    r.rescisoes, r.semJustaCausa, r.aPedido, r.filiados, r.comRessalvas, r.recusadas,
    r.comPrazo, r.foraDoPrazo, r.irregularidades, r.irregularidadesAbertas,
    reais(r.faltouPagar), reais(r.recuperado), r.saidas, r.encaminhamentos,
    r.processos, r.processosAbertos, r.coletivos, r.alcancados, reais(r.valorObtido),
  ])
  const csv = [
    [
      "Empregador", "Rescisões", "Sem justa causa", "A pedido do empregado", "De filiados", "Com ressalvas", "Não homologadas",
      "Com data de pagamento ou entrega", "Fora do prazo", "Irregularidades", "Irregularidades em aberto",
      "Faltou pagar", "Recuperado", "Saídas de filiados", "Encaminhamentos",
      "Processos", "Processos em andamento", "Processos coletivos", "Trabalhadores alcançados", "Valor obtido no período",
    ],
    ...linhas,
  ]
    .map((l) => l.map((v) => escapar(String(v))).join(";"))
    .join("\r\n")

  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="painel-politico-${periodo.de}-a-${periodo.ate}.csv"`,
    },
  })
}
