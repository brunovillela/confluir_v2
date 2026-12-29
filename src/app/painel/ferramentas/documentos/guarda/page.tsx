import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, CalendarClock, Tags } from "lucide-react"

import { EstadoVazio } from "@/components/estado-vazio"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { Badge } from "@/components/ui/badge"
import { TrilhaPropria } from "@/components/layout/trilha-rotulos"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { arquivosGuardados, listarTermos, podeDescartar, type ArquivoGuardado } from "@/lib/db/documentos-guarda"
import { mesesEmTexto, ROTULO_IMPEDIMENTO } from "@/lib/documentos-guarda"
import { formatarData } from "@/lib/formato"

import { DescarteForm } from "./descarte-form"

export const metadata: Metadata = { title: "Guarda e descarte — Confluir" }

const BASE = "/painel/ferramentas/documentos"

function detalhe(a: ArquivoGuardado): string {
  return [
    a.versao,
    a.fimEm ? `Fora de uso desde ${formatarData(a.fimEm)}` : "Sem data de fim de uso",
    a.prazoMeses && !a.permanente ? `guarda de ${mesesEmTexto(a.prazoMeses)} (${a.categorias})` : null,
    a.venceEm ? `prazo até ${formatarData(a.venceEm)}` : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

export default async function GuardaPage() {
  const sessao = await requirePermissao("ferramentas_documentos_gestao")
  const hoje = hojeSP()
  const [arquivos, termos] = await Promise.all([arquivosGuardados(String(sessao.usuario.id)), listarTermos()])
  const vencidos = arquivos.filter((a) => podeDescartar(a, hoje))
  const impedidos = arquivos.filter((a) => a.venceEm !== null && a.venceEm <= hoje && a.impedimento !== null)
  const noPrazo = arquivos.filter((a) => a.venceEm !== null && a.venceEm > hoje)
  const permanentes = arquivos.filter((a) => a.permanente).length
  const semPrazo = arquivos.filter((a) => a.venceEm === null && !a.permanente).length

  return (
    <>
      <TrilhaPropria
        degraus={[
          { titulo: "Ferramentas", href: "/painel/ferramentas" },
          { titulo: "Documentos", href: BASE },
          { titulo: "Guarda e descarte", href: `${BASE}/guarda` },
        ]}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
            <Link href={BASE}>
              <ArrowLeft />
              Documentos
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">Guarda e descarte</h1>
          <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
            Versões antigas e documentos arquivados ficam guardados pelo prazo da categoria, contado do fim do uso. Vencido o prazo, você decide se o arquivo é
            apagado. O que está em uso e os documentos controlados não entram aqui.
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href={`${BASE}/categorias`}>
            <Tags />
            Prazos por categoria
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Prazo vencido</CardTitle>
          <CardDescription>Nada é apagado sem a sua autorização. Apagar é definitivo.</CardDescription>
        </CardHeader>
        <CardContent>
          {vencidos.length === 0 ? (
            <EstadoVazio icone={CalendarClock}>Nenhum arquivo com o prazo de guarda vencido.</EstadoVazio>
          ) : (
            <DescarteForm linhas={vencidos.map((a) => ({ versaoId: a.versaoId, documentoId: a.documentoId, titulo: a.titulo, detalhe: detalhe(a) }))} />
          )}
        </CardContent>
      </Card>

      {impedidos.length > 0 && (
        <GrupoColapsavel titulo="Prazo vencido, mas não podem sair" resumo={<Badge variant="secondary">{impedidos.length}</Badge>}>
          <Lista arquivos={impedidos} />
        </GrupoColapsavel>
      )}
      {noPrazo.length > 0 && (
        <GrupoColapsavel titulo="Ainda no prazo" descricao="Os que vencem antes aparecem primeiro" resumo={<Badge variant="secondary">{noPrazo.length}</Badge>}>
          <Lista arquivos={noPrazo} />
        </GrupoColapsavel>
      )}
      {permanentes + semPrazo > 0 && (
        <p className="text-muted-foreground text-sm">
          {[
            permanentes > 0 && `${permanentes} ${permanentes === 1 ? "arquivo tem" : "arquivos têm"} guarda permanente`,
            semPrazo > 0 && `${semPrazo} ${semPrazo === 1 ? "arquivo está" : "arquivos estão"} sem prazo definido e não ${semPrazo === 1 ? "vence" : "vencem"}`,
          ]
            .filter(Boolean)
            .join("; ")}
          .
        </p>
      )}

      {termos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Termos de descarte</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {termos.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <span>
                    <Link href={`${BASE}/guarda/termos/${t.id}`} className="text-primary font-medium hover:underline">
                      Termo {t.numero}
                    </Link>
                    <span className="text-muted-foreground">
                      {" "}
                      · {formatarData(t.em)}
                      {t.por && ` · ${t.por}`} · {t.arquivos === 1 ? "1 arquivo" : `${t.arquivos} arquivos`}
                    </span>
                  </span>
                  {t.faltam > 0 && <Badge variant="warning">Falta apagar {t.faltam}</Badge>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  )
}

function Lista({ arquivos }: { arquivos: ArquivoGuardado[] }) {
  return (
    <ul className="divide-y text-sm">
      {arquivos.map((a) => (
        <li key={a.versaoId} className="flex flex-wrap items-start justify-between gap-2 py-2 first:pt-0 last:pb-0">
          <span className="min-w-0">
            <Link href={`${BASE}/${a.documentoId}`} className="text-primary font-medium hover:underline">
              {a.titulo}
            </Link>
            <span className="text-muted-foreground block text-xs">{detalhe(a)}</span>
          </span>
          {a.impedimento && <Badge variant="outline">{ROTULO_IMPEDIMENTO[a.impedimento]}</Badge>}
        </li>
      ))}
    </ul>
  )
}
