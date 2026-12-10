import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { cabeRecursoPlenaria, quemJulgaTexto, ROTULO_PEDIDO, ROTULO_PLENARIA, ROTULO_SITUACAO_CASO, ROTULO_TIPO_CASO } from "@/lib/congressos/poderes"
import { listarPapeis, obterCongresso } from "@/lib/db/congressos"
import { dadosDoParecer, regrasDePoderes } from "@/lib/db/congressos-poderes"
import { formatarDataHora } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

import { AcoesCaso, ComissaoEParecer, JulgarCaso, LeituraDoParecer, NovoCaso, RecursoNaPlenaria } from "../../poderes-componentes"

export const metadata: Metadata = { title: "Verificação de poderes — Confluir" }

const COR: Record<string, "success" | "outline" | "destructive" | "secondary"> = {
  aberto: "secondary",
  deferido: "success",
  indeferido: "destructive",
  retirado: "outline",
}

/**
 * Comissão de verificação de poderes: impugnações, recursos e pedidos de
 * exceção, com a decisão e o efeito; e o parecer lido antes da instalação.
 */
export default async function PoderesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ver?: string }> }) {
  const sessao = await requirePermissao("congressos_credenciamento", ["congressos_relatoria", "congressos_gestao"])
  const { id } = await params
  const { ver } = await searchParams
  const c = await obterCongresso(id)
  if (!c) notFound()
  const gestor = podeAcessar(sessao.permissoes, "congressos_gestao")
  const [d, papeis] = await Promise.all([dadosDoParecer(c), listarPapeis(c.id)])
  const regras = regrasDePoderes(c)
  const base = `/painel/representacao/congressos/${id}`
  const julga = quemJulgaTexto(regras.quemJulga)
  const filtro = ver === "todos" ? null : ver === "julgados" ? "julgados" : "pendentes"
  const casos = d.casos.filter((x) =>
    filtro === "pendentes" ? x.situacao === "aberto" || x.plenaria === "pendente" : filtro === "julgados" ? x.situacao !== "aberto" && x.plenaria !== "pendente" : true
  )
  const prazo = regras.prazo ? `até ${formatarDataHora(regras.prazo)}` : d.lidoEm ? "encerrado com a leitura do parecer" : "até a leitura do parecer na plenária"
  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, poderes: "Verificação de poderes" }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Verificação de poderes</h1>
          <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
            Impugnações de credenciais, recursos de quem ficou de fora e pedidos de exceção. Quem julga: {julga}
            {regras.recursoPlenaria ? ", com recurso à plenária" : ", sem recurso"}. No sistema, a decisão é registrada por quem tem a gestão do congresso. Prazo: {prazo}.
            {regras.impugnado === "suspende" ? " Enquanto a impugnação não é julgada, o voto fica suspenso." : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}/poderes/parecer`} target="_blank">
              Parecer (PDF)
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}?aba=dia`}>Dia do evento</Link>
          </Button>
        </div>
      </div>

      {regras.quemJulga === "nao_ha" ? (
        <p className="text-muted-foreground text-sm">
          Pela configuração, este congresso não tem impugnação nem recurso de credenciamento. Mude em Configuração → Quem pode participar, se o regimento prevê.
        </p>
      ) : (
        <NovoCaso congressoId={id} papeis={papeis.map((p) => ({ id: p.id, nome: p.nome }))} />
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Credenciados</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <div className="text-3xl font-semibold tabular-nums">{d.credenciados}</div>
            <div className="text-muted-foreground">
              {d.votam} com direito a voto agora · {d.confirmadosSemCredencial} confirmado(s) sem credencial · {d.trocas} troca(s) de titular
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Casos</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <div className="text-3xl font-semibold tabular-nums">
              {d.abertos}
              <span className="text-muted-foreground text-base font-normal"> pendente(s) de {d.casos.length}</span>
            </div>
            <div className="text-muted-foreground">
              {d.casos.filter((x) => x.situacao === "deferido").length} deferido(s) · {d.casos.filter((x) => x.situacao === "indeferido").length} indeferido(s)
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Parecer</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <div className="text-muted-foreground">{d.lidoEm ? `Lido na plenária em ${formatarDataHora(d.lidoEm)}${d.lidoPor ? ` (registro de ${d.lidoPor})` : ""}.` : "Ainda não foi lido na plenária."}</div>
            {gestor && <LeituraDoParecer congressoId={id} lido={!!d.lidoEm} />}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Casos</CardTitle>
          <CardDescription className="flex flex-wrap gap-3">
            {(["pendentes", "julgados", "todos"] as const).map((f) => (
              <Link key={f} href={`${base}/poderes${f === "pendentes" ? "" : `?ver=${f}`}`} className={(filtro ?? "todos") === f ? "text-foreground font-medium underline" : "underline-offset-2 hover:underline"}>
                {f === "pendentes" ? "Pendentes" : f === "julgados" ? "Julgados" : "Todos"}
              </Link>
            ))}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {!casos.length && <p className="text-muted-foreground text-sm">{filtro === "pendentes" ? "Nenhum caso aguardando." : "Nenhum caso."}</p>}
          {casos.map((x) => (
            <div key={x.id} className="grid gap-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  Caso {x.numero} · {ROTULO_TIPO_CASO[x.tipo]}
                </span>
                <Badge variant={COR[x.situacao]}>{ROTULO_SITUACAO_CASO[x.situacao]}</Badge>
                {x.plenaria && <Badge variant={x.plenaria === "pendente" ? "secondary" : "outline"}>{ROTULO_PLENARIA[x.plenaria]}</Badge>}
                {x.canal === "link" && <Badge variant="outline">Pelo link pessoal</Badge>}
              </div>
              <div className="text-sm">
                <span className="font-medium">{x.pessoa}</span>
                <span className="text-muted-foreground"> · {[x.papel, x.base].filter(Boolean).join(" · ")}</span>
              </div>
              <div className="text-sm">
                <span className="text-muted-foreground">Pede: </span>
                {ROTULO_PEDIDO[x.pedido]}
                {x.papelPedido ? ` (${x.papelPedido})` : ""}
                {x.autorNome ? <span className="text-muted-foreground"> · apresentado por {x.autorNome}</span> : null}
                <span className="text-muted-foreground"> · {formatarDataHora(x.createdAt)}</span>
              </div>
              <p className="text-sm whitespace-pre-wrap">{x.motivo}</p>
              {x.decisao && (
                <div className="bg-muted/50 rounded-md p-2 text-sm">
                  <span className="font-medium">Decisão{x.decididoPor ? ` (${x.decididoPor}, ${formatarDataHora(x.decididoEm!)})` : ""}: </span>
                  <span className="whitespace-pre-wrap">{x.decisao}</span>
                  {x.efeito && <div className="text-muted-foreground mt-1 text-xs">Efeito: {x.efeito.descricao}</div>}
                </div>
              )}
              {x.plenaria && x.plenaria !== "pendente" && (
                <div className="text-muted-foreground text-xs">
                  Plenária: {x.plenariaFavor} por manter, {x.plenariaContra} por reformar, {x.plenariaAbstencoes ?? 0} abstenção(ões)
                  {x.plenariaObs ? ` · ${x.plenariaObs}` : ""}
                </div>
              )}
              {gestor && x.situacao === "aberto" && <JulgarCaso congressoId={id} id={x.id} pedido={ROTULO_PEDIDO[x.pedido].toLowerCase()} />}
              {gestor && x.plenaria === "pendente" && <RecursoNaPlenaria congressoId={id} id={x.id} />}
              <AcoesCaso
                congressoId={id}
                id={x.id}
                aberto={x.situacao === "aberto"}
                julgado={(x.situacao === "deferido" || x.situacao === "indeferido") && (!x.plenaria || x.plenaria === "pendente")}
                cabeRecurso={cabeRecursoPlenaria(regras.recursoPlenaria, x)}
                gestor={gestor}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Credenciados por papel</CardTitle>
          </CardHeader>
          <CardContent>
            <TabelaParecer linhas={d.porPapel} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Credenciados por base</CardTitle>
          </CardHeader>
          <CardContent>
            <TabelaParecer linhas={d.porBase} />
          </CardContent>
        </Card>
      </div>

      {gestor && (
        <Card>
          <CardHeader>
            <CardTitle>Comissão e parecer</CardTitle>
            <CardDescription>Os números e os casos entram sozinhos no PDF; aqui vão os membros e a conclusão.</CardDescription>
          </CardHeader>
          <CardContent>
            <ComissaoEParecer congressoId={id} membros={d.comissao.join("\n")} parecer={d.parecer ?? ""} />
          </CardContent>
        </Card>
      )}
    </>
  )
}

function TabelaParecer({ linhas }: { linhas: { rotulo: string; presenciais: number; aDistancia: number; votam: number }[] }) {
  if (!linhas.length) return <p className="text-muted-foreground text-sm">Ninguém credenciado ainda.</p>
  const aDistancia = linhas.some((l) => l.aDistancia)
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead />
          <TableHead className="text-right">Presenciais</TableHead>
          {aDistancia && <TableHead className="text-right">A distância</TableHead>}
          <TableHead className="text-right">Votam</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {linhas.map((l) => (
          <TableRow key={l.rotulo}>
            <TableCell className="whitespace-normal">{l.rotulo}</TableCell>
            <TableCell className="text-right tabular-nums">{l.presenciais}</TableCell>
            {aDistancia && <TableCell className="text-right tabular-nums">{l.aDistancia}</TableCell>}
            <TableCell className="text-right tabular-nums">{l.votam}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
