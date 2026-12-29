import Link from "next/link"
import { GraduationCap, Plus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { listarTreinamentos } from "@/lib/db/treinamentos"
import { recorteDaLista, urlNaLista } from "@/lib/lista-estado"
import { LembrarLista } from "@/components/voltar-lista"

import { TreinamentoForm } from "./treinamento-form"

function horas(v: number | null): string {
  if (v === null) return "—"
  return `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}h`
}

/** Aba "Catálogo" (a página de antes do padrão de 3 níveis, com o formulário). */
export async function CatalogoTreinamentos({ brutos }: { brutos: Record<string, string | undefined> }) {
  const { salvo, excluido, editar } = brutos
  const treinamentos = await listarTreinamentos()
  const emEdicao = editar
    ? (treinamentos.find((t) => t.id === editar) ?? null)
    : null
  // Editar e Cancelar mantêm o recorte da página (aba) e voltam na linha.
  const recorte = recorteDaLista(brutos)
  recorte.set("aba", "catalogo")
  const naLista = (extras: Record<string, string> = {}, ancora?: string) =>
    urlNaLista("/painel/pessoal/treinamentos", recorte, extras, ancora)

  const formAberto = Boolean(emEdicao) || brutos.novo === "1"

  return (
    <>
      <LembrarLista chave="treinamentos-turma" url={naLista()} />
      {salvo === "1" && (
        <Alert variant="success">
          <AlertDescription>
            Treinamento salvo.
            {brutos.especificacao === "1" && " O rascunho da especificação foi atualizado e precisa ser enviado para aprovação."}
            {brutos.especificacao === "erro" && " A especificação não foi atualizada. Abra o treinamento para tentar de novo."}
          </AlertDescription>
        </Alert>
      )}
      {excluido === "1" && (
        <Alert variant="success">
          <AlertDescription>Treinamento excluído.</AlertDescription>
        </Alert>
      )}

      <div className={`grid items-start gap-4 ${formAberto ? "lg:grid-cols-2" : ""}`}>
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div className="grid gap-1.5">
              <CardTitle className="text-base">Catálogo</CardTitle>
              <CardDescription>Treinamentos com registros ou turmas não podem ser excluídos.</CardDescription>
            </div>
            {!formAberto && (
              <Button size="sm" asChild>
                <Link href={naLista({ novo: "1" }, "formulario-treinamento")}>
                  <Plus />
                  Novo treinamento
                </Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Treinamento</TableHead>
                    <TableHead className="text-right">Carga</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      Validade
                    </TableHead>
                    <TableHead className="text-right">Vezes feito</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {treinamentos.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="h-32">
                        <div className="text-muted-foreground flex flex-col items-center justify-center gap-2 text-center">
                          <GraduationCap className="size-6" />
                          <p className="text-sm">
                            Nenhum treinamento cadastrado.
                          </p>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                  {treinamentos.map((t) => (
                    <TableRow
                      key={t.id}
                      id={`registro-${t.id}`}
                      className={`scroll-mt-20 ${brutos.linha === t.id ? "bg-success/10" : editar === t.id ? "bg-muted/50" : ""}`}
                    >
                      <TableCell className="max-w-56 font-medium">
                        <Link
                          href={`/painel/pessoal/treinamentos/${t.id}`}
                          className="hover:underline"
                        >
                          <span className="block truncate">
                            {t.treinamento ?? "(sem nome)"}
                          </span>
                        </Link>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {horas(t.carga_horaria)}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden sm:table-cell">
                        {t.vencimento_meses
                          ? `${t.vencimento_meses} meses`
                          : "Não expira"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {t.alunos}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          asChild
                          className="px-2"
                        >
                          <Link
                            href={naLista({ editar: t.id }, "formulario-treinamento")}
                          >
                            Editar
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        {/* Fechado até "Novo treinamento" (?novo=1) ou o "Editar" da linha; key força remontagem ao alternar criar/editar. */}
        {formAberto && (
        <TreinamentoForm
          key={emEdicao?.id ?? "novo"}
          voltarHref={emEdicao ? naLista({}, `registro-${emEdicao.id}`) : naLista()}
          treinamento={
            emEdicao
              ? {
                  id: emEdicao.id,
                  treinamento: emEdicao.treinamento,
                  carga_horaria: emEdicao.carga_horaria,
                  vencimento_meses: emEdicao.vencimento_meses,
                  alunos: emEdicao.alunos,
                }
              : undefined
          }
        />
        )}
      </div>
    </>
  )
}
