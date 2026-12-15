import type { Metadata } from "next"
import Link from "next/link"
import { AlertTriangle, CalendarClock, CircleCheck, Info, MessageSquarePlus } from "lucide-react"

import { DesistirForm } from "@/app/portal/desfiliacao/desistir-form"
import { Marca } from "@/components/marca"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { oQueAcontece, situacaoDoLink } from "@/lib/db/desistencia-coletiva"
import { comprovanteEnviadoDaUrl, fraseDoComprovante } from "@/lib/desistencia-coletiva-link"
import { emailContatoEntidade, nomeEntidade } from "@/lib/db/organizacao"
import { bloqueioDaParte, configDoPortal } from "@/lib/db/portal-partes"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { opcoesPadrao } from "@/lib/portal-partes-constantes"

import { desistirPeloLinkAction } from "./actions"

export const metadata: Metadata = {
  title: "Desistência da filiação — Confluir",
  robots: { index: false },
}

/**
 * Pedido de desfiliação em Minha filiação (o login devolve para lá via
 * ?next=). Não o Atendimento: quem perdeu o prazo já virou Ativo e costuma
 * ter o primeiro acesso pendente — Minha filiação abre antes dele e grava o
 * pedido com o motivo; o Atendimento esperaria o termo e os dados.
 */
const MINHA_FILIACAO = "/portal/desfiliacao"

function decodificar(v: string): string {
  try {
    return decodeURIComponent(v)
  } catch {
    return v
  }
}

/**
 * Desistência da FILIAÇÃO COLETIVA sem login (A4): o link assinado que a
 * gestão manda ao trabalhador. Abrir a página não grava nada (leitores de
 * e-mail e antivírus visitam links) — a pessoa confirma digitando CONFIRMO.
 * O link não abre nenhum outro dado do portal: só nome parcial, empresa e
 * prazo. Fora do prazo, explica e aponta Minha filiação, no portal.
 *
 * A desistência em si NUNCA depende da Área do associado (prazo legal). Só o
 * botão do pedido segue a escolha da entidade (Minha filiação ›
 * "Formulário para pedir a desfiliação pelo portal") e some com o Atendimento
 * desabilitado ou o portal fora do ar — aí fica o contato da entidade. Com o
 * Atendimento suspenso, ou com o portal em modo de consulta, some também (a
 * mesma régua de Minha filiação): a página diz que o pedido pelo portal está
 * pausado, com o porquê, e dá o contato.
 */
export default async function DesistirPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ feito?: string | string[]; email?: string | string[] }>
}) {
  const token = decodificar((await params).token)
  const { feito, email: marcaEmail } = await searchParams
  // Logo depois de confirmar, a action diz se o comprovante saiu (email=1);
  // ao reabrir o link não se sabe, e a frase fica neutra (fraseDoComprovante).
  const comprovante = feito === "1" ? comprovanteEnviadoDaUrl(marcaEmail) : null
  const [situacao, entidade, email, portal, pausa] = await Promise.all([
    situacaoDoLink(token),
    nomeEntidade(),
    emailContatoEntidade(),
    // Na dúvida, o botão aparece (como antes).
    configDoPortal().catch(() => null),
    // A mesma régua de Minha filiação: o Atendimento suspenso (ou o portal em
    // modo de consulta) recusa o pedido. Sem sessão aqui: o primeiro acesso
    // fica de fora (Minha filiação também não espera por ele).
    bloqueioDaParte("atendimento", undefined, { ignorarPrimeiroAcesso: true }).catch(() => null),
  ])
  const ofereceOnline =
    !portal ||
    (portal.partes.desfiliacao.opcoes.solicitacao_online &&
      portal.partes.atendimento.estado !== "desabilitada" &&
      portal.partes.portal.estado !== "desabilitada")
  // Pausado: o botão levaria, depois do login, a uma página que não recebe o
  // pedido. Leitura que falhou não conta como pausa (o botão aparece).
  const pausado = Boolean(portal) && ofereceOnline && pausa !== null
  const pedidoOnline = ofereceOnline && !pausado
  // O rito próprio da entidade (texto diferente do padrão, que fala do Atendimento).
  const orientacao = portal?.partes.desfiliacao.opcoes.texto_orientacao ?? ""
  const ritoProprio = orientacao && orientacao !== opcoesPadrao("desfiliacao").texto_orientacao ? orientacao : null

  const contato = (
    <>
      {entidade}
      {email && (
        <>
          {" "}
          pelo e-mail{" "}
          <a href={`mailto:${email}`} className="font-medium underline underline-offset-4">
            {email}
          </a>
        </>
      )}
    </>
  )

  const pedirDesfiliacao = pedidoOnline ? (
    <div className="grid gap-3">
      <p className="text-muted-foreground text-sm">
        Você ainda pode pedir a desfiliação: peça em Minha filiação, no portal
        do associado (entre com o seu CPF), ou fale com {contato}. Se a sua
        filiação ainda estiver sendo concluída, o portal mostra só o andamento
        dela: nesse caso, fale direto com a entidade.
      </p>
      <div>
        <Button asChild>
          <Link href={MINHA_FILIACAO}>
            <MessageSquarePlus />
            Pedir a desfiliação
          </Link>
        </Button>
      </div>
    </div>
  ) : (
    <div className="text-muted-foreground grid gap-2 text-sm">
      {ritoProprio && <p className="whitespace-pre-line">{ritoProprio}</p>}
      {/* A mensagem da pausa (com a previsão de volta, se houver), antes do contato. */}
      {pausado && <p>O pedido pelo portal está pausado agora. {pausa}</p>}
      <p>
        {ritoProprio ? "Para pedir ou tirar dúvidas" : "Você ainda pode pedir a desfiliação"}: fale com {contato}.
      </p>
    </div>
  )

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-10">
      <div className="mb-8 flex flex-col items-center text-center">
        <Marca variante="completa" />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">
          Desistência da filiação
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">{entidade}</p>
      </div>

      {situacao.estado === "invalido" && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertDescription>
            Este link não é válido. Use o link que você recebeu, sem cortar
            nenhuma parte. Se o problema continuar, fale com {contato}.
          </AlertDescription>
        </Alert>
      )}

      {situacao.estado === "registrado" && (
        <div className="grid gap-4">
          {feito === "1" && (
            <Alert variant="success">
              <CircleCheck />
              <AlertDescription>
                Pronto: a sua desistência foi registrada.
              </AlertDescription>
            </Alert>
          )}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Desistência registrada</CardTitle>
              <CardDescription>
                {situacao.em
                  ? `Pedido registrado em ${formatarDataHora(situacao.em)}${situacao.protocolo ? `, protocolo ${situacao.protocolo}` : ""}. ${fraseDoComprovante(comprovante, Boolean(situacao.protocolo))}`.trim()
                  : "O seu pedido de desistência já está registrado."}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <p className="font-medium">O que acontece agora</p>
              <ul className="text-muted-foreground grid list-disc gap-1 pl-5">
                {oQueAcontece("link").map((linha) => (
                  <li key={linha}>{linha}</li>
                ))}
              </ul>
              <p className="text-muted-foreground">Dúvidas? Fale com {contato}.</p>
            </CardContent>
          </Card>
        </div>
      )}

      {situacao.estado === "vencido" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              O prazo de desistência terminou
            </CardTitle>
            <CardDescription>
              O prazo para desistir da filiação coletiva terminou em{" "}
              {formatarData(situacao.prazo)}.
            </CardDescription>
          </CardHeader>
          <CardContent>{pedirDesfiliacao}</CardContent>
        </Card>
      )}

      {situacao.estado === "encerrado" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Este link não está mais disponível
            </CardTitle>
            <CardDescription>
              A filiação coletiva ligada a este link não está mais em
              andamento — o processo pode ter sido cancelado ou o seu cadastro,
              atualizado pela entidade.
            </CardDescription>
          </CardHeader>
          {/* Sem o botão de desfiliação: aqui a pessoa pode nem estar filiada
              (lote revertido). Quem sabe a situação é a entidade. */}
          <CardContent className="text-muted-foreground text-sm">
            Para saber a sua situação, fale com {contato}.
          </CardContent>
        </Card>
      )}

      {situacao.estado === "aberto" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              <CalendarClock className="mr-1 inline size-4 align-[-3px]" />
              Você foi filiado por decisão da assembleia
            </CardTitle>
            <CardDescription>
              A categoria aprovou, em assembleia, um acordo coletivo com
              cláusula de filiação coletiva — por isso você passou a constar
              como filiado de {entidade}. Se quiser continuar filiado, não
              precisa fazer nada.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
              {situacao.nome && (
                <>
                  <dt className="text-muted-foreground">Nome</dt>
                  <dd className="font-medium">{situacao.nome}</dd>
                </>
              )}
              {situacao.empresa && (
                <>
                  <dt className="text-muted-foreground">Empresa</dt>
                  <dd className="font-medium">{situacao.empresa}</dd>
                </>
              )}
              <dt className="text-muted-foreground">Prazo para desistir</dt>
              <dd className="font-medium">até {formatarData(situacao.prazo)}</dd>
            </dl>

            <Alert>
              <Info />
              <AlertTitle>O que acontece se você desistir</AlertTitle>
              <AlertDescription>
                <ul className="mt-1 grid list-disc gap-1 pl-5">
                  {oQueAcontece("link").map((linha) => (
                    <li key={linha}>{linha}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>

            <DesistirForm action={desistirPeloLinkAction} token={token} />

            <p className="text-muted-foreground text-xs">
              Este link é pessoal. Se ele chegou a você por engano, não continue
              e avise {entidade}.
            </p>
          </CardContent>
        </Card>
      )}
    </main>
  )
}
