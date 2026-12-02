import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { contagemPendenciasDesconto } from "@/lib/db/desconto-comunicacoes"
import { competenciaCorrente, quadroRepasse, regrasRepasse, tiposControlados, type CelulaRepasse, type LinhaQuadro } from "@/lib/db/repasse"
import { podeAcessar } from "@/lib/permissoes"
import { diasDeAtraso, ROTULO_SITUACAO, rotuloCompetencia } from "@/lib/repasse"
import { dataXlsx, planilhaXlsxAbas, respostaXlsx, type AbaXlsx } from "@/lib/xlsx"

import { lerFiltroControle, linhasDoQuadro } from "../filtro"

/**
 * Controle de envio em XLSX (revisão da Filiação, item 36): o quadro da tela
 * (empresa × mês) e o detalhe de cada mês. Só dados de empresas.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "filiacao_receitas", ["filiacao_gestao"])) {
    return new Response("Sem acesso", { status: 403 })
  }
  const sp = new URL(request.url).searchParams
  const regras = await regrasRepasse()
  if (!regras.disponivel) return new Response("O controle de envio ainda não está ativado nesta instalação.", { status: 404 })
  const { tipo, ate, ver } = lerFiltroControle(
    { tipo: sp.get("tipo") ?? undefined, ate: sp.get("ate") ?? undefined, ver: sp.get("ver") ?? undefined },
    tiposControlados(regras),
    competenciaCorrente()
  )
  const [quadro, pendencias] = await Promise.all([quadroRepasse({ tipo, ate, meses: 12 }), contagemPendenciasDesconto()])
  const linhas = linhasDoQuadro(quadro.linhas, ver, pendencias)

  const resumo: AbaXlsx<LinhaQuadro> = {
    aba: "Quadro",
    colunas: [
      { titulo: "Empresa", valor: (l) => l.nome, largura: 40 },
      ...quadro.competencias.map((c, i) => ({
        titulo: rotuloCompetencia(c),
        valor: (l: LinhaQuadro) => ROTULO_SITUACAO[l.celulas[i].situacao].rotulo,
        largura: 20,
      })),
      { titulo: "Inclusões a comunicar", valor: (l) => pendencias.get(l.id)?.inclusoes ?? 0 },
      { titulo: "Exclusões a comunicar", valor: (l) => pendencias.get(l.id)?.exclusoes ?? 0 },
    ],
    linhas,
  }
  type Item = { empresa: string; c: CelulaRepasse }
  const atrasada = (c: CelulaRepasse) =>
    c.situacao === "atrasada" ? diasDeAtraso(quadro.hoje, c.prazoEnvio) : ["falta_deposito", "deposito_menor"].includes(c.situacao) ? diasDeAtraso(quadro.hoje, c.prazoDeposito) : null
  const detalhe: AbaXlsx<Item> = {
    aba: "Mês a mês",
    colunas: [
      { titulo: "Empresa", valor: (x) => x.empresa, largura: 40 },
      { titulo: "Competência", valor: (x) => rotuloCompetencia(x.c.competencia), largura: 13 },
      { titulo: "Situação", valor: (x) => ROTULO_SITUACAO[x.c.situacao].rotulo, largura: 24 },
      { titulo: "Descontos", valor: (x) => x.c.lancamentos, largura: 11 },
      { titulo: "Valor da relação", valor: (x) => x.c.valor, largura: 16 },
      { titulo: "Depósito", valor: (x) => x.c.deposito, largura: 14 },
      { titulo: "Prazo da relação", valor: (x) => dataXlsx(x.c.prazoEnvio), largura: 15 },
      { titulo: "Prazo do depósito", valor: (x) => dataXlsx(x.c.prazoDeposito), largura: 16 },
      { titulo: "Dias de atraso", valor: (x) => atrasada(x.c), largura: 14 },
      { titulo: "Última cobrança", valor: (x) => dataXlsx(x.c.ultimaCobranca), largura: 15 },
      { titulo: "Cobranças automáticas", valor: (x) => x.c.automaticas },
      { titulo: "A conferir", valor: (x) => x.c.alerta, largura: 50 },
    ],
    linhas: linhas.flatMap((l) => l.celulas.filter((c) => c.situacao !== "nao_se_aplica").map((c) => ({ empresa: l.nome, c }))),
  }
  const bytes = planilhaXlsxAbas([resumo, detalhe] as unknown as AbaXlsx<unknown>[])
  return respostaXlsx(`controle-envio-${tipo.toLowerCase()}`, bytes)
}
