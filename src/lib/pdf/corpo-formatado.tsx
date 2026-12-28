import { Link, StyleSheet, Text, View } from "@react-pdf/renderer"

import { lerCorpo, linkSeguro, marcadoresDaLista, separaDoProximo, type Trecho } from "@/lib/oficio-formatacao"
import { COR } from "./tema"

/**
 * Texto formatado do editor (lib/oficio-formatacao.ts) no PDF: o corpo do
 * ofício e as partes dos documentos controlados.
 */

// Entrelinha do corpo. No @react-pdf 4.5 o lineHeight NÃO é "x vezes o corpo
// da letra": 1.3 dava 23 pt entre linhas numa letra de 11 pt (espaço duplo).
// Medido: 0.9 → ~16 pt, cerca de 1,5 vez a letra, igual à tela (line-height 1.5).
const ENTRELINHA = 0.9
// Respiro entre dois parágrafos com texto (ver separaDoProximo).
const ENTRE_PARAGRAFOS = 7

const s = StyleSheet.create({
  // Espaço em volta de blocos que se dividem entre páginas = PADDING, nunca
  // margem: no @react-pdf, um View com margem que não cabe no resto da página
  // não se divide — vai inteiro para a seguinte e deixa a anterior em branco
  // (ofício 331/2026: a página 1 terminava em "Prezados,").
  paragrafo: { lineHeight: ENTRELINHA },
  titulo: { lineHeight: ENTRELINHA, fontFamily: "Helvetica-Bold", fontSize: 12, marginTop: 4, marginBottom: 2 },
  listaCorpo: { paddingVertical: 3 },
  itemCorpo: { flexDirection: "row", alignItems: "flex-start" },
  marcador: { width: 18, textAlign: "right", marginRight: 5, lineHeight: ENTRELINHA },
  itemTexto: { flex: 1, lineHeight: ENTRELINHA },
})

const RECUO_PT = 28

function fonte(t: Trecho): string {
  if (t.b && t.i) return "Helvetica-BoldOblique"
  if (t.b) return "Helvetica-Bold"
  if (t.i) return "Helvetica-Oblique"
  return "Helvetica"
}

function TrechosPDF({ trechos }: { trechos: Trecho[] }) {
  return (
    <>
      {trechos.map((t, i) => {
        const decoracao = [t.u ? "underline" : "", t.s ? "line-through" : ""].filter(Boolean).join(" ")
        const estilo = {
          fontFamily: fonte(t),
          ...(decoracao ? { textDecoration: decoracao as "underline" } : {}),
        }
        // Tabulação do legado vira espaços (a fonte do PDF não tem o caractere).
        const texto = t.texto.replace(/\t/g, "    ")
        const link = linkSeguro(t.link)
        return link ? (
          <Link key={i} src={link} style={{ ...estilo, color: COR.info }}>
            {texto}
          </Link>
        ) : (
          <Text key={i} style={estilo}>
            {texto}
          </Text>
        )
      })}
    </>
  )
}

export function CorpoPDF({ corpo, espaco = 18 }: { corpo: string | null; /** Respiro acima e abaixo do texto. */ espaco?: number }) {
  const blocos = lerCorpo(corpo)
  if (!blocos.length) return null
  return (
    <View style={{ paddingVertical: espaco }}>
      {blocos.map((b, i) => {
        if (b.tipo === "lista") {
          const marcadores = marcadoresDaLista(b)
          return (
            <View key={i} style={s.listaCorpo}>
              {b.itens.map((it, j) => (
                <View key={j} style={[s.itemCorpo, { paddingLeft: 10 + it.nivel * 18 }]}>
                  <Text style={s.marcador}>{marcadores[j]}</Text>
                  <Text style={s.itemTexto}>
                    <TrechosPDF trechos={it.trechos} />
                  </Text>
                </View>
              ))}
            </View>
          )
        }
        if (b.tipo === "titulo") {
          return (
            <Text key={i} style={[s.titulo, b.alinhamento ? { textAlign: b.alinhamento } : {}]}>
              <TrechosPDF trechos={b.trechos.map((t) => ({ ...t, b: true }))} />
            </Text>
          )
        }
        return (
          <Text
            key={i}
            style={[
              s.paragrafo,
              b.alinhamento ? { textAlign: b.alinhamento } : {},
              b.recuo ? { marginLeft: b.recuo * RECUO_PT } : {},
              separaDoProximo(blocos, i) ? { marginBottom: ENTRE_PARAGRAFOS } : {},
            ]}
          >
            {b.trechos.length ? <TrechosPDF trechos={b.trechos} /> : " "}
          </Text>
        )
      })}
    </View>
  )
}
