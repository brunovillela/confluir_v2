import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { CabecalhoFuncionario } from "@/components/pessoal/cabecalho-funcionario"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { funcionariosParaSelecao, urlArquivoPessoal } from "@/lib/db/pessoal"
import { funcionarioDaArea } from "@/lib/db/pessoal-area"
import {
  alunosDoTreinamento,
  buscarTreinamento,
  turmasDoTreinamento,
} from "@/lib/db/treinamentos"
import { formatarData } from "@/lib/formato"
import { recorteDaLista, urlNaLista } from "@/lib/lista-estado"
import { VoltarLista } from "@/components/voltar-lista"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { EstadoVazio } from "@/components/estado-vazio"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { controleAtivo, departamentosParaDocumento } from "@/lib/db/documentos-controlados"
import { especificacaoDoTreinamento } from "@/lib/db/documentos-especificacao"
import { SELO_VERSAO } from "@/lib/documentos-constantes"
import { podeAcessar } from "@/lib/permissoes"
import { CAMPOS_CONTEUDO, SELO_TURMA } from "@/lib/treinamentos"

import { atualizarEspecificacaoAction } from "../actions"
import { AlunoTreinamentoForm, ExcluirAlunoBotao } from "./aluno-itens"
import { ConteudoForm, EspecificacaoForm, TurmaForm } from "./turma-form"

export const metadata: Metadata = { title: "Treinamento — Confluir" }

export default async function TreinamentoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  /** pessoa: veio da trilha do funcionário — mostra o cabeçalho dele e volta para lá. */
  searchParams: Promise<{ salvo?: string; editar?: string; pessoa?: string; linha?: string; turmaExcluida?: string }>
}) {
  const sessao = await requirePermissao("pessoal_gestao")

  const { id } = await params
  const paramsBusca = await searchParams
  const { salvo, editar, pessoa, linha } = paramsBusca
  // Editar e Cancelar mantêm o recorte (ex.: ?pessoa=) e voltam na linha do aluno.
  const recorte = recorteDaLista(paramsBusca)
  const naLista = (extras: Record<string, string> = {}, ancora?: string) =>
    urlNaLista(`/painel/pessoal/treinamentos/${id}`, recorte, extras, ancora)
  const [treinamento, funcionarios] = await Promise.all([
    buscarTreinamento(id),
    funcionariosParaSelecao(),
  ])
  if (!treinamento) notFound()
  const funcionario = pessoa ? await funcionarioDaArea(pessoa) : null
  const voltar = funcionario
    ? { href: `/painel/pessoal/treinamentos/funcionario/${funcionario.usuarioId}`, rotulo: funcionario.nome }
    : { href: "/painel/pessoal/treinamentos", rotulo: "Treinamentos" }

  const [alunos, turmas, controlados] = await Promise.all([alunosDoTreinamento(treinamento), turmasDoTreinamento(id), controleAtivo()])
  const preenchidos = CAMPOS_CONTEUDO.filter((c) => treinamento[c.nome]).length
  const vencidos = alunos.filter((a) => a.vencido).length

  const urls = new Map<string, string | null>()
  for (const a of alunos) {
    urls.set(a.id, await urlArquivoPessoal(a.certificado_url))
  }

  const emEdicao = editar ? (alunos.find((a) => a.id === editar && !a.turma_id) ?? null) : null

  return (
    <>
      <RotuloTrilha valores={{ [id]: treinamento.treinamento ?? "(sem nome)" }} />
      {funcionario ? (
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-1 self-start">
          <Link href={voltar.href}>
            <ArrowLeft />
            {voltar.rotulo}
          </Link>
        </Button>
      ) : (
        // Volta à lista de onde veio (Funcionários ou Catálogo) como estava.
        <VoltarLista
          chave="treinamentos-turma"
          base="/painel/pessoal/treinamentos"
          rotulo={voltar.rotulo}
          ancora={`registro-${id}`}
          className="-ml-2 mb-1 self-start"
        />
      )}
      {funcionario && (
        <CabecalhoFuncionario
          funcionario={funcionario}
          area="treinamentos"
          permissoes={sessao.permissoes}
          titulo={`${funcionario.nome} — ${treinamento.treinamento ?? "treinamento"}`}
        />
      )}
      <div>
        {funcionario ? (
          <h2 className="text-base font-semibold">{treinamento.treinamento ?? "(sem nome)"}</h2>
        ) : (
          <h1 className="text-2xl font-semibold tracking-tight">{treinamento.treinamento ?? "(sem nome)"}</h1>
        )}
        <p className="text-muted-foreground mt-1 text-xs">
          {alunos.length === 1 ? "1 registro" : `${alunos.length} registros`}
          {treinamento.carga_horaria !== null && (
            <>
              {" "}
              · carga horária{" "}
              {treinamento.carga_horaria.toLocaleString("pt-BR", {
                maximumFractionDigits: 1,
              })}
              h
            </>
          )}
          {" · "}
          {treinamento.vencimento_meses
            ? `validade de ${treinamento.vencimento_meses} meses`
            : "não expira"}
          {vencidos > 0 && (
            <> · {vencidos} vencido{vencidos === 1 ? "" : "s"}</>
          )}
        </p>
      </div>

      {/* Salvo numa linha: o aviso fica junto da lista, onde a tela volta. */}
      {salvo === "1" && !linha && (
        <Alert variant="success">
          <AlertDescription>Salvo com sucesso.</AlertDescription>
        </Alert>
      )}

      {paramsBusca.turmaExcluida === "1" && (
        <Alert variant="success">
          <AlertDescription>Turma excluída.</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Turmas</CardTitle>
          <CardDescription>Programe a turma, inclua os participantes e registre a presença ao final.</CardDescription>
        </CardHeader>
        <CardContent>
          {turmas.length === 0 ? (
            <EstadoVazio className="py-4">Nenhuma turma ainda.</EstadoVazio>
          ) : (
            <ul className="divide-y text-sm">
              {turmas.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <span>
                    <Link href={`/painel/pessoal/treinamentos/${id}/turmas/${t.id}`} className="font-medium hover:underline">
                      {formatarData(t.inicio)}
                      {t.termino && t.termino !== t.inicio && <> a {formatarData(t.termino)}</>}
                    </Link>
                    {(t.horario || t.local) && <span className="text-muted-foreground"> · {[t.horario, t.local].filter(Boolean).join(" · ")}</span>}
                  </span>
                  <span className="text-muted-foreground flex items-center gap-2 text-xs">
                    {t.situacao === "realizada"
                      ? `${t.concluiram} de ${t.participantes} concluíram`
                      : t.participantes === 1
                        ? "1 participante"
                        : `${t.participantes} participantes`}
                    <Badge variant={SELO_TURMA[t.situacao].tom}>{SELO_TURMA[t.situacao].rotulo}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <GrupoColapsavel titulo="Nova turma" descricao="Datas, local e quem conduz">
        <TurmaForm treinamentoId={id} />
      </GrupoColapsavel>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quem já fez</CardTitle>
          <CardDescription>
            A validade do certificado é calculada a partir do término do
            treinamento.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {salvo === "1" && linha && (
            <Alert variant="success">
              <AlertDescription>Salvo com sucesso.</AlertDescription>
            </Alert>
          )}
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Funcionário</TableHead>
                  <TableHead>Período</TableHead>
                  <TableHead>Válido até</TableHead>
                  <TableHead>Certificado</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alunos.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-muted-foreground h-20 text-center text-sm"
                    >
                      Ninguém fez este treinamento ainda.
                    </TableCell>
                  </TableRow>
                )}
                {alunos.map((a) => (
                  <TableRow
                    key={a.id}
                    id={`registro-${a.id}`}
                    className={`scroll-mt-20 ${linha === a.id ? "bg-success/10" : editar === a.id ? "bg-muted/50" : ""}`}
                  >
                    <TableCell className="max-w-56 font-medium">
                      {a.aluno_id ? (
                        <Link
                          href={`/painel/pessoal/treinamentos/funcionario/${a.aluno_id}`}
                          className="hover:underline"
                        >
                          <span className="block truncate">
                            {a.alunoNome ?? "(sem nome)"}
                          </span>
                        </Link>
                      ) : (
                        "(sem funcionário)"
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatarData(a.data_inicio)}
                      {a.data_termino && a.data_termino !== a.data_inicio && (
                        <> – {formatarData(a.data_termino)}</>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {a.valido_ate ? (
                        a.vencido ? (
                          <Badge
                            variant="warning"
                           
                          >
                            Venceu {formatarData(a.valido_ate)}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">
                            {a.renovado ? `Venceu ${formatarData(a.valido_ate)}, já refeito` : formatarData(a.valido_ate)}
                          </span>
                        )
                      ) : (
                        <span className="text-muted-foreground text-xs">
                          Não expira
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {urls.get(a.id) ? (
                        <a
                          href={urls.get(a.id)!}
                          target="_blank"
                          rel="noreferrer"
                          className="text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
                        >
                          Abrir <ExternalLink className="size-3" />
                        </a>
                      ) : (
                        <span className="text-muted-foreground text-xs">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {a.turma_id ? (
                        <div className="text-right">
                          <Link href={`/painel/pessoal/treinamentos/${id}/turmas/${a.turma_id}`} className="text-primary text-xs hover:underline">
                            Ver turma
                          </Link>
                        </div>
                      ) : (
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          asChild
                          className="px-2"
                        >
                          <Link
                            href={naLista({ editar: a.id }, "formulario-aluno")}
                          >
                            Editar
                          </Link>
                        </Button>
                        <ExcluirAlunoBotao treinamentoId={id} id={a.id} />
                      </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* key força remontagem ao alternar criar/editar (defaultValue). */}
      <AlunoTreinamentoForm
        key={emEdicao?.id ?? "novo"}
        voltarHref={emEdicao ? naLista({}, `registro-${emEdicao.id}`) : undefined}
        treinamentoId={id}
        funcionarios={funcionarios}
        aluno={
          emEdicao
            ? {
                id: emEdicao.id,
                aluno_id: emEdicao.aluno_id,
                alunoNome: emEdicao.alunoNome,
                data_inicio: emEdicao.data_inicio,
                data_termino: emEdicao.data_termino,
                temCertificado: Boolean(emEdicao.certificado_url),
              }
            : undefined
        }
      />

      <GrupoColapsavel
        titulo="Conteúdo do treinamento"
        descricao="Público, objetivos, programa, metodologia e avaliação"
        resumo={<Badge variant="secondary">{preenchidos} de {CAMPOS_CONTEUDO.length}</Badge>}
      >
        <ConteudoForm treinamentoId={id} conteudo={treinamento} />
      </GrupoColapsavel>

      {controlados && <Especificacao treinamentoId={id} edita={podeAcessar(sessao.permissoes, "ferramentas_documentos_edicao")} />}
    </>
  )
}

/** O documento controlado que descreve o treinamento (Ferramentas › Documentos). */
async function Especificacao({ treinamentoId, edita }: { treinamentoId: string; edita: boolean }) {
  const e = await especificacaoDoTreinamento(treinamentoId)
  if (!e && !edita) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Especificação do treinamento</CardTitle>
        <CardDescription>Documento controlado preenchido com o conteúdo deste cadastro.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {!e ? (
          <EspecificacaoForm treinamentoId={treinamentoId} departamentos={await departamentosParaDocumento()} />
        ) : (
          <>
            <p className="flex flex-wrap items-center gap-2">
              {edita ? (
                <Link href={`/painel/ferramentas/documentos/${e.documentoId}`} className="text-primary font-medium hover:underline">
                  {e.codigo ?? "Abrir especificação"}
                </Link>
              ) : (
                <span className="font-medium">{e.codigo ?? "Sem código"}</span>
              )}
              {e.situacao && <Badge variant="secondary">{SELO_VERSAO[e.situacao].rotulo}</Badge>}
            </p>
            {e.desatualizada && (
              <div className="grid justify-items-start gap-2">
                <p className="text-warning-fg">A especificação está diferente deste cadastro.</p>
                <AcaoDocumento
                  acao={atualizarEspecificacaoAction}
                  campos={{ treinamento_id: treinamentoId }}
                  rotulo={e.situacao === "vigente" ? "Abrir revisão com o conteúdo atual" : "Atualizar especificação"}
                />
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
