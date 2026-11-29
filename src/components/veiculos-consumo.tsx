import { Badge } from "@/components/ui/badge"
import type { ConsumoDoAbastecimento } from "@/lib/veiculos-consumo"

const kml = (v: number) => `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km/l`

/**
 * km/l do abastecimento, com o selo quando foge do padrão do carro. Sem
 * consumo (primeiro do carro, completa a poucos km, hodômetro errado): "—".
 */
export function ConsumoAbastecimento({ consumo }: { consumo: ConsumoDoAbastecimento | undefined }) {
  if (!consumo) return <span className="text-muted-foreground">—</span>
  const explica = `${consumo.kmDesde.toLocaleString("pt-BR")} km desde o abastecimento anterior${
    consumo.padrao !== null ? `; o normal deste carro é ${kml(consumo.padrao)}` : ""
  }`
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1" title={explica}>
      <span className="tabular-nums">{kml(consumo.kmL)}</span>
      {consumo.situacao === "alto" && (
        <Badge variant="destructive" className="text-[10px]">
          consumo alto
        </Badge>
      )}
      {consumo.situacao === "rendeu_demais" && (
        <Badge variant="warning" className="text-[10px]">
          rendeu demais
        </Badge>
      )}
    </span>
  )
}
