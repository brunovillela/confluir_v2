import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Ban, FileText, Pencil, RotateCcw, Trash2 } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { EstadoVazio } from "@/components/estado-vazio"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { TrilhaPropria } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { funcionariosParaSelecao, urlArquivoPessoal } from "@/lib/db/pessoal"
import { buscarTreinamento, buscarTurma } from "@/lib/db/treinamentos"
import { formatarData } from "@/lib/formato"
import { SELO_TURMA } from "@/lib/treinamentos"

import { excluirTurmaAction, mudarTurmaAction, retirarParticipanteAction } from "../../../actions"
import { TurmaForm } from "../../turma-form"
import { CertificadoForm, EncerrarTurma, IncluirParticipantes } from "./turma-itens"

export const metadata: Metadata = { title: "Turma — Confluir" }

export default async function TurmaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; turmaId: string }>
  searchParams: Promise<{ salvo?: string; editar?: string }>
}) {
  await requirePermissao("pessoal_gestao")
  const { id, turmaId } = await params
  const { salvo, editar } = await searchParams
  const [treinamento, dados] = await Promise.all([buscarTreinamento(id), buscarTurma(id, turmaId)])
  if (!treinamento || !dados) notFound()
  const { turma, participantes } = dados
  const aqui = `/painel/pessoal/treinamentos/${id}/turmas/${turmaId}`
  const nome = treinamento.treinamento ?? "(sem nome)"
  const prevista = turma.situacao === "prevista"
  const realizada = turma.situacao === "realizada"
  const podeEncerrar = prevista && participantes.length > 0 && (turma.termino ?? turma.inicio) <= hojeSP()
  const dentro = new Set(participantes.map((p) => p.usuarioId))
  const [funcionarios, urls] = await Promise.all([
    prevista ? funcionariosParaSelecao() : [],
    Promise.all(participantes.map(async (p) => [p.id, await urlArquivoPessoal(p.certificado)] as const)).then((x) => new Map(x)),
  ])
  const disponiveis = funcionarios.filter((f) => !dentro.has(f.usuarioId)).map((f) => ({ id: f.usuarioId, nome: f.nome }))
  const campos = { treinamento_id: id, turma_id: turmaId }
  const periodo = `${formatarData(turma.inicio)}${turma.termino && turma.termino !== turma.inicio ? ` a ${formatarData(turma.termino)}` : ""}`

  return (
    <>
      <TrilhaPropria
        degraus={[
          { titulo: "Pessoal", href: "/painel/pessoal" },
          { titulo: "Treinamentos", href: "/painel/pessoal/treinamentos" },
          { titulo: nome, href: `/painel/pessoal/treinamentos/${id}` },
          { titulo: `Turma de ${periodo}`, href: `/painel/pessoal/treinamentos/${id}/turmas/${turmaId}` },
        ]}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Button variant="ghost" size="sm" asChild className="mb-1 -ml-2">
            <Link href={`/painel/pessoal/treinamentos/${id}`}>
              <ArrowLeft />
              {nome}
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">Turma de {periodo}</h1>
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={SELO_TURMA[turma.situacao].tom}>{SELO_TURMA[turma.situacao].rotulo}</Badge>
            {[turma.horario, turma.local, turma.instrutor && `Conduzida por ${turma.instrutor}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {participantes.length > 0 && turma.situacao !== "cancelada" && (
            <Button variant="outline" size="sm" asChild>
              <a href={`${aqui}/ficha`} target="_blank" rel="noopener noreferrer">
                <FileText />
                Ficha de presença
              </a>
            </Button>
          )}
          {prevista && editar !== "1" && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`${aqui}?editar=1`}>
                <Pencil />
                Editar
              </Link>
            </Button>
          )}
          {prevista && participantes.length > 0 && (
            <AcaoDocumento
              acao={mudarTurmaAction}
              campos={{ ...campos, acao: "cancelar" }}
              rotulo="Cancelar turma"
              icone={<Ban />}
              variante="ghost"
              pergunta="Cancelar esta turma? Quem está nela é avisado, e o treinamento não conta como feito."
            />
          )}
          {!prevista && (
            <AcaoDocumento
              acao={mudarTurmaAction}
              campos={{ ...campos, acao: "reabrir" }}
              rotulo="Reabrir turma"
              icone={<RotateCcw />}
              pergunta={realizada ? "Reabrir a turma? O treinamento deixa de contar como feito até você encerrá-la de novo." : "Reabrir a turma? Ela volta a ficar prevista."}
            />
          )}
          {participantes.length === 0 && (
            <AcaoDocumento
              acao={excluirTurmaAction}
              campos={campos}
              rotulo="Excluir turma"
              icone={<Trash2 />}
              variante="ghost"
              pergunta="Excluir esta turma?"
            />
          )}
        </div>
      </div>

      {salvo === "1" && (
        <Alert variant="success">
          <AlertDescription>Turma salva.</AlertDescription>
        </Alert>
      )}

      {prevista && editar === "1" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Editar turma</CardTitle>
          </CardHeader>
          <CardContent>
            <TurmaForm treinamentoId={id} turma={turma} cancelarHref={aqui} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Participantes ({participantes.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {participantes.length === 0 ? (
            <EstadoVazio className="py-4">Ninguém na turma ainda.</EstadoVazio>
          ) : (
            <ul className="divide-y text-sm">
              {participantes.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <span className="flex flex-wrap items-center gap-2">
                    {p.usuarioId ? (
                      <Link href={`/painel/pessoal/treinamentos/funcionario/${p.usuarioId}`} className="font-medium hover:underline">
                        {p.nome}
                      </Link>
                    ) : (
                      p.nome
                    )}
                    {realizada && <Badge variant={p.concluido ? "success" : "outline"}>{p.concluido ? "Concluiu" : "Faltou"}</Badge>}
                  </span>
                  <span className="flex flex-wrap items-center gap-3">
                    {urls.get(p.id) && (
                      <a href={urls.get(p.id)!} target="_blank" rel="noreferrer" className="text-primary text-xs hover:underline">
                        Abrir certificado
                      </a>
                    )}
                    {realizada && p.concluido && (
                      <CertificadoForm key={p.certificado ?? ""} treinamentoId={id} id={p.id} nome={p.nome} troca={Boolean(p.certificado)} />
                    )}
                    {prevista && (
                      <AcaoDocumento
                        acao={retirarParticipanteAction}
                        campos={{ ...campos, id: p.id }}
                        rotulo="Retirar"
                        variante="ghost"
                        pergunta={`Retirar ${p.nome} da turma?`}
                      />
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {prevista && disponiveis.length > 0 && (
        <GrupoColapsavel titulo="Incluir participantes" descricao="Funcionários ativos que ainda não estão na turma" aberto={participantes.length === 0}>
          <IncluirParticipantes treinamentoId={id} turmaId={turmaId} pessoas={disponiveis} />
        </GrupoColapsavel>
      )}

      {podeEncerrar && (
        <GrupoColapsavel titulo="Registrar presença e encerrar" descricao="O treinamento passa a contar para quem participou">
          <EncerrarTurma
            key={participantes.map((p) => p.id).join()}
            treinamentoId={id}
            turmaId={turmaId}
            participantes={participantes.map((p) => ({ id: p.id, nome: p.nome }))}
          />
        </GrupoColapsavel>
      )}
      {prevista && participantes.length > 0 && !podeEncerrar && (
        <p className="text-muted-foreground text-sm">A presença é registrada a partir do último dia da turma.</p>
      )}
    </>
  )
}
