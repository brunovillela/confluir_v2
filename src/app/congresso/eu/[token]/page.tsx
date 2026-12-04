import type { Metadata } from "next"
import { notFound } from "next/navigation"
import Link from "next/link"
import { Award, CalendarDays, CheckCircle2, ClipboardList, Clock, MapPin, Mic, ScrollText, Star, XCircle } from "lucide-react"

import { AvisoPrivacidade } from "@/components/aviso-privacidade"
import { Marca } from "@/components/marca"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { valor } from "@/lib/congressos/config"
import { obterCongresso } from "@/lib/db/congressos"
import { encerramento } from "@/lib/db/congressos-encerramento"
import { listarCriancas } from "@/lib/db/congressos-entidades"
import { meuRelato } from "@/lib/db/congressos-participa"
import { donoDoLink, poderesNoLink } from "@/lib/db/congressos-poderes"
import { regimentoParaLeitura } from "@/lib/db/congressos-preparacao"
import { pesquisaNoLink } from "@/lib/db/congressos-depois"
import { quemJulgaTexto, ROTULO_PLENARIA, ROTULO_SITUACAO_CASO, type QuemJulga } from "@/lib/congressos/poderes"
import { naDelegacao } from "@/lib/congressos/eleicoes"
import { PoderesNoLink } from "@/app/painel/representacao/congressos/poderes-componentes"
import { RelatoNoLink } from "@/app/painel/representacao/congressos/eleicoes-componentes"
import { CrecheNoLink } from "@/app/painel/representacao/congressos/entidades-componentes"
import { ResponderPesquisa } from "@/app/painel/representacao/congressos/depois-componentes"
import { MinhaLogistica } from "@/app/painel/representacao/congressos/logistica-componentes"
import { ROTULO_SITUACAO_LOGISTICA, podeAlterar } from "@/lib/congressos/logistica"
import { logisticaDaPessoa, periodoEmDatas, perguntaLogistica, regrasDaLogistica } from "@/lib/db/congressos-logistica"
import { minhaInscricao } from "@/lib/db/congressos-inscricao"
import { acessoDeRelatoria, ROTULO_FUNCAO } from "@/lib/db/congressos-relatoria"
import { mocoesParaParticipante, participantePeloLink, regrasDasMocoes } from "@/lib/db/congressos-mocoes"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { tenantAtual } from "@/lib/tenant"
import QRCode from "qrcode"

import { GuardarLink, MocoesDoLink } from "./mocoes-do-link"
import { PresencaSala } from "./presenca-sala"

export const metadata: Metadata = {
  title: "Minha participação — Confluir",
  robots: { index: false },
  referrer: "no-referrer",
}

const SITUACAO: Record<string, { texto: string; icone: React.ReactNode; cor: string }> = {
  confirmado: { texto: "Inscrição confirmada", icone: <CheckCircle2 className="size-5" />, cor: "text-emerald-700 dark:text-emerald-400" },
  inscrito: { texto: "Inscrição recebida, aguardando a comissão organizadora", icone: <Clock className="size-5" />, cor: "text-amber-700 dark:text-amber-400" },
  lista_espera: { texto: "Na lista de espera", icone: <Clock className="size-5" />, cor: "text-amber-700 dark:text-amber-400" },
  recusado: { texto: "Inscrição não aceita", icone: <XCircle className="size-5" />, cor: "text-destructive" },
  cancelado: { texto: "Inscrição cancelada", icone: <XCircle className="size-5" />, cor: "text-destructive" },
}

export default async function MinhaParticipacaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ nova?: string }>
}) {
  const { token } = await params
  const { nova } = await searchParams
  const tenantId = await tenantAtual()
  const [m, org, relatoria, eu] = await Promise.all([
    minhaInscricao(token, tenantId),
    obterOrganizacao(),
    acessoDeRelatoria(token, tenantId, (id) => obterCongresso(id)).catch(() => null),
    participantePeloLink(token, tenantId).catch(() => null),
  ])
  if (!m) notFound()
  const congresso = eu ? await obterCongresso(eu.congressoId).catch(() => null) : null
  const mocoes = eu && congresso ? await mocoesParaParticipante(congresso, tenantId, eu.id).catch(() => []) : []
  const regrasMocao = congresso ? regrasDasMocoes(congresso) : null
  const fim = congresso ? await encerramento(congresso.id, tenantId).catch(() => null) : null
  const certificado = congresso ? valor(congresso.config, "encerramento.certificado") !== "nao" : false
  const relato = eu && congresso?.modo === "participa" ? await meuRelato(congresso.id, tenantId, eu.id).catch(() => null) : null
  const criancas = eu && congresso && valor(congresso.config, "programa.creche") === true ? await listarCriancas(congresso, tenantId, eu.id).catch(() => []) : []
  // Fase 9: verificação de poderes (também para quem teve a inscrição recusada, que não tem `eu`).
  const dono = await donoDoLink(token, tenantId).catch(() => null)
  const congressoDoDono = congresso ?? (dono ? await obterCongresso(dono.congressoId).catch(() => null) : null)
  const poderes = dono && congressoDoDono ? await poderesNoLink(congressoDoDono, tenantId, dono).catch(() => null) : null
  // Fase 10: o regimento em vigor (ou a proposta em apreciação) para ler pelo celular.
  const regimento = congressoDoDono ? await regimentoParaLeitura(congressoDoDono).catch(() => null) : null
  // Fase 11: pesquisa de avaliação (só para quem foi credenciado; anônima).
  const pesquisa = eu && congresso ? await pesquisaNoLink(congresso, tenantId, eu.id, eu.credenciado).catch(() => null) : null
  // Fase 13: o que a pessoa precisa de hospedagem e transporte.
  const logistica = eu && congresso && m.situacao === "confirmado" && perguntaLogistica(congresso) ? await logisticaDaPessoa(congresso, tenantId, eu.id).catch(() => null) : null
  const regrasLog = congresso ? regrasDaLogistica(congresso) : null
  const podeApresentar = !!eu?.propoe && regrasMocao?.quemApresenta === "participantes"
  const s = SITUACAO[m.situacao] ?? SITUACAO.inscrito
  // QR para a mesa achar a pessoa sem digitar: leva o próprio token, que já está na URL desta página.
  const qrMesa =
    !m.credenciado && m.situacao === "confirmado"
      ? await QRCode.toDataURL(`CGRP:${token}`, { errorCorrectionLevel: "M", margin: 1, width: 360 })
      : null
  const entidade = org?.nomeFantasia ?? org?.nomeRazao ?? null

  return (
    <main className="mx-auto grid w-full max-w-2xl gap-6 px-4 py-10">
      <div className="flex flex-col items-center text-center">
        <Marca variante="completa" />
        {entidade && <p className="text-muted-foreground mt-3 text-xs uppercase tracking-wide">{entidade}</p>}
      </div>

      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {m.congresso.edicao ? `${m.congresso.edicao}º ` : ""}
          {m.congresso.nome}
        </h1>
        <div className="text-muted-foreground mt-2 grid gap-1 text-sm">
          {m.congresso.inicio && (
            <p className="flex items-center justify-center gap-2">
              <CalendarDays className="size-4" />
              {formatarData(m.congresso.inicio)}
              {m.congresso.termino && formatarData(m.congresso.termino) !== formatarData(m.congresso.inicio)
                ? ` a ${formatarData(m.congresso.termino)}`
                : ""}
            </p>
          )}
          {m.congresso.local && (
            <p className="flex items-center justify-center gap-2">
              <MapPin className="size-4" />
              {m.congresso.local}
            </p>
          )}
        </div>
      </div>

      {nova && (
        <Alert>
          <AlertDescription>
            Inscrição registrada. <strong>Guarde este endereço</strong> (favorito ou print): é o seu link pessoal. Também
            enviamos para o seu e-mail. Não repasse: ele identifica você no congresso.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{m.nome}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm">
          <p className={`flex items-center gap-2 font-medium ${s.cor}`}>
            {s.icone}
            {s.texto}
            {m.situacao === "lista_espera" && m.posicaoEspera ? ` (posição ${m.posicaoEspera})` : ""}
          </p>
          {m.papel && (
            <p>
              <span className="text-muted-foreground">Participa como:</span> {m.papel}
              {m.unidade ? ` · ${m.unidade}` : ""}
              {m.grupo ? ` · ${m.grupo}` : ""}
            </p>
          )}
          {m.resumo && <p className="text-muted-foreground">{m.resumo}</p>}
        </CardContent>
      </Card>

      {qrMesa && (
        <Card>
          <CardHeader>
            <CardTitle>No credenciamento</CardTitle>
          </CardHeader>
          <CardContent className="grid justify-items-center gap-2 text-center text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrMesa} alt="QR para a mesa de credenciamento" className="size-56 rounded-lg border bg-white p-2" />
            <p className="text-muted-foreground">Mostre este QR na mesa: a equipe acha a sua inscrição sem digitar.</p>
          </CardContent>
        </Card>
      )}

      {eu && m.credenciado && congresso && !fim?.encerradoEm && (
        <Link
          href={`/congresso/eu/${token}/plenaria`}
          className="bg-primary text-primary-foreground hover:bg-primary/90 flex items-center justify-center gap-2 rounded-lg p-4 text-base font-semibold"
        >
          <Mic className="size-5" />
          Plenária: votar e pedir a palavra
        </Link>
      )}

      {eu && fim?.encerradoEm && (
        <Card>
          <CardHeader>
            <CardTitle>Encerramento</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {certificado && m.credenciado && (
              <a href={`/congresso/eu/${token}/certificado`} className="hover:bg-muted flex items-center gap-2 rounded-md border p-3 font-medium">
                <Award className="size-4" />
                Meu certificado (PDF)
              </a>
            )}
            <Link href={`/congresso/eu/${token}/resolucoes`} className="hover:bg-muted flex items-center gap-2 rounded-md border p-3 font-medium">
              <ScrollText className="size-4" />
              Resoluções aprovadas
            </Link>
          </CardContent>
        </Card>
      )}

      {pesquisa && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Star className="size-4" />
              Avalie o congresso
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {pesquisa.jaRespondeu ? (
              <p className="text-emerald-700 dark:text-emerald-400">Sua avaliação foi registrada. Obrigado!</p>
            ) : (
              <>
                <p className="text-muted-foreground">
                  Leva um minuto. É anônima: a comissão vê só o conjunto das respostas, e cada pessoa responde uma vez
                  {pesquisa.situacao.aberta && pesquisa.situacao.fechaEm ? `, até ${formatarData(pesquisa.situacao.fechaEm)}` : ""}.
                </p>
                <ResponderPesquisa token={token} perguntas={pesquisa.perguntas} />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {regimento && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ScrollText className="size-4" />
              Regimento
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <p className="text-muted-foreground">
              {regimento.tipo === "aprovado"
                ? `Versão ${regimento.numero}, aprovada em ${formatarData(regimento.data)}.`
                : `Proposta da comissão (versão ${regimento.numero}), ainda em apreciação: pode mudar na plenária.`}
            </p>
            <details>
              <summary className="cursor-pointer underline underline-offset-2">Ler o regimento</summary>
              <div className="mt-2 max-h-[70vh] overflow-auto rounded-md border p-3 whitespace-pre-wrap">{regimento.texto}</div>
            </details>
          </CardContent>
        </Card>
      )}

      {poderes && (
        <Card>
          <CardHeader>
            <CardTitle>Verificação de poderes</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            {poderes.casos.map((x) => (
              <div key={x.numero} className="grid gap-1 rounded-md border p-3">
                <div className="font-medium">
                  Caso {x.numero} · {x.tipo}
                  {x.sobreMim ? "" : ` · ${x.pessoa}`}
                </div>
                <div className="text-muted-foreground">
                  {x.pedido} · {ROTULO_SITUACAO_CASO[x.situacao]}
                  {x.plenaria ? ` · ${ROTULO_PLENARIA[x.plenaria]}` : ""}
                </div>
                {x.decisao && <p className="whitespace-pre-wrap">{x.decisao}</p>}
              </div>
            ))}
            {(poderes.podeRecorrer || poderes.podeImpugnar) && <PoderesNoLink token={token} podeRecorrer={poderes.podeRecorrer} podeImpugnar={poderes.podeImpugnar} quemJulga={congresso ? quemJulgaTexto((valor<string>(congresso.config, "elegibilidade.recurso") ?? "comissao") as QuemJulga) : undefined} />}
            {!poderes.prazoAberto && <p className="text-muted-foreground text-xs">O prazo para impugnar e recorrer terminou.</p>}
          </CardContent>
        </Card>
      )}

      {eu && congresso?.modo === "participa" && naDelegacao(m.situacao) && (
        <Card>
          <CardHeader>
            <CardTitle>Seu relato</CardTitle>
          </CardHeader>
          <CardContent>
            <RelatoNoLink token={token} texto={relato?.texto ?? null} enviadoEm={relato?.enviadoEm ?? null} />
          </CardContent>
        </Card>
      )}

      {eu && congresso && logistica && regrasLog && (
        <Card>
          <CardHeader>
            <CardTitle>Hospedagem e transporte</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 text-sm">
            <p className="text-muted-foreground text-xs">
              {regrasLog.despesas === "cada_entidade"
                ? "Cada entidade cuida da sua delegação: o que você informar aqui vai para a sua entidade."
                : "O que você informar aqui vai para a comissão, que encaminha à equipe de viagens."}
              {logistica.logistica ? ` Situação: ${ROTULO_SITUACAO_LOGISTICA[logistica.situacao]}.` : ""}
            </p>
            <MinhaLogistica
              token={token}
              inicial={logistica.logistica}
              perguntas={{ hospedagem: regrasLog.pedeHospedagem, transporte: regrasLog.pedeTransporte, alimentacao: regrasLog.pedeAlimentacao }}
              periodo={periodoEmDatas(congresso)}
              bloqueado={podeAlterar(logistica.situacao) ? null : "A equipe de viagens já está cuidando do seu pedido. Para mudar algo, fale com a comissão."}
            />
          </CardContent>
        </Card>
      )}

      {eu && congresso && valor(congresso.config, "programa.creche") === true && m.situacao === "confirmado" && (
        <Card>
          <CardHeader>
            <CardTitle>Creche</CardTitle>
          </CardHeader>
          <CardContent>
            <CrecheNoLink
              token={token}
              criancas={criancas.map((x) => ({ id: x.id, nome: x.nome, idade: x.idade, situacao: x.situacao }))}
              minima={Number(valor(congresso.config, "programa.creche_idade_min") ?? 1)}
              maxima={Number(valor(congresso.config, "programa.creche_idade_max") ?? 6)}
            />
          </CardContent>
        </Card>
      )}

      {eu && <GuardarLink token={token} />}
      {eu && (mocoes.length > 0 || podeApresentar) && m.situacao !== "lista_espera" && (
        <Card>
          <CardHeader>
            <CardTitle>Moções</CardTitle>
          </CardHeader>
          <CardContent>
            <MocoesDoLink token={token} mocoes={mocoes} podeApresentar={podeApresentar} />
          </CardContent>
        </Card>
      )}

      {relatoria && (
        <Card>
          <CardHeader>
            <CardTitle>Relatoria</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {relatoria.grupos.map((g) => (
              <Link
                key={g.id}
                href={`/congresso/eu/${token}/grupo/${g.id}`}
                className="hover:bg-muted flex items-center gap-2 rounded-md border p-3 font-medium"
              >
                <ClipboardList className="size-4" />
                {g.nome}
                <span className="text-muted-foreground font-normal">· {ROTULO_FUNCAO[g.funcao]}</span>
              </Link>
            ))}
            <p className="text-muted-foreground text-xs">Registre os apontamentos e as propostas do grupo por aqui, no celular.</p>
          </CardContent>
        </Card>
      )}

      {m.credenciado && m.modalidade === "presencial" && m.sessoes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Presença nas sessões</CardTitle>
          </CardHeader>
          <CardContent>
            <PresencaSala token={token} sessoes={m.sessoes.map((x) => ({ id: x.id, titulo: x.titulo }))} />
          </CardContent>
        </Card>
      )}

      {m.sessoes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Programa</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm">
              {m.sessoes.map((x, i) => (
                <li key={i} className="flex gap-3">
                  <span className="text-muted-foreground w-32 shrink-0 tabular-nums">{x.inicio ? formatarDataHora(x.inicio) : "—"}</span>
                  <span>
                    {x.titulo}
                    {x.local && <span className="text-muted-foreground"> · {x.local}</span>}
                    {x.presente && (
                      <span className="ml-2 inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="size-3.5" />
                        presente
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      <AvisoPrivacidade />
    </main>
  )
}
