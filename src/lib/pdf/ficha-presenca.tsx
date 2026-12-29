import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"

import { CorpoPDF } from "./corpo-formatado"
import { CabecalhoDocumento, estilosDocumento as s } from "./documento-controlado"
import { COR } from "./tema"

/**
 * Ficha de presença de uma turma, para imprimir e assinar. Com o formulário
 * padrão em vigor, sai com o código, a revisão, as instruções e a declaração
 * dele; sem ele, é uma lista simples.
 */

const f = StyleSheet.create({
  dados: { flexDirection: "row", flexWrap: "wrap", borderWidth: 0.75, borderColor: COR.linha, padding: 6, marginBottom: 8 },
  dado: { width: "50%", fontSize: 9.5, paddingVertical: 2, paddingRight: 8 },
  rotulo: { color: COR.apoio, fontSize: 8 },
  linha: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: COR.linha, minHeight: 26, alignItems: "center", fontSize: 9.5 },
  topo: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: COR.linha, paddingVertical: 4, fontSize: 8.5, fontFamily: "Helvetica-Bold" },
  numero: { width: 22 },
  nome: { flex: 1.2, paddingRight: 8 },
  departamento: { flex: 0.8, paddingRight: 8 },
  assinatura: { flex: 1.2 },
  instrutor: { marginTop: 36, width: 260, borderTopWidth: 0.75, borderTopColor: COR.linha, paddingTop: 3, fontSize: 9 },
})

export type DadosFichaPDF = {
  entidade: string | null
  logo: string | null
  titulo: string
  formulario: { codigo: string | null; revisao: string; instrucoes: string | null; declaracao: string | null; rodape: string | null } | null
  dados: { rotulo: string; valor: string }[]
  participantes: { nome: string; departamento: string | null }[]
  instrutor: string | null
  geradoEm: string
}

export function FichaPresencaPDF({ d }: { d: DadosFichaPDF }) {
  const x = d.formulario
  return (
    <Document title={d.titulo}>
      <Page size="A4" style={s.page}>
        <CabecalhoDocumento
          entidade={d.entidade}
          logo={d.logo}
          titulo={d.titulo}
          tipo={x ? "Formulário" : null}
          dados={x ? [x.codigo ?? "Sem código", `Revisão ${x.revisao}`] : null}
        />
        <View style={f.dados}>
          {d.dados.map((c) => (
            <View key={c.rotulo} style={f.dado}>
              <Text style={f.rotulo}>{c.rotulo}</Text>
              <Text>{c.valor}</Text>
            </View>
          ))}
        </View>
        {x?.instrucoes ? <CorpoPDF corpo={x.instrucoes} espaco={3} /> : null}
        {x?.declaracao ? <CorpoPDF corpo={x.declaracao} espaco={5} /> : null}
        <View style={f.topo} minPresenceAhead={30}>
          <Text style={f.numero}>Nº</Text>
          <Text style={f.nome}>Nome</Text>
          <Text style={f.departamento}>Departamento</Text>
          <Text style={f.assinatura}>Assinatura</Text>
        </View>
        {d.participantes.map((p, i) => (
          <View key={i} style={f.linha} wrap={false}>
            <Text style={f.numero}>{i + 1}</Text>
            <Text style={f.nome}>{p.nome}</Text>
            <Text style={f.departamento}>{p.departamento ?? ""}</Text>
            <Text style={f.assinatura}> </Text>
          </View>
        ))}
        <View wrap={false}>
          <Text style={f.instrutor}>{d.instrutor ? `${d.instrutor}, quem conduziu` : "Quem conduziu"}</Text>
        </View>
        <View style={s.rodape} fixed>
          <Text style={{ flex: 1, paddingRight: 12 }}>
            {x?.rodape ? `${x.rodape}\n` : ""}
            {[x?.codigo, x && `Revisão ${x.revisao}`, `Gerado em ${d.geradoEm}`].filter(Boolean).join(" · ")}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
