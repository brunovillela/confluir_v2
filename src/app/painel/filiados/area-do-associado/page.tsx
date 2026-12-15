import { Fragment } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Ban, CheckCircle2, Info, PauseCircle, TriangleAlert } from "lucide-react"

import { temContatoDaEntidade } from "@/components/portal/canais-da-entidade"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { FalhaDeLeitura } from "@/components/falha-de-leitura"
import { requirePermissao } from "@/lib/auth"
import { ultimasAlteracoesDaTabela } from "@/lib/db/auditoria"
import { hojeSP, nomesDosUsuarios } from "@/lib/db/comum"
import { configDoPortal, type SituacaoParte } from "@/lib/db/portal-partes"
import { canaisDoSindicato, secoesSemOferta } from "@/lib/db/sindicato-portal"
import { leiturasDaPagina } from "@/lib/falhas-de-leitura"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { avisoIndisponivel } from "@/lib/mensagens-sistema"
import { moduloDaRota, podeAcessarModulo, type Permissoes } from "@/lib/permissoes"
import { resumoDaAlteracaoDaParte } from "@/lib/portal-partes-historico"
import {
  avisosSemCanal,
  CHAVES_PARTES,
  definicaoDaParte,
  estadosPermitidos,
  GRUPOS_PARTES,
  PARTES_PORTAL,
  ROTULO_ESTADO_PARTE,
  type ChaveParte,
  type DefinicaoParte,
  type EstadoParte,
} from "@/lib/portal-partes-constantes"
import { cn } from "@/lib/utils"

import { ConferirComoAssociado } from "./conferir-como-associado"
import { atendimentosEmAberto, cobrancasPixEmAberto, vagasOferecidasEmAberto, votacoesOnlineAbertas } from "./contexto"
import { FormularioParte, type RegraDoPortao, type ValorOpcao } from "./formulario-parte"
import { GuardaDeSaida } from "./guarda-alteracoes"
import { contagemDasPartes } from "./resumo"
import {
  comPortalAberto,
  descreverExigencias,
  exigenciasDoPrimeiroAcesso,
  juntarComE,
  oQueFalta,
  type ExigenciasDoPrimeiroAcesso,
  type ItemObrigatorio,
} from "@/app/portal/primeiro-acesso/regras"
import { temTermoLgpdAceitavel } from "@/lib/db/portal-primeiro-acesso"

export const metadata: Metadata = {
  title: "Área do associado — Confluir",
}

type ConfigDaParte = SituacaoParte & { opcoes: unknown }

const SELO: Record<EstadoParte, { variant: "success" | "warning" | "destructive"; Icone: typeof Ban }> = {
  habilitada: { variant: "success", Icone: CheckCircle2 },
  suspensa: { variant: "warning", Icone: PauseCircle },
  desabilitada: { variant: "destructive", Icone: Ban },
}

/** Contorno do cartão: quem não está habilitada salta à vista ao rolar. */
const ANEL: Record<EstadoParte, string> = {
  habilitada: "",
  suspensa: "ring-warning/60 dark:ring-warning/60",
  desabilitada: "ring-destructive/40 dark:ring-destructive/50",
}

/** AAAA-MM-DD de amanhã em São Paulo: o mínimo da volta automática. */
function amanhaSP(): string {
  const d = new Date(`${hojeSP()}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

function ancoraDoGrupo(grupo: string): string {
  return `grupo-${grupo
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, "-")}`
}

/** "Também se configura em": só os destinos que a pessoa pode abrir. */
function linksVisiveis(def: DefinicaoParte, permissoes: Permissoes) {
  return def.configuradoEm.filter((l) => {
    const modulo = moduloDaRota(l.href)
    return !modulo || podeAcessarModulo(permissoes, modulo)
  })
}

function SeloEstado({
  chave,
  cfg,
  fixa,
  exigencias,
}: {
  chave: ChaveParte
  cfg: ConfigDaParte
  fixa: boolean
  exigencias?: ExigenciasDoPrimeiroAcesso
}) {
  // Primeiro acesso: o estado é fixo, mas a opção `exigir` liga e desliga o
  // portão — o selo diz o que está valendo DE FATO (portal pausado não pede
  // nada; dado que Meu cadastro não deixa alterar não é pedido).
  if (chave === "primeiro_acesso") {
    const ex = exigencias
    if (!ex || ex.inativoPor === "desligado") return <Badge variant="secondary">Não exigido</Badge>
    if (!ex.ativo) {
      return (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge variant="secondary">Não exigido agora</Badge>
          <span className="text-muted-foreground text-xs">
            com o portal {ex.inativoPor === "portal_suspenso" ? "em modo de consulta" : "fora do ar"}
          </span>
        </span>
      )
    }
    // Ligado, mas sem termo publicado e sem dado aplicável: ninguém passa pelo portão.
    if (!ex.termo && ex.itens.length === 0) {
      return (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge variant="secondary">Não pede nada agora</Badge>
          <span className="text-muted-foreground text-xs">sem termo publicado e sem dado obrigatório que valha</span>
        </span>
      )
    }
    return (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant="warning">
          <TriangleAlert aria-hidden />
          Exigido
        </Badge>
        <span className="text-muted-foreground text-xs">vale hoje: {descreverExigencias(ex)}</span>
      </span>
    )
  }
  if (fixa) {
    return (
      <Badge variant="success">
        <CheckCircle2 aria-hidden />
        Sempre habilitada
      </Badge>
    )
  }
  const { variant, Icone } = SELO[cfg.estado]
  const voltou = cfg.estadoGravado !== cfg.estado && cfg.retornoPrevisto
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Badge variant={variant}>
        <Icone aria-hidden />
        {ROTULO_ESTADO_PARTE[cfg.estado]}
      </Badge>
      {voltou && (
        <span className="text-muted-foreground text-xs">
          estava {ROTULO_ESTADO_PARTE[cfg.estadoGravado].toLowerCase()};{" "}
          {chave === "portal" ? "voltou sozinho" : "voltou sozinha"} em{" "}
          {formatarData(cfg.retornoPrevisto).slice(0, 5)}
        </span>
      )}
      {cfg.estado !== "habilitada" && cfg.retornoPrevisto && (
        <span className="text-muted-foreground text-xs">volta em {formatarData(cfg.retornoPrevisto)}</span>
      )}
    </span>
  )
}

type AlteracaoNoCartao = { momento: string; quem: string | null; frases: readonly string[] }

/**
 * As últimas alterações da parte (decisão de 15/12/2026): quem tem Gestão da
 * filiação vê o que mudou, quando e por quem, sem depender da Auditoria.
 * Recolhido: a página já é longa, e o rodapé do formulário mostra a última.
 */
function UltimasAlteracoes({ alteracoes }: { alteracoes: readonly AlteracaoNoCartao[] }) {
  return (
    <details className="text-xs">
      <summary className="text-muted-foreground w-fit cursor-pointer">
        {alteracoes.length === 1 ? "Última alteração em detalhe" : `Últimas ${alteracoes.length} alterações`}
      </summary>
      <ol className="mt-2 grid gap-2">
        {alteracoes.map((a) => (
          <li key={a.momento + a.frases.join("|")} className="border-l-2 pl-3">
            <p className="text-muted-foreground">
              {formatarDataHora(a.momento)}
              {a.quem ? ` · ${a.quem}` : ""}
            </p>
            <ul className="grid gap-0.5">
              {a.frases.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </details>
  )
}

function CartaoParte({
  chave,
  cfg,
  links,
  exigencias,
  portalPausado,
  regraDoPortao,
  avisos,
  amanha,
  ultimaAlteracao,
  historico,
  alteracoes,
  disponivel,
  lida,
}: {
  chave: ChaveParte
  cfg: ConfigDaParte
  links: readonly { rotulo: string; href: string }[]
  /** Só no Primeiro acesso: o que vale de fato hoje. */
  exigencias?: ExigenciasDoPrimeiroAcesso
  /** Só no Primeiro acesso: o portal está em consulta ou fora do ar (nada é pedido). */
  portalPausado?: boolean
  /** Só no Primeiro acesso: Meu cadastro e o termo, para a confirmação de "pedir mais". */
  regraDoPortao?: RegraDoPortao
  /** O que está em uso agora e pesa na escolha do estado (um parágrafo cada). */
  avisos?: readonly string[]
  amanha: string
  ultimaAlteracao: string | null
  /** As alterações da parte na Auditoria: só para quem a abre e só com a parte já gravada. */
  historico: string | null
  /** As últimas alterações, já em frases (as mais recentes primeiro). null: a leitura falhou. */
  alteracoes: readonly AlteracaoNoCartao[] | null
  disponivel: boolean
  lida: boolean
}) {
  const def: DefinicaoParte = definicaoDaParte(chave)
  const fixa = estadosPermitidos(def).length === 1
  // Parte que não se desliga e não tem opção (Avisos, Ajuda): só informa.
  const temFormulario = !fixa || def.opcoes.length > 0

  return (
    // target: realça o cartão quando se chega pelo link da nota da gestão no portal (#parte-…).
    <Card id={`parte-${chave}`} className={cn("target:ring-primary scroll-mt-20 target:ring-2", ANEL[cfg.estado])}>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <CardTitle>{def.titulo}</CardTitle>
          <SeloEstado chave={chave} cfg={cfg} fixa={fixa} exigencias={exigencias} />
        </div>
        <CardDescription>{def.descricao}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {def.observacao && (
          <p className="text-muted-foreground flex items-start gap-2 text-xs">
            <Info aria-hidden className="mt-px size-3.5 shrink-0" />
            {def.observacao}
          </p>
        )}
        {avisos && avisos.length > 0 && (
          <Alert variant="warning">
            <TriangleAlert aria-hidden />
            <AlertDescription className="grid gap-1.5">
              {avisos.map((a) => (
                <p key={a}>{a}</p>
              ))}
            </AlertDescription>
          </Alert>
        )}
        {links.length > 0 && (
          <p className="text-muted-foreground text-xs">
            Também se configura em:{" "}
            {links.map((l, i) => (
              <Fragment key={l.href + l.rotulo}>
                {i > 0 && " · "}
                <Link href={l.href} className="text-foreground underline underline-offset-2">
                  {l.rotulo}
                </Link>
              </Fragment>
            ))}
          </p>
        )}
        {temFormulario ? (
          <FormularioParte
            chave={chave}
            inicial={{
              estado: cfg.estado,
              mensagem: cfg.mensagem,
              // Data já passada não volta ao campo: a parte já voltou sozinha.
              retornoPrevisto: cfg.estado === cfg.estadoGravado ? cfg.retornoPrevisto : null,
              opcoes: cfg.opcoes as Record<string, ValorOpcao>,
            }}
            amanha={amanha}
            ultimaAlteracao={ultimaAlteracao}
            historico={historico}
            versao={cfg.atualizadaEm ?? ""}
            portalPausado={portalPausado}
            regraDoPortao={regraDoPortao}
            disponivel={disponivel}
            lida={lida}
          />
        ) : (
          ultimaAlteracao && (
            <p className="text-muted-foreground text-xs">
              {ultimaAlteracao}
              {historico && lida && (
                <>
                  {" · "}
                  <Link href={historico} className="text-foreground underline underline-offset-2">
                    Ver histórico
                  </Link>
                </>
              )}
            </p>
          )
        )}
        {alteracoes && alteracoes.length > 0 && <UltimasAlteracoes alteracoes={alteracoes} />}
      </CardContent>
    </Card>
  )
}

export default async function AreaDoAssociadoPage() {
  const sessao = await requirePermissao("filiacao_gestao")

  // Os avisos de contexto são um extra: falha neles não derruba a página, mas
  // também não vira "nada em uso" — a leitura volta null, o cartão diz que não
  // deu para conferir e o quadro do topo lista o que não carregou.
  const leituras = leiturasDaPagina("área do associado")
  const [config, cobrancasAbertas, votacoesAbertas, vagas, atendimentosAbertos, temTermo, semOferta, trilha] =
    await Promise.all([
      configDoPortal(),
      leituras.ler("as cobranças Pix em aberto", cobrancasPixEmAberto(), null),
      leituras.ler("a votação online aberta", votacoesOnlineAbertas(), null),
      leituras.ler("as vagas oferecidas da lista de espera", vagasOferecidasEmAberto(), null),
      leituras.ler("as solicitações em aberto do Atendimento", atendimentosEmAberto(), null),
      temTermoLgpdAceitavel(),
      // Na dúvida, false (fica no menu): sem alarme falso de "Fora do menu".
      secoesSemOferta(),
      // Folga sobre as 5: gravação que só trocou quem gravou não vira linha.
      leituras.ler(
        "as últimas alterações das partes",
        ultimasAlteracoesDaTabela("portal_partes", { porRegistro: 8, ignorarSo: ["atualizada_por"] }),
        null
      ),
    ])
  const cfgDe = (c: ChaveParte) => config.partes[c] as ConfigDaParte
  // Quem gravou cada alteração: o cabeçalho da requisição e, sem ele
  // (gravação antiga), o atualizada_por que a própria linha trouxe.
  const autorDa = (a: { usuarioId: string | null; depois: Record<string, unknown> | null }): string | null =>
    a.usuarioId ?? (typeof a.depois?.atualizada_por === "string" ? a.depois.atualizada_por : null)
  const nomes = await nomesDosUsuarios(
    [
      ...CHAVES_PARTES.map((c) => cfgDe(c).atualizadaPor),
      ...[...(trilha?.values() ?? [])].flat().map(autorDa),
    ].filter((id): id is string => Boolean(id))
  ).catch(() => new Map<string, string>())

  // O que está em uso agora, cartão a cartão. O Portal inteiro junta os de
  // todas as partes que ele pausa ou tira do ar — é o cartão de maior efeito.
  const avisos: Partial<Record<ChaveParte, string[]>> = {}
  const avisar = (c: ChaveParte, texto: string) => (avisos[c] ??= []).push(texto)
  if (cobrancasAbertas === null) {
    avisar(
      "contribuicao",
      "Não foi possível conferir agora se há cobranças Pix em aberto. Recarregue a página antes de desabilitar: quem paga por Pix só vê o QR aqui."
    )
  } else if (cobrancasAbertas > 0) {
    const pix =
      cobrancasAbertas === 1
        ? "Há 1 cobrança Pix em aberto"
        : `Há ${cobrancasAbertas.toLocaleString("pt-BR")} cobranças Pix em aberto`
    avisar("contribuicao", `${pix}: desabilitar tira o QR do portal; prefira suspender.`)
    avisar("portal", `${pix}: fora do ar, quem paga por Pix fica sem o QR (em modo de consulta, o QR continua).`)
  }
  if (votacoesAbertas === null) {
    avisar(
      "votacao",
      "Não foi possível conferir agora se há votação online aberta. Recarregue a página antes de suspender ou desabilitar: com votação aberta, o voto pelo portal para (o link pessoal continua)."
    )
  } else if (votacoesAbertas > 0) {
    avisar("votacao", "Há votação online aberta: suspender bloqueia o voto pelo portal (o link pessoal continua).")
    avisar(
      "portal",
      "Há votação online aberta: em modo de consulta ou fora do ar, o voto pelo portal para; o link pessoal do e-mail e a urna continuam."
    )
  }
  // O Portal inteiro pausa as quatro: uma linha só com o que não deu para conferir.
  const naoConferidosDoPortal = [
    cobrancasAbertas === null && "as cobranças Pix em aberto",
    votacoesAbertas === null && "a votação online aberta",
    vagas === null && "as vagas oferecidas da lista de espera",
    atendimentosAbertos === null && "as solicitações em aberto do Atendimento",
  ].filter((t): t is string => typeof t === "string")
  if (naoConferidosDoPortal.length > 0) {
    avisar(
      "portal",
      `Não foi possível conferir agora ${juntarComE(naoConferidosDoPortal)}. Recarregue a página antes de pôr o portal em modo de consulta ou tirá-lo do ar.`
    )
  }
  // Primeiro acesso: o que vale de fato. O termo só é pedido se há termo LGPD
  // em vigor com texto; o que está marcado e não vale (o associado não teria
  // como cumprir) vira aviso, uma frase por motivo.
  const regra = exigenciasDoPrimeiroAcesso(config)
  const exigencias: ExigenciasDoPrimeiroAcesso = { ...regra, termo: regra.termo && temTermo }
  if (exigencias.ativo) {
    if (regra.termo && !temTermo) {
      avisar(
        "primeiro_acesso",
        "O aceite do termo está marcado, mas não há termo de LGPD em vigor com texto em Filiados › Termos legais: o aceite não é pedido."
      )
    }
    const porMotivo = new Map<string, ItemObrigatorio[]>()
    for (const d of exigencias.descartados) porMotivo.set(d.motivo, [...(porMotivo.get(d.motivo) ?? []), d.item])
    for (const [motivo, itens] of porMotivo) {
      const nomes = oQueFalta(itens)
      avisar(
        "primeiro_acesso",
        `${nomes.charAt(0).toUpperCase()}${nomes.slice(1)} ${itens.length === 1 ? "está marcado, mas não é exigido" : "estão marcados, mas não são exigidos"}: ${motivo}.`
      )
    }
  } else if (exigencias.inativoPor !== "desligado") {
    avisar(
      "primeiro_acesso",
      `Com o portal ${exigencias.inativoPor === "portal_suspenso" ? "em modo de consulta" : "fora do ar"}, nada é exigido agora: o primeiro acesso volta a valer quando o portal for habilitado.`
    )
  }
  // O outro lado, no cartão de Meu cadastro: liberar aqui um dado marcado
  // (ou habilitar a parte de novo) o torna obrigatório para a base inteira,
  // sem passar pelo cartão do Primeiro acesso. Pela régua com o portal aberto
  // (comPortalAberto, a mesma da confirmação do Primeiro acesso): com o
  // portal pausado, o aviso continua e diz que vale quando ele voltar — a
  // volta pode ser automática, sem ninguém passar por esta tela.
  const aoAbrir = exigenciasDoPrimeiroAcesso(comPortalAberto(config))
  const estadoDoPortal = cfgDe("portal").estado
  const pausa =
    estadoDoPortal === "habilitada" ? null : estadoDoPortal === "suspensa" ? "em modo de consulta" : "fora do ar"
  const quando = pausa ? `assim que o portal for habilitado (agora está ${pausa})` : "já no próximo acesso"
  if (aoAbrir.ativo && aoAbrir.descartados.length > 0) {
    if (cfgDe("cadastro").estado !== "habilitada") {
      // Suspenso, todo item marcado é descartado; ao voltar, só vale o que
      // Meu cadastro deixa alterar — a mesma régua, com ele e o portal habilitados.
      const aoVoltar = exigenciasDoPrimeiroAcesso(
        comPortalAberto({
          partes: { ...config.partes, cadastro: { ...config.partes.cadastro, estado: "habilitada" } },
        })
      ).itens
      if (aoVoltar.length > 0) {
        const deQuem = `de quem ainda não ${aoVoltar.length === 1 ? "o tiver" : "os tiver"}`
        avisar(
          "cadastro",
          pausa
            ? `Meu cadastro está suspenso, e o portal, ${pausa}: o Primeiro acesso não pede nada agora. Com os dois habilitados de novo (inclusive pela volta automática), ele passa a exigir ${oQueFalta(aoVoltar)} ${deQuem}, já no próximo acesso.`
            : `Enquanto Meu cadastro está suspenso, o Primeiro acesso ${aoAbrir.termo && temTermo ? "pede só o termo" : "não pede nenhum dado"}. Ao habilitá-lo de novo (inclusive pela volta automática), o Primeiro acesso passa a exigir ${oQueFalta(aoVoltar)} ${deQuem}, já no próximo acesso.`
        )
      }
    } else {
      const naoEditaveis = aoAbrir.descartados.map((d) => d.item).filter((i) => i !== "contato_emergencia")
      if (naoEditaveis.length > 0) {
        const nomes = oQueFalta(naoEditaveis)
        const um = naoEditaveis.length === 1
        avisar(
          "cadastro",
          `${nomes.charAt(0).toUpperCase()}${nomes.slice(1)} ${um ? "está marcado como obrigatório" : "estão marcados como obrigatórios"} no Primeiro acesso: se você deixar o associado ${um ? "alterá-lo" : "alterá-los"} aqui, ${um ? "passa a ser exigido" : "passam a ser exigidos"} de quem ainda não ${um ? "o tiver" : "os tiver"}, ${quando}.`
        )
      }
      if (aoAbrir.descartados.some((d) => d.item === "contato_emergencia")) {
        avisar(
          "cadastro",
          `Um contato de emergência está marcado como obrigatório no Primeiro acesso: se você ligar “Mostrar contatos de emergência”, ele passa a ser exigido de quem ainda não o tiver, ${quando}.`
        )
      }
    }
  }
  if (atendimentosAbertos === null) {
    avisar(
      "atendimento",
      "Não foi possível conferir agora se há solicitações em aberto. Recarregue a página antes de desabilitar: desabilitado, o Atendimento esconde as conversas do associado no portal (quem ainda está com a filiação ou a desfiliação em andamento continua vendo a conversa na página de acompanhamento) e as respostas da equipe não chegam a ele."
    )
  } else if (atendimentosAbertos > 0) {
    const abertas =
      atendimentosAbertos === 1
        ? "Há 1 solicitação em aberto"
        : `Há ${atendimentosAbertos.toLocaleString("pt-BR")} solicitações em aberto`
    avisar(
      "atendimento",
      `${abertas}: desabilitado, o Atendimento esconde as conversas do associado no portal (quem ainda está com a filiação ou a desfiliação em andamento continua vendo a conversa na página de acompanhamento) e as respostas da equipe não chegam a ele (nem por e-mail). Prefira suspender: a conversa fica para leitura e as respostas continuam avisando.`
    )
    // O Portal inteiro também para o Atendimento: fora do ar, a resposta fica
    // só no sino (sem e-mail); em consulta, o associado lê mas não escreve.
    avisar(
      "portal",
      `${abertas}: fora do ar, o associado não vê as respostas nem recebe e-mail; em modo de consulta, ele lê mas não responde nem reabre.`
    )
  }
  if (vagas === null) {
    avisar(
      "hospedagem",
      "Não foi possível conferir agora se há vagas da lista de espera oferecidas. Recarregue a página antes de suspender ou desabilitar: a vaga oferecida não se confirma e vence no prazo."
    )
  } else if (vagas.total > 0) {
    const ofertas =
      vagas.total === 1
        ? "Há 1 vaga da lista de espera oferecida, aguardando a confirmação do associado"
        : `Há ${vagas.total.toLocaleString("pt-BR")} vagas da lista de espera oferecidas, aguardando a confirmação dos associados`
    const vence = vagas.primeiraVence
      ? ` (${vagas.total === 1 ? "o prazo vence" : "o primeiro prazo vence"} em ${formatarDataHora(vagas.primeiraVence)})`
      : ""
    avisar(
      "hospedagem",
      `${ofertas}${vence}: suspensa ou desabilitada, a Hospedagem não deixa confirmar (nem pelo link do e-mail), e a vaga vence no prazo.`
    )
    avisar(
      "portal",
      `${ofertas}${vence}: em modo de consulta ou fora do ar, ela não se confirma (nem pelo link do e-mail) e vence no prazo.`
    )
  }
  // Convênios e Hospedagem saem do menu sozinhos por falta de oferta, mesmo
  // habilitados ou suspensos (a mesma regra da casca: secoesSemOferta; a
  // suspensa mostra a faixa só a quem abrir a página por um link).
  // Desabilitada, a parte já está fora do menu, e o aviso não acrescenta nada.
  const foraDoMenu: ChaveParte[] = []
  if (semOferta.convenios && cfgDe("convenios").estado !== "desabilitada") {
    foraDoMenu.push("convenios")
    avisar(
      "convenios",
      "Fora do menu agora: não há convênio vigente. O associado não vê Convênios no menu, no Início nem na barra do celular; a página continua abrindo pelos links e volta ao menu sozinha quando um convênio passar a valer."
    )
  }
  if (semOferta.hospedagem && cfgDe("hospedagem").estado !== "desabilitada") {
    foraDoMenu.push("hospedagem")
    avisar(
      "hospedagem",
      "Fora do menu agora: nenhum hotel aceita pedido. A Hospedagem volta ao menu sozinha quando um hotel com convênio vigente aceitar pedido; para mostrá-la mesmo assim, ligue “Manter no menu mesmo sem hotel com convênio vigente”."
    )
  }
  // O canal do associado com a entidade: a combinação que o deixa só com os
  // contatos da entidade. Avisa e não impede de salvar (avisosSemCanal).
  const estadosDoCanal = {
    portal: cfgDe("portal").estado,
    atendimento: cfgDe("atendimento").estado,
    sindicato: cfgDe("sindicato").estado,
    // Quem tem pendência só chega ao Atendimento depois do primeiro acesso.
    primeiroAcessoExigido: exigencias.ativo && (exigencias.termo || exigencias.itens.length > 0),
  }
  // Os contatos cadastrados só mudam o texto dos avisos: a leitura fica para
  // quando há aviso. "Sem contato" só com a leitura feita e completa.
  const contatosDaEntidade =
    Object.keys(avisosSemCanal(estadosDoCanal)).length > 0 ? await canaisDoSindicato().catch(() => null) : null
  const semCanal = avisosSemCanal({
    ...estadosDoCanal,
    semContatos: Boolean(
      contatosDaEntidade && !contatosDaEntidade.incompleto && !temContatoDaEntidade(contatosDaEntidade)
    ),
  })
  for (const [c, texto] of Object.entries(semCanal) as [ChaveParte, string][]) avisar(c, texto)

  const amanha = amanhaSP()
  const ultimaAlteracao = (c: ChaveParte): string | null => {
    const cfg = cfgDe(c)
    if (!cfg.atualizadaEm) return null
    const autor = cfg.atualizadaPor ? nomes.get(cfg.atualizadaPor) : undefined
    return `Última alteração: ${formatarDataHora(cfg.atualizadaEm)}${autor ? ` por ${autor}` : ""}.`
  }
  const alteracoes = (c: ChaveParte): AlteracaoNoCartao[] | null => {
    if (!trilha) return null
    const id = cfgDe(c).id
    if (!id) return []
    return (trilha.get(id) ?? [])
      .map((a) => {
        const autor = autorDa(a)
        return {
          momento: a.momento,
          quem: autor ? (nomes.get(autor) ?? null) : null,
          frases: resumoDaAlteracaoDaParte(c, a),
        }
      })
      .filter((a) => a.frases.length > 0)
      .slice(0, 5)
  }
  // "Ver histórico" só para quem já abre a Auditoria (a mesma regra dos links
  // de "Também se configura em"). As últimas 5, em frases (UltimasAlteracoes),
  // valem para toda a Gestão da filiação (decisão de 15/12/2026).
  const moduloAuditoria = moduloDaRota("/painel/gestao/auditoria")
  const veAuditoria = Boolean(moduloAuditoria && podeAcessarModulo(sessao.permissoes, moduloAuditoria))
  const historico = (c: ChaveParte): string | null => {
    const id = cfgDe(c).id
    return veAuditoria && id
      ? `/painel/gestao/auditoria?tabela=portal_partes&registro=${encodeURIComponent(id)}`
      : null
  }
  // O que a confirmação do Primeiro acesso precisa de fora do cartão.
  const regraDoPortao: RegraDoPortao = {
    cadastro: {
      estado: cfgDe("cadastro").estado,
      opcoes: {
        campos_editaveis: [...config.partes.cadastro.opcoes.campos_editaveis],
        contatos_emergencia: config.partes.cadastro.opcoes.contatos_emergencia,
      },
    },
    temTermo,
  }
  const cartao = (c: ChaveParte) => (
    <CartaoParte
      key={c}
      chave={c}
      cfg={cfgDe(c)}
      links={linksVisiveis(definicaoDaParte(c), sessao.permissoes)}
      exigencias={c === "primeiro_acesso" ? exigencias : undefined}
      portalPausado={c === "primeiro_acesso" ? geral !== "habilitada" : undefined}
      regraDoPortao={c === "primeiro_acesso" ? regraDoPortao : undefined}
      avisos={avisos[c]}
      amanha={amanha}
      ultimaAlteracao={ultimaAlteracao(c)}
      historico={historico(c)}
      alteracoes={alteracoes(c)}
      disponivel={config.disponivel}
      lida={config.lida}
    />
  )

  const geral = cfgDe("portal").estado
  const outras = CHAVES_PARTES.filter((c) => c !== "portal")
  const afetadas = outras.filter((c) => cfgDe(c).estado !== "habilitada")
  const contagem = contagemDasPartes({
    suspensas: afetadas.filter((c) => cfgDe(c).estado === "suspensa").length,
    desabilitadas: afetadas.filter((c) => cfgDe(c).estado === "desabilitada").length,
  })
  const grupos = GRUPOS_PARTES.map((grupo) => ({
    grupo,
    // O portal inteiro abre a página; o grupo "Geral" fica só com o Início.
    partes: PARTES_PORTAL.filter((p) => p.grupo === grupo && p.chave !== "portal").map((p) => p.chave),
  })).filter((g) => g.partes.length > 0)

  return (
    <>
      {/* Pergunta antes de sair por um link com cartão alterado e não salvo. */}
      <GuardaDeSaida />
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
          <Link href="/painel/filiados">
            <ArrowLeft />
            Filiados
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Área do associado</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Habilite, suspenda e configure cada parte do portal do associado. <strong>Suspensa</strong>: continua
          no menu com um aviso (Convênios e Hospedagem sem oferta saem dele sozinhos) e nada é enviado por ela. <strong>Desabilitada</strong>: sai do menu e do Início,
          e a página diz que não está disponível. Sem mudança aqui, tudo funciona como sempre funcionou, exceto o{" "}
          <Link href="#parte-primeiro_acesso" className="text-foreground underline underline-offset-2">
            <strong>Primeiro acesso</strong>
          </Link>
          , que já começa exigido (veja o cartão), e a opção Cadastrar conta bancária, de{" "}
          <Link href="#parte-cadastro" className="text-foreground underline underline-offset-2">
            <strong>Meu cadastro</strong>
          </Link>
          , que já começa ligada.
        </p>
      </div>

      {/* Falta a tabela portal_partes nesta instalação (esquemaAusente na
          leitura). A tela não cita banco nem tabela: é o mesmo texto que o
          salvarParte devolve. */}
      {!config.disponivel && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden />
          <AlertTitle>{avisoIndisponivel("A Área do associado")}</AlertTitle>
          <AlertDescription>
            Enquanto isso, todas as partes seguem habilitadas, com as opções padrão, e nada pode ser salvo aqui.
          </AlertDescription>
        </Alert>
      )}

      {/* A leitura falhou (a tabela existe): os cartões mostram o padrão, e
          salvar gravaria por cima do que está guardado — o Salvar fica desligado. */}
      {config.disponivel && !config.lida && (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden />
          <AlertTitle>Não foi possível ler a configuração da Área do associado</AlertTitle>
          <AlertDescription>
            Os cartões abaixo mostram o padrão, não o que está gravado. Recarregue a página antes de salvar.
          </AlertDescription>
        </Alert>
      )}

      {/* O que está em uso e não deu para conferir (cada cartão também diz). */}
      <FalhaDeLeitura falhas={leituras.falhas} />

      {/* O resumo e a conferência no topo: dá para ver o que está pausado antes de mexer no interruptor geral. */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Situação das partes</CardTitle>
            <CardDescription>
              {/* Leitura que falhou mostra o padrão: "todas habilitadas" seria um palpite. */}
              {config.disponivel && !config.lida
                ? "Não foi possível ler o estado das partes."
                : contagem
                  ? `${contagem}.`
                  : "Todas as partes estão habilitadas."}
              {geral !== "habilitada" &&
                ` Com o portal ${geral === "suspensa" ? "em modo de consulta" : "fora do ar"}, isso vale por cima de cada parte.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {afetadas.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {afetadas.map((c) => (
                  <Badge key={c} asChild variant={SELO[cfgDe(c).estado].variant}>
                    <Link href={`#parte-${c}`}>
                      {definicaoDaParte(c).titulo}
                      <span className="sr-only">: {ROTULO_ESTADO_PARTE[cfgDe(c).estado].toLowerCase()}</span>
                    </Link>
                  </Badge>
                ))}
              </div>
            )}
            {/* Não desabilitadas, mas fora do menu do associado (secoesSemOferta). */}
            {foraDoMenu.length > 0 && (
              <p className="text-muted-foreground text-xs">
                Fora do menu agora, por falta de oferta:{" "}
                {CHAVES_PARTES.filter((c) => foraDoMenu.includes(c)).map((c, i) => (
                  <Fragment key={c}>
                    {i > 0 && " · "}
                    <Link href={`#parte-${c}`} className="text-foreground underline underline-offset-2">
                      {definicaoDaParte(c).titulo}
                    </Link>
                  </Fragment>
                ))}
              </p>
            )}
            <nav aria-label="Grupos de partes" className="text-muted-foreground text-xs">
              Ir para:{" "}
              {grupos.map((g, i) => (
                <Fragment key={g.grupo}>
                  {i > 0 && " · "}
                  <a href={`#${ancoraDoGrupo(g.grupo)}`} className="text-foreground underline underline-offset-2">
                    {g.grupo}
                  </a>
                </Fragment>
              ))}
            </nav>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Conferir como o associado vê</CardTitle>
            <CardDescription>
              Abre o portal de um filiado só para leitura: as partes suspensas e desabilitadas aparecem como para
              ele, com uma nota visível só para a gestão.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ConferirComoAssociado />
          </CardContent>
        </Card>
      </div>

      {cartao("portal")}

      {grupos.map((g) => (
        <section
          key={g.grupo}
          id={ancoraDoGrupo(g.grupo)}
          aria-labelledby={`${ancoraDoGrupo(g.grupo)}-titulo`}
          className="grid scroll-mt-20 gap-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-b pb-2">
            <h2 id={`${ancoraDoGrupo(g.grupo)}-titulo`} className="text-lg font-semibold tracking-tight">
              {g.grupo}
            </h2>
            <span className="text-muted-foreground text-xs">
              {g.grupo === "Geral" ? "Topo do menu do portal" : "Grupo do menu do portal"}
            </span>
          </div>
          {g.partes.map(cartao)}
        </section>
      ))}
    </>
  )
}
