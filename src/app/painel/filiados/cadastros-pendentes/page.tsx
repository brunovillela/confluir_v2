import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Building2, CopyCheck, FileWarning, FileUp, Search, Settings, Vote, X } from "lucide-react"

import { ExportarXlsx } from "@/components/exportar-xlsx"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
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
import {
  cadastrosPendentes,
  ROTULO_PENDENCIA,
  TIPOS_PENDENCIA,
  type TipoPendencia,
} from "@/lib/db/filiacao-cadastros-pendentes"
import { vinculosSemMotivo } from "@/lib/db/filiacao-motivos"
import { buscarFontePagadora } from "@/lib/db/fontes"
import { ROTULO_GRUPO_ESPECIAL } from "@/lib/saude-cadastros-fontes"
import { formatarCnpjCpf, formatarDataHora } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { MotivoEmLote } from "@/app/painel/indicadores/churn/motivo-em-lote"

import { filtrarPendentes, lerFontePendente, lerTipoPendente } from "./filtro"
import { NomeFiliado } from "@/components/nome-filiado"

export const metadata: Metadata = { title: "Cadastros pendentes — Confluir" }

const POR_PAGINA = 50

/** Filiados ativos com alguma inconsistência no cadastro ou no histórico. */
export default async function CadastrosPendentesPage({
  searchParams,
}: {
  searchParams: Promise<{ busca?: string; pagina?: string; tipo?: string; fonte?: string }>
}) {
  const sessao = await requirePermissao("filiacao_filiados", ["filiacao_gestao"])
  const podeConfigurar = podeAcessar(sessao.permissoes, "filiacao_gestao")
  const { busca = "", pagina: paginaTexto, tipo: tipoBruto, fonte: fonteBruta } = await searchParams
  const pagina = Math.max(1, Number(paginaTexto) || 1)
  const tipo = lerTipoPendente(tipoBruto)
  const fonte = lerFontePendente(fonteBruta)

  const [dados, nomeFonte] = await Promise.all([
    cadastrosPendentes(),
    !fonte
      ? Promise.resolve(null)
      : ROTULO_GRUPO_ESPECIAL[fonte]
        ? Promise.resolve(ROTULO_GRUPO_ESPECIAL[fonte])
        : buscarFontePagadora(fonte)
            .then((f) => f?.nome_fantasia ?? f?.nome_razao ?? "Fonte pagadora")
            .catch(() => "Fonte pagadora"),
  ])

  const filtrados = filtrarPendentes(dados.linhas, busca, tipo, fonte)
  // Com a fonte escolhida, os cartões contam só os cadastros dela.
  const base = fonte ? numerosDaFonte(dados, fonte) : dados
  // Filtro "vínculo encerrado sem motivo": os vínculos dessas pessoas, para registrar em lote.
  const semMotivo =
    tipo === "motivo_saida" ? await vinculosSemMotivo({ filiadoIds: filtrados.map((f) => f.filiadoId) }) : null
  const total = filtrados.length
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const daPagina = filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)
  const percentual =
    base.ativos > 0 ? Math.round((base.pendentes / base.ativos) * 100) : 0
  const tituloFiltro =
    tipo === "apontamento"
      ? "Apontamentos"
      : tipo
        ? ROTULO_PENDENCIA[tipo]
        : "Todas as pendências"

  const urlTipo = (t: TipoPendencia | "apontamento" | null, comFonte = true) => {
    const p = new URLSearchParams()
    if (t) p.set("tipo", t)
    if (fonte && comFonte) p.set("fonte", fonte)
    if (busca) p.set("busca", busca)
    const q = p.toString()
    return `/painel/filiados/cadastros-pendentes${q ? `?${q}` : ""}`
  }

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
          <Link href="/painel/filiados">
            <ArrowLeft />
            Filiados
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Cadastros pendentes</h1>
          <div className="flex flex-wrap gap-2">
            <ExportarXlsx href="/painel/filiados/cadastros-pendentes/exportar" />
            <Button asChild variant="outline" size="sm">
              <Link href="/painel/filiados/saude-cadastros/fontes">
                <Building2 />
                Saúde por fonte
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/painel/filiados/duplicidades">
                <CopyCheck />
                Possíveis duplicidades
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/painel/filiados/divergencias-votacao">
                <Vote />
                Divergências das votações
              </Link>
            </Button>
            {podeConfigurar && (
              <Button asChild variant="outline" size="sm">
                <Link href="/painel/filiados/saude-cadastros/atualizar">
                  <FileUp />
                  Atualizar por lista
                </Link>
              </Button>
            )}
            {podeConfigurar && (
              <Button asChild variant="outline" size="sm">
                <Link href="/painel/filiados/saude-cadastros/configuracao">
                  <Settings />
                  Configurar
                </Link>
              </Button>
            )}
          </div>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          Filiados ativos com alguma inconsistência: dado fundamental faltando,
          termo legal não aceito, histórico sem vínculo em aberto ou vínculo
          incompleto. O termo LGPD só conta para quem tem conta na área do
          associado. O que é pendência, apontamento ou normal segue a
          configuração da saúde dos cadastros, pela categoria da fonte do
          vínculo corrente.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Link href={urlTipo(null)} className="group">
          <Card className={!tipo ? "border-primary/50" : "group-hover:border-primary/40"}>
            <CardContent className="grid gap-1">
              <span className="text-muted-foreground text-xs">Com pendência</span>
              <span className="text-2xl font-semibold tabular-nums">
                {base.pendentes.toLocaleString("pt-BR")}
              </span>
              <span className="text-muted-foreground text-xs">
                {percentual}% de {base.ativos.toLocaleString("pt-BR")} ativos
              </span>
            </CardContent>
          </Card>
        </Link>
        <Link href={urlTipo("apontamento")} className="group">
          <Card
            className={
              tipo === "apontamento" ? "border-primary/50" : "group-hover:border-primary/40"
            }
          >
            <CardContent className="grid gap-1">
              <span className="text-muted-foreground text-xs">Com apontamento</span>
              <span className="text-2xl font-semibold tabular-nums">
                {base.comApontamento.toLocaleString("pt-BR")}
              </span>
              <span className="text-muted-foreground text-xs">não derruba a saúde</span>
            </CardContent>
          </Card>
        </Link>
        {TIPOS_PENDENCIA.map((t) => (
          <Link key={t} href={urlTipo(t)} className="group">
            <Card className={tipo === t ? "border-primary/50" : "group-hover:border-primary/40"}>
              <CardContent className="grid gap-1">
                <span className="text-muted-foreground text-xs">{ROTULO_PENDENCIA[t]}</span>
                <span className="text-2xl font-semibold tabular-nums">
                  {base.totais[t].toLocaleString("pt-BR")}
                </span>
                {base.totaisApontamento[t] > 0 && (
                  <span className="text-muted-foreground text-xs">
                    + {base.totaisApontamento[t].toLocaleString("pt-BR")} como apontamento
                  </span>
                )}
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      {semMotivo && semMotivo.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Registrar o motivo da desfiliação em lote</CardTitle>
            <CardDescription>
              {semMotivo.length} vínculo(s) encerrado(s) sem motivo destes filiados ativos. Marque, escolha o motivo e
              registre de uma vez; cada um ganha a anotação no prontuário.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MotivoEmLote itens={semMotivo} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <CardTitle>
                {tituloFiltro}
              </CardTitle>
              <CardDescription>
                {total === 0
                  ? tipo === "apontamento"
                    ? "Ninguém — nenhum cadastro ativo com apontamento."
                    : "Ninguém — nenhum cadastro ativo com esta pendência."
                  : `${total.toLocaleString("pt-BR")} cadastro(s)${busca ? " na busca" : ""}.`}
              </CardDescription>
              {fonte && (
                <Link
                  href={urlTipo(tipo, false)}
                  title="Tirar o filtro da fonte"
                  className="bg-muted hover:bg-muted/70 mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
                >
                  <Building2 className="size-3" />
                  {nomeFonte}
                  <X className="size-3" />
                </Link>
              )}
            </div>
            <form className="flex gap-2">
              {tipo && <input type="hidden" name="tipo" value={tipo} />}
              {fonte && <input type="hidden" name="fonte" value={fonte} />}
              <Input
                name="busca"
                defaultValue={busca}
                placeholder="Nome ou CPF"
                className="w-full sm:w-64"
              />
              <Button type="submit" variant="outline" size="icon">
                <Search />
              </Button>
              {(busca || tipo || fonte) && (
                <Button asChild variant="ghost" size="icon" title="Limpar">
                  <Link href="/painel/filiados/cadastros-pendentes">
                    <X />
                  </Link>
                </Button>
              )}
            </form>
          </div>
        </CardHeader>
        <CardContent>
          {daPagina.length === 0 ? (
            <div className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center">
              <FileWarning className="size-6" />
              <p className="text-sm">
                {busca ? "Ninguém encontrado com esse nome ou CPF." : "Nenhum cadastro pendente."}
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead>CPF</TableHead>
                      <TableHead className="hidden lg:table-cell">Matrícula</TableHead>
                      <TableHead>Pendências</TableHead>
                      <TableHead className="w-36" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {daPagina.map((f) => (
                      <TableRow key={f.filiadoId}>
                        <TableCell className="max-w-64 truncate font-medium">
                          <NomeFiliado id={f.filiadoId} nome={f.nome} />
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatarCnpjCpf(f.cpf) || "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden lg:table-cell">
                          {f.matricula ?? "—"}
                        </TableCell>
                        <TableCell>
                          <span className="flex flex-wrap gap-1">
                            {f.tipos.map((t) => (
                              <Badge
                                key={t}
                                variant={t === "vinculo" || t === "historico" || t === "cpf_duplicado" || t === "matricula" ? "warning" : "outline"}
                                title={
                                  t === "vinculo"
                                    ? `Faltam: ${f.faltamNoVinculo.join(", ")}`
                                    : undefined
                                }
                              >
                                {t === "vinculo"
                                  ? `vínculo: ${f.faltamNoVinculo.join(", ")}`
                                  : ROTULO_PENDENCIA[t]}
                              </Badge>
                            ))}
                            {f.apontamentos.map((a) => (
                              <Badge
                                key={a}
                                variant="outline"
                                className="text-muted-foreground border-dashed"
                                title="Apontamento: não derruba a saúde dos cadastros"
                              >
                                {a}
                              </Badge>
                            ))}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Button asChild variant="outline" size="sm">
                            <Link
                              href={
                                f.vinculoId && f.tipos.length === 1 && f.tipos[0] === "vinculo"
                                  ? `/painel/filiados/${f.filiadoId}/vinculos/${f.vinculoId}`
                                  : `/painel/filiados/${f.filiadoId}`
                              }
                            >
                              {f.vinculoId && f.tipos.length === 1 && f.tipos[0] === "vinculo"
                                ? "Abrir vínculo"
                                : "Abrir cadastro"}
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="mt-4">
                <Paginacao
                  total={total}
                  pagina={pagina}
                  totalPaginas={totalPaginas}
                  porPagina={POR_PAGINA}
                  padrao={POR_PAGINA}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-xs">
        A varredura passa por todos os cadastros ativos e por todos os vínculos,
        e fica guardada por 10 minutos. Última apuração:{" "}
        {formatarDataHora(dados.geradoEm)}.
      </p>
    </>
  )
}

type NumerosPendentes = Pick<
  Awaited<ReturnType<typeof cadastrosPendentes>>,
  "ativos" | "pendentes" | "comApontamento" | "totais" | "totaisApontamento"
>

/** Os números dos cartões recortados para uma fonte (ou grupo especial). */
function numerosDaFonte(dados: Awaited<ReturnType<typeof cadastrosPendentes>>, fonte: string): NumerosPendentes {
  const linhas = dados.linhas.filter((l) => l.grupoFonte === fonte)
  const zerado = () => Object.fromEntries(TIPOS_PENDENCIA.map((t) => [t, 0])) as Record<TipoPendencia, number>
  const totais = zerado()
  const totaisApontamento = zerado()
  for (const l of linhas) {
    for (const t of l.tipos) totais[t]++
    for (const t of l.tiposApontamento) totaisApontamento[t]++
  }
  return {
    ativos: dados.porFonte.find((r) => r.grupo === fonte)?.ativos ?? 0,
    pendentes: linhas.filter((l) => l.tipos.length > 0).length,
    comApontamento: linhas.filter((l) => l.apontamentos.length > 0).length,
    totais,
    totaisApontamento,
  }
}
