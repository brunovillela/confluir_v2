import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { CabecalhoFuncionario } from "@/components/pessoal/cabecalho-funcionario"
import { NavegacaoRegistro } from "@/components/pessoal/navegacao-registro"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { SituacaoReembolsoBadge } from "@/components/reembolsos"
import { requirePermissao } from "@/lib/auth"
import { urlArquivoPessoal } from "@/lib/db/pessoal"
import { funcionarioDaArea } from "@/lib/db/pessoal-area"
import { buscarReembolso, listarTiposReembolso, listarReembolsos, usoDoTetoNoPeriodo } from "@/lib/db/reembolsos"
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { porcentagemTexto } from "@/lib/reembolsos-calculo"
import { recorteDaLista, urlNaLista } from "@/lib/lista-estado"

import { AvaliacaoReembolsoForm, MarcarPagoBotao } from "./avaliacao-form"

export const metadata: Metadata = {
  title: "Solicitação de reembolso — Confluir",
}

function valorTexto(v: number | null): string {
  if (v === null) return ""
  return v.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function Campo({
  rotulo,
  children,
  colSpan,
}: {
  rotulo: string
  children: React.ReactNode
  colSpan?: boolean
}) {
  return (
    <div className={colSpan ? "sm:col-span-2" : undefined}>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  )
}

export default async function ReembolsoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  /** de: "solicitacoes" (aba Solicitações); sem ele, volta ao funcionário. */
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const sessao = await requirePermissao("pessoal_gestao", ["pessoal_reembolsos"])

  const { id } = await params
  const sp = await searchParams
  const { salvo, de } = sp
  // O "Ver" da lista traz o recorte dela (página, filtros) junto do ?de=:
  // o voltar e o anterior/próximo o mantêm.
  const recorte = recorteDaLista(sp)
  const reembolso = await buscarReembolso(id)
  if (!reembolso) notFound()

  const { tipos } = await listarTiposReembolso()
  const tipo = tipos.find((t) => t.id === reembolso.tipo_id) ?? null
  // Teto por mês/ano (30/11/2026): quanto dele já foi usado no período.
  const usoTeto = reembolso.situacao === "aguardando" ? await usoDoTetoNoPeriodo(reembolso, tipo ?? undefined).catch(() => null) : null
  const reembolsavel =
    usoTeto && reembolso.valorReembolsavel !== null ? Math.min(reembolso.valorReembolsavel, usoTeto.restante) : reembolso.valorReembolsavel
  // A conta do ACT por extenso: porcentagem da despesa, limitada ao teto.
  const bruto = (reembolso.valor_solicitado ?? 0) * (tipo?.proporcao ?? 1)
  const calculo = [
    `${porcentagemTexto(tipo?.proporcao ?? 1)} de ${formatarMoeda(reembolso.valor_solicitado)}`,
    tipo?.valor_limite != null && bruto > tipo.valor_limite
      ? `limitado ao teto de ${formatarMoeda(tipo.valor_limite)}`
      : null,
  ]
    .filter(Boolean)
    .join(", ")
  const comprovante = await urlArquivoPessoal(reembolso.comprovante_url)
  const fid = reembolso.funcionario_id
  const funcionario = fid ? await funcionarioDaArea(fid) : null
  const solicitadaEm = `solicitada em ${formatarDataHora(reembolso.created_at)}`
  const voltar =
    de === "solicitacoes" || !fid
      ? {
          href: urlNaLista("/painel/pessoal/reembolsos", recorte, { aba: "solicitacoes", de: null }, `registro-${id}`),
          rotulo: "Solicitações de reembolso",
        }
      : { href: `/painel/pessoal/reembolsos/funcionario/${fid}`, rotulo: reembolso.funcionarioNome ?? "Funcionário" }
  // Anterior/próximo: os pedidos do mesmo funcionário, do mais antigo ao mais recente.
  const daPessoa = fid
    ? (await listarReembolsos()).reembolsos.filter((x) => x.funcionario_id === fid).reverse()
    : []
  const iP = daPessoa.findIndex((x) => x.id === id)
  const destino = (x: (typeof daPessoa)[number] | undefined) =>
    x
      ? {
          href: urlNaLista(`/painel/pessoal/reembolsos/${x.id}`, recorte),
          rotulo: `${x.tipoNome ?? "Reembolso"} · ${formatarDataHora(x.created_at).slice(0, 10)}`,
        }
      : null

  return (
    <>
      <RotuloTrilha valores={{ [id]: "Solicitação de reembolso" }} />
      <Button variant="ghost" size="sm" asChild className="-ml-2 mb-1 self-start">
        <Link href={voltar.href}>
          <ArrowLeft />
          {voltar.rotulo}
        </Link>
      </Button>
      {funcionario ? (
        <CabecalhoFuncionario
          funcionario={funcionario}
          area="reembolsos"
          permissoes={sessao.permissoes}
          titulo={`${funcionario.nome} — reembolso de ${formatarDataHora(reembolso.created_at).slice(0, 10)}`}
        />
      ) : (
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">Solicitação de reembolso</h1>
            <SituacaoReembolsoBadge situacao={reembolso.situacao} />
          </div>
          <p className="text-muted-foreground mt-1 text-xs">
            {reembolso.funcionarioNome ?? "(sem nome)"} · {solicitadaEm}
          </p>
        </div>
      )}

      {daPessoa.length > 1 && (
        <NavegacaoRegistro
          eixos={[
            {
              titulo: `Pedidos do funcionário (${iP + 1} de ${daPessoa.length})`,
              anterior: destino(daPessoa[iP - 1]),
              proximo: destino(daPessoa[iP + 1]),
            },
          ]}
        />
      )}

      {salvo === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>
            Avaliação registrada — o funcionário foi notificado.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            Dados da solicitação
            {funcionario && <SituacaoReembolsoBadge situacao={reembolso.situacao} />}
          </CardTitle>
          {funcionario && <CardDescription>{solicitadaEm}</CardDescription>}
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Funcionário">
              {reembolso.funcionario_id ? (
                <Link
                  href={`/painel/pessoal/reembolsos/funcionario/${reembolso.funcionario_id}`}
                  className="hover:underline"
                >
                  {reembolso.funcionarioNome ?? "(sem nome)"}
                </Link>
              ) : (
                "—"
              )}
            </Campo>
            <Campo rotulo="Tipo (ACT)">
              {reembolso.tipoNome ?? "—"}
              {tipo && (
                <span className="text-muted-foreground">
                  {" "}
                  · paga {porcentagemTexto(tipo.proporcao)}
                  {tipo.valor_limite != null ? ` · teto ${formatarMoeda(tipo.valor_limite)}` : " · sem teto"}
                </span>
              )}
            </Campo>
            <Campo rotulo="Data da despesa">
              {reembolso.despesa_paga_em ? formatarData(reembolso.despesa_paga_em) : "—"}
            </Campo>
            <Campo rotulo="Valor da despesa">
              <span className="font-medium">
                {formatarMoeda(reembolso.valor_solicitado)}
              </span>
            </Campo>
            <Campo rotulo="Reembolsável pelo ACT">
              <span className="font-medium">{formatarMoeda(reembolsavel)}</span>
              <span className="text-muted-foreground text-xs"> · {calculo}</span>
              {usoTeto && (
                <span className="text-muted-foreground block text-xs">
                  Teto por {usoTeto.periodo === "mes" ? "mês" : "ano"}: já aprovados {formatarMoeda(usoTeto.usado)} em {usoTeto.rotulo}; restam{" "}
                  {formatarMoeda(usoTeto.restante)}.
                </span>
              )}
            </Campo>
            <Campo rotulo="Comprovante">
              {comprovante ? (
                <a
                  href={comprovante}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary inline-flex items-center gap-1 hover:underline"
                >
                  Abrir <ExternalLink className="size-3.5" />
                </a>
              ) : (
                "—"
              )}
            </Campo>
            <Campo rotulo="Descrição" colSpan>
              <span className="whitespace-pre-wrap">
                {reembolso.descricao ?? "—"}
              </span>
            </Campo>
          </dl>
        </CardContent>
      </Card>

      {reembolso.situacao === "aguardando" ? (
        <AvaliacaoReembolsoForm
          reembolsoId={reembolso.id}
          valorReembolsavelTexto={valorTexto(reembolsavel)}
          calculoTexto={calculo}
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Avaliação e pagamento</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Avaliador">
                {reembolso.avaliadorNome ?? "—"}
              </Campo>
              <Campo rotulo="Avaliada em">
                {formatarDataHora(reembolso.avaliacao_data)}
              </Campo>
              <Campo rotulo="Valor aprovado">
                <span className="font-medium">
                  {formatarMoeda(reembolso.valor_aprovado)}
                </span>
              </Campo>
              <Campo rotulo="Contracheque de referência">
                {[reembolso.pagamento_mes, reembolso.pagamento_ano]
                  .filter(Boolean)
                  .join("/") || "A definir"}
              </Campo>
              {reembolso.avaliacao_observacao && (
                <Campo rotulo="Observação" colSpan>
                  <span className="whitespace-pre-wrap">
                    {reembolso.avaliacao_observacao}
                  </span>
                </Campo>
              )}
              {reembolso.pago_em && (
                <Campo rotulo="Pago em">
                  {formatarData(reembolso.pago_em)}
                </Campo>
              )}
            </dl>

            {reembolso.situacao === "aprovado" && (
              <MarcarPagoBotao reembolsoId={reembolso.id} />
            )}
          </CardContent>
        </Card>
      )}
    </>
  )
}
