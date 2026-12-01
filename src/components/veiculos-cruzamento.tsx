"use client"

import Link from "next/link"
import { Tooltip as TooltipPrimitive } from "radix-ui"
import { Fuel, Route, TriangleAlert } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Ícones do cruzamento uso × abastecimento, com caixa flutuante ao passar o
 * mouse (ou focar pelo teclado). O cruzamento é por condutor e horário — o
 * veículo lançado no abastecimento pode estar errado, e a caixa diz quando
 * ele não bate.
 */

function Caixa({
  gatilho,
  children,
  largura = "w-80",
}: {
  gatilho: React.ReactNode
  children: React.ReactNode
  largura?: string
}) {
  return (
    <TooltipPrimitive.Provider delayDuration={150}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{gatilho}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side="left"
            align="center"
            sideOffset={6}
            collisionPadding={12}
            className={cn(
              "bg-popover text-popover-foreground z-(--z-dropdown) grid max-w-[calc(100vw-24px)] gap-2 rounded-md border p-3 text-xs shadow-md",
              largura
            )}
          >
            {children}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

const km = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("pt-BR")} km`)
const moeda = (n: number | null) =>
  n === null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
const litros = (n: number | null) =>
  n === null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} L`

export type AbastecimentoNoUso = {
  id: string
  /** Data e hora já formatadas (Brasília). */
  quando: string
  posto: string | null
  cidade: string | null
  combustivel: string | null
  litros: number | null
  valor: number | null
  hodometro: number | null
  /** Veículo lançado no abastecimento em relação ao do uso. */
  veiculo: { situacao: "este" | "outro" | "sem"; placa: string | null }
  /** O km do abastecimento cabe entre a saída e a volta? */
  kmConfere: boolean | null
}

/** Histórico de uso: abastecimentos do condutor durante a saída. */
export function IconeAbastecimentos({
  itens,
  href,
}: {
  itens: AbastecimentoNoUso[]
  /** Lista de abastecimentos do condutor no período. */
  href: string
}) {
  const alerta = itens.some((a) => a.veiculo.situacao !== "este" || a.kmConfere === false)
  return (
    <Caixa
      gatilho={
        <Link
          href={href}
          aria-label={`${itens.length} abastecimento(s) do condutor durante este uso`}
          className={cn(
            "hover:bg-muted inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-xs tabular-nums",
            alerta ? "text-warning-fg" : "text-primary"
          )}
        >
          <Fuel className="size-4" />
          {itens.length > 1 && itens.length}
        </Link>
      }
    >
      <p className="font-medium">
        {itens.length === 1 ? "Abastecimento do condutor neste uso" : `${itens.length} abastecimentos do condutor neste uso`}
      </p>
      {itens.map((a) => (
        <div key={a.id} className="grid gap-0.5 border-t pt-2 first-of-type:border-t-0 first-of-type:pt-0">
          <Link href={`/painel/veiculos/abastecimentos/${a.id}`} className="text-primary font-medium hover:underline">
            {a.quando}
          </Link>
          <span>
            {a.posto ?? "Posto não informado"}
            {a.cidade ? ` · ${a.cidade}` : ""}
          </span>
          <span className="tabular-nums">
            {litros(a.litros)}
            {a.combustivel ? ` de ${a.combustivel.toLowerCase()}` : ""} · {moeda(a.valor)} · {km(a.hodometro)}
          </span>
          {a.veiculo.situacao === "outro" && (
            <span className="text-warning-fg flex items-start gap-1">
              <TriangleAlert className="mt-0.5 size-3 shrink-0" />
              Lançado em outro veículo ({a.veiculo.placa ?? "?"}) — pelo horário e condutor, é deste uso.
            </span>
          )}
          {a.veiculo.situacao === "sem" && (
            <span className="text-warning-fg flex items-start gap-1">
              <TriangleAlert className="mt-0.5 size-3 shrink-0" />
              Sem veículo identificado{a.veiculo.placa ? ` (placa no relatório: ${a.veiculo.placa})` : ""}.
            </span>
          )}
          {a.kmConfere === false && (
            <span className="text-warning-fg flex items-start gap-1">
              <TriangleAlert className="mt-0.5 size-3 shrink-0" />
              Km fora do trajeto (entre a saída e a volta).
            </span>
          )}
          {a.kmConfere === true && <span className="text-muted-foreground">Km confere com o trajeto.</span>}
        </div>
      ))}
    </Caixa>
  )
}

export type UsoNoAbastecimento = {
  id: string
  placa: string | null
  modelo: string | null
  condutorNome: string | null
  /** Saída e volta já formatadas; volta nula = em aberto. */
  saida: string
  volta: string | null
  kmSaida: number | null
  kmVolta: number | null
  destino: string | null
  /** O veículo do uso não é o lançado no abastecimento. */
  outroVeiculo: boolean
  /** O abastecimento veio sem veículo identificado: o uso indica qual foi. */
  semVeiculoLancado?: boolean
  kmConfere: boolean | null
  /** Histórico de uso do veículo, já na linha. */
  href: string
}

/** Lista de abastecimentos: o uso do condutor que cobre o horário. */
export function IconeTrajeto({
  usos,
  semUso,
  hrefSemUso,
}: {
  usos: UsoNoAbastecimento[]
  /** Texto quando não há uso que cubra o horário (ou não dá para cruzar). */
  semUso: string
  /** Histórico do veículo lançado, para consultar mesmo sem cruzamento. */
  hrefSemUso: string | null
}) {
  if (usos.length === 0) {
    const icone = <Route className="size-4" />
    return (
      <Caixa
        largura="w-64"
        gatilho={
          hrefSemUso ? (
            <Link href={hrefSemUso} aria-label={semUso} className="text-muted-foreground/60 hover:bg-muted inline-flex rounded p-0.5">
              {icone}
            </Link>
          ) : (
            <span tabIndex={0} aria-label={semUso} className="text-muted-foreground/40 inline-flex p-0.5">
              {icone}
            </span>
          )
        }
      >
        <p>{semUso}</p>
        {hrefSemUso && <p className="text-muted-foreground">Clique para ver o histórico de uso do veículo lançado.</p>}
      </Caixa>
    )
  }
  const alerta = usos.some((u) => u.outroVeiculo || u.kmConfere === false)
  const principal = usos[0]
  return (
    <Caixa
      gatilho={
        <Link
          href={principal.href}
          aria-label={`Uso do veículo ${principal.placa ?? ""} no horário do abastecimento`}
          className={cn(
            "hover:bg-muted inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-xs",
            alerta ? "text-warning-fg" : "text-primary"
          )}
        >
          <Route className="size-4" />
          {usos.length > 1 && usos.length}
        </Link>
      }
    >
      <p className="font-medium">
        {usos.length === 1 ? "Uso do condutor no horário" : `${usos.length} usos do condutor cobrem o horário`}
      </p>
      {usos.map((u) => (
        <div key={u.id} className="grid gap-0.5 border-t pt-2 first-of-type:border-t-0 first-of-type:pt-0">
          <Link href={u.href} className="text-primary font-medium hover:underline">
            {u.placa ?? "(sem placa)"}
            {u.modelo ? ` — ${u.modelo}` : ""}
          </Link>
          {u.condutorNome && <span>com {u.condutorNome}</span>}
          <span>
            Saída {u.saida} → {u.volta ? `volta ${u.volta}` : "ainda fora"}
          </span>
          <span className="tabular-nums">
            {km(u.kmSaida)} → {u.kmVolta === null ? "—" : km(u.kmVolta)}
            {u.destino ? ` · ${u.destino}` : ""}
          </span>
          {u.outroVeiculo && (
            <span className="text-warning-fg flex items-start gap-1">
              <TriangleAlert className="mt-0.5 size-3 shrink-0" />
              O abastecimento foi lançado em outro veículo — confira qual carro foi abastecido.
            </span>
          )}
          {u.semVeiculoLancado && (
            <span className="text-muted-foreground">
              O abastecimento veio sem veículo identificado: pelo horário e condutor, foi este carro.
            </span>
          )}
          {u.kmConfere === false && (
            <span className="text-warning-fg flex items-start gap-1">
              <TriangleAlert className="mt-0.5 size-3 shrink-0" />
              Km do abastecimento fora do trajeto deste uso.
            </span>
          )}
        </div>
      ))}
      <p className="text-muted-foreground">Clique para abrir o histórico de uso na linha.</p>
    </Caixa>
  )
}

/**
 * Km do abastecimento com aviso quando está abaixo do último registrado do
 * carro até aquela hora (de qualquer origem). Só aviso: o lançamento vale.
 */
export function KmConferido({
  km: valor,
  abaixo,
}: {
  km: number | null
  abaixo: { km: number; dia: string; hora: string | null; fonte: string } | null
}) {
  if (valor === null) return <>—</>
  if (!abaixo) return <>{valor.toLocaleString("pt-BR")}</>
  const ROTULO: Record<string, string> = {
    saida: "saída",
    devolucao: "devolução",
    abastecimento: "abastecimento",
    checklist: "checklist",
    manutencao: "manutenção",
  }
  return (
    <Caixa
      largura="w-64"
      gatilho={
        <span tabIndex={0} className="text-warning-fg inline-flex items-center gap-1 tabular-nums">
          <TriangleAlert className="size-3.5" aria-label="Km abaixo do último registrado" />
          {valor.toLocaleString("pt-BR")}
        </span>
      }
    >
      <p>
        Abaixo do último km registrado do carro até essa hora:{" "}
        <strong className="tabular-nums">{km(abaixo.km)}</strong> ({ROTULO[abaixo.fonte] ?? abaixo.fonte} em{" "}
        {abaixo.dia.split("-").reverse().join("/")}
        {abaixo.hora ? ` às ${abaixo.hora}` : ""}).
      </p>
      <p className="text-muted-foreground">Confira o km deste lançamento ou o do anterior.</p>
    </Caixa>
  )
}
