"use client"

import { createContext, useActionState, useCallback, useContext, useEffect, useState, type ReactNode } from "react"
import { Ban, CircleCheck, Loader2, Pencil, Play, Save, X } from "lucide-react"

import { EmpresaCombobox, type EmpresaOpcao } from "@/components/empresa-combobox"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { type EstadoForm } from "@/lib/contas"
import type { SituacaoViagem } from "@/lib/viagens-constantes"

import {
  concluirAtendimentoAction,
  encerrarViagemAction,
  iniciarAtendimentoAction,
  resolverAlteracaoAction,
  salvarReservaAction,
} from "../actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

function Retorno({ estado }: { estado: EstadoForm }) {
  if (estado.erro) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  }
  if (estado.ok) {
    return (
      <Alert variant="success">
        <AlertDescription>{estado.ok}</AlertDescription>
      </Alert>
    )
  }
  return null
}

/**
 * Barra de ações da viagem: iniciar, concluir e avisar, recusar, cancelar.
 * Recusar e cancelar pedem motivo — ele vai no e-mail.
 */
export function AcoesViagem({
  id,
  situacao,
  pendentes,
}: {
  id: string
  situacao: SituacaoViagem
  /** Itens ainda sem reserva registrada. */
  pendentes: number
}) {
  const [iniciar, acaoIniciar, iniciando] = useActionState(iniciarAtendimentoAction, {})
  const envio1 = useEnvioFormulario(acaoIniciar, iniciar)
  const [concluir, acaoConcluir, concluindo] = useActionState(concluirAtendimentoAction, {})
  const envio4 = useEnvioFormulario(acaoConcluir, concluir, {
    antes: (e) => {
        confirmarEnvio(e, "Concluir o atendimento e enviar o aviso por e-mail?")
      },
  })
  const [encerrar, acaoEncerrar, encerrando] = useActionState(encerrarViagemAction, {})
  const envio2 = useEnvioFormulario(acaoEncerrar, encerrar)
  const [motivoPara, setMotivoPara] = useState<"recusada" | "cancelada" | null>(null)

  const aberta = situacao === "solicitada" || situacao === "em_atendimento"
  const encerrada = situacao === "cancelada" || situacao === "recusada"
  if (encerrada) return null

  return (
    <div className="grid gap-3">
      {/* Só o retorno da ação mais adiantada — "iniciado" não fica por cima de "atendida". */}
      <Retorno
        estado={
          encerrar.erro || encerrar.ok ? encerrar : concluir.erro || concluir.ok ? concluir : iniciar
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {situacao === "solicitada" && (
          <form action={acaoIniciar} {...envio1}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" variant="outline" disabled={iniciando}>
              {iniciando ? <Loader2 className="animate-spin" /> : <Play />}
              Iniciar atendimento
            </Button>
          </form>
        )}
        {aberta && (
          <form
            action={acaoConcluir} {...envio4}
           
          >
            <input type="hidden" name="id" value={id} />
            <Button type="submit" disabled={concluindo || pendentes > 0}>
              {concluindo ? <Loader2 className="animate-spin" /> : <CircleCheck />}
              Concluir e avisar
            </Button>
          </form>
        )}
        {aberta && (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => setMotivoPara("recusada")}
          >
            <Ban />
            Recusar
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          className="text-destructive hover:text-destructive"
          onClick={() => setMotivoPara("cancelada")}
        >
          <X />
          Cancelar viagem
        </Button>
      </div>
      {aberta && pendentes > 0 && (
        <p className="text-muted-foreground text-xs">
          Para concluir, registre a reserva de {pendentes === 1 ? "1 item" : `${pendentes} itens`}{" "}
          (lápis de cada item).
        </p>
      )}

      {motivoPara && (
        <form action={acaoEncerrar} {...envio2} className="grid gap-2 rounded-lg border p-4">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="como" value={motivoPara} />
          <Label htmlFor="motivo_encerrar">
            {motivoPara === "recusada" ? "Motivo da recusa *" : "Motivo do cancelamento *"}
          </Label>
          <Textarea
            id="motivo_encerrar"
            name="motivo"
            rows={2}
            required
            placeholder="Vai no e-mail para quem viaja e para quem pediu."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMotivoPara(null)}>
              Voltar
            </Button>
            <Button type="submit" variant="destructive" disabled={encerrando}>
              {encerrando && <Loader2 className="animate-spin" />}
              {motivoPara === "recusada" ? "Recusar e avisar" : "Cancelar e avisar"}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

const FecharEdicao = createContext<(mensagem: string) => void>(() => {})

/**
 * Cartão de um item na gestão. Diferente do CartaoEditavel, o pedido continua
 * à vista enquanto a reserva é preenchida — é dele que a equipe copia os dados.
 * Gravou, o formulário fecha e o aviso fica no cartão.
 */
export function ItemAtendimento({
  titulo,
  reservado,
  editavel,
  resumo,
  children,
}: {
  titulo: ReactNode
  reservado: boolean
  editavel: boolean
  resumo: ReactNode
  children: ReactNode
}) {
  const [editando, setEditando] = useState(false)
  const [gravado, setGravado] = useState<string | null>(null)
  const fechar = useCallback((mensagem: string) => {
    setEditando(false)
    setGravado(mensagem)
  }, [])
  return (
    <div className="rounded-lg border p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {titulo}
          {!reservado && editavel && (
            <span className="border-warning/40 text-warning-fg rounded-full border px-2 py-0.5 text-xs">
              Falta reservar
            </span>
          )}
        </div>
        {editavel && (
          <Button
            variant={editando || reservado ? "ghost" : "outline"}
            size="sm"
            onClick={() => {
              setEditando((v) => !v)
              setGravado(null)
            }}
            aria-label={editando ? "Fechar a reserva" : reservado ? "Corrigir a reserva" : "Registrar a reserva"}
          >
            {editando ? <X /> : <Pencil />}
            {!editando && !reservado && "Registrar reserva"}
          </Button>
        )}
      </div>
      {gravado && (
        <Alert variant="success" className="mb-3">
          <AlertDescription>{gravado}</AlertDescription>
        </Alert>
      )}
      {resumo}
      {editando && <FecharEdicao.Provider value={fechar}>{children}</FecharEdicao.Provider>}
    </div>
  )
}

/**
 * Registrar (ou corrigir) a reserva de um item. Horário reservado e endereço
 * do hotel vão estruturados (agenda .ics e lembrete da véspera); bilhete em
 * PDF ou foto. Com outros itens sem reserva, dá para copiar agência e
 * localizador para eles; com a viagem já atendida, avisar quem viaja.
 */
export function ReservaItemForm({
  item,
  fornecedores,
  temVoucher,
  tipo,
  outrosSemReserva = 0,
  viagemAtendida = false,
}: {
  item: {
    id: string
    fornecedorId: string | null
    localizador: string | null
    reservaDescricao: string | null
    valor: number | null
    dataViagem: string | null
    reservaPartida: string | null
    reservaChegada: string | null
    reservaChegadaData: string | null
    reservaEndereco: string | null
  }
  fornecedores: EmpresaOpcao[]
  temVoucher: boolean
  tipo: "passagem" | "hospedagem"
  /** Outros itens da viagem ainda sem reserva (oferece copiar agência e localizador). */
  outrosSemReserva?: number
  /** Viagem já avisada como reservada: a mudança é remarcação. */
  viagemAtendida?: boolean
}) {
  const [estado, formAction, pendente] = useActionState(salvarReservaAction, {})
  const envio3 = useEnvioFormulario(formAction, estado)
  const fechar = useContext(FecharEdicao)
  const [chegaOutroDia, setChegaOutroDia] = useState(!!item.reservaChegadaData)
  useEffect(() => {
    if (estado.ok) fechar(estado.ok)
  }, [estado, fechar])

  return (
    <form action={formAction} {...envio3} className="mt-4 grid gap-4 border-t pt-4">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="item_id" value={item.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label>Agência ou operadora</Label>
          <EmpresaCombobox
            empresas={fornecedores}
            name="fornecedor_id"
            defaultId={item.fornecedorId ?? undefined}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`localizador-${item.id}`}>Localizador</Label>
          <Input
            id={`localizador-${item.id}`}
            name="localizador"
            defaultValue={item.localizador ?? ""}
            placeholder={tipo === "passagem" ? "Ex.: XPTO12" : "Nº da reserva"}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`valor-${item.id}`}>Valor (R$)</Label>
          <Input
            id={`valor-${item.id}`}
            name="valor"
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={
              item.valor !== null ? item.valor.toFixed(2).replace(".", ",") : ""
            }
          />
        </div>
        {tipo === "passagem" ? (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor={`partida-${item.id}`}>Sai às</Label>
              <Input
                id={`partida-${item.id}`}
                name="reserva_partida"
                type="time"
                defaultValue={item.reservaPartida ?? ""}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`chegada-${item.id}`}>Chega às</Label>
              <Input
                id={`chegada-${item.id}`}
                name="reserva_chegada"
                type="time"
                defaultValue={item.reservaChegada ?? ""}
              />
              <label className="text-muted-foreground flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  className="size-3.5"
                  checked={chegaOutroDia}
                  onChange={(e) => setChegaOutroDia(e.target.checked)}
                />
                Chega em outro dia (viagem noturna)
              </label>
            </div>
            {chegaOutroDia && (
              <div className="grid gap-1.5">
                <Label htmlFor={`chegada-data-${item.id}`}>Data da chegada</Label>
                <Input
                  id={`chegada-data-${item.id}`}
                  name="reserva_chegada_data"
                  type="date"
                  min={item.dataViagem ?? undefined}
                  defaultValue={item.reservaChegadaData ?? ""}
                />
              </div>
            )}
          </>
        ) : (
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor={`endereco-${item.id}`}>Hotel e endereço</Label>
            <Input
              id={`endereco-${item.id}`}
              name="reserva_endereco"
              defaultValue={item.reservaEndereco ?? ""}
              placeholder="Ex.: Hotel Central — Setor Hoteleiro Sul, Q. 3, Brasília"
            />
          </div>
        )}
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`reserva-${item.id}`}>Detalhes da reserva</Label>
          <Textarea
            id={`reserva-${item.id}`}
            name="reserva_descricao"
            rows={3}
            defaultValue={item.reservaDescricao ?? ""}
            placeholder={
              tipo === "passagem"
                ? "Ex.: Gol G3 1234, sai do Galeão, chega em Brasília. 1 mala de 23 kg."
                : "Ex.: café incluso, check-in a partir das 14h."
            }
          />
          <p className="text-muted-foreground text-xs">
            Vai no e-mail para quem viaja. Informe o localizador ou os detalhes (ou os dois).
          </p>
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`voucher-${item.id}`}>
            {tipo === "passagem" ? "Bilhete (PDF ou foto)" : "Voucher (PDF ou foto)"}
          </Label>
          <Input
            id={`voucher-${item.id}`}
            name="voucher"
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
          />
          {temVoucher && (
            <label className="text-muted-foreground flex items-center gap-2 text-xs">
              <input type="checkbox" name="remover_voucher" className="size-3.5" />
              Remover o arquivo atual
            </label>
          )}
        </div>
        {outrosSemReserva > 0 && (
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="aplicar_outros" className="mt-0.5 size-4" />
            <span>
              Usar a mesma agência e o mesmo localizador{" "}
              {outrosSemReserva === 1
                ? "no outro item ainda sem reserva"
                : `nos outros ${outrosSemReserva} itens ainda sem reserva`}
              <span className="text-muted-foreground block text-xs">
                Ida e volta no mesmo bilhete, pacote da agência. O valor e o bilhete de cada item
                continuam separados.
              </span>
            </span>
          </label>
        )}
        {viagemAtendida && (
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="avisar_alteracao" defaultChecked className="mt-0.5 size-4" />
            <span>
              Avisar quem viaja da alteração
              <span className="text-muted-foreground block text-xs">
                A viagem já foi avisada como reservada: quem viaja e quem pediu recebem o item
                novo (sino, Telegram e e-mail).
              </span>
            </span>
          </label>
        )}
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Gravar reserva
        </Button>
      </div>
    </form>
  )
}

/** Responder ao pedido de alteração ou cancelamento e marcar como resolvido. */
export function ResolverAlteracaoForm({ id }: { id: string }) {
  const [estado, formAction, pendente] = useActionState(resolverAlteracaoAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  if (estado.ok) {
    return (
      <Alert variant="success">
        <AlertDescription>{estado.ok}</AlertDescription>
      </Alert>
    )
  }
  return (
    <form action={formAction} {...envio} className="grid gap-2">
      <Retorno estado={estado} />
      <input type="hidden" name="alteracao_id" value={id} />
      <Label htmlFor={`resposta-${id}`} className="text-xs">
        Resposta (opcional — vai para quem pediu)
      </Label>
      <Textarea
        id={`resposta-${id}`}
        name="resposta"
        rows={2}
        maxLength={2000}
        placeholder="Ex.: remarcado para o voo das 18h; o bilhete novo já está na viagem."
      />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <CircleCheck />}
          Marcar como resolvido
        </Button>
      </div>
    </form>
  )
}
