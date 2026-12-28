import { AbasLink } from "@/components/pessoal/abas-link"

/**
 * As telas da área Demandas e tarefas, lado a lado (28/12/2026). Modelos e
 * pedidos é de quem tem Demandas; quem só tem Tarefas vê as duas primeiras.
 */
export function AbasDemandas({
  atual,
  editor,
  veAnomalias = false,
}: {
  atual: "demandas" | "tarefas" | "modelos"
  /** Tem a permissão Demandas. */
  editor: boolean
  veAnomalias?: boolean
}) {
  return (
    <AbasLink
      rotulo="Demandas e tarefas"
      abas={[
        { href: "/painel/ferramentas/demandas", rotulo: "Demandas", ativo: atual === "demandas" },
        { href: "/painel/ferramentas/tarefas", rotulo: "Tarefas", ativo: atual === "tarefas" },
        ...(editor
          ? [{ href: "/painel/ferramentas/demandas/modelos", rotulo: "Modelos e pedidos", ativo: atual === "modelos" }]
          : []),
      ]}
      atalhos={veAnomalias ? [{ href: "/painel/ferramentas/anomalias", rotulo: "Anomalias" }] : []}
    />
  )
}
