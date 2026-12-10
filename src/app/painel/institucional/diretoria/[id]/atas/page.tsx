import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { ROTULO_TIPO_REUNIAO } from "@/lib/atas-constantes"
import { listarAtas } from "@/lib/db/atas"
import { obterMandato } from "@/lib/db/diretoria"
import { nivelSigilo, sigilosVisiveis } from "@/lib/deliberacoes-constantes"
import { formatarData } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"

import { CabecalhoMandato } from "../cabecalho-mandato"
import { EstadoVazio } from "@/components/estado-vazio"

export const metadata: Metadata = { title: "Atas do mandato — Confluir" }

/** Atas de reunião do mandato. */
export default async function AtasDoMandatoPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  // Além do mandato, o acesso às atas (como na lista geral e na página da ata).
  const sessao = await requirePermissao("diretoria_mandatos", ["configuracoes"])
  if (!podeAcessar(sessao.permissoes, "diretoria_reunioes", ["diretoria_atas_consulta"])) notFound()
  const podeCriarAta = podeAcessar(sessao.permissoes, "diretoria_reunioes")
  const { id } = await params
  const mandato = await obterMandato(id)
  if (!mandato) notFound()
  const atas = await listarAtas({ mandatoId: id }, sigilosVisiveis(nivelSigilo(sessao.permissoes)))

  return (
    <>
      <CabecalhoMandato
        mandatoId={mandato.id}
        mandato={mandato.mandato}
        titulo="Atas de reunião"
        descricao="Reuniões deste mandato, com a ata em PDF"
        acoes={
          podeCriarAta ? (
            <Button size="sm" asChild>
              <Link href={`/painel/institucional/atas/novo?mandato=${mandato.id}`}>
                <Plus />
                Nova ata
              </Link>
            </Button>
          ) : undefined
        }
      />
      <Card>
        <CardContent>
          {atas.length === 0 ? (
            <EstadoVazio>
              Nenhuma ata registrada neste mandato.
            </EstadoVazio>
          ) : (
            <ul className="grid gap-2">
              {atas.map((a) => (
                <li key={a.id} className="border-b pb-2 last:border-b-0 last:pb-0">
                  <Link
                    href={`/painel/institucional/atas/${a.id}`}
                    className="text-primary line-clamp-1 font-medium hover:underline"
                  >
                    {a.titulo ?? "(sem título)"}
                  </Link>
                  <p className="text-muted-foreground text-xs">
                    {a.numero && <>Ata nº {a.numero} · </>}
                    {a.data ? formatarData(a.data) : "sem data"} · {ROTULO_TIPO_REUNIAO[a.tipo]}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  )
}
