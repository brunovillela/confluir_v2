/**
 * AFD — ARQUIVO FONTE DE DADOS DO RELÓGIO DE PONTO (ondas da operação do
 * ponto, onda do AFD — 29/11/2026). Módulo puro: lê o arquivo e monta os dias.
 *
 * Dois layouts:
 *   - Portaria 1510/2009 (o antigo; o Secullum ainda exporta): registro tipo 3
 *     com 34 posições — NSR (9) · tipo (1) · data DDMMAAAA (8) · hora HHMM (4) ·
 *     PIS (12).
 *   - Portaria 671/2021 (relógios novos): registro tipo 3 com 50 posições —
 *     NSR (9) · tipo (1) · data e hora AAAA-MM-DDThh:mm:00-0300 (24) · CPF
 *     (12) · CRC-16 (4). O REP-P (ponto por aplicativo ou navegador) grava as
 *     batidas como registro tipo 7, no mesmo começo do tipo 3.
 * O cabeçalho (tipo 1) traz o CNPJ do empregador e o número de fabricação do
 * relógio (REP). Batida com identificador zerado (inclusão manual exportada
 * sem PIS) não dá para atribuir: vai à parte.
 *
 * Nada aqui usa IA: as marcações saem do arquivo como estão.
 */

export type LayoutAfd = "1510" | "671"

export type BatidaAfd = {
  nsr: number
  /** AAAA-MM-DD */
  data: string
  /** HH:MM */
  hora: string
  /** PIS (11 dígitos) no layout 1510; CPF (11 dígitos) no 671. */
  identificador: string
  tipoIdentificador: "pis" | "cpf"
}

export type LeituraAfd = {
  layout: LayoutAfd | null
  /** CNPJ (ou CPF) do empregador, só dígitos. */
  cnpj: string | null
  razaoSocial: string | null
  /** Número de fabricação do relógio (REP). */
  rep: string | null
  periodoInicio: string | null
  periodoFim: string | null
  geradoEm: string | null
  batidas: BatidaAfd[]
  /** Batidas sem identificador (zerado): data e hora, para mostrar à parte. */
  semIdentificador: { data: string; hora: string }[]
  /** Linhas que não são de nenhum tipo conhecido. */
  ignoradas: number
  /** Total de batidas que o trailer (tipo 9) declara, para conferir. */
  totalDeclarado: number | null
  erros: string[]
}

const dmaParaIso = (s: string) => (/^\d{8}$/.test(s) ? `${s.slice(4, 8)}-${s.slice(2, 4)}-${s.slice(0, 2)}` : null)
const dataValida = (iso: string | null) => Boolean(iso && !Number.isNaN(Date.parse(`${iso}T12:00:00Z`)) && Number(iso.slice(5, 7)) <= 12)
const horaValida = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)
/** PIS/CPF de 12 posições → 11 dígitos (o primeiro é zero de preenchimento). */
const onze = (s: string) => s.replace(/\D/g, "").replace(/^0(?=\d{11}$)/, "")

export function lerAfd(texto: string): LeituraAfd {
  const r: LeituraAfd = {
    layout: null,
    cnpj: null,
    razaoSocial: null,
    rep: null,
    periodoInicio: null,
    periodoFim: null,
    geradoEm: null,
    batidas: [],
    semIdentificador: [],
    ignoradas: 0,
    totalDeclarado: null,
    erros: [],
  }
  const linhas = texto.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "")
  if (!linhas.length) {
    r.erros.push("Arquivo vazio.")
    return r
  }
  for (const l of linhas) {
    const tipo = l[9]
    if (l.startsWith("999999999")) {
      // Trailer: 999999999 · qtde tipo 2 (9) · qtde tipo 3 (9) · qtde tipo 4 (9) · qtde tipo 5 (9) · 9;
      // no 671 seguem qtde tipo 6 (9) e qtde tipo 7 (9) — as batidas do REP-P também contam.
      const n = Number(l.slice(18, 27)) + (l.length >= 64 && /^\d{9}$/.test(l.slice(54, 63)) ? Number(l.slice(54, 63)) : 0)
      r.totalDeclarado = Number.isFinite(n) ? n : null
      continue
    }
    if (tipo === "1" && l.length >= 200) {
      r.cnpj = l.slice(11, 25).replace(/\D/g, "") || null
      // 1510: CEI (12) e razão (150); 671: CNO/CAEPF (14) e razão (150) — o REP vem logo depois.
      const rep1510 = l.slice(187, 204)
      const datas1510 = l.slice(204, 228)
      // 671 (04/12/2026): REP (17) · data inicial · data final (AAAA-MM-DD) · geração
      // AAAA-MM-DDThh:mm. As datas não eram lidas: o arquivo ficava sem período e só
      // servia à remessa em que entrou. Achado pelo padrão, não pela posição, para
      // tolerar exportador que desloque os campos.
      const cab671 = /(\d{17})(\d{4}-\d{2}-\d{2})(\d{4}-\d{2}-\d{2})(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(l.slice(150))
      const rep671 = cab671?.[1] ?? l.slice(189, 206)
      if (/^\d{17}$/.test(rep1510) && /^\d{24}$/.test(datas1510)) {
        r.razaoSocial = l.slice(37, 187).trim() || null
        r.rep = rep1510.replace(/^0+(?=\d)/, "")
        r.periodoInicio = dmaParaIso(l.slice(204, 212))
        r.periodoFim = dmaParaIso(l.slice(212, 220))
        const g = dmaParaIso(l.slice(220, 228))
        r.geradoEm = g ? `${g}T${l.slice(228, 230)}:${l.slice(230, 232)}` : null
      } else if (/^\d{17}$/.test(rep671)) {
        r.razaoSocial = l.slice(39, cab671 ? 150 + cab671.index : 189).trim() || null
        r.rep = rep671.replace(/^0+(?=\d)/, "")
        if (cab671) {
          const iso = (s: string) => (dataValida(s) ? s : null)
          r.periodoInicio = iso(cab671[2])
          r.periodoFim = iso(cab671[3])
          r.geradoEm = dataValida(cab671[4]) ? `${cab671[4]}T${cab671[5]}` : null
        }
      } else {
        r.razaoSocial = l.slice(37, 187).trim() || null
      }
      continue
    }
    if (tipo === "3" && l.length === 34) {
      r.layout ??= "1510"
      const data = dmaParaIso(l.slice(10, 18))
      const hora = `${l.slice(18, 20)}:${l.slice(20, 22)}`
      const id = l.slice(22, 34)
      if (!data || !dataValida(data) || !horaValida(hora)) {
        r.erros.push(`Batida com data ou hora inválida (NSR ${l.slice(0, 9)}).`)
        continue
      }
      if (/^0+$/.test(id)) r.semIdentificador.push({ data, hora })
      else r.batidas.push({ nsr: Number(l.slice(0, 9)), data, hora, identificador: onze(id), tipoIdentificador: "pis" })
      continue
    }
    // Tipo 7 (01/12/2026) — marcação do REP-P (aplicativo/web, ex.: Secullum Ponto
    // Web): mesmo começo do tipo 3 do 671 (NSR · tipo · data e hora · CPF), seguido
    // da hora da gravação, do coletor (01 app, 02 navegador…), on/offline e hash.
    if ((tipo === "3" || tipo === "7") && l.length >= 46) {
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(l.slice(10, 34))
      if (m) {
        r.layout ??= "671"
        const id = l.slice(34, 46)
        const hora = `${m[2]}:${m[3]}`
        if (!dataValida(m[1]) || !horaValida(hora)) {
          r.erros.push(`Batida com data ou hora inválida (NSR ${l.slice(0, 9)}).`)
          continue
        }
        if (/^0+$/.test(id)) r.semIdentificador.push({ data: m[1], hora })
        else r.batidas.push({ nsr: Number(l.slice(0, 9)), data: m[1], hora, identificador: onze(id), tipoIdentificador: "cpf" })
        continue
      }
    }
    // Tipos 2, 4, 5 e 6 (empresa, ajuste do relógio, cadastro, eventos) não entram nas marcações.
    if (/^\d{9}[2-7]/.test(l)) continue
    r.ignoradas++
  }
  if (!r.layout && !r.batidas.length) r.erros.push("Nenhuma batida encontrada: confira se é o AFD do relógio (arquivo .txt).")
  // Cabeçalho sem as datas (04/12/2026): o período vem da primeira e da última
  // batida. Sem período o arquivo não servia a nenhuma outra remessa.
  const datas = [...r.batidas, ...r.semIdentificador].map((b) => b.data).sort()
  if (datas.length && (!r.periodoInicio || !r.periodoFim)) {
    r.periodoInicio ??= datas[0]
    r.periodoFim ??= datas[datas.length - 1]
  }
  const total = r.batidas.length + r.semIdentificador.length
  if (r.totalDeclarado !== null && r.totalDeclarado !== total) {
    r.erros.push(`O arquivo declara ${r.totalDeclarado} batidas e traz ${total}: pode estar incompleto.`)
  }
  return r
}

/** Batidas repetidas (mesma pessoa, dia e hora — o mesmo registro em dois arquivos) contam uma vez. */
export function juntarBatidas<T extends { identificador: string; data: string; hora: string }>(listas: T[][]): T[] {
  const vistas = new Set<string>()
  const saida: T[] = []
  for (const l of listas) {
    for (const b of l) {
      const k = `${b.identificador}|${b.data}|${b.hora}`
      if (vistas.has(k)) continue
      vistas.add(k)
      saida.push(b)
    }
  }
  return saida.sort((a, b) => a.data.localeCompare(b.data) || a.hora.localeCompare(b.hora))
}

/** Todos os dias de `de` a `ate` (AAAA-MM-DD), inclusive. */
export function diasEntre(de: string, ate: string): string[] {
  const out: string[] = []
  const t = new Date(`${de}T12:00:00Z`)
  const fim = new Date(`${ate}T12:00:00Z`)
  while (t <= fim) {
    out.push(t.toISOString().slice(0, 10))
    t.setUTCDate(t.getUTCDate() + 1)
  }
  return out
}

export type DiaMontado = { data: string; ocorrencia: string | null; marcacoes: string[] }

/**
 * Os dias do mês de uma pessoa, a partir das batidas: dia com batida leva as
 * batidas (em ordem, sem repetir); dia sem batida leva a ocorrência que o
 * sistema conhece — férias e ausências cadastradas, feriados (os nacionais e
 * os locais da sede da pessoa) —, ou
 * fica vazio (num dia de trabalho, vira falta para justificar).
 */
export function montarDias(
  horasPorDia: Map<string, string[]>,
  periodo: { de: string; ate: string },
  afastamentos: Map<string, string> | undefined,
  /** Dias de feriado (Set) ou dia → nome do feriado ("Feriado nacional" fica só "Feriado"). */
  feriados: Set<string> | Map<string, string>
): DiaMontado[] {
  const feriado = (data: string) => {
    if (!feriados.has(data)) return null
    const nome = feriados instanceof Map ? feriados.get(data) : null
    return nome && nome !== "Feriado nacional" ? `Feriado (${nome})` : "Feriado"
  }
  const horasDe = juntarViradas(horasPorDia)
  return diasEntre(periodo.de, periodo.ate).map((data) => {
    const horas = horasDe.get(data) ?? []
    const afastamento = afastamentos?.get(data) ?? null
    const ocorrencia = horas.length ? feriado(data) : (afastamento ?? feriado(data))
    return { data, ocorrencia, marcacoes: horas }
  })
}

const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
const diaSeguinte = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

/**
 * Turno que vira o dia (30/11/2026): 22:00 → 06:00 vinha como [22:00] num dia
 * e [06:00, …] no outro — os dois ímpares, nada pareado. Quando um dia fecha
 * ímpar e a primeira batida do seguinte vem até 12 h
 * depois da última, ela volta para o dia em que o turno começou (no fim da
 * lista: a apuração soma 24 h ao par que passa da meia-noite).
 */
export function juntarViradas(horasPorDia: Map<string, string[]>): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const [d, hs] of horasPorDia) out.set(d, [...new Set(hs)].sort())
  /** A última batida de `ultima` e a primeira de `primeira` formam um turno que vira o dia? */
  const vira = (ultima: string | undefined, primeira: string | undefined) =>
    Boolean(ultima && primeira) &&
    minutos(primeira!) < minutos(ultima!) &&
    24 * 60 - minutos(ultima!) + minutos(primeira!) <= 12 * 60
  for (const d of [...out.keys()].sort()) {
    const hoje = out.get(d)!
    const amanha = out.get(diaSeguinte(d))
    if (!amanha?.length || hoje.length % 2 === 0) continue
    if (!vira(hoje[hoje.length - 1], amanha[0])) continue
    // Hora fantasma (04/12/2026): 08:00 12:00 19:30 (faltou uma) e 07:00 12:00
    // 13:00 17:00 no dia seguinte juntavam 19:30 → 07:00 (11,5 h inventadas) e
    // deixavam o dia seguinte ímpar. Só puxa se o dia seguinte fica fechado
    // (vazio ou par) ou ele mesmo continua a virada para o outro dia.
    const resto = amanha.slice(1)
    const depois = out.get(diaSeguinte(diaSeguinte(d)))
    if (resto.length % 2 === 1 && !vira(resto[resto.length - 1], depois?.[0])) continue
    hoje.push(amanha.shift()!)
  }
  return out
}

/** "…176271" — o número do relógio abreviado para a tela. */
export const repCurto = (rep: string | null) => (rep ? `…${rep.slice(-6)}` : "relógio sem número")

/**
 * Religar um PIS a outra pessoa (04/12/2026, item 22 da varredura): quais
 * batidas passam para ela. As sem dono passam sempre (o espelho fechado não
 * foi montado com elas); as de outra pessoa, só fora dos meses com remessa
 * finalizada — essas ficam e são contadas em `mantidas`.
 */
export function batidasARelegar(
  batidas: { id: string; data: string; funcionario_id: string | null }[],
  funcionarioId: string,
  mesesFechados: Set<string>
): { mudar: string[]; mantidas: number } {
  const mudar: string[] = []
  let mantidas = 0
  for (const b of batidas) {
    if (b.funcionario_id === funcionarioId) continue
    if (b.funcionario_id !== null && mesesFechados.has(String(b.data).slice(0, 7))) mantidas++
    else mudar.push(b.id)
  }
  return { mudar, mantidas }
}
