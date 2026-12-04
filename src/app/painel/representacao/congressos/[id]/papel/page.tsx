import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { FileText } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { assinaListaEmPapel, ordemDaLista } from "@/lib/congressos/papel"
import { obterCongresso } from "@/lib/db/congressos"
import { dadosDoDia, presencasDaSessao } from "@/lib/db/congressos-dia"
import { alvosDoPapel, faltasDoPapelDo, listarAnexos, lotesDaSessao, type Anexo } from "@/lib/db/congressos-papel"
import { formatarDataHora, paraCampoDataHora } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"

import { DesfazerLote, FolhasEmPapel, LancarListaDePapel, type AnexoTela } from "../../papel-componentes"

export const metadata: Metadata = { title: "Folhas em papel — Confluir" }

const ROTULO_METODO: Record<string, string> = { porta: "porta", chamada: "chamada", estacao: "estação", virtual: "a distância", papel: "papel", codigo_sala: "código da sala" }

function paraTela(a: Anexo): AnexoTela {
  return {
    id: a.id,
    descricao: a.descricao,
    nomeArquivo: a.nomeArquivo,
    quando: formatarDataHora(a.createdAt),
    enviadoPor: a.enviadoPor,
    mocaoVersao: a.mocaoVersao,
    retirado: a.retiradoEm ? `${formatarDataHora(a.retiradoEm)}${a.retiradoPor ? ` por ${a.retiradoPor}` : ""} — ${a.motivoRetirada ?? ""}` : null,
  }
}

/**
 * Papel como reserva (Fase 12): a lista de presença em papel lançada de uma
 * vez, as folhas anexadas como prova (lista, folha de moção, boletim de urna)
 * e o que foi lançado do papel sem a folha.
 */
export default async function PapelPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sessao?: string }> }) {
  const sessao = await requirePermissao("congressos_credenciamento", ["congressos_relatoria", "congressos_gestao"])
  const presencaOk = podeAcessar(sessao.permissoes, "congressos_credenciamento", ["congressos_gestao"])
  const relatoriaOk = podeAcessar(sessao.permissoes, "congressos_relatoria", ["congressos_gestao"])
  const { id } = await params
  const { sessao: sessaoId } = await searchParams
  const c = await obterCongresso(id)
  if (!c) notFound()
  const base = `/painel/representacao/congressos/${id}`
  const [d, anexos, faltas, alvos] = await Promise.all([dadosDoDia(id), listarAnexos(c), faltasDoPapelDo(c), relatoriaOk ? alvosDoPapel(c) : Promise.resolve(null)])
  const sessoes = [...d.sessoes].sort((a, b) => (a.inicio ?? "").localeCompare(b.inicio ?? ""))
  const s = presencaOk ? (sessoes.find((x) => x.id === sessaoId) ?? null) : null
  const [presencas, lotes] = s ? await Promise.all([presencasDaSessao(c, s.id), lotesDaSessao(c, s.id)]) : [null, []]
  const anexosDe = (tipo: Anexo["tipo"], alvo: string) => anexos.filter((a) => a.tipo === tipo && a.alvoId === alvo)
  const listasDaSessao = s ? anexosDe("presenca", s.id) : []
  const grupos = s
    ? ordemDaLista(
        d.participantes
          .filter(assinaListaEmPapel)
          .map((p) => {
            const pr = presencas?.get(p.id)
            return {
              id: p.id,
              nome: p.nomeSocial ?? p.nome,
              base: p.unidadeId ? (d.unidades.find((u) => u.id === p.unidadeId)?.nome ?? null) : null,
              papel: p.papelId ? (d.papelPorId.get(p.papelId)?.nome ?? null) : null,
              presente: pr ? (ROTULO_METODO[pr.metodo] ?? pr.metodo) : null,
            }
          })
      ).map((g) => ({ base: g.base, linhas: g.linhas.map(({ id: pid, n, nome, papel, presente }) => ({ id: pid, n, nome, papel, presente })) }))
    : []
  const faltasVisiveis = faltas.filter((f) => (f.tipo === "presenca" ? presencaOk : relatoriaOk))
  const linkFalta = (tipo: string, alvoId: string) => (tipo === "presenca" ? `?sessao=${alvoId}` : tipo === "mocao" ? `${base}/mocoes/${alvoId}` : `#urna-${alvoId}`)

  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, papel: "Folhas em papel" }} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Folhas em papel</h1>
        <p className="text-muted-foreground mt-1 max-w-3xl text-xs">
          O papel continua valendo e o evento nunca para por falta de sistema: a lista de presença, a folha de assinaturas da moção e o boletim da urna são
          lançados depois, e a foto ou o PDF da folha fica guardado como prova. As folhas só aparecem para quem opera aquela parte — nunca no link pessoal
          nem em página pública.
        </p>
      </div>

      {faltasVisiveis.length > 0 && (
        <Alert>
          <AlertDescription>
            <div className="mb-1 font-medium">Lançado do papel sem a folha anexada</div>
            <ul className="grid gap-0.5">
              {faltasVisiveis.map((f) => (
                <li key={`${f.tipo}-${f.alvoId}`}>
                  <Link href={linkFalta(f.tipo, f.alvoId)} className="underline underline-offset-2">
                    {f.texto}
                  </Link>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {presencaOk && (
        <Card>
          <CardHeader>
            <CardTitle>Lista de presença em papel</CardTitle>
            <CardDescription>
              Imprima a lista da sessão, colha as assinaturas e, depois, marque aqui quem assinou — na mesma ordem da folha (por base e nome). Confira pelo nome: quem foi credenciado depois da impressão entra na tela e muda a numeração. Quem foi credenciado para participar a distância não entra na folha. Cada presença passa
              pelas regras da porta e fica com o meio &quot;papel&quot;; se marcar errado, desfaça o lote.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="flex flex-wrap gap-2">
              {sessoes.length === 0 && <span className="text-muted-foreground text-sm">O programa ainda não tem sessões.</span>}
              {sessoes.map((x) => (
                <Button key={x.id} asChild size="sm" variant={s?.id === x.id ? "default" : "outline"}>
                  <Link href={`?sessao=${x.id}`}>
                    {x.titulo}
                    {x.inicio ? ` · ${formatarDataHora(x.inicio)}` : ""}
                    {anexosDe("presenca", x.id).some((a) => !a.retiradoEm) ? " · com folha" : ""}
                  </Link>
                </Button>
              ))}
            </div>
            {s && (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <a href={`${base}/contingencia?sessao=${s.id}`} target="_blank" rel="noopener noreferrer">
                      <FileText />
                      Lista da sessão para imprimir (PDF)
                    </a>
                  </Button>
                </div>
                <div className="grid gap-2">
                  <h3 className="text-sm font-semibold">1. Folha da lista</h3>
                  <FolhasEmPapel congressoId={id} tipo="presenca" alvoId={s.id} anexos={listasDaSessao.map(paraTela)} podeAnexar />
                </div>
                <div className="grid gap-2">
                  <h3 className="text-sm font-semibold">2. Quem assinou</h3>
                  <LancarListaDePapel
                    key={`${s.id}-${listasDaSessao.length}`}
                    congressoId={id}
                    sessaoId={s.id}
                    grupos={grupos}
                    entradaPadrao={paraCampoDataHora(s.inicio)}
                    listas={listasDaSessao.filter((a) => !a.retiradoEm).map((a) => ({ id: a.id, rotulo: a.descricao || a.nomeArquivo || formatarDataHora(a.createdAt) }))}
                  />
                </div>
                {lotes.length > 0 && (
                  <div className="grid gap-2">
                    <h3 className="text-sm font-semibold">Lotes lançados</h3>
                    <ul className="grid gap-1 text-sm">
                      {lotes.map((l) => (
                        <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
                          <span>
                            {formatarDataHora(l.createdAt)}
                            {l.lancadoPor ? ` · ${l.lancadoPor}` : ""} · entrada {formatarDataHora(l.entradaEm)} · {l.lancadas} lançada(s)
                            {l.jaPresentes ? ` · ${l.jaPresentes} já estava(m)` : ""}
                            {l.recusadas ? ` · ${l.recusadas} recusada(s)` : ""}
                            {!l.anexoId && " · sem folha"}
                          </span>
                          {l.desfeitoEm ? (
                            <Badge variant="secondary">
                              Desfeito em {formatarDataHora(l.desfeitoEm)}
                              {l.desfeitoPor ? ` por ${l.desfeitoPor}` : ""}
                            </Badge>
                          ) : (
                            l.lancadas > 0 && <DesfazerLote congressoId={id} loteId={l.id} lancadas={l.lancadas} />
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {alvos && (
        <Card>
          <CardHeader>
            <CardTitle>Folhas de assinaturas das moções</CardTitle>
            <CardDescription>
              A folha em branco de cada moção sai na página dela, com o código, a versão e o resumo do texto; a folha preenchida é anexada lá também.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {alvos.mocoes.length === 0 ? (
              <p className="text-muted-foreground text-sm">Nenhuma moção.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {alvos.mocoes.map((m) => {
                  const folhas = anexosDe("mocao", m.id).filter((a) => !a.retiradoEm)
                  const daVersao = folhas.filter((a) => a.mocaoVersao === m.versao).length
                  return (
                    <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
                      <Link href={`${base}/mocoes/${m.id}`} className="font-medium underline-offset-2 hover:underline">
                        Moção {m.numero} — {m.titulo}
                      </Link>
                      <span className="text-muted-foreground text-xs">
                        {m.assinaturasPapel} assinatura(s) em papel na versão {m.versao} · {daVersao} folha(s) desta versão
                        {folhas.length > daVersao ? ` · ${folhas.length - daVersao} de versão anterior` : ""}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {alvos && alvos.urnas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Boletins das urnas</CardTitle>
            <CardDescription>A foto do boletim ou da ata de cada urna, assinada pela mesa e pelos fiscais, guardada junto da apuração.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {alvos.urnas.map((u) => (
              <div key={u.id} id={`urna-${u.id}`} className="grid gap-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Link href={`${base}/eleicoes/${u.eleicaoId}`} className="font-semibold underline-offset-2 hover:underline">
                    {u.eleicao} · {u.nome}
                  </Link>
                  <Badge variant={u.apurada ? "success" : "secondary"}>{u.apurada ? "Apurada" : "Não apurada"}</Badge>
                </div>
                <FolhasEmPapel congressoId={id} tipo="urna" alvoId={u.id} anexos={anexosDe("urna", u.id).map(paraTela)} podeAnexar />
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </>
  )
}
