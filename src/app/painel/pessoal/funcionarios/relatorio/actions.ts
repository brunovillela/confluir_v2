"use server"

import { getSessaoPainel } from "@/lib/auth"
import { registrarExportacao } from "@/lib/exportacoes"
import { podeAcessar } from "@/lib/permissoes"
import { categoriasDasColunas, colunasDoPedido } from "@/lib/pessoal-relatorio"

/**
 * Impressão do relatório de funcionários no livro de exportações (formato
 * "pdf": imprimir e salvar em PDF dão no mesmo). A tela manda o recorte que
 * está impresso — a consulta aplicada, as colunas e a contagem que ela mesma
 * renderizou; as categorias são recalculadas aqui a partir das colunas.
 */
export async function registrarImpressaoFuncionarios(dados: { consulta: string; colunas: string; quantidade: number }): Promise<void> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "pessoal_gestao")) return
  const colunas = colunasDoPedido(dados.colunas)
  const consulta = new URLSearchParams(dados.consulta).toString()
  await registrarExportacao(new Request(`http://interno/painel/pessoal/funcionarios/relatorio${consulta ? `?${consulta}` : ""}`), {
    usuarioId: sessao.usuario.id,
    recurso: "funcionarios_relatorio",
    formato: "pdf",
    quantidade: Number.isFinite(dados.quantidade) ? Math.max(0, Math.trunc(dados.quantidade)) : null,
    filtros: { meio: "impressão", colunas: colunas.join(",") },
    categorias: categoriasDasColunas(colunas),
  })
}
