import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ArrowRight, Gavel, LifeBuoy, Megaphone, Plus, Scale, ScrollText } from "lucide-react"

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
import { hojeSP } from "@/lib/db/comum"
import { podeNaOposicao, regrasDaEntidade, requireOposicao } from "@/lib/db/oposicao-regras"
import { decisoesFaltando, ROTULO_SITUACAO_CAMPANHA, situacaoExibidaCampanha } from "@/lib/oposicao-constantes"
import { listarCampanhas } from "@/lib/db/oposicao"
import { formatarData } from "@/lib/formato"
import { fraseDoPrazo } from "@/lib/oposicao-acompanhamento"
import { EstadoVazio } from "@/components/estado-vazio"

export const metadata: Metadata = {
  title: "Oposição à contribuição assistencial — Confluir",
}

export default async function OposicaoPage() {
  const sessao = await requireOposicao("consultar")
  const [campanhas, entidade] = await Promise.all([listarCampanhas(), regrasDaEntidade()])
  const hoje = hojeSP()
  const faltamPadrao = decisoesFaltando(entidade.regras)
  const podeConfigurar = podeNaOposicao(sessao.permissoes, "configurar", entidade.regras.segregacao)

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/representacao">
            <ArrowLeft />
            Representação
          </Link>
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            Oposição à contribuição assistencial
          </h1>
          <div className="flex flex-wrap gap-2">
            {/* O link geral (o hub de cada trabalhador), 14/11/2026. */}
            <Button variant="outline" asChild>
              <Link href="/painel/representacao/oposicao/divulgacao">
                <Megaphone />
                Divulgação geral
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/painel/representacao/oposicao/atendimento">
                <LifeBuoy />
                Atendimento
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/painel/representacao/oposicao/carta">
                <ScrollText />
                Carta de oposição
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/painel/representacao/oposicao/decisoes">
                <Scale />
                Decisões jurídicas
              </Link>
            </Button>
            {podeConfigurar && (
              <Button asChild>
                <Link href="/painel/representacao/oposicao/nova">
                  <Plus />
                  Nova campanha
                </Link>
              </Button>
            )}
          </div>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          Campanhas de oposição vinculadas às fontes pagadoras e a fila de
          avaliação da Filiação.
        </p>
      </div>

      {faltamPadrao.length > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            A entidade ainda não definiu as decisões jurídicas padrão ({faltamPadrao.join("; ")}). Sem elas — aqui ou em
            cada campanha — nenhuma campanha abre.{" "}
            <Link href="/painel/representacao/oposicao/decisoes" className="font-medium underline">
              Definir agora
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {campanhas.length === 0 ? (
        <Card>
          <CardContent>
            <EstadoVazio>
              <Gavel className="mx-auto mb-2 size-5" />
              Nenhuma campanha de oposição cadastrada.
            </EstadoVazio>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {campanhas.map((c) => (
            <Link
              key={c.id}
              href={`/painel/representacao/oposicao/${c.id}`}
              className="group"
            >
              <Card className="group-hover:border-primary/40 h-full transition-colors">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base text-balance">
                      {c.nome ?? c.codigo ?? "(sem nome)"}
                    </CardTitle>
                    <Badge variant="secondary" className="whitespace-nowrap">
                      {ROTULO_SITUACAO_CAMPANHA[situacaoExibidaCampanha(c, hoje)] ?? c.situacao}
                    </Badge>
                  </div>
                  <CardDescription>
                    Prazo {formatarData(c.prazo_inicio)} –{" "}
                    {formatarData(c.prazo_fim)}
                    {c.situacao === "aberta" && fraseDoPrazo(c.prazo_inicio, c.prazo_fim, hoje) && (
                      <span className="text-foreground font-medium"> · {fraseDoPrazo(c.prazo_inicio, c.prazo_fim, hoje)}</span>
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center justify-between">
                    <span className="text-2xl font-semibold tabular-nums">
                      {c.totalOpositores.toLocaleString("pt-BR")}
                    </span>
                    <span className="text-primary flex items-center gap-1 text-sm group-hover:underline">
                      Ver opositores
                      <ArrowRight className="size-3.5" />
                    </span>
                  </div>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    opositores registrados
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
