import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import { COR } from "./tema"

/**
 * Ficha de indicação da delegação de uma entidade, assinada eletronicamente
 * pelo representante legal: a lista, quem assinou, quando, de onde, e o
 * resumo SHA-256 do texto — que deixa de conferir se a lista mudar.
 */

export type DadosIndicacaoPDF = {
  promotora: string | null
  congresso: string
  entidade: string
  indicados: { nome: string; papel: string; cpfFinal: string | null }[]
  representante: string | null
  cargo: string | null
  cpfMascarado: string | null
  assinadaEm: string | null
  ip: string | null
  hash: string | null
  valida: boolean
  geradoEm: string
  /** Modo "participa": a entidade envia a ficha ao evento externo, assinada à mão (linha em branco). */
  manual?: boolean
}

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica", color: COR.texto },
  topo: { fontSize: 9, color: COR.apoio },
  titulo: { fontSize: 15, fontFamily: "Helvetica-Bold", marginTop: 6 },
  sub: { fontSize: 10, color: COR.apoio, marginTop: 3 },
  secao: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 16, marginBottom: 6 },
  cab: { flexDirection: "row", borderBottomWidth: 1, borderColor: COR.texto, paddingBottom: 3 },
  linha: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: COR.linha, paddingVertical: 3 },
  n: { width: 24 },
  nome: { flex: 1 },
  papel: { width: 120 },
  cpf: { width: 70 },
  bold: { fontFamily: "Helvetica-Bold" },
  texto: { lineHeight: 1.4 },
  hash: { fontSize: 7, fontFamily: "Courier", color: COR.apoio, marginTop: 4 },
  alerta: { color: COR.erro, fontFamily: "Helvetica-Bold", marginTop: 6 },
  rodape: { position: "absolute", bottom: 16, left: 40, right: 40, fontSize: 7, color: COR.apagado },
})

export function IndicacaoPDF({ d }: { d: DadosIndicacaoPDF }) {
  return (
    <Document title={`Indicação — ${d.entidade}`}>
      <Page size="A4" style={s.page}>
        {d.promotora && <Text style={s.topo}>{d.promotora}</Text>}
        <Text style={s.titulo}>Ficha de indicação da delegação</Text>
        <Text style={s.sub}>
          {d.entidade} · {d.congresso}
        </Text>

        <Text style={s.secao}>Indicados · {d.indicados.length}</Text>
        <View style={s.cab}>
          <Text style={s.n}>#</Text>
          <Text style={s.nome}>Nome</Text>
          <Text style={s.papel}>Participa como</Text>
          <Text style={s.cpf}>CPF (final)</Text>
        </View>
        {d.indicados.map((i, k) => (
          <View key={k} style={s.linha} wrap={false}>
            <Text style={s.n}>{k + 1}</Text>
            <Text style={s.nome}>{i.nome}</Text>
            <Text style={s.papel}>{i.papel}</Text>
            <Text style={s.cpf}>{i.cpfFinal ? `…${i.cpfFinal}` : "—"}</Text>
          </View>
        ))}

        {d.manual ? (
          <View wrap={false}>
            <Text style={s.secao}>Assinatura do representante legal</Text>
            <Text style={s.texto}>Declaro que represento legalmente {d.entidade} e indico a delegação acima.</Text>
            <Text style={{ marginTop: 36 }}>Local e data: ______________________________________________</Text>
            <Text style={{ marginTop: 36 }}>__________________________________________________________</Text>
            <Text style={s.sub}>Nome, cargo e assinatura</Text>
          </View>
        ) : (
          <Text style={s.secao}>Assinatura eletrônica do representante legal</Text>
        )}
        {d.manual ? null : d.assinadaEm ? (
          <View>
            <Text style={s.texto}>
              Assinado por <Text style={s.bold}>{d.representante}</Text>
              {d.cargo ? `, ${d.cargo}` : ""}
              {d.cpfMascarado ? `, CPF ${d.cpfMascarado}` : ""}, em {d.assinadaEm}
              {d.ip ? `, a partir do IP ${d.ip}` : ""}.
            </Text>
            {d.hash && <Text style={s.hash}>SHA-256 do texto assinado: {d.hash}</Text>}
            {!d.valida && <Text style={s.alerta}>A lista mudou depois da assinatura: esta indicação precisa ser assinada de novo.</Text>}
          </View>
        ) : (
          <Text style={s.alerta}>Ainda não assinada.</Text>
        )}

        <Text style={s.rodape} fixed>
          Gerado em {d.geradoEm}
          {d.manual ? "" : " · Assinatura eletrônica entre as partes (MP 2.200-2/2001, art. 10, §2º), aceita conforme o regimento."}
        </Text>
      </Page>
    </Document>
  )
}
