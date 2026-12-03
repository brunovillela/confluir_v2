import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, BadgeCheck, ExternalLink, FileSpreadsheet, Search } from "lucide-react"

import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { podeAcessar } from "@/lib/permissoes"
import { nomesDeEmpresas } from "@/lib/db/fontes"
import { regrasFiliacao } from "@/lib/db/organizacao"
import {
  buscarRemessa,
  depositosDaFonte,
  formasDosLancamentos,
  listarRemessas,
  recebimentosDaRemessa,
  relatorioFonteRemessa,
  valoresAtipicos,
} from "@/lib/db/receitas"
import { ROTULO_CURTO_FORMA_RECEBIMENTO } from "@/lib/filiacao"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"

import { EnviarContribuicoes } from "./enviar-contribuicoes"
import { ExcluirLancamentosFonte } from "./excluir-lancamentos-fonte"
import { LancamentoAcoes } from "./lancamento-acoes"
import {
  ListaAtivosNaoPagantes,
  ListaPagantesNaoAtivos,
} from "./listas-conferencia"
import { excluirDeposito } from "./actions"
import { RecebimentoForm } from "./recebimento-form"
import { TrocarRemessa } from "./trocar-remessa"

export const metadata: Metadata = { title: "Relatório da fonte — Confluir" }

// A leitura da relação pela IA roda em blocos e pode levar minutos em listas
// de milhares de linhas (server action desta página).
export const maxDuration = 300

const POR_PAGINA = 100

export default async function RelatorioFontePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; fonteId: string }>
  searchParams: Promise<{
    busca?: string
    pagina?: string
    salvo?: string
    contribuicao?: string
    excluido?: string
    fonte_limpa?: string
    condicoes?: string
    /** Depósito em correção no formulário. */
    deposito?: string
    erroDeposito?: string
  }>
}) {
  const sessao = await requirePermissao("filiacao_receitas", ["filiacao_gestao"])

  const { id, fonteId } = await params
  const sp = await searchParams
  const busca = sp.busca ?? ""
  // "sem-fonte": lançamentos sem fonte pagadora (Pix/boleto direto à entidade).
  const semFonte = fonteId === "sem-fonte"

  const [remessa, cargaRelatorio, recebimentos, nomes, todasRemessas, regras] =
    await Promise.all([
    buscarRemessa(id),
    relatorioFonteRemessa(id, semFonte ? null : fonteId).then(
      (relatorio) => ({ relatorio, erro: null as string | null }),
      (e: unknown) => ({
        relatorio: null,
        erro:
          e instanceof Error && e.message.includes("timeout")
            ? "A consulta dos lançamentos excedeu o tempo limite do banco — recarregue a página."
            : "Falha ao carregar o relatório.",
      })
    ),
    recebimentosDaRemessa(id),
    semFonte ? Promise.resolve(new Map<string, string>()) : nomesDeEmpresas([fonteId]),
    listarRemessas(),
    regrasFiliacao(),
  ])
  const [depositos, atipicos] = semFonte
    ? [[], []]
    : await Promise.all([depositosDaFonte(id, fonteId), valoresAtipicos(id, fonteId)])
  const emCorrecao = depositos.find((d) => d.id === sp.deposito && !d.conciliado && !d.doExtrato) ?? null
  if (!remessa) notFound()

  const opcoesRemessa = todasRemessas
    .filter((r) => r.id !== id)
    .map((r) => ({ id: r.id, rotulo: `${r.rotulo} ${r.tipo ?? ""}`.trim() }))

  const nomeFonte = semFonte ? "Sem fonte pagadora" : (nomes.get(fonteId) ?? "(sem nome)")
  const recebimento = semFonte ? null : (recebimentos.get(fonteId) ?? null)
  // Com a regra "a filiação depende de fonte", nada novo entra sem fonte.
  const podeEnviar = !semFonte || !regras.exigeFonte

  // Comprovantes: caminho no Storage vira link assinado; URLs antigas passam direto.
  const urlsComprovante = new Map<string, string>()
  const caminhos = depositos.flatMap((d) => (d.comprovante ? [d] : []))
  if (caminhos.length) {
    const admin = await createAdminClient()
    await Promise.all(
      caminhos.map(async (d) => {
        if (/^https?:\/\//.test(d.comprovante!)) urlsComprovante.set(d.id, d.comprovante!)
        else {
          const { data } = await admin.storage.from("comprovantes").createSignedUrl(d.comprovante!, 3600)
          if (data?.signedUrl) urlsComprovante.set(d.id, data.signedUrl)
        }
      })
    )
  }

  const relatorio = cargaRelatorio.relatorio ?? {
    lancamentos: [],
    naoEncontrados: [],
    pagantesNaoAtivos: [],
    ativosNaoPagantes: [],
  }
  const { lancamentos, naoEncontrados, pagantesNaoAtivos, ativosNaoPagantes, nomesIndisponiveis } =
    relatorio

  const total = lancamentos.reduce((s, l) => s + (l.valor ?? 0), 0)
  const valores = lancamentos.map((l) => l.valor ?? 0)
  const stats = {
    total,
    pagantes: lancamentos.length,
    media: lancamentos.length ? total / lancamentos.length : 0,
    maior: valores.length ? Math.max(...valores) : 0,
    menor: valores.length ? Math.min(...valores) : 0,
  }

  const termo = busca.trim().toLowerCase()
  const filtrados = termo
    ? lancamentos.filter((l) => (l.nome ?? "").toLowerCase().includes(termo))
    : lancamentos
  const pagina = Math.max(1, Number(sp.pagina) || 1)
  const totalPaginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA))
  const paginaAtual = Math.min(pagina, totalPaginas)
  const daPagina = filtrados.slice(
    (paginaAtual - 1) * POR_PAGINA,
    paginaAtual * POR_PAGINA
  )
  const formas = await formasDosLancamentos(daPagina.map((l) => l.id))
  const urlPagina = (p: number) =>
    `/painel/filiados/receitas/${id}/${fonteId}?${new URLSearchParams({
      ...(busca ? { busca } : {}),
      ...(p > 1 ? { pagina: String(p) } : {}),
    }).toString()}`

  return (
    <>
      <RotuloTrilha
        valores={{
          [id]: `Remessa ${remessa.tipo ?? ""} ${remessa.rotulo}`.trim(),
          [fonteId]: nomeFonte,
        }}
      />
      {sp.fonte_limpa && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>
            {Number(sp.fonte_limpa).toLocaleString("pt-BR")} lançamento(s) desta
            fonte foram excluídos.
          </AlertDescription>
        </Alert>
      )}
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={`/painel/filiados/receitas/${id}`}>
            <ArrowLeft />
            Remessa {remessa.tipo ?? ""} {remessa.rotulo}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          Remessa {remessa.tipo ?? ""} {remessa.rotulo} —{" "}
          {semFonte ? (
            nomeFonte
          ) : (
            <Link
              href={`/painel/representacao/empregadores/${fonteId}`}
              className="underline-offset-4 hover:underline"
            >
              {nomeFonte}
            </Link>
          )}
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          {stats.pagantes.toLocaleString("pt-BR")} filiado
          {stats.pagantes === 1 ? "" : "s"} pagante
          {stats.pagantes === 1 ? "" : "s"} · média{" "}
          {formatarMoeda(stats.media)} · maior {formatarMoeda(stats.maior)} ·
          menor {formatarMoeda(stats.menor)} · informado{" "}
          {formatarMoeda(stats.total)}
        </p>
        <Button variant="outline" size="sm" asChild className="mt-3">
          <a href={`/painel/filiados/receitas/${id}/${fonteId}/exportar`} download>
            <FileSpreadsheet />
            Exportar XLSX
          </a>
        </Button>
      </div>

      {sp.salvo === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Registro salvo.</AlertDescription>
        </Alert>
      )}
      {sp.contribuicao === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Contribuição incluída.</AlertDescription>
        </Alert>
      )}
      {sp.excluido === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Lançamento excluído.</AlertDescription>
        </Alert>
      )}
      {sp.condicoes === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>
            Condição dos cadastros marcados atualizada.
          </AlertDescription>
        </Alert>
      )}
      {remessa.aberto === false && (
        <Alert variant="warning">
          <AlertDescription>
            Remessa fechada: a relação não aceita lançamento, exclusão nem troca de valor. Para corrigir, reabra a remessa em{" "}
            <Link href={`/painel/filiados/receitas/${id}/editar`} className="font-medium underline">Editar</Link>. Depósitos e pagamentos por Pix continuam entrando.
          </AlertDescription>
        </Alert>
      )}
      {cargaRelatorio.erro && (
        <Alert variant="destructive">
          <AlertDescription>{cargaRelatorio.erro}</AlertDescription>
        </Alert>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="grid gap-4 xl:order-2">
      {!semFonte && (
      <GrupoColapsavel
        titulo="Recebimento"
        descricao="Depósito bancário desta fonte na remessa"
        resumo={
          recebimento?.data || recebimento?.valor ? (
            <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap">
              <BadgeCheck className="size-4 text-success-fg" />
              {formatarData(recebimento.data)} ·{" "}
              {formatarMoeda(recebimento.valor)}
            </span>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">
              Sem registro
            </Badge>
          )
        }
      >
        <div className="grid gap-4">
          {sp.erroDeposito && (
            <Alert variant="destructive">
              <AlertDescription>{sp.erroDeposito}</AlertDescription>
            </Alert>
          )}
          {depositos.length > 0 && (
            <ul className="divide-y rounded-md border text-sm">
              {depositos.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <span className="tabular-nums">{formatarData(d.data)}</span>
                  <span className="font-medium tabular-nums">{formatarMoeda(d.valor)}</span>
                  {d.conciliado && (
                    <Badge variant="outline" className="border-success/40 text-success-fg">
                      Conciliado com o extrato
                    </Badge>
                  )}
                  {urlsComprovante.get(d.id) && (
                    <a
                      href={urlsComprovante.get(d.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs underline underline-offset-2"
                    >
                      Comprovante
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                  {!d.conciliado && !d.doExtrato && (
                    <span className="ml-auto flex items-center gap-1">
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/painel/filiados/receitas/${id}/${fonteId}?deposito=${d.id}`}>Corrigir</Link>
                      </Button>
                      <form action={excluirDeposito}>
                        <input type="hidden" name="remessa_id" value={id} />
                        <input type="hidden" name="fonte_id" value={fonteId} />
                        <input type="hidden" name="comprovacao_id" value={d.id} />
                        <Button type="submit" size="sm" variant="ghost" className="text-destructive">
                          Excluir
                        </Button>
                      </form>
                    </span>
                  )}
                </li>
              ))}
              {depositos.length > 1 && (
                <li className="text-muted-foreground flex gap-3 px-3 py-2 text-xs">
                  <span>Total de {depositos.length} depósitos</span>
                  <span className="text-foreground font-medium tabular-nums">
                    {formatarMoeda(depositos.reduce((t, x) => t + (x.valor ?? 0), 0))}
                  </span>
                </li>
              )}
            </ul>
          )}
          <p className="text-muted-foreground text-xs">
            {emCorrecao
              ? "Corrigindo o depósito marcado. Depósito conciliado com o extrato não se corrige aqui."
              : depositos.length
                ? "A fonte pagou em mais de uma transferência? Registre cada depósito: o recebimento é a soma."
                : "Registre o depósito da fonte nesta remessa — ou concilie o crédito pelo extrato em Financeiro › Conciliação."}
          </p>
          <RecebimentoForm
            key={emCorrecao?.id ?? "novo"}
            remessaId={id}
            fonteId={fonteId}
            atual={emCorrecao}
          />
        </div>
      </GrupoColapsavel>
      )}

      <GrupoColapsavel
        titulo="Enviar relação de pagamentos"
        descricao={
          semFonte
            ? "Pagamentos feitos direto à entidade, sem fonte pagadora"
            : "Importa a remessa de contribuições (CSV) ou inclui um filiado por vez"
        }
      >
        {podeEnviar ? (
          <EnviarContribuicoes
            remessaId={id}
            fonteId={fonteId}
            ativosNaoPagantes={ativosNaoPagantes}
          />
        ) : (
          <Alert variant="warning">
            <AlertDescription>
              Pela regra da entidade, todo recebimento fica vinculado a uma fonte pagadora —
              envie a lista pela fonte (inclusive Pix e boleto). A regra fica em Institucional ›
              Organização › Regras de filiação.
            </AlertDescription>
          </Alert>
        )}
      </GrupoColapsavel>

      <GrupoColapsavel
        titulo={semFonte ? "Gerenciar lançamentos sem fonte" : "Gerenciar lançamentos desta fonte"}
        descricao={semFonte ? "Excluir a relação enviada" : "Mover para outra remessa ou excluir a relação enviada"}
      >
        <div className="grid gap-6">
          {!semFonte && (
          <div className="grid gap-1.5">
            <p className="text-sm font-medium">Trocar remessa</p>
            <p className="text-muted-foreground text-xs">
              Move os recebimentos desta fonte para outra remessa.
            </p>
            <TrocarRemessa
              remessaId={id}
              fonteId={fonteId}
              opcoes={opcoesRemessa}
            />
          </div>
          )}
          <div className="border-destructive/30 grid gap-2 rounded-md border border-dashed p-3">
            <p className="text-destructive text-sm font-medium">
              {semFonte ? "Excluir todos os lançamentos sem fonte" : "Excluir todos os lançamentos desta fonte"}
            </p>
            <ExcluirLancamentosFonte
              remessaId={id}
              fonteId={fonteId}
              quantidade={lancamentos.length}
            />
          </div>
        </div>
      </GrupoColapsavel>

      {!semFonte && (
      <GrupoColapsavel
        titulo="Filiados ativos não pagantes"
        descricao="Ativos com vínculo nesta fonte fora da relação enviada"
        resumo={
          <Badge variant="outline" className="text-muted-foreground tabular-nums">
            {ativosNaoPagantes.length.toLocaleString("pt-BR")}
          </Badge>
        }
      >
        <ListaAtivosNaoPagantes
          remessaId={id}
          fonteId={fonteId}
          linhas={ativosNaoPagantes}
        />
      </GrupoColapsavel>
      )}

      {!semFonte && (atipicos === null || atipicos.length > 0) && (
        <GrupoColapsavel
          titulo="Valores para conferir"
          descricao="Negativos (estorno) e valores acima do dobro ou abaixo da metade do que a pessoa costuma pagar nesta fonte"
          resumo={
            <Badge variant="outline" className="border-warning/40 text-warning-fg tabular-nums">
              {atipicos === null ? "!" : atipicos.length.toLocaleString("pt-BR")}
            </Badge>
          }
        >
          {atipicos === null ? (
            <p className="text-muted-foreground text-sm">Não foi possível conferir os valores agora. Recarregue a página.</p>
          ) : (
            <div className="grid gap-2">
              <p className="text-muted-foreground text-xs">
                {(["negativo", "acima", "abaixo"] as const)
                  .map((m) => [m, atipicos.filter((a) => a.motivo === m).length] as const)
                  .filter(([, n]) => n > 0)
                  .map(([m, n]) => `${n.toLocaleString("pt-BR")} ${m === "negativo" ? "negativo(s)" : m === "acima" ? "acima do usual" : "abaixo do usual"}`)
                  .join(" · ")}
                . O usual é a mediana do que a pessoa pagou nas 6 remessas anteriores do mesmo tipo. Muitos valores acima
                do usual no mesmo mês costumam ser retroativo ou reajuste; confira com a empresa se não for o caso.
              </p>
              <ul className="divide-y text-sm">
                {atipicos.map((a) => (
                  <li key={a.lancamentoId} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate">
                      {a.filiadoId ? (
                        <Link href={`/painel/filiados/${a.filiadoId}`} className="hover:underline">
                          {a.nome ?? a.cpf ?? "(sem nome)"}
                        </Link>
                      ) : (
                        (a.nome ?? a.cpf ?? "(sem nome)")
                      )}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      <strong className={a.valor < 0 ? "text-destructive" : "text-foreground"}>{formatarMoeda(a.valor)}</strong>
                      {a.usual !== null && <> · usual {formatarMoeda(a.usual)}</>}
                      {a.motivo === "negativo" && " · estorno?"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </GrupoColapsavel>
      )}

      <GrupoColapsavel
        titulo="Pagantes não ativos"
        descricao={`Pagamentos sem cadastro encontrado ou sem condição “Ativo”${nomesIndisponiveis ? " — os nomes da relação não carregaram agora; recarregue a página" : ""}`}
        resumo={
          <Badge variant="outline" className="text-muted-foreground tabular-nums">
            {(naoEncontrados.length + pagantesNaoAtivos.length).toLocaleString(
              "pt-BR"
            )}
          </Badge>
        }
      >
        <ListaPagantesNaoAtivos
          remessaId={id}
          fonteId={fonteId}
          pagantes={pagantesNaoAtivos.map((l) => ({
            id: l.id,
            filiadoId: l.filiadoId!,
            nome: l.nome,
            condicao: l.condicao,
            valor: l.valor,
            parecido: l.parecido,
          }))}
          naoEncontrados={naoEncontrados.map((l) => ({
            id: l.id,
            nome: l.nome,
            matriculaFonte: l.matriculaFonte,
            cpf: l.cpf,
            valor: l.valor,
          }))}
          podeCadastrar={!semFonte && podeAcessar(sessao.permissoes, "filiacao_gestao")}
        />
      </GrupoColapsavel>
        </div>

      <Card className="xl:order-1">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">
                Relatório — filiados pagantes (
                {stats.pagantes.toLocaleString("pt-BR")})
              </CardTitle>
              <CardDescription>
                {semFonte
                  ? "Pagamentos feitos direto à entidade"
                  : "Trabalhadores descontados informados pela fonte"}
              </CardDescription>
            </div>
            <form method="GET" className="relative">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
              <Input
                name="busca"
                defaultValue={busca}
                placeholder="Buscar trabalhador"
                className="w-56 pl-8"
                aria-label="Buscar trabalhador no relatório"
              />
            </form>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          {daPagina.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">
              {termo
                ? `Nenhum pagante encontrado para “${busca.trim()}”.`
                : semFonte
                  ? "Nenhum lançamento sem fonte nesta remessa."
                  : "Nenhum lançamento nesta fonte."}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Filiado</TableHead>
                  <TableHead className="hidden md:table-cell">
                    {semFonte ? "CPF" : "Matrícula na fonte"}
                  </TableHead>
                  <TableHead>Forma</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {daPagina.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="max-w-72 font-medium">
                      <Link
                        href={`/painel/filiados/${l.filiadoId}`}
                        className="hover:underline"
                      >
                        <span className="block truncate">
                          {l.nome ?? "(sem nome)"}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden font-mono text-xs md:table-cell">
                      {(semFonte ? l.cpf : l.matriculaFonte) ?? "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-nowrap">
                      {(() => {
                        const forma = formas.get(l.id)
                        // Lançamento antigo (sem forma) veio pela fonte: desconto em folha.
                        if (forma) return ROTULO_CURTO_FORMA_RECEBIMENTO[forma]
                        return semFonte ? "—" : "Consignado"
                      })()}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {formatarMoeda(l.valor)}
                    </TableCell>
                    <TableCell>
                      <LancamentoAcoes
                        remessaId={id}
                        fonteId={fonteId}
                        lancamentoId={l.id}
                        valor={l.valor}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {totalPaginas > 1 && (
            <div className="flex items-center justify-between gap-4">
              <p className="text-muted-foreground text-sm">
                Página {paginaAtual} de {totalPaginas}
              </p>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" asChild disabled={paginaAtual <= 1}>
                  {paginaAtual > 1 ? (
                    <Link href={urlPagina(paginaAtual - 1)}>Anterior</Link>
                  ) : (
                    <span>Anterior</span>
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  disabled={paginaAtual >= totalPaginas}
                >
                  {paginaAtual < totalPaginas ? (
                    <Link href={urlPagina(paginaAtual + 1)}>Próxima</Link>
                  ) : (
                    <span>Próxima</span>
                  )}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      </div>
    </>
  )
}
