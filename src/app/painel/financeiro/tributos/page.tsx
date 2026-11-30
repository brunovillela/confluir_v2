import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Landmark } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { FiltrosLista, urlDoRecorte } from "@/components/filtros-lista"
import { LembrarLista } from "@/components/voltar-lista"
import { requirePermissao } from "@/lib/auth"
import { rotuloCentroCusto } from "@/lib/centros-custo-rotulo"
import { listarDepartamentos, listarFornecedores } from "@/lib/db/compras"
import { listarCentrosCusto } from "@/lib/db/financeiro"
import { AVISO_SQL_TRIBUTOS, garantirGuiasPrevistas, listarTributos } from "@/lib/db/tributos"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { hojeSP } from "@/lib/db/comum"
import { ESFERAS_TRIBUTO, PERIODICIDADES_TRIBUTO, rotuloEsfera, rotuloPeriodicidade } from "@/lib/tributos-constantes"
import { semAcento } from "@/lib/texto"

import { TributoDialog } from "./tributo-forms"

export const metadata: Metadata = { title: "Tributos — Confluir" }

const BASE = "/painel/financeiro/tributos"
const SITUACOES_ATIVO = [
  { valor: "ativos", rotulo: "Ativos" },
  { valor: "desativados", rotulo: "Desativados" },
] as const

export default async function TributosPage({
  searchParams,
}: {
  searchParams: Promise<{ busca?: string; esfera?: string; periodicidade?: string; situacao?: string; vencidas?: string }>
}) {
  const sessao = await requirePermissao("financeiro_tributos", ["financeiro_leitura"])
  const podeEditar = podeAcessar(sessao.permissoes, "financeiro_tributos")
  // As guias previstas dos tributos mensais se completam ao abrir a área.
  await garantirGuiasPrevistas().catch(() => 0)
  const [{ disponivel, tributos: todos }, orgaos, centros, departamentos] = await Promise.all([
    listarTributos(),
    podeEditar ? listarFornecedores() : Promise.resolve([]),
    podeEditar ? listarCentrosCusto() : Promise.resolve([]),
    podeEditar ? listarDepartamentos() : Promise.resolve([]),
  ])
  const hoje = hojeSP()
  const ativos = todos.filter((t) => t.ativo)
  const aVencer = ativos.filter((t) => t.proxima?.vencimento)
  const atrasadas = aVencer.filter((t) => (t.proxima!.vencimento as string) < hoje).length

  // Filtros (26/11/2026); o tributo volta ao recorte (LembrarLista).
  const sp = await searchParams
  const busca = (sp.busca ?? "").trim()
  const termo = semAcento(busca.toLowerCase())
  const esfera = ESFERAS_TRIBUTO.some((e) => e.valor === sp.esfera) ? sp.esfera! : ""
  const periodicidade = PERIODICIDADES_TRIBUTO.some((p) => p.valor === sp.periodicidade) ? sp.periodicidade! : ""
  const situacao = sp.situacao === "ativos" || sp.situacao === "desativados" ? sp.situacao : ""
  const soVencidas = sp.vencidas === "1"
  const tributos = todos.filter((t) => {
    if (esfera && t.esfera !== esfera) return false
    if (periodicidade && t.periodicidade !== periodicidade) return false
    if (situacao === "ativos" && !t.ativo) return false
    if (situacao === "desativados" && t.ativo) return false
    if (soVencidas && !(t.ativo && t.proxima?.vencimento && t.proxima.vencimento < hoje)) return false
    return !termo || semAcento(`${t.nome} ${t.abreviacao ?? ""} ${t.beneficiario ?? ""}`.toLowerCase()).includes(termo)
  })
  const urlAtual = urlDoRecorte(BASE, { busca, esfera, periodicidade, situacao, vencidas: soVencidas })

  return (
    <>
      <LembrarLista chave="tributos" url={urlAtual} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/financeiro">
            <ArrowLeft />
            Financeiro
          </Link>
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Tributos</h1>
          <Landmark className="text-muted-foreground size-5" />
          {disponivel && podeEditar && (
            <div className="ml-auto">
              <TributoDialog
                orgaos={orgaos}
                centros={centros.filter((c) => c.usavel !== false).map((c) => ({ id: c.id, rotulo: rotuloCentroCusto(c) }))}
                departamentos={departamentos.map((d) => ({ id: d.id, rotulo: d.nome }))}
              />
            </div>
          )}
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          DARF, FGTS, GPS, IPTU, alvarás, DUDA… Cada tributo tem as guias por competência, como o contrato tem as
          parcelas; a guia lançada gera a ordem de pagamento. Os mensais já trazem as próximas guias previstas.
        </p>
      </div>

      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>{AVISO_SQL_TRIBUTOS}</AlertDescription>
        </Alert>
      )}
      {disponivel && atrasadas > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            {atrasadas} tributo(s) com guia prevista vencida e ainda não lançada. Lance a guia ou cancele a prevista
            que não se aplica.
          </AlertDescription>
        </Alert>
      )}

      {disponivel && todos.length > 0 && (
        <FiltrosLista
          base={BASE}
          busca={busca}
          placeholder="Nome, sigla ou órgão"
          selects={[
            { nome: "esfera", valor: esfera, rotulo: "Esfera", todos: "Todas as esferas", opcoes: ESFERAS_TRIBUTO },
            { nome: "periodicidade", valor: periodicidade, rotulo: "Periodicidade", todos: "Todas as periodicidades", opcoes: PERIODICIDADES_TRIBUTO },
            { nome: "situacao", valor: situacao, rotulo: "Situação", todos: "Ativos e desativados", opcoes: SITUACOES_ATIVO },
          ]}
          marcadores={[{ nome: "vencidas", rotulo: "Só com guia vencida", marcado: soVencidas }]}
          mostrando={tributos.length}
          total={todos.length}
          rotuloTotal="tributos"
        />
      )}

      {disponivel && (
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Tributo</TableHead>
                <TableHead className="hidden md:table-cell">Órgão</TableHead>
                <TableHead>Próxima guia</TableHead>
                <TableHead className="hidden lg:table-cell">Última lançada</TableHead>
                <TableHead className="text-right">Pago no ano</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tributos.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="h-24">
                    <p className="text-muted-foreground text-center text-sm">
                      {todos.length ? "Nenhum tributo com esses filtros." : "Nenhum tributo cadastrado."}
                    </p>
                  </TableCell>
                </TableRow>
              )}
              {tributos.map((t) => {
                const venc = t.proxima?.vencimento ?? null
                const vencida = venc !== null && venc < hoje
                return (
                  <TableRow key={t.id} className={t.ativo ? "" : "opacity-60"}>
                    <TableCell>
                      <Link href={`/painel/financeiro/tributos/${t.id}`} className="font-medium hover:underline">
                        {t.abreviacao ?? t.nome}
                      </Link>
                      {!t.ativo && <Badge variant="secondary" className="ml-2">Desativado</Badge>}
                      <span className="text-muted-foreground block text-xs">
                        {rotuloEsfera(t.esfera)} · {rotuloPeriodicidade(t.periodicidade)}
                        {t.abreviacao && t.abreviacao !== t.nome ? ` · ${t.nome}` : ""}
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{t.beneficiario ?? "—"}</TableCell>
                    <TableCell>
                      {t.proxima ? (
                        <>
                          <span className={vencida ? "text-destructive font-medium" : ""}>
                            {venc ? formatarData(venc) : "—"}
                          </span>
                          <span className="text-muted-foreground block text-xs">
                            competência {t.proxima.competencia}
                            {t.guiasAguardando > 1 ? ` · +${t.guiasAguardando - 1} prevista(s)` : ""}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground text-xs">
                          {t.periodicidade === "mensal" ? "—" : "Lançada quando chega"}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {t.ultimaLancada ? (
                        <>
                          {t.ultimaLancada.valor != null ? formatarMoeda(t.ultimaLancada.valor) : "—"}
                          <span className="text-muted-foreground block text-xs">
                            competência {t.ultimaLancada.competencia} · {t.ultimaLancada.ordemSituacao ?? "—"}
                          </span>
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatarMoeda(t.pagoNoAno)}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}
