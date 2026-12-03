/**
 * VIGIA DE ENTREGA DO E-MAIL (Gestão › E-mail, 03/12/2026) — a parte pura.
 * Em 03/12, das 10h às 14h, o Brevo aceitou ~250 e-mails e não entregou
 * nenhum (estava sem créditos), sem erro do nosso lado. O saldo agora é
 * conferido (lib/email-saldo.ts), mas o mesmo silêncio pode vir de outra
 * causa: conta suspensa, domínio bloqueado, webhook parado. O vigia olha o
 * resultado: se, numa janela já madura, a maioria dos e-mails aceitos não
 * teve retorno nenhum do provedor (entregue, adiado ou rejeitado), avisa a
 * Gestão. Sem `server-only`: testada em tests/unidade/gestao-email-entrega.spec.ts.
 */

/** A janela fecha tantos minutos atrás: tempo para o retorno do provedor chegar. */
export const MATURACAO_MIN = 15
/** Tamanho da janela olhada a cada volta. */
export const JANELA_MIN = 60
/** Abaixo disso, poucos e-mails para tirar conclusão. */
export const MINIMO_ENVIOS = 10
/** Fração mínima de e-mails com retorno; abaixo dela, a entrega está parada. */
export const FRACAO_MINIMA = 0.5

export function janelaDoVigia(agora = new Date()): { de: string; ate: string } {
  const ate = new Date(agora.getTime() - MATURACAO_MIN * 60_000)
  const de = new Date(ate.getTime() - JANELA_MIN * 60_000)
  return { de: de.toISOString(), ate: ate.toISOString() }
}

/** A entrega parou? `comRetorno`: entregues + adiados + rejeitados. */
export function entregaParada(total: number, comRetorno: number): boolean {
  if (total < MINIMO_ENVIOS) return false
  return comRetorno / total < FRACAO_MINIMA
}

/** Período do aviso: no máximo um a cada 6 horas (00h, 06h, 12h, 18h em Brasília). */
export function periodoDoAviso(agora = new Date()): string {
  const br = new Date(agora.getTime() - 3 * 3600_000).toISOString()
  return `${br.slice(0, 10)}:${Math.floor(Number(br.slice(11, 13)) / 6)}`
}

const horaBR = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(11, 16)

export function textoEntregaParada(total: number, comRetorno: number, de: string, ate: string, plataforma: boolean): string {
  const conta = plataforma ? "pela conta da plataforma" : "pela conta da entidade"
  const quantos = comRetorno === 0 ? "nenhum teve" : `só ${comRetorno} tiveram`
  return `Dos ${total} e-mails aceitos pelo provedor ${conta} entre ${horaBR(de)} e ${horaBR(ate)}, ${quantos} confirmação de entrega. O provedor pode estar sem créditos, com a conta suspensa ou com o domínio bloqueado, ou o retorno (webhook) parou de chegar. Confira o painel do provedor; os e-mails que não saíram não são reenviados sozinhos.`
}
