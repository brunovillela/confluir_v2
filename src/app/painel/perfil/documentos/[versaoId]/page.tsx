import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Ban, BookOpenCheck, Check, FileText, Signature, Undo2 } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { ResumoMudanca } from "@/components/documentos/resumo-mudanca"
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
import { leiturasPendentes } from "@/lib/db/documentos-ciencia"
import { aprovadorDaRevisao, aprovaVigente, obterRevisao, procedimentoDaRevisao, revisaoVigente } from "@/lib/db/documentos-controlados"
import { regrasDaRevisao, resumoDaMudanca } from "@/lib/db/documentos-regras"
import { numeroRevisao, ROTULO_PAPEL, rotuloTipo } from "@/lib/documentos-constantes"
import { formatarData } from "@/lib/formato"
import { corpoEmTexto } from "@/lib/oficio-formatacao"

import { aprovarRevisaoAction, assinarRevisaoAction, confirmarLeituraAction, devolverRevisaoAction, tornarObsoletoAction } from "../actions"

export const metadata: Metadata = { title: "Documento — Confluir" }

// A revisão em cadeia começa depois da resposta desta página.
export const maxDuration = 300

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

  const aAssinar = r.situacao === "aguardando_assinatura"
  const emAprovacao = r.situacao === "em_aprovacao" || aAssinar
  const regras = await regrasDaRevisao(r.configId)
  const [quem, atual, obsoleta, resumo, procedimento, lerAgora] = await Promise.all([
    emAprovacao ? aprovadorDaRevisao(r.documentoId) : null,
    r.situacao === "vigente" ? null : revisaoVigente(r.documentoId),
    r.situacao === "vigente" && !r.norteador ? aprovaVigente(r.id, usuarioId) : false,
    r.norteador && emAprovacao && regras ? resumoDaMudanca(regras) : null,
    r.norteador ? null : procedimentoDaRevisao(r.id),
    r.situacao === "vigente" ? leiturasPendentes(usuarioId).then((l) => l.some((x) => x.versaoId === r.id)) : false,
  ])
  const decide = (aAssinar ? quem?.assinantes?.ids.includes(usuarioId) : quem?.aprovador.decisores.includes(usuarioId)) ?? false
  const depoisAssina = !aAssinar && Boolean(regras?.assinatura.some((t) => t === r.tipo))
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
              r.norteador ? "Toda a entidade" : r.departamentos.map((d) => d.nome).join(", "),
              r.elaboradoPor && `elaborado por ${r.elaboradoPor}`,
              r.vigenteDesde && `em vigor desde ${formatarData(r.vigenteDesde)}`,
              procedimento && `feito sob o procedimento ${procedimento.codigo ?? ""}, revisão ${numeroRevisao(procedimento.revisao)}`,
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
            {comparar
              ? `Substitui a revisão ${numeroRevisao(comparar.numero)}, que segue valendo até a aprovação.`
              : "Primeira emissão deste documento."}
            {comparar && r.motivo && ` Motivo: ${r.motivo}`}
          </AlertDescription>
        </Alert>
      )}

      {resumo && <ResumoMudanca resumo={resumo} />}

      <Card>
        <CardContent className="grid gap-6">
          {r.partes
            .filter((p) => !(r.norteador && p.omitida))
            .map((p, i) => {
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
                  {!p.omitida && r.citacoes.some((c) => c.parte === p.chave) && (
                    <p className="text-muted-foreground text-xs">
                      Fontes:{" "}
                      {r.citacoes
                        .filter((c) => c.parte === p.chave)
                        .map((c) => (c.quem ? `${c.rotulo} (conferida por ${c.quem})` : c.rotulo))
                        .join("; ")}
                    </p>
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

      {(r.decisoes.length > 0 || r.assinatura) && (
        <Card>
          <CardContent>
            <h2 className="mb-2 font-semibold">Decisões</h2>
            <ul className="grid gap-1 text-sm">
              {r.assinatura && (
                <li>
                  Assinada em nome da entidade em {formatarData(r.assinatura.em)} por {r.assinatura.quem ?? "(sem nome)"}
                  {r.assinatura.emNomeDe ? `, em substituição a ${r.assinatura.emNomeDe}` : ""} ({r.assinatura.cargo})
                </li>
              )}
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
              {aAssinar
                ? "A revisão já foi aprovada. Ao assinar, você assina em nome da entidade, e ela"
                : depoisAssina
                  ? "Ao aprovar, a revisão segue para a assinatura do cargo máximo. Depois dela,"
                  : "Ao aprovar, a revisão"}{" "}
              entra em vigor na hora{comparar ? " e a anterior sai de uso" : ""}. Ao devolver, o texto volta a rascunho com o seu motivo.
            </p>
            <div className="flex flex-wrap items-start gap-2">
              {aAssinar ? (
                <AcaoDocumento
                  acao={assinarRevisaoAction}
                  campos={campos}
                  rotulo="Assinar"
                  icone={<Signature />}
                  variante="default"
                  pergunta={{
                    titulo: "Assinar em nome da entidade?",
                    descricao: "Ficam registrados o seu nome, o cargo, a data e a hora. A revisão entra em vigor agora.",
                    confirmar: "Assinar",
                  }}
                />
              ) : (
                <AcaoDocumento
                  acao={aprovarRevisaoAction}
                  campos={campos}
                  rotulo="Aprovar"
                  icone={<Check />}
                  variante="default"
                  pergunta={{
                    titulo: "Aprovar esta revisão?",
                    descricao: depoisAssina ? "Ela segue para a assinatura." : "Ela entra em vigor agora.",
                    confirmar: "Aprovar",
                  }}
                />
              )}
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

      {lerAgora && (
        <Card>
          <CardContent className="grid gap-3">
            <h2 className="font-semibold">Confirmação de leitura</h2>
            <p className="text-muted-foreground text-sm">Ao confirmar, ficam registrados o seu nome, a data e a hora. A gestão vê quem já leu.</p>
            <div>
              <AcaoDocumento
                acao={confirmarLeituraAction}
                campos={campos}
                rotulo="Li este documento"
                icone={<BookOpenCheck />}
                variante="default"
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
