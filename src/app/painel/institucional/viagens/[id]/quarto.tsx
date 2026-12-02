"use client"

import { useActionState, useState } from "react"
import Link from "next/link"
import { Loader2, Save, Unlink, Users, X } from "lucide-react"

import { EmpresaCombobox, type EmpresaOpcao } from "@/components/empresa-combobox"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { OcupanteQuarto, Quarto } from "@/lib/db/viagens-quartos"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { parseMoedaBR } from "@/lib/valores"
import { ROTULO_QUARTO } from "@/lib/viagens-constantes"
import {
  dividirCentavos,
  noitesDe,
  nomeDoQuarto,
  ROTULO_DIVISAO,
  type DivisaoQuarto,
} from "@/lib/viagens-quartos"

import { desfazerQuartoAction, gravarQuartoAction } from "../quartos-actions"

const reais = (v: number) => v.toFixed(2).replace(".", ",")

/**
 * O quarto de uma hospedagem, no atendimento: quem dorme nele, a reserva única
 * e a divisão do valor. O pedido de cada um aparece ao lado e não trava nada.
 */
export function QuartoHospedagem({
  eu,
  quarto,
  candidatos,
  fornecedores,
  editavel,
}: {
  eu: OcupanteQuarto
  quarto: Quarto | null
  candidatos: OcupanteQuarto[]
  fornecedores: EmpresaOpcao[]
  editavel: boolean
}) {
  const [aberto, setAberto] = useState(false)
  const [gravar, acaoGravar, gravando] = useActionState(gravarQuartoAction, {})
  const [desfazer, acaoDesfazer, desfazendo] = useActionState(desfazerQuartoAction, {})
  const envioDesfazer = useEnvioFormulario(acaoDesfazer, desfazer, {
    antes: (e) =>
      confirmarEnvio(
        e,
        quarto?.reservado
          ? "Desfazer o quarto? A reserva sai de todos os ocupantes, e cada hospedagem volta a Falta reservar."
          : "Desfazer o quarto?"
      ),
  })
  // O aviso é o da última ação; gravou, o formulário fecha.
  const [vistos, setVistos] = useState({ gravar, desfazer })
  const [retorno, setRetorno] = useState<{ ok?: string; erro?: string }>({})
  if (gravar !== vistos.gravar || desfazer !== vistos.desfazer) {
    setRetorno(gravar !== vistos.gravar ? gravar : desfazer)
    if (gravar !== vistos.gravar && gravar.ok) setAberto(false)
    setVistos({ gravar, desfazer })
  }

  if (!quarto && !editavel) return null
  return (
    <div className="mt-4 grid gap-3 border-t pt-4 text-sm">
      {retorno.erro && !aberto && (
        <Alert variant="destructive">
          <AlertDescription>{retorno.erro}</AlertDescription>
        </Alert>
      )}
      {retorno.ok && !aberto && (
        <Alert variant="success">
          <AlertDescription>{retorno.ok}</AlertDescription>
        </Alert>
      )}

      {quarto && (
        <div className="grid gap-2">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            <Users className="text-muted-foreground size-4" />
            <span className="inline-block first-letter:uppercase">{nomeDoQuarto(quarto.ocupantes.length)}</span>
            {quarto.valorTotal !== null && (
              <span className="text-muted-foreground font-normal">
                {formatarMoeda(quarto.valorTotal)} no total · {ROTULO_DIVISAO[quarto.divisao].toLowerCase()}
              </span>
            )}
          </p>
          <ul className="grid gap-1">
            {quarto.ocupantes.map((o) => (
              <li key={o.itemId} className="flex items-baseline justify-between gap-3">
                <span>
                  <Ocupante o={o} eu={o.itemId === eu.itemId} />
                </span>
                {o.valor !== null && <span className="shrink-0 tabular-nums">{formatarMoeda(o.valor)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {editavel && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setAberto((v) => !v)}>
            {aberto ? <X /> : <Users />}
            {aberto
              ? "Fechar"
              : !quarto
                ? "Montar quarto"
                : quarto.reservado
                  ? "Alterar o quarto"
                  : "Reservar ou alterar o quarto"}
          </Button>
          {quarto && !aberto && (
            <form action={acaoDesfazer} {...envioDesfazer}>
              <input type="hidden" name="quarto_id" value={quarto.id} />
              <Button type="submit" variant="ghost" size="sm" disabled={desfazendo}>
                {desfazendo ? <Loader2 className="animate-spin" /> : <Unlink />}
                Desfazer quarto
              </Button>
            </form>
          )}
        </div>
      )}

      {aberto && editavel && (
        <FormularioQuarto
          key={quarto?.ocupantes.map((o) => o.itemId).join() ?? "novo"}
          eu={eu}
          quarto={quarto}
          candidatos={candidatos}
          fornecedores={fornecedores}
          acao={acaoGravar}
          estado={gravar}
          pendente={gravando}
        />
      )}
    </div>
  )
}

function Ocupante({ o, eu }: { o: OcupanteQuarto; eu: boolean }) {
  return (
    <>
      {eu ? (
        <strong>{o.nome}</strong>
      ) : (
        <Link href={`/painel/institucional/viagens/${o.viagemId}`} className="text-primary hover:underline">
          {o.nome}
        </Link>
      )}
      <span className="text-muted-foreground">
        {" "}
        · viagem nº {o.viagemNumero ?? "—"} · {o.cidade}, {formatarData(o.checkin)} a {formatarData(o.checkout)} · pediu{" "}
        {ROTULO_QUARTO[o.quartoPedido].toLowerCase()}
        {o.dividirCom ? ` (prefere dividir com ${o.dividirCom})` : ""}
        {o.situacao === "cancelada" && " · viagem cancelada"}
      </span>
    </>
  )
}

function FormularioQuarto({
  eu,
  quarto,
  candidatos,
  fornecedores,
  acao,
  estado,
  pendente,
}: {
  eu: OcupanteQuarto
  quarto: Quarto | null
  candidatos: OcupanteQuarto[]
  fornecedores: EmpresaOpcao[]
  acao: (f: FormData) => void
  estado: { erro?: string }
  pendente: boolean
}) {
  const envio = useEnvioFormulario(acao, estado, { manter: true })
  const atuais = quarto?.ocupantes ?? [eu]
  const pessoas = [...atuais, ...candidatos]
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(atuais.map((o) => o.itemId)))
  const [divisao, setDivisao] = useState<DivisaoQuarto>(quarto?.divisao ?? "igual")
  const [total, setTotal] = useState(quarto && quarto.valorTotal !== null ? reais(quarto.valorTotal) : "")
  const [partes, setPartes] = useState<Record<string, string>>(() =>
    Object.fromEntries(atuais.map((o) => [o.itemId, quarto?.reservado && o.valor !== null ? reais(o.valor) : ""]))
  )

  const dentro = pessoas.filter((o) => marcados.has(o.itemId))
  const centavos = (v: string) => Math.round((parseMoedaBR(v) ?? 0) * 100)
  const totalC = centavos(total)
  const calculadas = dividirCentavos(
    totalC,
    dentro.map((o) => (divisao === "noites" ? noitesDe(o.checkin, o.checkout) : 1))
  )
  const somaManualC = dentro.reduce((s, o) => s + centavos(partes[o.itemId] ?? ""), 0)
  const algumaAtendida = dentro.some((o) => o.situacao === "atendida")
  const saem = quarto?.reservado ? atuais.filter((o) => !marcados.has(o.itemId)) : []

  function alternar(id: string, ligado: boolean) {
    setMarcados((m) => {
      const n = new Set(m)
      if (ligado) n.add(id)
      else n.delete(id)
      return n
    })
  }

  return (
    <form action={acao} {...envio} className="grid gap-4 rounded-lg border p-4">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="quarto_id" value={quarto?.id ?? ""} />

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Quem fica neste quarto</legend>
        {pessoas.map((o) => (
          <label key={o.itemId} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="ocupante"
              value={o.itemId}
              className="mt-0.5 size-4 shrink-0"
              checked={marcados.has(o.itemId)}
              onChange={(e) => alternar(o.itemId, e.target.checked)}
            />
            <span>
              <Ocupante o={o} eu={o.itemId === eu.itemId} />
              {o.quartoId && o.quartoId !== quarto?.id && (
                <span className="text-warning-fg block text-xs">Está em outro quarto: marcar aqui tira de lá.</span>
              )}
              {!o.quartoId && o.reservado && (
                <span className="text-warning-fg block text-xs">
                  Já tem reserva individual: a reserva do quarto entra no lugar dela.
                </span>
              )}
            </span>
          </label>
        ))}
        {candidatos.length === 0 && (
          <p className="text-muted-foreground text-xs">Nenhuma outra viagem tem hospedagem com noite em comum.</p>
        )}
        {saem.length > 0 && (
          <p className="text-warning-fg text-xs">
            {saem.map((o) => o.nome).join(", ")}: {saem.length === 1 ? "sai do quarto e volta" : "saem do quarto e voltam"}{" "}
            a Falta reservar.
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
        <p className="text-muted-foreground text-xs sm:col-span-2">
          A reserva é uma só e vai para todos os ocupantes. Se ainda não reservou, deixe em branco: o quarto fica
          montado.
        </p>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label>Agência ou operadora</Label>
          <EmpresaCombobox
            empresas={fornecedores}
            name="fornecedor_id"
            defaultId={quarto?.fornecedorId ?? undefined}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`q-loc-${eu.itemId}`}>Nº da reserva</Label>
          <Input id={`q-loc-${eu.itemId}`} name="localizador" defaultValue={quarto?.localizador ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`q-total-${eu.itemId}`}>Valor total do quarto (R$)</Label>
          <Input
            id={`q-total-${eu.itemId}`}
            name="valor_total"
            inputMode="decimal"
            placeholder="0,00"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`q-end-${eu.itemId}`}>Hotel e endereço</Label>
          <Input id={`q-end-${eu.itemId}`} name="reserva_endereco" defaultValue={quarto?.reservaEndereco ?? ""} />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`q-desc-${eu.itemId}`}>Detalhes da reserva</Label>
          <Textarea
            id={`q-desc-${eu.itemId}`}
            name="reserva_descricao"
            rows={3}
            defaultValue={quarto?.reservaDescricao ?? ""}
            placeholder="Ex.: café incluso, check-in a partir das 14h."
          />
          <p className="text-muted-foreground text-xs">
            Vai no e-mail de cada um. Informe o número ou os detalhes (ou os dois).
          </p>
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`q-voucher-${eu.itemId}`}>Voucher (PDF ou foto)</Label>
          <Input
            id={`q-voucher-${eu.itemId}`}
            name="voucher"
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
          />
          {quarto?.voucher && (
            <label className="text-muted-foreground flex items-center gap-2 text-xs">
              <input type="checkbox" name="remover_voucher" className="size-3.5" />
              Remover o arquivo atual
            </label>
          )}
        </div>
      </div>

      <div className="grid gap-2 border-t pt-4" role="group" aria-label="Divisão do valor">
        <p className="text-sm font-medium">Divisão do valor</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {(Object.keys(ROTULO_DIVISAO) as DivisaoQuarto[]).map((d) => (
            <label key={d} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="divisao"
                value={d}
                checked={divisao === d}
                onChange={() => {
                  // À mão parte do que estava calculado.
                  if (d === "manual" && totalC > 0) {
                    setPartes(Object.fromEntries(dentro.map((o, i) => [o.itemId, reais(calculadas[i] / 100)])))
                  }
                  setDivisao(d)
                }}
              />
              {ROTULO_DIVISAO[d]}
            </label>
          ))}
        </div>
        {(totalC > 0 || divisao === "manual") && (
          <ul className="grid gap-1.5 text-sm">
            {dentro.map((o, i) => (
              <li key={o.itemId} className="flex items-center justify-between gap-3">
                <span>
                  {o.nome}
                  {divisao === "noites" && (
                    <span className="text-muted-foreground">
                      {" "}
                      · {noitesDe(o.checkin, o.checkout)} {noitesDe(o.checkin, o.checkout) === 1 ? "noite" : "noites"}
                    </span>
                  )}
                </span>
                {divisao === "manual" ? (
                  <Input
                    name={`parte_${o.itemId}`}
                    aria-label={`Parte de ${o.nome} (R$)`}
                    inputMode="decimal"
                    placeholder="0,00"
                    className="w-28 text-right"
                    value={partes[o.itemId] ?? ""}
                    onChange={(e) => setPartes((p) => ({ ...p, [o.itemId]: e.target.value }))}
                  />
                ) : (
                  <span className="tabular-nums">{formatarMoeda((calculadas[i] ?? 0) / 100)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {divisao === "manual" && somaManualC !== totalC && (
          <p className="text-warning-fg text-xs">
            As partes somam {formatarMoeda(somaManualC / 100)} de {formatarMoeda(totalC / 100)}.
          </p>
        )}
      </div>

      {algumaAtendida && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="avisar" defaultChecked className="mt-0.5 size-4" />
          <span>
            Avisar da alteração quem já teve a viagem atendida
            <span className="text-muted-foreground block text-xs">
              Vai pelo sino, Telegram e e-mail, quando a reserva ou os ocupantes mudam.
            </span>
          </span>
        </label>
      )}
      <div className="flex justify-end">
        <Button type="submit" disabled={pendente || marcados.size < 2}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Gravar quarto
        </Button>
      </div>
    </form>
  )
}
