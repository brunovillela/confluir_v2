"use client"

import { useActionState } from "react"
import Link from "next/link"
import { Check, Loader2, Power, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import {
  alternarContaAtiva,
  aprovarPrestacao,
  atualizarOcorrencia,
  criarContaCaixa,
  lancarAporte,
  rejeitarPrestacao,
} from "./actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { formatarMoeda } from "@/lib/formato"
import { SelectNativo } from "@/components/ui/select-nativo"

export function NovaContaForm({
  pessoas,
  podeEditar = true,
}: {
  pessoas: { id: string; nome: string }[]
  podeEditar?: boolean
}) {
  const [estado, formAction, pendente] = useActionState(criarContaCaixa, {})
  const envio1 = useEnvioFormulario(formAction, estado)
  if (!podeEditar) return null
  return (
    <form action={formAction} {...envio1} className="grid gap-4">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="responsavel_usuario_id">Pessoa responsável *</Label>
          <SelectNativo
            id="responsavel_usuario_id"
            name="responsavel_usuario_id"
            required
            defaultValue=""

          >
            <option value="" disabled>
              Escolha o funcionário ou diretor…
            </option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="nome">Nome da conta *</Label>
          <Input
            id="nome"
            name="nome"
            required
            placeholder="Caixa da recepção, caixa de viagens…"
          />
        </div>
      </div>
      <div className="flex items-center justify-end gap-2">
        <Button variant="ghost" asChild>
          <Link href="/painel/financeiro/caixas">Cancelar</Link>
        </Button>
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Autorizar conta de caixa
        </Button>
      </div>
    </form>
  )
}

export function AporteForm({ contaId }: { contaId: string }) {
  const [estado, formAction, pendente] = useActionState(lancarAporte, {})
  const envio2 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio2} className="grid gap-3">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="conta_id" value={contaId} />
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <div className="grid gap-1.5">
          <Label htmlFor="valor">Valor do aporte *</Label>
          <Input
            id="valor"
            name="valor"
            inputMode="decimal"
            placeholder="0,00"
            required
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="descricao">Descrição</Label>
          <Input
            id="descricao"
            name="descricao"
            placeholder="Verba de julho, reforço para o evento…"
          />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        O valor fica aguardando a confirmação de recebimento do responsável —
        só depois a verba é liberada e a conta abre.
      </p>
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Lançar aporte
        </Button>
      </div>
    </form>
  )
}

export function DecisaoPrestacao({
  contaId,
  prestacaoId,
  diferenca = null,
}: {
  contaId: string
  prestacaoId: string
  /** Declarado × saldo do sistema; null quando bate. */
  diferenca?: string | null
}) {
  const [aprovar, aprovarAction, aprovando] = useActionState(
    aprovarPrestacao,
    {}
  )
  const envio4 = useEnvioFormulario(aprovarAction, aprovar, {
    antes: (e) => {
        confirmarEnvio(
          e,
          `Aprovar a prestação de contas? ${diferenca ? `${diferenca}. Fica registrada no acerto. ` : ""}O saldo remanescente vira acerto e a conta FECHA até o próximo aporte.`
        )
      },
  })
  const [rejeitar, rejeitarAction, rejeitando] = useActionState(
    rejeitarPrestacao,
    {}
  )
  const envio5 = useEnvioFormulario(rejeitarAction, rejeitar, {
    antes: (e) => {
        confirmarEnvio(e, "Rejeitar a prestação? A conta volta a ficar aberta.")
      },
  })
  const erro = aprovar.erro ?? rejeitar.erro

  return (
    <div className="grid gap-3">
      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}
      {diferenca && (
        <Alert variant="warning">
          <AlertDescription>
            {diferenca}. Para aprovar assim, explique na observação: a diferença
            e a explicação ficam no acerto e no histórico. Se for perda, registre
            antes na ocorrência; se for erro, rejeite a prestação.
          </AlertDescription>
        </Alert>
      )}
      <form
        action={aprovarAction} {...envio4}
        className="grid gap-2"
      >
        <input type="hidden" name="conta_id" value={contaId} />
        <input type="hidden" name="prestacao_id" value={prestacaoId} />
        <div className="grid gap-1.5">
          <Label htmlFor="observacao_financeiro">
            Observação da conferência{diferenca ? " *" : ""}
          </Label>
          <Input
            id="observacao_financeiro"
            name="observacao_financeiro"
            required={Boolean(diferenca)}
            placeholder="Dinheiro e notas conferidos…"
          />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="submit" size="sm" disabled={aprovando}>
            {aprovando ? <Loader2 className="animate-spin" /> : <Check />}
            Aprovar e fechar a conta
          </Button>
        </div>
      </form>
      <form
        action={rejeitarAction} {...envio5}
        className="grid gap-2 border-t pt-3"
      >
        <input type="hidden" name="conta_id" value={contaId} />
        <input type="hidden" name="prestacao_id" value={prestacaoId} />
        <div className="grid gap-1.5">
          <Label htmlFor="motivo_rejeicao">Motivo da rejeição *</Label>
          <Input
            id="motivo_rejeicao"
            name="observacao_financeiro"
            placeholder="Falta o comprovante da compra X…"
          />
        </div>
        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={rejeitando}
            className="text-destructive hover:text-destructive"
          >
            {rejeitando ? <Loader2 className="animate-spin" /> : <X />}
            Rejeitar prestação
          </Button>
        </div>
      </form>
    </div>
  )
}

export function OcorrenciaAtualizar({
  contaId,
  ocorrenciaId,
}: {
  contaId: string
  ocorrenciaId: string
}) {
  const [estado, formAction, pendente] = useActionState(atualizarOcorrencia, {})
  const envio3 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio3} className="grid gap-2 border-t pt-3">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="conta_id" value={contaId} />
      <input type="hidden" name="ocorrencia_id" value={ocorrenciaId} />
      <div className="grid gap-2 sm:grid-cols-[11rem_1fr_9rem]">
        <div className="grid gap-1.5">
          <Label htmlFor={`sit-${ocorrenciaId}`}>Situação</Label>
          <SelectNativo
            id={`sit-${ocorrenciaId}`}
            name="situacao"
            defaultValue="em_investigacao"

          >
            <option value="em_investigacao">Em investigação</option>
            <option value="resolvida">Resolvida</option>
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`res-${ocorrenciaId}`}>Parecer / resolução</Label>
          <Input
            id={`res-${ocorrenciaId}`}
            name="resolucao"
            placeholder="O que foi apurado…"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`aj-${ocorrenciaId}`}>Perda apurada</Label>
          <Input
            id={`aj-${ocorrenciaId}`}
            name="ajuste_perda"
            inputMode="decimal"
            placeholder="0,00"
          />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        Ao resolver com “perda apurada”, o valor é debitado do extrato da
        conta como perda.
      </p>
      <div className="flex justify-end">
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Atualizar ocorrência
        </Button>
      </div>
    </form>
  )
}

/**
 * Desativar/reativar. `falta`: o que resolver antes (dinheiro ou pendência na
 * conta); `podeAcertar`: a saída para quando o responsável não pode prestar contas.
 */
export function AlternarContaAtiva({
  contaId,
  ativa,
  falta = [],
  podeAcertar = false,
  saldo = 0,
}: {
  contaId: string
  ativa: boolean
  falta?: string[]
  podeAcertar?: boolean
  saldo?: number
}) {
  if (ativa && falta.length > 0) {
    return (
      <div className="grid gap-3 text-sm">
        <div>
          <p className="font-medium">Para desativar esta conta, falta:</p>
          <ul className="text-muted-foreground mt-1 list-disc pl-5">
            {falta.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
        {podeAcertar && (
          <details>
            <summary className="text-muted-foreground cursor-pointer">O responsável não pode mais fazer isso?</summary>
            <AcertarEDesativar contaId={contaId} saldo={saldo} />
          </details>
        )}
      </div>
    )
  }
  return <BotaoContaAtiva contaId={contaId} ativa={ativa} />
}

function AcertarEDesativar({ contaId, saldo }: { contaId: string; saldo: number }) {
  const [estado, formAction, pendente] = useActionState(alternarContaAtiva, {})
  const comSaldo = Math.round(saldo * 100) !== 0
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
      confirmarEnvio(
        e,
        comSaldo
          ? `Desativar a conta e acertar ${formatarMoeda(saldo)}? O saldo é zerado sem a prestação de contas do responsável. O acerto não se desfaz.`
          : "Desativar a conta com pendências? O aporte não confirmado é cancelado."
      )
    },
  })
  return (
    <form action={formAction} {...envio} className="mt-3 grid gap-3 rounded-lg border p-3">
      <input type="hidden" name="conta_id" value={contaId} />
      <input type="hidden" name="ativar" value="0" />
      <input type="hidden" name="acertar" value="1" />
      <p className="text-muted-foreground">
        Use só se a pessoa saiu ou está afastada, e depois de recolher o dinheiro.
        {comSaldo && <> O saldo de {formatarMoeda(saldo)} vira acerto no extrato.</>} Aporte ainda não confirmado é cancelado.
      </p>
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="motivo-desativar">O que foi feito com o dinheiro *</Label>
        <Input
          id="motivo-desativar"
          name="motivo"
          required
          minLength={5}
          maxLength={300}
          placeholder="Responsável desligado; dinheiro conferido e recolhido por…"
        />
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="sm" variant="destructive" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Power />}
          {comSaldo ? "Acertar e desativar" : "Desativar assim mesmo"}
        </Button>
      </div>
    </form>
  )
}

function BotaoContaAtiva({ contaId, ativa }: { contaId: string; ativa: boolean }) {
  const [estado, formAction, pendente] = useActionState(alternarContaAtiva, {})
  const envio6 = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
        confirmarEnvio(e, ativa
              ? "Desativar esta conta de caixa? Ela some das opções de pagamento."
              : "Reativar esta conta de caixa?")
      },
  })
  return (
    <form
      action={formAction} {...envio6}
      className="flex items-center justify-end gap-2"
    >
      <input type="hidden" name="conta_id" value={contaId} />
      <input type="hidden" name="ativar" value={ativa ? "0" : "1"} />
      {estado.erro && (
        <span className="text-destructive text-xs">{estado.erro}</span>
      )}
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        disabled={pendente}
        className={ativa ? "text-destructive hover:text-destructive" : ""}
      >
        {pendente ? <Loader2 className="animate-spin" /> : <Power />}
        {ativa ? "Desativar conta" : "Reativar conta"}
      </Button>
    </form>
  )
}
