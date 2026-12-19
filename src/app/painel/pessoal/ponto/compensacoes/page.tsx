import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { requireSessaoPainel } from "@/lib/auth"
import { AVISO_COMPENSACAO_INDISPONIVEL, compensacoesParaDecidir, ultimosSaldosBanco, type Compensacao } from "@/lib/db/ponto-compensacoes"
import { formatarData } from "@/lib/formato"
import { hhmm } from "@/lib/horas"
import { avisoSaldoCompensacao, rotuloSituacaoCompensacao, textoPeriodoCompensacao } from "@/lib/ponto-compensacao"
import { rotuloDia } from "@/lib/ponto-ocorrencias"

import { hojeSP } from "@/lib/db/comum"

import { DecidirCompensacaoForm, DesfazerCompensacaoForm } from "./forms"

export const metadata: Metadata = { title: "Compensações do banco de horas — Confluir" }

/**
 * PEDIDOS DE COMPENSAÇÃO DO BANCO DE HORAS (19/12/2026): o coordenador do
 * departamento (a equipe) ou a gestão do Pessoal (todos) autoriza ou recusa.
 * O saldo é só referência — o banco é controlado fora.
 */
export default async function CompensacoesPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const sessao = await requireSessaoPainel()
  const sp = await searchParams
  const { disponivel, papel, aguardando, decididas } = await compensacoesParaDecidir(sessao)
  if (!papel) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Compensações do banco de horas</h1>
        <Alert>
          <AlertDescription>
            Quem autoriza a compensação é o coordenador do departamento ou a gestão do Pessoal. Os seus pedidos estão em{" "}
            <Link href="/painel/perfil/ponto#compensacao" className="underline underline-offset-4">
              Meu perfil → Ponto
            </Link>
            .
          </AlertDescription>
        </Alert>
      </>
    )
  }
  const uid = String(sessao.usuario.id)
  const aba = sp.aba === "decididas" ? "decididas" : "aguardando"
  const lista = aba === "decididas" ? decididas : aguardando
  // O saldo de hoje (a referência gravada no pedido é a de quando foi pedido).
  const saldos = await ultimosSaldosBanco([...new Set(aguardando.map((c) => c.funcionarioId))]).catch(() => new Map())
  const depois = aguardando.filter((c) => c.informadaDepois).length
  const voltar = papel === "pessoal" ? { href: "/painel/pessoal/ponto", rotulo: "Controle de ponto" } : { href: "/painel?aba=coordenacao", rotulo: "Coordenação" }

  return (
    <>
      <RotuloTrilha valores={{ compensacoes: "Compensações" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={voltar.href}>
            <ArrowLeft />
            {voltar.rotulo}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Compensações do banco de horas</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Pedidos para não vir (o dia inteiro ou parte dele) abatendo o saldo positivo do banco. O saldo mostrado é o da última atualização do
          banco no sistema — só referência: sem saldo positivo, o banco fica negativo.
          {papel === "coordenador" && " Você vê a equipe dos departamentos que coordena."}
        </p>
      </div>

      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>{AVISO_COMPENSACAO_INDISPONIVEL}</AlertDescription>
        </Alert>
      )}

      <section className="grid gap-3 sm:grid-cols-3">
        <TileIndicador rotulo="Aguardando" valor={String(aguardando.length)} nota="pedidos a decidir" />
        <TileIndicador rotulo="Informados depois" valor={String(depois)} nota="dos aguardando: chegaram depois do início" />
        <TileIndicador rotulo="Decididos" valor={String(decididas.length)} nota="nos últimos 60 dias" />
      </section>

      <nav className="flex flex-wrap gap-1 border-b text-sm" aria-label="Situação">
        {(
          [
            ["aguardando", "Aguardando", aguardando.length],
            ["decididas", "Decididos", decididas.length],
          ] as const
        ).map(([chave, rotulo, n]) => (
          <Link
            key={chave}
            scroll={false}
            href={`?aba=${chave}`}
            className={`-mb-px border-b-2 px-3 py-2 ${chave === aba ? "border-primary font-medium" : "text-muted-foreground hover:text-foreground border-transparent"}`}
          >
            {rotulo}
            <span className="text-muted-foreground ml-1.5 text-xs tabular-nums">{n}</span>
          </Link>
        ))}
      </nav>

      {lista.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nada aqui.</p>
      ) : (
        <ul className="grid gap-3">
          {lista.map((c) => (
            <ItemCompensacao
              key={c.id}
              c={c}
              podeDecidir={c.situacao === "aguardando" && c.funcionarioId !== uid}
              // Desfazer (19/12/2026): só a gestão do Pessoal, nunca a própria.
              podeDesfazer={papel === "pessoal" && c.situacao === "autorizada" && c.funcionarioId !== uid}
              saldoHoje={saldos.get(c.funcionarioId) ?? null}
            />
          ))}
        </ul>
      )}
    </>
  )
}

function ItemCompensacao({
  c,
  podeDecidir,
  podeDesfazer,
  saldoHoje,
}: {
  c: Compensacao
  podeDecidir: boolean
  podeDesfazer: boolean
  saldoHoje: Compensacao["saldoReferencia"]
}) {
  const saldo = c.situacao === "aguardando" ? (saldoHoje ?? c.saldoReferencia) : c.saldoReferencia
  const aviso = avisoSaldoCompensacao(saldo, "da pessoa")
  return (
    <li className="grid gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{c.nome}</span>
        <span className="text-muted-foreground">
          · {rotuloDia(c.data)} · {textoPeriodoCompensacao(c)}
        </span>
        <Badge variant={c.situacao === "autorizada" ? "outline" : c.situacao === "aguardando" ? "secondary" : "warning"}>{rotuloSituacaoCompensacao(c)}</Badge>
        {c.informadaDepois && <Badge variant="warning">Informado depois da compensação</Badge>}
      </div>
      {c.observacao && <p className="text-sm">{c.observacao}</p>}
      <div className="text-muted-foreground text-xs">
        Pedido em {formatarData(c.solicitadoEm)}
        {saldo && (
          <>
            {" "}
            · saldo do banco: {hhmm(saldo.saldo70 + saldo.saldo100)}
            {saldo.remessa ? ` (${saldo.remessa})` : ""}
          </>
        )}
      </div>
      {aviso && <p className="text-warning-fg text-xs">{aviso}</p>}
      {c.decididoEm && (
        <div className="text-muted-foreground text-xs">
          {c.situacao === "recusada" ? "Recusada" : "Autorizada"} por {c.decididoPorNome ?? "—"} em {formatarData(c.decididoEm)}
          {c.decisaoObs ? `: ${c.decisaoObs}` : ""}
        </div>
      )}
      {podeDecidir && <DecidirCompensacaoForm id={c.id} />}
      {podeDesfazer && <DesfazerCompensacaoForm id={c.id} jaComecou={c.data <= hojeSP()} />}
    </li>
  )
}
