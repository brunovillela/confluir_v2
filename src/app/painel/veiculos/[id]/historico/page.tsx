import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Pencil, Search, Trash2, TriangleAlert, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Paginacao } from "@/components/paginacao"
import { requirePermissao } from "@/lib/auth"
import { buscarVeiculo, listarMovimentacoes } from "@/lib/db/veiculos"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { momentoBR } from "@/lib/veiculos-constantes"
import { lerPaginacao, paginar } from "@/lib/paginacao"
import { podeAcessar } from "@/lib/permissoes"
import { anomaliasDoUso } from "@/lib/veiculos-uso-anomalias"
import { ancoraDaLinha, enderecoDaLista, linkComVoltar } from "@/lib/voltar-lista"

import { CabecalhoVeiculo } from "../cabecalho-veiculo"
import { RolarParaLinha } from "@/components/rolar-para-linha"
import { IconeAbastecimentos } from "@/components/veiculos-cruzamento"
import { abastecimentosDosCondutores } from "@/lib/db/veiculos-cruzamento"
import { cruzarUsoEAbastecimentos, instanteAtual, kmNoTrajeto, periodoDoUso } from "@/lib/veiculos-cruzamento"

export const metadata: Metadata = { title: "Histórico de uso do veículo — Confluir" }

const SELECT =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"
const POR_PAGINA = 30

type Params = {
  de?: string
  ate?: string
  condutor?: string
  situacao?: string
  anomalia?: string
  pagina?: string
  porPagina?: string
  salvo?: string
  excluida?: string
  agendamento?: string
}

const dataISO = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "")

/** Histórico completo de retiradas e devoluções, com filtros e paginação. */
export default async function HistoricoVeiculoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Params>
}) {
  const sessao = await requirePermissao("veiculos", [
    "veiculos_gestao",
    "veiculos_recepcao",
  ])
  const gestor = podeAcessar(sessao.permissoes, "veiculos_gestao")
  const { id } = await params
  const brutos = await searchParams
  const veiculo = await buscarVeiculo(id)
  if (!veiculo) notFound()

  const de = dataISO(brutos.de)
  const ate = dataISO(brutos.ate)
  const condutor = brutos.condutor ?? ""
  const situacao =
    brutos.situacao === "abertas" || brutos.situacao === "encerradas"
      ? brutos.situacao
      : "todas"

  const todas = await listarMovimentacoes({ veiculoId: id, limite: 5000 })
  // Sobre o histórico inteiro (e não só o filtrado): a "volta anterior" de uma
  // saída pode estar fora do filtro.
  const anomalias = anomaliasDoUso(todas)
  const soAnomalias = brutos.anomalia === "com"

  // Condutores para o filtro: quem já saiu com este veículo.
  const condutores = [
    ...new Map(
      todas
        .filter((m) => m.condutor_id)
        .map((m) => [m.condutor_id as string, m.condutorNome ?? "(sem nome)"])
    ),
  ].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))

  const filtradas = todas.filter((m) => {
    if (de && (!m.data_retirada || m.data_retirada < de)) return false
    if (ate && (!m.data_retirada || m.data_retirada > ate)) return false
    if (condutor && m.condutor_id !== condutor) return false
    if (situacao === "abertas" && !m.aberta) return false
    if (situacao === "encerradas" && m.aberta) return false
    if (soAnomalias && !anomalias.has(m.id)) return false
    return true
  })
  const kmTotal = filtradas.reduce((s, m) => s + (m.km_rodado ?? 0), 0)
  const filtroAtivo = Boolean(de || ate || condutor || situacao !== "todas" || soAnomalias)
  const totalAnomalias = todas.filter((m) => anomalias.has(m.id)).length
  const lista = enderecoDaLista(`/painel/veiculos/${veiculo.id}/historico`, brutos)

  const pag = lerPaginacao(brutos, POR_PAGINA)
  const pagina = paginar(filtradas, pag)

  // Abastecimentos do condutor durante cada saída da página (só a gestão vê
  // abastecimentos): pelo condutor e pelo horário, seja qual for o veículo
  // lançado no abastecimento — o relatório do posto às vezes erra o carro.
  const agora = instanteAtual()
  const ultimas = new Set(todas[0] ? [todas[0].id] : [])
  const periodos = pagina.linhas
    .map((m) => periodoDoUso(m, { ultimaDoVeiculo: ultimas.has(m.id), agora }))
    .filter((p): p is { ini: number; fim: number } => p !== null)
  const abastecimentosDoUso =
    gestor && periodos.length
      ? await abastecimentosDosCondutores(
          pagina.linhas.map((m) => m.condutor_id ?? ""),
          new Date(Math.min(...periodos.map((p) => p.ini))).toISOString(),
          new Date(Math.max(...periodos.map((p) => p.fim))).toISOString()
        )
      : []
  const { porMovimentacao } = cruzarUsoEAbastecimentos(pagina.linhas, abastecimentosDoUso, { ultimas, agora })
  const diaSP = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(t))

  return (
    <>
      <CabecalhoVeiculo
        veiculo={veiculo}
        titulo="Histórico de uso"
        descricao="Todas as saídas e devoluções registradas, do fluxo novo e do legado"
      />

      {brutos.salvo && (
        <Alert variant="success">
          <AlertDescription>Movimentação corrigida.</AlertDescription>
        </Alert>
      )}
      {brutos.excluida && (
        <Alert variant="success">
          <AlertDescription>
            Movimentação excluída.
            {brutos.agendamento
              ? " O agendamento vinculado a ela voltou para \"Atendida (aguardando retirada)\" — cancele-o em Agendamentos se ele não vale mais."
              : ""}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent>
          <form
            method="get"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end"
          >
            <div className="grid gap-1.5">
              <Label htmlFor="de">Saída de</Label>
              <Input
                id="de"
                name="de"
                type="date"
                defaultValue={de}
                className="[color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ate">Saída até</Label>
              <Input
                id="ate"
                name="ate"
                type="date"
                defaultValue={ate}
                className="[color-scheme:light] dark:[color-scheme:dark]"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="condutor">Condutor</Label>
              <select
                id="condutor"
                name="condutor"
                defaultValue={condutor}
                className={SELECT}
              >
                <option value="">Todos</option>
                {condutores.map(([cid, nome]) => (
                  <option key={cid} value={cid}>
                    {nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="situacao">Situação</Label>
              <select
                id="situacao"
                name="situacao"
                defaultValue={situacao}
                className={SELECT}
              >
                <option value="todas">Todas</option>
                <option value="abertas">Em aberto (fora)</option>
                <option value="encerradas">Encerradas</option>
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="anomalia">Anomalias</Label>
              <select
                id="anomalia"
                name="anomalia"
                defaultValue={soAnomalias ? "com" : ""}
                className={SELECT}
              >
                <option value="">Todas as movimentações</option>
                <option value="com">Só com anomalia</option>
              </select>
            </div>
            <div className="flex gap-2">
              <Button type="submit" variant="outline">
                <Search />
                Filtrar
              </Button>
              {filtroAtivo && (
                <Button type="button" variant="ghost" asChild>
                  <Link href={`/painel/veiculos/${veiculo.id}/historico`}>
                    <X />
                    Limpar
                  </Link>
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {totalAnomalias > 0 && !soAnomalias && (
        <Alert variant="warning">
          <TriangleAlert />
          <AlertDescription>
            <p>
              {totalAnomalias === 1
                ? "1 movimentação tem anomalia"
                : `${totalAnomalias.toLocaleString("pt-BR")} movimentações têm anomalia`}{" "}
              — km da volta menor que o da saída, volta antes da saída ou saída diferente da volta
              anterior. Confira e corrija.{" "}
              <Link
                href={`/painel/veiculos/${veiculo.id}/historico?anomalia=com`}
                className="font-medium underline"
              >
                Ver só essas
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      )}

      <p className="text-muted-foreground text-sm tabular-nums">
        {pagina.total.toLocaleString("pt-BR")}{" "}
        {pagina.total === 1 ? "movimentação" : "movimentações"}
        {filtroAtivo ? " no filtro" : ""} · {kmTotal.toLocaleString("pt-BR")} km
        rodados
      </p>

      {pagina.linhas.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhuma movimentação.</p>
      ) : (
        <>
          <RolarParaLinha chave={lista} />
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Saída</TableHead>
                <TableHead>Devolução</TableHead>
                <TableHead>Condutor</TableHead>
                <TableHead>Destino</TableHead>
                <TableHead>Previsão</TableHead>
                <TableHead className="text-right">Hodômetro</TableHead>
                <TableHead className="text-right">Km</TableHead>
                {gestor && (
                  <TableHead className="w-10" title="Abastecimentos do condutor durante o uso">
                    <span className="sr-only">Abastecimentos</span>
                  </TableHead>
                )}
                <TableHead>Observação</TableHead>
                {gestor && <TableHead className="w-20" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagina.linhas.map((m, i) => {
                const problemas = anomalias.get(m.id) ?? []
                // Depois de excluir, volta para a linha vizinha (esta some).
                const vizinha = pagina.linhas[i + 1] ?? pagina.linhas[i - 1]
                return (
                <TableRow
                  key={m.id}
                  id={ancoraDaLinha(m.id)}
                  className={`scroll-mt-24 target:bg-primary/10 ${problemas.length ? "bg-warning/5" : ""}`}
                >
                  <TableCell className="whitespace-nowrap">
                    {momentoBR(m.data_retirada, m.retirada_em)}
                    {m.sede_retirada ? ` · ${m.sede_retirada}` : ""}
                    {m.saidaRegistradaPor && (
                      <span className="text-muted-foreground block text-xs">
                        por {m.saidaRegistradaPor}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {m.aberta ? (
                      <Badge
                        variant="outline"
                        className="border-warning/40 text-warning-fg"
                      >
                        Fora
                      </Badge>
                    ) : (
                      <>
                        {momentoBR(m.data_devolucao, m.devolucao_em)}
                        {m.sede_devolucao ? ` · ${m.sede_devolucao}` : ""}
                        {m.entradaRegistradaPor && (
                          <span className="text-muted-foreground block text-xs">
                            por {m.entradaRegistradaPor}
                          </span>
                        )}
                      </>
                    )}
                  </TableCell>
                  <TableCell>{m.condutorNome ?? "—"}</TableCell>
                  <TableCell className="max-w-52">
                    <span className="line-clamp-1">{m.destino ?? "—"}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {m.previsao_retorno ? formatarData(m.previsao_retorno) : "—"}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    {m.hodometro_retirada?.toLocaleString("pt-BR") ?? "—"}
                    {" → "}
                    {m.hodometro_devolucao?.toLocaleString("pt-BR") ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.km_rodado?.toLocaleString("pt-BR") ?? "—"}
                  </TableCell>
                  {gestor && (
                    <TableCell className="text-center">
                      {(() => {
                        const abs = porMovimentacao.get(m.id)
                        const p = periodoDoUso(m, { ultimaDoVeiculo: ultimas.has(m.id), agora })
                        if (!abs?.length || !p || !m.condutor_id) return null
                        return (
                          <IconeAbastecimentos
                            href={`/painel/veiculos/abastecimentos?condutor=${m.condutor_id}&de=${diaSP(p.ini)}&ate=${diaSP(p.fim)}`}
                            itens={abs.map((a) => ({
                              id: a.id,
                              quando: formatarDataHora(a.data_hora),
                              posto: a.posto,
                              cidade: a.cidade,
                              combustivel: a.combustivel,
                              litros: a.litros,
                              valor: a.valor,
                              hodometro: a.hodometro,
                              veiculo: {
                                situacao: a.veiculo_id === veiculo.id ? "este" : a.veiculo_id ? "outro" : "sem",
                                placa: a.veiculo_id ? a.veiculoPlaca : a.placaInformada,
                              },
                              kmConfere: kmNoTrajeto(a.hodometro, m.hodometro_retirada, m.hodometro_devolucao),
                            }))}
                          />
                        )
                      })()}
                    </TableCell>
                  )}
                  <TableCell className="text-muted-foreground max-w-64">
                    <span className="line-clamp-1">{m.observacao_retorno ?? "—"}</span>
                    {problemas.map((p) => (
                      <span key={p.tipo} className="text-warning-fg mt-1 flex items-start gap-1 text-xs">
                        <TriangleAlert className="mt-0.5 size-3 shrink-0" />
                        {p.texto}
                      </span>
                    ))}
                  </TableCell>
                  {gestor && (
                    <TableCell className="text-right whitespace-nowrap">
                      <Button size="sm" variant="ghost" asChild title="Corrigir lançamento">
                        <Link href={linkComVoltar(`/painel/veiculos/${veiculo.id}/historico/${m.id}`, lista, m.id)}>
                          <Pencil />
                          <span className="sr-only">Corrigir</span>
                        </Link>
                      </Button>
                      <Button size="sm" variant="ghost" asChild title="Excluir lançamento" className="text-destructive hover:text-destructive">
                        <Link href={linkComVoltar(`/painel/veiculos/${veiculo.id}/historico/${m.id}?excluir=1`, lista, vizinha?.id ?? m.id)}>
                          <Trash2 />
                          <span className="sr-only">Excluir</span>
                        </Link>
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <Paginacao
            total={pagina.total}
            pagina={pagina.pagina}
            totalPaginas={pagina.totalPaginas}
            porPagina={pag.porPagina}
            padrao={POR_PAGINA}
          />
        </>
      )}
    </>
  )
}
