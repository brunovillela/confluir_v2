import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Wallet } from "lucide-react"

import { ExtratoCaixa, SituacaoContaBadge } from "@/components/caixa"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { requireSessaoPainel } from "@/lib/auth"
import { resumoDosLembretes } from "@/lib/caixa-lembretes"
import { contaDoUsuario } from "@/lib/db/caixa"
import { lembretesDoUsuario } from "@/lib/db/caixa-lembretes"
import {
  bloqueioPrestacao,
  despesasParaReconhecer,
  reconhecimentosEmAberto,
} from "@/lib/db/caixa-reconhecimento"
import { diaEmSaoPaulo, formatarDataHora, formatarMoeda } from "@/lib/formato"

import { AvaliarDespesa } from "../despesas-caixa/formularios"
import { QuemEstaComDinheiro } from "./lembretes"
import { AcoesDoCaixa, ConfirmarAporte, DesfazerPrestacao } from "./meu-caixa-acoes"

export const metadata: Metadata = { title: "Meu caixa — Confluir" }

export default async function MeuCaixaPage({
  searchParams,
}: {
  searchParams: Promise<{ salvo?: string }>
}) {
  const sessao = await requireSessaoPainel()
  const { salvo } = await searchParams
  const { disponivel, detalhe } = await contaDoUsuario(sessao.usuario.id)

  if (!disponivel) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Meu caixa</h1>
        <Alert variant="destructive">
          {/* Falta aplicar supabase/caixa.sql. */}
          <AlertDescription>
            O caixa ainda não está ativado nesta instalação. Avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      </>
    )
  }

  if (!detalhe) {
    return (
      <>
        <div>
          <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
            <Link href="/painel">
              <ArrowLeft />
              Painel
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">Meu caixa</h1>
        </div>
        <Card>
          <CardContent className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-sm">
            <Wallet className="size-6" />
            <p>
              Você não tem uma conta de caixa. Quem autoriza contas é o
              Financeiro.
            </p>
          </CardContent>
        </Card>
      </>
    )
  }

  const { conta, extrato, prestacoes, ocorrencias } = detalhe
  // Despesas sem reconhecimento resolvido travam a prestação de contas.
  const [abertos, paraReconhecer, lembretes] = await Promise.all([
    reconhecimentosEmAberto(conta.id),
    despesasParaReconhecer(String(sessao.usuario.id)),
    // Acessório: se a leitura falhar, o caixa abre sem o quadro.
    lembretesDoUsuario(sessao.usuario.id).catch((e) => {
      console.error("lembretes do caixa:", e)
      return null
    }),
  ])
  const bloqueio = bloqueioPrestacao(abertos)
  const aportesPendentes = extrato.filter(
    (m) => m.tipo === "aporte" && m.situacao === "pendente"
  )
  const prestacaoAguardando = prestacoes.find(
    (p) => p.situacao === "aguardando"
  )
  const ultimaRejeitada = prestacoes.find((p) => p.situacao === "rejeitada")

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel">
            <ArrowLeft />
            Painel
          </Link>
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            Meu caixa — {conta.nome}
          </h1>
          <SituacaoContaBadge situacao={conta.situacao} ativa={conta.ativa} />
        </div>
        <div className="mt-3">
          <AcoesDoCaixa contaAberta={conta.situacao === "aberta"} bloqueio={bloqueio} ocorrencias={ocorrencias} comOutros={resumoDosLembretes(lembretes?.abertos ?? [])} />
        </div>
      </div>

      {salvo === "1" && (
        <Alert variant="success">
          <AlertDescription>Registro salvo.</AlertDescription>
        </Alert>
      )}

      {/* Saldo em destaque (padrão app de banco) */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardDescription>Saldo disponível</CardDescription>
            <Wallet className="text-muted-foreground size-4" />
          </div>
          <CardTitle className="text-4xl tabular-nums">
            {formatarMoeda(conta.saldo)}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-xs">
            {conta.situacao === "aberta"
              ? "Verba liberada para compras em dinheiro."
              : conta.situacao === "prestacao_pendente"
                ? "Conta travada — prestação de contas aguardando o Financeiro."
                : "Conta fechada — aguarde um novo aporte do Financeiro."}
          </p>
        </CardContent>
      </Card>

      {aportesPendentes.map((m) => (
        <Card key={m.id} className="border-warning/40">
          <CardHeader>
            <CardTitle className="text-base">
              Aporte aguardando a sua confirmação
            </CardTitle>
            <CardDescription>
              Lançado em {formatarDataHora(m.created_at)}
              {m.descricao && <> · {m.descricao}</>} — confirme apenas depois
              de receber o dinheiro em mãos. Se não recebeu (ou o valor está
              errado), recuse dizendo o motivo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ConfirmarAporte
              movimentacaoId={m.id}
              valor={formatarMoeda(m.valor)}
            />
          </CardContent>
        </Card>
      ))}

      {/* Compras lançadas por outras pessoas na conta: o dono aprova aqui
          (caixa de entrada e aviso apontam para #reconhecer). */}
      {paraReconhecer.lista.length > 0 && (
        <Card id="reconhecer" className="border-warning/40 scroll-mt-20">
          <CardHeader>
            <CardTitle className="text-base">
              Para reconhecer ({paraReconhecer.lista.length})
            </CardTitle>
            <CardDescription>
              Compras lançadas por outras pessoas no seu caixa. Reconheça se o
              dinheiro saiu mesmo dele. Se não reconhecer, diga o motivo: o
              valor volta ao saldo e quem lançou é avisado para transferir a
              compra para a conta certa.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {paraReconhecer.lista.map((d) => (
              <div
                key={d.id}
                className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <span className="tabular-nums">{formatarMoeda(d.valor)}</span>
                    <span className="text-muted-foreground font-normal">
                      · lançada por {d.lancadaPorNome ?? "—"}
                      {d.contaId !== conta.id && d.contaNome ? ` · ${d.contaNome}` : ""}
                    </span>
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {d.descricao ?? "—"}
                    {d.ordemCodigo ? ` · ordem ${d.ordemCodigo}` : ""} ·{" "}
                    {formatarDataHora(d.criadaEm)}
                  </p>
                </div>
                <AvaliarDespesa
                  id={d.id}
                  resumo={`de ${formatarMoeda(d.valor)} (${d.descricao ?? "sem descrição"})`}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {prestacaoAguardando && (
        <Alert variant="info">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Sua prestação de contas de{" "}
              {formatarDataHora(prestacaoAguardando.created_at)} está com o
              Financeiro para conferência. Enquanto o gestor não a avaliar,
              você pode desfazer o envio.
            </span>
            <DesfazerPrestacao prestacaoId={prestacaoAguardando.id} />
          </AlertDescription>
        </Alert>
      )}
      {!prestacaoAguardando && ultimaRejeitada?.observacao_financeiro && (
        <Alert variant="destructive">
          <AlertDescription>
            Última prestação rejeitada pelo Financeiro:{" "}
            {ultimaRejeitada.observacao_financeiro}
          </AlertDescription>
        </Alert>
      )}

      {lembretes && (
        <QuemEstaComDinheiro
          abertos={lembretes.abertos}
          devolvidos={lembretes.devolvidos}
          saldo={conta.saldo}
          hoje={diaEmSaoPaulo() ?? ""}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Extrato</CardTitle>
          <CardDescription>
            Aportes, compras e acertos com data e hora
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ExtratoCaixa extrato={extrato} podeReconhecer />
        </CardContent>
      </Card>
    </>
  )
}
