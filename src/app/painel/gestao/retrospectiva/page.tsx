import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { ANO_RETROSPECTIVA, situacaoDaRetrospectiva } from "@/lib/db/retrospectiva"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { AVISO_INDISPONIVEL } from "@/lib/mensagens-sistema"
import { avisoPainelAtePadrao, REGRAS } from "@/lib/retrospectiva/config"

import { AcoesEdicao, AvisoPainelAte, ListaMarcos, NovoMarco } from "./retrospectiva-forms"

export const metadata: Metadata = { title: "Retrospectiva do ano — Confluir" }

/**
 * Gestão da Retrospectiva: marcos, cálculo, liberação e aviso. Mostra só
 * TOTAIS — nunca a retrospectiva de alguém nem quantos ficaram em cada
 * perfil (com poucas pessoas, isso identificaria).
 */
export default async function RetrospectivaGestaoPage() {
  await requirePermissao("gestao_sistema")
  const { disponivel, edicao, marcos, totais } = await situacaoDaRetrospectiva()
  const ano = ANO_RETROSPECTIVA

  return (
    <>
      <Button variant="ghost" size="sm" asChild>
        <Link href="/painel/gestao">
          <ArrowLeft />
          Gestão
        </Link>
      </Button>
      <CabecalhoPagina titulo={`Retrospectiva ${ano}`}>
        Cada funcionário recebe, em formato de stories, o seu ano no sindicato. Só a própria pessoa vê a sua: esta tela
        mostra apenas totais.
      </CabecalhoPagina>
      {!disponivel ? (
        <p className="text-muted-foreground mt-4 text-sm">{AVISO_INDISPONIVEL}</p>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Marcos do ano</CardTitle>
              <CardDescription>
                De 5 a 10 momentos da categoria (greve, campanha salarial, congresso). Quem teve a semana mais intensa
                durante um deles vê o card &quot;Você estava lá&quot;. Recalcule depois de mudar os marcos.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ListaMarcos marcos={marcos} />
              {marcos.length < 10 && <NovoMarco ano={ano} />}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Cálculo, liberação e aviso</CardTitle>
              <CardDescription>
                O cálculo considera as ações de {ano} até o dia em que roda, só pelo dia (nunca o horário). Abaixo de{" "}
                {REGRAS.piso.acoes} ações em {REGRAS.piso.meses} meses, a pessoa vê uma versão curta, com o perfil
                Curinga.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-muted-foreground">Calculada</dt>
                <dd>
                  {edicao?.calculadaEm
                    ? `${formatarDataHora(edicao.calculadaEm)} (ações até ${formatarData(edicao.calculadaAte)})`
                    : "Ainda não"}
                </dd>
                {totais && (
                  <>
                    <dt className="text-muted-foreground">Pessoas</dt>
                    <dd>
                      {totais.pessoas}, das quais {totais.abaixoDoPiso} abaixo do piso
                    </dd>
                  </>
                )}
                <dt className="text-muted-foreground">Liberada</dt>
                <dd>{edicao?.liberadaEm ? formatarDataHora(edicao.liberadaEm) : "Não: ninguém vê ainda"}</dd>
                <dt className="text-muted-foreground">Aviso</dt>
                <dd>{edicao?.avisoEm ? `Enviado em ${formatarDataHora(edicao.avisoEm)}` : "Não enviado"}</dd>
                <dt className="text-muted-foreground">Faixa no painel</dt>
                <dd>
                  {edicao
                    ? `Até ${formatarData(edicao.avisoPainelAte)}${edicao.avisoPainelAteDefinido ? "" : " (padrão)"}; some antes para quem já abriu a sua`
                    : "Depois do cálculo"}
                </dd>
              </dl>
              <AcoesEdicao calculada={Boolean(edicao?.calculadaEm)} liberada={Boolean(edicao?.liberadaEm)} />
              {edicao?.calculadaEm && (
                <AvisoPainelAte
                  ano={ano}
                  valor={edicao.avisoPainelAteDefinido ? edicao.avisoPainelAte : ""}
                  padrao={avisoPainelAtePadrao(ano)}
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  )
}
