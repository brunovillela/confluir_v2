import type { Metadata } from "next"
import Link from "next/link"
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, FileSpreadsheet, Search, TriangleAlert, X } from "lucide-react"

import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { Alert, AlertDescription } from "@/components/ui/alert"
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
  cidadesDe,
  departamentosDe,
  FILTRO_ASO,
  descreverRecorte,
  FILTROS_LISTA,
  filtrarFuncionarios,
  funcoesDe,
  MES_ATUAL,
  MESES,
  opcoesDe,
  ORDENS_FUNCIONARIOS,
  pedidoDeColunas,
  resumoFuncionarios,
  colunasNaOrdemDaLista,
  moverColuna,
  rotuloColuna,
  rotuloCompetencia,
  rotuloDaOrdem,
  SEM_VALOR,
  situacaoDoFiltro,
  valorDaColuna,
  valorDoParametro,
  valoresDoFiltro,
  type FiltrosRelatorioFuncionarios,
} from "@/lib/pessoal-relatorio"

import { FiltrosSalvos } from "@/app/painel/ferramentas/filtros-salvos"
import { listarFiltrosSalvos } from "@/lib/db/filtros-salvos"

import { excluirModeloAction, salvarModeloAction } from "./actions"
import { BotaoImprimirRelatorio } from "./botao-imprimir"
import { FiltroMultiplo } from "./filtro-multiplo"
import { ResumoRelatorio } from "./resumo"
import { SelectNativo } from "@/components/ui/select-nativo"
import { EstadoVazio } from "@/components/estado-vazio"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

export const metadata: Metadata = { title: "Relatório de funcionários — Confluir" }

const DATA = "[color-scheme:light] dark:[color-scheme:dark]"

/** Filtros de lista e as colunas chegam repetidos ("lotacao=A&lotacao=B"). */
type Params = { [K in keyof FiltrosRelatorioFuncionarios]?: string | string[] } & { col?: string | string[]; ordemColunas?: string | string[] }

const GRUPOS = ["Pessoa", "Contato", "Vínculo", "Carreira", "Férias", "Plano de saúde", "Dependentes", "Saúde e treinamentos", "Cadastro"] as const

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
      {/* key: ao navegar sem recarregar (título clicado, atalho), o campo acompanha a URL. */}
      <SelectNativo key={valor} id={`f-${nome}`} name={nome} defaultValue={valor}>
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </SelectNativo>
    </div>
  )
}

/** Opções de um filtro de lista (vários valores): os valores + "Não informado". */
function opcoesLista(valores: string[], vazio = "Não informado") {
  return [...valores.map((v) => ({ valor: v, rotulo: v })), { valor: SEM_VALOR, rotulo: vazio }]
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
  const { col, ordemColunas, ...brutos } = await searchParams
  // As colunas chegam como checkboxes "col" (uma por coluna) ou como "colunas" (CSV, nos atalhos).
  const pedido = pedidoDeColunas(col, typeof brutos.colunas === "string" ? brutos.colunas : undefined, ordemColunas)
  const filtros: FiltrosRelatorioFuncionarios = {}
  for (const k of CHAVES_FILTRO_FUNCIONARIOS) {
    const bruto = brutos[k]
    const v =
      k === "colunas"
        ? pedido
        : (FILTROS_LISTA as readonly string[]).includes(k)
          ? valorDoParametro(bruto)
          : Array.isArray(bruto)
            ? bruto[0]
            : bruto
    if (typeof v === "string" && v) filtros[k] = v
  }
  const colunas = colunasDoPedido(filtros.colunas)
  const [{ linhas: base, plano: estadoPlano }, modelos] = await Promise.all([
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
  const situacao = situacaoDoFiltro(filtros)
  const rotuloSituacao = situacao === "desligados" ? "desligado(s)" : situacao === "todos" ? "funcionário(s)" : "ativo(s)"
  // O plano entra no que se vê: colunas do plano ou o filtro por ele.
  const usaPlano = colunas.some((c) => c.startsWith("plano")) || Boolean(filtros.plano && filtros.plano !== "todos")
  const mesPlano = rotuloCompetencia(estadoPlano.competencia)
  // Tabela larga: no papel o texto quebra em vez de ser cortado com "…".
  const NO_PAPEL = "print:max-w-none print:overflow-visible print:whitespace-normal"
  // Papel: deitado quando a tabela é larga; número da página no rodapé (o
  // Chrome e o Edge desenham; navegador que não sabe só ignora).
  const PAGINA = `@media print { @page { size: A4 ${colunas.length > 5 ? "landscape" : "portrait"}; margin: 12mm 10mm 14mm; @bottom-right { content: "Página " counter(page) " de " counter(pages); font-size: 8pt; color: #555; } @bottom-left { content: "Relatório de funcionários · emitido em ${formatarData(hoje)}"; font-size: 8pt; color: #555; } } }`
  const emissor = sessao.usuario.nome_completo?.trim()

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
          <CabecalhoPagina titulo="Relatório de funcionários">
            Escolha o recorte e as colunas; exporte para o Excel ou imprima.
          </CabecalhoPagina>
          <div className="flex flex-wrap gap-2">
            {/* Envia o formulário para a rota do CSV: sai o que está marcado agora, mesmo sem clicar em Aplicar. */}
            <Button
              type="submit"
              form="form-relatorio"
              formAction="/painel/pessoal/funcionarios/relatorio/exportar"
              name="formato"
              value="xlsx"
              variant="outline"
              title="Planilha com números e datas prontos para somar e filtrar, mais uma aba com o recorte"
            >
              <FileSpreadsheet />
              Exportar Excel
            </Button>
            <Button type="submit" form="form-relatorio" formAction="/painel/pessoal/funcionarios/relatorio/exportar" variant="outline">
              <Download />
              Exportar CSV
            </Button>
            <BotaoImprimirRelatorio consulta={consultaAplicada} colunas={colunas.join(",")} quantidade={linhas.length} />
          </div>
        </div>
      </div>

      <style>{PAGINA}</style>
      <div className="mb-3 hidden print:block">
        <h1 className="text-lg font-semibold">Relatório de funcionários</h1>
        <p className="text-xs">
          {linhas.length} {rotuloSituacao} · emitido em {formatarData(hoje)}
          {emissor && ` por ${emissor}`}
          {usaPlano && ` · plano de saúde de ${mesPlano}`}
        </p>
        <p className="text-xs">
          <span className="font-medium">Recorte:</span> {descreverRecorte(filtros, hoje).join(" · ")}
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

      {usaPlano && estadoPlano.situacao === "falha" && (
        <Alert variant="warning" className="mb-4">
          <TriangleAlert />
          <AlertDescription>
            Não foi possível calcular o plano de saúde de {mesPlano} agora. As colunas do plano saem vazias e o filtro
            por plano não vale: confira em Pessoal → Plano de saúde ou tente de novo em instantes.
          </AlertDescription>
        </Alert>
      )}

      <Card className="print:hidden">
        <CardContent>
          <form id="form-relatorio" method="get" className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="f-busca">Busca livre</Label>
                <Input
                  id="f-busca"
                  name="busca"
                  defaultValue={filtros.busca ?? ""}
                  placeholder="Nome, CPF, matrícula, cargo, lotação, e-mail, WhatsApp…"
                  title="Procura em nome, nome de guerra, matrícula, CPF, cargo, função, lotação, departamento, e-mails, WhatsApp, jornada e nível. Com várias palavras, cada uma precisa aparecer."
                />
              </div>
              <Filtro
                nome="ordem"
                rotulo="Ordenar por"
                valor={filtros.ordem ?? "nome"}
                opcoes={[
                  ...ORDENS_FUNCIONARIOS.map((o) => ({ valor: o.chave, rotulo: o.rotulo })),
                  // Ordem escolhida clicando no título de uma coluna que não está na lista.
                  ...(filtros.ordem && !ORDENS_FUNCIONARIOS.some((o) => o.chave === filtros.ordem)
                    ? [{ valor: filtros.ordem, rotulo: rotuloDaOrdem(filtros.ordem) }]
                    : []),
                ]}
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

            <GrupoColapsavel titulo="Filtros" descricao="Situação, lotação, cargo, função, cidade, estado civil, aniversário, admissão, desligamento, salário, férias, plano de saúde, ASO, pendências…" aberto={filtroAtivo}>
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
                <FiltroMultiplo
                  key={`lotacao-${filtros.lotacao ?? ""}`}
                  nome="lotacao"
                  rotulo="Lotação"
                  todos="Todas"
                  selecionados={valoresDoFiltro(filtros.lotacao)}
                  opcoes={opcoesLista(opcoesDe(base, "lotacao"))}
                />
                <FiltroMultiplo
                  key={`cargo-${filtros.cargo ?? ""}`}
                  nome="cargo"
                  rotulo="Cargo"
                  todos="Todos"
                  selecionados={valoresDoFiltro(filtros.cargo)}
                  opcoes={opcoesLista(opcoesDe(base, "cargo"))}
                />
                <FiltroMultiplo
                  key={`departamento-${filtros.departamento ?? ""}`}
                  nome="departamento"
                  rotulo="Departamento"
                  todos="Todos"
                  selecionados={valoresDoFiltro(filtros.departamento)}
                  opcoes={opcoesLista(departamentosDe(base), "Nenhum departamento")}
                />
                <FiltroMultiplo
                  key={`funcao-${filtros.funcao ?? ""}`}
                  nome="funcao"
                  rotulo="Função"
                  todos="Todas"
                  selecionados={valoresDoFiltro(filtros.funcao)}
                  opcoes={opcoesLista(funcoesDe(base), "Nenhuma função")}
                />
                <FiltroMultiplo
                  key={`contrato-${filtros.contrato ?? ""}`}
                  nome="contrato"
                  rotulo="Tipo de contrato"
                  todos="Todos"
                  selecionados={valoresDoFiltro(filtros.contrato)}
                  opcoes={opcoesLista(opcoesDe(base, "contrato"))}
                />
                <FiltroMultiplo
                  key={`jornada-${filtros.jornada ?? ""}`}
                  nome="jornada"
                  rotulo="Jornada"
                  todos="Todas"
                  selecionados={valoresDoFiltro(filtros.jornada)}
                  opcoes={opcoesLista(opcoesDe(base, "jornada"))}
                />
                <FiltroMultiplo
                  key={`nivel-${filtros.nivel ?? ""}`}
                  nome="nivel"
                  rotulo="Nível salarial"
                  todos="Todos"
                  selecionados={valoresDoFiltro(filtros.nivel)}
                  opcoes={opcoesLista(opcoesDe(base, "nivel"), "Sem nível")}
                />
                <FiltroMultiplo
                  key={`cidade-${filtros.cidade ?? ""}`}
                  nome="cidade"
                  rotulo="Cidade"
                  todos="Todas"
                  selecionados={valoresDoFiltro(filtros.cidade)}
                  opcoes={opcoesLista(cidadesDe(base), "Sem endereço")}
                />
                <FiltroMultiplo
                  key={`sexo-${filtros.sexo ?? ""}`}
                  nome="sexo"
                  rotulo="Sexo"
                  todos="Todos"
                  selecionados={valoresDoFiltro(filtros.sexo)}
                  opcoes={opcoesLista(opcoesDe(base, "sexo"))}
                />
                <FiltroMultiplo
                  key={`estadoCivil-${filtros.estadoCivil ?? ""}`}
                  nome="estadoCivil"
                  rotulo="Estado civil"
                  todos="Todos"
                  selecionados={valoresDoFiltro(filtros.estadoCivil)}
                  opcoes={opcoesLista(opcoesDe(base, "estadoCivil"))}
                />
                <FiltroMultiplo
                  key={`escolaridade-${filtros.escolaridade ?? ""}`}
                  nome="escolaridade"
                  rotulo="Escolaridade"
                  todos="Todas"
                  selecionados={valoresDoFiltro(filtros.escolaridade)}
                  opcoes={opcoesLista(opcoesDe(base, "escolaridade"))}
                />
                <Filtro
                  nome="pendencias"
                  rotulo="Cadastro"
                  valor={filtros.pendencias ?? "todos"}
                  opcoes={[
                    { valor: "todos", rotulo: "Todos" },
                    { valor: "com", rotulo: "Com pendência" },
                    { valor: "sem", rotulo: "Completo" },
                  ]}
                />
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
                  nome="emergencia"
                  rotulo="Contato de emergência"
                  valor={filtros.emergencia ?? "todos"}
                  opcoes={[
                    { valor: "todos", rotulo: "Todos" },
                    { valor: "com", rotulo: "Com contato" },
                    { valor: "sem", rotulo: "Sem contato" },
                  ]}
                />
                <Filtro
                  nome="aso"
                  rotulo="ASO"
                  valor={filtros.aso ?? "todos"}
                  opcoes={[
                    { valor: "todos", rotulo: "Todas as situações" },
                    ...Object.entries(FILTRO_ASO).map(([valor, rotulo]) => ({ valor, rotulo })),
                  ]}
                />
                <Filtro
                  nome="aniversarioMes"
                  rotulo="Aniversário em"
                  valor={filtros.aniversarioMes ?? ""}
                  opcoes={[
                    { valor: "", rotulo: "Qualquer mês" },
                    { valor: MES_ATUAL, rotulo: `Mês corrente (${MESES[Number(hoje.slice(5, 7)) - 1]})` },
                    ...MESES.map((m, i) => ({ valor: String(i + 1), rotulo: m })),
                  ]}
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
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-tempoCasaMin">Anos de casa de</Label>
                    <Input id="f-tempoCasaMin" name="tempoCasaMin" inputMode="numeric" defaultValue={filtros.tempoCasaMin ?? ""} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-tempoCasaMax">até</Label>
                    <Input id="f-tempoCasaMax" name="tempoCasaMax" inputMode="numeric" defaultValue={filtros.tempoCasaMax ?? ""} />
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
                <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-demissaoDe" title="Inclui quem já saiu, mesmo com a situação em Ativos">
                      Desligamento de
                    </Label>
                    <Input id="f-demissaoDe" name="demissaoDe" type="date" defaultValue={filtros.demissaoDe ?? ""} className={DATA} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-demissaoAte">até</Label>
                    <Input id="f-demissaoAte" name="demissaoAte" type="date" defaultValue={filtros.demissaoAte ?? ""} className={DATA} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-salarioMin">Salário-base de (R$)</Label>
                    <Input id="f-salarioMin" name="salarioMin" inputMode="decimal" defaultValue={filtros.salarioMin ?? ""} placeholder="0,00" />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="f-salarioMax">até (R$)</Label>
                    <Input id="f-salarioMax" name="salarioMax" inputMode="decimal" defaultValue={filtros.salarioMax ?? ""} placeholder="0,00" />
                  </div>
                </div>
              </div>
            </GrupoColapsavel>

            <GrupoColapsavel titulo="Colunas" descricao={`${colunas.length} selecionada(s)`}>
              {/* A ordem escolhida viaja com o formulário; as caixas chegam sempre na ordem da lista. */}
              <input type="hidden" name="ordemColunas" value={colunas.join(",")} />
              <div className="grid gap-1.5 pt-2">
                <p className="text-muted-foreground text-xs font-medium uppercase">Ordem na tabela</p>
                <ol className="flex flex-wrap items-center gap-1.5" aria-label="Ordem das colunas na tabela">
                  {colunas.map((c, i) => {
                    const mover = (delta: -1 | 1) =>
                      urlDe({ ...filtros, colunas: moverColuna(colunas, i, delta).join(",") })
                    const rotulo = rotuloColuna(c, estadoPlano.competencia)
                    return (
                      <li key={c} className="bg-muted/60 flex items-center rounded-md border text-sm">
                        {i > 0 ? (
                          <Link
                            href={mover(-1)}
                            scroll={false}
                            aria-label={`Mover ${rotulo} para a esquerda`}
                            title="Mover para a esquerda"
                            className="hover:bg-muted text-muted-foreground hover:text-foreground rounded-l-md px-1 py-1"
                          >
                            <ChevronLeft className="size-3.5" />
                          </Link>
                        ) : (
                          <span className="w-2" />
                        )}
                        <span className="px-1 py-0.5">
                          <span className="text-muted-foreground mr-1 text-xs tabular-nums">{i + 1}.</span>
                          {rotulo}
                        </span>
                        {i < colunas.length - 1 ? (
                          <Link
                            href={mover(1)}
                            scroll={false}
                            aria-label={`Mover ${rotulo} para a direita`}
                            title="Mover para a direita"
                            className="hover:bg-muted text-muted-foreground hover:text-foreground rounded-r-md px-1 py-1"
                          >
                            <ChevronRight className="size-3.5" />
                          </Link>
                        ) : (
                          <span className="w-2" />
                        )}
                      </li>
                    )
                  })}
                  {colunas.join(",") !== colunasNaOrdemDaLista(colunas).join(",") && (
                    <li>
                      <Link
                        href={urlDe({ ...filtros, colunas: colunasNaOrdemDaLista(colunas).join(",") })}
                        scroll={false}
                        className="text-muted-foreground hover:text-foreground px-1 text-xs underline underline-offset-2"
                      >
                        Voltar à ordem padrão
                      </Link>
                    </li>
                  )}
                </ol>
              </div>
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
                Marque as colunas e clique em Aplicar; sem nenhuma marcada, valem as padrão. As
                recém-marcadas entram no fim; use as setas acima para mudar a ordem.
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

      {/* No papel, o resumo sai sem a instrução de clique e sem a seta (só a tela usa). */}
      {linhas.length > 0 && (
        <div className="print:[&_summary_svg]:hidden print:[&_summary>span>span+span]:hidden">
        <GrupoColapsavel
          titulo="Resumo"
          descricao="Totais e distribuições deste recorte; clique numa barra para filtrar por ela (“Outros” e “Não informado” da idade e do tempo de casa não filtram)."
          aberto
        >
          <div className="pt-2">
            <ResumoRelatorio
              resumo={resumo}
              mesPlano={mesPlano}
              hrefDe={(f) => (f.filtro ? urlDe({ ...filtros, colunas: colunas.join(","), ...f.filtro }) : null)}
            />
          </div>
        </GrupoColapsavel>
        </div>
      )}

      {/* No papel o cartão não recorta nada (o overflow-hidden dele cortava a última coluna e a última linha). */}
      <Card className="print:overflow-visible print:rounded-none print:py-0 print:shadow-none print:ring-0">
        <CardHeader className="print:hidden">
          <CardTitle className="text-base">Resultado</CardTitle>
          <CardDescription>
            {linhas.length} {rotuloSituacao}
            {usaPlano && estadoPlano.situacao !== "falha" && ` · valores do plano de saúde de ${mesPlano}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="print:px-0">
          {linhas.length === 0 ? (
            <EstadoVazio>Ninguém neste recorte.</EstadoVazio>
          ) : (
            // Cabeçalho fixo ao rolar (11/12/2026): a tabela rola dentro da própria caixa,
            // da altura da tela, e o cabeçalho fica grudado no topo dela. No papel, sem caixa.
            <div className="[&_[data-slot=table-container]]:max-h-[calc(100dvh-9rem)] [&_[data-slot=table-container]]:overflow-auto [&_[data-slot=table-container]]:overscroll-contain print:[&_[data-slot=table-container]]:max-h-none print:[&_[data-slot=table-container]]:overflow-visible">
              {/* No papel: letra menor, células justas, cabeçalho repetido em cada página e linha sem quebrar ao meio. */}
              <Table className="print:text-[8pt] print:leading-tight print:[&_td]:px-1 print:[&_td]:py-0.5 print:[&_th]:h-auto print:[&_th]:px-1 print:[&_th]:py-1">
                <TableHeader className="print:[display:table-header-group]">
                  <TableRow>
                    {colunas.map((c) => {
                      // Clicar no título ordena por ela; clicar de novo inverte. Sem ordem escolhida, vale o nome.
                      const atual = (filtros.ordem ?? "nome") === c
                      const desc = atual && filtros.dir === "desc"
                      const Seta = !atual ? ArrowUpDown : desc ? ArrowDown : ArrowUp
                      return (
                        <TableHead
                          key={c}
                          aria-sort={atual ? (desc ? "descending" : "ascending") : undefined}
                          className="bg-card sticky top-0 z-10 whitespace-nowrap shadow-[inset_0_-1px_0_var(--color-border)] print:static print:whitespace-normal print:shadow-none"
                        >
                          <Link
                            href={urlDe({ ...filtros, colunas: colunas.join(","), ordem: c, dir: atual && !desc ? "desc" : "asc" })}
                            scroll={false}
                            title={atual ? (desc ? "Ordenado do maior para o menor; clique para inverter" : "Ordenado do menor para o maior; clique para inverter") : "Ordenar por esta coluna"}
                            className="group/titulo hover:text-foreground inline-flex items-center gap-1 print:pointer-events-none"
                          >
                            {rotuloColuna(c, estadoPlano.competencia)}
                            <Seta
                              aria-hidden
                              className={`size-3.5 shrink-0 print:hidden ${atual ? "text-foreground" : "text-muted-foreground/50 opacity-0 group-hover/titulo:opacity-100 group-focus-visible/titulo:opacity-100"}`}
                            />
                          </Link>
                        </TableHead>
                      )
                    })}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {linhas.map((l) => (
                    <TableRow key={l.usuarioId} className="print:break-inside-avoid">
                      {colunas.map((c) => {
                        const valor = valorDaColuna(l, c, hoje)
                        if (c === "nome") {
                          return (
                            <TableCell key={c} className={`max-w-64 truncate font-medium ${NO_PAPEL}`}>
                              <Link href={`/painel/pessoal/${l.usuarioId}`} className="hover:underline">
                                {valor || "(sem nome)"}
                              </Link>
                            </TableCell>
                          )
                        }
                        return (
                          <TableCell
                            key={c}
                            className={`whitespace-nowrap ${["cpf", "matricula", "idade", "dependentes", "dependentesMenores14", "dependentesMenores21", "salarioBase", "nascimento", "admissao", "demissao", "aniversario", "feriasSaldo", "feriasPrazo", "planoVidas", "planoMensalidade", "planoEntidade", "planoDesconto"].includes(c) ? "tabular-nums" : ""} ${["cargo", "funcoes", "departamentos", "motivoDesligamento", "email", "emailCorporativo"].includes(c) ? "max-w-56 truncate" : ""} ${c === "dependentesNomes" || c === "planoAlertas" || c === "pendencias" ? "min-w-72 !whitespace-normal print:min-w-0" : ""} ${NO_PAPEL}`}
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
