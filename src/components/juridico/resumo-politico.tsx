import Link from "next/link"

import { EstadoVazio } from "@/components/estado-vazio"
import { rotuloMes } from "@/components/graficos/base"
import { GraficoColunas } from "@/components/graficos/colunas"
import { GRADE_INDICADORES, TileIndicador } from "@/components/graficos/tile"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { rotuloIrregularidade } from "@/lib/juridico-homologacao"
import { somarMeses, type Contagem, type Painel } from "@/lib/juridico-painel"

const n = (v: number) => v.toLocaleString("pt-BR")
const pct = (parte: number, total: number) =>
  total ? `${((parte / total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% das rescisões` : undefined

function Barras({ itens, rotulo, vazio }: { itens: Contagem[]; rotulo: (chave: string) => string; vazio: string }) {
  if (itens.length === 0) return <EstadoVazio>{vazio}</EstadoVazio>
  const maior = Math.max(...itens.map((i) => i.total))
  return (
    <ul className="grid gap-2">
      {itens.map((i) => (
        <li key={i.chave} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0">{rotulo(i.chave)}</span>
            <span className="text-muted-foreground tabular-nums">{n(i.total)}</span>
          </div>
          <div className="bg-muted h-1.5 overflow-hidden rounded-full" role="presentation">
            <div className="bg-primary h-full rounded-full" style={{ width: `${(i.total / maior) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Período sem homologação: diz de quando é a última e leva aos 12 meses até ela. */
export function AvisoSemHomologacao({ ultima, href }: { ultima: string | null; href: (periodo: { de: string; ate: string }) => string }) {
  if (!ultima) return null
  const ate = ultima.slice(0, 7)
  return (
    <Alert variant="warning">
      <AlertDescription>
        <p>
          Nenhuma homologação neste período. A rescisão mais recente registrada é de {formatarData(ultima)}.{" "}
          <Link className="font-medium underline" href={href({ de: somarMeses(ate, -11), ate })}>
            Ver os 12 meses até {rotuloMes(`${ate}-01`)}
          </Link>
        </p>
      </AlertDescription>
    </Alert>
  )
}

/**
 * O resumo jurídico de um período: o mesmo no painel político e na aba do
 * empregador. `linkEncaminhamentos` só vem para quem abre o Jurídico.
 */
export function ResumoPolitico({ painel, linkEncaminhamentos = false }: { painel: Painel; linkEncaminhamentos?: boolean }) {
  const t = painel.total
  return (
    <div className="grid gap-4">
      <div className={GRADE_INDICADORES}>
        <TileIndicador
          rotulo="Rescisões"
          valor={t.rescisoes}
          nota={t.semDemissao > 0 ? `${n(t.semDemissao)} pela data da homologação` : undefined}
        />
        <TileIndicador rotulo="Sem justa causa" valor={t.semJustaCausa} nota={pct(t.semJustaCausa, t.rescisoes)} />
        <TileIndicador rotulo="A pedido do empregado" valor={t.aPedido} nota={pct(t.aPedido, t.rescisoes)} />
        <TileIndicador
          rotulo="Com irregularidade"
          valor={t.comIrregularidade}
          nota={t.irregularidadesAbertas > 0 ? `${n(t.irregularidadesAbertas)} em aberto` : pct(t.comIrregularidade, t.rescisoes)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Rescisões por mês</CardTitle>
            <CardDescription>Pela data da demissão; sem ela, pela data da homologação</CardDescription>
          </CardHeader>
          <CardContent>
            {t.rescisoes === 0 ? (
              <EstadoVazio>Nenhuma homologação neste período.</EstadoVazio>
            ) : (
              <GraficoColunas
                titulo="Rescisões por mês e motivo"
                categorias={painel.meses.map((m) => rotuloMes(m.mes))}
                empilhado
                series={[
                  { nome: "Sem justa causa", valores: painel.meses.map((m) => m.semJustaCausa) },
                  { nome: "A pedido", valores: painel.meses.map((m) => m.aPedido) },
                  { nome: "Outros motivos", valores: painel.meses.map((m) => m.outros), outros: true },
                ]}
              />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Filiados que saíram da empresa</CardTitle>
            <CardDescription>
              {t.saidas === 1 ? "1 saída registrada" : `${n(t.saidas)} saídas registradas`} nas fichas, por qualquer motivo. Pode repetir quem
              teve homologação
            </CardDescription>
          </CardHeader>
          <CardContent>
            {t.saidas === 0 ? (
              <EstadoVazio>Nenhuma saída registrada neste período.</EstadoVazio>
            ) : (
              <GraficoColunas
                titulo="Filiados com saída da empresa registrada, por mês"
                categorias={painel.meses.map((m) => rotuloMes(m.mes))}
                series={[{ nome: "Saídas", valores: painel.meses.map((m) => m.saidas) }]}
              />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Irregularidades nas rescisões</CardTitle>
            <CardDescription>
              Faltou pagar {formatarMoeda(t.faltouPagar)} · recuperado {formatarMoeda(t.recuperado)}
              {t.comPrazo > 0 && ` · fora do prazo: ${n(t.foraDoPrazo)} de ${n(t.comPrazo)} com data informada`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Barras
              itens={painel.porIrregularidade}
              rotulo={(c) => rotuloIrregularidade(c) ?? c}
              vazio="Nenhuma irregularidade registrada neste período."
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Encaminhamentos a escritórios</CardTitle>
            <CardDescription>
              {t.encaminhamentos === 1 ? "1 pessoa encaminhada ou em preparo" : `${n(t.encaminhamentos)} encaminhados ou em preparo`}, por área
              {linkEncaminhamentos && (
                <>
                  {" · "}
                  <Link href="/painel/juridico/encaminhamentos" className="underline">
                    abrir a lista
                  </Link>
                </>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Barras itens={painel.porArea} rotulo={(c) => c || "Área não informada"} vazio="Nenhum encaminhamento neste período." />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Processos</CardTitle>
          <CardDescription>A situação de hoje. Só o valor obtido segue o período escolhido</CardDescription>
        </CardHeader>
        <CardContent>
          <div className={GRADE_INDICADORES}>
            <TileIndicador moldura="caixa" rotulo="Processos" valor={t.processos} nota={`${n(t.processosAbertos)} em andamento`} />
            <TileIndicador moldura="caixa" rotulo="Coletivos" valor={t.coletivos} />
            <TileIndicador moldura="caixa" rotulo="Trabalhadores alcançados" valor={t.alcancados} nota="pelos processos coletivos" />
            <TileIndicador
              moldura="caixa"
              rotulo="Valor obtido no período"
              valor={formatarMoeda(t.valorObtido)}
              nota={t.valorSemData > 0 ? `${n(t.valorSemData)} sem data do resultado, fora da soma` : undefined}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
