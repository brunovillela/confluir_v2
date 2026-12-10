import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"

import type { DossiePonto } from "@/lib/db/ponto-fiscalizacao"
import type { FaixasHE } from "@/lib/faixas-he"
import { hhmm } from "@/lib/horas"
import { COR } from "./tema"

/**
 * DOSSIÊ DO PONTO PARA FISCALIZAÇÃO (Onda 5 — 29/11/2026): uma pessoa por
 * página (ou mais), com as marcações tratadas, as batidas originais do
 * relógio, os ajustes, as justificativas, as horas e a ciência.
 */

const CM = 28.35
const s = StyleSheet.create({
  page: { padding: CM * 1.3, paddingBottom: CM * 1.9, fontSize: 8.5, fontFamily: "Helvetica", color: COR.texto },
  logoBox: { alignItems: "center", marginBottom: 4 },
  logo: { width: 80, objectFit: "contain" },
  org: { textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 10 },
  titulo: { textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 13, marginTop: 4 },
  subtitulo: { textAlign: "center", color: COR.apoio, fontSize: 9, marginTop: 3, marginBottom: 8 },
  ficha: { borderWidth: 0.5, borderColor: COR.linha, padding: 6, marginBottom: 6, flexDirection: "row", flexWrap: "wrap" },
  fichaItem: { width: "33%", marginBottom: 3 },
  fichaRotulo: { fontSize: 7, color: COR.suave },
  fichaValor: { fontFamily: "Helvetica-Bold", fontSize: 9 },
  secao: { fontFamily: "Helvetica-Bold", fontSize: 10, marginTop: 8, marginBottom: 3, color: COR.marca },
  nota: { fontSize: 7.5, color: COR.apoio, marginBottom: 3 },
  linha: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: COR.linhaClara, paddingVertical: 1.5 },
  cabeca: { flexDirection: "row", borderBottomWidth: 1, borderColor: COR.apagado, paddingVertical: 2, fontFamily: "Helvetica-Bold", fontSize: 7.5 },
  cData: { width: 70 },
  cFlex: { flex: 1 },
  cCurta: { width: 90 },
  rodape: { position: "absolute", bottom: CM, left: CM * 1.3, right: CM * 1.3, fontSize: 7, color: COR.suave, flexDirection: "row", justifyContent: "space-between" },
})

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"]
const dia = (d: string) => `${SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const dataHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"
const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`
const diaMarcado = (x: { ocorrencia: string | null; marcacoes: string[] } | null) =>
  !x ? "(sem o dia)" : [x.marcacoes.join(" ") || "sem marcação", x.ocorrencia ? `(${x.ocorrencia})` : ""].filter(Boolean).join(" ")
const SITUACAO: Record<string, string> = { enviada: "a decidir", aprovada: "aprovada", recusada: "recusada" }

function Item({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={s.fichaItem}>
      <Text style={s.fichaRotulo}>{rotulo}</Text>
      <Text style={s.fichaValor}>{valor}</Text>
    </View>
  )
}

function Dossie({ d, faixas }: { d: DossiePonto; faixas: FaixasHE }) {
  const batidasPorDia = new Map<string, string[]>()
  for (const b of d.batidas) batidasPorDia.set(b.data, [...(batidasPorDia.get(b.data) ?? []), b.hora])
  return (
    <>
      <View style={s.ficha}>
        <Item rotulo="Funcionário" valor={d.nome} />
        <Item rotulo="Matrícula" valor={d.matricula ?? "—"} />
        <Item rotulo="Cargo" valor={d.cargo ?? "—"} />
        <Item rotulo="Admissão" valor={d.admissao ? d.admissao.split("-").reverse().join("/") : "—"} />
        <Item rotulo="PIS no relógio" valor={d.pis.join(", ") || "—"} />
        <Item rotulo="Mês" valor={d.remessa} />
      </View>

      <Text style={s.secao}>1. Espelho do mês (marcações tratadas)</Text>
      <Text style={s.nota}>&quot;Ajustado&quot;: o dia foi corrigido à mão — o antes e o depois estão na seção 3. A coluna Relógio traz as batidas originais do AFD.</Text>
      <View style={s.cabeca}>
        <Text style={s.cData}>Dia</Text>
        <Text style={s.cFlex}>Marcações / ocorrência</Text>
        <Text style={s.cFlex}>Relógio (original)</Text>
        <Text style={{ width: 50 }}>Situação</Text>
      </View>
      {d.dias.map((x) => (
        <View key={x.data} style={s.linha} wrap={false}>
          <Text style={s.cData}>{dia(x.data)}</Text>
          <Text style={s.cFlex}>{diaMarcado(x)}</Text>
          <Text style={s.cFlex}>{(batidasPorDia.get(x.data) ?? []).join(" ") || (d.batidas.length ? "—" : "")}</Text>
          <Text style={{ width: 50 }}>{x.ajustado ? "ajustado" : ""}</Text>
        </View>
      ))}
      {!d.batidas.length && <Text style={s.nota}>Sem batidas do AFD neste mês: as marcações vieram do espelho do relógio (PDF) ou do relatório importado.</Text>}

      <Text style={s.secao} minPresenceAhead={40}>2. Horas</Text>
      <Text>
        Realizadas: {hhmm(d.horas.he70)} a {faixas["70"]} · {hhmm(d.horas.he100)} a {faixas["100"]}
        {d.horas.saldo70 !== null || d.horas.saldo100 !== null ? ` · banco no fim do mês: ${hhmm(d.horas.saldo70 ?? 0)} a ${faixas["70"]}, ${hhmm(d.horas.saldo100 ?? 0)} a ${faixas["100"]}` : ""}
      </Text>
      {d.he && (
        <Text>
          Hora extra autorizada antes (autorização prévia): {hm(d.he.antesMin)} · autorizada depois (justificativa aprovada): {hm(d.he.depoisMin)} ·
          não autorizada: {hm(d.he.naoMin)}. Estes grupos saem das marcações dia a dia com as regras de hoje e só contam a hora a mais; as
          realizadas acima são as gravadas no registro (o líquido do mês, com atrasos abatidos).
        </Text>
      )}

      <Text style={s.secao} minPresenceAhead={40}>3. Tratamentos (ajustes das marcações)</Text>
      {d.ajustes.length === 0 ? (
        <Text style={s.nota}>Nenhum ajuste: o espelho é o que o relógio registrou.</Text>
      ) : (
        <>
          <View style={s.cabeca}>
            <Text style={s.cData}>Dia</Text>
            <Text style={s.cFlex}>Antes » depois</Text>
            <Text style={s.cFlex}>Motivo</Text>
            <Text style={s.cCurta}>Por / quando</Text>
          </View>
          {d.ajustes.map((a, i) => (
            <View key={i} style={s.linha} wrap={false}>
              <Text style={s.cData}>{dia(a.data)}</Text>
              <Text style={s.cFlex}>
                {a.tipo === "conferido" ? "conferido como está" : `${diaMarcado(a.antes)} » ${diaMarcado(a.depois)}`}
              </Text>
              <Text style={s.cFlex}>{a.motivo ?? "—"}</Text>
              <Text style={s.cCurta}>
                {a.porNome ?? "—"}
                {"\n"}
                {dataHora(a.em)}
              </Text>
            </View>
          ))}
        </>
      )}

      <Text style={s.secao} minPresenceAhead={40}>4. Justificativas do funcionário</Text>
      {d.justificativas.length === 0 ? (
        <Text style={s.nota}>Nenhuma justificativa neste mês.</Text>
      ) : (
        d.justificativas.map((j, i) => (
          <View key={i} style={[s.linha, { flexDirection: "column" }]} wrap={false}>
            <Text>
              <Text style={{ fontFamily: "Helvetica-Bold" }}>{dia(j.data)}</Text> — {j.ocorrencias.join("; ")}
            </Text>
            <Text>
              Motivo: {j.motivo}
              {j.texto ? ` — "${j.texto}"` : ""}
              {j.comComprovante ? " (com comprovante)" : ""}
              {j.foraDoPrazo ? " · enviada fora do prazo" : ""}
            </Text>
            <Text style={{ color: COR.apoio }}>
              Decisão: {SITUACAO[j.situacao] ?? j.situacao}
              {j.decididaPor ? ` por ${j.decididaPor} em ${dataHora(j.decididaEm)}` : ""}
              {j.obs ? ` — ${j.obs}` : ""}
            </Text>
          </View>
        ))
      )}

      <Text style={s.secao} minPresenceAhead={40}>5. Ciência do funcionário</Text>
      {!d.ciencia || d.ciencia.historico.length === 0 ? (
        <Text style={s.nota}>{d.ciencia ? "Sem resposta do funcionário." : "Espelho não liberado pelo sistema novo (sem ciência eletrônica)."}</Text>
      ) : (
        <>
          <Text>Situação: {d.ciencia.rotulo}</Text>
          {[...d.ciencia.historico].reverse().map((h) => (
            <View key={h.id} style={[s.linha, { flexDirection: "column" }]} wrap={false}>
              <Text>
                {dataHora(h.respondidoEm)} — {h.resposta === "concordo" ? "de acordo" : "contestou"}
                {h.motivo ? `: "${h.motivo}"` : ""} · código do espelho {h.hash.slice(0, 12)}…
              </Text>
              {h.respostaGestao && (
                <Text style={{ color: COR.apoio }}>
                  Resposta do Pessoal ({h.decisao === "aceita" ? "aceita" : h.decisao === "mantida" ? "espelho mantido" : h.decisao}, {dataHora(h.decididoEm)}): {h.respostaGestao}
                </Text>
              )}
            </View>
          ))}
        </>
      )}
    </>
  )
}

export function DossiePontoPDF({
  dossies,
  remessa,
  entidade,
  logoDataUri,
  geradoEm,
  geradoPor,
  faixas,
  titulo = "Controle de ponto — dossiê do mês",
}: {
  /** O espelho do próprio funcionário (Meu perfil) usa outro título. */
  titulo?: string
  dossies: DossiePonto[]
  remessa: string
  entidade: string
  logoDataUri: string | null
  geradoEm: string
  geradoPor: string
  faixas: FaixasHE
}) {
  const gerado = dataHora(geradoEm)
  return (
    <Document title={`${titulo} — ${remessa}`}>
      {dossies.map((d) => (
        <Page key={d.registroId} size="A4" style={s.page}>
          {logoDataUri ? (
            <View style={s.logoBox}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image style={s.logo} src={logoDataUri} />
            </View>
          ) : null}
          <Text style={s.org}>{entidade}</Text>
          <Text style={s.titulo}>{titulo}</Text>
          <Text style={s.subtitulo}>
            {d.nome} · {remessa}
          </Text>
          <Dossie d={d} faixas={faixas} />
          <View style={s.rodape} fixed>
            <Text>
              Gerado em {gerado} por {geradoPor}
            </Text>
            <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
          </View>
        </Page>
      ))}
    </Document>
  )
}
