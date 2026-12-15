import type { Metadata } from "next"
import Link from "next/link"
import { CalendarClock, Info, Link2 } from "lucide-react"

import { CopiarLinkBotao } from "@/components/copiar-link"
import { CabecalhoPagina } from "@/components/portal/cabecalho-pagina"
import { CanaisDaEntidade, temContatoDaEntidade } from "@/components/portal/canais-da-entidade"
import { CascaDoPortal } from "@/components/portal/guarda-parte"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { getSessaoPainel } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { oQueAcontece } from "@/lib/db/desistencia-coletiva"
import { emailContatoEntidade } from "@/lib/db/organizacao"
import { bloqueioDaParte, opcoesDaParte, rotasDesabilitadas, situacaoDoPortal } from "@/lib/db/portal-partes"
import { canaisDoSindicato, type CanaisDoSindicato } from "@/lib/db/sindicato-portal"
import { CONDICAO_COLETIVA, EM_ANDAMENTO_DESFILIACAO } from "@/lib/filiacao"
import { formatarData } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { opcoesPadrao } from "@/lib/portal-partes-constantes"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { requireVisualizacaoPortal } from "@/lib/visualizacao-filiado"

import { pedidoPendente } from "@/lib/db/filiacao-pedidos-portal"
import { MOTIVO_DESFILIACAO } from "@/app/portal/primeiro-acesso/regras"

import { desistirFiliacaoColetiva, linkDesistenciaAction, pedirDesfiliacaoAction } from "./actions"
import { DesistirForm } from "./desistir-form"
import { PedidoDesfiliacaoForm } from "./pedido-form"

export const metadata: Metadata = { title: "Minha filiação" }

/**
 * O e-mail da secretaria e, se houver, O sindicato: o caminho quando o
 * Atendimento não serve. Sem os dois (e-mail de contato em branco, com O
 * sindicato desabilitado ou o portal fora do ar), `canais` traz os contatos
 * publicados da entidade (sedes, telefones, site), como na manutenção do
 * portal — a página nunca fica sem caminho. Fora desse caso, `canais` não vem.
 */
function ContatoDaEntidade({
  email,
  comSindicato,
  canais,
  inicio,
}: {
  email: string | null
  comSindicato: boolean
  canais: CanaisDoSindicato | null | undefined
  inicio: string
}) {
  const comContatos = canais !== undefined && canais !== null && temContatoDaEntidade(canais)
  return (
    <div className="grid gap-3">
      <p className="text-muted-foreground text-sm">
        {inicio}
        {email ? (
          <>
            {" "}
            pelo e-mail{" "}
            <a href={`mailto:${email}`} className="text-foreground font-medium underline underline-offset-4">
              {email}
            </a>
          </>
        ) : null}
        {comSindicato ? (
          <>
            {" "}
            ou veja os canais em{" "}
            <Link href="/portal/sindicato" className="text-foreground font-medium underline underline-offset-4">
              O sindicato
            </Link>
          </>
        ) : null}
        {comContatos ? " pelos contatos abaixo" : null}
        .
      </p>
      {/* Leitura que falhou (null): o CanaisDaEntidade diz que não carregou. Sem
          nenhum contato publicado, fica só a frase (procurar a secretaria). */}
      {(canais === null || comContatos) && <CanaisDaEntidade canais={canais ?? null} />}
    </div>
  )
}

/** Sem o formulário do pedido pelo portal e sem texto próprio da entidade. */
const ORIENTACAO_SEM_ATENDIMENTO =
  "A desfiliação é pedida à secretaria da entidade, que comunica a sua empresa para encerrar o desconto."

/**
 * Área do filiado — desistência da FILIAÇÃO COLETIVA. Só habilitada para quem
 * está na condição "Em processo de filiação coletiva" e dentro do prazo; para
 * os demais, o pedido de desfiliação nasce aqui, no formulário com o motivo,
 * e chega à entidade como solicitação no Atendimento.
 *
 * Na largura das demais páginas do portal (A160/A184): o estreitamento
 * próprio (max-w-2xl) dentro do contêiner da casca saiu.
 *
 * Área do associado: a parte não se suspende nem se desabilita (direito do
 * associado; a desistência tem prazo). A entidade escolhe o texto de como
 * pedir a desfiliação e se o formulário do pedido pelo portal aparece — sem
 * ele (ou com o Atendimento desabilitado ou suspenso), a página dá o contato
 * da entidade: nunca fica sem caminho. O endereço antigo do pedido pelo
 * Atendimento (?motivo=desfiliacao na lista) também chega aqui.
 */
export default async function DesfiliacaoPortalPage() {
  const { filiado, preview } = await requireVisualizacaoPortal()
  const admin = await createAdminClient()
  const [{ data }, opcoes, desligadas, email, situacao, pausaAtendimento] = await Promise.all([
    admin
      .from("filiacoes")
      .select("filiacao_condicao, filiacao_coletiva_prazo")
      .eq("id", filiado.filiacaoId)
      .eq("emp_proprietaria_id", await tenantAtual())
      .maybeSingle(),
    // Na dúvida, vale o de sempre (texto padrão e o botão).
    opcoesDaParte("desfiliacao").catch(() => opcoesPadrao("desfiliacao")),
    rotasDesabilitadas().catch(() => [] as string[]),
    emailContatoEntidade().catch(() => null),
    situacaoDoPortal().catch(() => null),
    // O Atendimento (ou o portal) suspenso recusa o pedido: o formulário
    // seria recusado ao enviar. O primeiro acesso não conta — o pedido de
    // desfiliação não espera por ele, e a solicitação aberta leva a marca
    // (MOTIVO_DESFILIACAO).
    bloqueioDaParte("atendimento", undefined, { ignorarPrimeiroAcesso: true }).catch(() => null),
  ])
  // Portal fora do ar: esta página continua aberta, mas o Atendimento, O
  // sindicato e Meu cadastro levariam à página de manutenção — fica o contato
  // da entidade. O Início vira "Ver o que continua disponível": a manutenção
  // tem os canais e a lista do que segue aberto (decisão de 15/12/2026).
  const foraDoAr = situacao?.estado === "desabilitada"
  const atendimentoNoPortal = !foraDoAr && !desligadas.includes("/portal/atendimento")
  // Suspenso (só ele ou o portal em consulta): sem o botão, com o porquê.
  const atendimentoPausado = atendimentoNoPortal && pausaAtendimento !== null
  const pedidoOnline = opcoes.solicitacao_online && atendimentoNoPortal && !atendimentoPausado
  const comSindicato = !foraDoAr && !desligadas.includes("/portal/sindicato")
  // Sem o e-mail de contato e sem O sindicato, os contatos publicados da
  // entidade (ContatoDaEntidade). Leitura que falha: null, e a lista avisa.
  const canais = !email && !comSindicato ? await canaisDoSindicato().catch(() => null) : undefined
  // O texto padrão fala do Atendimento: sem o botão, só vale o rito próprio
  // da entidade (ou a frase sem o Atendimento).
  const padrao = opcoesPadrao("desfiliacao").texto_orientacao
  const ritoProprio = opcoes.texto_orientacao && opcoes.texto_orientacao !== padrao ? opcoes.texto_orientacao : null
  const orientacao = ritoProprio ?? (pedidoOnline ? padrao : ORIENTACAO_SEM_ATENDIMENTO)

  const condicao = (data?.filiacao_condicao as string | null) ?? null
  const prazo = (data?.filiacao_coletiva_prazo as string | null) ?? null
  const hoje = hojeSP()
  const emColetiva = condicao === CONDICAO_COLETIVA
  const dentroDoPrazo = emColetiva && (!prazo || prazo >= hoje)
  const emDesfiliacao = (EM_ANDAMENTO_DESFILIACAO as string[]).includes(condicao ?? "")
  // Pedido já enviado e ainda não tratado pela equipe (item 32).
  const pedidoAberto = await pedidoPendente(filiado.filiacaoId, "desfiliacao").catch(() => null)

  // Na visualização, quem cuida da filiação copia daqui o link sem login
  // para mandar ao trabalhador (quem não tem e-mail no cadastro não recebe
  // o e-mail do processo).
  let gestaoGeraLink = false
  if (preview && dentroDoPrazo) {
    const painel = await getSessaoPainel()
    gestaoGeraLink =
      !!painel && podeAcessar(painel.permissoes, "filiacao_gestao", ["assembleias"])
  }

  return (
    <>
      {/* Fora de um GuardaParte: a conferência do portal inteiro vem à parte. */}
      <CascaDoPortal />
      <CabecalhoPagina
        secao="/portal/desfiliacao"
        titulo="Minha filiação"
        subtitulo={
          <>
            Situação atual: <strong>{condicao ?? "—"}</strong>
          </>
        }
      />

      {dentroDoPrazo ? (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              <CalendarClock aria-hidden className="mr-1 inline size-4 align-[-3px]" />
              Você foi filiado por decisão da assembleia
            </CardTitle>
            <CardDescription>
              A categoria aprovou, em assembleia, um acordo coletivo com
              cláusula de filiação coletiva — por isso você consta como
              filiado.
              {prazo && (
                <>
                  {" "}
                  Se não quiser permanecer, você pode desistir até{" "}
                  <strong>{formatarData(prazo)}</strong>, aqui mesmo.
                </>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Alert>
              <Info />
              <AlertTitle>O que acontece se você desistir</AlertTitle>
              <AlertDescription>
                <ul className="mt-1 grid list-disc gap-1 pl-5">
                  {oQueAcontece("portal").map((linha) => (
                    <li key={linha}>{linha}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
            <DesistirForm action={desistirFiliacaoColetiva} preview={preview} />
          </CardContent>
        </Card>
      ) : pedidoAberto && !emDesfiliacao ? (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Recebemos o seu pedido de desfiliação
            </CardTitle>
            <CardDescription>
              Enviado em {formatarData(pedidoAberto.criadoEm)}. A entidade vai iniciar a desfiliação e comunicar a sua
              empresa para encerrar o desconto.{" "}
              {/* Desligada a opção de Minha filiação, o aviso de empresa
                  informada fica no sino, que quem está em desfiliação não vê. */}
              {opcoes.email_empresa_informada !== false
                ? "A entidade pode avisar por e-mail quando informar a sua empresa, e você recebe um aviso quando a desfiliação for concluída."
                : "O andamento aparece na página de acompanhamento quando você entrar no portal, e você recebe um aviso quando a desfiliação for concluída."}
            </CardDescription>
          </CardHeader>
          {/* Com a marca da desfiliação: o pedido abre mesmo com o primeiro
              acesso pendente (um termo novo, por exemplo). Sem o Atendimento
              no portal (desabilitado ou o portal fora do ar), o contato da
              entidade — a resposta chega pelos canais dela. Suspenso, a
              conversa continua visível (só os envios saem). */}
          {pedidoAberto.atendimentoId && atendimentoNoPortal ? (
            <CardContent>
              <Button asChild variant="outline">
                <Link href={`/portal/atendimento/${pedidoAberto.atendimentoId}?motivo=${MOTIVO_DESFILIACAO}`}>
                  Acompanhar pelo Atendimento
                </Link>
              </Button>
            </CardContent>
          ) : (
            <CardContent>
              <ContatoDaEntidade
                email={email}
                comSindicato={comSindicato}
                canais={canais}
                inicio="Dúvidas sobre o pedido? Fale com a secretaria"
              />
            </CardContent>
          )}
        </Card>
      ) : emDesfiliacao ? (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Seu pedido de desfiliação está em andamento
            </CardTitle>
            <CardDescription>
              A entidade comunica a sua empresa para encerrar o desconto. O
              desconto do mês em curso ainda pode aparecer no contracheque —
              é esperado: ele para quando a empresa processa o aviso.
            </CardDescription>
          </CardHeader>
          {!foraDoAr && (
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/portal/cadastro">Acompanhar em Meu cadastro</Link>
              </Button>
            </CardContent>
          )}
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Pedir a desfiliação
            </CardTitle>
            <CardDescription className="whitespace-pre-line">
              {emColetiva && prazo
                ? `O prazo de desistência online da filiação coletiva terminou em ${formatarData(prazo)}. `
                : ""}
              {/* O rito da entidade (Área do associado › Minha filiação). */}
              {orientacao}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {/* Atendimento suspenso: por que o formulário não está aqui. */}
            {opcoes.solicitacao_online && atendimentoPausado && (
              <p className="text-sm">
                O pedido pelo Atendimento do portal está pausado. {pausaAtendimento}
              </p>
            )}
            {/* Sem o formulário (desligado, sem Atendimento ou com ele suspenso), o
                contato da entidade: a desfiliação nunca fica sem caminho. */}
            {!pedidoOnline && (
              <ContatoDaEntidade
                email={email}
                comSindicato={comSindicato}
                canais={canais}
                inicio="Dúvidas sobre como pedir? Fale com a secretaria"
              />
            )}
            {pedidoOnline && <PedidoDesfiliacaoForm action={pedirDesfiliacaoAction} preview={preview} />}
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="ghost">
                <Link href="/portal/inicio">{foraDoAr ? "Ver o que continua disponível" : "Voltar ao início"}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {gestaoGeraLink && (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              <Link2 aria-hidden className="mr-1 inline size-4 align-[-3px]" />
              Link de desistência sem login
            </CardTitle>
            <CardDescription>
              Só a gestão vê este quadro. O link abre uma página pública em
              que o trabalhador desiste sem entrar no portal; vale até o fim
              do prazo e não mostra nenhum outro dado do cadastro. Mande-o
              apenas para o próprio trabalhador.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CopiarLinkBotao
              obterLink={linkDesistenciaAction}
              rotulo="Copiar link de desistência"
            />
          </CardContent>
        </Card>
      )}
    </>
  )
}
