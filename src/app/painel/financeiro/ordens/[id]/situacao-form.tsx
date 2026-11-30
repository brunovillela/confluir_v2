"use client"

import { useActionState, useState } from "react"
import { ArrowRightLeft, Hourglass, Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Label } from "@/components/ui/label"
import { DESTINOS_SITUACAO, destinoDaSituacao, motivoOpcional } from "@/lib/ordens-situacoes"

import { alterarSituacaoAction, removerPagamento } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

const SELECT =
  "border-input bg-background text-foreground h-9 w-full truncate rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"
const TEXTAREA =
  "border-input bg-background text-foreground w-full rounded-md border px-3 py-2 text-sm shadow-xs outline-none"

/**
 * Troca manual da situação de uma ordem não paga. Antes de gravar, a
 * confirmação diz para onde a ordem vai (fila de alçada, fila de pagamento,
 * devolvida, de volta ao contrato). Paga tem o caminho próprio (remover o
 * pagamento); Cancelada usa o mesmo formulário para desfazer o cancelamento.
 */
export function SituacaoForm({
  ordemId,
  situacao,
  temContrato,
  autorizada = false,
  parecidas = [],
}: {
  ordemId: string
  situacao: string
  temContrato: boolean
  /**
   * Possível duplicidade (30/11/2026): levar para Processando pede a
   * conferência, como o registro do pagamento. `paga`: a outra já saiu.
   */
  parecidas?: { codigo: string; paga: boolean }[]
  /** Ordem paga: a volta é pela remoção do pagamento — para onde vai depende disto. */
  autorizada?: boolean
}) {
  const [aberto, setAberto] = useState(false)
  const [estado, acao, pendente] = useActionState(alterarSituacaoAction, {})
  const { ref: refSituacao, onSubmit: enviarSituacao } = useEnvioFormulario(acao, estado)
  const { ref: refRapido, onSubmit: enviarRapido } = useEnvioFormulario(acao, estado)
  const [estRemover, acaoRemover, pendRemover] = useActionState(removerPagamento, {})
  const { ref: refRemover, onSubmit: enviarRemover } = useEnvioFormulario(acaoRemover, estRemover)
  const opcoes = DESTINOS_SITUACAO.filter(
    (d) =>
      d.valor !== situacao &&
      (!d.exigeContrato || temContrato) &&
      (!d.exigeAutorizada || autorizada)
  )
  const [nova, setNova] = useState(opcoes[0]?.valor ?? "")
  const destino = destinoDaSituacao(nova, situacao)
  const semMotivo = motivoOpcional(situacao, nova)
  const algumaPaga = parecidas.some((p) => p.paga)
  const conferencia = parecidas.length > 0 && (
    <label
      className={`flex items-start gap-2 rounded-md border p-2 text-xs ${algumaPaga ? "border-destructive/50 bg-destructive/10" : "border-warning/50 bg-warning/10"}`}
    >
      <input type="checkbox" name="nao_duplicada" value="1" required className="mt-0.5 size-4" />
      <span>
        Conferi: esta ordem não é a mesma cobrança de{" "}
        {parecidas.map((p) => `${p.codigo}${p.paga ? " (já paga ou processando)" : ""}`).join(", ")}.
      </span>
    </label>
  )

  // Paga: o único caminho é desfazer o registro de pagamento.
  if (situacao === "Paga") {
    const volta = autorizada ? "A pagar" : "Em autorização"
    const texto = `O registro de pagamento (valor, data, comprovante e pagador) é limpo e a ordem volta para "${volta}"${
      autorizada ? ", na fila de pagamento do Financeiro" : ", na fila de avaliação por alçada"
    }. Débito de caixa feito no pagamento é devolvido. Para pagamento devolvido pelo banco, use o estorno.`
    return (
      <div className="mt-4 grid gap-3 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            <span className="text-muted-foreground text-xs">Situação atual</span>
            <br />
            <span className="font-medium">Paga</span>
          </p>
          <form
            action={acaoRemover}
            ref={refRemover}
            onSubmit={(e) => {
              confirmarEnvio(e, {
                titulo: `Trocar a situação para "${volta}"?`,
                descricao: texto,
                confirmar: "Trocar",
                destrutivo: true,
              })
              enviarRemover(e)
            }}
          >
            <input type="hidden" name="id" value={ordemId} />
            <Button type="submit" variant="outline" size="sm" disabled={pendRemover}>
              {pendRemover ? <Loader2 className="animate-spin" /> : <ArrowRightLeft />}
              Voltar para &quot;{volta}&quot;
            </Button>
          </form>
        </div>
        {estRemover.erro && (
          <Alert variant="destructive">
            <AlertDescription>{estRemover.erro}</AlertDescription>
          </Alert>
        )}
      </div>
    )
  }

  if (opcoes.length === 0) return null

  // Cancelada: desfazer o cancelamento leva a ordem à situação escolhida.
  const cancelada = situacao === "Cancelada"
  const rotuloBotao = cancelada ? "Desfazer cancelamento" : "Trocar situação"
  const avisoCancelada = cancelada
    ? " O cancelamento é desfeito (motivo, data e autor ficam na trilha). Débito de caixa cancelado junto não volta: se a ordem for paga em dinheiro, o pagamento debita o caixa de novo."
    : ""

  return (
    <div className="mt-4 grid gap-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <span className="text-muted-foreground text-xs">Situação atual</span>
          <br />
          <span className="font-medium">{situacao}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {situacao === "A pagar" && (
            // Rotina do Financeiro (o pagamento foi feito no banco): um clique, sem motivo.
            <form action={acao} ref={refRapido} onSubmit={enviarRapido} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={ordemId} />
              <input type="hidden" name="situacao" value="Processando" />
              <input type="hidden" name="motivo" value="" />
              {conferencia}
              <Button type="submit" size="sm" disabled={pendente}>
                {pendente ? <Loader2 className="animate-spin" /> : <Hourglass />}
                Marcar como Processando
              </Button>
            </form>
          )}
          <Button variant="outline" size="sm" onClick={() => setAberto(!aberto)}>
            <ArrowRightLeft />
            {rotuloBotao}
          </Button>
        </div>
      </div>
      {!aberto && estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}

      {aberto && (
        <form
          action={acao}
          ref={refSituacao}
          onSubmit={(e) => {
            confirmarEnvio(e, {
              titulo: cancelada
                ? `Desfazer o cancelamento e levar a ordem para "${nova}"?`
                : `Trocar a situação para "${nova}"?`,
              descricao: (destino ?? "") + avisoCancelada,
              confirmar: cancelada ? "Desfazer" : "Trocar",
            })
            enviarSituacao(e)
          }}
          className="grid gap-3 rounded-md border p-3"
        >
          <input type="hidden" name="id" value={ordemId} />
          {estado.erro && (
            <Alert variant="destructive">
              <AlertDescription>{estado.erro}</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="sit_nova">{cancelada ? "Voltar para" : "Nova situação"}</Label>
            <select
              id="sit_nova"
              name="situacao"
              value={nova}
              onChange={(e) => setNova(e.target.value)}
              className={SELECT}
            >
              {opcoes.map((d) => (
                <option key={d.valor} value={d.valor}>
                  {d.valor}
                </option>
              ))}
            </select>
            {destino && <p className="text-muted-foreground text-xs">{destino}{avisoCancelada}</p>}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sit_motivo">{semMotivo ? "Observação (opcional)" : "Motivo *"}</Label>
            <textarea id="sit_motivo" name="motivo" rows={2} required={!semMotivo} className={TEXTAREA} />
          </div>
          {nova === "Processando" && conferencia}
          <Button type="submit" size="sm" disabled={pendente} className="justify-self-start">
            {pendente ? <Loader2 className="animate-spin" /> : <ArrowRightLeft />}
            {rotuloBotao}
          </Button>
        </form>
      )}
    </div>
  )
}
