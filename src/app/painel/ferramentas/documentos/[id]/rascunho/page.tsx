import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ArrowLeft, FileText, Trash2 } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import { obterDocumento } from "@/lib/db/documentos"
import { acessoAoDocumento } from "@/lib/db/documentos-acesso"
import { aprovadorDaRevisao, departamentosParaDocumento, obterRevisao } from "@/lib/db/documentos-controlados"
import { impedimentosDoEnvio, numeroRevisao, ROTULO_PAPEL, rotuloTipo } from "@/lib/documentos-constantes"

import { descartarRascunhoAction } from "../../actions"
import { EditorRascunho } from "../../controlado-forms"

export const metadata: Metadata = { title: "Rascunho do documento — Confluir" }

export default async function RascunhoPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("ferramentas_documentos_edicao")
  const { id } = await params
  const aqui = `/painel/ferramentas/documentos/${id}`
  if (!(await acessoAoDocumento(String(sessao.usuario.id), id)).abre) notFound()
  const doc = await obterDocumento(id)
  const aberta = doc?.versoes.find((v) => v.situacao === "rascunho")
  if (!doc) notFound()
  if (!aberta) redirect(aqui)

  const [r, quem] = await Promise.all([obterRevisao(aberta.id), aprovadorDaRevisao(id)])
  if (!r) notFound()
  const marcados = r.departamentos.map((d) => d.id)
  const departamentos = await departamentosParaDocumento(marcados)
  const faltas = impedimentosDoEnvio({ codigo: r.codigo, departamentos: marcados, partes: r.partes })
  const a = quem?.aprovador
  const devolucao = r.decisoes[0]?.decisao === "devolvida" ? r.decisoes[0] : null
  const nova = !doc.versoes.some((v) => v.situacao === "vigente")

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
            <Link href={aqui}>
              <ArrowLeft />
              Documento
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">{r.titulo}</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            {rotuloTipo(r.tipo)} · Rascunho da revisão {numeroRevisao(r.numero)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={`/painel/perfil/documentos/arquivo/${r.id}`} target="_blank" rel="noopener noreferrer">
              <FileText />
              Ver em PDF
            </a>
          </Button>
          <AcaoDocumento
            acao={descartarRascunhoAction}
            campos={{ documento_id: id, versao_id: r.id }}
            rotulo={nova ? "Cancelar documento" : "Descartar rascunho"}
            icone={<Trash2 />}
            motivo={{ rotulo: "Motivo", obrigatorio: true }}
            pergunta={
              nova
                ? "Cancelar este documento? Ele nunca entrou em vigor e fica guardado em Arquivados."
                : "Descartar este rascunho? A revisão vigente continua valendo."
            }
          />
        </div>
      </div>

      {devolucao && (
        <Alert variant="warning">
          <AlertDescription>
            {devolucao.quem ?? "Quem aprova"} devolveu para ajuste: {devolucao.motivo}
          </AlertDescription>
        </Alert>
      )}
      <p className="text-muted-foreground text-sm">
        Se faltar um dado, escreva [PREENCHER: o que falta] no lugar. O envio para aprovação fica bloqueado enquanto houver um.
      </p>

      <EditorRascunho
        documentoId={id}
        versaoId={r.id}
        titulo={r.titulo}
        codigo={r.codigo}
        motivo={r.motivo}
        pedeMotivo={!nova}
        departamentos={departamentos}
        marcados={marcados}
        partes={r.partes}
        faltas={faltas}
        aprovador={a && a.bloqueio === undefined ? `Quem aprova: ${quem!.nomes.join(" ou ")} (${ROTULO_PAPEL[a.papel]}). ${a.motivo}.` : null}
        bloqueio={a?.bloqueio ?? null}
        hash={r.hash ?? ""}
      />
    </>
  )
}
