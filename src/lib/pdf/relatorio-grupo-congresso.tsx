import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer"
import { COR } from "./tema"

/**
 * Relatório do grupo de discussão (Fase 12, papel como reserva): o que o
 * grupo fez com cada proposta do eixo — apreciação com a contagem, os
 * apontamentos (acréscimo, supressão, alteração, dissenso) e as propostas
 * novas — com espaço para a assinatura da coordenação e da relatoria. Serve
 * para imprimir, assinar e anexar de volta como prova.
 *
 * Armadilhas do @react-pdf: nada de lineHeight na Page e nada de margem em
 * View que quebra de página (o espaçamento vai no Text ou em View wrap=false).
 */

export type PropostaGrupoPDF = {
  numero: number
  origem: string
  situacao: string
  texto: string
  apreciacao: string | null
  apontamentos: { tipo: string; texto: string; autor: string | null }[]
}

export type DadosRelatorioGrupoPDF = {
  entidade: string | null
  congresso: string
  grupo: string
  eixo: string | null
  sala: string | null
  geradoEm: string
  entregue: string | null
  funcoes: { funcao: string; nome: string }[]
  propostas: PropostaGrupoPDF[]
  gerais: { tipo: string; texto: string; autor: string | null }[]
}

const s = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 44, paddingHorizontal: 40, fontSize: 10, fontFamily: "Helvetica", color: COR.texto },
  entidade: { fontSize: 9, color: COR.apoio },
  titulo: { fontSize: 17, fontFamily: "Helvetica-Bold", marginTop: 6 },
  sub: { fontSize: 10, color: COR.apoio, marginTop: 3 },
  h2: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 16, marginBottom: 6, color: COR.atencao },
  cabProposta: { fontFamily: "Helvetica-Bold", marginTop: 10 },
  meta: { fontSize: 8, color: COR.suave, marginTop: 2 },
  texto: { lineHeight: 1.35, marginTop: 3 },
  resultado: { fontSize: 9, fontFamily: "Helvetica-Bold", marginTop: 3 },
  apont: { fontSize: 9, lineHeight: 1.3, marginTop: 2, paddingLeft: 10 },
  assinaturas: { flexDirection: "row", flexWrap: "wrap", marginTop: 30 },
  assinatura: { width: "45%", marginRight: "5%", marginTop: 26, borderTopWidth: 0.8, borderColor: COR.texto, paddingTop: 3, fontSize: 9 },
  rodape: { position: "absolute", bottom: 16, left: 40, right: 40, fontSize: 7, color: COR.apagado, flexDirection: "row", justifyContent: "space-between" },
})

function Apontamentos({ itens }: { itens: PropostaGrupoPDF["apontamentos"] }) {
  return (
    <>
      {itens.map((a, i) => (
        <Text key={i} style={s.apont}>
          • {a.tipo}: {a.texto}
          {a.autor ? ` (${a.autor})` : ""}
        </Text>
      ))}
    </>
  )
}

export function RelatorioGrupoPDF({ d }: { d: DadosRelatorioGrupoPDF }) {
  const nomes = d.funcoes.length > 0 ? d.funcoes : [{ funcao: "Coordenação", nome: "" }, { funcao: "Relatoria", nome: "" }]
  return (
    <Document title={`Relatório do grupo — ${d.grupo}`}>
      <Page size="A4" style={s.page}>
        {d.entidade && <Text style={s.entidade}>{d.entidade}</Text>}
        <Text style={s.titulo}>Relatório do grupo · {d.grupo}</Text>
        <Text style={s.sub}>
          {d.congresso}
          {d.eixo ? ` · Eixo: ${d.eixo}` : ""}
          {d.sala ? ` · ${d.sala}` : ""}
        </Text>
        {d.funcoes.length > 0 && <Text style={s.meta}>{d.funcoes.map((f) => `${f.funcao}: ${f.nome}`).join(" · ")}</Text>}
        <Text style={s.meta}>{d.entregue ? `Relatório entregue no sistema em ${d.entregue}.` : "Relatório ainda não entregue no sistema."}</Text>

        <Text style={s.h2}>Propostas</Text>
        {d.propostas.length === 0 && <Text>Nenhuma proposta para este grupo.</Text>}
        {d.propostas.map((p) => (
          <View key={p.numero}>
            <View wrap={false}>
              <Text style={s.cabProposta}>Proposta {p.numero}</Text>
              <Text style={s.meta}>
                {p.origem} · {p.situacao}
              </Text>
            </View>
            <Text style={s.texto}>{p.texto}</Text>
            <Text style={s.resultado}>{p.apreciacao ?? "Sem apreciação registrada."}</Text>
            <Apontamentos itens={p.apontamentos} />
          </View>
        ))}

        {d.gerais.length > 0 && (
          <>
            <Text style={s.h2}>Apontamentos gerais</Text>
            <Apontamentos itens={d.gerais} />
          </>
        )}

        <View wrap={false} style={s.assinaturas}>
          {nomes.map((f, i) => (
            <Text key={i} style={s.assinatura}>
              {f.funcao}
              {f.nome ? ` — ${f.nome}` : ""}
            </Text>
          ))}
        </View>

        <View style={s.rodape} fixed>
          <Text>Gerado em {d.geradoEm} · confira com a folha assinada</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
