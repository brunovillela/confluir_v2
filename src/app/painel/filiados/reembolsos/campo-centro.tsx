"use client"

import { useState } from "react"

import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"

/** Centro para o formulário; `usavel: false` só aparece se já estiver gravado. */
export type OpcaoCentroReembolso = { id: string; nome: string; usavel: boolean }

export type CentrosReembolso = {
  centros: OpcaoCentroReembolso[]
  /** Centro sugerido por tipo (Configuração). */
  sugestoes: Record<string, string>
  /** Sugestão dos tipos sem centro próprio. */
  padrao: string | null
}

/**
 * Centro de custo do reembolso (03/12/2026). Com projeto que tem centro, o do
 * projeto, travado — o servidor usa esse de qualquer jeito. Sem projeto, a
 * escolha é obrigatória: vem marcado o centro sugerido para o tipo (da
 * Configuração) e acompanha a troca de tipo até alguém escolher à mão.
 * `travado`: ordem paga — a troca do centro é do Financeiro.
 */
export function CampoCentroReembolso({
  dados,
  centroDoProjeto,
  tipo,
  inicial,
  travado = false,
}: {
  dados: CentrosReembolso
  /** O centro do projeto escolhido (null = sem projeto, ou projeto sem centro). */
  centroDoProjeto: string | null
  tipo: string
  /** O centro que a ordem já tem (edição). */
  inicial?: string | null
  travado?: boolean
}) {
  const sugestao = (t: string) => dados.sugestoes[t] ?? dados.padrao ?? ""
  const [escolhido, setEscolhido] = useState<string | null>(inicial ?? null)
  const valor = escolhido ?? sugestao(tipo)
  const nome = (id: string) => dados.centros.find((c) => c.id === id)?.nome ?? "(centro excluído)"

  if (centroDoProjeto) {
    return (
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor="centro_custo_id">Centro de custo</Label>
        <SelectNativo id="centro_custo_id" value={centroDoProjeto} disabled aria-label="Centro de custo (do projeto)">
          <option value={centroDoProjeto}>{nome(centroDoProjeto)}</option>
        </SelectNativo>
        <p className="text-muted-foreground text-xs">O do projeto: o gasto é apurado no centro dele.</p>
      </div>
    )
  }

  // Usáveis, mais o que já está gravado (mesmo que tenha deixado de ser usável).
  const opcoes = dados.centros.filter((c) => c.usavel || c.id === inicial)
  return (
    <div className="grid gap-1.5 sm:col-span-2">
      <Label htmlFor="centro_custo_id">Centro de custo *</Label>
      <SelectNativo
        id="centro_custo_id"
        name={travado ? undefined : "centro_custo_id"}
        value={valor}
        onChange={(e) => setEscolhido(e.target.value)}
        required
        disabled={travado}
      >
        <option value="" disabled>
          Escolha o centro de custo
        </option>
        {opcoes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
            {c.usavel ? "" : " (não usável)"}
          </option>
        ))}
      </SelectNativo>
      {travado && valor && <input type="hidden" name="centro_custo_id" value={valor} />}
      <p className="text-muted-foreground text-xs">
        {travado
          ? "Ordem paga: a troca do centro é do Financeiro (reclassificação)."
          : escolhido == null && valor
            ? "Sugerido para o tipo (Configuração) — confira."
            : "Para onde vai a despesa no Financeiro."}
      </p>
    </div>
  )
}
