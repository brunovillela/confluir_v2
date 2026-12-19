import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, FileSpreadsheet, Trash2 } from "lucide-react"

import { BotaoConfirmar } from "@/components/botao-confirmar"
import { NomeFiliado } from "@/components/nome-filiado"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { formatarCpf } from "@/lib/cpf"
import { apagadaEm, linhasComSituacao, lerVerificacao } from "@/lib/db/filiacao-verificacao-lista"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { FRASE_VIA, ORDEM_SITUACOES, ROTULOS_SITUACAO, type Situacao } from "@/lib/verificacao-lista"

import { AcompanharLeitura } from "../acompanhar-leitura"
import { apagarVerificacaoAction } from "../actions"
import { SituacaoPessoa } from "../situacao-verificacao"

export const metadata: Metadata = { title: "Verificação de filiação — Confluir" }
// A leitura roda no after() da action desta área; a página só acompanha.
export const maxDuration = 300

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BASE = "/painel/filiados/verificar-lista"

export default async function VerificacaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ situacao?: string; provaveis?: string }>
}) {
  await requirePermissao("filiacao_filiados", ["filiacao_gestao", "filiacao_receitas"])
  const { id } = await params
  const { situacao: filtro, provaveis } = await searchParams
  if (!UUID.test(id)) notFound()
  const lido = await lerVerificacao(id)
  if (!lido) notFound()
  const { verificacao: v, cadastros } = lido

  const cabecalho = (
    <>
      <RotuloTrilha valores={{ [id]: v.arquivoNome }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
            <Link href={BASE}>
              <ArrowLeft />
              Verificar filiação por lista
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight break-all">{v.arquivoNome}</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            Enviada em {formatarDataHora(v.criadoEm)}
            {v.criadoPorNome ? ` por ${v.criadoPorNome}` : ""}. Apagada sozinha em {formatarData(apagadaEm(v.criadoEm))}.
          </p>
        </div>
        {v.situacao !== "lendo" && (
          <div className="flex flex-wrap gap-2">
            {v.situacao === "pronta" && (
              <Button asChild variant="outline">
                <a href={`${BASE}/${id}/planilha`}>
                  <FileSpreadsheet />
                  Planilha
                </a>
              </Button>
            )}
            <form action={apagarVerificacaoAction}>
              <input type="hidden" name="id" value={id} />
              <BotaoConfirmar
                variant="ghost"
                className="text-destructive"
                mensagem={{
                  titulo: "Apagar esta verificação?",
                  descricao: "O resultado some do sistema. Os cadastros não mudam.",
                  confirmar: "Apagar",
                  destrutivo: true,
                }}
              >
                <Trash2 />
                Apagar
              </BotaoConfirmar>
            </form>
          </div>
        )}
      </div>
    </>
  )

  if (v.situacao === "lendo") {
    return (
      <>
        {cabecalho}
        <AcompanharLeitura progresso={v.progresso} />
      </>
    )
  }
  if (v.situacao === "erro") {
    return (
      <>
        {cabecalho}
        <Alert variant="destructive">
          <AlertDescription>{v.erro ?? "A leitura falhou."} Envie a lista de novo.</AlertDescription>
        </Alert>
      </>
    )
  }

  const linhas = linhasComSituacao(v.linhas, cadastros)
  const contagem = new Map<Situacao, number>()
  for (const l of linhas) contagem.set(l.situacao, (contagem.get(l.situacao) ?? 0) + 1)
  const nProvaveis = linhas.filter((l) => l.provavel).length
  const filtroValido = ORDEM_SITUACOES.includes(filtro as Situacao) ? (filtro as Situacao) : null
  const soProvaveis = provaveis === "1"
  const visiveis = linhas.filter((l) => (!filtroValido || l.situacao === filtroValido) && (!soProvaveis || l.provavel))

  const chip = (href: string, ativo: boolean, rotulo: string, n: number) => (
    <Link
      key={href}
      href={href}
      scroll={false}
      className={`rounded-full border px-3 py-1 text-sm whitespace-nowrap ${ativo ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}
    >
      {rotulo} <span className="tabular-nums opacity-80">{n}</span>
    </Link>
  )

  return (
    <>
      {cabecalho}

      {v.avisos.length > 0 && (
        <Alert>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {v.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <nav className="flex flex-wrap gap-2" aria-label="Filtrar por resultado">
        {chip(`${BASE}/${id}`, !filtroValido && !soProvaveis, "Todas", linhas.length)}
        {ORDEM_SITUACOES.filter((s) => contagem.get(s)).map((s) =>
          chip(`${BASE}/${id}?situacao=${s}`, filtroValido === s, ROTULOS_SITUACAO[s], contagem.get(s) ?? 0)
        )}
        {nProvaveis > 0 && chip(`${BASE}/${id}?provaveis=1`, soProvaveis, "Conferir (achados só pelo nome)", nProvaveis)}
      </nav>

      <Card>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 text-right">#</TableHead>
                <TableHead>Na lista</TableHead>
                <TableHead>CPF</TableHead>
                <TableHead>Matrícula</TableHead>
                <TableHead>Nascimento</TableHead>
                <TableHead>Resultado</TableHead>
                <TableHead>Cadastro</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visiveis.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground py-6 text-center">
                    Nenhuma linha neste filtro.
                  </TableCell>
                </TableRow>
              ) : (
                visiveis.map((l) => (
                  <TableRow key={l.linha}>
                    <TableCell className="text-muted-foreground text-right tabular-nums">{l.linha}</TableCell>
                    <TableCell className="max-w-64 truncate font-medium">{l.nome ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {l.cpf ? (
                        <span className="whitespace-nowrap">{formatarCpf(l.cpf)}</span>
                      ) : l.cpfLido ? (
                        <span className="text-muted-foreground" title="O dígito verificador não confere">
                          {l.cpfLido} (fora do padrão)
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{l.matricula ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{l.nascimento ? formatarData(l.nascimento) : "—"}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <SituacaoPessoa situacao={l.situacao} />
                        {l.provavel && (
                          <Badge variant="warning" title="Achado pelo nome; confira antes de usar">
                            {l.cpfDivergente ? "CPF diferente" : "Provável"}
                          </Badge>
                        )}
                        {l.repeteLinha && <Badge variant="outline">Repete a linha {l.repeteLinha}</Badge>}
                      </div>
                      {l.situacao === "homonimos" && (
                        <p className="text-muted-foreground mt-1 text-xs">
                          {l.nascimento
                            ? `${l.homonimos} cadastros com esse nome e essa data de nascimento — pode ser cadastro duplicado.`
                            : `${l.homonimos} cadastros com esse nome; a lista não traz CPF, matrícula ou nascimento que separe.`}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="min-w-48">
                      {l.filiadoId && l.situacao !== "nao_encontrado" ? (
                        <>
                          <NomeFiliado id={l.filiadoId} nome={l.cadastroNome} className="font-medium" />
                          <p className="text-muted-foreground text-xs">
                            {l.condicao ?? "Sem condição"}
                            {l.via ? ` · ${FRASE_VIA[l.via]}` : ""}
                          </p>
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  )
}
