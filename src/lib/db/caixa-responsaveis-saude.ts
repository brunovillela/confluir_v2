import "server-only"

import { AREAS_CAIXA, alvoArea, alvoFila, NOMES_FILAS, type AreaCaixa } from "@/lib/caixa-filas"
import { usuariosComPermissao } from "@/lib/db/avisos"
import { responsaveisComNomes } from "@/lib/db/caixa-responsaveis"
import { podeAcessar } from "@/lib/permissoes"

/**
 * Gestão → Quem cuida de quê e a Saúde do sistema: cada área com quem pode ser
 * nomeado (quem tem acesso), os nomeados e os que perderam o acesso. Arquivo
 * à parte porque avisos.ts já importa caixa-responsaveis.ts (evita o ciclo).
 * Resolve as permissões de todo o quadro: só para estas telas, nunca para a
 * Caixa de cada um.
 */

export type PessoaOpcao = { id: string; nome: string }

export type SituacaoArea = {
  area: AreaCaixa
  pessoas: PessoaOpcao[]
  daArea: string[]
  filas: { chave: string; nome: string; responsaveis: string[] }[]
  /** Nomeados (na área ou numa fila) que já não têm acesso ou foram desligados. */
  semAcesso: PessoaOpcao[]
}

export async function situacaoDosResponsaveis(): Promise<{ disponivel: boolean; areas: SituacaoArea[] }> {
  const [todos, { disponivel, porAlvo }] = await Promise.all([usuariosComPermissao(null), responsaveisComNomes()])
  const areas = AREAS_CAIXA.map((area) => {
    const [chave, ...alternativas] = area.acesso
    const pessoas = todos
      .filter((u) => podeAcessar(u.permissoes, chave ?? null, alternativas))
      .map((u) => ({ id: u.id, nome: u.nome ?? "Sem nome" }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    const nomeados = [
      ...(porAlvo.get(alvoArea(area.id)) ?? []),
      ...area.filas.flatMap((f) => porAlvo.get(alvoFila(f)) ?? []),
    ]
    const semAcesso = new Map<string, PessoaOpcao>()
    for (const p of nomeados) if (!pessoas.some((o) => o.id === p.id)) semAcesso.set(p.id, { id: p.id, nome: p.nome })
    return {
      area,
      pessoas,
      daArea: (porAlvo.get(alvoArea(area.id)) ?? []).map((p) => p.id),
      filas: area.filas.map((f) => ({
        chave: f,
        nome: NOMES_FILAS[f] ?? f,
        responsaveis: (porAlvo.get(alvoFila(f)) ?? []).map((p) => p.id),
      })),
      semAcesso: [...semAcesso.values()],
    }
  })
  return { disponivel, areas }
}

/** Sem responsável: nem na área nem em nenhuma das filas. */
export function areaSemResponsavel(a: SituacaoArea): boolean {
  return !a.daArea.length && a.filas.every((f) => !f.responsaveis.length)
}
