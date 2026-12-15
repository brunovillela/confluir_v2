import { ArrowRight, ClipboardCheck } from "lucide-react"

import { hrefPrimeiroAcesso } from "@/app/portal/primeiro-acesso/regras"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/**
 * Página que abre antes do primeiro acesso com parte das ações esperando por
 * ele: Hospedagem e Eventos, só para cancelar (ver
 * ROTAS_LIVRES_DO_PRIMEIRO_ACESSO), e Meu cadastro, onde pedir a conta
 * bancária e informar mudança de emprego esperam (decisão de 15/12/2026). No
 * topo, o que dá para fazer aqui, o que falta para o resto e o caminho para
 * concluir, voltando a esta página. Os botões que gravariam somem da página e apontam para cá
 * ("veja o aviso no topo da página").
 */
export function AvisoPrimeiroAcesso({
  resumo,
  destino,
  aqui,
  para,
}: {
  /** O que falta ("aceitar o termo de privacidade e completar seus dados"); vazio = genérico. */
  resumo: string
  /** A página atual: para onde o primeiro acesso volta ao ser concluído. */
  destino: string
  /** O que continua possível aqui ("Aqui você consulta e cancela as suas inscrições."). */
  aqui: string
  /** O que espera o primeiro acesso ("se inscrever em eventos"). */
  para: string
}) {
  return (
    // Aviso fixo do topo, não resultado de envio: "note" em vez do "alert"
    // padrão, que o leitor de tela lê na hora e corta o anúncio da página.
    <Alert variant="info" role="note">
      <ClipboardCheck aria-hidden />
      <AlertTitle>Falta concluir o primeiro acesso</AlertTitle>
      <AlertDescription className="grid gap-3">
        <p>
          {aqui} Para {para}, {resumo ? `falta ${resumo}` : "conclua antes o primeiro acesso"}.
        </p>
        <div>
          {/* A ação da página no tamanho padrão: 44 px no toque (A119). */}
          <Button asChild>
            {/* <a>, não <Link>: carga inteira, como no portão (GuardaPrimeiroAcesso). */}
            <a href={hrefPrimeiroAcesso(destino)}>
              Concluir o primeiro acesso
              <ArrowRight data-icon="inline-end" />
            </a>
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}
