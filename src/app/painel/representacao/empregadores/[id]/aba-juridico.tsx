import Link from "next/link"

import { rotuloMes } from "@/components/graficos/base"
import { AvisoSemHomologacao, ResumoPolitico } from "@/components/juridico/resumo-politico"
import { hojeSP } from "@/lib/db/comum"
import { painelPolitico } from "@/lib/db/juridico-painel"
import { lerPeriodo } from "@/lib/juridico-painel"

import type { Params } from "./filtros"

/**
 * O resumo jurídico deste empregador, para preparar a negociação. Só números:
 * quem não abre o Jurídico não chega a nenhum caso por aqui.
 */
export async function AbaJuridico({ empresaId, params, veJuridico }: { empresaId: string; params: Params; veJuridico: boolean }) {
  const periodo = lerPeriodo(params, hojeSP())
  const { painel, ultima } = await painelPolitico(periodo, empresaId)
  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground text-sm">
        {rotuloMes(`${periodo.de}-01`)} a {rotuloMes(`${periodo.ate}-01`)}
        {veJuridico && (
          <>
            {" · "}
            <Link
              className="underline"
              href={`/painel/juridico/politico?${new URLSearchParams({ de: periodo.de, ate: periodo.ate, empregador: empresaId })}`}
            >
              escolher o período no painel político
            </Link>
          </>
        )}
      </p>
      <AvisoSemHomologacao
        ultima={ultima}
        href={(p) => `/painel/representacao/empregadores/${empresaId}?${new URLSearchParams({ aba: "juridico", ...p })}`}
      />
      <ResumoPolitico painel={painel} linkEncaminhamentos={veJuridico} />
    </div>
  )
}
