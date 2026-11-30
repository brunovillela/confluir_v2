import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ClipboardCheck } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import {
  alcadaDoUsuario,
  listarOrdensParaAvaliacao,
  type OrdemParaAvaliacao,
} from "@/lib/db/compras"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { aprovadoresEAvisos } from "@/lib/db/aprovadores-avisos"
import { podeAcessar } from "@/lib/permissoes"

import { ApontamentosAuditoria } from "./apontamentos-auditoria"
import { AvaliacaoOrdemForm } from "./avaliacao-ordem-form"
import { pedirAvisoAprovacaoAction } from "./actions"

export const metadata: Metadata = {
  title: "Avaliações de ordens — Confluir",
}

function DadosOrdem({ ordem }: { ordem: OrdemParaAvaliacao }) {
  return (
    <div className="min-w-0 flex-1 basis-64">
      <p className="text-sm font-medium">
        {ordem.processo_compra_id ? (
          <Link
            href={`/painel/compras/${ordem.processo_compra_id}`}
            className="text-primary tabular-nums hover:underline"
          >
            {ordem.codigo ?? "(sem código)"}
          </Link>
        ) : (
          <span className="tabular-nums">{ordem.codigo ?? "(sem código)"}</span>
        )}
        {ordem.favorecidoNome && <> — {ordem.favorecidoNome}</>}
        {ordem.tipo && (
          <Badge variant="outline" className="text-muted-foreground ml-2 align-middle">
            {ordem.tipo}
          </Badge>
        )}
        {ordem.aposEstorno && (
          <Badge
            variant="outline"
            className="border-warning/50 text-warning-fg ml-2 align-middle"
            title={`Estorno: ${ordem.aposEstorno.motivo}${ordem.aposEstorno.correcao ? ` — Correção: ${ordem.aposEstorno.correcao}` : ""}`}
          >
            Reenviada após estorno
          </Badge>
        )}
      </p>
      <p className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 text-xs">
        <span className="block w-full truncate" title={ordem.produto ?? ordem.descricao ?? undefined}>
          {ordem.produto ?? ordem.descricao ?? "—"}
        </span>
        {ordem.departamentoNome && <span>{ordem.departamentoNome}</span>}
        {ordem.vencimento && <span>vence {formatarData(ordem.vencimento)}</span>}
        {ordem.forma_pagamento && <span>{ordem.forma_pagamento}</span>}
        <a
          href={`/painel/financeiro/ordens/${ordem.id}/extrato`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline"
        >
          Extrato (PDF)
        </a>
      </p>
      <ApontamentosAuditoria apontamentos={ordem.apontamentos} />
    </div>
  )
}

export default async function AvaliacoesComprasPage({
  searchParams,
}: {
  searchParams: Promise<{ salvo?: string; pedido?: string }>
}) {
  const sessao = await requirePermissao("aquisicoes_avaliacoes")
  const { salvo, pedido } = await searchParams
  const alcada = alcadaDoUsuario(sessao.permissoes)
  const ehGestao = podeAcessar(sessao.permissoes, "gestao_sistema")
  const [{ dentroDaAlcada, acimaDaAlcada }, aprovadores] = await Promise.all([
    listarOrdensParaAvaliacao(alcada, sessao.permissoes as Record<string, unknown>),
    // Quem aprova e por onde recebe o aviso (30/11/2026): o próprio, sempre;
    // a lista de todos, só para a gestão.
    aprovadoresEAvisos().catch(() => []),
  ])
  const eu = aprovadores.find((a) => a.id === sessao.usuario.id)
  const semAviso = aprovadores.filter((a) => a.canais.length === 0)

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/compras">
            <ArrowLeft />
            Aquisição
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          Avaliações de ordens
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Ordens de pagamento em autorização, de todas as origens — a alçada é
          pelo valor ·{" "}
          {alcada > 0
            ? `sua alçada: até ${formatarMoeda(alcada)}`
            : "você não tem alçada de aprovação definida"}
        </p>
      </div>

      {salvo === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Avaliação registrada.</AlertDescription>
        </Alert>
      )}
      {alcada === 0 && (
        <Alert variant="warning">
          <AlertDescription>
            Sua alçada de aprovação (campo <code>alcada_aprovacao</code> em
            permissões) está zerada — peça à gestão para definir um limite.
          </AlertDescription>
        </Alert>
      )}

      {eu && eu.canais.length === 0 && (
        <Alert variant="warning">
          <AlertDescription>
            Você não recebe aviso quando uma ordem entra na sua alçada ou vence sem autorização.{" "}
            <Link href="/painel/perfil/avisos" className="font-medium underline">
              Ligar em Meu perfil → Avisos
            </Link>{" "}
            (&quot;Ordem de pagamento entrou na sua alçada&quot;, no Telegram, e-mail ou celular).
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Na sua alçada</CardTitle>
          <CardDescription>
            Aprovar move a ordem para &quot;A pagar&quot;; devolver marca
            &quot;Aguardando informações&quot; com o motivo.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {dentroDaAlcada.length === 0 ? (
            <p className="text-muted-foreground py-4 text-center text-sm">
              <ClipboardCheck className="mx-auto mb-2 size-5" />
              Nenhuma ordem aguardando a sua aprovação.
            </p>
          ) : (
            dentroDaAlcada.map((o) => (
              <div
                key={o.id}
                className="border-border flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <DadosOrdem ordem={o} />
                <div className="flex w-full min-w-0 flex-wrap items-center gap-3 sm:w-auto sm:shrink-0">
                  <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
                    {formatarMoeda(o.valor_inicial_cobranca)}
                  </span>
                  <AvaliacaoOrdemForm
                    ordemId={o.id}
                    valorTexto={formatarMoeda(o.valor_inicial_cobranca)}
                  />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {acimaDaAlcada.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Fora do seu alcance ({acimaDaAlcada.length})
            </CardTitle>
            <CardDescription>
              Visíveis como contexto — acima da sua alçada ou exigem uma
              permissão que você não tem; precisam de outro avaliador.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {acimaDaAlcada.map((o) => (
              <div
                key={o.id}
                className="border-border flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-md border p-3 opacity-75"
              >
                <div className="min-w-0">
                  <DadosOrdem ordem={o} />
                  {o.faltaPermissao && (
                    <p className="text-warning-fg mt-1 text-xs">
                      Precisa da permissão &quot;{o.faltaPermissao}&quot;
                      {alcada > 0 && o.valor_inicial_cobranca !== null && o.valor_inicial_cobranca > alcada
                        ? ", além de alçada maior"
                        : ""}
                      .
                    </p>
                  )}
                </div>
                <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
                  {formatarMoeda(o.valor_inicial_cobranca)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {ehGestao && aprovadores.length > 0 && (
        <Card id="avisos-aprovadores">
          <CardHeader>
            <CardTitle className="text-base">
              Aprovadores e avisos
              {semAviso.length > 0 && (
                <span className="text-warning-fg ml-2 text-sm font-normal">
                  · {semAviso.length} sem aviso
                </span>
              )}
            </CardTitle>
            <CardDescription>
              Quem tem alçada e por onde recebe o aviso de ordem na alçada e de ordem vencida sem autorização. Sem
              nenhum canal, a pessoa só fica sabendo se abrir o painel. Cada um liga o seu em Meu perfil → Avisos.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {pedido === "1" && (
              <p className="text-success-fg text-sm">Pedido enviado ao sino da pessoa.</p>
            )}
            {aprovadores.map((a) => (
              <div key={a.id} className="border-border flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{a.nome}</span>
                  <span className="text-muted-foreground text-xs">
                    {" "}
                    · alçada {formatarMoeda(a.alcada)}
                    {a.custeio ? " · custeio" : ""}
                    {a.contratos ? " · contratos" : ""}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  {a.canais.length > 0 ? (
                    a.canais.map((c) => (
                      <Badge key={c} variant="outline">
                        {c}
                      </Badge>
                    ))
                  ) : (
                    <>
                      <Badge variant="outline" className="border-warning/50 text-warning-fg">
                        Não recebe
                      </Badge>
                      <form action={pedirAvisoAprovacaoAction}>
                        <input type="hidden" name="usuario_id" value={a.id} />
                        <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-xs">
                          Pedir para ligar
                        </Button>
                      </form>
                    </>
                  )}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </>
  )
}
