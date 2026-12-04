import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Marca } from "@/components/marca"
import { ROTULO_TAXA } from "@/lib/congressos/entidades"
import { obterCongresso } from "@/lib/db/congressos"
import { dadosDaEntidade, entidadePeloLink } from "@/lib/db/congressos-entidades"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ROTULO_BASE_RATEIO, ROTULO_MODAL_LOGISTICA, ROTULO_QUARTO_LOGISTICA, ROTULO_SITUACAO_LOGISTICA } from "@/lib/congressos/logistica"
import { logisticaDaEntidade } from "@/lib/db/congressos-logistica"
import { formatarData, formatarMoeda } from "@/lib/formato"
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
  // Fase 13: a parte da entidade no rateio das despesas e, se cada uma paga a sua delegação, o que cada pessoa precisa.
  const log = await logisticaDaEntidade(c, tenantId, acesso.entidade.id).catch(() => null)
  const dm = (x: string | null) => (x ? `${x.slice(8, 10)}/${x.slice(5, 7)}` : "?")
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
      {log?.rateio && (
        <Card>
          <CardHeader>
            <CardTitle>Rateio das despesas</CardTitle>
            <CardDescription>
              Total de {formatarMoeda(log.rateio.total)} dividido por {ROTULO_BASE_RATEIO[log.rateio.base]}, fechado em {formatarData(log.rateio.fechadoEm)}.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span>Parte de {d.entidade.nome}{log.rateio.base === "partes_iguais" ? "" : ` (${log.rateio.quantidade} na base)`}</span>
              <strong className="text-lg tabular-nums">{formatarMoeda(log.rateio.valor)}</strong>
            </div>
            <span className="text-muted-foreground text-xs">
              {log.rateio.pagoEm
                ? `Pagamento registrado em ${formatarData(log.rateio.pagoEm)}${log.rateio.pagoValor != null ? ` (${formatarMoeda(log.rateio.pagoValor)})` : ""}.`
                : "Pagamento ainda não registrado pela comissão."}
            </span>
          </CardContent>
        </Card>
      )}
      {log?.necessidades && log.necessidades.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Hospedagem e transporte da delegação</CardTitle>
            <CardDescription>Cada entidade cuida da sua delegação. O que cada pessoa informou no próprio link:</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-1 text-sm">
              {log.necessidades.map((n) => {
                const l = n.logistica
                const partes = !l
                  ? ["Ainda não informou."]
                  : l.naoPrecisa
                    ? ["Não precisa."]
                    : [
                        l.hospedagem ? `Hospedagem ${dm(l.chegada)} a ${dm(l.saida)}, quarto ${ROTULO_QUARTO_LOGISTICA[l.quarto ?? "tanto_faz"].toLowerCase()}` : null,
                        l.transporte ? `Passagem de ${l.cidadeOrigem ?? "?"} (${ROTULO_MODAL_LOGISTICA[l.modal ?? "tanto_faz"].toLowerCase()})` : null,
                      ].filter((x): x is string => !!x)
                return (
                  <li key={n.participanteId} className="rounded-md border p-2">
                    <div className="font-medium">{n.nome}</div>
                    <div className="text-muted-foreground text-xs">
                      {partes.join(" · ")}
                      {l && !l.naoPrecisa && n.situacao !== "a_encaminhar" ? ` · ${ROTULO_SITUACAO_LOGISTICA[n.situacao]}` : ""}
                    </div>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      )}
      <p className="text-muted-foreground text-center text-xs">
        Este link é da entidade: quem o tiver pode indicar e assinar por ela. Não repasse. Os dados indicados são tratados pela entidade organizadora
        conforme a LGPD.
      </p>
    </main>
  )
}
