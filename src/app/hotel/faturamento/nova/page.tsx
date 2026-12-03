import type { Metadata } from "next"
import { redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { requireAreaHotel } from "@/lib/hotel-acesso"
import {
  ehGarantida,
  mesPorExtenso,
  motivoParaNaoFaturar,
  previaFaturaGarantida,
} from "@/lib/db/hospedagem-garantida"
import {
  COBRANCAS_GARANTIDA,
  cobrancaValida,
  hojeEmSP,
  somarMeses,
} from "@/lib/hospedagem-garantida-constantes"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  contasDoHotel,
  descreverConta,
  servicosFaturaveis,
  vencimentoMinimoFatura,
} from "@/lib/db/hospedagem"

import { HotelShell } from "../../hotel-shell"
import { FaturaForm } from "./fatura-form"

export const metadata: Metadata = { title: "Nova fatura — Confluir" }

export default async function NovaFaturaPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>
}) {
  const { hotel, preview, gestorNome, podeEditar, somenteConsulta } = await requireAreaHotel("faturamento")
  // Criar exige "editar"; quem só consulta volta para a lista.
  if (!podeEditar && !preview) redirect("/hotel/faturamento")

  const garantida = ehGarantida(hotel)
  // Demanda garantida: fatura um mês já terminado (o anterior, por padrão).
  const mesAnterior = somarMeses(`${hojeEmSP().slice(0, 7)}-01`, -1).slice(0, 7)
  const pedido = (await searchParams).mes
  const mes = pedido && /^\d{4}-\d{2}$/.test(pedido) ? pedido : mesAnterior

  const [servicos, contasRes, previa] = await Promise.all([
    garantida ? Promise.resolve([]) : servicosFaturaveis(hotel),
    contasDoHotel(hotel.id),
    garantida ? previaFaturaGarantida(hotel, mes) : Promise.resolve(null),
  ])
  const regra = COBRANCAS_GARANTIDA.find((c) => c.chave === cobrancaValida(hotel.cobranca_garantida))!
  const garantidaPrevia = !previa
    ? undefined
    : "erro" in previa
      ? {
          mes,
          titulo: mesPorExtenso(mes),
          regra: regra.rotulo,
          regraDescricao: regra.descricao,
          linhas: [],
          total: 0,
          motivo: previa.erro,
        }
      : {
          mes,
          titulo: mesPorExtenso(mes),
          regra: regra.rotulo,
          regraDescricao: regra.descricao,
          linhas: previa.cobranca.linhas,
          total: previa.cobranca.total,
          motivo: motivoParaNaoFaturar(previa),
        }

  return (
    <HotelShell
      somenteConsulta={somenteConsulta}
      nomeHotel={hotel.nome ?? "Hotel parceiro"}
      garantida={ehGarantida(hotel)}
      preview={preview ? { gestorNome } : undefined}
    >
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/hotel/faturamento">
            <ArrowLeft />
            Faturamento
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Nova fatura</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          {garantida
            ? "Escolha o mês, confira o valor calculado, suba a DANFE nesse valor e escolha como receber."
            : "Selecione os serviços, suba a DANFE no valor total do subsídio e escolha como receber."}{" "}
          Ao emitir, o sistema gera a ordem de pagamento para o sindicato
          (situação “Em autorização”).
        </p>
      </div>

      {garantida && (
        <form method="get" className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1.5">
            <Label htmlFor="mes">Mês a faturar</Label>
            <Input id="mes" name="mes" type="month" defaultValue={mes} max={mesAnterior} className="w-44" />
          </div>
          <Button type="submit" variant="outline">
            Calcular
          </Button>
        </form>
      )}

      {hotel.exige_relatorio_para_faturar === true && !garantida && (
        <Alert>
          <AlertDescription>
            Este hotel exige o relatório/extrato da reserva assinado pelos
            hóspedes para faturar — serviços sem o documento não aparecem na
            lista.
          </AlertDescription>
        </Alert>
      )}

      <FaturaForm
        garantida={garantidaPrevia}
        vencimentoMinimo={vencimentoMinimoFatura()}
        servicos={servicos.map((s) => ({
          id: s.id,
          codigo: s.codigo,
          checkin_date: s.checkin_date,
          checkout_date: s.checkout_date,
          comparecidos: s.comparecidos,
          custo_entidade: s.custo_entidade,
          temRelatorio: !!s.relatorio,
        }))}
        contas={contasRes.contas
          .filter((c) => c.ativo)
          .map((c) => ({ id: c.id, tipo: c.tipo, rotulo: descreverConta(c) }))}
        preview={preview}
      />
    </HotelShell>
  )
}
