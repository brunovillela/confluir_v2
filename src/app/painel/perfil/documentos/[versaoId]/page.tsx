import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Ban, Check, FileText, Undo2 } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { SeloVersao } from "@/components/documentos/selo-documento"
import { OficioCorpo } from "@/components/oficio-corpo"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { VoltarPerfil } from "@/components/voltar-perfil"
import { compararTextos } from "@/lib/comparar-textos"
import { requireSessaoPainel } from "@/lib/auth"
import { versaoParaAbrir } from "@/lib/db/documentos-acesso"
import { aprovadorDaRevisao, aprovaVigente, obterRevisao, revisaoVigente } from "@/lib/db/documentos-controlados"
import { numeroRevisao, ROTULO_PAPEL, rotuloTipo } from "@/lib/documentos-constantes"
import { formatarData } from "@/lib/formato"
import { corpoEmTexto } from "@/lib/oficio-formatacao"

import { aprovarRevisaoAction, devolverRevisaoAction, tornarObsoletoAction } from "../actions"

export const metadata: Metadata = { title: "Documento — Confluir" }

/** Leitura de uma revisão controlada; para quem aprova, também a decisão. */
export default async function LerRevisaoPage({ params }: { params: Promise<{ versaoId: string }> }) {
  const sessao = await requireSessaoPainel()
  const usuarioId = String(sessao.usuario.id)
  const { versaoId } = await params
  if (!/^[0-9a-f-]{36}$/i.test(versaoId)) notFound()
  const v = await versaoParaAbrir(sessao, { versaoId })
  if (!v?.controlado) notFound()
  const r = await obterRevisao(versaoId)
  if (!r) notFound()

  const emAprovacao = r.situacao === "em_aprovacao"
  const [quem, atual, obsoleta] = await Promise.all([
    emAprovacao ? aprovadorDaRevisao(r.documentoId) : null,
    r.situacao === "vigente" ? null : revisaoVigente(r.documentoId),
    r.situacao === "vigente" ? aprovaVigente(r.id, usuarioId) : false,
  ])
  const decide = quem?.aprovador.decisores.includes(usuarioId) ?? false
  const comparar = emAprovacao ? atual : null
  const campos = { versao_id: r.id, hash: r.hash ?? "" }

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <VoltarPerfil href="/painel/perfil/documentos" rotulo="Documentos" />
          <h1 className="text-2xl font-semibold tracking-tight">{r.titulo}</h1>
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-sm">
            {[rotuloTipo(r.tipo), r.codigo, `Revisão ${numeroRevisao(r.numero)}`].filter(Boolean).join(" · ")}
            <SeloVersao situacao={r.situacao} />
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            {[
              r.departamentos.map((d) => d.nome).join(", "),
              r.elaboradoPor && `elaborado por ${r.elaboradoPor}`,
              r.vigenteDesde && `em vigor desde ${formatarData(r.vigenteDesde)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <a href={`/painel/perfil/documentos/arquivo/${r.id}`} target="_blank" rel="noopener noreferrer">
            <FileText />
            Abrir PDF
          </a>
        </Button>
      </div>

      {atual && atual.id !== r.id && !emAprovacao && (
        <Alert variant="warning">
          <AlertDescription>
            Esta não é a revisão vigente.{" "}
            <Link href={`/painel/perfil/documentos/${atual.id}`} className="font-medium underline">
              Abrir a revisão {numeroRevisao(atual.numero)}
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {emAprovacao && (r.motivo || comparar) && (
        <Alert>
          <AlertDescription>
            {comparar ? `Substitui a revisão ${numeroRevisao(comparar.numero)}, que segue valendo até a aprovação.` : "Primeira emissão deste documento."}
            {comparar && r.motivo && ` Motivo: ${r.motivo}`}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="grid gap-6">
          {r.partes.map((p, i) => {
            const antes = comparar?.partes.find((x) => x.chave === p.chave)
            const de = antes && !antes.omitida ? corpoEmTexto(antes.texto) : ""
            const para = p.omitida ? "" : corpoEmTexto(p.texto)
            const mudou = Boolean(comparar) && de !== para
            return (
              <section key={p.chave} className="grid gap-2">
                <h2 className="flex flex-wrap items-center gap-2 font-semibold">
                  {i + 1}. {p.titulo}
                  {mudou && <Badge variant="info">Alterada</Badge>}
                </h2>
                {p.omitida ? (
                  <p className="text-muted-foreground text-sm">Não se aplica a este documento.</p>
                ) : (
                  <OficioCorpo corpo={p.texto} className="text-sm" />
                )}
                {mudou && (
                  <details className="rounded-md border p-3 text-sm">
                    <summary className="cursor-pointer font-medium">O que mudou em relação à revisão vigente</summary>
                    <p className="mt-2 whitespace-pre-wrap">
                      {compararTextos(de, para).map((t, k) =>
                        t.tipo === "igual" ? (
                          <span key={k}>{t.texto}</span>
                        ) : t.tipo === "incluido" ? (
                          <ins key={k} className="bg-success/15 text-success-fg no-underline">
                            {t.texto}
                          </ins>
                        ) : (
                          <del key={k} className="bg-error/10 text-error-fg">
                            {t.texto}
                          </del>
                        )
                      )}
                    </p>
                  </details>
                )}
              </section>
            )
          })}
        </CardContent>
      </Card>

      {r.decisoes.length > 0 && (
        <Card>
          <CardContent>
            <h2 className="mb-2 font-semibold">Decisões</h2>
            <ul className="grid gap-1 text-sm">
              {r.decisoes.map((d, i) => (
                <li key={i}>
                  {d.decisao === "aprovada" ? "Aprovada" : "Devolvida"} em {formatarData(d.em)} por {d.quem ?? "(sem nome)"}
                  {d.emNomeDe ? `, em substituição a ${d.emNomeDe}` : ""} ({ROTULO_PAPEL[d.papel]}){d.motivo ? `: ${d.motivo}` : ""}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {decide && (
        <Card>
          <CardContent className="grid gap-3">
            <h2 className="font-semibold">Sua decisão</h2>
            <p className="text-muted-foreground text-sm">
              Ao aprovar, a revisão entra em vigor na hora{comparar ? " e a anterior sai de uso" : ""}. Ao devolver, o texto volta a rascunho com o seu
              motivo.
            </p>
            <div className="flex flex-wrap items-start gap-2">
              <AcaoDocumento
                acao={aprovarRevisaoAction}
                campos={campos}
                rotulo="Aprovar"
                icone={<Check />}
                variante="default"
                pergunta={{ titulo: "Aprovar esta revisão?", descricao: "Ela entra em vigor agora.", confirmar: "Aprovar" }}
              />
              <AcaoDocumento
                acao={devolverRevisaoAction}
                campos={campos}
                rotulo="Devolver para ajuste"
                icone={<Undo2 />}
                motivo={{ rotulo: "O que precisa ser ajustado", obrigatorio: true }}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {obsoleta && (
        <div>
          <AcaoDocumento
            acao={tornarObsoletoAction}
            campos={campos}
            rotulo="Tornar obsoleto"
            icone={<Ban />}
            motivo={{ rotulo: "Por que o documento deixa de valer", obrigatorio: true }}
            pergunta="Retirar este documento de vigor? Ele fica guardado no histórico, e o código não é usado de novo."
          />
        </div>
      )}
    </>
  )
}
