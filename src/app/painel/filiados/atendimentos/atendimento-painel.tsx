import Link from "next/link"
import { ExternalLink, TriangleAlert, UserRound } from "lucide-react"

import { ConversaAtendimento, SituacaoAtendimentoBadge } from "@/components/atendimento/conversa"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { conversaComMarcos, type Atendimento, type MensagemAtendimento } from "@/lib/db/portal-atendimentos"
import { configDoPortal } from "@/lib/db/portal-partes"
import { getSessaoPainel } from "@/lib/auth"
import { formatarCpf } from "@/lib/cpf"
import { moduloDaRota, podeAcessarModulo } from "@/lib/permissoes"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { paradaNoPortal } from "@/lib/portal-partes-constantes"
import { PRAZO_REABRIR_DIAS } from "@/lib/atendimento-constantes"

import { RespostaAtendimentoForm } from "./resposta-form"

/**
 * O bloco de atendimento do painel — a conversa e o formulário de resposta.
 * Vive na página da solicitação e, igual, na página da Demanda que ela gerou.
 * O prazo para o filiado reabrir, na confirmação de "Responder e concluir", é
 * o da entidade (Filiados › Área do associado); na dúvida, o padrão.
 */
export async function AtendimentoPainel({
  atendimento: a,
  mensagens,
  mostrarCabecalho = true,
}: {
  atendimento: Atendimento
  mensagens: MensagemAtendimento[]
  mostrarCabecalho?: boolean
}) {
  // Uma leitura (com cache por requisição) para o prazo, o estado da parte e o
  // do portal inteiro. Na dúvida (leitura falhou), tudo como sempre.
  const cfg = await configDoPortal().catch(() => null)
  const parte = cfg?.partes.atendimento
  const portal = cfg?.partes.portal
  const prazoReabrirDias = parte?.opcoes.prazo_reabrir_dias
  // Desabilitado em Filiados › Área do associado: a conversa some do portal e
  // o aviso da resposta não sai (nem e-mail) — quem responde precisa saber.
  const desabilitadoNoPortal = parte?.estado === "desabilitada"
  // Portal fora do ar: o associado não entra, o aviso da resposta fica só no
  // sino (sem e-mail) e o prazo para reabrir, se houver, corre do mesmo
  // jeito. Com o Atendimento também desabilitado, a faixa dele já diz que
  // nada chega.
  const portalForaDoAr = !desabilitadoNoPortal && portal?.estado === "desabilitada"
  // Prazo zero: ele não reabre pelo portal, e a faixa não fala de prazo
  // (o mesmo padrão do formulário de resposta).
  const reabrePeloPortal = (prazoReabrirDias ?? PRAZO_REABRIR_DIAS) > 0
  const voltaDoPortal = portalForaDoAr && portal?.retornoPrevisto ? ` (volta em ${formatarData(portal.retornoPrevisto)})` : ""
  // Envio pelo portal parado (Atendimento suspenso ou desabilitado, portal em
  // consulta ou fora do ar): o portal recusa a reabertura (bloqueioDaParte), e
  // a confirmação de concluir não pode prometê-la.
  const envioParado = !!parte && !!portal && paradaNoPortal({ portal: portal.estado, parte: parte.estado }) !== null
  // O link para mudar só para quem abre a Área do associado (filiacao_gestao);
  // quem atende pela Saúde ou pelas Demandas lê a quem pedir.
  const AREA = "/painel/filiados/area-do-associado"
  const podeMudar = desabilitadoNoPortal || portalForaDoAr
    ? await getSessaoPainel()
        .then((sessao) => {
          const modulo = moduloDaRota(AREA)
          return !!sessao && (!modulo || podeAcessarModulo(sessao.permissoes, modulo))
        })
        .catch(() => false)
    : false
  return (
    <>
      {mostrarCabecalho && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{a.titulo}</h1>
            <p className="text-muted-foreground mt-1 text-xs">
              {a.assuntoRotulo} · aberta em {formatarDataHora(a.criadoEm)}
              {a.prazo ? ` · prazo ${formatarData(a.prazo)}` : ""}
              {a.primeiraRespostaEm ? ` · primeira resposta em ${formatarDataHora(a.primeiraRespostaEm)}` : ""}
            </p>
          </div>
          <SituacaoAtendimentoBadge situacao={a.situacao} atrasada={a.atrasada} />
        </div>
      )}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-2">
            <UserRound className="text-muted-foreground size-4" />
            <span>
              <strong>{a.nome ?? "Filiado"}</strong>
              <span className="text-muted-foreground"> · CPF {formatarCpf(a.cpf)}{a.email ? ` · ${a.email}` : ""}</span>
            </span>
          </span>
          <span className="flex flex-wrap gap-3 text-xs">
            {a.filiacaoId && (
              <Link href={`/painel/filiados/${a.filiacaoId}`} className="inline-flex items-center gap-1 underline underline-offset-4">
                <ExternalLink className="size-3.5" />
                Ficha do filiado
              </Link>
            )}
            {a.demandaId && (
              <Link href={`/painel/ferramentas/demandas/${a.demandaId}`} className="inline-flex items-center gap-1 underline underline-offset-4">
                <ExternalLink className="size-3.5" />
                Demanda
              </Link>
            )}
          </span>
        </CardContent>
      </Card>

      {desabilitadoNoPortal && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden />
          <AlertTitle>O Atendimento está desabilitado no portal</AlertTitle>
          <AlertDescription>
            O associado não vê esta conversa no portal e a resposta escrita aqui não chega a ele — nem pelo sino, nem
            por e-mail. Se ele ainda está com a filiação ou a desfiliação em andamento, vê a conversa na página de
            acompanhamento, mas só se voltar a ela.{" "}
            {podeMudar ? (
              <>
                Avise-o por outro canal ou mude o Atendimento para suspenso em{" "}
                <Link href={`${AREA}#parte-atendimento`} className="underline underline-offset-2">
                  Filiados › Área do associado
                </Link>
                .
              </>
            ) : (
              "Avise-o por outro canal ou peça a quem gerencia a Área do associado para suspender o Atendimento."
            )}
          </AlertDescription>
        </Alert>
      )}

      {portalForaDoAr && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden />
          <AlertTitle>O portal está fora do ar{voltaDoPortal}</AlertTitle>
          <AlertDescription>
            A resposta fica guardada e o associado só a vê quando o portal voltar.{" "}
            {reabrePeloPortal ? "Nenhum e-mail sai, e o prazo para ele reabrir continua correndo." : "Nenhum e-mail sai."}{" "}
            {podeMudar ? (
              <>
                Se for urgente, avise-o por outro canal. Para pôr o portal no ar de novo, use{" "}
                <Link href={`${AREA}#parte-portal`} className="underline underline-offset-2">
                  Filiados › Área do associado
                </Link>
                .
              </>
            ) : (
              "Se for urgente, avise-o por outro canal ou peça a quem gerencia a Área do associado."
            )}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Conversa com o filiado</CardTitle>
          <CardDescription className="text-xs">
            {portalForaDoAr
              ? "O que a entidade escreve aqui fica guardado e aparece no portal quando ele voltar."
              : desabilitadoNoPortal
                ? "Hoje o que se escreve aqui não chega ao filiado (veja o aviso acima)."
                : "O que a entidade escreve aqui aparece no portal e dispara um aviso ao filiado."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          {/* Mesma linha do tempo do portal (aberta, primeira resposta, encerrada…), do lado da entidade. */}
          <ConversaAtendimento
            mensagens={conversaComMarcos(a, mensagens, "entidade")}
            ladoDeCa="entidade"
            anexoBase="/painel/filiados/atendimentos/anexo"
          />
          <RespostaAtendimentoForm
            atendimentoId={a.id}
            concluida={a.situacao === "concluida"}
            prazoReabrirDias={prazoReabrirDias}
            envioParado={envioParado}
          />
        </CardContent>
      </Card>
    </>
  )
}
