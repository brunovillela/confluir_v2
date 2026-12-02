import type { ModalPassagem, SituacaoViagem, TipoItemViagem } from "@/lib/viagens-constantes"

/**
 * Agenda de quem viaja (01/12/2026): o arquivo de calendário (.ics) da
 * viagem, quais viagens ainda estão por vir e quando sai o lembrete da
 * véspera. Puro, testado em tests/unidade/viagens-agenda.spec.ts.
 */

export type ItemAgenda = {
  id: string
  tipo: TipoItemViagem
  modal: ModalPassagem | null
  origem: string | null
  destino: string | null
  dataViagem: string | null
  cidade: string | null
  checkin: string | null
  checkout: string | null
  localizador: string | null
  reservaDescricao: string | null
  fornecedorNome: string | null
  /** Horários e endereço que a equipe registrou na reserva. */
  reservaPartida: string | null
  reservaChegada: string | null
  reservaChegadaData: string | null
  reservaEndereco: string | null
}

type ViagemAgenda = {
  numero: number | null
  motivo: string
  situacao: SituacaoViagem
  itens: ItemAgenda[]
}

const dia = (d: string) => d.slice(0, 10)

/** Última data da viagem (volta, chegada noturna ou check-out); nula sem datas. */
export function fimDaViagem(v: { itens: ItemAgenda[] }): string | null {
  const datas = v.itens
    .flatMap((i) =>
      i.tipo === "passagem" ? [i.dataViagem, i.reservaChegadaData] : [i.checkin, i.checkout]
    )
    .filter((d): d is string => !!d)
    .map(dia)
    .sort()
  return datas.at(-1) ?? null
}

/** Primeira data da viagem (ida ou check-in). */
export function inicioDaViagem(v: { itens: ItemAgenda[] }): string | null {
  const datas = v.itens
    .map((i) => (i.tipo === "passagem" ? i.dataViagem : i.checkin))
    .filter((d): d is string => !!d)
    .map(dia)
    .sort()
  return datas[0] ?? null
}

/** Viagem reservada que ainda não terminou: entra em "Próximas viagens". */
export function viagemPorVir(v: ViagemAgenda, hoje: string): boolean {
  const fim = fimDaViagem(v)
  return v.situacao === "atendida" && !!fim && fim >= hoje
}

/** Soma dias a uma data AAAA-MM-DD (em UTC, sem fuso). */
export function somarDias(data: string, dias: number): string {
  const d = new Date(`${dia(data)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/**
 * Lembrete da véspera: viagem reservada que começa hoje ou amanhã e ainda não
 * foi lembrada. "Hoje" cobre o dia em que a rotina falhou na véspera.
 */
export function precisaLembrete(
  v: ViagemAgenda & { lembreteEm: string | null },
  hoje: string
): boolean {
  if (v.situacao !== "atendida" || v.lembreteEm) return false
  const inicio = inicioDaViagem(v)
  return !!inicio && inicio >= hoje && inicio <= somarDias(hoje, 1)
}

/** "sai 23:30, chega 03:10 do dia 11/12" — os horários que a equipe reservou; nulo sem eles. */
export function descreverHorarioReservado(
  i: Pick<ItemAgenda, "reservaPartida" | "reservaChegada" | "reservaChegadaData">
): string | null {
  const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
  const partes = [
    i.reservaPartida ? `sai ${i.reservaPartida.slice(0, 5)}` : null,
    i.reservaChegada
      ? `chega ${i.reservaChegada.slice(0, 5)}${i.reservaChegadaData ? ` do dia ${ddmm(i.reservaChegadaData)}` : ""}`
      : null,
  ].filter(Boolean)
  return partes.length ? partes.join(", ") : null
}

// ── Calendário (.ics) ───────────────────────────────────────────────────────

/** Texto de propriedade do iCalendar: barra, vírgula, ponto e vírgula e quebra escapados. */
export function escaparIcs(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n")
}

/** Dobra a linha em 75 bytes (RFC 5545), sem partir um caractere acentuado. */
export function dobrarLinhaIcs(linha: string): string {
  const partes: string[] = []
  let atual = ""
  let bytes = 0
  for (const ch of linha) {
    const tam = new TextEncoder().encode(ch).length
    const limite = partes.length === 0 ? 75 : 74 // a continuação começa com espaço
    if (bytes + tam > limite) {
      partes.push(atual)
      atual = ""
      bytes = 0
    }
    atual += ch
    bytes += tam
  }
  partes.push(atual)
  return partes.join("\r\n ")
}

/** Data e hora de Brasília → UTC no formato do iCalendar (o país não tem horário de verão desde 2019). */
function utcDeBrasilia(data: string, hora: string): string {
  const [h, m] = hora.slice(0, 5).split(":").map(Number)
  const d = new Date(`${dia(data)}T00:00:00Z`)
  d.setUTCHours(h + 3, m, 0, 0)
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")
}

const dataIcs = (d: string) => dia(d).replace(/-/g, "")

function evento(i: ItemAgenda, v: ViagemAgenda, carimbo: string): string[] | null {
  const descricao = [
    `Viagem nº ${v.numero ?? "—"}: ${v.motivo}`,
    i.localizador ? `Localizador: ${i.localizador}` : null,
    i.fornecedorNome ? `Emitida por: ${i.fornecedorNome}` : null,
    i.reservaDescricao,
  ]
    .filter(Boolean)
    .join("\n")
  const base = [`UID:${i.id}@confluir`, `DTSTAMP:${carimbo}`]

  if (i.tipo === "passagem") {
    if (!i.dataViagem) return null
    const meio = i.modal === "rodoviaria" ? "Ônibus" : "Voo"
    const resumo = `${meio} ${i.origem ?? "?"} → ${i.destino ?? "?"}${i.localizador ? ` (${i.localizador})` : ""}`
    let quando: string[]
    if (i.reservaPartida) {
      const inicio = utcDeBrasilia(i.dataViagem, i.reservaPartida)
      const fim = i.reservaChegada
        ? utcDeBrasilia(i.reservaChegadaData ?? i.dataViagem, i.reservaChegada)
        : null
      // Sem chegada (ou chegada antes da saída por engano): uma hora de duração.
      quando = [`DTSTART:${inicio}`, fim && fim > inicio ? `DTEND:${fim}` : "DURATION:PT1H"]
    } else {
      quando = [
        `DTSTART;VALUE=DATE:${dataIcs(i.dataViagem)}`,
        `DTEND;VALUE=DATE:${dataIcs(somarDias(i.dataViagem, 1))}`,
      ]
    }
    return [
      "BEGIN:VEVENT",
      ...base,
      ...quando,
      `SUMMARY:${escaparIcs(resumo)}`,
      ...(i.origem ? [`LOCATION:${escaparIcs(i.origem)}`] : []),
      `DESCRIPTION:${escaparIcs(descricao)}`,
      "END:VEVENT",
    ]
  }

  if (!i.checkin || !i.checkout) return null
  return [
    "BEGIN:VEVENT",
    ...base,
    `DTSTART;VALUE=DATE:${dataIcs(i.checkin)}`,
    // Fim exclusivo: +1 dia para o check-out aparecer na agenda.
    `DTEND;VALUE=DATE:${dataIcs(somarDias(i.checkout, 1))}`,
    `SUMMARY:${escaparIcs(`Hospedagem em ${i.cidade ?? "?"}`)}`,
    ...(i.reservaEndereco || i.cidade
      ? [`LOCATION:${escaparIcs(i.reservaEndereco ?? i.cidade ?? "")}`]
      : []),
    `DESCRIPTION:${escaparIcs(descricao)}`,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ]
}

/** O arquivo .ics da viagem: um evento por passagem e por hospedagem. */
export function calendarioDaViagem(v: ViagemAgenda, agora: Date = new Date()): string {
  const carimbo = agora.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")
  const linhas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Confluir//Viagens//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...v.itens.flatMap((i) => evento(i, v, carimbo) ?? []),
    "END:VCALENDAR",
  ]
  return linhas.map(dobrarLinhaIcs).join("\r\n") + "\r\n"
}
