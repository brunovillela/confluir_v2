import type { Metadata } from "next"
import { AlertTriangle, Ban, BadgeCheck, Clock3 } from "lucide-react"

import { Marca } from "@/components/marca"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { verificarCertificadoMinuta } from "@/lib/db/minuta-assinatura"
import { verificarCertificadoRpa } from "@/lib/db/rpa-assinatura"
import { verificarCertificadoAviso } from "@/lib/db/ferias-aviso"
import { verificarCertificadoFicha } from "@/lib/db/filiacao-assinatura"
import { verificarCertificadoOposicao } from "@/lib/db/oposicao-assinatura"
import { formatarMomento, verificarCertificado } from "@/lib/db/oficios-assinatura"
import { ROTULO_SITUACAO_MOCAO, verificarMocao, type VerificacaoMocao } from "@/lib/db/congressos-mocoes"
import { verificarCertificado as verificarCertificadoCongresso, type VerificacaoCertificado } from "@/lib/db/congressos-encerramento"
import { verificarCertificadoEvento, type VerificacaoCertificadoEvento } from "@/lib/db/eventos-certificados"
import { formatarData } from "@/lib/formato"

export const metadata: Metadata = {
  title: "Verificação de assinatura — Confluir",
  robots: { index: false },
}

/**
 * Destino do QR Code do ofício assinado: confirma, sem login, que o
 * certificado existe, quem assinou, quando, e o resumo SHA-256 do conteúdo.
 * Não mostra o texto do ofício.
 */
export default async function VerificarCertificadoPage({
  params,
}: {
  params: Promise<{ codigo: string }>
}) {
  const { codigo } = await params
  const mocao = await verificarMocao(decodeURIComponent(codigo))
  if (mocao) return <VerificacaoDaMocao v={mocao} />
  const participacao = await verificarCertificadoCongresso(decodeURIComponent(codigo))
  if (participacao) return <VerificacaoDeParticipacao v={participacao} />
  const doEvento = await verificarCertificadoEvento(decodeURIComponent(codigo))
  if (doEvento) return <VerificacaoDeEvento v={doEvento} />
  const contrato = await verificarCertificadoMinuta(decodeURIComponent(codigo))
  if (contrato) return <VerificacaoContrato v={contrato} />
  const recibo = await verificarCertificadoRpa(decodeURIComponent(codigo))
  if (recibo) return <VerificacaoContrato v={recibo} documento="recibo" />
  const aviso = await verificarCertificadoAviso(decodeURIComponent(codigo))
  if (aviso) return <VerificacaoContrato v={aviso} documento="aviso" />
  const carta = await verificarCertificadoOposicao(decodeURIComponent(codigo))
  if (carta) return <VerificacaoContrato v={carta} documento="carta" />
  const ficha = await verificarCertificadoFicha(decodeURIComponent(codigo))
  if (ficha) return <VerificacaoContrato v={ficha} documento="ficha" />
  const v = await verificarCertificado(decodeURIComponent(codigo))

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <div className="mb-8 flex flex-col items-center text-center">
        <Marca variante="completa" />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Verificação de assinatura</h1>
      </div>

      {!v ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertDescription>
            Certificado <strong className="font-mono">{decodeURIComponent(codigo)}</strong> não encontrado.
            Confira o código impresso sob a assinatura do ofício.
          </AlertDescription>
        </Alert>
      ) : (
        <div className="grid gap-4">
          {v.situacao === "assinado" && v.envioEncerrado ? (
            // Vários assinantes: este assinou, mas o envio não terminou — o
            // ofício não foi emitido com esta assinatura.
            <Alert>
              <AlertTriangle />
              <AlertDescription>
                A assinatura é <strong>autêntica</strong>, mas o envio em que ela foi dada{" "}
                <strong>não foi concluído</strong>: outro assinante recusou ou o remetente cancelou o
                envio. O ofício não foi emitido com esta assinatura.
              </AlertDescription>
            </Alert>
          ) : v.situacao === "assinado" && v.assinantes.some((x) => x.situacao === "pendente") ? (
            <Alert>
              <Clock3 />
              <AlertDescription>
                Assinatura <strong>válida</strong>. O ofício ainda aguarda a assinatura de{" "}
                {v.assinantes
                  .filter((x) => x.situacao === "pendente")
                  .map((x) => x.nome ?? "assinante")
                  .join(", ")}{" "}
                e só vale depois que todos assinarem.
              </AlertDescription>
            </Alert>
          ) : v.situacao === "assinado" && v.oficioSituacao !== "Cancelado" ? (
            <Alert className="border-success/40 text-success-fg">
              <BadgeCheck />
              <AlertDescription>
                Assinatura <strong>válida</strong>: este certificado corresponde a um ofício assinado
                eletronicamente{v.assinantes.length > 1 ? " por todos os assinantes" : ""}.
              </AlertDescription>
            </Alert>
          ) : v.situacao === "assinado" ? (
            // Cancelado depois de assinado: a assinatura é autêntica (aconteceu),
            // mas o documento não vale — as duas coisas ditas, o cancelamento em destaque.
            <>
              <Alert variant="destructive" className="border-destructive border-2">
                <Ban />
                <AlertDescription>
                  <p className="text-base font-semibold">
                    OFÍCIO CANCELADO
                    {v.canceladoEm ? ` em ${formatarMomento(v.canceladoEm)}` : ""}
                  </p>
                  <p className="mt-1">
                    A entidade cancelou este ofício <strong>depois</strong> de assinado. Não o
                    considere em vigor.
                  </p>
                  {v.cancelamentoMotivo && (
                    <p className="mt-1">
                      <strong>Motivo:</strong> {v.cancelamentoMotivo}
                    </p>
                  )}
                </AlertDescription>
              </Alert>
              <Alert>
                <BadgeCheck />
                <AlertDescription>
                  A assinatura é <strong>autêntica</strong>: o documento foi de fato assinado
                  eletronicamente na data abaixo, e o resumo do conteúdo é o daquele momento. O
                  cancelamento é um ato posterior e não altera o que foi assinado.
                </AlertDescription>
              </Alert>
            </>
          ) : v.oficioSituacao === "Cancelado" ? (
            <Alert variant="destructive">
              <Ban />
              <AlertDescription>
                Este certificado <strong>não tem assinatura concluída</strong> e o ofício foi{" "}
                <strong>cancelado</strong>
                {v.canceladoEm ? ` em ${formatarMomento(v.canceladoEm)}` : ""}.
              </AlertDescription>
            </Alert>
          ) : (
            <Alert>
              <Clock3 />
              <AlertDescription>
                Este certificado <strong>não tem assinatura concluída</strong> (
                {v.situacao === "pendente" ? "aguardando assinatura" : v.situacao}).
              </AlertDescription>
            </Alert>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="font-mono text-lg tracking-wider">{v.certificado}</CardTitle>
              <CardDescription>Ofício {v.numero} · {v.remetente}</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <Campo rotulo="Assunto" valor={v.assunto} />
                <Campo rotulo="Destinatário" valor={v.destinatario} />
                <Campo rotulo="Data do ofício" valor={v.data ? formatarData(v.data) : null} />
                <Campo rotulo="Assinado por" valor={[v.assinante, v.cargo].filter(Boolean).join(" — ") || null} />
                <Campo
                  rotulo="Data e hora da assinatura"
                  valor={v.assinadoEm ? `${formatarMomento(v.assinadoEm)} (horário de Brasília)` : null}
                />
                {v.assinantes.length > 1 && (
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground text-xs">Assinantes do ofício</dt>
                    <dd className="mt-1 grid gap-1">
                      {v.assinantes.map((x, i) => (
                        <span key={i} className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <span>
                            {x.nome ?? "—"}
                            {x.cargo ? <span className="text-muted-foreground"> — {x.cargo}</span> : null}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            {x.situacao === "assinado"
                              ? `assinou em ${formatarMomento(x.assinadoEm)}`
                              : x.situacao === "pendente"
                                ? "aguardando"
                                : x.situacao === "recusado"
                                  ? "recusou"
                                  : "envio cancelado"}
                          </span>
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground text-xs">Resumo do conteúdo (SHA-256)</dt>
                  <dd className="mt-0.5 font-mono text-xs break-all">{v.hash ?? "—"}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <p className="text-muted-foreground text-center text-xs">
            A página de certificado ao fim do PDF traz a trilha completa: envio, abertura, código de
            uso único e assinatura, com data, hora e endereço IP
            {v.oficioSituacao === "Cancelado" ? " — e, nos PDFs gerados depois, o cancelamento" : ""}.
          </p>
        </div>
      )}
    </main>
  )
}

function Campo({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="mt-0.5">{valor ?? "—"}</dd>
    </div>
  )
}

/** Certificado de assinatura de contrato (minuta assinada eletronicamente). */
function VerificacaoContrato({
  v,
  documento = "contrato",
}: {
  v: NonNullable<Awaited<ReturnType<typeof verificarCertificadoMinuta>>>
  /** O mesmo certificado serve ao contrato, ao recibo (RPA), ao aviso de férias, à carta de oposição e à ficha de filiação. */
  documento?: "contrato" | "recibo" | "aviso" | "carta" | "ficha"
}) {
  const doc =
    documento === "recibo" ? "recibo" : documento === "aviso" ? "aviso de férias" : documento === "carta" ? "carta de oposição" : documento === "ficha" ? "ficha de filiação" : "contrato"
  const feminino = documento === "carta" || documento === "ficha"
  const valida = v.situacao === "assinado" && v.conteudoIntegro
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <div className="mb-8 flex flex-col items-center text-center">
        <Marca variante="completa" />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Verificação de assinatura</h1>
      </div>
      <div className="grid gap-4">
        {valida ? (
          <Alert className="border-success/40 text-success-fg">
            <BadgeCheck />
            <AlertDescription>
              Assinatura <strong>válida</strong>: corresponde {feminino ? "a uma" : "a um"} {doc} assinad{feminino ? "a" : "o"} eletronicamente e o
              conteúdo não foi alterado desde então.
              {documento !== "contrato" ? "" : v.concluida ? " Todas as partes assinaram." : " Ainda faltam assinaturas de outras partes."}
            </AlertDescription>
          </Alert>
        ) : v.situacao === "assinado" ? (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertDescription>
              Esta pessoa assinou, mas o conteúdo {feminino ? "da" : "do"} {doc} <strong>mudou depois</strong> ou o envio foi
              cancelado. Esta assinatura não vale para o conteúdo atual.
            </AlertDescription>
          </Alert>
        ) : (
          <Alert>
            <Clock3 />
            <AlertDescription>
              Este certificado <strong>não tem assinatura concluída</strong> ({v.situacao}).
            </AlertDescription>
          </Alert>
        )}
        <Card>
          <CardHeader>
            <CardTitle className="font-mono text-lg tracking-wider">{v.certificado}</CardTitle>
            <CardDescription>
              {v.titulo}
              {v.entidade ? ` · ${v.entidade}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <Campo rotulo="Assinado por" valor={v.nome} />
              <Campo rotulo="Papel" valor={v.papel} />
              <Campo rotulo={documento === "ficha" ? "CPF (declarado na ficha)" : "CPF (conferido na assinatura)"} valor={v.cpf} />
              <Campo
                rotulo="Data e hora da assinatura"
                valor={v.assinadoEm ? `${formatarMomento(v.assinadoEm)} (horário de Brasília)` : null}
              />
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground text-xs">Resumo do conteúdo assinado (SHA-256)</dt>
                <dd className="mt-0.5 font-mono text-xs break-all">{v.hash ?? "—"}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <p className="text-muted-foreground text-center text-xs">
          A página de certificado ao fim do PDF {feminino ? "da" : "do"} {doc} traz a trilha completa de cada assinatura:
          {documento === "ficha" ? "código de uso único" : "envio, abertura, código de uso único, conferência do CPF"} e
          assinatura, com data, hora, IP e navegador.
        </p>
      </div>
    </main>
  )
}

/** Moção de congresso: confirma a moção, a versão do texto (SHA-256) e quantas assinaturas valem. Não mostra nomes. */
function VerificacaoDaMocao({ v }: { v: VerificacaoMocao }) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <div className="mb-8 flex flex-col items-center text-center">
        <Marca variante="completa" />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Verificação de moção</h1>
      </div>
      <div className="grid gap-4">
        <Alert className="border-success/40 text-success-fg">
          <BadgeCheck />
          <AlertDescription>
            Moção <strong>autêntica</strong>, registrada no {v.congresso}.
          </AlertDescription>
        </Alert>
        <Card>
          <CardHeader>
            <CardTitle>
              Moção {v.numero}: {v.titulo}
            </CardTitle>
            <CardDescription>{ROTULO_SITUACAO_MOCAO[v.situacao]}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <p>
              <strong>{v.assinaturas}</strong> assinatura(s) válida(s) na versão {v.versao} do texto
              {v.protocoladaEm ? `; protocolada em ${formatarMomento(v.protocoladaEm)}` : ""}.
            </p>
            <p className="text-muted-foreground font-mono text-xs break-all">SHA-256 do texto: {v.textoHash}</p>
            <p className="text-muted-foreground text-xs">
              Compare o resumo com o do documento impresso: se o texto tiver sido alterado, o resumo não confere.
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}

function VerificacaoDeParticipacao({ v }: { v: VerificacaoCertificado }) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <div className="mb-8 flex flex-col items-center text-center">
        <Marca variante="completa" />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Verificação de certificado</h1>
      </div>
      <div className="grid gap-4">
        {v.revogado ? (
          <Alert variant="destructive">
            <Ban />
            <AlertDescription>
              Certificado <strong>revogado</strong>
              {v.motivo ? `: ${v.motivo}` : "."}
            </AlertDescription>
          </Alert>
        ) : (
          <Alert className="border-success/40 text-success-fg">
            <BadgeCheck />
            <AlertDescription>
              Certificado <strong>autêntico</strong>, emitido pelo {v.congresso}.
            </AlertDescription>
          </Alert>
        )}
        <Card>
          <CardHeader>
            <CardTitle>{v.nome}</CardTitle>
            <CardDescription>{v.condicao}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <p>
              Participou do {v.congresso}
              {v.frequencia !== null ? `, com frequência de ${String(v.frequencia).replace(".", ",")}% das sessões` : ""}.
            </p>
            <p className="text-muted-foreground text-xs">
              Código {v.codigo} · emitido em {formatarData(v.emitidoEm)}
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}

/** Certificado de participação em evento (29/11/2026). */
function VerificacaoDeEvento({ v }: { v: VerificacaoCertificadoEvento }) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <div className="mb-8 flex flex-col items-center text-center">
        <Marca variante="completa" />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Verificação de certificado</h1>
      </div>
      <div className="grid gap-4">
        {v.revogado ? (
          <Alert variant="destructive">
            <Ban />
            <AlertDescription>
              Certificado <strong>revogado</strong>
              {v.motivo ? `: ${v.motivo}` : "."}
            </AlertDescription>
          </Alert>
        ) : (
          <Alert className="border-success/40 text-success-fg">
            <BadgeCheck />
            <AlertDescription>
              Certificado <strong>autêntico</strong> de participação no evento “{v.evento}”.
            </AlertDescription>
          </Alert>
        )}
        <Card>
          <CardHeader>
            <CardTitle>{v.nome}</CardTitle>
            <CardDescription>Participante</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <p>
              Participou do evento “{v.evento}”{v.periodo ? `, realizado ${v.periodo}` : ""}
              {v.totalDias > 1 ? `, com presença em ${v.diasPresente} de ${v.totalDias} dias` : ""}.
            </p>
            <p className="text-muted-foreground text-xs">
              Código {v.codigo} · emitido em {formatarData(v.emitidoEm)}
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
