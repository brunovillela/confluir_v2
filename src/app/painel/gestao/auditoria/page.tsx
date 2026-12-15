import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ScrollText } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Paginacao } from "@/components/paginacao"
import { AbasLink } from "@/components/pessoal/abas-link"
import { requirePermissao } from "@/lib/auth"
import {
  listarAuditoria,
  rotuloTabela,
  TABELAS_AUDITADAS,
  usuariosDoPainel,
  type LinhaAuditoria,
} from "@/lib/db/auditoria"
import { formatarDataHora } from "@/lib/formato"
import { lerPaginacao } from "@/lib/paginacao"

import { AuditoriaApi, AuditoriaExportacoes } from "./saidas"
import { SelectNativo } from "@/components/ui/select-nativo"
import { EstadoVazio } from "@/components/estado-vazio"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

export const metadata: Metadata = { title: "Auditoria — Confluir" }

const ROTULO_OPERACAO: Record<LinhaAuditoria["operacao"], string> = {
  INSERT: "Criação",
  UPDATE: "Alteração",
  DELETE: "Exclusão",
}

export default async function AuditoriaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  await requirePermissao("institucional_auditoria", ["gestao_sistema", "permissoes"])
  const params = await searchParams
  const aba = params.aba === "exportacoes" || params.aba === "api" ? params.aba : "alteracoes"
  if (aba !== "alteracoes") {
    return (
      <>
        <Cabecalho aba={aba} />
        {aba === "exportacoes" ? <AuditoriaExportacoes params={params} /> : <AuditoriaApi params={params} />}
      </>
    )
  }
  const filtros = {
    tabela: params.tabela || undefined,
    registro: params.registro || undefined,
    usuarioId: params.usuario || undefined,
    de: params.de || undefined,
    ate: params.ate || undefined,
  }
  const paginacao = lerPaginacao(params, 30)
  const [{ linhas, total, disponivel }, usuarios] = await Promise.all([
    listarAuditoria(filtros, paginacao.pagina, paginacao.porPagina),
    usuariosDoPainel(),
  ])
  const totalPaginas = Math.max(1, Math.ceil(total / paginacao.porPagina))

  return (
    <>
      <Cabecalho aba={aba} />

      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>
            {/* Falta rodar supabase/auditoria.sql. */}
            A trilha de auditoria ainda não está ativada nesta instalação. Avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="pt-6">
          <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="grid gap-1.5">
              <Label htmlFor="tabela">Tabela</Label>
              <SelectNativo id="tabela" name="tabela" defaultValue={filtros.tabela ?? ""}>
                <option value="">Todas</option>
                {TABELAS_AUDITADAS.map((t) => (
                  <option key={t.tabela} value={t.tabela}>
                    {t.rotulo}
                  </option>
                ))}
              </SelectNativo>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="usuario">Quem alterou</Label>
              <SelectNativo id="usuario" name="usuario" defaultValue={filtros.usuarioId ?? ""}>
                <option value="">Qualquer pessoa</option>
                {usuarios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nome}
                  </option>
                ))}
              </SelectNativo>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="registro">ID do registro</Label>
              <Input id="registro" name="registro" defaultValue={filtros.registro ?? ""} placeholder="uuid" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="de">De</Label>
              <Input id="de" name="de" type="date" defaultValue={filtros.de ?? ""} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ate">Até</Label>
              <Input id="ate" name="ate" type="date" defaultValue={filtros.ate ?? ""} />
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit">Filtrar</Button>
              <Button type="button" variant="ghost" asChild>
                <Link href="/painel/gestao/auditoria">Limpar</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          {linhas.length === 0 ? (
            <EstadoVazio>
              Nenhuma alteração registrada com esses filtros.
            </EstadoVazio>
          ) : (
            <ul className="divide-y">
              {linhas.map((l) => (
                <li key={l.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted-foreground tabular-nums">{formatarDataHora(l.momento)}</span>
                    <Badge variant={l.operacao === "DELETE" ? "destructive" : l.operacao === "INSERT" ? "success" : "secondary"}>
                      {ROTULO_OPERACAO[l.operacao]}
                    </Badge>
                    <span className="font-medium">{rotuloTabela(l.tabela)}</span>
                    <span className="text-muted-foreground">
                      por {l.usuarioNome ?? (l.papel === "service_role" ? "sistema (sem sessão)" : l.papel ?? "desconhecido")}
                    </span>
                    {l.registroId && (
                      <Link
                        href={`/painel/gestao/auditoria?tabela=${l.tabela}&registro=${l.registroId}`}
                        className="text-muted-foreground font-mono text-xs underline-offset-4 hover:underline"
                        title="Ver todo o histórico deste registro"
                      >
                        {l.registroId.slice(0, 8)}…
                      </Link>
                    )}
                  </div>
                  <Detalhe linha={l} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Paginacao
        total={total}
        pagina={paginacao.pagina}
        totalPaginas={totalPaginas}
        porPagina={paginacao.porPagina}
        padrao={30}
      />
    </>
  )
}

const DESCRICAO_ABA = {
  alteracoes: "Quem alterou o quê nas tabelas sensíveis: permissões, usuários, filiações, dados bancários, fornecedores, ordens e contratos.",
  exportacoes: "Quem levou dado pessoal para fora em arquivo (planilha, PDF, CNAB): quando, de onde, com qual recorte e quantas linhas.",
  api: "Cada chamada à API pública (/api/v1): qual chave, o que pediu, se foi aceita e quantas linhas levou.",
} as const

function Cabecalho({ aba }: { aba: keyof typeof DESCRICAO_ABA }) {
  const base = "/painel/gestao/auditoria"
  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/gestao">
            <ArrowLeft />
            Gestão
          </Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <ScrollText className="text-muted-foreground size-5" />
          <h1 className="text-2xl font-semibold tracking-tight">Auditoria</h1>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">{DESCRICAO_ABA[aba]}</p>
      </div>
      <AbasLink
        rotulo="Trilhas de auditoria"
        abas={[
          { href: base, rotulo: "Alterações", ativo: aba === "alteracoes" },
          { href: `${base}?aba=exportacoes`, rotulo: "Exportações", ativo: aba === "exportacoes" },
          { href: `${base}?aba=api`, rotulo: "API", ativo: aba === "api" },
        ]}
      />
    </>
  )
}

const CORTE = 160

/**
 * Um valor do antes × depois. Até 160 caracteres, inteiro; acima disso, o
 * começo e "ver tudo", que abre o texto inteiro — a mensagem ao associado
 * (até 600) e as opções da Área do associado passavam do corte e sumiam.
 * Objeto (opções em JSON) abre indentado, um campo por linha.
 */
function Valor({ v }: { v: unknown }) {
  if (v === null || v === undefined) return <>—</>
  const curto = typeof v === "object" ? JSON.stringify(v) : String(v)
  if (curto.length <= CORTE) return <>{curto}</>
  const inteiro = typeof v === "object" ? JSON.stringify(v, null, 2) : curto
  return (
    <>
      {curto.slice(0, CORTE)}…
      <details className="mt-1">
        <summary className="text-muted-foreground cursor-pointer text-xs">ver tudo</summary>
        <p className="mt-1 break-all whitespace-pre-wrap">{inteiro}</p>
      </details>
    </>
  )
}

/** O antes × depois dos campos alterados (ou o registro inteiro na criação/exclusão). */
function Detalhe({ linha }: { linha: LinhaAuditoria }) {
  const campos =
    linha.operacao === "UPDATE"
      ? linha.campos
      : Object.keys(linha.depois ?? linha.antes ?? {}).filter((k) => k !== "id" && k !== "emp_proprietaria_id")
  if (campos.length === 0) return null
  return (
    <details className="mt-1">
      <summary className="text-muted-foreground cursor-pointer text-xs">
        {linha.operacao === "UPDATE"
          ? `${campos.length} campo${campos.length === 1 ? "" : "s"}: ${campos.slice(0, 6).join(", ")}${campos.length > 6 ? "…" : ""}`
          : `${campos.length} campo${campos.length === 1 ? "" : "s"}`}
      </summary>
      <Table className="mt-2">
        <TableHeader>
          <TableRow>
            <TableHead>Campo</TableHead>
            <TableHead>Antes</TableHead>
            <TableHead>Depois</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {campos.map((c) => (
            <TableRow key={c}>
              <TableCell className="font-mono">{c}</TableCell>
              <TableCell className="whitespace-normal break-all">
                <Valor v={linha.antes?.[c]} />
              </TableCell>
              <TableCell className="whitespace-normal break-all">
                <Valor v={linha.depois?.[c]} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </details>
  )
}
