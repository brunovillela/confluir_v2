import type { Metadata } from "next"
import { BarChart3, MessagesSquare, NotebookPen } from "lucide-react"

import { AbasVisao } from "@/components/abas-visao"
import { ENTRADA_ATENDIMENTOS } from "@/lib/atendimento-constantes"
import { relatorioPorAtendente } from "@/lib/atendimentos-relatorio"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { atendimentosRegistrados, respostasNoPortal } from "@/lib/db/filiacao-atendimentos"
import { alcanceDosAtendimentos } from "@/lib/db/portal-atendimentos"
import { podeAcessar } from "@/lib/permissoes"

import { AbaAtendentes } from "./aba-atendentes"
import { AbaPortal } from "./aba-portal"
import { AbaRegistrados } from "./aba-registrados"
import { BASE, lerFiltros } from "./filtros"

export const metadata: Metadata = { title: "Atendimentos — Confluir" }

/** Quem lê os prontuários (as mesmas permissões da tela Prontuários). */
const LEITURA_PRONTUARIO = ["filiacao_filiados", ["filiacao_gestao", "filiacao_receitas"]] as const

/**
 * Atendimentos aos filiados, em três abas:
 *  - Atendimentos: os registrados no prontuário (tipo Atendimento ou
 *    Autoatendimento), com filtros e ordenação;
 *  - Por atendente: quantos cada pessoa fez, a média por semana e o quadro
 *    semana a semana;
 *  - Solicitações do portal: as abertas pelos filiados no portal.
 * As duas primeiras pedem leitura de prontuário; a equipe de saúde, que entra
 * só pelos pedidos de saúde do portal, continua vendo só a última.
 */
export default async function AtendimentosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const sessao = await requirePermissao(ENTRADA_ATENDIMENTOS[0], [...ENTRADA_ATENDIMENTOS[1], ...LEITURA_PRONTUARIO[1]])
  const p = await searchParams
  const veProntuario = podeAcessar(sessao.permissoes, LEITURA_PRONTUARIO[0], [...LEITURA_PRONTUARIO[1]])
  const alcance = alcanceDosAtendimentos(sessao.permissoes)
  const vePortal = alcance.geral || alcance.saude

  // Os links antigos (pendências, Saúde) chegam com ?situacao= ou ?assunto=: vão ao portal.
  const pedida = p.aba ?? (p.situacao || p.assunto ? "portal" : undefined)
  const aba =
    !veProntuario || (pedida === "portal" && vePortal)
      ? "portal"
      : pedida === "atendentes"
        ? "atendentes"
        : "registrados"

  const abas = [
    ...(veProntuario
      ? [
          { id: "registrados", rotulo: "Atendimentos", href: `${BASE}?aba=registrados`, icone: NotebookPen },
          { id: "atendentes", rotulo: "Por atendente", href: `${BASE}?aba=atendentes`, icone: BarChart3 },
        ]
      : []),
    ...(vePortal ? [{ id: "portal", rotulo: "Solicitações do portal", href: `${BASE}?aba=portal`, icone: MessagesSquare }] : []),
  ]

  let conteudo: React.ReactNode
  if (aba === "portal") {
    conteudo = <AbaPortal permissoes={sessao.permissoes} p={p} />
  } else {
    const { disponivel, itens } = await atendimentosRegistrados()
    const hoje = hojeSP()
    const primeiroDia = itens.reduce<string | null>((m, a) => (!m || a.dia < m ? a.dia : m), null)
    const f = lerFiltros(aba, p, hoje, primeiroDia)
    if (aba === "registrados") {
      const nomes = new Map<string, string>()
      for (const a of itens) if (a.autorId) nomes.set(a.autorId, a.autor ?? "(usuário sem nome)")
      const atendentes = [...nomes].map(([chave, nome]) => ({ chave, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
      conteudo = <AbaRegistrados f={f} itens={itens} disponivel={disponivel} atendentes={atendentes} p={p} />
    } else {
      const doTipo = f.categoria ? itens.filter((a) => a.categoria === f.categoria) : itens
      const respostas = alcance.geral || alcance.saude ? await respostasNoPortal(sessao.permissoes, f.de, f.ate) : []
      const rel = relatorioPorAtendente(
        doTipo.map((a) => ({ dia: a.dia, categoria: a.categoria, atendenteId: a.autorId, atendenteNome: a.autor, filiadoId: a.filiadoId })),
        // Respostas no portal não têm tipo: com o filtro de tipo, ficam de fora.
        f.categoria ? [] : respostas,
        f.de,
        f.ate
      )
      conteudo = <AbaAtendentes f={f} rel={rel} verPortal={vePortal && !f.categoria} />
    }
  }

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Atendimentos</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Os atendimentos aos filiados registrados no prontuário, o acompanhamento por atendente e as solicitações abertas no portal.
        </p>
      </div>
      {abas.length > 1 && <AbasVisao abas={abas} atual={aba} />}
      {conteudo}
    </>
  )
}
