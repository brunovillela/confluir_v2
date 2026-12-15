import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, QrCode, TriangleAlert } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { moeda } from "@/components/graficos/base"
import { ExportarXlsx } from "@/components/exportar-xlsx"
import { FalhaDeLeitura } from "@/components/falha-de-leitura"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { motivoSemAvisoDaCobranca, textoDaFaixa } from "@/lib/cobrancas-aviso"
import { competenciaAtual, indicadoresCobranca, listarCobrancas, obterConfigCobranca, recebedorPix, rotuloCompetencia } from "@/lib/db/cobrancas"
import { hojeSP } from "@/lib/db/comum"
import { configDoPortal } from "@/lib/db/portal-partes"
import { leiturasDaPagina } from "@/lib/falhas-de-leitura"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { moduloDaRota, podeAcessarModulo } from "@/lib/permissoes"

import { lerSituacaoCobranca, SITUACOES_COBRANCA } from "./filtro"
import { BaixaCobrancaBotoes, ConfigCobrancaForm, DesfazerBaixaCobranca, GerarCobrancasForm } from "./forms"
import { SelectNativo } from "@/components/ui/select-nativo"

export const metadata: Metadata = { title: "Cobranças da contribuição — Confluir" }

/** Contribuição de quem paga por Pix: configuração, geração por competência e baixa (onda 5, A3). */
export default async function CobrancasPage({ searchParams }: { searchParams: Promise<{ competencia?: string; situacao?: string }> }) {
  const sessao = await requirePermissao("filiacao_receitas", ["filiacao_gestao"])
  const sp = await searchParams
  const situacao = lerSituacaoCobranca(sp.situacao)
  const leituras = leiturasDaPagina("cobranças")
  const [config, recebedor, ind, lista, portal] = await Promise.all([
    obterConfigCobranca(),
    recebedorPix(),
    leituras.ler("os números das cobranças", indicadoresCobranca(), null),
    listarCobrancas({ competencia: sp.competencia, situacao }),
    // Na dúvida (leitura falhou), sem faixa: a parte vale.
    configDoPortal().catch(() => null),
  ])
  const hoje = hojeSP()
  // Contribuição desabilitada ou portal fora do ar: a geração segue, mas o
  // aviso não chega (ou fica só no sino). A faixa avisa antes do clique, para
  // quem gera (Receitas) e que talvez não abra a Área do associado.
  const motivo = motivoSemAvisoDaCobranca(
    portal ? { contribuicao: portal.partes.contribuicao.estado, portal: portal.partes.portal.estado } : null
  )
  // A Contribuição desabilitada vem antes no motivo, mas o portal também fora
  // do ar muda o remédio: suspender a Contribuição não basta, porque o
  // associado não entra para ver o QR e nenhum e-mail sai.
  const portalTambemForaDoAr = motivo === "contribuicao_desabilitada" && portal?.partes.portal.estado === "desabilitada"
  const faixa = motivo ? textoDaFaixa(motivo, portalTambemForaDoAr) : null
  const retorno = faixa && portal ? portal.partes[faixa.parte].retornoPrevisto : null
  const volta = retorno ? ` (volta em ${formatarData(retorno)})` : ""
  // O link para mudar só para quem abre a Área do associado (filiacao_gestao),
  // como no Atendimento; os demais leem a quem pedir.
  const AREA = "/painel/filiados/area-do-associado"
  const moduloArea = moduloDaRota(AREA)
  const podeMudar = !moduloArea || podeAcessarModulo(sessao.permissoes, moduloArea)

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/filiados">
            <ArrowLeft />
            Filiados
          </Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <QrCode className="text-muted-foreground size-5" />
          <h1 className="text-2xl font-semibold tracking-tight">Cobranças da contribuição</h1>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          Para quem paga por Pix: uma cobrança por mês com QR Code e copia e cola no portal. A baixa vem do extrato (conciliação) ou daqui, e vira recebimento na remessa da competência.
        </p>
      </div>

      {!config.disponivel ? (
        <Alert>
          {/* Falta aplicar supabase/filiacao-cobrancas.sql. */}
          <AlertDescription>A cobrança da filiação ainda não está ativada nesta instalação. Avise o suporte do Confluir.</AlertDescription>
        </Alert>
      ) : (
        <>
          <FalhaDeLeitura falhas={leituras.falhas} />
          {"erro" in recebedor && (
            <Alert>
              <AlertDescription>{recebedor.erro}</AlertDescription>
            </Alert>
          )}
          {faixa && (
            <Alert variant="warning">
              <TriangleAlert aria-hidden />
              <AlertTitle>
                {faixa.titulo}
                {volta}
              </AlertTitle>
              <AlertDescription>
                {faixa.texto}{" "}
                {podeMudar ? (
                  faixa.parte === "contribuicao" && portalTambemForaDoAr ? (
                    <>
                      Avise por outro canal. Para o associado ver o QR e receber os avisos, suspender a Contribuição não basta:
                      ponha também o portal no ar, em{" "}
                      <Link href={`${AREA}#parte-portal`} className="underline underline-offset-2">
                        Filiados › Área do associado
                      </Link>
                      .
                    </>
                  ) : faixa.parte === "contribuicao" ? (
                    <>
                      Avise por outro canal ou mude a Contribuição para suspensa em{" "}
                      <Link href={`${AREA}#parte-contribuicao`} className="underline underline-offset-2">
                        Filiados › Área do associado
                      </Link>
                      : suspensa, o QR continua no portal e os avisos saem.
                    </>
                  ) : (
                    <>
                      Se for urgente, avise por outro canal. Para pôr o portal no ar de novo, use{" "}
                      <Link href={`${AREA}#parte-portal`} className="underline underline-offset-2">
                        Filiados › Área do associado
                      </Link>
                      .
                    </>
                  )
                ) : (
                  faixa.semAcesso
                )}
              </AlertDescription>
            </Alert>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TileIndicador rotulo="Abertas" valor={ind ? String(ind.abertas) : "—"} nota={ind ? moeda(ind.valorAberto) : "não carregou"} />
            <TileIndicador rotulo="Vencidas" valor={ind ? String(ind.vencidas) : "—"} nota="abertas após o vencimento" subirEhBom={false} />
            <TileIndicador rotulo="Pagas em 30 dias" valor={ind ? String(ind.pagas30d) : "—"} nota={ind ? moeda(ind.valorPago30d) : "não carregou"} />
            <TileIndicador rotulo="Recebedor Pix" valor={"erro" in recebedor ? "—" : recebedor.chave.length > 14 ? `${recebedor.chave.slice(0, 12)}…` : recebedor.chave} nota={"erro" in recebedor ? "sem chave" : `${recebedor.nome} · ${recebedor.cidade}`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Configuração</CardTitle>
                <CardDescription className="text-xs">Valor padrão, dia do vencimento e geração automática no dia 1.</CardDescription>
              </CardHeader>
              <CardContent>
                <ConfigCobrancaForm config={config} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Gerar competência</CardTitle>
                <CardDescription className="text-xs">Cria a cobrança de quem ainda não tem e avisa o filiado (sino e e-mail). Pode rodar mais de uma vez.</CardDescription>
              </CardHeader>
              <CardContent>
                <GerarCobrancasForm competencia={sp.competencia ?? competenciaAtual()} />
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ExportarXlsx href="/painel/filiados/cobrancas/exportar" />
            {SITUACOES_COBRANCA.map((s) => (
              <Button key={s.valor} variant={s.valor === situacao ? "default" : "outline"} size="sm" asChild>
                <Link href={`/painel/filiados/cobrancas?situacao=${s.valor}${sp.competencia ? `&competencia=${sp.competencia}` : ""}`}>{s.rotulo}</Link>
              </Button>
            ))}
            {lista.competencias.length > 0 && (
              <form className="ml-auto flex items-center gap-2 text-xs">
                <input type="hidden" name="situacao" value={situacao} />
                <SelectNativo name="competencia" defaultValue={sp.competencia ?? ""} className="w-auto text-xs md:text-xs">
                  <option value="">Todas as competências</option>
                  {lista.competencias.map((c) => (
                    <option key={c} value={c}>
                      {rotuloCompetencia(c)}
                    </option>
                  ))}
                </SelectNativo>
                <Button type="submit" size="sm" variant="outline">
                  Filtrar
                </Button>
              </form>
            )}
          </div>

          <Card>
            <CardContent>
              {lista.cobrancas.length === 0 ? (
                <p className="text-muted-foreground py-6 text-sm">Nenhuma cobrança com esses filtros.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Competência</TableHead>
                      <TableHead>Filiado</TableHead>
                      <TableHead>Vencimento</TableHead>
                      <TableHead className="text-right">Valor</TableHead>
                      <TableHead>txid</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.cobrancas.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="tabular-nums">{rotuloCompetencia(c.competencia)}</TableCell>
                        <TableCell>
                          <Link href={`/painel/filiados/${c.filiacaoId}`} className="underline-offset-4 hover:underline">
                            {c.nome ?? c.cpf ?? "—"}
                          </Link>
                        </TableCell>
                        <TableCell className={c.vencida ? "text-destructive" : "text-muted-foreground"}>{formatarData(c.vencimento)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatarMoeda(c.valor)}
                          {c.valorPago !== null && Math.abs(c.valorPago - c.valor) >= 0.005 && <span className="text-muted-foreground block text-xs">pago {formatarMoeda(c.valorPago)}</span>}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{c.txid}</TableCell>
                        <TableCell>
                          <Badge variant={c.situacao === "paga" ? "success" : c.situacao === "cancelada" ? "outline" : c.vencida ? "destructive" : "secondary"}>
                            {c.situacao === "paga" ? `paga${c.pagoEm ? ` em ${formatarData(c.pagoEm)}` : ""}` : c.vencida ? "vencida" : c.situacao}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {c.situacao === "aberta" && <BaixaCobrancaBotoes cobrancaId={c.id} valor={c.valor} hoje={hoje} />}
                          {c.situacao === "paga" && <DesfazerBaixaCobranca cobrancaId={c.id} />}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  )
}
