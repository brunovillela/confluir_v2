import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { CartaoEditavel } from "@/components/cartao-editavel"
import { EstadoVazio } from "@/components/estado-vazio"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { NomeFiliado } from "@/components/nome-filiado"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { modoDesfiliacao, propostasDeDesfiliacao } from "@/lib/db/juridico-homologacao"
import { formatarData } from "@/lib/formato"
import { decidirAutomatica, FALECIMENTO, MODOS_DESFILIACAO } from "@/lib/juridico-homologacao"

import { DecidirDesfiliacao, ModoForm } from "./formularios"

export const metadata: Metadata = { title: "Desfiliações por homologação — Confluir" }

/**
 * Filiados › Desfiliações por homologação: rescisões homologadas no Jurídico
 * de quem ainda tem o vínculo aberto na empresa. Fica em Filiados porque quem
 * decide é a Gestão da filiação, que pode não ter acesso ao Jurídico.
 */
export default async function DesfiliacoesPorHomologacaoPage() {
  await requirePermissao("filiacao_gestao")
  const [modo, propostas] = await Promise.all([modoDesfiliacao(), propostasDeDesfiliacao()])
  const opcao = MODOS_DESFILIACAO.find((m) => m.valor === modo)!
  const hoje = hojeSP()

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/painel/filiados">
            <ArrowLeft />
            Filiados
          </Link>
        </Button>
        <CabecalhoPagina titulo="Desfiliações por homologação">
          Rescisões homologadas de quem ainda tem o vínculo aberto na empresa
        </CabecalhoPagina>
      </div>

      {modo === "desligada" ? (
        <Alert>
          <AlertDescription>A entidade escolheu não mexer na filiação a partir das homologações, então não há propostas aqui.</AlertDescription>
        </Alert>
      ) : propostas.length === 0 ? (
        <Card>
          <CardContent>
            <EstadoVazio>Nenhuma homologação espera decisão.</EstadoVazio>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {propostas.map(({ homologacao: h, candidatos }) => {
            const d = modo === "automatica" ? decidirAutomatica({ ...h, legado: Boolean(h.bubble_id) }, candidatos) : null
            return (
              <GrupoColapsavel
                key={h.id}
                titulo={h.trabalhador ?? "Trabalhador não informado"}
                descricao={[
                  h.empregador,
                  h.data_demissao ? `demissão em ${formatarData(h.data_demissao)}` : "sem data de demissão",
                  h.motivo,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                <div className="grid gap-4">
                  <p className="text-muted-foreground text-sm">
                    <NomeFiliado id={h.filiado_id} nome="Abrir o cadastro" abre /> · homologada em {formatarData(h.data)}
                    {candidatos.length === 1 && candidatos[0].vinculo_inicio && ` · vínculo desde ${formatarData(candidatos[0].vinculo_inicio)}`}
                    {d && !d.agir && ` · não foi automática: ${d.porque}`}
                  </p>
                  <DecidirDesfiliacao id={h.id} dataDemissao={h.data_demissao} hoje={hoje} falecimento={h.motivo === FALECIMENTO} candidatos={candidatos} />
                </div>
              </GrupoColapsavel>
            )
          })}
        </div>
      )}

      <CartaoEditavel
        titulo="O que a homologação faz com a filiação"
        descricao="Vale para toda a entidade"
        resumo={
          <p className="text-sm">
            <strong>{opcao.rotulo}.</strong> <span className="text-muted-foreground">{opcao.efeito}</span>
          </p>
        }
      >
        <ModoForm atual={modo} />
      </CartaoEditavel>
    </>
  )
}
