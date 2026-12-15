import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Check, CircleCheck, LogOut, MessageSquare, MessageSquareOff } from "lucide-react"

import { AvisoPrivacidade } from "@/components/aviso-privacidade"
import { Marca } from "@/components/marca"
import { AvisoDaUrl } from "@/components/portal/aviso-da-url"
import { CanaisDaEntidade } from "@/components/portal/canais-da-entidade"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { sairDoPortal } from "@/lib/actions/sessao"
import { ASSUNTOS_ATENDIMENTO } from "@/lib/atendimento-constantes"
import { getSessaoAcompanhamento, getSessaoPortal } from "@/lib/auth"
import { desistenciaRegistrada, oQueAcontece } from "@/lib/db/desistencia-coletiva"
import { comprovanteEnviadoDaUrl, fraseDoComprovante } from "@/lib/desistencia-coletiva-link"
import { nomeEntidade } from "@/lib/db/organizacao"
import { processosDaPessoa, type ProcessoDaPessoa } from "@/lib/db/portal-acompanhamento"
import {
  atendimentoDisponivel,
  atendimentoDoFiliado,
  meusAtendimentos,
  regrasDoAtendimento,
} from "@/lib/db/portal-atendimentos"
import { bloqueioDaParte, configDoPortal } from "@/lib/db/portal-partes"
import { canaisDoSindicato } from "@/lib/db/sindicato-portal"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { paradaNoPortal } from "@/lib/portal-partes-constantes"
import { cn } from "@/lib/utils"

import { desistirAction, novoPedidoAction, responderAction } from "./actions"
import { avisoAtendimentoParado, avisoErro, avisoOk } from "./avisos"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"

export const metadata: Metadata = { title: "Acompanhamento da filiação" }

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
  searchParams: Promise<{
    ok?: string | string[]
    erro?: string | string[]
    desistencia?: string | string[]
    email?: string | string[]
  }>
}) {
  const sessao = await getSessaoAcompanhamento()
  if (!sessao) {
    // Quem ficou Ativo entra no portal completo; os demais voltam à entrada.
    redirect((await getSessaoPortal()) ? "/portal/inicio" : "/portal")
  }
  const { filiado } = sessao
  const sp = await searchParams

  const [entidade, processos, canais, atendimentoOk, bloqueio, regras, meus, partes] = await Promise.all([
    nomeEntidade().catch(() => "a entidade"),
    processosDaPessoa(filiado.cpf),
    canaisDoSindicato().catch(() => null),
    atendimentoDisponivel().catch(() => false),
    bloqueioDaParte("atendimento", undefined, { ignorarPrimeiroAcesso: true }).catch(() => null),
    regrasDoAtendimento().catch(() => null),
    meusAtendimentos(filiado.cpf).catch(() => ({ lista: [], disponivel: false })),
    configDoPortal().catch(() => null),
  ])
  const podeAtendimento = atendimentoOk && !bloqueio && Boolean(regras?.assuntos.length)
  // A volta das ações traz só códigos (avisos.ts): texto que não é código
  // conhecido não aparece, e a pausa do Atendimento é a que a página calcula.
  const erro = avisoErro(sp.erro, bloqueio)
  const ok = avisoOk(sp.ok)
  // Desistência: o aviso verde só com o registro conferido no banco — data e
  // protocolo recalculados do item do lote, nunca lidos da URL (sem o item,
  // a confirmação sem os dois; ver desistenciaRegistrada). Um link com
  // ?desistencia= sem nada registrado não mostra nada.
  const pediuDesistencia = (Array.isArray(sp.desistencia) ? sp.desistencia[0] : sp.desistencia) === "1"
  const desistencia = pediuDesistencia
    ? await desistenciaRegistrada(
        processos.filter((p) => p.trilha === "desfiliacao").map((p) => p.filiacaoId)
      ).catch(() => null)
    : null
  // As conversas dos 5 pedidos mais recentes (os demais, só o título).
  const recentes = meus.lista.slice(0, 5)
  const conversas = await Promise.all(recentes.map((a) => atendimentoDoFiliado(a.id, filiado.cpf).catch(() => null)))
  // Sem o Atendimento, o aviso no alto do cartão diz por quê e o que muda
  // (decisão de 15/12/2026: as conversas seguem à vista, mas fica claro que
  // o atendimento não está habilitado). O recado é o do portal inteiro, se
  // é ele que está parado; senão, o do Atendimento.
  const parada = partes
    ? paradaNoPortal({ portal: partes.partes.portal.estado, parte: partes.partes.atendimento.estado })
    : null
  const situacaoParada = parada?.startsWith("portal") ? partes?.partes.portal : partes?.partes.atendimento
  const parado = podeAtendimento
    ? null
    : avisoAtendimentoParado({
        parada,
        temConversas: recentes.length > 0,
        recado: parada ? situacaoParada?.mensagem : null,
        volta: parada && situacaoParada?.retornoPrevisto ? formatarData(situacaoParada.retornoPrevisto) : null,
      })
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
            {/* sm dá 40 px no toque: min-h-11 completa os 44 (DESIGN.md, Botões). */}
            <Button type="submit" variant="ghost" size="sm" className="pointer-coarse:min-h-11">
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

        {/* AvisoDaUrl tira o parâmetro da barra: F5 e o voltar não repetem o aviso (A131). */}
        {erro && (
          <AvisoDaUrl parametros={["erro"]}>
            <Alert variant="destructive">
              <AlertDescription>{erro}</AlertDescription>
            </Alert>
          </AvisoDaUrl>
        )}
        {ok && (
          <AvisoDaUrl parametros={["ok"]}>
            <Alert variant="success">
              <CircleCheck />
              <AlertDescription>{ok}</AlertDescription>
            </Alert>
          </AvisoDaUrl>
        )}
        {desistencia && (
          <AvisoDaUrl parametros={["desistencia", "email"]}>
            <Alert variant="success">
              <CircleCheck />
              <AlertDescription>
                {desistencia.em && desistencia.protocolo
                  ? `Desistência registrada em ${formatarDataHora(desistencia.em)} — protocolo ${desistencia.protocolo}.`
                  : "Desistência registrada."}{" "}
                {/* Só afirma o e-mail com a marca da action (o envio saiu de
                    fato); sem ela, pede para anotar o protocolo. */}
                {fraseDoComprovante(
                  comprovanteEnviadoDaUrl(sp.email),
                  Boolean(desistencia.em && desistencia.protocolo)
                )}{" "}
                {oQueAcontece("link").join(" ")}
              </AlertDescription>
            </Alert>
          </AvisoDaUrl>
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
                        <Input
                          id={`confirmacao-${p.filiacaoId}`}
                          name="confirmacao"
                          autoComplete="off"
                          className={cn( "max-w-48")}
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
            {/* Sem o Atendimento (suspenso, desabilitado, portal em consulta ou
                fora do ar), nada de "escreva aqui" nem de e-mail: o aviso no
                alto do conteúdo diz que o atendimento não está habilitado. */}
            {podeAtendimento && (
              <CardDescription>
                Dúvida sobre o andamento, desconto que não parou, documento: escreva aqui. A resposta aparece nesta
                página e chega por e-mail.
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="grid gap-4">
            {/* Aviso fixo da página: role="note" (DESIGN.md, Retorno ao usuário). */}
            {parado && (
              <Alert variant="warning" role="note">
                <MessageSquareOff aria-hidden />
                <AlertTitle>{parado.titulo}</AlertTitle>
                <AlertDescription>{parado.texto}</AlertDescription>
              </Alert>
            )}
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
                              <Textarea name="texto" rows={2} required placeholder="Sua mensagem" />
                              <Button type="submit" size="sm" variant="outline" className="w-fit pointer-coarse:min-h-11">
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
                <SelectNativo name="assunto" required defaultValue="" aria-label="Assunto">
                  <option value="" disabled>
                    Assunto…
                  </option>
                  {ASSUNTOS_ATENDIMENTO.filter((a) => regras!.assuntos.includes(a.chave)).map((a) => (
                    <option key={a.chave} value={a.chave}>
                      {a.rotulo} — {a.descricao}
                    </option>
                  ))}
                </SelectNativo>
                <Input name="titulo" required minLength={5} maxLength={140} placeholder="Resumo do pedido" />
                <Textarea
                  name="texto"
                  required
                  minLength={10}
                  rows={4}

                  placeholder="Conte o que você precisa"
                />
                <Button type="submit" className="w-fit">
                  Enviar pedido
                </Button>
              </form>
            ) : (
              <div className="grid gap-2 text-sm">
                <p className="text-muted-foreground">Fale com a entidade pelos canais abaixo.</p>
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
