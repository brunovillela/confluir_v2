/**
 * Assembleias — constantes compartilhadas entre server e client.
 *
 * Hierarquia (confirmada com o usuário em 2026-07-19):
 * campanha (tema, fontes pagadoras) → rodada (período) → assembleias.
 * Perguntas e lista de aptos pertencem à RODADA — as assembleias "usam"
 * as perguntas da sua rodada.
 */

import { formatarData, formatarDataHora } from "@/lib/formato"

/**
 * Modalidade da assembleia — não é coluna: deriva das flags legadas
 * `online` e `urnas_de_votacao` de `voto_assembleias`. As quatro modalidades
 * (regra do usuário, 2026-08-29):
 * - online   — área do filiado / ambiente público (voto em `voto_online`);
 * - urna     — presencial com urnas (físicas ou digitais) no local;
 * - hibrida  — online E presencial com urnas ao mesmo tempo;
 * - reuniao  — reunião de trabalhadores na base (resultado agregado em
 *   `voto_votacao_respostas`).
 * online e urna/híbrida gravam voto individual em `voto_online` (secreto).
 */
export const MODALIDADES = ["online", "urna", "hibrida", "reuniao"] as const

export type Modalidade = (typeof MODALIDADES)[number]

export const ROTULOS_MODALIDADE: Record<Modalidade, string> = {
  online: "Online",
  urna: "Presencial com urnas",
  hibrida: "Híbrida (online + urnas)",
  reuniao: "Reunião de trabalhadores",
}

export function derivarModalidade(a: {
  online?: unknown
  urnas_de_votacao?: unknown
}): Modalidade {
  const temOnline = a.online === true
  const temUrna = a.urnas_de_votacao === true
  if (temOnline && temUrna) return "hibrida"
  if (temOnline) return "online"
  if (temUrna) return "urna"
  return "reuniao"
}

/** Uma linha sobre cada modalidade, para quem escolhe. */
export const DESCRICOES_MODALIDADE: Record<Modalidade, string> = {
  online: "Eleitores votam pelo sistema (área do filiado ou /votar público).",
  urna: "Presencial no local: mesário registra a presença; voto em urna física ou digital.",
  hibrida: "Online e presencial com urnas ao mesmo tempo.",
  reuniao:
    "Reunião de trabalhadores na base, com ata assinada; o resultado entra agregado.",
}

export function flagsDaModalidade(m: Modalidade): {
  online: boolean
  urnas_de_votacao: boolean
} {
  return {
    online: m === "online" || m === "hibrida",
    urnas_de_votacao: m === "urna" || m === "hibrida",
  }
}

/** A modalidade aceita voto online (área do filiado / público)? */
export function temVotoOnline(m: Modalidade): boolean {
  return m === "online" || m === "hibrida"
}

/** A modalidade usa urnas presenciais (com mesário)? */
export function temUrna(m: Modalidade): boolean {
  return m === "urna" || m === "hibrida"
}

// ── Estado da votação para quem está apto (portal do associado) ────────────

export type ChaveEstadoVotacao =
  | "ja_votou"
  | "nao_abriu"
  | "carencia"
  | "votar"
  | "presencial"

export type EstadoVotacao = {
  chave: ChaveEstadoVotacao
  /** Frase de cabeçalho (banner do Início). */
  titulo: string
  /** Rótulo curto do selo. */
  rotulo: string
  /** Variante do <Badge> do selo. */
  variante: "success" | "outline" | "warning" | "default"
  /** Frase de apoio: quando abre, por que ainda não pode, como votar. */
  detalhe: string | null
  /** Também há urna presencial — vale oferecer as datas. */
  comUrna: boolean
}

/**
 * O que a pessoa pode fazer AGORA numa votação em que está apta. Uma regra só
 * para o banner do Início, a lista de /portal/votacao e a cédula: antes cada
 * tela decidia por conta própria, e o Início chamava para "Votar" (com "encerra
 * em") uma votação que ainda nem tinha aberto ou que a carência bloqueava
 * (achados A3 e A89 da avaliação do portal, 11/10/2026).
 *
 * A ordem importa: quem já votou na rodada não vota de novo, mesmo numa
 * assembleia que ainda vai abrir (voto único por rodada) — por isso "já votou"
 * vem antes de "ainda não abriu". As travas de verdade continuam no servidor
 * (registrarVotoFiliado/registrarVotoEleitorEmail); isto só explica.
 */
export function estadoVotacao(a: {
  modalidade: Modalidade
  jaVotou: boolean
  abreEm: string | null
  carencia: { motivo: string; liberaEm: string | null } | null
  /** Fim da votação (ISO) — para não prometer um voto depois do encerramento. */
  termino?: string | null
}): EstadoVotacao {
  const comUrna = temUrna(a.modalidade)
  if (a.jaVotou) {
    return {
      chave: "ja_votou",
      titulo: "Você já votou nesta assembleia",
      rotulo: "Você já votou",
      variante: "success",
      detalhe: null,
      comUrna,
    }
  }
  if (!temVotoOnline(a.modalidade)) {
    return {
      chave: "presencial",
      titulo: "Assembleia presencial — confira as datas",
      rotulo: ROTULOS_MODALIDADE[a.modalidade],
      variante: "outline",
      detalhe: null,
      comUrna,
    }
  }
  if (a.abreEm) {
    const quando = formatarDataHora(a.abreEm)
    return {
      chave: "nao_abriu",
      titulo: `Votação abre em ${quando}`,
      rotulo: "Ainda não abriu",
      variante: "outline",
      detalhe: `A votação abre em ${quando}.`,
      comUrna,
    }
  }
  if (a.carencia) {
    const libera = a.carencia.liberaEm
    // Carência que só acaba depois do encerramento: "poderá votar a partir
    // de…" prometeria um voto que esta assembleia não vai mais receber.
    const depoisDoFim =
      libera && a.termino ? Date.parse(libera) > Date.parse(a.termino) : false
    return {
      chave: "carencia",
      titulo: "Votação aberta — você ainda está em carência",
      rotulo: "Ainda em carência",
      variante: "warning",
      detalhe:
        a.carencia.motivo +
        (!libera
          ? ""
          : depoisDoFim
            ? ` Sua carência termina em ${formatarData(libera)}, depois do encerramento desta votação.`
            : ` Você poderá votar a partir de ${formatarData(libera)}.`),
      comUrna,
    }
  }
  return {
    chave: "votar",
    titulo: "Assembleia aberta para votação",
    rotulo: "Votação aberta",
    variante: "default",
    // Híbrida: o voto único por rodada vale entre as portas — presença na urna
    // trava o online e o voto online trava a urna (votacao-portal.ts e
    // votacao-mesarios.ts conferem hora_voto/presenca_em do apto).
    detalhe: comUrna
      ? "Vote online ou compareça a uma urna — vale um só voto."
      : null,
    comUrna,
  }
}

const FUSO_BRASILIA = "America/Sao_Paulo"

/**
 * 'AAAA-MM-DD' de hoje no horário de Brasília. O servidor roda em UTC: depois
 * das 21h, o "hoje" dele já é amanhã (mesma regra de `diaEmSaoPaulo` em
 * lib/formato, ADR 0014).
 */
export function hojeEmBrasilia(agora = new Date()): string {
  return agora.toLocaleDateString("sv-SE", { timeZone: FUSO_BRASILIA })
}

/**
 * ISO → '12/10 às 18:00' no horário de Brasília (com o ano quando não é o
 * corrente). É como o associado fala do prazo: "até quando dá para votar",
 * sem fazer conta em cima de "encerra em 1d 2h" (achado A93).
 */
export function quandoCurto(iso: string | null | undefined, agora = new Date()): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: FUSO_BRASILIA,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  )
  const dia =
    p.year === hojeEmBrasilia(agora).slice(0, 4)
      ? `${p.day}/${p.month}`
      : `${p.day}/${p.month}/${p.year}`
  return `${dia} às ${p.hour}:${p.minute}`
}

/** 'AAAA-MM-DD' → '12/10' (com o ano quando não é o corrente). */
export function diaCurto(data: string | null | undefined, agora = new Date()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(data ?? "")
  if (!m) return "—"
  return m[1] === hojeEmBrasilia(agora).slice(0, 4) ? `${m[3]}/${m[2]}` : `${m[3]}/${m[2]}/${m[1]}`
}

/** Sala da assembleia virtual (reunião online), como o portal a mostra. */
export type SalaVirtual = {
  link: string
  /** 'AAAA-MM-DD' */
  data: string | null
  /** 'HH:MM' */
  hora: string | null
}

/**
 * Prorrogação de assembleia já iniciada (VOT-05; R-5): no máximo estas vezes
 * por assembleia, cada uma até estes dias além do término atual, sempre com
 * motivo. O banco garante os mesmos números (trigger
 * voto_assembleias_apuracao_janela, migração 20261019180140) e grava cada
 * prorrogação no livro da apuração.
 */
export const PRORROGACOES_MAX = 3
export const PRORROGACAO_MAX_DIAS = 30
export const MOTIVO_PRORROGACAO_MIN = 5

/**
 * Urna física (R-6): sem atestar os lacres, o apurador só abre a urna com uma
 * ressalva escrita deste tamanho, que o banco grava no livro da apuração
 * (trigger voto_apuracao_urna_travas).
 */
export const RESSALVA_LACRE_MIN = 10

/**
 * Hoje ('AAAA-MM-DD') no dia de São Paulo (ADR 0014). Lia o relógio da
 * máquina: no servidor (UTC), depois das 21h a rodada contava como encerrada
 * um dia antes e a urna aberta à noite deixava de estar "aberta hoje" (R-7 de
 * docs/produto/regras-negocio.md).
 */
export function hojeLocalISO(): string {
  return hojeEmBrasilia()
}

/**
 * Travas de edição da rodada (regras do usuário, 2026-07-20):
 * - Perguntas e opções: só enquanto a rodada NÃO tem assembleias cadastradas
 *   e o período NÃO começou.
 * - Assembleias: só com pelo menos uma pergunta com opções e enquanto o
 *   período NÃO terminou.
 */
/** Sem data de início, um término já alcançado também prova que iniciou. */
export function periodoIniciado(
  inicio: string | null,
  termino: string | null
): boolean {
  const hoje = hojeEmBrasilia()
  return (
    (inicio !== null && inicio.slice(0, 10) <= hoje) ||
    (termino !== null && termino.slice(0, 10) <= hoje)
  )
}

export function periodoTerminado(termino: string | null): boolean {
  return termino !== null && termino.slice(0, 10) < hojeEmBrasilia()
}

/**
 * Perguntas e opções ficam abertas até a PRIMEIRA assembleia da rodada começar
 * (regra do usuário, 23/09/2026). Antes disso a equipe ainda ajusta o texto;
 * depois, mexer mudaria a cédula de quem já está votando.
 */
export const MOTIVO_PERGUNTAS_BLOQUEADAS = {
  assembleiaIniciada:
    "A primeira assembleia da rodada já começou — perguntas e opções não podem mais ser alteradas.",
  votos:
    "Já há voto registrado nesta rodada — perguntas e opções não podem mais ser alteradas.",
  resultadoReuniao:
    "Já há resultado de reunião lançado nesta rodada — perguntas e opções não podem mais ser alteradas.",
} as const

export const MOTIVO_REUNIAO_ENCERRADA =
  "A apuração desta reunião está encerrada — reabra a apuração (com motivo) para editar."

/**
 * Pode editar (ou excluir) a assembleia? Regra de 09/10/2026: depois do início,
 * não — a cédula já está de pé para quem vota online ou na urna. A REUNIÃO de
 * trabalhadores não tem cédula no sistema e costuma ser cadastrada depois de
 * acontecer (19/12/2026): edita-se até a apuração ser encerrada.
 */
export function assembleiaEditavel(a: {
  modalidade: Modalidade
  situacao: SituacaoJanela
  apuracaoEncerrada: boolean
}): boolean {
  if (a.modalidade === "reuniao") return !a.apuracaoEncerrada
  return a.situacao === "antes"
}

/**
 * Resultado da reunião de trabalhadores, conferido antes de gravar e de
 * encerrar: a soma dos votos de cada pergunta não passa dos presentes.
 * `erros` impedem; `avisos` só informam (ex.: votos abaixo dos presentes).
 */
export function conferirResultadoReuniao(r: {
  presentes: number | null
  perguntas: { id: string; pergunta: string | null; opcoes: { votos: number }[] }[]
}): { erros: string[]; avisos: string[] } {
  const erros: string[] = []
  const avisos: string[] = []
  if (r.presentes === null || !Number.isInteger(r.presentes) || r.presentes < 0) {
    erros.push("Informe quantos trabalhadores estavam presentes.")
  }
  r.perguntas.forEach((p, i) => {
    const nome = p.pergunta?.trim() ? `“${p.pergunta.trim()}”` : `a pergunta ${i + 1}`
    if (p.opcoes.some((o) => !Number.isInteger(o.votos) || o.votos < 0)) {
      erros.push(`Em ${nome}, os votos têm de ser números inteiros, zero ou mais.`)
      return
    }
    const soma = p.opcoes.reduce((s, o) => s + o.votos, 0)
    if (r.presentes === null || r.presentes < 0) return
    if (soma > r.presentes) {
      erros.push(`Em ${nome}, a soma dos votos (${soma}) passa dos presentes (${r.presentes}).`)
    } else if (soma < r.presentes) {
      const falta = r.presentes - soma
      avisos.push(
        `Em ${nome}, ${falta} ${falta === 1 ? "presente não votou" : "presentes não votaram"} (abstenção ou saída antes da votação).`
      )
    }
  })
  return { erros, avisos }
}

export const MOTIVO_ASSEMBLEIAS_BLOQUEADAS = {
  foraDaRodada:
    "O período da assembleia precisa caber no período da rodada.",
  semPerguntas:
    "Cadastre pelo menos uma pergunta com opções de resposta antes de criar assembleias.",
  periodo:
    "O período da rodada já terminou — assembleias não podem mais ser alteradas.",
} as const

/**
 * Assembleias que ficariam fora do novo período da rodada. A janela da
 * assembleia tem de caber na rodada (validarJanelaDaAssembleia); sem esta
 * conferência, encurtar a rodada deixava assembleia já cadastrada para fora —
 * e a votação online, que usa o término da rodada, não a abriria.
 * Datas em 'YYYY-MM-DD' (ou ISO completo: vale o dia). Nulo = ponta aberta.
 */
export function assembleiasForaDoPeriodo<
  T extends { data_inicio: string | null; data_termino: string | null },
>(inicio: string | null, termino: string | null, assembleias: T[]): T[] {
  const dia = (v: string | null) => (v ?? "").slice(0, 10) || null
  const ini = dia(inicio)
  const fim = dia(termino)
  return assembleias.filter((a) => {
    const aIni = dia(a.data_inicio)
    const aFim = dia(a.data_termino)
    if (ini && aIni && aIni < ini) return true
    if (fim && aFim && aFim > fim) return true
    return false
  })
}

// ── Janela de votação da assembleia (data + hora) ──────────────────────────

/**
 * A assembleia tem hora de início e de término (colunas hora_inicio /
 * hora_termino). Sem hora, vale o dia inteiro: começa 00:00 e termina 23:59.
 * O fuso é fixo em -03:00 (America/Sao_Paulo não tem mais horário de verão) —
 * assim a conta não muda com o relógio de quem abre a tela.
 */
export type JanelaFonte = {
  data_inicio?: string | null
  hora_inicio?: string | null
  data_termino?: string | null
  hora_termino?: string | null
}

export type Janela = { inicio: number | null; termino: number | null }

const FUSO = "-03:00"

/** 'HH:MM' ou 'HH:MM:SS' → 'HH:MM:SS'. */
function horaCompleta(hora: string | null | undefined, padrao: string): string {
  const h = (hora ?? "").trim()
  if (/^\d{2}:\d{2}$/.test(h)) return `${h}:00`
  if (/^\d{2}:\d{2}:\d{2}/.test(h)) return h.slice(0, 8)
  return padrao
}

/** Momento (ms) de uma data com hora no fuso de São Paulo. */
export function momentoLocal(
  data: string | null | undefined,
  hora: string | null | undefined,
  fimDoDia = false
): number | null {
  const dia = (data ?? "").slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null
  const t = new Date(
    `${dia}T${horaCompleta(hora, fimDoDia ? "23:59:59" : "00:00:00")}${FUSO}`
  ).getTime()
  return Number.isNaN(t) ? null : t
}

export function janelaAssembleia(a: JanelaFonte): Janela {
  return {
    inicio: momentoLocal(a.data_inicio, a.hora_inicio),
    termino: momentoLocal(a.data_termino, a.hora_termino, true),
  }
}

export type SituacaoJanela = "antes" | "aberta" | "encerrada"

export function situacaoJanela(j: Janela, agora = Date.now()): SituacaoJanela {
  if (j.termino !== null && agora > j.termino) return "encerrada"
  if (j.inicio !== null && agora < j.inicio) return "antes"
  return "aberta"
}

/**
 * "Em breve" na lista de campanhas: uma assembleia que abre dentro deste prazo.
 * Sete dias é o horizonte de quem prepara a votação (avisar aptos, montar
 * urnas, conferir a lista) — mais que isso não é "breve", é agenda.
 */
export const DIAS_EM_BREVE = 7
export const PRAZO_EM_BREVE_MS = DIAS_EM_BREVE * 24 * 60 * 60 * 1000

/** 'HH:MM:SS' → '14:30'; vazio vira null. */
export function horaCurta(hora: string | null | undefined): string | null {
  const h = (hora ?? "").trim()
  return /^\d{2}:\d{2}/.test(h) ? h.slice(0, 5) : null
}

/**
 * Data gravada junto do voto SECRETO (`voto_online.created_at`): o primeiro
 * instante do MÊS. O horário exato fica só na participação do apto
 * (`hora_voto`) e no comprovante. Com o mesmo instante nos dois lados, quem
 * lesse o banco cruzava voto e eleitor pelo timestamp (achado S4 de 03/10).
 * A hora cheia não bastava: quem votou sozinho na sua hora ficava exposto
 * (25 eleitores em 18/10/2026). O trigger `voto_online_hora_secreta` garante
 * o mesmo no banco (migração 20261018175736); gráficos de "votos por
 * período" usam `voto_assembleias_aptos.hora_voto`, nunca o voto.
 */
export function horaDoVotoSecreto(iso: string): string {
  const d = new Date(iso)
  d.setUTCDate(1)
  d.setUTCHours(0, 0, 0, 0)
  return d.toISOString()
}

/**
 * Por quantos dias, depois do encerramento da apuração de todas as
 * assembleias da rodada, os contatos dos aptos ficam guardados (prazo de
 * impugnação) antes do expurgo automático — RIPD da votação, V4. O banco
 * aceita de 7 a 3.650; a tela oferece estes.
 */
export const OPCOES_RETER_CONTATOS_DIAS = [30, 60, 90, 180, 365] as const
export const RETER_CONTATOS_DIAS_PADRAO = 90

/** A urna física como ela está para o encerramento da apuração. */
export type UrnaParaEncerrar = {
  id: string
  nome: string | null
  ativa: boolean
  /** Sessão de apuração da urna (null = ninguém começou a apurar). */
  status: "em_andamento" | "concluida" | null
  /** Teve abertura, presença ou voto em separado. */
  usada: boolean
}

/**
 * Urnas físicas que impedem encerrar a apuração: todas as que não foram
 * concluídas, menos a que ninguém usou E foi desativada (Urna ativa
 * desligada). Urna ativa sem uso registrado também impede: ela pode ter sido
 * usada em papel, sem internet — só desativar diz que não foi.
 */
export function urnasQueImpedemEncerrar(urnas: UrnaParaEncerrar[]): UrnaParaEncerrar[] {
  return urnas.filter(
    (u) => u.status !== "concluida" && (u.ativa || u.usada || u.status === "em_andamento")
  )
}
