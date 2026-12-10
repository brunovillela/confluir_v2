import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, CalendarClock, ChevronLeft, ChevronRight } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import {
  agendaDaSemana,
  somarDiasISO,
  type BlocoAgenda,
} from "@/lib/db/veiculos-agenda"
import { cn } from "@/lib/utils"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

export const metadata: Metadata = { title: "Agenda da frota — Confluir" }

const DIAS_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"]

function rotuloDia(iso: string): { semana: string; data: string } {
  const d = new Date(`${iso}T12:00:00Z`)
  return {
    semana: DIAS_SEMANA[d.getUTCDay()],
    data: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
  }
}

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

function primeiroNome(nome: string | null): string {
  return (nome ?? "sem condutor").split(/\s+/)[0]
}

function Bloco({ b, dia }: { b: BlocoAgenda; dia: string }) {
  const titulo = [
    b.tipo === "uso" ? (b.aberto ? "Na rua" : "Uso") : "Reservado",
    b.condutorNome ?? "sem condutor",
    b.de === b.ate ? br(b.de) : `${br(b.de)} a ${br(b.ate)}`,
    b.destino ? `destino: ${b.destino}` : null,
    b.atrasado ? "previsão de retorno vencida" : null,
  ]
    .filter(Boolean)
    .join(" · ")
  // Continua do dia anterior / segue no seguinte: a borda some do lado.
  const continuaAntes = b.de < dia
  const segueDepois = b.ate > dia
  return (
    <Link
      href={b.href}
      title={titulo}
      className={cn(
        "block truncate border px-1.5 py-0.5 text-2xs leading-tight",
        continuaAntes ? "rounded-l-none border-l-0" : "rounded-l",
        segueDepois ? "rounded-r-none border-r-0" : "rounded-r",
        b.tipo === "reserva" && "border-dashed border-primary/60 text-primary",
        b.tipo === "uso" && !b.atrasado && "border-primary bg-primary text-primary-foreground",
        b.atrasado && "border-destructive bg-destructive text-white"
      )}
    >
      {continuaAntes ? " " : primeiroNome(b.condutorNome)}
    </Link>
  )
}

/**
 * Agenda semanal da frota: um carro por linha, a semana (segunda a domingo)
 * nas colunas. Uso registrado na saída (cheio), reserva atendida (tracejada),
 * na rua com a previsão vencida (vermelho) e os pedidos que ainda esperam um
 * carro. Da recepção e da gestão da frota.
 */
export default async function AgendaFrotaPage({
  searchParams,
}: {
  searchParams: Promise<{ semana?: string }>
}) {
  await requirePermissao("veiculos_recepcao", ["veiculos_gestao"])
  const { semana } = await searchParams
  const agenda = await agendaDaSemana(semana)
  const { dias, hoje, linhas, semCarro, inicio, fim } = agenda

  const ocupadoNoDia = (l: (typeof linhas)[number], d: string) =>
    l.blocos.some((b) => b.de <= d && d <= b.ate)
  const livresHoje = dias.includes(hoje)
    ? linhas.filter((l) => !l.manutencao && !l.dedicadoA && !ocupadoNoDia(l, hoje)).length
    : null
  const atrasados = linhas.flatMap((l) => l.blocos).filter((b) => b.atrasado)
  const comChoque = linhas.filter((l) => l.choques.length > 0)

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
          <CabecalhoPagina titulo="Agenda da frota">
            Semana de {br(inicio)} a {br(fim)}/{fim.slice(0, 4)} — quem está com cada carro, quem
            reservou e o que ainda espera um carro.
          </CabecalhoPagina>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/painel/veiculos/agenda?semana=${somarDiasISO(inicio, -7)}`}>
                <ChevronLeft />
                Anterior
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/painel/veiculos/agenda">Esta semana</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={`/painel/veiculos/agenda?semana=${somarDiasISO(inicio, 7)}`}>
                Próxima
                <ChevronRight />
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/painel/veiculos/agendamentos">
                <CalendarClock />
                Agendamentos
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {!agenda.disponivel && (
        <Alert variant="warning">
          <AlertDescription>Os agendamentos ainda não estão configurados no banco.</AlertDescription>
        </Alert>
      )}

      {(atrasados.length > 0 || comChoque.length > 0) && (
        <Alert variant="destructive">
          <AlertDescription>
            <ul className="list-disc pl-4">
              {atrasados.length > 0 && (
                <li>
                  {atrasados.length === 1 ? "Um carro está" : `${atrasados.length} carros estão`} na rua
                  com a previsão de retorno vencida (em vermelho).
                </li>
              )}
              {comChoque.map((l) => (
                <li key={l.veiculoId}>
                  {l.rotulo}: dois compromissos no mesmo dia ({l.choques.map(br).join(", ")}) — confira a
                  reserva.
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2 text-xs">
        {livresHoje !== null && (
          <Badge variant={livresHoje > 0 ? "success" : "warning"}>
            {livresHoje} {livresHoje === 1 ? "carro livre" : "carros livres"} hoje
          </Badge>
        )}
        <span className="inline-flex items-center gap-1">
          <span className="bg-primary inline-block size-3 rounded-sm" /> em uso
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="border-primary/60 inline-block size-3 rounded-sm border border-dashed" /> reservado
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="bg-destructive inline-block size-3 rounded-sm" /> retorno atrasado
        </span>
      </div>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          {/* eslint-disable-next-line no-restricted-syntax -- grade de agenda veículo × dia (calendário, coluna fixa), não lista de dados */}
          <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
            <thead>
              <tr className="border-b">
                <th className="bg-card sticky left-0 z-10 w-28 p-2 text-left sm:w-44 text-xs font-medium">Veículo</th>
                {dias.map((d) => {
                  const r = rotuloDia(d)
                  return (
                    <th
                      key={d}
                      className={cn(
                        "p-2 text-center text-xs font-medium",
                        d === hoje && "bg-primary/10 text-primary"
                      )}
                    >
                      <span className="block capitalize">{r.semana}</span>
                      <span className="text-muted-foreground tabular-nums">{r.data}</span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {linhas.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-muted-foreground p-6 text-center">
                    Nenhum veículo ativo na frota.
                  </td>
                </tr>
              )}
              {linhas.map((l) => (
                <tr key={l.veiculoId} className="border-b last:border-b-0">
                  <td className="bg-card sticky left-0 z-10 p-2 align-top">
                    <Link href={`/painel/veiculos/${l.veiculoId}`} className="block truncate text-xs font-medium hover:underline">
                      {l.rotulo}
                    </Link>
                    {l.manutencao && (
                      <Badge variant="warning" className="mt-1 text-2xs">
                        em manutenção
                      </Badge>
                    )}
                    {l.dedicadoA && (
                      <span className="text-muted-foreground mt-0.5 block truncate text-2xs" title={`Uso dedicado: ${l.dedicadoA}`}>
                        dedicado: {primeiroNome(l.dedicadoA)}
                      </span>
                    )}
                  </td>
                  {dias.map((d) => {
                    const doDia = l.blocos.filter((b) => b.de <= d && d <= b.ate)
                    return (
                      <td
                        key={d}
                        className={cn(
                          "h-12 px-0 py-1 align-top",
                          d === hoje && "bg-primary/5",
                          l.choques.includes(d) && "bg-destructive/10"
                        )}
                      >
                        <div className="grid gap-0.5">
                          {doDia.map((b) => (
                            <Bloco key={`${b.tipo}-${b.id}`} b={b} dia={d} />
                          ))}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Pedidos esperando um carro</CardTitle>
          <CardDescription>
            Solicitações desta semana ainda sem veículo — atenda em Agendamentos, escolhendo um carro livre
            nos dias do pedido.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {semCarro.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhum pedido esperando nesta semana.</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {semCarro.map((p) => {
                const livres = linhas.filter(
                  (l) =>
                    !l.manutencao &&
                    !l.dedicadoA &&
                    !l.blocos.some((b) => b.de <= p.ate && p.de <= b.ate)
                ).length
                return (
                  <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b pb-2 last:border-b-0">
                    <span>
                      <strong>{p.condutorNome ?? "Sem condutor"}</strong>
                      {p.destino ? ` · ${p.destino}` : ""}
                      <span className="text-muted-foreground">
                        {" "}
                        · {p.de === p.ate ? br(p.de) : `${br(p.de)} a ${br(p.ate)}`}
                      </span>
                    </span>
                    <Badge variant={livres > 0 ? "secondary" : "destructive"}>
                      {livres === 0 ? "nenhum carro livre" : `${livres} livre${livres === 1 ? "" : "s"} nesses dias`}
                    </Badge>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  )
}
