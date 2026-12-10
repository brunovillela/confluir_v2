import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { requireSessaoPainel } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { limitesJornada, listarAutorizacoes, quemPodeAutorizar, type AutorizacaoLista } from "@/lib/db/ponto-autorizacoes"
import { formatarData } from "@/lib/formato"
import { periodoAutorizacao, situacaoAutorizacao, textoMinutosHE, type SituacaoAutorizacao } from "@/lib/ponto-autorizacoes"

import { CancelarAutorizacaoForm, LimitesJornadaForm, NovaAutorizacaoForm } from "./forms"

export const metadata: Metadata = { title: "Horas extras autorizadas — Confluir" }

const FILTROS = [
  { chave: "atuais", rotulo: "Vigentes e próximas", inclui: ["vigente", "futura"] },
  { chave: "encerradas", rotulo: "Encerradas", inclui: ["encerrada"] },
  { chave: "canceladas", rotulo: "Canceladas", inclui: ["cancelada"] },
  { chave: "todas", rotulo: "Todas", inclui: ["vigente", "futura", "encerrada", "cancelada"] },
] as const

const BADGE: Record<SituacaoAutorizacao, { rotulo: string; classe: string }> = {
  vigente: { rotulo: "Vigente", classe: "border-success/40 bg-success/10 text-success-fg" },
  futura: { rotulo: "Próxima", classe: "" },
  encerrada: { rotulo: "Encerrada", classe: "text-muted-foreground" },
  cancelada: { rotulo: "Cancelada", classe: "text-muted-foreground line-through" },
}

/**
 * AUTORIZAÇÃO PRÉVIA DE HORA EXTRA (ondas da operação do ponto, Onda A —
 * 29/11/2026). A gestão do Pessoal vê e autoriza todos os funcionários; o
 * coordenador, a equipe do departamento dele.
 */
export default async function AutorizacoesHEPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string; nova?: string; criadas?: string; pessoa?: string }>
}) {
  const sessao = await requireSessaoPainel()
  const sp = await searchParams
  const permitido = await quemPodeAutorizar(sessao)
  const hoje = hojeSP()
  const ehGestao = permitido?.papel === "pessoal"
  const voltar = ehGestao ? { href: "/painel/pessoal/ponto", rotulo: "Controle de ponto" } : { href: "/painel?aba=coordenacao", rotulo: "Coordenação" }

  if (!permitido) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Horas extras autorizadas</h1>
        <Alert>
          <AlertDescription>
            A autorização prévia de hora extra é da gestão do Pessoal e do coordenador do departamento. As suas autorizações estão em{" "}
            <Link href="/painel/perfil/ponto#horas-extras-autorizadas" className="underline underline-offset-4">
              Meu perfil → Ponto
            </Link>
            .
          </AlertDescription>
        </Alert>
      </>
    )
  }

  const [limites, { disponivel, autorizacoes }] = await Promise.all([
    limitesJornada(),
    listarAutorizacoes(ehGestao ? {} : { funcionarioIds: permitido.pessoas.map((p) => p.usuarioId) }),
  ])
  const filtro = FILTROS.find((f) => f.chave === sp.ver) ?? FILTROS[0]
  const comSituacao = autorizacoes.map((a) => ({ ...a, situacao: situacaoAutorizacao(a, hoje) }))
  const visiveis = comSituacao.filter((a) => (filtro.inclui as readonly string[]).includes(a.situacao))
  const contagem = (s: SituacaoAutorizacao[]) => comSituacao.filter((a) => s.includes(a.situacao)).length

  // Um cartão por pedido (lote), com as pessoas dentro.
  const lotes = new Map<string, (AutorizacaoLista & { situacao: SituacaoAutorizacao })[]>()
  for (const a of visiveis) (lotes.get(a.loteId) ?? lotes.set(a.loteId, []).get(a.loteId)!).push(a)
  const tamanhoLote = new Map<string, number>()
  for (const a of comSituacao) if (!a.canceladaEm) tamanhoLote.set(a.loteId, (tamanhoLote.get(a.loteId) ?? 0) + 1)
  const pessoaInicial = sp.pessoa && permitido.pessoas.some((p) => p.usuarioId === sp.pessoa) ? sp.pessoa : undefined

  return (
    <>
      <RotuloTrilha valores={{ autorizacoes: "Horas extras autorizadas" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={voltar.href}>
            <ArrowLeft />
            {voltar.rotulo}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Horas extras autorizadas</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Autorize antes a hora extra de uma pessoa ou de um grupo, num dia ou período. A hora extra coberta não pede justificativa ao
          funcionário — salvo as condições inaceitáveis (intervalo e descanso abaixo do mínimo, mais horas que o limite do dia).
          {!ehGestao && " Você vê e autoriza a equipe dos departamentos que coordena."}
        </p>
      </div>

      {sp.criadas && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Hora extra autorizada para {sp.criadas} pessoa(s). Cada uma foi avisada.</AlertDescription>
        </Alert>
      )}
      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>A autorização de hora extra ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
        </Alert>
      )}

      {disponivel && (
        <GrupoColapsavel
          titulo="Nova autorização"
          descricao="Quem, em que dias, até quantas horas por dia e por quê."
          aberto={sp.nova === "1" || Boolean(pessoaInicial) || autorizacoes.length === 0}
        >
          <NovaAutorizacaoForm pessoas={permitido.pessoas} limites={limites} hoje={hoje} inicial={pessoaInicial} />
        </GrupoColapsavel>
      )}

      <nav className="flex flex-wrap gap-1 border-b text-sm" aria-label="Situação">
        {FILTROS.map((f) => (
          <Link
            key={f.chave}
            scroll={false}
            href={`/painel/pessoal/ponto/autorizacoes?ver=${f.chave}`}
            className={`-mb-px border-b-2 px-3 py-2 ${f.chave === filtro.chave ? "border-primary font-medium" : "text-muted-foreground hover:text-foreground border-transparent"}`}
          >
            {f.rotulo}
            <span className="text-muted-foreground ml-1.5 text-xs tabular-nums">{contagem([...f.inclui])}</span>
          </Link>
        ))}
      </nav>

      {lotes.size === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhuma autorização {filtro.chave === "atuais" ? "vigente ou próxima" : "nesta situação"}.</p>
      ) : (
        <div className="grid gap-3">
          {[...lotes.values()].map((lista) => {
            const a = lista[0]
            const b = BADGE[a.situacao]
            return (
              <div key={a.loteId} className="grid gap-2 rounded-lg border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{periodoAutorizacao(a)}</span>
                  <Badge variant="outline" className={b.classe}>
                    {b.rotulo}
                  </Badge>
                  <span className="text-muted-foreground text-sm">
                    até {textoMinutosHE(a.limiteDiarioMin ?? limites.heDiarioMin)} por dia
                    {a.dsrFeriado ? " · vale em domingo, folga e feriado" : ""}
                  </span>
                </div>
                <p className="text-sm">{a.motivo}</p>
                <p className="text-muted-foreground text-xs">
                  Autorizada por {a.autorizadoPorNome ?? "—"} ({a.papel === "coordenador" ? "coordenador" : "Pessoal"}) em {formatarData(a.criadaEm)}
                  {a.canceladaEm && ` · cancelada em ${formatarData(a.canceladaEm)}${a.motivoCancelamento ? `: ${a.motivoCancelamento}` : ""}`}
                </p>
                <ul className="grid gap-1 text-sm">
                  {lista.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-start justify-between gap-2 border-t pt-2">
                      <span>
                        {p.nome}
                        {p.situacao === "cancelada" && a.situacao !== "cancelada" && <span className="text-muted-foreground"> · cancelada</span>}
                      </span>
                      {(p.situacao === "vigente" || p.situacao === "futura") && (
                        <details className="text-sm">
                          <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">Cancelar</summary>
                          <div className="mt-2 w-72">
                            <CancelarAutorizacaoForm id={p.id} tamanhoLote={tamanhoLote.get(p.loteId) ?? 1} />
                          </div>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      )}

      {ehGestao && disponivel && (
        <GrupoColapsavel
          titulo="Limites da jornada"
          descricao="O que é inaceitável mesmo com hora extra autorizada: vale para toda a entidade."
        >
          <LimitesJornadaForm limites={limites} />
        </GrupoColapsavel>
      )}
    </>
  )
}
