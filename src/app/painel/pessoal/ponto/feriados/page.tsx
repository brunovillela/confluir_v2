import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, CalendarRange, Pencil } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { cadastroFeriados, sedeDoFuncionario } from "@/lib/db/feriados"
import { funcionariosDaArea } from "@/lib/db/pessoal-area"
import { feriadosNacionais } from "@/lib/feriados"
import { rotuloDataFeriado } from "@/lib/feriados-locais"

import { ExcluirFeriadoForm, FeriadoForm, SedesFuncionariosForm } from "./forms"

export const metadata: Metadata = { title: "Feriados — Confluir" }

const NOMES_NACIONAIS: Record<string, string> = {
  "01-01": "Confraternização Universal",
  "04-21": "Tiradentes",
  "05-01": "Dia do Trabalho",
  "09-07": "Independência",
  "10-12": "Nossa Senhora Aparecida",
  "11-02": "Finados",
  "11-15": "Proclamação da República",
  "11-20": "Consciência Negra",
  "12-25": "Natal",
}

/**
 * FERIADOS ESTADUAIS E MUNICIPAIS (29/11/2026): o cadastro por sede e a sede
 * de cada funcionário. Entram no AFD do relógio (o dia vira "Feriado", não
 * falta), no uso fora do expediente e no início das férias.
 */
export default async function FeriadosPage({ searchParams }: { searchParams: Promise<{ editar?: string; salvo?: string }> }) {
  await requirePermissao("pessoal_gestao")
  const sp = await searchParams
  const [c, funcs] = await Promise.all([cadastroFeriados(), funcionariosDaArea()])
  const editando = sp.editar ? (c.feriados.find((f) => f.id === sp.editar) ?? null) : null
  const nomeSede = new Map(c.sedes.map((s) => [s.id, s.nome]))
  const ativos = funcs
    .filter((f) => f.ativo)
    .map((f) => ({ id: f.usuarioId, nome: f.nome, departamento: f.departamento, ...sedeDoFuncionario(c, f.usuarioId) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  const variasSedes = c.sedes.length > 1
  const semSede = variasSedes ? ativos.filter((f) => !f.sedeId).length : 0
  const comSedeEspecifica = c.feriados.some((f) => f.sedeIds.length > 0)
  const ano = new Date().getFullYear()
  const nacionais = [...feriadosNacionais(ano)].sort()
  const nomeNacional = (d: string) => NOMES_NACIONAIS[d.slice(5)] ?? "Feriado móvel (Carnaval, Sexta-feira Santa ou Corpus Christi)"

  return (
    <>
      <RotuloTrilha valores={{ feriados: "Feriados" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/ponto">
            <ArrowLeft />
            Controle de ponto
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Feriados estaduais e municipais</h1>
          <Button variant="outline" asChild>
            <Link href="/painel/pessoal/ponto/emendas">
              <CalendarRange />
              Emendas de feriado
            </Link>
          </Button>
        </div>
        <p className="text-muted-foreground mt-1 text-sm">
          Os nacionais o sistema já conhece. Cadastre aqui os do estado e das cidades onde a entidade tem sede: no AFD do relógio o dia vira
          feriado (e não falta), o uso fora do expediente conta o dia como livre e as férias não começam nos 2 dias antes dele.
        </p>
      </div>

      {!c.disponivel && (
        <Alert variant="warning">
          <AlertDescription>O cadastro de feriados ainda não está ligado nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
        </Alert>
      )}
      {sp.salvo === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Feriado gravado. Para refletir numa remessa já aplicada, aplique o AFD de novo.</AlertDescription>
        </Alert>
      )}
      {c.disponivel && semSede > 0 && comSedeEspecifica && (
        <Alert variant="warning">
          <AlertDescription>
            {semSede} funcionário(s) ativo(s) sem sede: para eles só valem os feriados de todas as sedes. A sede vem da lotação do vínculo (quando é o nome de uma sede) ou é definida no fim da página.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{editando ? `Editar: ${editando.nome}` : "Novo feriado"}</CardTitle>
          <CardDescription>
            O feriado que muda de data todo ano (ex.: o que acompanha a Páscoa) é cadastrado ano a ano, sem marcar &quot;repete todo ano&quot;.
          </CardDescription>
        </CardHeader>
        <CardContent>{c.disponivel && <FeriadoForm key={editando?.id ?? "novo"} feriado={editando} sedes={c.sedes} />}</CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Cadastrados ({c.feriados.length})</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {c.feriados.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhum feriado estadual ou municipal cadastrado.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Dia</TableHead>
                    <TableHead>Feriado</TableHead>
                    <TableHead>Vale em</TableHead>
                    <TableHead className="w-24" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {c.feriados.map((f) => (
                    <TableRow key={f.id}>
                      <TableCell className="text-sm whitespace-nowrap">{rotuloDataFeriado(f)}</TableCell>
                      <TableCell>
                        <span className="font-medium">{f.nome}</span> <Badge variant="outline">{f.abrangencia}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">{f.sedeIds.length ? f.sedeIds.map((s) => nomeSede.get(s) ?? "sede excluída").join(", ") : "todas as sedes"}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="sm" variant="ghost" asChild aria-label={`Editar ${f.nome}`}>
                          <Link href={`/painel/pessoal/ponto/feriados?editar=${f.id}`}>
                            <Pencil />
                          </Link>
                        </Button>
                        <ExcluirFeriadoForm id={f.id} nome={f.nome} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <details className="text-sm">
            <summary className="text-muted-foreground cursor-pointer">Feriados nacionais de {ano} (automáticos)</summary>
            <ul className="text-muted-foreground mt-2 grid gap-1 sm:grid-cols-2">
              {nacionais.map((d) => (
                <li key={d}>
                  {d.slice(8)}/{d.slice(5, 7)} — {nomeNacional(d)}
                </li>
              ))}
            </ul>
          </details>
        </CardContent>
      </Card>

      {c.disponivel && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Onde cada funcionário trabalha</CardTitle>
            <CardDescription>
              {variasSedes
                ? "A sede decide os feriados municipais e estaduais de cada pessoa. Ela vem da lotação do vínculo quando a lotação é o nome de uma sede; aqui você define outra (marque as pessoas e escolha a sede)."
                : c.sedes.length === 1
                  ? `A entidade tem uma sede só (${c.sedes[0].nome}): os feriados valem para todos, sem precisar definir.`
                  : "Nenhuma sede cadastrada (Organização → Sedes): os feriados valem para todos."}
            </CardDescription>
          </CardHeader>
          {variasSedes && (
            <CardContent>
              <SedesFuncionariosForm funcionarios={ativos} sedes={c.sedes} />
            </CardContent>
          )}
        </Card>
      )}
    </>
  )
}
