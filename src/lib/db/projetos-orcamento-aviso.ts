import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { avisar, usuariosComPermissao, type Destinatario } from "@/lib/db/avisos"
import { texto } from "@/lib/db/comum"
import { projetosAcimaDoOrcamento } from "@/lib/db/projetos"
import type { ContextoEmail } from "@/lib/email"
import { botaoEmail, escaparHtml, paragrafo, textoSuave } from "@/lib/email-layout"
import { mensagemErro } from "@/lib/erro-amigavel"
import { formatarMoeda } from "@/lib/formato"
import { comTenant } from "@/lib/tenant-contexto"

/**
 * PROJETO ACIMA DO ORÇAMENTO (03/12/2026), no tick diário das pendências.
 *
 * Projeto em andamento cujo gasto — pago, a pagar e comprometido, o mesmo do
 * cartão do orçamento na página do projeto — passou do orçamento avisa quem
 * tem Projetos — editar e o coordenador do departamento responsável pelo
 * projeto (quem é as duas coisas recebe uma vez).
 *
 * Uma vez por projeto e orçamento: a chave leva o valor do orçamento, então
 * aumentar o orçamento e estourar de novo gera um aviso novo; o gasto que
 * continua subindo, não. O texto não traz o gasto (ele muda todo dia e o sino
 * confere a repetição pelo texto); o valor vai no e-mail.
 */
export async function avisarProjetosAcimaDoOrcamento(
  client: SupabaseClient,
  tenantId: string,
  contexto: ContextoEmail
): Promise<{ acima: number; avisos: number; erros: string[] }> {
  const erros: string[] = []
  // gastosDosProjetos usa o cliente da entidade: roda como numa tela dela.
  const projetos = await comTenant({ tenantId, origem: contexto.origem }, () => projetosAcimaDoOrcamento())
  if (projetos.length === 0) return { acima: 0, avisos: 0, erros }

  const amb = { client, tenantId, contexto }
  const editores = await usuariosComPermissao("ferramentas_projetos_edicao", [], amb)
  const coordenadores = await coordenadoresDosDepartamentos(
    client,
    tenantId,
    projetos.map((p) => p.departamentoId).filter((d): d is string => !!d)
  )

  let avisos = 0
  for (const p of projetos) {
    const titulo = p.titulo ?? "(sem título)"
    const coord = p.departamentoId ? coordenadores.get(p.departamentoId) : undefined
    const excedente = Math.round((p.gasto - p.orcamento) * 100) / 100
    const link = `/painel/ferramentas/projetos/${p.id}`
    try {
      avisos += await avisar(
        [...editores, ...(coord ? [coord] : [])],
        {
          texto: `O projeto "${titulo}" passou do orçamento de ${formatarMoeda(p.orcamento)}. Veja as despesas do projeto no Confluir.`,
          link,
          evento: "projeto_orcamento",
          assunto: "Projeto acima do orçamento",
          html:
            paragrafo(`O projeto <strong>${escaparHtml(titulo)}</strong> passou do orçamento.`) +
            paragrafo(
              `Orçamento: ${formatarMoeda(p.orcamento)}<br>Gasto (pago, a pagar e comprometido): ${formatarMoeda(p.gasto)}<br>Acima do orçamento: <strong>${formatarMoeda(excedente)}</strong>`
            ) +
            (contexto.origem ? botaoEmail(`${contexto.origem}${link}`, "Ver o projeto") : "") +
            textoSuave("Você recebe este aviso porque escolheu recebê-lo por e-mail. Para mudar, abra Meu perfil → Avisos."),
          chaveEntrega: `projeto:${p.id}:acima:${p.orcamento}`,
        },
        amb
      )
    } catch (e) {
      erros.push(`${p.id}: ${e instanceof Error ? mensagemErro(e) : String(e)}`)
    }
  }
  return { acima: projetos.length, avisos, erros }
}

/** Coordenador de cada departamento (não legado), por id do departamento. */
async function coordenadoresDosDepartamentos(
  client: SupabaseClient,
  tenantId: string,
  deptoIds: string[]
): Promise<Map<string, Destinatario>> {
  const mapa = new Map<string, Destinatario>()
  const ids = [...new Set(deptoIds)]
  if (!ids.length) return mapa
  const { data: deps } = await client
    .from("empresa_departamentos")
    .select("id, coordenador_id, legado")
    .eq("emp_proprietaria_id", tenantId)
    .in("id", ids)
  const validos = (deps ?? []).filter((d) => d.legado !== true && texto(d.coordenador_id))
  const coordIds = [...new Set(validos.map((d) => String(d.coordenador_id)))]
  if (!coordIds.length) return mapa
  const { data: us } = await client
    .from("usuarios")
    .select("id, nome_completo, nome_guerra, email")
    .in("id", coordIds)
    .eq("emp_proprietaria_id", tenantId)
    .not("inativo", "is", true)
    .not("deletado", "is", true)
  const porId = new Map(
    (us ?? []).map((u) => [
      String(u.id),
      { id: String(u.id), nome: texto(u.nome_completo) ?? texto(u.nome_guerra), email: texto(u.email), permissoes: {} },
    ])
  )
  for (const d of validos) {
    const u = porId.get(String(d.coordenador_id))
    if (u) mapa.set(String(d.id), u)
  }
  return mapa
}
