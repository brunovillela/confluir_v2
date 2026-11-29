import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { custosDaFrota } from "@/lib/db/veiculos-custos"
import { formatarData, formatarMoeda } from "@/lib/formato"

export const metadata: Metadata = { title: "Custos da frota — Confluir" }

const PERIODOS = [3, 6, 12] as const

const km = (v: number) => `${Math.round(v).toLocaleString("pt-BR")} km`
const porKm = (v: number | null) =>
  v === null ? "—" : `${v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 })}/km`

/**
 * Custo por km de cada carro: combustível, manutenção e a parte dele na
 * locação, divididos pelo km rodado no período. Ajuda a comparar carros e a
 * decidir entre manter o carro próprio e alugar. Da gestão da frota.
 */
export default async function CustosFrotaPage({
  searchParams,
}: {
  searchParams: Promise<{ meses?: string }>
}) {
  await requirePermissao("veiculos_gestao")
  const { meses: mesesBruto } = await searchParams
  const meses = PERIODOS.includes(Number(mesesBruto) as (typeof PERIODOS)[number]) ? Number(mesesBruto) : 12
  const { de, ate, carros, totais } = await custosDaFrota(meses)
  const proprios = carros.filter((c) => c.origem === "proprio" && c.porKm !== null)
  const locados = carros.filter((c) => c.origem === "locacao" && c.porKm !== null)
  const media = (l: typeof carros) => {
    const kmT = l.reduce((t, c) => t + c.km, 0)
    return kmT > 0 ? Math.round((l.reduce((t, c) => t + c.total, 0) / kmT) * 100) / 100 : null
  }

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/painel/veiculos">
            <ArrowLeft />
            Veículos
          </Link>
        </Button>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Custos da frota</h1>
            <p className="text-muted-foreground mt-1 text-xs">
              De {formatarData(de)} a {formatarData(ate)} — combustível, manutenção e locação de cada carro,
              e quanto custa cada km rodado.
            </p>
          </div>
          <div className="flex gap-2">
            {PERIODOS.map((p) => (
              <Button key={p} asChild size="sm" variant={p === meses ? "default" : "outline"}>
                <Link href={`/painel/veiculos/custos?meses=${p}`}>{p} meses</Link>
              </Button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="grid gap-1">
            <p className="text-muted-foreground text-xs">Frota toda</p>
            <p className="text-2xl font-semibold tabular-nums">{porKm(totais.porKm)}</p>
            <p className="text-muted-foreground text-xs tabular-nums">
              {formatarMoeda(totais.total)} em {km(totais.km)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="grid gap-1">
            <p className="text-muted-foreground text-xs">Carros próprios</p>
            <p className="text-2xl font-semibold tabular-nums">{porKm(media(proprios))}</p>
            <p className="text-muted-foreground text-xs">combustível e manutenção</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="grid gap-1">
            <p className="text-muted-foreground text-xs">Carros de locação</p>
            <p className="text-2xl font-semibold tabular-nums">{porKm(media(locados))}</p>
            <p className="text-muted-foreground text-xs">com a mensalidade</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Veículo</TableHead>
                <TableHead className="text-right">Km rodado</TableHead>
                <TableHead className="text-right">Combustível</TableHead>
                <TableHead className="text-right">Manutenção</TableHead>
                <TableHead className="text-right">Locação</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Custo por km</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {carros.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground py-6 text-center">
                    Nenhum veículo ativo.
                  </TableCell>
                </TableRow>
              )}
              {carros.map((c) => (
                <TableRow key={c.veiculoId}>
                  <TableCell>
                    <Link href={`/painel/veiculos/${c.veiculoId}`} className="font-medium hover:underline">
                      {c.rotulo}
                    </Link>
                    {c.origem === "locacao" && (
                      <Badge variant="outline" className="ml-2 text-[10px]">
                        locação
                      </Badge>
                    )}
                    {c.km > 0 && c.litros > 0 && (
                      <span className="text-muted-foreground block text-xs tabular-nums">
                        {(c.km / c.litros).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km/l no período
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{c.km > 0 ? km(c.km) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatarMoeda(c.combustivel)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatarMoeda(c.manutencao)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {c.origem === "locacao" ? formatarMoeda(c.locacao) : "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatarMoeda(c.total)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {c.porKm === null ? (
                      <span className="text-muted-foreground text-xs font-normal">sem km no período</span>
                    ) : (
                      porKm(c.porKm)
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            {carros.length > 0 && (
              <TableFooter>
                <TableRow>
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right tabular-nums">{km(totais.km)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatarMoeda(totais.combustivel)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatarMoeda(totais.manutencao)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatarMoeda(totais.locacao)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatarMoeda(totais.total)}</TableCell>
                  <TableCell className="text-right tabular-nums">{porKm(totais.porKm)}</TableCell>
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-xs">
        Como é calculado: o <strong>km rodado</strong> soma os avanços do hodômetro entre as leituras do
        período (saídas e devoluções, abastecimentos, checklists e manutenções); leitura digitada errada
        fica fora da sequência e não conta — o trecho antes da primeira leitura do período fica de fora. <strong>Combustível</strong> e <strong>manutenção</strong> são os lançamentos do período. A{" "}
        <strong>locação</strong> é a parte das cobranças de locação do contrato que cai no período, pelos
        dias, dividida entre os carros que estão no contrato agora; TAG, multas e taxas não entram. Seguro,
        IPVA e depreciação do carro próprio não estão no cálculo.
      </p>
    </>
  )
}
