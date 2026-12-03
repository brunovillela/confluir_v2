import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Marca } from "@/components/marca"
import { ROTULO_TAXA } from "@/lib/congressos/entidades"
import { obterCongresso } from "@/lib/db/congressos"
import { dadosDaEntidade, entidadePeloLink } from "@/lib/db/congressos-entidades"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { formatarData } from "@/lib/formato"
import { tenantAtual } from "@/lib/tenant"

import { PortalDaEntidade } from "@/app/painel/representacao/congressos/entidades-componentes"

export const metadata: Metadata = { title: "Indicação da delegação — Confluir", robots: { index: false }, referrer: "no-referrer" }

/** Link da entidade: indicar a delegação dentro das vagas e assinar como representante legal, sem criar conta. */
export default async function EntidadePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const tenantId = await tenantAtual()
  const acesso = await entidadePeloLink(token, tenantId)
  if (!acesso) notFound()
  const [c, org] = await Promise.all([obterCongresso(acesso.congressoId), obterOrganizacao().catch(() => null)])
  if (!c) notFound()
  const d = await dadosDaEntidade(c, tenantId, acesso.entidade.id)
  if (!d) notFound()
  return (
    <main className="mx-auto grid w-full max-w-2xl gap-6 px-4 py-10">
      <div className="flex flex-col items-center text-center">
        <Marca variante="completa" />
        {(org?.nomeFantasia ?? org?.nomeRazao) && <p className="text-muted-foreground mt-3 text-xs uppercase tracking-wide">{org?.nomeFantasia ?? org?.nomeRazao}</p>}
      </div>
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {c.edicao ? `${c.edicao}º ` : ""}
          {c.nome}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Indicação da delegação de <strong className="text-foreground">{d.entidade.nome}</strong>
          {c.inicio ? ` · ${formatarData(c.inicio)}` : ""}
        </p>
      </div>
      <PortalDaEntidade
        p={{
          token,
          entidade: d.entidade.nome,
          vagas: d.vagas,
          explicacao: d.explicacao,
          indicados: d.indicados.map((i) => ({ id: i.id, nome: i.nome, cpf: i.cpf, papel: i.papel, situacao: i.situacao, credenciado: i.credenciado })),
          papeis: d.papeis.map((p) => ({ id: p.id, nome: p.nome })),
          problemas: d.problemas,
          documento: d.regras.documento,
          assinatura: d.assinatura,
          assinadaEm: d.entidade.assinadaEm,
          representante: d.entidade.representanteNome,
          textoAssinavel: d.textoAssinavel,
          taxa: d.taxa ? { devido: d.taxa.devido, situacao: ROTULO_TAXA[d.taxa.situacao] } : null,
        }}
      />
      <p className="text-muted-foreground text-center text-xs">
        Este link é da entidade: quem o tiver pode indicar e assinar por ela. Não repasse. Os dados indicados são tratados pela entidade organizadora
        conforme a LGPD.
      </p>
    </main>
  )
}
