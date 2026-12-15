import { BadgeCheck } from "lucide-react"

import { AcoesConta, CancelarPedido, IncluirConta } from "@/app/painel/perfil/dados-bancarios/contas-form"
import { camposAlterados, ContaBancariaResumo, SituacaoAlteracaoBadge } from "@/components/conta-bancaria-resumo"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { lerDocumentoTitular } from "@/lib/cpf"
import type { AlteracaoDadosBancarios, MinhaConta } from "@/lib/db/meus-dados-bancarios"
import { formatarData } from "@/lib/formato"

import { cancelarMeuPedidoContaAction, excluirMinhaContaAction, pedirMinhaContaAction } from "./actions"

const ACOES = { pedir: pedirMinhaContaAction, excluir: excluirMinhaContaAction, cancelar: cancelarMeuPedidoContaAction }

/** Meu cadastro → Conta bancária: o filiado pede e o Financeiro confirma. */
export function MinhasContas({
  cpf,
  contas,
  alteracoes,
  podeEditar,
  podeCancelar = podeEditar,
  espera,
}: {
  cpf: string
  contas: MinhaConta[]
  alteracoes: AlteracaoDadosBancarios[]
  /** Incluir, alterar e excluir (pedidos novos ao Financeiro). */
  podeEditar: boolean
  /** Cancelar um pedido já feito: continua com o primeiro acesso pendente. */
  podeCancelar?: boolean
  /** Por que não dá para pedir agora (primeiro acesso pendente), no lugar dos botões. */
  espera?: string | null
}) {
  const titular = lerDocumentoTitular(cpf).documento
  const novas = alteracoes.filter((a) => a.acao === "incluir" && a.situacao === "aguardando")
  // Só a última decisão: uma recusa antiga, já refeita, não interessa mais.
  const ultima = alteracoes[0]
  const recusada = ultima?.situacao === "recusada" ? ultima : null
  return (
    <Card id="conta-bancaria" className="scroll-mt-20">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>Conta bancária</CardTitle>
        <CardDescription>
          Onde a entidade deposita reembolsos e outros valores a receber. O que você incluir ou mudar vai ao Financeiro e
          só vale depois que ele confirmar.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {recusada && (
          <p className="text-destructive text-sm">
            O último pedido foi recusado{recusada.decididaEm ? ` em ${formatarData(recusada.decididaEm)}` : ""}
            {recusada.motivo ? `: ${recusada.motivo}` : "."}
          </p>
        )}
        {contas.length === 0 && novas.length === 0 && (
          <p className="text-muted-foreground text-sm">Você ainda não tem conta cadastrada.</p>
        )}
        {contas.map((c) => (
          <div key={c.id} className="grid gap-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{c.banco ?? (c.pix ? "Chave Pix" : "Conta")}</span>
              {c.principal && <Badge variant="secondary">Principal</Badge>}
              {c.ciente && (
                <Badge variant="success">
                  <BadgeCheck />
                  Confirmada em {formatarData(c.ciente.em)}
                </Badge>
              )}
            </div>
            <ContaBancariaResumo conta={c} />
            {c.pendente ? (
              <div className="border-warning/40 bg-warning/5 grid gap-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-warning-fg text-sm font-medium">
                    {c.pendente.acao === "excluir" ? "Exclusão" : "Alteração"} aguardando o Financeiro
                  </span>
                  {podeCancelar && <CancelarPedido id={c.pendente.id} acoes={ACOES} />}
                </div>
                {c.pendente.acao === "alterar" && (
                  <ContaBancariaResumo conta={c.pendente.dados} destaque={camposAlterados(c, c.pendente.dados)} />
                )}
              </div>
            ) : (
              podeEditar && (
                <AcoesConta contaId={c.id} valores={c} principal={c.principal} titularSugerido={titular} acoes={ACOES} />
              )
            )}
          </div>
        ))}
        {novas.map((a) => (
          <div key={a.id} className="border-warning/40 grid gap-3 rounded-lg border border-dashed p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">
                Conta nova <SituacaoAlteracaoBadge situacao="aguardando" />
              </span>
              {podeCancelar && <CancelarPedido id={a.id} acoes={ACOES} />}
            </div>
            <ContaBancariaResumo conta={a.dados} />
          </div>
        ))}
        {podeEditar && <IncluirConta titularSugerido={titular} acoes={ACOES} />}
        {espera && <p className="text-muted-foreground text-sm">{espera}</p>}
      </CardContent>
    </Card>
  )
}
