import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { contestacaoAberta, contestacoesAbertas } from "@/lib/db/ponto-ciencia"

import { ContestacaoCartao } from "./componentes"

export const metadata: Metadata = { title: "Contestações do espelho — Confluir" }

/** Contestações do espelho de ponto sem resposta, de todas as remessas (Onda 4 — 29/11/2026). */
export default async function ContestacoesPage() {
  const sessao = await requirePermissao("pessoal_gestao")
  const uid = String(sessao.usuario.id)
  const { disponivel, espelhos } = await contestacoesAbertas()
  const lista = espelhos
    .map((e) => ({ e, c: contestacaoAberta(e)! }))
    .filter((x) => x.c && x.e.funcionarioId !== uid)

  return (
    <>
      <RotuloTrilha valores={{ ciencia: "Contestações do espelho" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/ponto">
            <ArrowLeft />
            Controle de ponto
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Contestações do espelho</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          O que os funcionários contestaram ao dar ciência do espelho do mês. Aceitar: corrija o espelho e ele volta sozinho para nova ciência.
          Manter: o funcionário recebe a resposta e a contestação fica registrada.
        </p>
      </div>
      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>A ciência do espelho ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Sem resposta ({lista.length})</CardTitle>
          <CardDescription>A situação de cada funcionário, mês a mês, fica em cada remessa → Ciência dos espelhos.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {lista.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhuma contestação esperando resposta.</p>
          ) : (
            lista.map(({ e, c }) => (
              <ContestacaoCartao
                key={c.id}
                mostrarRemessa
                c={{
                  cienciaId: c.id,
                  remessaId: e.remessaId,
                  remessaNome: e.remessaNome,
                  registroId: e.registroId,
                  nome: e.nome,
                  funcionarioId: e.funcionarioId,
                  motivo: c.motivo ?? "",
                  respondidoEm: c.respondidoEm,
                  espelhoMudou: e.ultima?.id !== c.id || e.situacao === "espelho_mudou",
                }}
              />
            ))
          )}
        </CardContent>
      </Card>
    </>
  )
}
