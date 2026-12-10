import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import { COR } from "./tema"

/**
 * Fichas dos participantes fictícios do ensaio geral (Fase 14): oito por
 * folha, cada uma com o QR do link pessoal, para quem ensaia fazer o papel
 * do delegado no próprio celular.
 */

export type FichaEnsaioPDF = { nome: string; detalhe: string; espera: boolean; link: string; qrDataUri: string }

const s = StyleSheet.create({
  page: { paddingTop: 24, paddingBottom: 28, paddingHorizontal: 24, fontSize: 9, fontFamily: "Helvetica", color: COR.texto },
  topo: { fontSize: 9, color: COR.atencao, marginBottom: 8, fontFamily: "Helvetica-Bold" },
  grade: { flexDirection: "row", flexWrap: "wrap" },
  ficha: { width: "50%", height: 180, padding: 8, borderWidth: 0.5, borderColor: COR.linha, borderStyle: "dashed", flexDirection: "row" },
  qr: { width: 120, height: 120 },
  texto: { flex: 1, paddingLeft: 8 },
  ensaio: { fontSize: 7, color: COR.atencao, fontFamily: "Helvetica-Bold" },
  nome: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 4 },
  detalhe: { fontSize: 8, color: COR.apoio, marginTop: 3 },
  espera: { fontSize: 8, color: COR.erro, marginTop: 3 },
  link: { fontSize: 6, color: COR.suave, marginTop: 8 },
  rodape: { position: "absolute", bottom: 12, left: 24, right: 24, fontSize: 7, color: COR.apagado, flexDirection: "row", justifyContent: "space-between" },
})

export function FichasEnsaioPDF({ d }: { d: { congresso: string; geradoEm: string; fichas: FichaEnsaioPDF[] } }) {
  return (
    <Document title={`Fichas do ensaio — ${d.congresso}`}>
      <Page size="A4" style={s.page}>
        <Text style={s.topo} fixed>
          ENSAIO — participantes fictícios, sem validade · {d.congresso}
        </Text>
        <View style={s.grade}>
          {d.fichas.map((f, i) => (
            <View key={i} style={s.ficha} wrap={false}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do @react-pdf não aceita alt */}
              <Image src={f.qrDataUri} style={s.qr} />
              <View style={s.texto}>
                <Text style={s.ensaio}>ENSAIO</Text>
                <Text style={s.nome}>{f.nome}</Text>
                <Text style={s.detalhe}>{f.detalhe}</Text>
                {f.espera && <Text style={s.espera}>Lista de espera</Text>}
                <Text style={s.link}>{f.link}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={s.rodape} fixed>
          <Text>Gerado em {d.geradoEm} · leia o QR no celular para entrar como esta pessoa</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
