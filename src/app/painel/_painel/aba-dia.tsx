import Link from "next/link"
import { Award, Cake, CalendarDays, ClipboardList, ExternalLink, HandCoins, Newspaper, Plane, UserRoundX, Wallet } from "lucide-react"

import { AvatarPessoa } from "@/components/pessoa-nome"
import { Carrossel } from "@/components/painel/carrossel"
import { CartaoHud, ListaHud } from "@/components/painel/hud"
import { Badge } from "@/components/ui/badge"
import type { SessaoPainel } from "@/lib/auth"
import { totalComOutros } from "@/lib/caixa-lembretes"
import { contaDoUsuario } from "@/lib/db/caixa"
import { lembretesAbertos } from "@/lib/db/caixa-lembretes"
import { ultimoResumo } from "@/lib/db/comunicacao"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { resumoPainel, ultimasNoticias, type EventoDoDia } from "@/lib/db/painel"
import { minhasSolicitacoesDiaria, type SolicitacaoDiaria } from "@/lib/db/diarias"
import { buscarCondutorDoUsuario } from "@/lib/db/veiculos"
import { minhasViagens, type Viagem } from "@/lib/db/viagens"
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { ROTULO_SITUACAO_VIAGEM } from "@/lib/viagens-constantes"

import { MeusVeiculos } from "../meus-veiculos"
import { ResumoIAPainel } from "../resumo-ia-painel"

function horaSaoPaulo(iso: string | null): string {
  if (!iso) return ""
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(iso))
}

function HorarioEvento({ evento }: { evento: EventoDoDia }) {
  if (evento.dia_todo) return <>dia todo</>
  const inicio = horaSaoPaulo(evento.inicio)
  const termino = horaSaoPaulo(evento.termino)
  if (!inicio) return <>—</>
  // Termina em outro dia (assembleia de vários dias): mostra a data do fim.
  const diaFim = diaSaoPaulo(evento.termino)
  const outroDia = Boolean(diaFim) && diaFim !== diaSaoPaulo(evento.inicio)
  if (termino && outroDia) {
    return (
      <>
        {inicio} – {diaFim} {termino}
      </>
    )
  }
  return (
    <>
      {inicio}
      {termino && termino !== inicio && <>–{termino}</>}
    </>
  )
}

function diaSaoPaulo(iso: string | null): string {
  if (!iso) return ""
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(iso))
}

/**
 * MEU DIA — a aba de todo mundo, em duas colunas: à esquerda (1/3) o que é da
 * pessoa e do dia — caixa, veículos, agenda, tarefas, ausências, comemorações
 * e pedidos; à direita (2/3) o resumo do dia e as notícias em slides. Cartões
 * só aparecem com conteúdo. O tempo nas sedes fica no cabeçalho do painel e a
 * consulta de filiação, ao lado da caixa de entrada (page.tsx).
 */
export async function AbaDia({ sessao }: { sessao: SessaoPainel }) {
  const uid = sessao.usuario.id as string
  const veAgenda = podeAcessar(sessao.permissoes, "ferramentas_agendas")
  // A mesma régua da página da demanda: sem acesso, a linha fica sem link.
  const abreDemandas = podeAcessar(sessao.permissoes, "ferramentas_demandas", ["ferramentas_tarefas"])
  const [resumo, noticias, meuCaixa, org, resumoIA, condutor, viagens, diarias] = await Promise.all([
    resumoPainel(uid),
    ultimasNoticias(9),
    contaDoUsuario(uid)
      .catch(() => ({ disponivel: false, detalhe: null }))
      // Quem está com dinheiro (lembrete pessoal): só lê de quem tem caixa.
      .then(async (c) => ({
        ...c,
        comOutros: c.detalhe ? totalComOutros(await lembretesAbertos(uid).catch(() => [])) : 0,
      })),
    obterOrganizacao(),
    ultimoResumo().catch(() => null),
    buscarCondutorDoUsuario(uid).catch(() => null),
    minhasViagens(uid).catch(() => ({ disponivel: false, viagens: [] as Viagem[] })),
    minhasSolicitacoesDiaria(uid).catch(() => ({ disponivel: false, solicitacoes: [] as SolicitacaoDiaria[] })),
  ])
  const viagensAbertas = viagens.viagens.filter((v) => v.situacao === "solicitada" || v.situacao === "em_atendimento").slice(0, 4)
  const diariasAguardando = diarias.solicitacoes.filter((d) => d.situacao === "aguardando").slice(0, 4)
  const siteUrl = org?.siteUrl ?? null
  const contaCaixa = meuCaixa.detalhe?.conta ?? null
  const aportePendente = meuCaixa.detalhe?.extrato.some((m) => m.tipo === "aporte" && m.situacao === "pendente")

  return (
    <div className="grid items-start gap-4 lg:grid-cols-3">
      {/* Coluna lateral (1/3): a primeira dobra, cartão sob cartão. */}
      <div className="grid min-w-0 content-start gap-4 empty:hidden">
        {contaCaixa && (
          <Link href="/painel/perfil/caixa" className="hud-cartao block p-4">
            <p className="hud-rotulo flex items-center gap-1.5">
              <Wallet className="text-primary size-3.5" />
              Meu caixa — {contaCaixa.nome}
            </p>
            <p className="hud-numero hud-numero-destaque mt-2 text-3xl font-semibold">{formatarMoeda(contaCaixa.saldo)}</p>
            {meuCaixa.comOutros > 0 && (
              <p className="text-muted-foreground mt-1 text-xs">
                <span className="tabular-nums">{formatarMoeda(meuCaixa.comOutros)}</span> com outras pessoas
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {aportePendente && (
                <Badge variant="warning">
                  Aporte a confirmar
                </Badge>
              )}
              {contaCaixa.situacao === "prestacao_pendente" && (
                <Badge variant="info">
                  Prestação em análise
                </Badge>
              )}
            </div>
          </Link>
        )}

        <MeusVeiculos usuarioId={uid} condutor={condutor} />

        {veAgenda && resumo.agenda.length > 0 && (
          <CartaoHud titulo="Agenda do dia" icone={CalendarDays} href="/painel/ferramentas/agenda">
            <ListaHud vazio="">
              {resumo.agenda.map((e) => (
                <li key={e.id} className="py-2 text-sm first:pt-0 last:pb-0">
                  <Link href={`/painel/ferramentas/agenda/${e.id}`} className="group grid gap-0.5">
                    <span className="hud-numero text-primary text-xs">
                      <HorarioEvento evento={e} />
                    </span>
                    <span className="truncate font-medium group-hover:underline">{(e.atividade ?? "(sem título)").trim()}</span>
                    {(e.local || e.tipo) && (
                      <span className="text-muted-foreground truncate text-xs">{[e.local, e.tipo].filter(Boolean).join(" · ")}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ListaHud>
          </CartaoHud>
        )}

        {resumo.tarefas.length > 0 && (
          <CartaoHud
            titulo="Tarefas pendentes"
            descricao="Demandas em aberto"
            icone={ClipboardList}
            href={abreDemandas ? "/painel/ferramentas/demandas?situacao=abertas" : undefined}
          >
            <ListaHud vazio="">
              {resumo.tarefas.map((t) => {
                const linha = (
                  <>
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium group-hover:underline">{t.nome ?? "(sem título)"}</span>
                      <Badge variant="outline" className="text-muted-foreground shrink-0">
                        {t.situacao ?? "A fazer"}
                      </Badge>
                    </span>
                    <span className="text-muted-foreground truncate text-xs">
                      {[t.descricao, t.responsavel, t.prazo && `prazo ${formatarData(t.prazo)}`].filter(Boolean).join(" · ") || "—"}
                    </span>
                  </>
                )
                return (
                  <li key={t.id} className="py-2 text-sm first:pt-0 last:pb-0">
                    {abreDemandas ? (
                      <Link href={`/painel/ferramentas/demandas/${t.id}`} className="group grid gap-0.5">
                        {linha}
                      </Link>
                    ) : (
                      <div className="grid gap-0.5">{linha}</div>
                    )}
                  </li>
                )
              })}
            </ListaHud>
          </CartaoHud>
        )}

        {resumo.ausencias.length > 0 && (
          <CartaoHud titulo="Ausências de hoje" descricao="Ausentes e previsão de retorno" icone={UserRoundX}>
            <ListaHud vazio="">
              {resumo.ausencias.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <AvatarPessoa nome={a.nome} fotoUrl={a.fotoUrl} size="default" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{a.nome ?? "(sem nome)"}</span>
                      <span className="text-muted-foreground block truncate text-xs">{a.tipo}</span>
                    </span>
                  </span>
                  <span className="text-muted-foreground shrink-0 text-right text-xs">
                    {a.retorno ? <>volta em {formatarData(a.retorno)}</> : a.termino ? <>até {formatarData(a.termino)}</> : "sem retorno previsto"}
                  </span>
                </li>
              ))}
            </ListaHud>
          </CartaoHud>
        )}

        {(resumo.aniversariantes.length > 0 || resumo.aniversariosEmprego.length > 0) && (
          <CartaoHud titulo="Comemorações de hoje" descricao="Aniversários e tempo de casa" icone={Cake}>
            <ListaHud vazio="">
              {[
                ...resumo.aniversariantes.map((a) => (
                  <li key={`a-${a.id}`} className="flex items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <AvatarPessoa nome={a.nome} fotoUrl={a.fotoUrl} size="default" selo={<Cake />} />
                      <span className="truncate font-medium">{a.nome ?? "(sem nome)"}</span>
                    </span>
                    <Badge variant="outline" className="text-muted-foreground shrink-0">
                      {a.vinculo}
                    </Badge>
                  </li>
                )),
                ...resumo.aniversariosEmprego.map((a) => (
                  <li key={`e-${a.usuarioId}`} className="flex items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <AvatarPessoa nome={a.nome} fotoUrl={a.fotoUrl} size="default" selo={<Award />} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{a.nome ?? "(sem nome)"}</span>
                        {a.cargo && <span className="text-muted-foreground block truncate text-xs">{a.cargo}</span>}
                      </span>
                    </span>
                    <Badge variant="success" className="shrink-0">
                      {a.anos} ano{a.anos === 1 ? "" : "s"} de casa
                    </Badge>
                  </li>
                )),
              ]}
            </ListaHud>
          </CartaoHud>
        )}

        {(viagensAbertas.length > 0 || diariasAguardando.length > 0) && (
          <CartaoHud titulo="Meus pedidos" descricao="Viagens em andamento e diárias aguardando" icone={Plane} href="/painel/perfil/viagens">
            <ListaHud vazio="">
              {[
                ...viagensAbertas.map((v) => (
                  <li key={`v-${v.id}`} className="flex items-center justify-between gap-3 py-2 text-sm first:pt-0 last:pb-0">
                    <span className="flex min-w-0 items-center gap-2">
                      <Plane className="text-primary size-3.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{v.eventoTitulo ?? v.eventoExterno ?? v.motivo}</span>
                        <span className="text-muted-foreground block text-xs">{v.inicio ? formatarData(v.inicio) : "sem data"}</span>
                      </span>
                    </span>
                    <Badge variant="outline" className="shrink-0">
                      {ROTULO_SITUACAO_VIAGEM[v.situacao]}
                    </Badge>
                  </li>
                )),
                ...diariasAguardando.map((d) => (
                  <li key={`d-${d.id}`} className="flex items-center justify-between gap-3 py-2 text-sm first:pt-0 last:pb-0">
                    <span className="flex min-w-0 items-center gap-2">
                      <HandCoins className="text-primary size-3.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {d.tipoNome ?? "Diária"}
                          {d.quantidade ? ` × ${d.quantidade}` : ""}
                        </span>
                        <span className="text-muted-foreground block truncate text-xs">
                          {d.data_inicio ? formatarData(d.data_inicio) : ""}
                          {d.motivo ? ` · ${d.motivo}` : ""}
                        </span>
                      </span>
                    </span>
                    <span className="hud-numero shrink-0 text-xs">
                      {d.valor_total !== null ? formatarMoeda(d.valor_total + d.valorDespesas) : "—"}
                    </span>
                  </li>
                )),
              ]}
            </ListaHud>
          </CartaoHud>
        )}
      </div>

      {/* Coluna principal (2/3): resumo do dia e notícias. */}
      <CartaoHud
        titulo="Resumo do dia"
        descricao="Últimas notícias — clique na manchete para ler"
        icone={Newspaper}
        className="lg:col-span-2 lg:[div:empty+&]:col-span-3"
      >
        {resumoIA?.resumo && (
          <ResumoIAPainel
            titulo={resumoIA.titulo ?? "Resumo de notícias"}
            resumo={resumoIA.resumo}
            atualizado={formatarDataHora(resumoIA.created_at)}
          />
        )}
        {noticias.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Nenhuma notícia disponível agora
            {siteUrl ? (
              <>
                {" "}—{" "}
                <a href={siteUrl} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  abrir o site
                </a>
              </>
            ) : null}
            .
          </p>
        ) : (
          <Carrossel colunas={3} rotulo="Notícias">
            {noticias.map((n) => {
              const conteudo = (
                <span className="flex h-full flex-col justify-between gap-2">
                  <span className="font-medium text-balance">{n.titulo}</span>
                  <span className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
                    <span className="hud-numero">{n.data ?? ""}</span>
                    {n.url && !n.id && <ExternalLink className="size-3.5 shrink-0" />}
                  </span>
                </span>
              )
              const classe = "hud-cartao block h-full min-h-28 p-4 text-sm"
              return n.id ? (
                <Link key={n.id} href={`/painel/comunicacao/noticias/${n.id}`} className={classe}>
                  {conteudo}
                </Link>
              ) : (
                <a key={n.url} href={n.url ?? "#"} target="_blank" rel="noreferrer" className={classe}>
                  {conteudo}
                </a>
              )
            })}
          </Carrossel>
        )}
      </CartaoHud>
    </div>
  )
}
