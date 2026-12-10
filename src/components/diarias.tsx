import { GRADE_INDICADORES, TileIndicador } from "@/components/graficos/tile"
import { Badge } from "@/components/ui/badge"
import type { SituacaoDiaria } from "@/lib/db/diarias"
import { formatarMoeda } from "@/lib/formato"

/** Badge de situação da solicitação de diária (gestão e funcionário). */
export function SituacaoDiariaBadge({
  situacao,
}: {
  situacao: SituacaoDiaria
}) {
  if (situacao === "aprovada") {
    return (
      <Badge variant="success">
        Aprovada
      </Badge>
    )
  }
  if (situacao === "aguardando") {
    return (
      <Badge variant="warning">
        Aguardando
      </Badge>
    )
  }
  if (situacao === "reprovada") {
    return (
      <Badge
        variant="error"
       
      >
        Reprovada
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      Cancelada
    </Badge>
  )
}

/**
 * Grandes números das diárias — os mesmos nas duas portas (Pessoal e
 * Diretoria). "No ano" é o ano corrente pela data de início da atividade
 * (ou, sem ela, pela data da solicitação).
 */
export function GrandesNumerosDiarias({
  solicitacoes,
  aoLado,
}: {
  solicitacoes: {
    situacao: SituacaoDiaria
    valor_total: number | null
    valorDespesas: number
    data_inicio: string | null
    created_at: string | null
  }[]
  /** Conteúdo extra na faixa (ex.: gasto por departamento). */
  aoLado?: React.ReactNode
}) {
  const ano = new Date().getFullYear()
  const doAno = solicitacoes.filter((s) => {
    const referencia = s.data_inicio ?? s.created_at
    return referencia ? Number(referencia.slice(0, 4)) === ano : false
  })
  const aguardando = solicitacoes.filter((s) => s.situacao === "aguardando")
  const aprovadasAno = doAno.filter((s) => s.situacao === "aprovada")
  const soma = (lista: typeof solicitacoes, comDespesas: boolean) =>
    lista.reduce(
      (t, s) => t + (s.valor_total ?? 0) + (comDespesas ? s.valorDespesas : 0),
      0
    )

  return (
    <div className={GRADE_INDICADORES}>
      <TileIndicador
        rotulo="Aguardando avaliação"
        valor={aguardando.length.toLocaleString("pt-BR")}
        nota={formatarMoeda(soma(aguardando, true))}
      />
      <TileIndicador
        rotulo={`Aprovadas em ${ano}`}
        valor={aprovadasAno.length.toLocaleString("pt-BR")}
        nota={`de ${doAno.length.toLocaleString("pt-BR")} solicitada(s)`}
      />
      <TileIndicador
        rotulo={`Diárias aprovadas em ${ano}`}
        valor={formatarMoeda(soma(aprovadasAno, false))}
        nota="sem as despesas extras"
      />
      <TileIndicador
        rotulo={`Despesas extras em ${ano}`}
        valor={formatarMoeda(
          aprovadasAno.reduce((t, s) => t + s.valorDespesas, 0)
        )}
        nota="hospedagem, alimentação, passagem"
      />
      {aoLado}
    </div>
  )
}
