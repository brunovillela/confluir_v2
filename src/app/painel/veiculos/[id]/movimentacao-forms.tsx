"use client"

import { useActionState, useState } from "react"
import { Check, KeyRound, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  duracaoBR,
  momentoBR,
  parseHodometro,
  quilometragemAnormal,
} from "@/lib/veiculos-constantes"
import { ROTULO_FONTE_KM, type LeituraKm } from "@/lib/veiculos-hodometro"

import {
  registrarEntradaAction,
  registrarSaidaAction,
} from "../agendamentos/actions"
import { SELECT, type OpcaoCondutor } from "../agendamentos/agendamento-forms"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

/** Solicitação que pode ser baixada por esta saída. */
export type ReservaVinculavel = {
  id: string
  condutorId: string | null
  rotulo: string
  destino: string | null
  data_retorno: string | null
  /** Já tem ESTE veículo reservado (atendida) ou ainda só solicitada. */
  atendida: boolean
}

/** A devolução mais recente do veículo, mostrada para conferir o hodômetro. */
export type UltimaEntrada = {
  hodometro: number
  data: string | null
  em: string | null
  sede: string | null
  condutorNome: string | null
}

/** Aviso quando o hodômetro digitado é menor que a referência. */
function AvisoHodometro({ digitado, referencia, rotulo }: { digitado: string; referencia: number | null; rotulo: string }) {
  const n = parseHodometro(digitado)
  if (referencia === null || n === null || n >= referencia) return null
  return (
    <p className="text-warning-fg text-xs">
      Menor que {rotulo} ({referencia.toLocaleString("pt-BR")} km) — confira o painel.
    </p>
  )
}

/**
 * SAÍDA — o veículo está na garagem. A recepção escolhe o condutor (ou a
 * reserva, que já traz condutor e destino), informa hodômetro e sede, e
 * opcionalmente destino e previsão de retorno.
 */
export function SaidaVeiculoForm({
  veiculoId,
  sedes,
  sedePadrao,
  condutores,
  reservas,
  ultimaEntrada,
  ultimoKm = null,
}: {
  veiculoId: string
  sedes: string[]
  sedePadrao?: string | null
  condutores: OpcaoCondutor[]
  reservas: ReservaVinculavel[]
  /** Km e momento da última devolução — ponto de partida do hodômetro. */
  ultimaEntrada: UltimaEntrada | null
  /** Último hodômetro registrado do carro, de qualquer lançamento — a referência da saída. */
  ultimoKm?: LeituraKm | null
}) {
  const [estado, formAction, pendente] = useActionState(registrarSaidaAction, {})
  const envio1 = useEnvioFormulario(formAction, estado)
  const referencia = ultimoKm?.km ?? ultimaEntrada?.hodometro ?? null
  const [hodometro, setHodometro] = useState(
    referencia !== null ? referencia.toLocaleString("pt-BR") : ""
  )
  const [reservaId, setReservaId] = useState("")
  const [condutorId, setCondutorId] = useState("")
  const [destino, setDestino] = useState("")
  const [previsao, setPrevisao] = useState("")

  const reserva = reservas.find((r) => r.id === reservaId) ?? null
  const condutorDaReserva = reserva?.condutorId ?? null
  const condutorConhecido =
    condutorDaReserva && condutores.some((c) => c.id === condutorDaReserva)

  function escolherReserva(id: string) {
    setReservaId(id)
    const r = reservas.find((x) => x.id === id)
    if (!r) return
    if (r.condutorId) setCondutorId(r.condutorId)
    if (r.destino && !destino) setDestino(r.destino)
    if (r.data_retorno && !previsao) setPrevisao(r.data_retorno)
  }

  return (
    <form action={formAction} {...envio1} className="grid gap-4">
      <input type="hidden" name="veiculo_id" value={veiculoId} />
      <input type="hidden" name="voltar" value={`/painel/veiculos/${veiculoId}`} />
      {reservaId && <input type="hidden" name="agendamento_id" value={reservaId} />}

      {ultimoKm && (
        <div className="bg-muted/50 rounded-md border px-3 py-2 text-sm">
          <span className="text-muted-foreground">Último hodômetro registrado: </span>
          <strong className="tabular-nums">{ultimoKm.km.toLocaleString("pt-BR")} km</strong>
          {" · "}
          {ROTULO_FONTE_KM[ultimoKm.fonte]} em {ultimoKm.dia.split("-").reverse().join("/")}
          {ultimoKm.hora ? ` às ${ultimoKm.hora}` : ""}
          <span className="text-muted-foreground block text-xs">
            O hodômetro abaixo já vem com esse valor: confira no painel e ajuste se mudou.
          </span>
        </div>
      )}
      {ultimoKm ? null : ultimaEntrada ? (
        <div className="bg-muted/50 rounded-md border px-3 py-2 text-sm">
          <span className="text-muted-foreground">Última devolução: </span>
          <strong className="tabular-nums">{ultimaEntrada.hodometro.toLocaleString("pt-BR")} km</strong>
          {" · "}
          {momentoBR(ultimaEntrada.data, ultimaEntrada.em)}
          {ultimaEntrada.sede ? ` · ${ultimaEntrada.sede}` : ""}
          {ultimaEntrada.condutorNome ? ` · com ${ultimaEntrada.condutorNome}` : ""}
          <span className="text-muted-foreground block text-xs">
            O hodômetro abaixo já vem com esse valor: confira no painel e ajuste se mudou.
          </span>
        </div>
      ) : (
        <p className="text-muted-foreground text-xs">
          Nenhuma devolução com hodômetro registrada para este veículo.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {reservas.length > 0 && (
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="reserva">Vincular a uma solicitação</Label>
            <select
              id="reserva"
              className={SELECT}
              value={reservaId}
              onChange={(e) => escolherReserva(e.target.value)}
            >
              <option value="">Saída avulsa (sem solicitação)</option>
              {reservas.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.rotulo}
                </option>
              ))}
            </select>
            <p className="text-muted-foreground text-xs">
              Vincular dá baixa na solicitação: ela passa a “veículo retirado”.
            </p>
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="condutor_usuario_id">Condutor *</Label>
          {condutorDaReserva && !condutorConhecido ? (
            <>
              <input type="hidden" name="condutor_usuario_id" value={condutorDaReserva} />
              <p className="text-muted-foreground text-sm">
                Condutor da solicitação (não está na lista de aptos — a saída
                será recusada se ele não estiver autorizado).
              </p>
            </>
          ) : (
            <select
              id="condutor_usuario_id"
              name="condutor_usuario_id"
              required
              className={SELECT}
              value={condutorId}
              onChange={(e) => setCondutorId(e.target.value)}
            >
              <option value="" disabled>
                Escolha o condutor
              </option>
              {condutores.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="hodometro">Hodômetro na saída *</Label>
          <Input
            id="hodometro"
            name="hodometro"
            required
            inputMode="numeric"
            placeholder="Ex.: 48.350"
            className="tabular-nums"
            value={hodometro}
            onChange={(e) => setHodometro(e.target.value)}
          />
          <AvisoHodometro
            digitado={hodometro}
            referencia={referencia}
            rotulo={ultimoKm ? "o último registrado" : "o da última devolução"}
          />
          {referencia !== null &&
            (parseHodometro(hodometro) ?? Infinity) < referencia && (
              <label className="flex items-start gap-2 text-xs">
                <input type="checkbox" name="confirmar_km" className="mt-0.5 size-4" />
                <span>Conferi o painel: o km está certo (hodômetro trocado ou zerado).</span>
              </label>
            )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sede">Sede de saída *</Label>
          <select
            id="sede"
            name="sede"
            required
            className={SELECT}
            defaultValue={sedePadrao ?? (sedes.length === 1 ? sedes[0] : "")}
          >
            <option value="" disabled>
              Escolha a sede
            </option>
            {sedes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="destino">Destino</Label>
          <Input
            id="destino"
            name="destino"
            value={destino}
            onChange={(e) => setDestino(e.target.value)}
            placeholder="Facultativo"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="previsao_retorno">Previsão de retorno</Label>
          <Input
            id="previsao_retorno"
            name="previsao_retorno"
            type="date"
            value={previsao}
            onChange={(e) => setPrevisao(e.target.value)}
            className="[color-scheme:light] dark:[color-scheme:dark]"
          />
        </div>
      </div>
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <KeyRound />}
          Registrar saída
        </Button>
      </div>
    </form>
  )
}

/** DEVOLUÇÃO — o veículo está fora. A recepção registra a devolução. */
export function EntradaVeiculoForm({
  veiculoId,
  movimentacaoId,
  sedes,
  sedePadrao,
  hodometroSaida,
  dataSaida,
  saidaEm,
}: {
  veiculoId: string
  movimentacaoId: string
  sedes: string[]
  sedePadrao?: string | null
  hodometroSaida: number | null
  /** Momento da saída — base da média de km por hora. */
  dataSaida: string | null
  saidaEm: string | null
}) {
  const [estado, formAction, pendente] = useActionState(
    registrarEntradaAction,
    {}
  )
  const envio2 = useEnvioFormulario(formAction, estado)
  const [hodometro, setHodometro] = useState("")
  const anormal = quilometragemAnormal({
    hodometroSaida,
    hodometroEntrada: parseHodometro(hodometro),
    dataSaida,
    saidaEm,
  })
  return (
    <form action={formAction} {...envio2} className="grid gap-4">
      <input type="hidden" name="veiculo_id" value={veiculoId} />
      <input type="hidden" name="movimentacao_id" value={movimentacaoId} />
      <input type="hidden" name="voltar" value={`/painel/veiculos/${veiculoId}`} />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="hodometro">Hodômetro na devolução *</Label>
          <Input
            id="hodometro"
            name="hodometro"
            required
            inputMode="numeric"
            placeholder="Ex.: 48.512"
            className="tabular-nums"
            value={hodometro}
            onChange={(e) => setHodometro(e.target.value)}
          />
          <AvisoHodometro digitado={hodometro} referencia={hodometroSaida} rotulo="o da saída" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sede">Sede de devolução *</Label>
          <select
            id="sede"
            name="sede"
            required
            className={SELECT}
            defaultValue={sedePadrao ?? (sedes.length === 1 ? sedes[0] : "")}
          >
            <option value="" disabled>
              Escolha a sede
            </option>
            {sedes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="observacao">Observação</Label>
          <Input
            id="observacao"
            name="observacao"
            placeholder="Avarias, pendências, combustível…"
          />
        </div>
      </div>
      {anormal && (
        <label className="border-warning/50 bg-warning/10 flex items-start gap-2 rounded-md border p-3 text-sm">
          <input type="checkbox" name="confirmar_km" required className="mt-0.5 size-4" />
          <span>
            <strong>Quilometragem fora do normal:</strong>{" "}
            {anormal.kmRodados.toLocaleString("pt-BR")} km em {duracaoBR(anormal.horas)} com o
            veículo (média de {Math.round(anormal.media)} km/h). Confira o hodômetro. Se o valor
            estiver certo, confirme: <em>registro ciente de que o km pode estar errado</em>. A
            confirmação fica anotada na movimentação.
          </span>
        </label>
      )}
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Registrar devolução
        </Button>
      </div>
    </form>
  )
}
