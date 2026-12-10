import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"

import type { FaixasHE } from "@/lib/faixas-he"
import type { AnoConsolidado } from "@/lib/ponto-consolidado"
import { hh, rotuloMesCurto } from "@/lib/ponto-relatorio-geral"
import { COR } from "./tema"

/**
 * Consolidado das horas extras em PDF (02/12/2026): uma página com o volume
 * por mês e por faixa e outra com quem realizou (pessoa × mês, as duas faixas
 * na mesma célula). Paisagem; um bloco por ano.
 */

const CM = 28.35
const COR1 = COR.marca
const COR2 = COR.atencao

const s = StyleSheet.create({
  page: { padding: CM * 1.2, paddingBottom: CM * 1.8, fontSize: 9, fontFamily: "Helvetica", color: COR.texto },
  logoBox: { alignItems: "center", marginBottom: 4 },
  logo: { width: 90, objectFit: "contain" },
  org: { textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 10.5 },
  titulo: { textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 14, marginTop: 6 },
  subtitulo: { textAlign: "center", color: COR.apoio, fontSize: 9.5, marginTop: 4, marginBottom: 8 },
  resumo: { flexDirection: "row", borderWidth: 0.5, borderColor: COR.linha, padding: 6, marginBottom: 4 },
  resumoItem: { flex: 1, paddingRight: 6 },
  resumoRotulo: { fontSize: 7.5, color: COR.apoio },
  resumoValor: { fontFamily: "Helvetica-Bold", fontSize: 12, marginVertical: 3 },
  secao: { fontFamily: "Helvetica-Bold", fontSize: 11, marginTop: 8, marginBottom: 4, color: COR1 },
  nota: { fontSize: 7.5, color: COR.apoio, marginBottom: 3 },
  linha: { flexDirection: "row", alignItems: "center", borderBottomWidth: 0.5, borderColor: COR.linhaClara, paddingVertical: 2 },
  cabeca: { flexDirection: "row", borderBottomWidth: 1, borderColor: COR.apagado, paddingVertical: 2, fontFamily: "Helvetica-Bold", fontSize: 7.5 },
  total: { flexDirection: "row", alignItems: "center", borderTopWidth: 1, borderColor: COR.apagado, paddingVertical: 2.5, fontFamily: "Helvetica-Bold" },
  mes: { width: 60 },
  num: { width: 62, textAlign: "right" },
  barras: { flex: 1, flexDirection: "row", marginLeft: 14, height: 9 },
  nome: { width: 150, fontSize: 7.5 },
  cel: { flex: 1, textAlign: "right", fontSize: 7, lineHeight: 1.1 },
  celTotal: { width: 44, textAlign: "right", fontSize: 7.5 },
  rodape: {
    position: "absolute",
    bottom: CM,
    left: CM * 1.2,
    right: CM * 1.2,
    fontSize: 7.5,
    color: COR.suave,
    flexDirection: "row",
    justifyContent: "space-between",
  },
})

// O espaço guarda a linha da faixa: só a cor não distingue na impressão em preto e branco.
const ou = (v: number) => (v > 0 ? hh(v) : " ")

function Resumo({ rotulo, valor, nota }: { rotulo: string; valor: string; nota?: string }) {
  return (
    <View style={s.resumoItem}>
      <Text style={s.resumoRotulo}>{rotulo}</Text>
      <Text style={s.resumoValor}>{valor}</Text>
      {nota ? <Text style={s.resumoRotulo}>{nota}</Text> : null}
    </View>
  )
}

export function ConsolidadoHorasExtrasPDF({
  anos,
  faixas,
  de,
  ate,
  recorte,
  entidade,
  logoDataUri,
  geradoEm,
}: {
  anos: AnoConsolidado[]
  faixas: FaixasHE
  de: string
  ate: string
  recorte: string
  entidade: string
  logoDataUri: string | null
  geradoEm: string
}) {
  const f1 = faixas["70"]
  const f2 = faixas["100"]
  const gerado = new Date(geradoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })
  const pct = (v: number, total: number) => (total > 0 ? `${Math.round((v / total) * 100)}% do total` : "")
  const rodape = (
    <View style={s.rodape} fixed>
      <Text>Gerado pelo Confluir em {gerado}. Documento interno do departamento de pessoal.</Text>
      <Text render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} />
    </View>
  )
  return (
    <Document title={`Consolidado das horas extras — ${rotuloMesCurto(de)} a ${rotuloMesCurto(ate)}`}>
      {(anos.length ? anos : [null]).map((a, i) => {
        const maior = Math.max(1, ...(a?.meses ?? []).map((m) => m.total))
        const pico = a?.meses.reduce<AnoConsolidado["meses"][number] | null>((m, x) => (!m || x.total > m.total ? x : m), null)
        return (
          <Page key={a?.ano ?? "vazio"} size="A4" orientation="landscape" style={s.page}>
            {i === 0 && logoDataUri ? (
              <View style={s.logoBox}>
                {/* eslint-disable-next-line jsx-a11y/alt-text */}
                <Image style={s.logo} src={logoDataUri} />
              </View>
            ) : null}
            <Text style={s.org}>{entidade}</Text>
            <Text style={s.titulo}>Consolidado das horas extras{a && anos.length > 1 ? ` — ${a.ano}` : ""}</Text>
            <Text style={s.subtitulo}>
              {rotuloMesCurto(de)} a {rotuloMesCurto(ate)} · {recorte}
            </Text>
            {!a ? (
              <Text>Nenhum registro de ponto no período e no filtro escolhidos.</Text>
            ) : (
              <>
                <View style={s.resumo}>
                  <Resumo rotulo="Horas extras realizadas" valor={hh(a.total)} nota={`${a.meses.length} mês(es)`} />
                  <Resumo rotulo={`A ${f1}`} valor={hh(a.horas.f1)} nota={pct(a.horas.f1, a.total)} />
                  <Resumo rotulo={`A ${f2}`} valor={hh(a.horas.f2)} nota={pct(a.horas.f2, a.total)} />
                  <Resumo rotulo="Quem realizou" valor={`${a.pessoas.length} pessoa(s)`} />
                  <Resumo rotulo="Média por mês" valor={hh(a.meses.length ? a.total / a.meses.length : 0)} />
                  <Resumo rotulo="Mês de maior volume" valor={pico && pico.total > 0 ? rotuloMesCurto(pico.competencia) : "—"} nota={pico && pico.total > 0 ? hh(pico.total) : undefined} />
                </View>
                <Text style={s.nota}>
                  Horas em horas e minutos, como gravadas no registro do mês de cada pessoa. Entram só as faixas com saldo positivo no
                  mês: faltas e atrasos já descontados dentro do próprio mês, e mês negativo não abate horas de outro mês nem de outra
                  pessoa.
                  {a.negativas.total < 0
                    ? ` Conciliação com o Relatório do ponto, que soma tudo junto: ${hh(a.total)} positivas − ${hh(-a.negativas.total)} devidas (meses negativos) = ${hh(a.liquido)} líquidas.`
                    : ""}
                </Text>

                <Text style={s.secao}>Volume por mês e por faixa</Text>
                <View style={s.cabeca}>
                  <Text style={s.mes}>Mês</Text>
                  <Text style={[s.num, { color: COR1 }]}>{f1}</Text>
                  <Text style={[s.num, { color: COR2 }]}>{f2}</Text>
                  <Text style={s.num}>Total</Text>
                  <Text style={s.num}>Pessoas</Text>
                  <Text style={{ flex: 1, marginLeft: 14 }}> </Text>
                </View>
                {a.meses.map((m) => (
                  <View key={m.competencia} style={s.linha} wrap={false}>
                    <Text style={s.mes}>{rotuloMesCurto(m.competencia)}</Text>
                    <Text style={s.num}>{hh(m.horas.f1)}</Text>
                    <Text style={s.num}>{hh(m.horas.f2)}</Text>
                    <Text style={[s.num, { fontFamily: "Helvetica-Bold" }]}>{hh(m.total)}</Text>
                    <Text style={s.num}>{m.pessoas}</Text>
                    <View style={s.barras}>
                      {m.horas.f1 > 0 ? <View style={{ width: `${(m.horas.f1 / maior) * 100}%`, backgroundColor: COR1 }} /> : null}
                      {m.horas.f2 > 0 ? <View style={{ width: `${(m.horas.f2 / maior) * 100}%`, backgroundColor: COR2 }} /> : null}
                    </View>
                  </View>
                ))}
                <View style={s.total} wrap={false}>
                  <Text style={s.mes}>Total</Text>
                  <Text style={s.num}>{hh(a.horas.f1)}</Text>
                  <Text style={s.num}>{hh(a.horas.f2)}</Text>
                  <Text style={s.num}>{hh(a.total)}</Text>
                  <Text style={s.num}>{a.pessoas.length}</Text>
                </View>

                {a.pessoas.length > 0 && (
                  <View break>
                    <Text style={s.secao}>Quem realizou</Text>
                    <Text style={s.nota}>
                      De quem fez mais horas para quem fez menos. Em cada mês, a linha de cima é a faixa de {f1} e a de baixo, em outra
                      cor, a de {f2}.
                    </Text>
                    <View style={s.cabeca} fixed>
                      <Text style={s.nome}>Funcionário</Text>
                      {a.meses.map((m) => (
                        <Text key={m.competencia} style={s.cel}>
                          {rotuloMesCurto(m.competencia).slice(0, 3)}
                        </Text>
                      ))}
                      <Text style={[s.celTotal, { color: COR1 }]}>{f1}</Text>
                      <Text style={[s.celTotal, { color: COR2 }]}>{f2}</Text>
                      <Text style={s.celTotal}>Total</Text>
                    </View>
                    {a.pessoas.map((p) => (
                      <View key={p.funcionarioId} style={[s.linha, { paddingVertical: 1 }]} wrap={false}>
                        <Text style={s.nome}>{p.nome}</Text>
                        {a.meses.map((m) => {
                          const c = p.porMes[m.competencia]
                          return (
                            <View key={m.competencia} style={s.cel}>
                              <Text style={{ color: COR1 }}>{ou(c?.f1 ?? 0)}</Text>
                              <Text style={{ color: COR2 }}>{ou(c?.f2 ?? 0)}</Text>
                            </View>
                          )
                        })}
                        <Text style={[s.celTotal, { color: COR1 }]}>{ou(p.horas.f1)}</Text>
                        <Text style={[s.celTotal, { color: COR2 }]}>{ou(p.horas.f2)}</Text>
                        <Text style={[s.celTotal, { fontFamily: "Helvetica-Bold" }]}>{hh(p.total)}</Text>
                      </View>
                    ))}
                    <View style={s.total} wrap={false}>
                      <Text style={s.nome}>Total</Text>
                      {a.meses.map((m) => (
                        <View key={m.competencia} style={s.cel}>
                          <Text style={{ color: COR1 }}>{ou(m.horas.f1)}</Text>
                          <Text style={{ color: COR2 }}>{ou(m.horas.f2)}</Text>
                        </View>
                      ))}
                      <Text style={[s.celTotal, { color: COR1 }]}>{hh(a.horas.f1)}</Text>
                      <Text style={[s.celTotal, { color: COR2 }]}>{hh(a.horas.f2)}</Text>
                      <Text style={s.celTotal}>{hh(a.total)}</Text>
                    </View>
                  </View>
                )}
              </>
            )}
            {rodape}
          </Page>
        )
      })}
    </Document>
  )
}
