import Link from "next/link"
import { Info, NotebookPen } from "lucide-react"

import { ColunaOrdenavel } from "@/components/coluna-ordenavel"
import { Paginacao } from "@/components/paginacao"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ROTULO_CATEGORIA, ROTULO_SEM_ATENDENTE, SEM_ATENDENTE, semanasParaMedia } from "@/lib/atendimentos-relatorio"
import type { AtendimentoRegistrado } from "@/lib/db/filiacao-atendimentos"
import { formatarData } from "@/lib/formato"
import { lerPaginacao, paginar } from "@/lib/paginacao"

import { Indicador } from "./aba-portal"
import { FormFiltros, urlAtendimentos, type FiltrosAtendimento } from "./filtros"

const ORDENS = ["data", "filiado", "tipo", "atendente"] as const

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

/**
 * Aba "Atendimentos": os apontamentos do prontuário com tipo Atendimento ou
 * Autoatendimento, de todos os filiados, com filtros e ordenação.
 */
export function AbaRegistrados({
  f,
  itens,
  disponivel,
  atendentes,
  p,
}: {
  f: FiltrosAtendimento
  itens: AtendimentoRegistrado[]
  disponivel: boolean
  atendentes: { chave: string; nome: string }[]
  p: Record<string, string | undefined>
}) {
  const ordem = (ORDENS as readonly string[]).includes(f.ordem) ? f.ordem : "data"
  const termo = semAcento(f.busca)
  const filtrados = itens.filter((a) => {
    if (a.dia < f.de || a.dia > f.ate) return false
    if (f.categoria && a.categoria !== f.categoria) return false
    if (f.atendente && (a.autorId ?? SEM_ATENDENTE) !== f.atendente) return false
    if (termo && !semAcento(`${a.filiadoNome ?? ""} ${a.descricao ?? ""}`).includes(termo)) return false
    return true
  })
  const sinal = f.dir === "asc" ? 1 : -1
  const valor = (a: AtendimentoRegistrado): string =>
    ordem === "filiado"
      ? (a.filiadoNome ?? "")
      : ordem === "tipo"
        ? ROTULO_CATEGORIA[a.categoria]
        : ordem === "atendente"
          ? (a.autor ?? "")
          : a.dia
  filtrados.sort((a, b) => {
    const va = valor(a)
    const vb = valor(b)
    // Sem valor (sem atendente, sem nome) sempre no fim.
    if (!va !== !vb) return va ? -1 : 1
    const c = va.localeCompare(vb, "pt-BR")
    // Empate (e ordem por data): o mais recente primeiro.
    return sinal * c || (b.data ?? b.created_at ?? "").localeCompare(a.data ?? a.created_at ?? "")
  })

  const filiados = new Set(filtrados.map((a) => a.filiadoId).filter(Boolean)).size
  const semanas = semanasParaMedia(f.de, f.ate)
  const media = Math.round((filtrados.length / semanas) * 10) / 10
  const comAtendente = new Set(filtrados.map((a) => a.autorId).filter(Boolean)).size
  const semAtendente = filtrados.filter((a) => !a.autorId).length

  const pag = lerPaginacao(p, 30)
  const { linhas, ...info } = paginar(filtrados, pag)
  const href = (chave: string) =>
    urlAtendimentos(f, { ordem: chave, dir: ordem === chave && f.dir === "desc" ? "asc" : "desc" })

  return (
    <>
      <p className="text-muted-foreground text-xs">
        Os apontamentos do prontuário com o tipo Atendimento ou Autoatendimento, de {formatarData(f.de)} a {formatarData(f.ate)}. Atendente é
        quem registrou o apontamento.
      </p>

      {!disponivel && (
        <Alert>
          <Info />
          <AlertDescription>O prontuário ainda não está ativado nesta instalação. Avise o suporte do Confluir.</AlertDescription>
        </Alert>
      )}

      <FormFiltros f={f} atendentes={atendentes} comBusca />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador rotulo="Atendimentos" valor={filtrados.length.toLocaleString("pt-BR")} nota="no período e nos filtros" />
        <Indicador rotulo="Filiados atendidos" valor={filiados.toLocaleString("pt-BR")} nota="pessoas diferentes" />
        <Indicador
          rotulo="Média por semana"
          valor={media.toLocaleString("pt-BR")}
          nota={`${(Math.round(semanas * 10) / 10).toLocaleString("pt-BR")} semanas no período`}
        />
        <Indicador
          rotulo="Atendentes"
          valor={String(comAtendente)}
          nota={semAtendente > 0 ? `${semAtendente.toLocaleString("pt-BR")} feito${semAtendente === 1 ? "" : "s"} pelo próprio filiado` : "com registro no período"}
        />
      </div>

      <Card>
        <CardContent>
          {linhas.length === 0 ? (
            <p className="text-muted-foreground flex items-center gap-2 py-8 text-sm">
              <NotebookPen className="size-4" />
              Nenhum atendimento com esses filtros.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <ColunaOrdenavel chave="data" rotulo="Data" ordem={ordem} dir={f.dir} href={href} />
                  <ColunaOrdenavel chave="filiado" rotulo="Filiado" ordem={ordem} dir={f.dir} href={href} />
                  <ColunaOrdenavel chave="tipo" rotulo="Tipo" ordem={ordem} dir={f.dir} href={href} className="hidden md:table-cell" />
                  <TableHead>O que foi feito</TableHead>
                  <ColunaOrdenavel chave="atendente" rotulo="Atendente" ordem={ordem} dir={f.dir} href={href} />
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhas.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">{formatarData(a.dia)}</TableCell>
                    <TableCell className="max-w-56 font-medium">
                      {a.filiadoId ? (
                        <Link href={`/painel/filiados/${a.filiadoId}`} className="block truncate underline-offset-4 hover:underline" title="Abrir o cadastro">
                          {a.filiadoNome ?? "(sem nome)"}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge variant="outline" className="text-muted-foreground">
                        {ROTULO_CATEGORIA[a.categoria]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-md">
                      <span className="block truncate" title={a.descricao ?? undefined}>
                        {a.descricao ?? "—"}
                      </span>
                    </TableCell>
                    <TableCell className={a.autor ? "" : "text-muted-foreground"}>
                      {a.autor ?? (a.autorId ? "(usuário sem nome)" : ROTULO_SEM_ATENDENTE)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <Paginacao {...info} porPagina={pag.porPagina} padrao={30} />
        </CardContent>
      </Card>
    </>
  )
}
