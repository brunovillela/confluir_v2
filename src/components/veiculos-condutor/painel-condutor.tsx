import Link from "next/link"

import { TileIndicador } from "@/components/graficos/tile"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { IndicadoresCondutor } from "@/lib/db/veiculos-condutor"
import { formatarData, formatarMoeda } from "@/lib/formato"

import { ABAS, lerAba, type Aba, type Params } from "./filtros"
import {
  ListaAbastecimentos,
  ListaChecklists,
  ListaInfracoes,
  ListaMovimentacoes,
  ListaReservas,
  type ContextoCondutor,
} from "./listas"

const n = (v: number) => v.toLocaleString("pt-BR")

/**
 * Indicadores, veículos mais usados e as listas em abas de um condutor. Usado
 * pela gestão (Veículos › Condutores) e pela própria pessoa (Meu perfil ›
 * Meus veículos), que muda só a rota, os links e o tom dos textos.
 */
export function PainelCondutor({
  usuarioId,
  base,
  ind,
  params,
  links,
  proprio,
}: {
  usuarioId: string
  base: string
  ind: IndicadoresCondutor
  params: Params
  links: ContextoCondutor["links"]
  proprio?: boolean
}) {
  const aba: Aba = lerAba(params.aba)
  const ctx: ContextoCondutor = {
    usuarioId,
    base,
    aba,
    params,
    veiculos: ind.veiculos,
    combustiveis: ind.combustiveis,
    links,
    proprio,
  }
  const contagem: Record<Aba, number> = {
    movimentacoes: ind.usos,
    reservas: ind.reservas,
    abastecimentos: ind.abastecimentos,
    infracoes: ind.infracoes,
    checklists: ind.checklists,
  }
  // Checklist é tarefa de quem inspeciona a frota: no perfil, a aba só
  // aparece para quem já fez algum.
  const abas = ABAS.filter((a) => !proprio || a.chave !== "checklists" || ind.checklists > 0 || aba === "checklists")
  const pctAtraso = ind.devolucoesComPrevisao ? Math.round((ind.devolucoesAtrasadas / ind.devolucoesComPrevisao) * 100) : null

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <TileIndicador
          rotulo="Usos de veículo"
          valor={n(ind.usos)}
          nota={ind.ultimoUsoEm ? `último em ${formatarData(ind.ultimoUsoEm)}` : "nenhum uso registrado"}
        />
        <TileIndicador
          rotulo="Km rodados"
          valor={n(ind.kmTotal)}
          nota={`${n(ind.km12Meses)} km nos últimos 12 meses${ind.mediaKmPorUso !== null ? ` · média ${n(ind.mediaKmPorUso)} km/uso` : ""}`}
        />
        <TileIndicador rotulo="Dias com veículo" valor={n(ind.diasComVeiculo)} nota="soma dos dias fora da garagem" />
        <TileIndicador
          rotulo="Devoluções atrasadas"
          valor={n(ind.devolucoesAtrasadas)}
          nota={
            ind.devolucoesComPrevisao
              ? `${pctAtraso}% das ${n(ind.devolucoesComPrevisao)} com previsão de retorno`
              : "nenhuma devolução com previsão"
          }
          tom={ind.devolucoesAtrasadas > 0 ? "atencao" : "normal"}
        />
        <TileIndicador
          rotulo="Km fora do normal"
          valor={n(ind.kmAnormal)}
          nota="devoluções confirmadas pela recepção"
          tom={ind.kmAnormal > 0 ? "atencao" : "normal"}
        />
        <TileIndicador
          rotulo="Abastecimentos"
          valor={n(ind.abastecimentos)}
          nota={`${formatarMoeda(ind.valorAbastecido)} · ${ind.litros.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} L · ${formatarMoeda(ind.valorAbastecido12Meses)} em 12 meses`}
        />
        <TileIndicador
          rotulo="Infrações"
          valor={n(ind.infracoes)}
          nota={`${formatarMoeda(ind.valorInfracoes)}${ind.cobrancasPendentes ? ` · ${ind.cobrancasPendentes} cobrança(s) pendente(s)` : ""}${ind.infracoesSindicais ? ` · ${ind.infracoesSindicais} em atividade sindical` : ""}`}
          tom={ind.cobrancasPendentes > 0 ? "atencao" : "normal"}
        />
        <TileIndicador
          rotulo="Reservas"
          valor={n(ind.reservas)}
          nota={`${n(ind.reservasNegadas)} negada(s) · ${n(ind.reservasCanceladas)} cancelada(s)`}
        />
      </div>

      {ind.veiculos.some((v) => v.usos > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Veículos mais usados</CardTitle>
            <CardDescription>Por número de usos; km e dias somados em cada veículo.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ind.veiculos
                .filter((v) => v.usos > 0)
                .slice(0, 6)
                .map((v) => (
                  <li key={v.id} className="grid gap-0.5 rounded-lg border px-3 py-2 text-sm">
                    <Link href={`${base}?aba=movimentacoes&veiculo=${v.id}`} className="text-primary truncate hover:underline">
                      {v.rotulo}
                    </Link>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {n(v.usos)} uso(s) · {n(v.km)} km · {n(v.dias)} d
                    </span>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3">
        <nav className="flex flex-wrap gap-1.5 border-b pb-2" aria-label={proprio ? "Meus registros de veículos" : "Listas do condutor"}>
          {abas.map((a) => (
            <Button key={a.chave} variant={aba === a.chave ? "default" : "ghost"} size="sm" asChild>
              <Link scroll={false} href={`${base}?aba=${a.chave}`} aria-current={aba === a.chave ? "page" : undefined}>
                {a.rotulo}
                <span className="tabular-nums opacity-70">{n(contagem[a.chave])}</span>
              </Link>
            </Button>
          ))}
        </nav>
        {aba === "movimentacoes" && <ListaMovimentacoes ctx={ctx} />}
        {aba === "reservas" && <ListaReservas ctx={ctx} />}
        {aba === "abastecimentos" && <ListaAbastecimentos ctx={ctx} />}
        {aba === "infracoes" && <ListaInfracoes ctx={ctx} />}
        {aba === "checklists" && <ListaChecklists ctx={ctx} />}
      </div>
    </>
  )
}
