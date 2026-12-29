import type { Metadata } from "next"
import { TileIndicador } from "@/components/graficos/tile"
import { ExternalLink, GraduationCap } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { VoltarPerfil } from "@/components/voltar-perfil"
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
import { requireSessaoPainel } from "@/lib/auth"
import { exigirFuncionario } from "@/lib/db/perfil"
import { urlArquivoPessoal } from "@/lib/db/pessoal"
import { meusTreinamentos, minhasTurmas } from "@/lib/db/treinamentos"
import { formatarData } from "@/lib/formato"
import { EstadoVazio } from "@/components/estado-vazio"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

export const metadata: Metadata = { title: "Meus treinamentos — Confluir" }

/** Autosserviço: treinamentos e certificados do próprio funcionário. */
export default async function MeusTreinamentosPage() {
  const sessao = await requireSessaoPainel()
  // Área de funcionário: diretor e demais usuários sem vínculo com o sindicato voltam ao perfil.
  await exigirFuncionario(sessao.usuario.id as string)
  const [treinamentos, turmas] = await Promise.all([meusTreinamentos(sessao.usuario.id), minhasTurmas(sessao.usuario.id)])
  const urls = new Map<string, string | null>()
  for (const t of treinamentos) {
    urls.set(t.id, await urlArquivoPessoal(t.certificado_url))
  }

  // Indicadores (padrão de 3 níveis): a trilha da pessoa.
  const cargaTreinos = treinamentos.reduce((s, t) => s + (t.carga_horaria ?? 0), 0)
  return (
    <>
      <VoltarPerfil />
      <CabecalhoPagina titulo="Meus treinamentos">
        Seus treinamentos realizados e os certificados, com as datas de
        validade.
      </CabecalhoPagina>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TileIndicador rotulo="Treinamentos feitos" valor={String(treinamentos.length)} />
        <TileIndicador rotulo="Carga horária" valor={`${cargaTreinos.toLocaleString("pt-BR")} h`} />
        <TileIndicador rotulo="Certificados vencidos" valor={String(treinamentos.filter((t) => t.vencido).length)} />
      </section>

      {turmas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Próximas turmas</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {turmas.map((t) => (
                <li key={t.id} className="py-2 first:pt-0 last:pb-0">
                  <p className="font-medium">{t.treinamento}</p>
                  <p className="text-muted-foreground">
                    {[
                      `${formatarData(t.inicio)}${t.termino && t.termino !== t.inicio ? ` a ${formatarData(t.termino)}` : ""}`,
                      t.horario,
                      t.local,
                      t.instrutor && `com ${t.instrutor}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Treinamentos</CardTitle>
            <GraduationCap className="text-muted-foreground size-4" />
          </div>
          <CardDescription>
            {treinamentos.length === 1 ? "1 treinamento feito" : `${treinamentos.length} treinamentos feitos`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {treinamentos.length === 0 ? (
            <EstadoVazio>
              Nenhum treinamento registrado para você ainda.
            </EstadoVazio>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Treinamento</TableHead>
                    <TableHead>Período</TableHead>
                    <TableHead className="hidden sm:table-cell">
                      Válido até
                    </TableHead>
                    <TableHead className="w-24">Certificado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {treinamentos.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell className="max-w-56 truncate font-medium">
                        {t.treinamentoNome ?? "(sem nome)"}
                        {t.carga_horaria !== null && (
                          <span className="text-muted-foreground ml-1.5 text-xs">
                            ({t.carga_horaria.toLocaleString("pt-BR", {
                              maximumFractionDigits: 1,
                            })}
                            h)
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {formatarData(t.data_inicio)}
                        {t.data_termino &&
                          t.data_termino !== t.data_inicio && (
                            <> – {formatarData(t.data_termino)}</>
                          )}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">
                        {t.valido_ate ? (
                          t.vencido ? (
                            <Badge
                              variant="warning"
                             
                            >
                              Venceu {formatarData(t.valido_ate)}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">
                              {t.renovado ? `Venceu ${formatarData(t.valido_ate)}, já refeito` : formatarData(t.valido_ate)}
                            </span>
                          )
                        ) : (
                          <span className="text-muted-foreground text-xs">
                            Não expira
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {urls.get(t.id) ? (
                          <a
                            href={urls.get(t.id)!}
                            target="_blank"
                            rel="noreferrer"
                            className="text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
                          >
                            Abrir <ExternalLink className="size-3" />
                          </a>
                        ) : (
                          <span className="text-muted-foreground text-xs">
                            —
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}
