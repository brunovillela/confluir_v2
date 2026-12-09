"use server"

import { revalidatePath } from "next/cache"

import { getSessaoPainel, requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { excluirFiltro, salvarFiltro } from "@/lib/db/filtros-salvos"
import { registrarExportacao } from "@/lib/exportacoes"
import { podeAcessar } from "@/lib/permissoes"
import { categoriasDasColunas, colunasDoPedido } from "@/lib/pessoal-relatorio"

const CAMINHO = "/painel/pessoal/funcionarios/relatorio"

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

/** Modelos salvos do relatório: só a gestão do Pessoal (quem vê o relatório). */
export async function salvarModeloAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const { erro } = await salvarFiltro(String(sessao.usuario.id), {
    pagina: "funcionarios_relatorio",
    nome: String(formData.get("nome") ?? ""),
    consulta: String(formData.get("consulta") ?? ""),
    compartilhado: formData.get("compartilhado") === "1",
  })
  if (erro) return { erro: erro.replace("filtros nesta página", "modelos salvos").replace("o filtro", "o modelo") }
  revalidatePath(CAMINHO)
  return { ok: "Modelo salvo." }
}

export async function excluirModeloAction(id: string): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const { erro } = await excluirFiltro(String(sessao.usuario.id), id)
  if (erro) return { erro: erro.replace("o filtro", "o modelo") }
  revalidatePath(CAMINHO)
  return { ok: "Modelo apagado." }
}
