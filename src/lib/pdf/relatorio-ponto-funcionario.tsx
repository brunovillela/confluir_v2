import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"

import type { RelatorioPontoFuncionario } from "@/lib/db/ponto-relatorio"
import type { UsoForaRelatorio } from "@/lib/db/uso-fora-expediente"
import { CATEGORIAS_FORA, LIMITE_AVISO_MES_MIN, TOLERANCIA_DIARIA_MIN, textoMinutos } from "@/lib/uso-fora-expediente"
import { hhmm as hhmmTela } from "@/lib/horas"
import { motivoAcerto } from "@/lib/ponto-acertos"
import { rotuloAteMes, textoVariacao as variacaoTela, variacaoPct } from "@/lib/ponto-comparacao"
import { COR } from "./tema"

/** Relatório do ponto de um funcionário (16/11/2026): anos lado a lado, alertas e mês a mês. */

const CM = 28.35

// A Helvetica do PDF não tem o sinal "−" (U+2212) que a tela usa: hífen.
const hifen = (t: string) => t.replace(/−/g, "-")
const hhmm = (v: number) => hifen(hhmmTela(v))
const textoVariacao = (p: number | null) => hifen(variacaoTela(p))

const s = StyleSheet.create({
  page: { padding: CM * 1.3, paddingBottom: CM * 1.8, fontSize: 9, fontFamily: "Helvetica", color: COR.texto, lineHeight: 1.4 },
  logoBox: { alignItems: "center", marginBottom: 4 },
  logo: { width: 100, objectFit: "contain" },
  org: { textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 10.5 },
  titulo: { textAlign: "center", fontFamily: "Helvetica-Bold", fontSize: 14, marginTop: 8 },
  subtitulo: { textAlign: "center", color: COR.apoio, fontSize: 9.5, marginBottom: 10 },
  ficha: { flexDirection: "row", flexWrap: "wrap", borderWidth: 0.5, borderColor: COR.linha, padding: 6, marginBottom: 6 },
  fichaItem: { width: "33.3%", marginBottom: 2 },
  fichaRotulo: { fontSize: 7.5, color: COR.apoio },
  secao: { fontFamily: "Helvetica-Bold", fontSize: 11, marginTop: 10, marginBottom: 4, color: COR.marca },
  subsecao: { fontFamily: "Helvetica-Bold", fontSize: 9.5, marginTop: 6, marginBottom: 2 },
  nota: { fontSize: 8, color: COR.apoio, marginBottom: 4 },
  linha: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: COR.linhaClara, paddingVertical: 1.5 },
  cabeca: { flexDirection: "row", borderBottomWidth: 1, borderColor: COR.apagado, paddingVertical: 2, fontFamily: "Helvetica-Bold", fontSize: 8 },
  rotulo: { flex: 1 },
  num: { width: 70, textAlign: "right" },
  numEstreito: { width: 48, textAlign: "right" },
  // Mês a mês: 11 colunas (pagas por faixa e valor pago, 28/11/2026).
  numMes: { width: 41, textAlign: "right" },
  alerta: { marginLeft: 8, marginBottom: 1 },
  rodape: {
    position: "absolute",
    bottom: CM,
    left: CM * 1.3,
    right: CM * 1.3,
    fontSize: 7.5,
    color: COR.suave,
    flexDirection: "row",
    justifyContent: "space-between",
  },
})

const data = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—")

function Item({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <View style={s.fichaItem}>
      <Text style={s.fichaRotulo}>{rotulo}</Text>
      <Text>{valor}</Text>
    </View>
  )
}

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"]
const rotuloMes = (c: string) => `${MESES[Number(c.slice(5, 7)) - 1]}/${c.slice(0, 4)}`

/** Uso do sistema fora do expediente nos últimos 12 meses (22/11/2026). */
function UsoFora({ uso }: { uso: UsoForaRelatorio }) {
  if (!uso.disponivel || !uso.desde) return null
  const desde = data(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(uso.desde)))
  const dias = uso.meses.flatMap((m) => m.dias)
  return (
    <>
      <Text style={s.secao}>Uso do sistema fora do expediente</Text>
      <Text style={s.nota}>
        Tempo com o Confluir aberto e em uso fora da jornada vinculada, registrado minuto a minuto desde {desde} (sem a
        página nem o conteúdo). Não é marcação de ponto: indica trabalho ou disponibilidade que merece conferência. &quot;A
        considerar&quot; tira os dias de trabalho com até {TOLERANCIA_DIARIA_MIN} minutos fora (art. 58, § 1º, da CLT, por
        analogia); em dia livre, feriado, férias e afastamento conta qualquer minuto. Últimos 12 meses, todos calculados
        com a jornada vinculada hoje: se ela mudou no período, os meses anteriores à mudança podem estar distorcidos.
      </Text>
      {uso.meses.length === 0 ? (
        <Text style={s.nota}>Nenhum uso fora do expediente no período.</Text>
      ) : (
        <>
          <View style={s.cabeca} wrap={false}>
            <Text style={s.rotulo}>Mês</Text>
            <Text style={s.numEstreito}>Uso</Text>
            <Text style={s.numEstreito}>Ant./dep.</Text>
            <Text style={s.numEstreito}>Intervalo</Text>
            <Text style={s.numEstreito}>Dia livre</Text>
            <Text style={s.numEstreito}>Afast.</Text>
            <Text style={s.numEstreito}>A consid.</Text>
            <Text style={s.numEstreito}>Dias</Text>
            <Text style={s.numEstreito}>Motivo</Text>
          </View>
          {uso.meses.map((m) => {
            const f = m.resumo.fora
            return (
              <View key={m.competencia} style={s.linha} wrap={false}>
                <Text style={s.rotulo}>
                  {rotuloMes(m.competencia)}
                  {m.aviso.acimaDoLimite ? " *" : ""}
                </Text>
                <Text style={s.numEstreito}>{textoMinutos(m.resumo.total)}</Text>
                <Text style={s.numEstreito}>{textoMinutos(f.antes + f.depois)}</Text>
                <Text style={s.numEstreito}>{textoMinutos(f.intervalo)}</Text>
                <Text style={s.numEstreito}>{textoMinutos(f.sem_expediente + f.feriado)}</Text>
                <Text style={s.numEstreito}>{textoMinutos(f.afastado)}</Text>
                <Text style={[s.numEstreito, { fontFamily: "Helvetica-Bold" }]}>{textoMinutos(m.resumo.considerado)}</Text>
                <Text style={s.numEstreito}>
                  {m.resumo.diasAcimaTolerancia}/{m.resumo.diasComFora}
                </Text>
                <Text style={s.numEstreito}>{m.diasComMotivo || "—"}</Text>
              </View>
            )
          })}
          <Text style={[s.nota, { marginTop: 4 }]}>
            Ant./dep.: antes da entrada ou depois da saída. Dia livre: sem expediente na jornada ou feriado. Afast.: férias
            ou afastamento. Dias: acima da tolerância / com algum uso fora. Motivo: dias em que o funcionário informou o motivo. * Acima de{" "}
            {LIMITE_AVISO_MES_MIN / 60} h a considerar no mês.
          </Text>
          {dias.length > 0 && (
            <>
              <Text style={s.subsecao}>Dias com tempo a considerar</Text>
              {dias.map(({ dia, motivo }) => (
                <View key={dia.data} style={s.linha} wrap={false}>
                  <Text style={{ width: 80 }}>
                    {data(dia.data)} {dia.nomeDia.slice(0, 3).toLowerCase()}
                  </Text>
                  <Text style={{ width: 48, textAlign: "right", marginRight: 8 }}>{textoMinutos(dia.considerado)}</Text>
                  <Text style={s.rotulo}>
                    {CATEGORIAS_FORA.filter((c) => dia.fora[c.chave] > 0)
                      .map((c) => `${c.rotulo.toLowerCase()} ${textoMinutos(dia.fora[c.chave])}`)
                      .join(", ")}
                    {dia.situacao && dia.situacao !== "Feriado" && dia.situacao !== "Sem expediente" ? ` (${dia.situacao})` : ""}
                    {" — "}
                    {motivo ?? "sem motivo informado"}
                  </Text>
                </View>
              ))}
            </>
          )}
        </>
      )}
    </>
  )
}

export function RelatorioPontoFuncionarioPDF({
  dados,
  entidade,
  logoDataUri,
}: {
  dados: RelatorioPontoFuncionario
  entidade: string
  logoDataUri: string | null
}) {
  const { funcionario: f, faixas, comparacao, anos } = dados
  const colunas = comparacao.anos.slice(0, 5)
  const gerado = new Date(dados.geradoEm).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  })
  const linhasComp: { rotulo: string; valor: (i: number) => string; variacao?: (i: number) => [number, number] }[] = [
    { rotulo: "Meses com registro", valor: (i) => String(colunas[i].meses) },
    { rotulo: "Horas extras no ano", valor: (i) => hhmm(colunas[i].he) },
    {
      rotulo: "Média por mês",
      valor: (i) => hhmm(colunas[i].heMediaMes),
      variacao: (i) => [colunas[i].heMediaMes, colunas[i + 1].heMediaMes],
    },
    { rotulo: `A ${faixas["100"]}`, valor: (i) => hhmm(colunas[i].he100) },
    { rotulo: "Banco de horas no fim", valor: (i) => hhmm(colunas[i].saldo) },
    { rotulo: "Atestados (dias)", valor: (i) => `${colunas[i].atestados} (${colunas[i].diasAtestado})` },
    { rotulo: "Faltas injustificadas", valor: (i) => String(colunas[i].faltasInjustificadas) },
    { rotulo: "Ocorrências nas marcações", valor: (i) => String(colunas[i].ocorrencias) },
    { rotulo: "Alertas", valor: (i) => String(colunas[i].alertas.length) },
  ]
  const mp = comparacao.mesmoPeriodo
  // Valor pago só aparece se a entidade informa (leitura do contracheque, 28/11/2026).
  const comValor = anos.some((a) => a.meses.some((m) => m.valor !== null))
  const r$ = (v: number | null) => (v === null ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
  return (
    <Document title={`Relatório do ponto — ${f.nome}`}>
      <Page size="A4" style={s.page}>
        {logoDataUri ? (
          <View style={s.logoBox}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image style={s.logo} src={logoDataUri} />
          </View>
        ) : null}
        <Text style={s.org}>{entidade}</Text>
        <Text style={s.titulo}>Relatório do controle de ponto</Text>
        <Text style={s.subtitulo}>{f.nome}</Text>

        <View style={s.ficha}>
          <Item rotulo="Matrícula" valor={f.matricula ?? "—"} />
          <Item rotulo="Cargo" valor={f.cargo ?? "—"} />
          <Item rotulo="Departamento" valor={f.departamento ?? "—"} />
          <Item rotulo="Admissão" valor={data(f.admissao)} />
          <Item rotulo="Desligamento" valor={data(f.demissao)} />
          <Item rotulo="Anos com registro" valor={anos.length ? `${anos[anos.length - 1].ano} a ${anos[0].ano}` : "—"} />
        </View>
        <Text style={s.nota}>
          Horas em horas e minutos (o lançamento guarda decimal). Banco de horas: saldo ao fim do mês.
        </Text>

        {colunas.length > 1 && (
          <>
            <Text style={s.secao}>Comparação entre anos</Text>
            <View style={s.cabeca}>
              <Text style={s.rotulo}>Indicador</Text>
              {colunas.map((a) => (
                <Text key={a.ano} style={s.num}>
                  {a.ano}
                </Text>
              ))}
            </View>
            {linhasComp.map((l) => (
              <View key={l.rotulo} style={s.linha} wrap={false}>
                <Text style={s.rotulo}>{l.rotulo}</Text>
                {colunas.map((a, i) => {
                  const v = l.variacao && colunas[i + 1] ? l.variacao(i) : null
                  return (
                    <Text key={a.ano} style={s.num}>
                      {l.valor(i)}
                      {v ? ` (${textoVariacao(variacaoPct(v[0], v[1]))})` : ""}
                    </Text>
                  )
                })}
              </View>
            ))}
            <Text style={[s.nota, { marginTop: 4 }]}>
              Entre parênteses, a variação da média mensal sobre o ano anterior.
              {mp
                ? ` Mesmo período (${rotuloAteMes(mp.ate)}): ${hhmm(mp.atual.he)} de horas extras em ${mp.atual.ano} contra ${hhmm(mp.anterior.he)} em ${mp.anterior.ano} (${textoVariacao(variacaoPct(mp.atual.he, mp.anterior.he))}).`
                : ""}
            </Text>
          </>
        )}

        {anos.length === 0 && <Text style={s.nota}>Nenhum registro de ponto deste funcionário.</Text>}

        {anos.map((a) => (
          <View key={a.ano}>
            <Text style={s.secao}>{a.ano}</Text>
            {a.alertas.length > 0 ? (
              <>
                <Text style={s.subsecao}>Alertas (regras da CLT e do TST)</Text>
                {a.alertas.map((t) => (
                  <Text key={t} style={s.alerta}>
                    • {t}
                  </Text>
                ))}
              </>
            ) : (
              <Text style={s.nota}>Sem alertas no ano.</Text>
            )}
            <Text style={s.subsecao}>Mês a mês</Text>
            <View style={[s.cabeca, { fontSize: 7.5 }]} wrap={false}>
              <Text style={s.rotulo}>Mês</Text>
              <Text style={s.numMes}>HE {faixas["70"]}</Text>
              <Text style={s.numMes}>HE {faixas["100"]}</Text>
              <Text style={s.numMes}>Pagas {faixas["70"]}</Text>
              <Text style={s.numMes}>Pagas {faixas["100"]}</Text>
              {comValor ? <Text style={s.numMes}>Pago R$</Text> : null}
              <Text style={s.numMes}>Banco {faixas["70"]}</Text>
              <Text style={s.numMes}>Banco {faixas["100"]}</Text>
              <Text style={s.numMes}>Atestados</Text>
              <Text style={s.numMes}>Faltas J/I</Text>
              <Text style={s.numMes}>Ocorr.</Text>
            </View>
            {a.meses.map((m) => (
              <View key={m.rotulo} style={[s.linha, { fontSize: 8 }]} wrap={false}>
                <Text style={s.rotulo}>{m.rotulo}</Text>
                <Text style={s.numMes}>{hhmm(m.he70)}</Text>
                <Text style={s.numMes}>{hhmm(m.he100)}</Text>
                <Text style={s.numMes}>{hhmm(m.pagas70)}</Text>
                <Text style={s.numMes}>{hhmm(m.pagas100)}</Text>
                {comValor ? <Text style={s.numMes}>{r$(m.valor)}</Text> : null}
                <Text style={s.numMes}>{hhmm(m.saldo70)}</Text>
                <Text style={s.numMes}>{hhmm(m.saldo100)}</Text>
                <Text style={s.numMes}>{m.atestados ? `${m.atestados} (${m.diasAtestado}d)` : "—"}</Text>
                <Text style={s.numMes}>
                  {m.faltasJustificadas || m.faltasInjustificadas ? `${m.faltasJustificadas}/${m.faltasInjustificadas}` : "—"}
                </Text>
                <Text style={s.numMes}>{m.ocorrencias === null ? "n/l" : String(m.ocorrencias)}</Text>
              </View>
            ))}
          </View>
        ))}
        {anos.length > 0 && (
          <Text style={[s.nota, { marginTop: 4 }]}>
            Faltas J/I: justificadas autorizadas / injustificadas. Ocorr.: ocorrências de jornada nas marcações do
            espelho; n/l = marcações não lidas (sem espelho, escaneado ou erro na leitura).
          </Text>
        )}

        {dados.acertos.length > 0 && (
          <>
            <Text style={s.secao}>Acertos do banco de horas</Text>
            <Text style={s.nota}>
              Meses em que o saldo do banco foi zerado: a remessa seguinte começou do zero. Horas negativas zeradas são
              descontadas em folha ou perdoadas, conforme o acerto; positivas vão à folha com o motivo pago ou rescisão.
            </Text>
            {dados.acertos.map((a) => (
              <View key={a.id} style={s.linha} wrap={false}>
                <Text style={{ width: 70 }}>{rotuloMes(a.competencia)}</Text>
                <Text style={{ width: 110 }}>
                  {motivoAcerto(a.motivo)?.rotulo ?? a.motivo}
                  {a.negativas === "perdoar" ? " · negativas perdoadas" : ""}
                </Text>
                <Text style={s.rotulo}>
                  {[a.saldo70 !== null && `${hhmm(a.saldo70)} a ${faixas["70"]}`, a.saldo100 !== null && `${hhmm(a.saldo100)} a ${faixas["100"]}`]
                    .filter(Boolean)
                    .join("; ") || "saldo já zerado"}
                  {a.observacao ? ` — ${a.observacao}` : ""}
                </Text>
              </View>
            ))}
          </>
        )}

        {dados.isencoes.length > 0 && (
          <>
            <Text style={s.secao}>Isenções de registro de ponto</Text>
            {dados.isencoes.map((i) => (
              <View key={i.id} style={s.linha} wrap={false}>
                <Text style={{ width: 130 }}>
                  {data(i.inicio)} a {i.fim ? data(i.fim) : "sem prazo"}
                </Text>
                <Text style={s.rotulo}>
                  {i.justificativa}
                  {i.encerradoEm ? ` (encerrada em ${data(i.encerradoEm)})` : ""}
                </Text>
              </View>
            ))}
          </>
        )}

        <UsoFora uso={dados.usoFora} />

        <View style={s.rodape} fixed>
          <Text>Gerado pelo Confluir em {gerado}. Documento interno do departamento de pessoal.</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber}/${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
