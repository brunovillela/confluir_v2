import {
  Document,
  Image,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer"

import { assinantesDoOficio, type DadosImpressao } from "@/lib/db/oficios"
import { formatarCnpjCpf } from "@/lib/formato"
import { lerCorpo, linkSeguro, marcadoresDaLista, separaDoProximo, type Trecho } from "@/lib/oficio-formatacao"
import { COR } from "./tema"

/**
 * PDF real do ofício (@react-pdf/renderer), espelhando a folha A4 de
 * `/oficio/[id]`. Renderizado no route handler `/oficio/[id]/pdf`.
 *
 * Com assinatura eletrônica (lib/db/oficios-assinatura.ts): pendente mostra
 * "Aguardando assinatura eletrônica" sob o nome; assinado leva o QR Code de
 * verificação no cabeçalho, o carimbo com data, hora e certificado sob a
 * assinatura e uma página final "Certificado de assinatura" com a trilha.
 */

export type AssinaturaPDF = {
  /** Liga o envelope ao bloco de assinatura do mesmo integrante. */
  integranteId: string | null
  situacao: "pendente" | "assinado" | "recusado" | "cancelado"
  nome: string | null
  cargo: string | null
  /** Destino do convite e do código, mascarado (e-mail ou Telegram). */
  destino: string
  /** Como a identidade foi comprovada, para a linha "Autenticação". */
  autenticacao: string
  certificado: string | null
  hash: string | null
  /** Já formatado no fuso de Brasília ("15/09/2026 às 14:32:10"). */
  assinadoEm: string | null
  ip: string | null
  navegador: string | null
  urlVerificacao: string
  qrDataUri: string | null
  trilha: { quando: string; evento: string; detalhe: string | null; ip: string | null }[]
}

/**
 * Ofício cancelado: tarja "CANCELADO" em todas as páginas, aviso no alto e,
 * se assinado, seção no certificado. Só no PDF gerado na hora — o assinado
 * guardado no bucket não muda. `em` já vem formatado no fuso de Brasília;
 * nulo nos cancelados antes do registro da data.
 */
export type CancelamentoPDF = { em: string | null; motivo: string | null }

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
]

function dataPorExtenso(iso: string | null): string {
  const base = iso ?? new Date().toISOString().slice(0, 10)
  const [a, m, d] = base.split("-").map(Number)
  return `${d} de ${MESES[(m ?? 1) - 1]} de ${a}`
}

// 1 cm ≈ 28.35 pt
const CM = 28.35

// Entrelinha do corpo. No @react-pdf 4.5 o lineHeight NÃO é "x vezes o corpo
// da letra": 1.3 dava 23 pt entre linhas numa letra de 11 pt (espaço duplo).
// Medido: 0.9 → ~16 pt, cerca de 1,5 vez a letra, igual à tela (line-height 1.5).
const ENTRELINHA = 0.9
// Respiro entre dois parágrafos com texto (ver separaDoProximo).
const ENTRE_PARAGRAFOS = 7

const s = StyleSheet.create({
  page: {
    paddingTop: CM,
    paddingHorizontal: CM,
    paddingBottom: 96, // reserva espaço p/ o rodapé fixo (1 cm da borda + conteúdo)
    fontSize: 11,
    fontFamily: "Helvetica",
    color: COR.texto,
    // OBS: NÃO usar lineHeight no nível da page — quebra o Text fixed/render da
    // paginação (o page-number some). Aplicado só no corpo abaixo.
  },
  logoBox: { alignItems: "center", marginBottom: 14 },
  logo: { width: 200, objectFit: "contain" },
  data: { textAlign: "right", marginBottom: 10 },
  meta: { lineHeight: 1, marginBottom: 2 },
  metaLinha: { flexDirection: "row" },
  metaLabel: { fontFamily: "Helvetica-Bold" },
  metaValor: { flex: 1 },
  saudacao: { marginTop: 24 },
  // Espaço em volta de blocos que se dividem entre páginas = PADDING, nunca
  // margem: no @react-pdf, um View com margem que não cabe no resto da página
  // não se divide — vai inteiro para a seguinte e deixa a anterior em branco
  // (ofício 331/2026: a página 1 terminava em "Prezados,").
  corpo: { paddingVertical: 18 },
  paragrafo: { lineHeight: ENTRELINHA },
  titulo: { lineHeight: ENTRELINHA, fontFamily: "Helvetica-Bold", fontSize: 12, marginTop: 4, marginBottom: 2 },
  listaCorpo: { paddingVertical: 3 },
  itemCorpo: { flexDirection: "row", alignItems: "flex-start" },
  marcador: { width: 18, textAlign: "right", marginRight: 5, lineHeight: ENTRELINHA },
  itemTexto: { flex: 1, lineHeight: ENTRELINHA },
  lista: { paddingVertical: 12, paddingLeft: 4 },
  item: { marginBottom: 2 },
  assinaturas: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center" },
  assinatura: { marginTop: 48, alignItems: "center", paddingHorizontal: 8 },
  assinaturaNome: { fontFamily: "Helvetica-Bold", textAlign: "center" },
  rodape: {
    position: "absolute",
    bottom: CM + 12,
    left: CM,
    right: CM,
    borderTopWidth: 1,
    borderTopColor: COR.linha,
    paddingTop: 6,
    fontSize: 8,
    color: COR.apoio,
  },
  rodapeRazao: {
    textAlign: "center",
    fontFamily: "Helvetica-Bold",
    marginBottom: 3,
  },
  rodapeSede: { textAlign: "left", lineHeight: 1.15, marginBottom: 0 },
  rodapeSedeNome: { fontFamily: "Helvetica-Bold" },
  cabecalho: { flexDirection: "row", alignItems: "flex-start" },
  cabecalhoTexto: { flex: 1 },
  qrBox: { width: 84, marginLeft: 12, alignItems: "center" },
  qr: { width: 70, height: 70 },
  qrLegenda: { fontSize: 6, color: COR.apoio, textAlign: "center", marginTop: 2 },
  carimbo: {
    marginTop: 6,
    paddingTop: 4,
    paddingHorizontal: 10,
    borderTopWidth: 0.5,
    borderTopColor: COR.apagado,
    fontSize: 7.5,
    color: COR.apoio,
    textAlign: "center",
    lineHeight: 1.35,
  },
  carimboPendente: { marginTop: 6, fontSize: 8, color: COR.atencao, textAlign: "center" },
  certTitulo: { fontFamily: "Helvetica-Bold", fontSize: 14, marginBottom: 4 },
  certSub: { fontSize: 9, color: COR.apoio, marginBottom: 16, lineHeight: 1.35 },
  certSecao: { fontFamily: "Helvetica-Bold", fontSize: 10, marginTop: 14, marginBottom: 6 },
  certLinha: { flexDirection: "row", fontSize: 9, marginBottom: 3 },
  certRotulo: { width: 120, color: COR.apoio },
  certValor: { flex: 1 },
  certMono: { flex: 1, fontFamily: "Courier", fontSize: 8 },
  trilhaLinha: { flexDirection: "row", fontSize: 8.5, paddingVertical: 3, borderBottomWidth: 0.5, borderBottomColor: COR.linhaClara },
  trilhaQuando: { width: 110, color: COR.apoio },
  trilhaEvento: { width: 170 },
  trilhaDetalhe: { flex: 1, color: COR.apoio },
  certNota: { marginTop: 18, fontSize: 7.5, color: COR.apoio, lineHeight: 1.4 },
  tarja: {
    position: "absolute",
    top: 370,
    left: -150,
    right: -150,
    textAlign: "center",
    fontFamily: "Helvetica-Bold",
    fontSize: 84,
    color: COR.erro,
    opacity: 0.16,
    transform: "rotate(-35deg)",
  },
  avisoCancelado: {
    borderWidth: 1.5,
    borderColor: COR.erro,
    backgroundColor: COR.erroFundo,
    color: COR.erro,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginBottom: 14,
    fontSize: 9,
    lineHeight: 1.35,
  },
  avisoCanceladoTitulo: { fontFamily: "Helvetica-Bold", fontSize: 11, marginBottom: 2 },
  rodapePagina: {
    position: "absolute",
    bottom: 16,
    left: 0,
    right: 0,
    textAlign: "center",
    fontSize: 8,
    color: COR.apoio,
  },
})

// ── Corpo formatado (lib/oficio-formatacao.ts) ──────────────────────────────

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

function CorpoPDF({ corpo }: { corpo: string | null }) {
  const blocos = lerCorpo(corpo)
  if (!blocos.length) return null
  return (
    <View style={s.corpo}>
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

/**
 * "Rótulo: valor". Valor com quebra de linha (o "Aos cuidados" em nome, cargo
 * e setor) continua alinhado depois dos dois-pontos, não embaixo do rótulo.
 */
function Meta({ label, valor }: { label: string; valor: string }) {
  if (!valor.includes("\n")) {
    return (
      <Text style={s.meta}>
        <Text style={s.metaLabel}>{label}</Text>: {valor}
      </Text>
    )
  }
  return (
    <View style={s.metaLinha}>
      <Text style={s.meta}>
        <Text style={s.metaLabel}>{label}</Text>:{" "}
      </Text>
      <Text style={[s.meta, s.metaValor]}>{valor}</Text>
    </View>
  )
}

function LinhaCert({ rotulo, valor, mono }: { rotulo: string; valor: string | null; mono?: boolean }) {
  return (
    <View style={s.certLinha}>
      <Text style={s.certRotulo}>{rotulo}</Text>
      <Text style={mono ? s.certMono : s.certValor}>{valor ?? "—"}</Text>
    </View>
  )
}

/** Tarja diagonal repetida em todas as páginas (fixed). */
function TarjaCancelado() {
  return (
    <Text style={s.tarja} fixed>
      CANCELADO
    </Text>
  )
}

/** Prévia do que está no formulário (ainda não salvo): não vale como documento. */
function TarjaPrevia() {
  return (
    <Text style={[s.tarja, { color: COR.suave, opacity: 0.14 }]} fixed>
      PRÉVIA
    </Text>
  )
}

function AvisoCancelado({
  cancelamento,
  assinado,
  urlVerificacao,
}: {
  cancelamento: CancelamentoPDF
  assinado: boolean
  urlVerificacao: string | null
}) {
  return (
    <View style={s.avisoCancelado}>
      <Text style={s.avisoCanceladoTitulo}>
        OFÍCIO CANCELADO{cancelamento.em ? ` — ${cancelamento.em}` : ""}
      </Text>
      {cancelamento.motivo ? <Text>Motivo: {cancelamento.motivo}</Text> : null}
      <Text>
        Este documento não está mais em vigor.
        {assinado
          ? ` A assinatura eletrônica foi feita antes do cancelamento e continua autêntica${urlVerificacao ? ` — confira em ${urlVerificacao}` : ""}.`
          : ""}
      </Text>
    </View>
  )
}

export function OficioPDF({
  dados,
  logoDataUri,
  assinaturas = [],
  cancelamento = null,
  previa = false,
}: {
  dados: DadosImpressao
  logoDataUri: string | null
  /** Um por assinante do envio vigente (vazio sem assinatura eletrônica). */
  assinaturas?: AssinaturaPDF[]
  cancelamento?: CancelamentoPDF | null
  /** Prévia do formulário: tarja "PRÉVIA" e sem assinatura. */
  previa?: boolean
}) {
  // O documento só está assinado quando todos assinaram: aí entram o QR e o certificado.
  const assinado = assinaturas.length > 0 && assinaturas.every((a) => a.situacao === "assinado")
  const assinatura = assinaturas[0] ?? null
  const { oficio, cidade, organizacao, sedes } = dados
  const blocos = assinantesDoOficio(oficio)
  const varios = blocos.length > 1
  // Envelope de cada bloco: pelo integrante; o índice cobre envelopes antigos.
  const envelopeDoBloco = (integranteId: string | null, i: number) =>
    assinaturas.find((a) => integranteId && a.integranteId === integranteId) ?? assinaturas[i] ?? null
  const numero =
    oficio.numero != null ? `${oficio.numero} / ${oficio.ano}` : "— (rascunho)"
  const destinatario =
    oficio.destinatarioNome ?? oficio.destinatarioTexto ?? "—"
  const remetente = organizacao.nomeFantasia ?? organizacao.nomeRazao ?? "—"

  return (
    <Document title={`Ofício ${numero}`} author={organizacao.nomeRazao ?? ""}>
      <Page size="A4" style={s.page}>
        {cancelamento ? (
          <AvisoCancelado
            cancelamento={cancelamento}
            assinado={assinado}
            urlVerificacao={assinado ? (assinatura?.urlVerificacao ?? null) : null}
          />
        ) : null}

        {logoDataUri ? (
          <View style={s.logoBox}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image style={s.logo} src={logoDataUri} />
          </View>
        ) : null}

        <View style={s.cabecalho}>
          <View style={s.cabecalhoTexto}>
            <Text style={s.data}>
              {cidade ? `${cidade}, ` : ""}
              {dataPorExtenso(oficio.data)}.
            </Text>

            <Meta label="Número" valor={numero} />
            <Meta label="De" valor={remetente} />
            <Meta label="Para" valor={destinatario} />
            {oficio.aosCuidados ? (
              <Meta label="Aos cuidados" valor={oficio.aosCuidados} />
            ) : null}
            <Meta label="Assunto" valor={oficio.assunto ?? "—"} />
          </View>
          {assinado && assinatura?.qrDataUri ? (
            <View style={s.qrBox}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image style={s.qr} src={assinatura.qrDataUri} />
              <Text style={s.qrLegenda}>Verifique a autenticidade</Text>
            </View>
          ) : null}
        </View>

        <Text style={s.saudacao}>{oficio.saudacao ?? "Prezados,"}</Text>

        <CorpoPDF corpo={oficio.corpo} />

        {oficio.filiados.length > 0 && (
          <View style={s.lista}>
            {oficio.filiados.map((f) => (
              <Text key={f.id} style={s.item}>
                {f.nome ?? "—"}
                {f.matricula ? ` (matrícula ${f.matricula})` : ""}
              </Text>
            ))}
          </View>
        )}

        {/* Fecho e assinaturas andam juntos: "Cordialmente," nunca fica sozinho no pé da página. */}
        <View wrap={false}>
          <Text>{oficio.fecho ?? "Cordialmente,"}</Text>

          <View style={s.assinaturas}>
            {(blocos.length ? blocos : [{ integranteId: null, nome: null, cargo: null }]).map((b, i) => {
              const env = envelopeDoBloco(b.integranteId, i)
              return (
                <View key={i} style={[s.assinatura, { width: varios ? "50%" : "100%" }]} wrap={false}>
                  <Text style={s.assinaturaNome}>{b.nome ?? "________________________"}</Text>
                  {b.cargo ? <Text style={{ textAlign: "center" }}>{b.cargo}</Text> : null}
                  {env?.situacao === "assinado" ? (
                    <View style={s.carimbo}>
                      <Text style={{ textAlign: "center" }}>
                        Assinado eletronicamente em {env.assinadoEm} (horário de Brasília)
                      </Text>
                      <Text style={{ textAlign: "center" }}>
                        Certificado {env.certificado}
                        {varios ? "" : ` · verifique em ${env.urlVerificacao}`}
                      </Text>
                    </View>
                  ) : env?.situacao === "pendente" ? (
                    <Text style={s.carimboPendente}>Aguardando assinatura eletrônica</Text>
                  ) : null}
                </View>
              )
            })}
          </View>
          {assinado && varios && assinatura ? (
            <Text style={[s.carimboPendente, { color: COR.apoio, marginTop: 10 }]}>
              Verifique as assinaturas em {assinatura.urlVerificacao}
            </Text>
          ) : null}
        </View>

        <View style={s.rodape} fixed>
          <Text style={s.rodapeRazao}>
            {organizacao.nomeRazao ?? ""}
            {organizacao.cnpjCpf
              ? ` — CNPJ: ${formatarCnpjCpf(organizacao.cnpjCpf)}`
              : ""}
          </Text>
          {sedes.map((sede, i) => {
            const partes = [
              sede.linha1,
              sede.cep ? `CEP ${sede.cep}` : null,
              sede.telefones ? `Tel: ${sede.telefones}` : null,
            ]
              .filter(Boolean)
              .join(" — ")
            return (
              <Text key={i} style={s.rodapeSede}>
                {sede.nome ? (
                  <Text style={s.rodapeSedeNome}>{sede.nome}: </Text>
                ) : null}
                {partes}
              </Text>
            )
          })}
        </View>

        <Text
          style={s.rodapePagina}
          fixed
          render={({ pageNumber, totalPages }) =>
            `Página ${pageNumber} de ${totalPages}`
          }
        />
        {cancelamento ? <TarjaCancelado /> : null}
        {previa ? <TarjaPrevia /> : null}
      </Page>

      {assinado && assinatura ? (
        <Page size="A4" style={s.page}>
          <Text style={s.certTitulo}>Certificado de assinatura eletrônica</Text>
          <Text style={s.certSub}>
            Este certificado integra o Ofício {numero} e registra como, quando e por quem ele foi
            assinado. Confira a autenticidade em {assinatura.urlVerificacao} ou pelo QR Code da
            primeira página.
          </Text>

          <Text style={s.certSecao}>Documento</Text>
          <LinhaCert rotulo="Ofício" valor={numero} />
          <LinhaCert rotulo="Assunto" valor={oficio.assunto} />
          <LinhaCert rotulo="Remetente" valor={organizacao.nomeRazao ?? remetente} />
          <LinhaCert rotulo="Destinatário" valor={destinatario} />
          <LinhaCert
            rotulo={assinaturas.length > 1 ? "Certificados" : "Certificado"}
            valor={assinaturas.map((a) => a.certificado).join(" · ")}
          />
          <LinhaCert rotulo="Resumo do conteúdo (SHA-256)" valor={assinatura.hash} mono />

          {assinaturas.map((a, i) => (
            <View key={i}>
              <Text style={s.certSecao}>{assinaturas.length > 1 ? `Assinante ${i + 1}` : "Assinante"}</Text>
              <LinhaCert rotulo="Nome" valor={a.nome} />
              <LinhaCert rotulo="Cargo" valor={a.cargo} />
              {assinaturas.length > 1 ? <LinhaCert rotulo="Certificado" valor={a.certificado} /> : null}
              <LinhaCert rotulo="Contato" valor={a.destino} />
              <LinhaCert rotulo="Autenticação" valor={a.autenticacao} />
              <LinhaCert rotulo="Assinado em" valor={`${a.assinadoEm} (horário de Brasília)`} />
              <LinhaCert rotulo="Endereço IP" valor={a.ip} />
              <LinhaCert rotulo="Navegador" valor={a.navegador} />
            </View>
          ))}

          {cancelamento ? (
            <>
              <Text style={s.certSecao}>Cancelamento posterior</Text>
              <LinhaCert rotulo="Cancelado em" valor={cancelamento.em ? `${cancelamento.em} (horário de Brasília)` : "data não registrada"} />
              <LinhaCert rotulo="Motivo" valor={cancelamento.motivo} />
              <LinhaCert
                rotulo="Efeito"
                valor={`O ofício deixou de valer. ${assinaturas.length > 1 ? "As assinaturas acima continuam autênticas" : "A assinatura acima continua autêntica"}: o documento foi de fato assinado antes do cancelamento.`}
              />
            </>
          ) : null}

          {assinaturas.map((a, i) => (
            <View key={i}>
              <Text style={s.certSecao}>
                Trilha de auditoria{assinaturas.length > 1 ? ` — ${a.nome ?? `assinante ${i + 1}`}` : ""}
              </Text>
              {a.trilha.map((e, j) => (
                <View key={j} style={s.trilhaLinha} wrap={false}>
                  <Text style={s.trilhaQuando}>{e.quando}</Text>
                  <Text style={s.trilhaEvento}>{e.evento}</Text>
                  <Text style={s.trilhaDetalhe}>
                    {[e.detalhe, e.ip ? `IP ${e.ip}` : null].filter(Boolean).join(" · ")}
                  </Text>
                </View>
              ))}
            </View>
          ))}

          <Text style={s.certNota}>
            Assinatura eletrônica realizada nos termos da Lei nº 14.063/2020 e do art. 10, § 2º, da
            Medida Provisória nº 2.200-2/2001. O resumo SHA-256 identifica o conteúdo do ofício no
            momento do envio para assinatura e foi conferido no momento da assinatura: qualquer
            alteração posterior produziria outro resumo.
          </Text>

          <Text
            style={s.rodapePagina}
            fixed
            render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`}
          />
          {cancelamento ? <TarjaCancelado /> : null}
        </Page>
      ) : null}
    </Document>
  )
}
