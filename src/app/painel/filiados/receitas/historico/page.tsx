import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, History } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { historicoDasReceitas } from "@/lib/db/receitas-historico"
import { formatarCnpjCpf, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { NomeFiliado } from "@/components/nome-filiado"

export const metadata: Metadata = { title: "Histórico das receitas — Confluir" }

const POR_PAGINA = 100
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function HistoricoReceitasPage({
  searchParams,
}: {
  searchParams: Promise<{ remessa?: string; pagina?: string }>
}) {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])
  const sp = await searchParams
  const remessaId = sp.remessa && UUID.test(sp.remessa) ? sp.remessa : null
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1)
  const { eventos, total, disponivel } = await historicoDasReceitas({ remessaId, pagina, porPagina: POR_PAGINA })
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const link = (p: number) =>
    `/painel/filiados/receitas/historico?${new URLSearchParams({ ...(remessaId ? { remessa: remessaId } : {}), pagina: String(p) })}`
  const nomeRemessa = remessaId ? eventos.find((e) => e.remessaId === remessaId)?.remessa : null

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={remessaId ? `/painel/filiados/receitas/${remessaId}` : "/painel/filiados/receitas"}>
            <ArrowLeft />
            {remessaId ? "Remessa" : "Receitas"}
          </Link>
        </Button>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <History className="size-6" />
          Histórico das receitas
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          {remessaId
            ? `${nomeRemessa ?? "Esta remessa"}: quem lançou, alterou, apagou ou moveu lançamentos e depósitos.`
            : "Quem lançou, alterou, apagou ou moveu lançamentos e depósitos, e quem criou, fechou ou excluiu remessas."}{" "}
          O registro começou em 30/11/2026; o que foi feito antes não aparece.
          {remessaId && (
            <>
              {" "}
              <Link href="/painel/filiados/receitas/historico" className="text-primary underline-offset-2 hover:underline">
                Ver de todas as remessas
              </Link>
            </>
          )}
        </p>
      </div>

      {!disponivel ? (
        <Alert>
          <AlertDescription>O histórico ainda não está instalado no banco.</AlertDescription>
        </Alert>
      ) : eventos.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nada registrado ainda.</p>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {total.toLocaleString("pt-BR")} registro{total === 1 ? "" : "s"}
            </CardTitle>
            <CardDescription>Do mais recente para o mais antigo.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-md border text-sm">
              {eventos.map((e) => (
                <li key={e.id} className="grid gap-1 px-3 py-2">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-muted-foreground text-xs tabular-nums">{formatarDataHora(e.momento)}</span>
                    <span className="font-medium">{e.usuario ?? "Sistema"}</span>
                    <span>{e.texto}</span>
                  </div>
                  <div className="text-muted-foreground flex flex-wrap gap-x-3 text-xs">
                    {!remessaId && e.remessaId && (
                      <Link href={`/painel/filiados/receitas/${e.remessaId}`} className="underline-offset-2 hover:underline">
                        {e.remessa}
                      </Link>
                    )}
                    {e.fonte && <span>{e.fonte}</span>}
                  </div>
                  {e.linhas.length > 0 && (
                    <details>
                      <summary className="text-primary w-fit cursor-pointer text-xs">
                        Ver {e.linhas.length === 1 ? "a linha" : `as ${e.linhas.length} linhas`}
                      </summary>
                      <ul className="mt-1 grid gap-0.5 text-xs">
                        {e.linhas.map((l, i) => (
                          <li key={i} className="flex flex-wrap gap-x-3">
                            <NomeFiliado id={l.filiadoId} nome={l.nome} vazio="(sem nome)" />
                            {l.cpf && <span className="text-muted-foreground tabular-nums">{formatarCnpjCpf(l.cpf)}</span>}
                            <span className="ml-auto tabular-nums">
                              {"antes" in l ? `${formatarMoeda(l.antes)} → ` : ""}
                              {formatarMoeda(l.valor)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ul>
            {paginas > 1 && (
              <div className="mt-3 flex items-center justify-between text-sm">
                {pagina > 1 ? (
                  <Link href={link(pagina - 1)} className="text-primary hover:underline">
                    ← Mais recentes
                  </Link>
                ) : (
                  <span />
                )}
                <span className="text-muted-foreground text-xs">
                  Página {pagina} de {paginas}
                </span>
                {pagina < paginas ? (
                  <Link href={link(pagina + 1)} className="text-primary hover:underline">
                    Mais antigos →
                  </Link>
                ) : (
                  <span />
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </>
  )
}
