import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"

import { CorpoPDF } from "./corpo-formatado"
import { COR } from "./tema"

/**
 * PDF do documento controlado (Ferramentas › Documentos): cabeçalho com
 * código, revisão e situação em toda página, as partes numeradas e, no fim, o
 * controle de aprovação e o histórico de revisões. O que o sistema preenche
 * (código, revisão, situação, aprovador, histórico) nunca fica de fora.
 */

const CM = 28.35

export const estilosDocumento = StyleSheet.create({
  page: { paddingTop: CM * 3.6, paddingHorizontal: CM * 1.4, paddingBottom: CM * 1.8, fontSize: 10.5, fontFamily: "Helvetica", color: COR.texto },
  cabecalho: {
    position: "absolute",
    top: CM,
    left: CM * 1.4,
    right: CM * 1.4,
    flexDirection: "row",
    borderWidth: 0.75,
    borderColor: COR.linha,
  },
  caixaLogo: { width: 90, padding: 6, justifyContent: "center", alignItems: "center", borderRightWidth: 0.75, borderRightColor: COR.linha },
  logo: { width: 76, height: 38, objectFit: "contain" },
  caixaTitulo: { flex: 1, padding: 6, justifyContent: "center" },
  entidade: { fontSize: 8, color: COR.apoio, marginBottom: 2 },
  tipo: { fontSize: 8, color: COR.apoio },
  titulo: { fontSize: 12, fontFamily: "Helvetica-Bold" },
  caixaDados: { width: 126, padding: 6, justifyContent: "center", borderLeftWidth: 0.75, borderLeftColor: COR.linha, fontSize: 8 },
  dado: { marginBottom: 1.5 },
  forte: { fontFamily: "Helvetica-Bold" },
  parteTitulo: { fontSize: 11.5, fontFamily: "Helvetica-Bold", paddingTop: 8 },
  naoAplicavel: { color: COR.suave, paddingVertical: 4 },
  secao: { fontSize: 10, fontFamily: "Helvetica-Bold", paddingTop: 14, paddingBottom: 4 },
  linha: { flexDirection: "row", fontSize: 8.5, borderBottomWidth: 0.5, borderBottomColor: COR.linhaClara, paddingVertical: 3 },
  colRev: { width: 50 },
  colData: { width: 80 },
  colTexto: { flex: 1 },
  rodape: { position: "absolute", bottom: CM * 0.8, left: CM * 1.4, right: CM * 1.4, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: COR.suave },
  marca: {
    position: "absolute",
    top: 340,
    left: -100,
    right: -100,
    textAlign: "center",
    fontSize: 70,
    fontFamily: "Helvetica-Bold",
    color: COR.linhaClara,
    transform: "rotate(-35deg)",
  },
})

const s = estilosDocumento

export type DadosDocumentoPDF = {
  entidade: string | null
  logo: string | null
  tipo: string
  titulo: string
  codigo: string | null
  revisao: string
  situacao: string
  vigenteDesde: string | null
  /** Nulo: abrange toda a entidade. */
  departamentos: string[] | null
  rodape: string | null
  /** Escrita por cima do texto quando a revisão não está em vigor. */
  marca: string | null
  partes: { titulo: string; texto: string | null; omitida: boolean }[]
  elaborado: string | null
  aprovado: string | null
  assinado: string | null
  historico: { revisao: string; data: string; motivo: string }[]
  geradoEm: string
}

/** Cabeçalho repetido em toda página. Sem `dados`, a caixa do código não aparece. */
export function CabecalhoDocumento(d: { entidade: string | null; logo: string | null; titulo: string; tipo: string | null; dados: (string | null)[] | null }) {
  return (
    <View style={s.cabecalho} fixed>
      {d.logo ? (
        <View style={s.caixaLogo}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do @react-pdf não aceita alt */}
          <Image src={d.logo} style={s.logo} />
        </View>
      ) : null}
      <View style={s.caixaTitulo}>
        {d.entidade ? <Text style={s.entidade}>{d.entidade}</Text> : null}
        <Text style={s.titulo}>{d.titulo}</Text>
        {d.tipo ? <Text style={s.tipo}>{d.tipo}</Text> : null}
      </View>
      {d.dados ? (
        <View style={s.caixaDados}>
          {d.dados
            .filter((x): x is string => Boolean(x))
            .map((x, i) => (
              <Text key={i} style={i === 0 ? [s.dado, s.forte] : s.dado}>
                {x}
              </Text>
            ))}
        </View>
      ) : null}
    </View>
  )
}

export function DocumentoControladoPDF({ d }: { d: DadosDocumentoPDF }) {
  return (
    <Document title={[d.codigo, d.titulo].filter(Boolean).join(" · ")}>
      <Page size="A4" style={s.page}>
        {d.marca ? (
          <Text style={s.marca} fixed>
            {d.marca}
          </Text>
        ) : null}
        <CabecalhoDocumento
          entidade={d.entidade}
          logo={d.logo}
          titulo={d.titulo}
          tipo={d.tipo}
          dados={[d.codigo ?? "Sem código", `Revisão ${d.revisao}`, d.situacao, d.vigenteDesde ? `Desde ${d.vigenteDesde}` : null]}
        />

        <Text style={{ fontSize: 8.5, color: COR.apoio }}>
          {d.departamentos === null
            ? "Abrange toda a entidade"
            : `${d.departamentos.length === 1 ? "Departamento" : "Departamentos"}: ${d.departamentos.join(", ")}`}
        </Text>

        {d.partes.map((p, i) => (
          <View key={i}>
            <Text style={s.parteTitulo} minPresenceAhead={40}>
              {i + 1}. {p.titulo}
            </Text>
            {p.omitida ? <Text style={s.naoAplicavel}>Não se aplica.</Text> : <CorpoPDF corpo={p.texto} espaco={5} />}
          </View>
        ))}

        <Text style={s.secao} minPresenceAhead={50}>
          Controle do documento
        </Text>
        <View style={s.linha}>
          <Text style={{ width: 80 }}>Elaborado por</Text>
          <Text style={s.colTexto}>{d.elaborado ?? "Não informado"}</Text>
        </View>
        <View style={s.linha}>
          <Text style={{ width: 80 }}>Aprovado por</Text>
          <Text style={s.colTexto}>{d.aprovado ?? "Ainda não aprovado"}</Text>
        </View>
        {d.assinado ? (
          <View style={s.linha}>
            <Text style={{ width: 80 }}>Assinado por</Text>
            <Text style={s.colTexto}>{d.assinado}</Text>
          </View>
        ) : null}

        {d.historico.length > 0 ? (
          <Text style={s.secao} minPresenceAhead={50}>
            Histórico de revisões
          </Text>
        ) : null}
        {d.historico.map((h, i) => (
          <View key={i} style={s.linha} wrap={false}>
            <Text style={s.colRev}>{h.revisao}</Text>
            <Text style={s.colData}>{h.data}</Text>
            <Text style={s.colTexto}>{h.motivo}</Text>
          </View>
        ))}

        <View style={s.rodape} fixed>
          <Text style={{ flex: 1, paddingRight: 12 }}>
            {d.rodape ? `${d.rodape}\n` : ""}
            {[d.codigo, `Revisão ${d.revisao}`, `Gerado em ${d.geradoEm}`].filter(Boolean).join(" · ")} · Confira a revisão vigente no sistema
          </Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
