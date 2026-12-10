import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import { COR } from "./tema"

/**
 * Demonstrativo do rateio das despesas do congresso entre as entidades
 * (Fase 13): o total, de onde veio, a base e a parte de cada uma.
 */

export type DadosRateioPDF = {
  entidade: string | null
  congresso: string
  geradoEm: string
  fechadoEm: string
  fechadoPor: string | null
  total: string
  origem: string
  base: string
  linhasOrcamento: { categoria: string; descricao: string; previsto: string }[]
  entidades: { nome: string; quantidade: string; valor: string; situacao: string }[]
}

const s = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 40, paddingHorizontal: 40, fontSize: 10, fontFamily: "Helvetica", color: COR.texto },
  entidade: { fontSize: 9, color: COR.apoio },
  titulo: { fontSize: 17, fontFamily: "Helvetica-Bold", marginTop: 6 },
  sub: { fontSize: 10, color: COR.apoio, marginTop: 3 },
  h2: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 16, marginBottom: 4, color: COR.atencao },
  cab: { flexDirection: "row", borderBottomWidth: 1, borderColor: COR.texto, paddingBottom: 2, marginTop: 4 },
  linha: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: COR.linha, paddingVertical: 3 },
  cel: { flex: 1, fontSize: 9 },
  celN: { width: 90, fontSize: 9, textAlign: "right" },
  bold: { fontFamily: "Helvetica-Bold" },
  nota: { fontSize: 8, color: COR.suave, marginTop: 10, lineHeight: 1.3 },
  rodape: { position: "absolute", bottom: 16, left: 40, right: 40, fontSize: 7, color: COR.apagado, flexDirection: "row", justifyContent: "space-between" },
})

export function RateioCongressoPDF({ d }: { d: DadosRateioPDF }) {
  return (
    <Document title={`Rateio das despesas — ${d.congresso}`}>
      <Page size="A4" style={s.page}>
        {d.entidade && <Text style={s.entidade}>{d.entidade}</Text>}
        <Text style={s.titulo}>Rateio das despesas</Text>
        <Text style={s.sub}>{d.congresso}</Text>
        <Text style={s.sub}>
          Total rateado: {d.total} ({d.origem}) · base: {d.base} · fechado em {d.fechadoEm}
          {d.fechadoPor ? ` por ${d.fechadoPor}` : ""}
        </Text>

        <Text style={s.h2}>Parte de cada entidade</Text>
        <View style={s.cab}>
          <Text style={[s.cel, s.bold]}>Entidade</Text>
          <Text style={[s.celN, s.bold]}>Na base</Text>
          <Text style={[s.celN, s.bold]}>Valor</Text>
          <Text style={[s.celN, s.bold]}>Situação</Text>
        </View>
        {d.entidades.map((e, i) => (
          <View key={i} style={s.linha} wrap={false}>
            <Text style={s.cel}>{e.nome}</Text>
            <Text style={s.celN}>{e.quantidade}</Text>
            <Text style={s.celN}>{e.valor}</Text>
            <Text style={s.celN}>{e.situacao}</Text>
          </View>
        ))}
        <View style={s.linha}>
          <Text style={[s.cel, s.bold]}>Total</Text>
          <Text style={s.celN}> </Text>
          <Text style={[s.celN, s.bold]}>{d.total}</Text>
          <Text style={s.celN}> </Text>
        </View>

        {d.linhasOrcamento.length > 0 && (
          <>
            <Text style={s.h2}>Linhas do orçamento que entram no rateio (previsto)</Text>
            {d.linhasOrcamento.map((l, i) => (
              <View key={i} style={s.linha} wrap={false}>
                <Text style={[s.celN, { textAlign: "left", width: 120 }]}>{l.categoria}</Text>
                <Text style={s.cel}>{l.descricao}</Text>
                <Text style={s.celN}>{l.previsto}</Text>
              </View>
            ))}
          </>
        )}

        <Text style={s.nota}>
          A divisão é feita em centavos pelo método dos maiores restos: a soma das partes é exatamente o total. O rateio das despesas é separado da taxa
          de inscrição.
        </Text>
        <View style={s.rodape} fixed>
          <Text>Gerado em {d.geradoEm}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
