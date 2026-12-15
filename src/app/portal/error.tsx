"use client"

import { useEffect } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import * as Sentry from "@sentry/nextjs"
import { TriangleAlert } from "lucide-react"

import { canalParaFalar } from "@/app/portal/primeiro-acesso/regras"
import { useDentroDaCasca } from "@/components/portal/contador-avisos"
import { useCascaConhecePendencia } from "@/components/portal/guarda-primeiro-acesso"
import { useRotaDesabilitada } from "@/components/portal/rotas-desabilitadas"
import { Button } from "@/components/ui/button"

/**
 * Erro dentro do portal do associado. O error.tsx fica abaixo do layout do
 * portal, então a casca (menu, cabeçalho, sino, barra inferior) continua na
 * tela (A67). O texto fala com o associado: o canal dele é o do sindicato,
 * não "a equipe do sistema". Fora da casca (tela de entrada, Oposição do
 * trabalhador não filiado) não há Atendimento nem Início para oferecer: nas
 * subpáginas da Oposição, o caminho de volta é a lista de campanhas.
 *
 * "Falar com o sindicato" segue canalParaFalar: o Atendimento (com o
 * formulário já aberto); com ele desabilitado em Filiados › Área do
 * associado ou com o primeiro acesso pendente (ele espera o primeiro acesso,
 * e a tela de erro aparece nas rotas que abrem antes), os canais de O
 * sindicato. A página que falhou não conta como canal (o erro se repetiria);
 * sem nenhum dos dois, o botão sai e fica o texto neutro. O Atendimento só
 * suspenso continua valendo: a página dele mostra a pausa e o caminho para O
 * sindicato.
 */
export default function ErroPortal({
  error,
  retry,
}: {
  error: Error & { digest?: string }
  retry: () => void
}) {
  const dentro = useDentroDaCasca()
  const pendente = useCascaConhecePendencia()
  const semAtendimento = useRotaDesabilitada("/portal/atendimento")
  const semSindicato = useRotaDesabilitada("/portal/sindicato")
  const caminho = usePathname()
  const naOposicao = caminho.startsWith("/portal/oposicao/")
  const naPagina = (rota: string) => caminho === rota || caminho.startsWith(`${rota}/`)
  const canal = canalParaFalar({
    atendimento: semAtendimento || naPagina("/portal/atendimento") ? "desabilitada" : "habilitada",
    sindicato: semSindicato || naPagina("/portal/sindicato") ? "desabilitada" : "habilitada",
    primeiroAcessoPendente: pendente,
  })

  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <div className="bg-muted flex size-14 items-center justify-center rounded-full">
        <TriangleAlert className="text-muted-foreground size-7" aria-hidden />
      </div>
      <div className="space-y-1">
        <h1 className="text-xl font-semibold tracking-tight">Não foi possível abrir esta página</h1>
        <p className="text-muted-foreground max-w-md text-sm text-balance">
          {dentro && canal
            ? `Tente de novo em instantes. Se o problema continuar, fale com o sindicato ${canal === "atendimento" ? "pelo Atendimento" : "pelos canais oficiais"} e informe o código abaixo.`
            : "Tente de novo em instantes. Se o problema continuar, procure o sindicato e informe o código abaixo."}
        </p>
        {error.digest && <p className="text-muted-foreground font-mono text-xs">Código: {error.digest}</p>}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => retry()}>Tentar de novo</Button>
        {dentro ? (
          <>
            {canal && (
              <Button asChild variant="outline">
                <Link href={canal === "atendimento" ? "/portal/atendimento?nova=1" : "/portal/sindicato"}>
                  Falar com o sindicato
                </Link>
              </Button>
            )}
            <Button asChild variant="ghost">
              <Link href="/portal/inicio">Voltar ao início</Link>
            </Button>
          </>
        ) : (
          naOposicao && (
            <Button asChild variant="outline">
              <Link href="/portal/oposicao">Voltar à oposição</Link>
            </Button>
          )
        )}
      </div>
    </div>
  )
}
