import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"

import { COR } from "./tema"

/**
 * Encaminhamento a escritório de advocacia: a CARTA que vai ao escritório e o
 * TERMO que a pessoa assina em papel quando não autoriza pelo link. O relato é
 * livre e pode passar de uma página: sem lineHeight na Page e sem margem nos
 * blocos que quebram (as duas coisas estragam a paginação do react-pdf).
 */

const CM = 28.35
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]

function extenso(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number)
  return `${d} de ${MESES[m - 1]} de ${a}`
}

const s = StyleSheet.create({
  page: { paddingTop: CM * 2, paddingHorizontal: CM * 2, paddingBottom: CM * 2.2, fontSize: 11, fontFamily: "Helvetica", color: COR.texto },
  logoBox: { alignItems: "center", paddingBottom: 6 },
  logo: { width: 130, objectFit: "contain" },
  org: { textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 12 },
  cnpj: { textAlign: "center", fontSize: 9, color: COR.apoio, paddingTop: 2 },
  titulo: { textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 14, paddingTop: 26, paddingBottom: 20 },
  previa: { textAlign: "center", fontSize: 9, color: COR.erro, paddingTop: 10 },
  paragrafo: { paddingBottom: 10, lineHeight: 0.95 },
  linha: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: COR.linhaClara, paddingVertical: 4 },
  rotulo: { width: 120, color: COR.apoio },
  valor: { flex: 1 },
  secao: { fontFamily: "Helvetica-Bold", paddingTop: 16, paddingBottom: 6 },
  fecho: { paddingTop: 24 },
  assinatura: { paddingTop: 56, alignItems: "center" },
  traco: { width: 260, borderTopWidth: 0.7, borderColor: COR.texto, paddingTop: 4, textAlign: "center" },
  rodape: { position: "absolute", bottom: CM, left: CM * 2, right: CM * 2, fontSize: 8, color: COR.suave, textAlign: "center" },
})

export type OrgCarta = { nome: string; cnpj: string | null; cidade: string | null; logoDataUri: string | null }

function Cabecalho({ org }: { org: OrgCarta }) {
  return (
    <>
      {org.logoDataUri ? (
        <View style={s.logoBox}>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image style={s.logo} src={org.logoDataUri} />
        </View>
      ) : null}
      <Text style={s.org}>{org.nome}</Text>
      {org.cnpj ? <Text style={s.cnpj}>CNPJ {org.cnpj}</Text> : null}
    </>
  )
}

function LocalData({ org, data }: { org: OrgCarta; data: string }) {
  return (
    <Text style={s.fecho}>
      {org.cidade ? `${org.cidade}, ` : ""}
      {extenso(data)}
    </Text>
  )
}

const Rodape = ({ texto }: { texto: string }) => (
  <Text fixed style={s.rodape} render={({ pageNumber, totalPages }) => `${texto} · página ${pageNumber} de ${totalPages}`} />
)

export type DadosCarta = {
  org: OrgCarta
  data: string
  escritorio: string
  pessoa: string
  /** Rótulo e valor, já formatados e só com o que a pessoa autorizou. */
  dados: [string, string][]
  assunto: string
  relato: string | null
  /** "em 29/12/2026, pelo link recebido"; null = prévia, ainda sem autorização. */
  autorizacao: string | null
  responsavel: string | null
}

export function CartaEncaminhamentoPDF(d: DadosCarta) {
  return (
    <Document title="Carta de encaminhamento">
      <Page size="A4" style={s.page}>
        <Cabecalho org={d.org} />
        {d.autorizacao ? null : <Text style={s.previa}>PRÉVIA: não enviar. A pessoa ainda não autorizou o envio dos dados.</Text>}
        <Text style={s.titulo}>CARTA DE ENCAMINHAMENTO</Text>
        <Text style={s.paragrafo}>Ao escritório {d.escritorio},</Text>
        <Text style={s.paragrafo}>Encaminhamos {d.pessoa} para atendimento jurídico no assunto abaixo.</Text>
        {d.dados.map(([rotulo, valor]) => (
          <View key={rotulo} style={s.linha} wrap={false}>
            <Text style={s.rotulo}>{rotulo}</Text>
            <Text style={s.valor}>{valor}</Text>
          </View>
        ))}
        <Text style={s.secao}>Assunto</Text>
        <Text style={s.paragrafo}>{d.assunto}</Text>
        {d.relato ? (
          <>
            <Text style={s.secao}>Relato</Text>
            {d.relato.split(/\n+/).map((p, i) => (
              <Text key={i} style={s.paragrafo}>
                {p}
              </Text>
            ))}
          </>
        ) : null}
        <Text style={s.fecho}>
          {d.autorizacao ? `A pessoa autorizou o envio destes dados ${d.autorizacao}. ` : ""}
          Os dados servem só para este atendimento. Pedimos que o escritório nos informe o andamento e o resultado.
        </Text>
        <LocalData org={d.org} data={d.data} />
        {d.responsavel ? <Text style={s.fecho}>{d.responsavel}</Text> : null}
        <Text>{d.org.nome}</Text>
        <Rodape texto="Documento confidencial" />
      </Page>
    </Document>
  )
}

export function TermoAutorizacaoPDF({ org, data, texto, pessoa, cpf, dependente }: { org: OrgCarta; data: string; texto: string; pessoa: string; cpf: string | null; dependente: boolean }) {
  return (
    <Document title="Autorização para encaminhamento">
      <Page size="A4" style={s.page}>
        <Cabecalho org={org} />
        <Text style={s.titulo}>AUTORIZAÇÃO PARA ENCAMINHAMENTO</Text>
        {texto.split(/\n+/).map((p, i) => (
          <Text key={i} style={s.paragrafo}>
            {p}
          </Text>
        ))}
        <LocalData org={org} data={data} />
        <View style={s.assinatura} wrap={false}>
          <Text style={s.traco}>{pessoa}</Text>
          <Text>CPF {cpf ?? "____________________"}</Text>
        </View>
        {dependente ? (
          <View style={s.assinatura} wrap={false}>
            <Text style={s.traco}>Responsável legal, se a pessoa for menor de 18 anos</Text>
            <Text>CPF ____________________</Text>
          </View>
        ) : null}
        <Rodape texto="Autorização para compartilhar dados pessoais" />
      </Page>
    </Document>
  )
}
