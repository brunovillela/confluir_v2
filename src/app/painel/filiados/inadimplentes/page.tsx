import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Building2, Search, Settings, ShieldOff } from "lucide-react"

import { ExportarXlsx } from "@/components/exportar-xlsx"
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
import { Input } from "@/components/ui/input"
import { Paginacao } from "@/components/paginacao"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { relatorioInadimplencia } from "@/lib/db/filiacao-inadimplencia"
import { formatarCnpjCpf, formatarDataHora } from "@/lib/formato"

import { filtrarInadimplentes } from "./filtro"
import { SecaoSemDesconto } from "./sem-desconto"
import { SelectNativo } from "@/components/ui/select-nativo"

export const metadata: Metadata = { title: "Filiados inadimplentes — Confluir" }

const POR_PAGINA = 50

export default async function InadimplentesPage({
  searchParams,
}: {
  searchParams: Promise<{
    busca?: string
    tipo?: string
    pagina?: string
    empresa?: string
    okSemDesconto?: string
    erroSemDesconto?: string
  }>
}) {
  await requirePermissao("filiacao_gestao")
  const { busca = "", tipo = "", pagina: paginaTexto, empresa = "", okSemDesconto, erroSemDesconto } = await searchParams
  const pagina = Math.max(1, Number(paginaTexto) || 1)

  const dados = await relatorioInadimplencia()

  if (!dados.configurado) {
    return (
      <>
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
            <Link href="/painel/filiados">
              <ArrowLeft />
              Filiados
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">
            Filiados inadimplentes
          </h1>
        </div>
        <Alert variant="info">
          <AlertDescription className="grid gap-3">
            <span>
              Nenhuma regra de inadimplência está ligada, então o sistema não
              considera ninguém inadimplente — e é assim que deve ser até a
              entidade decidir a própria regra.
            </span>
            <span>
              <Button asChild size="sm">
                <Link href="/painel/filiados/direitos">
                  <Settings />
                  Configurar as regras
                </Link>
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      </>
    )
  }

  const filtrados = filtrarInadimplentes(dados.lista, { busca, tipo, empresa })

  // Empresas presentes na lista, para o filtro.
  const empresasDaLista = new Map<string, { nome: string; qtd: number }>()
  let semEmpresa = 0
  for (const i of dados.lista) {
    if (i.empresas.length === 0) semEmpresa++
    for (const e of i.empresas) {
      const atual = empresasDaLista.get(e.id) ?? { nome: e.nome, qtd: 0 }
      atual.qtd++
      empresasDaLista.set(e.id, atual)
    }
  }
  const opcoesEmpresa = [...empresasDaLista.entries()].sort((a, b) => a[1].nome.localeCompare(b[1].nome, "pt-BR"))
  const vazias = dados.porTipo.flatMap((t) => t.competenciasVazias)

  const total = filtrados.length
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const daPagina = filtrados.slice(
    (pagina - 1) * POR_PAGINA,
    pagina * POR_PAGINA
  )

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
            <Link href="/painel/filiados">
              <ArrowLeft />
              Filiados
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">
            Filiados inadimplentes
          </h1>
          <p className="text-muted-foreground mt-1 text-xs">
            Quem está na condição definida pelas regras da entidade.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ExportarXlsx href="/painel/filiados/inadimplentes/exportar" />
          <Button asChild variant="outline" size="sm">
            <Link href="/painel/filiados/direitos">
              <Settings />
              Regras
            </Link>
          </Button>
        </div>
      </div>

      <Alert variant="warning">
        <AlertDescription>
          Esta lista <strong>não muda a condição de ninguém</strong>. Ela
          aponta. Mês em que a empresa do filiado não mandou a relação, mês
          anterior à filiação e remessa ainda sem lançamentos não contam como
          falta — mesmo assim, a decisão é de uma pessoa, caso a caso, e quem
          tem motivo legítimo recebe{" "}
          <Link href="/painel/filiados/direitos" className="underline">
            efeito suspensivo
          </Link>
          .
        </AlertDescription>
      </Alert>

      {dados.semCpf > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            <strong>{dados.semCpf}</strong> filiados ativos não têm CPF no
            cadastro. A remessa diz quem pagou pelo CPF — sem ele, essas
            pessoas ficam de fora da apuração e nunca aparecem aqui, nem em dia
            nem em falta. Completar esses cadastros é o que as traz para a
            conta.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="grid gap-1">
            <span className="text-muted-foreground text-xs">
              Filiados ativos
            </span>
            <span className="text-2xl font-semibold tabular-nums">
              {dados.ativos}
            </span>
            <span className="text-muted-foreground text-xs">
              condição do cadastro
            </span>
          </CardContent>
        </Card>
        {dados.porTipo.map((t) => (
          <Card key={t.tipo}>
            <CardContent className="grid gap-1">
              <span className="text-muted-foreground text-xs">{t.tipo}</span>
              <span className="text-2xl font-semibold tabular-nums">
                {t.inadimplentes}
              </span>
              <span className="text-muted-foreground text-xs">
                {t.quantidade} falta(s)
                {t.exigirConsecutivas ? " seguidas" : ""} nas últimas{" "}
                {t.janelaRemessas}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      {vazias.length > 0 && (
        <Alert variant="info">
          <AlertDescription>
            Ainda sem nenhum lançamento, fora da conta: <strong>{vazias.join(", ")}</strong>. A remessa
            do mês nasce vazia e só entra na apuração quando a primeira relação é lançada — antes
            disso, contá-la poria todos os filiados em falta.
          </AlertDescription>
        </Alert>
      )}

      {dados.empresasSemRelacao.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="size-4" />
              Empresas que não mandaram a relação
            </CardTitle>
            <CardDescription>
              Nesses meses a falta é da empresa, não do filiado: quem tem vínculo nela e não aparece
              na relação não conta falta por isso. Cobre a empresa no Controle de envio.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {dados.empresasSemRelacao.slice(0, 15).map((e) => (
                <li key={e.empresaId} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                  <Link
                    href={`/painel/filiados/receitas/controle/${e.empresaId}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {e.nome}
                  </Link>
                  <span className="text-muted-foreground text-xs">{e.meses.join(", ")}</span>
                  <span className="text-muted-foreground ml-auto text-xs tabular-nums">
                    {e.pessoas.toLocaleString("pt-BR")} filiado{e.pessoas === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
            {dados.empresasSemRelacao.length > 15 && (
              <p className="text-muted-foreground mt-2 text-xs">
                … e mais {dados.empresasSemRelacao.length - 15} empresa(s).
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <SecaoSemDesconto
        lista={dados.semDesconto.filter(
          (s) =>
            (!tipo || s.tipo === tipo) &&
            (!empresa || (empresa === "sem" ? s.empresas.length === 0 : s.empresas.some((e) => e.id === empresa)))
        )}
        ok={okSemDesconto}
        erro={erroSemDesconto}
      />

      {dados.suspensos > 0 && (
        <Alert variant="info">
          <ShieldOff />
          <AlertDescription>
            <strong>{dados.suspensos}</strong> das linhas abaixo têm efeito
            suspensivo em vigor — aparecem para conferência, mas não devem ser
            tratadas como inadimplentes.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <CardTitle>Lista</CardTitle>
              <CardDescription>
                {total === 0
                  ? "Ninguém na condição de inadimplente."
                  : `${total} ocorrência(s)${tipo ? ` em ${tipo}` : ""}.`}
              </CardDescription>
            </div>
            <form className="flex flex-wrap gap-2">
              {tipo && <input type="hidden" name="tipo" value={tipo} />}
              <SelectNativo
                name="empresa"
                defaultValue={empresa}
                aria-label="Empresa"
                className="w-auto max-w-56"
              >
                <option value="">Todas as empresas</option>
                {semEmpresa > 0 && <option value="sem">Sem vínculo em aberto ({semEmpresa})</option>}
                {opcoesEmpresa.map(([id, e]) => (
                  <option key={id} value={id}>
                    {e.nome} ({e.qtd})
                  </option>
                ))}
              </SelectNativo>
              <Input
                name="busca"
                defaultValue={busca}
                placeholder="Nome ou CPF"
                className="w-full sm:w-56"
              />
              <Button type="submit" variant="outline" size="icon">
                <Search />
              </Button>
            </form>
          </div>
          {dados.porTipo.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                asChild
                size="sm"
                variant={tipo ? "outline" : "default"}
              >
                <Link href={`/painel/filiados/inadimplentes${empresa ? `?empresa=${encodeURIComponent(empresa)}` : ""}`}>Todos</Link>
              </Button>
              {dados.porTipo.map((t) => (
                <Button
                  key={t.tipo}
                  asChild
                  size="sm"
                  variant={tipo === t.tipo ? "default" : "outline"}
                >
                  <Link
                    href={`/painel/filiados/inadimplentes?tipo=${encodeURIComponent(t.tipo)}${empresa ? `&empresa=${encodeURIComponent(empresa)}` : ""}`}
                  >
                    {t.tipo}
                  </Link>
                </Button>
              ))}
            </div>
          )}
        </CardHeader>
        <CardContent>
          {daPagina.length > 0 && (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nome</TableHead>
                      <TableHead>CPF</TableHead>
                      <TableHead>Contribuição</TableHead>
                      <TableHead className="hidden md:table-cell">Empresa</TableHead>
                      <TableHead className="text-right">Faltas</TableHead>
                      <TableHead className="hidden lg:table-cell">
                        Remessas em falta
                      </TableHead>
                      <TableHead className="hidden md:table-cell">
                        Último pagamento
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {daPagina.map((i) => (
                      <TableRow
                        key={`${i.cpf}-${i.tipo}`}
                        className={i.suspenso ? "opacity-60" : undefined}
                      >
                        <TableCell className="max-w-56 truncate font-medium">
                          {i.cadastroId ? (
                            <Link
                              href={`/painel/filiados/${i.cadastroId}`}
                              className="underline-offset-2 hover:underline"
                              title="Abrir o cadastro"
                            >
                              {i.nome ?? "(sem nome)"}
                            </Link>
                          ) : (
                            (i.nome ?? "—")
                          )}
                          {i.suspenso && (
                            <Badge variant="secondary" className="ml-2">
                              suspenso
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatarCnpjCpf(i.cpf)}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {i.tipo}
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden max-w-48 truncate text-xs md:table-cell">
                          {i.empresas.length ? i.empresas.map((e) => e.nome).join(", ") : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {i.faltas}
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden max-w-72 truncate text-xs lg:table-cell">
                          {i.remessasEmFalta.join(", ")}
                          {i.empresaSemRelacao.length > 0 && (
                            <span className="block" title="Meses em que a empresa não mandou a relação: não contam como falta">
                              sem relação da empresa: {i.empresaSemRelacao.join(", ")}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden text-xs md:table-cell">
                          {i.ultimoPagamento ?? "nenhum na janela"}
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
        A apuração percorre as remessas da janela e fica guardada por 10
        minutos. Última: {formatarDataHora(dados.geradoEm)}.
      </p>
    </>
  )
}
