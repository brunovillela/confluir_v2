import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"

import { CabecalhoDocumento, estilosDocumento as s } from "./documento-controlado"
import { COR } from "./tema"

/** Lista de confirmação de leitura de um documento: quem leu, quando e qual revisão, e quem falta. */

const f = StyleSheet.create({
  resumo: { marginBottom: 6 },
  topo: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: COR.linha, paddingVertical: 4, fontSize: 8.5, fontFamily: "Helvetica-Bold" },
  nome: { flex: 1, paddingRight: 8 },
  revisao: { width: 60 },
  data: { width: 110 },
  nota: { fontSize: 7.5, color: COR.apoio, paddingTop: 3 },
})

export type DadosListaLeituraPDF = {
  entidade: string | null
  logo: string | null
  documento: string
  tipo: string
  codigo: string | null
  revisao: string
  leram: { nome: string; em: string; revisao: string }[]
  faltam: { nome: string; avisado: string | null; prazo: string | null }[]
  textos: { revisao: string; hash: string }[]
  geradoEm: string
}

export function ListaLeituraPDF({ d }: { d: DadosListaLeituraPDF }) {
  return (
    <Document title={`Confirmação de leitura: ${d.documento}`}>
      <Page size="A4" style={s.page}>
        <CabecalhoDocumento
          entidade={d.entidade}
          logo={d.logo}
          titulo={d.documento}
          tipo={`Confirmação de leitura · ${d.tipo}`}
          dados={[d.codigo ?? "Sem código", `Revisão ${d.revisao}`]}
        />
        <Text style={f.resumo}>
          {`Confirmaram a leitura: ${d.leram.length}. Ainda faltam: ${d.faltam.length}.`}
        </Text>
        {d.leram.length > 0 && (
          <>
            <Text style={s.secao} minPresenceAhead={40}>
              Confirmaram a leitura
            </Text>
            <View style={f.topo}>
              <Text style={f.nome}>Nome</Text>
              <Text style={f.revisao}>Revisão lida</Text>
              <Text style={f.data}>Data e hora</Text>
            </View>
            {d.leram.map((l, i) => (
              <View key={i} style={s.linha} wrap={false}>
                <Text style={f.nome}>{l.nome}</Text>
                <Text style={f.revisao}>{l.revisao}</Text>
                <Text style={f.data}>{l.em}</Text>
              </View>
            ))}
          </>
        )}
        {d.faltam.length > 0 && (
          <>
            <Text style={s.secao} minPresenceAhead={40}>
              Ainda não confirmaram
            </Text>
            <View style={f.topo}>
              <Text style={f.nome}>Nome</Text>
              <Text style={f.data}>Avisado em</Text>
              <Text style={f.data}>Prazo</Text>
            </View>
            {d.faltam.map((p, i) => (
              <View key={i} style={s.linha} wrap={false}>
                <Text style={f.nome}>{p.nome}</Text>
                <Text style={f.data}>{p.avisado ?? "Ainda não"}</Text>
                <Text style={f.data}>{p.prazo ?? "Sem prazo"}</Text>
              </View>
            ))}
          </>
        )}
        {d.textos.length > 0 && (
          <View wrap={false}>
            <Text style={s.secao}>Identificação do texto lido</Text>
            <Text style={f.nota}>O sistema calcula este número a partir do conteúdo. Se o texto mudar, o número muda.</Text>
            {d.textos.map((t) => (
              <Text key={t.hash} style={f.nota}>{`Revisão ${t.revisao}: ${t.hash}`}</Text>
            ))}
          </View>
        )}
        <View style={s.rodape} fixed>
          <Text>{`Confirmações registradas no sistema com a conta de cada pessoa · Gerado em ${d.geradoEm}`}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
