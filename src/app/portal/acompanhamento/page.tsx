import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Check, CircleCheck, LogOut, MessageSquare } from "lucide-react"

import { AvisoPrivacidade } from "@/components/aviso-privacidade"
import { Marca } from "@/components/marca"
import { CanaisDaEntidade } from "@/components/portal/canais-da-entidade"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { sairDoPortal } from "@/lib/actions/sessao"
import { ASSUNTOS_ATENDIMENTO } from "@/lib/atendimento-constantes"
import { getSessaoAcompanhamento, getSessaoPortal } from "@/lib/auth"
import { oQueAcontece } from "@/lib/db/desistencia-coletiva"
import { nomeEntidade } from "@/lib/db/organizacao"
import { processosDaPessoa, type ProcessoDaPessoa } from "@/lib/db/portal-acompanhamento"
import {
  atendimentoDisponivel,
  atendimentoDoFiliado,
  meusAtendimentos,
  regrasDoAtendimento,
} from "@/lib/db/portal-atendimentos"
import { bloqueioDaParte } from "@/lib/db/portal-partes"
import { canaisDoSindicato } from "@/lib/db/sindicato-portal"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { cn } from "@/lib/utils"

import { desistirAction, novoPedidoAction, responderAction } from "./actions"

export const metadata: Metadata = { title: "Acompanhamento da filiação" }

const CAMPO =
  "border-input bg-background w-full rounded-md border px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"

const TITULO_TRILHA: Record<ProcessoDaPessoa["trilha"], string> = {
  filiacao: "Sua filiação",
  filiacao_coletiva: "Sua filiação coletiva",
  desfiliacao: "Sua desfiliação",
}

/**
 * Página de quem está EM PROCESSO (revisão da Filiação, item 24): filiação,
 * filiação coletiva ou desfiliação em andamento, sem cadastro Ativo. Antes, a
 * pessoa provava a identidade e ouvia "procure o sindicato" — o acompanhamento
 * prometido no manual e o próprio pedido de desfiliação ficavam invisíveis
 * para ela. Aqui: a etapa, o que falta e quem age, a desistência da coletiva
 * no prazo e o atendimento. O portal completo abre quando ficar Ativo.
 */
export default async function AcompanhamentoPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; erro?: string; desistencia?: string }>
}) {
  const sessao = await getSessaoAcompanhamento()
  if (!sessao) {
    // Quem ficou Ativo entra no portal completo; os demais voltam à entrada.
    redirect((await getSessaoPortal()) ? "/portal/inicio" : "/portal")
  }
  const { filiado } = sessao
  const sp = await searchParams

  const [entidade, processos, canais, atendimentoOk, bloqueio, regras, meus] = await Promise.all([
    nomeEntidade().catch(() => "a entidade"),
    processosDaPessoa(filiado.cpf),
    canaisDoSindicato().catch(() => null),
    atendimentoDisponivel().catch(() => false),
    bloqueioDaParte("atendimento", undefined, { ignorarPrimeiroAcesso: true }).catch(() => null),
    regrasDoAtendimento().catch(() => null),
    meusAtendimentos(filiado.cpf).catch(() => ({ lista: [], disponivel: false })),
  ])
  const podeAtendimento = atendimentoOk && !bloqueio && Boolean(regras?.assuntos.length)
  // As conversas dos 5 pedidos mais recentes (os demais, só o título).
  const recentes = meus.lista.slice(0, 5)
  const conversas = await Promise.all(recentes.map((a) => atendimentoDoFiliado(a.id, filiado.cpf).catch(() => null)))
  const primeiroNome = (filiado.nome_completo ?? "").trim().split(/\s+/)[0] ?? ""

  return (
    <main className="bg-muted/40 min-h-svh">
      <header className="bg-background border-b">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-3">
            <Marca variante="completa" />
            <span className="text-muted-foreground hidden text-sm sm:inline">{entidade}</span>
          </div>
          <form action={sairDoPortal}>
            <Button type="submit" variant="ghost" size="sm">
              <LogOut />
              Sair
            </Button>
          </form>
        </div>
      </header>

      <div className="mx-auto grid max-w-3xl gap-4 px-4 py-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {primeiroNome ? `Olá, ${primeiroNome[0]}${primeiroNome.slice(1).toLowerCase()}` : "Olá"}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Aqui você acompanha o andamento com {entidade} e fala com a entidade. O portal completo do associado
            abre quando a sua filiação estiver ativa.
          </p>
        </div>

        {sp.erro && (
          <Alert variant="destructive">
            <AlertDescription>{sp.erro}</AlertDescription>
          </Alert>
        )}
        {sp.ok && (
          <Alert variant="success">
            <CircleCheck />
            <AlertDescription>{sp.ok}</AlertDescription>
          </Alert>
        )}
        {sp.desistencia && (
          <Alert variant="success">
            <CircleCheck />
            <AlertDescription>
              Desistência registrada{sp.desistencia !== "registrada" ? ` — protocolo ${sp.desistencia}` : ""}. O
              comprovante foi enviado para o seu e-mail. {oQueAcontece("link").join(" ")}
            </AlertDescription>
          </Alert>
        )}

        {processos.map((p) => (
          <Card key={p.filiacaoId}>
            <CardHeader>
              <CardTitle className="text-base">{TITULO_TRILHA[p.trilha]}</CardTitle>
              <CardDescription>
                Etapa atual: <strong className="text-foreground">{p.etapas[p.indice]?.rotulo}</strong>
                {p.desde ? ` · desde ${formatarData(p.desde)}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <ol className="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(0,1fr))] sm:gap-0">
                {p.etapas.map((e, i) => (
                  <li key={e.nome} className="flex items-center gap-2 sm:flex-col sm:text-center">
                    <span
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                        i < p.indice && "bg-primary border-primary text-primary-foreground",
                        i === p.indice && "border-primary text-primary ring-primary/30 ring-4",
                        i > p.indice && "text-muted-foreground"
                      )}
                    >
                      {i < p.indice ? <Check className="size-4" /> : i + 1}
                    </span>
                    <span className={cn("text-sm", i === p.indice ? "font-medium" : "text-muted-foreground")}>
                      {e.rotulo}
                    </span>
                  </li>
                ))}
              </ol>
              <p className="text-sm">{p.explicacao}</p>

              {p.prazoDesistencia && (
                <p className="text-sm">
                  Prazo para desistir: <strong>até {formatarData(p.prazoDesistencia)}</strong>.
                </p>
              )}
              {p.podeDesistir && (
                <details className="rounded-md border p-3">
                  <summary className="cursor-pointer text-sm font-medium">Quero desistir da filiação coletiva</summary>
                  <div className="mt-3 grid gap-3 text-sm">
                    <p className="font-medium">O que acontece se você desistir</p>
                    <ul className="text-muted-foreground grid list-disc gap-1 pl-5">
                      {oQueAcontece("link").map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                    <form action={desistirAction} className="grid gap-2">
                      <input type="hidden" name="filiacao_id" value={p.filiacaoId} />
                      <label htmlFor={`confirmacao-${p.filiacaoId}`} className="text-sm">
                        Para confirmar, digite <strong>CONFIRMO</strong>:
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          id={`confirmacao-${p.filiacaoId}`}
                          name="confirmacao"
                          autoComplete="off"
                          className={cn(CAMPO, "max-w-48")}
                        />
                        <Button type="submit" variant="destructive">
                          Desistir da filiação
                        </Button>
                      </div>
                    </form>
                  </div>
                </details>
              )}
            </CardContent>
          </Card>
        ))}

        <Card id="atendimento">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="size-4" />
              Fale com a entidade
            </CardTitle>
            <CardDescription>
              Dúvida sobre o andamento, desconto que não parou, documento: escreva aqui. A resposta aparece nesta
              página e chega por e-mail.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {recentes.length > 0 && (
              <ul className="grid gap-3">
                {recentes.map((a, i) => {
                  const conversa = conversas[i]
                  return (
                    <li key={a.id} className="rounded-md border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{a.titulo}</span>
                        <Badge variant="outline">{a.assuntoRotulo}</Badge>
                        <Badge variant={a.situacao === "concluida" ? "secondary" : "outline"}>
                          {a.situacao === "concluida" ? "Concluído" : a.primeiraRespostaEm ? "Respondido" : "Aguardando a entidade"}
                        </Badge>
                      </div>
                      {conversa && (
                        <details className="mt-2" open={i === 0}>
                          <summary className="text-primary w-fit cursor-pointer text-xs">Ver a conversa</summary>
                          <ul className="mt-2 grid gap-2">
                            {conversa.mensagens
                              .filter((m) => m.tipo === "mensagem")
                              .map((m) => (
                                <li
                                  key={m.id}
                                  className={cn(
                                    "rounded-md px-3 py-2 text-sm",
                                    m.autor === "filiado" ? "bg-primary/10 ml-6" : "bg-muted mr-6"
                                  )}
                                >
                                  <p className="text-muted-foreground mb-1 text-xs">
                                    {m.autor === "filiado" ? "Você" : (m.autorNome ?? entidade)} ·{" "}
                                    {formatarDataHora(m.criadoEm)}
                                  </p>
                                  <p className="whitespace-pre-wrap">{m.texto}</p>
                                </li>
                              ))}
                          </ul>
                          {podeAtendimento && a.situacao !== "concluida" && (
                            <form action={responderAction} className="mt-2 grid gap-2">
                              <input type="hidden" name="id" value={a.id} />
                              <textarea name="texto" rows={2} required className={CAMPO} placeholder="Sua mensagem" />
                              <Button type="submit" size="sm" variant="outline" className="w-fit">
                                Enviar
                              </Button>
                            </form>
                          )}
                        </details>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}

            {podeAtendimento ? (
              <form action={novoPedidoAction} className="grid gap-3 rounded-md border p-3">
                <p className="text-sm font-medium">Novo pedido</p>
                <select name="assunto" required defaultValue="" className={CAMPO} aria-label="Assunto">
                  <option value="" disabled>
                    Assunto…
                  </option>
                  {ASSUNTOS_ATENDIMENTO.filter((a) => regras!.assuntos.includes(a.chave)).map((a) => (
                    <option key={a.chave} value={a.chave}>
                      {a.rotulo} — {a.descricao}
                    </option>
                  ))}
                </select>
                <input name="titulo" required minLength={5} maxLength={140} className={CAMPO} placeholder="Resumo do pedido" />
                <textarea
                  name="texto"
                  required
                  minLength={10}
                  rows={4}
                  className={CAMPO}
                  placeholder="Conte o que você precisa"
                />
                <Button type="submit" className="w-fit">
                  Enviar pedido
                </Button>
              </form>
            ) : (
              <div className="grid gap-2 text-sm">
                <p className="text-muted-foreground">
                  {bloqueio ?? "O atendimento pelo portal não está disponível agora."} Fale com a entidade pelos canais
                  abaixo.
                </p>
                <CanaisDaEntidade canais={canais} />
              </div>
            )}
          </CardContent>
        </Card>

        {podeAtendimento && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Outros contatos da entidade</CardTitle>
            </CardHeader>
            <CardContent>
              <CanaisDaEntidade canais={canais} />
            </CardContent>
          </Card>
        )}

        <AvisoPrivacidade className="mt-0" />
      </div>
    </main>
  )
}
