import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import { COR } from "./tema"

/**
 * Parecer da comissão de verificação de poderes (Fase 9): o que a comissão
 * lê antes da instalação da plenária — quem está credenciado, por papel e
 * por base, quantos votam, os casos julgados e os pendentes — com linha
 * para a assinatura de cada membro.
 */

export type LinhaPDF = { rotulo: string; presenciais: number; aDistancia: number; votam: number }
export type CasoPDF = { numero: number; tipo: string; pessoa: string; pedido: string; situacao: string; decisao: string | null }

export type DadosParecerPDF = {
  entidade: string
  congresso: string
  periodo: string | null
  local: string | null
  credenciados: number
  votam: number
  semCredencial: number
  trocas: number
  porPapel: LinhaPDF[]
  porBase: LinhaPDF[]
  casos: CasoPDF[]
  parecer: string | null
  comissao: string[]
  lidoEm: string | null
  geradoEm: string
}

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica", color: COR.texto },
  topo: { fontSize: 9, color: COR.apoio },
  titulo: { fontSize: 15, fontFamily: "Helvetica-Bold", marginTop: 6 },
  sub: { fontSize: 10, color: COR.apoio, marginTop: 3 },
  secao: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 14, marginBottom: 5 },
  cab: { flexDirection: "row", borderBottomWidth: 1, borderColor: COR.texto, paddingBottom: 3 },
  linha: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: COR.linha, paddingVertical: 3 },
  rotulo: { flex: 1 },
  num: { width: 70, textAlign: "right" },
  caso: { width: 60 },
  pessoa: { width: 140 },
  pedido: { width: 110 },
  dec: { flex: 1 },
  bold: { fontFamily: "Helvetica-Bold" },
  texto: { lineHeight: 1.4 },
  assinatura: { marginTop: 26, width: 240, borderTopWidth: 0.5, borderColor: COR.texto, paddingTop: 3, fontSize: 9 },
  rodape: { position: "absolute", bottom: 20, left: 40, right: 40, fontSize: 8, color: COR.suave, flexDirection: "row", justifyContent: "space-between" },
})

function Tabela({ linhas }: { linhas: LinhaPDF[] }) {
  const dist = linhas.some((l) => l.aDistancia)
  return (
    <View>
      <View style={s.cab}>
        <Text style={s.rotulo}> </Text>
        <Text style={[s.num, s.bold]}>Presenciais</Text>
        {dist && <Text style={[s.num, s.bold]}>A distância</Text>}
        <Text style={[s.num, s.bold]}>Votam</Text>
      </View>
      {linhas.map((l) => (
        <View key={l.rotulo} style={s.linha} wrap={false}>
          <Text style={s.rotulo}>{l.rotulo}</Text>
          <Text style={s.num}>{l.presenciais}</Text>
          {dist && <Text style={s.num}>{l.aDistancia}</Text>}
          <Text style={s.num}>{l.votam}</Text>
        </View>
      ))}
    </View>
  )
}

export function ParecerPoderesPDF({ d }: { d: DadosParecerPDF }) {
  const julgados = d.casos.filter((c) => c.situacao !== "Aguardando julgamento")
  const pendentes = d.casos.filter((c) => c.situacao === "Aguardando julgamento")
  return (
    <Document title="Parecer da comissão de verificação de poderes">
      <Page size="A4" style={s.page}>
        <Text style={s.topo}>{d.entidade}</Text>
        <Text style={s.titulo}>Parecer da comissão de verificação de poderes</Text>
        <Text style={s.sub}>
          {d.congresso}
          {d.periodo ? ` · ${d.periodo}` : ""}
          {d.local ? ` · ${d.local}` : ""}
        </Text>

        <Text style={s.secao}>Credenciais</Text>
        <Text style={s.texto}>
          {d.credenciados} pessoa(s) credenciada(s), das quais {d.votam} com direito a voto neste momento. {d.semCredencial} confirmada(s) ainda sem credencial.
          {d.trocas ? ` ${d.trocas} titular(es) substituído(s) por suplente.` : ""}
        </Text>

        {d.porPapel.length > 0 && (
          <>
            <Text style={s.secao}>Por papel</Text>
            <Tabela linhas={d.porPapel} />
          </>
        )}
        {d.porBase.length > 0 && (
          <>
            <Text style={s.secao}>Por base</Text>
            <Tabela linhas={d.porBase} />
          </>
        )}

        <Text style={s.secao}>Casos julgados · {julgados.length}</Text>
        {julgados.length ? (
          <View>
            <View style={s.cab}>
              <Text style={[s.caso, s.bold]}>Caso</Text>
              <Text style={[s.pessoa, s.bold]}>Pessoa</Text>
              <Text style={[s.pedido, s.bold]}>Pedido</Text>
              <Text style={[s.dec, s.bold]}>Decisão</Text>
            </View>
            {julgados.map((c) => (
              <View key={c.numero} style={s.linha} wrap={false}>
                <Text style={s.caso}>
                  {c.numero} · {c.tipo}
                </Text>
                <Text style={s.pessoa}>{c.pessoa}</Text>
                <Text style={s.pedido}>{c.pedido}</Text>
                <Text style={s.dec}>
                  {c.situacao}
                  {c.decisao ? `: ${c.decisao}` : ""}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text>Nenhum.</Text>
        )}
        {pendentes.length > 0 && (
          <>
            <Text style={s.secao}>Aguardando julgamento · {pendentes.length}</Text>
            {pendentes.map((c) => (
              <Text key={c.numero}>
                Caso {c.numero} · {c.tipo} · {c.pessoa} · {c.pedido}
              </Text>
            ))}
          </>
        )}

        {d.parecer && (
          <>
            <Text style={s.secao}>Parecer</Text>
            <Text style={s.texto}>{d.parecer}</Text>
          </>
        )}

        {d.comissao.length > 0 && (
          <View wrap={false}>
            <Text style={s.secao}>Comissão</Text>
            {d.comissao.map((m) => (
              <Text key={m} style={s.assinatura}>
                {m}
              </Text>
            ))}
          </View>
        )}

        <View style={s.rodape} fixed>
          <Text>{d.lidoEm ? `Lido na plenária em ${d.lidoEm}` : `Gerado em ${d.geradoEm}`}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
