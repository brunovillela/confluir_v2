import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Download, Search, X } from "lucide-react"

import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { baseRelatorioFuncionarios } from "@/lib/db/pessoal-relatorio"
import { ORDEM_SITUACAO, ROTULO_SITUACAO } from "@/lib/ferias-painel"
import { formatarData } from "@/lib/formato"
import {
  atalhosRelatorio,
  CHAVES_FILTRO_FUNCIONARIOS,
  COLUNAS_FUNCIONARIOS,
  colunasDoPedido,
  consultaCanonicaRelatorio,
  departamentosDe,
  filtrarFuncionarios,
  MESES,
  opcoesDe,
  ORDENS_FUNCIONARIOS,
  pedidoDeColunas,
  resumoFuncionarios,
  SEM_VALOR,
  valorDaColuna,
  type FiltrosRelatorioFuncionarios,
} from "@/lib/pessoal-relatorio"

import { FiltrosSalvos } from "@/app/painel/ferramentas/filtros-salvos"
import { listarFiltrosSalvos } from "@/lib/db/filtros-salvos"

import { excluirModeloAction, salvarModeloAction } from "./actions"
import { BotaoImprimirRelatorio } from "./botao-imprimir"
import { ResumoRelatorio } from "./resumo"

export const metadata: Metadata = { title: "Relatório de funcionários — Confluir" }

const SELECT =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"
const DATA = "[color-scheme:light] dark:[color-scheme:dark]"

type Params = FiltrosRelatorioFuncionarios & { col?: string | string[] }

const GRUPOS = ["Pessoa", "Contato", "Vínculo", "Carreira", "Férias", "Plano de saúde", "Dependentes"] as const

function Filtro({
  nome,
  rotulo,
  valor,
  opcoes,
}: {
  nome: string
  rotulo: string
  valor: string
  opcoes: readonly { valor: string; rotulo: string }[]
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`f-${nome}`}>{rotulo}</Label>
      <select id={`f-${nome}`} name={nome} defaultValue={valor} className={SELECT}>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Opções de um select de lista: Todos + valores + "Não informado". */
function opcoesLista(valores: string[], todos = "Todos") {
  return [
    { valor: "todos", rotulo: todos },
    ...valores.map((v) => ({ valor: v, rotulo: v })),
    { valor: SEM_VALOR, rotulo: "Não informado" },
  ]
}

function urlDe(filtros: FiltrosRelatorioFuncionarios): string {
  const q = new URLSearchParams()
  for (const k of CHAVES_FILTRO_FUNCIONARIOS) {
    const v = filtros[k]
    if (v) q.set(k, v)
  }
  const s = q.toString()
  return `/painel/pessoal/funcionarios/relatorio${s ? `?${s}` : ""}`
}

export default async function RelatorioFuncionariosPage({ searchParams }: { searchParams: Promise<Params> }) {
  // Só a gestão: o relatório leva CPF, nascimento e salário.
  const sessao = await requirePermissao("pessoal_gestao")
  const hoje = hojeSP()
  const { col, ...brutos } = await searchParams
  // As colunas chegam como checkboxes "col" (uma por coluna) ou como "colunas" (CSV, nos atalhos).
  const pedido = pedidoDeColunas(col, brutos.colunas)
  const filtros: FiltrosRelatorioFuncionarios = {}
  for (const k of CHAVES_FILTRO_FUNCIONARIOS) {
    const v = k === "colunas" ? pedido : brutos[k]
    if (typeof v === "string" && v) filtros[k] = v
  }
  const colunas = colunasDoPedido(filtros.colunas)
  const [base, modelos] = await Promise.all([
    baseRelatorioFuncionarios(),
    listarFiltrosSalvos("funcionarios_relatorio", String(sessao.usuario.id)),
  ])
  const linhas = filtrarFuncionarios(base, filtros, hoje)

  const resumo = resumoFuncionarios(linhas, hoje)
  // Recorte aplicado (o que está na tabela e sai na impressão).
  const consultaAplicada = urlDe({ ...filtros, colunas: colunas.join(",") }).split("?")[1] ?? ""
  const filtroAtivo = CHAVES_FILTRO_FUNCIONARIOS.some(
    (k) => filtros[k] && filtros[k] !== "todos" && !["ordem", "dir", "colunas", "busca"].includes(k) && !(k === "situacao" && filtros[k] === "ativos")
  )
  const situacao = filtros.situacao ?? "ativos"
  const rotuloSituacao = situacao === "desligados" ? "desligado(s)" : situacao === "todos" ? "funcionário(s)" : "ativo(s)"

  return (
    <>
      <div className="print:hidden">
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/funcionarios">
            <ArrowLeft />
            Funcionários
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Relatório de funcionários</h1>
            <p className="text-muted-foreground mt-1 text-xs">
              Escolha o recorte e as colunas; exporte em CSV (Excel) ou imprima.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {/* Envia o formulário para a rota do CSV: sai o que está marcado agora, mesmo sem clicar em Aplicar. */}
            <Button type="submit" form="form-relatorio" formAction="/painel/pessoal/funcionarios/relatorio/exportar" variant="outline">
              <Download />
              Exportar CSV
            </Button>
            <BotaoImprimirRelatorio consulta={consultaAplicada} colunas={colunas.join(",")} quantidade={linhas.length} />
          </div>
        </div>
      </div>

      <div className="hidden print:block">
        <h1 className="text-xl font-semibold">Relatório de funcionários</h1>
        <p className="text-xs">
          {linhas.length} {rotuloSituacao} · emitido em {formatarData(hoje)}
        </p>
      </div>

      {/* Atalhos prontos + modelos salvos (da pessoa ou compartilhados com a equipe). */}
      <div className="print:hidden">
        <FiltrosSalvos
          pagina="funcionarios_relatorio"
          base="/painel/pessoal/funcionarios/relatorio"
          consultaAtual={consultaCanonicaRelatorio(filtros)}
          salvarAction={salvarModeloAction}
          excluirAction={excluirModeloAction}
          rotulo="Modelos:"
          rotuloSalvar="Salvar como modelo"
          exemploNome="Lista do plano de saúde"
          atalhos={[
            ...atalhosRelatorio(hoje).map((a) => ({
              id: `fixo-${a.rotulo}`,
              nome: a.rotulo,
              consulta: consultaCanonicaRelatorio(a.filtros),
              descricao: a.descricao,
              fixo: true,
            })),
            ...modelos,
          ]}
        />
      </div>

      <Card className="print:hidden">
        <CardContent>
          <form id="form-relatorio" method="get" className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="f-busca">Nome, CPF, matrícula ou cargo</Label>
                <Input id="f-busca" name="busca" defaultValue={filtros.busca ?? ""} placeholder="Busca livre" />
              </div>
              <Filtro
                nome="ordem"
                rotulo="Ordenar por"
                valor={filtros.ordem ?? "nome"}
                opcoes={ORDENS_FUNCIONARIOS.map((o) => ({ valor: o.chave, rotulo: o.rotulo }))}
              />
              <Filtro
                nome="dir"
                rotulo="Direção"
                valor={filtros.dir ?? "asc"}
                opcoes={[
                  { valor: "asc", rotulo: "Crescente" },
                  { valor: "desc", rotulo: "Decrescente" },
                ]}
              />
            </div>

            <GrupoColapsavel titulo="Filtros" descricao="Situação, lotação, cargo, aniversário, admissão, férias, plano de saúde, dependentes…" aberto={filtroAtivo}>
              <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
                <Filtro
                  nome="situacao"
                  rotulo="Situação"
                  valor={situacao}
                  opcoes={[
                    { valor: "ativos", rotulo: "Ativos" },
                    { valor: "desligados", rotulo: "Desligados" },
                    { valor: "todos", rotulo: "Todos" },
                  ]}
                />
                <Filtro nome="lotacao" rotulo="Lotação" valor={filtros.lotacao ?? "todos"} opcoes={opcoesLista(opcoesDe(base, "lotacao"), "Todas")} />
                <Filtro nome="cargo" rotulo="Cargo" valor={filtros.cargo ?? "todos"} opcoes={opcoesLista(opcoesDe(base, "cargo"))} />
                <Filtro
                  nome="departamento"
                  rotulo="Departamento"
                  valor={filtros.departamento ?? "todos"}
                  opcoes={opcoesLista(departamentosDe(base))}
                />
                <Filtro nome="contrato" rotulo="Tipo de contrato" valor={filtros.contrato ?? "todos"} opcoes={opcoesLista(opcoesDe(base, "contrato"))} />
                <Filtro nome="jornada" rotulo="Jornada" valor={filtros.jornada ?? "todos"} opcoes={opcoesLista(opcoesDe(base, "jornada"), "Todas")} />
                <Filtro nome="sexo" rotulo="Sexo" valor={filtros.sexo ?? "todos"} opcoes={opcoesLista(opcoesDe(base, "sexo"))} />
                <Filtro
                  nome="dependentes"
                  rotulo="Dependentes"
                  valor={filtros.dependentes ?? "todos"}
                  opcoes={[
                    { valor: "todos", rotulo: "Todos" },
                    { valor: "com", rotulo: "Com dependentes" },
                    { valor: "sem", rotulo: "Sem dependentes" },
                    { valor: "menores14", rotulo: "Com menores de 14 anos" },
                  ]}
                />
                <Filtro
                  nome="plano"
                  rotulo="Plano de saúde"
                  valor={filtros.plano ?? "todos"}
                  opcoes={[
                    { valor: "todos", rotulo: "Todos" },
                    { valor: "com", rotulo: "Titulares do plano" },
                    { valor: "sem", rotulo: "Fora do plano" },
                    { valor: "alerta", rotulo: "Com alerta no plano" },
                  ]}
                />
                <Filtro
                  nome="feriasSituacao"
                  rotulo="Férias"
                  valor={filtros.feriasSituacao ?? "todos"}
                  opcoes={[{ valor: "todos", rotulo: "Todas as situações" }, ...ORDEM_SITUACAO.map((c) => ({ valor: c, rotulo: ROTULO_SITUACAO[c] }))]}
                />
                <Filtro
                  nome="aniversarioMes"
                  rotulo="Aniversário em"
                  valor={filtros.aniversarioMes ?? ""}
                  opcoes={[{ valor: "", rotulo: "Qualquer mês" }, ...MESES.map((m, i) => ({ valor: String(i + 1), rotulo: m }))]}
                />
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-idadeMin">Idade de</Label>
                    <Input id="f-idadeMin" name="idadeMin" inputMode="numeric" defaultValue={filtros.idadeMin ?? ""} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-idadeMax">até</Label>
                    <Input id="f-idadeMax" name="idadeMax" inputMode="numeric" defaultValue={filtros.idadeMax ?? ""} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-admissaoDe">Admissão de</Label>
                    <Input id="f-admissaoDe" name="admissaoDe" type="date" defaultValue={filtros.admissaoDe ?? ""} className={DATA} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-admissaoAte">até</Label>
                    <Input id="f-admissaoAte" name="admissaoAte" type="date" defaultValue={filtros.admissaoAte ?? ""} className={DATA} />
                  </div>
                </div>
              </div>
            </GrupoColapsavel>

            <GrupoColapsavel titulo="Colunas" descricao={`${colunas.length} selecionada(s)`}>
              <div className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-4">
                {GRUPOS.map((g) => (
                  <fieldset key={g} className="grid content-start gap-1">
                    <legend className="text-muted-foreground mb-1 text-xs font-medium uppercase">{g}</legend>
                    {COLUNAS_FUNCIONARIOS.filter((c) => c.grupo === g).map((c) => (
                      <label key={c.chave} className="flex cursor-pointer items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="col"
                          value={c.chave}
                          defaultChecked={colunas.includes(c.chave)}
                          className="accent-primary"
                        />
                        {c.rotulo}
                      </label>
                    ))}
                  </fieldset>
                ))}
              </div>
              <p className="text-muted-foreground mt-2 text-xs">
                Marque as colunas e clique em Aplicar; sem nenhuma marcada, valem as padrão.
              </p>
            </GrupoColapsavel>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit">
                <Search />
                Aplicar
              </Button>
              {Object.keys(filtros).length > 0 && (
                <Button type="button" variant="ghost" asChild>
                  <Link href="/painel/pessoal/funcionarios/relatorio">
                    <X />
                    Limpar
                  </Link>
                </Button>
              )}
              <span className="text-muted-foreground ml-auto text-sm tabular-nums">
                {linhas.length} {rotuloSituacao}
              </span>
            </div>
          </form>
        </CardContent>
      </Card>

      {linhas.length > 0 && (
        <GrupoColapsavel
          titulo="Resumo"
          descricao="Totais e distribuições deste recorte; clique numa barra para filtrar por ela."
          aberto
        >
          <div className="pt-2">
            <ResumoRelatorio
              resumo={resumo}
              hrefDe={(f) => (f.filtro ? urlDe({ ...filtros, colunas: colunas.join(","), ...f.filtro }) : null)}
            />
          </div>
        </GrupoColapsavel>
      )}

      <Card className="print:border-0 print:shadow-none">
        <CardHeader className="print:hidden">
          <CardTitle className="text-base">Resultado</CardTitle>
          <CardDescription>
            {linhas.length === 0 ? "Ninguém neste recorte." : `${linhas.length} ${rotuloSituacao}`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {linhas.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-sm">Ninguém neste recorte.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {colunas.map((c) => (
                      <TableHead key={c} className="whitespace-nowrap">
                        {COLUNAS_FUNCIONARIOS.find((x) => x.chave === c)?.rotulo}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {linhas.map((l) => (
                    <TableRow key={l.usuarioId}>
                      {colunas.map((c) => {
                        const valor = valorDaColuna(l, c, hoje)
                        if (c === "nome") {
                          return (
                            <TableCell key={c} className="max-w-64 truncate font-medium">
                              <Link href={`/painel/pessoal/${l.usuarioId}`} className="hover:underline">
                                {valor || "(sem nome)"}
                              </Link>
                            </TableCell>
                          )
                        }
                        return (
                          <TableCell
                            key={c}
                            className={`whitespace-nowrap ${["cpf", "matricula", "idade", "dependentes", "dependentesMenores14", "dependentesMenores21", "salarioBase", "nascimento", "admissao", "demissao", "aniversario", "feriasSaldo", "feriasPrazo", "planoVidas", "planoMensalidade", "planoEntidade", "planoDesconto"].includes(c) ? "tabular-nums" : ""} ${["cargo", "funcoes", "departamentos", "motivoDesligamento", "email", "emailCorporativo"].includes(c) ? "max-w-56 truncate" : ""} ${c === "dependentesNomes" || c === "planoAlertas" ? "min-w-72 !whitespace-normal" : ""}`}
                            title={valor.length > 30 ? valor : undefined}
                          >
                            {valor || "—"}
                          </TableCell>
                        )
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}
