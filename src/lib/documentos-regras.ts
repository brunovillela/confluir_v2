import {
  finalidadeTipo,
  numeroRevisao,
  partesDoTipo,
  rotuloTipo,
  TIPOS_REDIGIDOS,
  type ParteModelo,
  type TipoControlado,
} from "@/lib/documentos-constantes"

/**
 * REGRAS da gestão documental de uma entidade (fa_documentos_config.regras) e
 * o procedimento norteador gerado delas. A configuração é a fonte única: o
 * texto sai daqui, por modelo fixo e sem IA, para nunca divergir da regra.
 * Quem ocupa os cargos fica fora (fa_documentos_ajustes): trocar de pessoa não
 * muda regra. Puro: telas, servidor e testes.
 */

/** Sobe quando o modelo de texto muda; fica gravado na configuração. */
export const MODELO_PROCEDIMENTO = 2

export const TIPOS_COM_SIGLA: TipoControlado[] = [...TIPOS_REDIGIDOS, "especificacao_treinamento"]

export type FormatoCodigo = "tipo-departamento-numero" | "departamento-tipo-numero" | "tipo-numero"
export type Numeracao = "departamento" | "tipo" | "geral"

export type RegrasDocumentos = {
  titulo: string
  /** Procedimento equivalente emitido fora do Confluir. */
  externo: { codigo: string; revisao: number } | null
  primeiraRevisao: 0 | 1
  siglasTipo: Partial<Record<TipoControlado, string>>
  siglasDepartamento: Record<string, string>
  siglaVarios: string
  codigo: { formato: FormatoCodigo; separador: string; digitos: number; numeracao: Numeracao; confirma: "autor" | "gestao" }
  rodape: string
  /** Partes que a entidade não usa, por tipo. */
  partesOmitidas: Partial<Record<TipoControlado, string[]>>
  elabora: "edicao" | "departamento"
  aprova: { umDepartamento: "coordenador" | "maximo"; cargoMaximo: string; autor: boolean }
  prazos: { aposMudancaDias: number; periodicaMeses: number }
  assinatura: TipoControlado[]
  /** Tipos que pedem a confirmação de leitura (além dos documentos marcados um a um) e quem confirma. */
  ciencia: { tipos: TipoControlado[]; quem: "departamentos" | "todos"; /** Dias para ler, contados do aviso (null = sem prazo). */ prazoDias: number | null }
  /** Departamento que responde pelos formulários padrão. */
  departamentoFormularios: string | null
}

export type Departamento = { id: string; nome: string }

export const REGRAS_PADRAO: RegrasDocumentos = {
  titulo: "Elaboração e controle de documentos",
  externo: null,
  primeiraRevisao: 0,
  siglasTipo: {},
  siglasDepartamento: {},
  siglaVarios: "",
  codigo: { formato: "tipo-departamento-numero", separador: "-", digitos: 3, numeracao: "departamento", confirma: "autor" },
  rodape: "",
  partesOmitidas: {},
  elabora: "edicao",
  aprova: { umDepartamento: "coordenador", cargoMaximo: "", autor: false },
  prazos: { aposMudancaDias: 90, periodicaMeses: 24 },
  assinatura: [],
  ciencia: { tipos: [], quem: "departamentos", prazoDias: null },
  departamentoFormularios: null,
}

/**
 * A gestão confirma o número deste rascunho? Só pelas regras em vigor: o
 * rascunho de regras antigas é antes atualizado por quem escreve.
 */
export function gestaoConfirmaNumero(
  vigor: { configId: string; regras: RegrasDocumentos } | null,
  rascunho: { configId: string | null; norteador: boolean }
): boolean {
  return vigor?.regras.codigo.confirma === "gestao" && !rascunho.norteador && rascunho.configId === vigor.configId
}

/** O que veio do banco, com o padrão no que faltar. */
export function lerRegras(json: unknown): RegrasDocumentos {
  const r = (json && typeof json === "object" ? json : {}) as Partial<RegrasDocumentos>
  return {
    ...REGRAS_PADRAO,
    ...r,
    codigo: { ...REGRAS_PADRAO.codigo, ...r.codigo },
    aprova: { ...REGRAS_PADRAO.aprova, ...r.aprova },
    prazos: { ...REGRAS_PADRAO.prazos, ...r.prazos },
    ciencia: { ...REGRAS_PADRAO.ciencia, ...r.ciencia },
  }
}

/** O cargo sem o artigo que as regras pedem ("a Presidência" → "Presidência"). */
export const nomeDoCargo = (cargo: string) => cargo.replace(/^(a|o)\s+/i, "")

// ── Etapas ───────────────────────────────────────────────────────────────────

export const ETAPAS = [
  { chave: "procedimento", titulo: "Procedimento atual" },
  { chave: "tipos", titulo: "Siglas dos tipos" },
  { chave: "departamentos", titulo: "Siglas dos departamentos" },
  { chave: "codigo", titulo: "Código e rodapé" },
  { chave: "partes", titulo: "Partes de cada tipo" },
  { chave: "elabora", titulo: "Quem elabora" },
  { chave: "aprova", titulo: "Quem aprova" },
  { chave: "prazos", titulo: "Prazos" },
  { chave: "assinatura", titulo: "Assinatura, leitura e formulários" },
  { chave: "conferencia", titulo: "Conferência" },
] as const
export type Etapa = (typeof ETAPAS)[number]["chave"]

export function ehEtapa(v: unknown): v is Etapa {
  return ETAPAS.some((e) => e.chave === v)
}

const SIGLA = /^[A-Z0-9]{1,8}$/
export const limparSigla = (v: string) => v.trim().toUpperCase()

type Campos = { get(nome: string): unknown; getAll(nome: string): unknown[] }

/** Aplica o formulário de uma etapa às regras. As faltas são vistas na conferência. */
export function aplicarEtapa(
  etapa: Etapa,
  d: Campos,
  antes: RegrasDocumentos,
  departamentos: Departamento[]
): { regras?: RegrasDocumentos; erro?: string } {
  const t = (n: string) => String(d.get(n) ?? "").trim()
  const inteiro = (n: string, min: number, max: number) => {
    const v = Number(t(n))
    return Number.isInteger(v) && v >= min && v <= max && t(n) !== "" ? v : null
  }
  const r: RegrasDocumentos = { ...antes }
  switch (etapa) {
    case "procedimento": {
      if (!t("titulo")) return { erro: "Informe o título do procedimento." }
      r.titulo = t("titulo").slice(0, 200)
      r.primeiraRevisao = t("primeira_revisao") === "1" ? 1 : 0
      if (t("tem_externo") === "1") {
        const revisao = inteiro("externo_revisao", 0, 999)
        if (!t("externo_codigo") || revisao === null) return { erro: "Informe o código e a revisão do procedimento que já existe." }
        r.externo = { codigo: t("externo_codigo").slice(0, 60), revisao }
      } else r.externo = null
      return { regras: r }
    }
    case "tipos":
    case "departamentos": {
      const nomes: [string, string][] =
        etapa === "tipos"
          ? TIPOS_COM_SIGLA.map((x) => [x, rotuloTipo(x)])
          : [...departamentos.map((x): [string, string] => [x.id, x.nome]), ["varios", "Mais de um departamento"]]
      const siglas: Record<string, string> = {}
      const dono = new Map<string, string>()
      for (const [chave, nome] of nomes) {
        const s = limparSigla(t(`sigla_${chave}`))
        if (!s) continue
        if (!SIGLA.test(s)) return { erro: `${nome}: use de 1 a 8 letras sem acento ou números.` }
        if (dono.has(s)) return { erro: `A sigla ${s} está em ${dono.get(s)} e em ${nome}. Cada um precisa da sua.` }
        dono.set(s, nome)
        siglas[chave] = s
      }
      if (etapa === "tipos") r.siglasTipo = siglas
      else {
        const { varios = "", ...resto } = siglas
        r.siglaVarios = varios
        r.siglasDepartamento = resto
      }
      return { regras: r }
    }
    case "codigo": {
      const formato = t("formato") as FormatoCodigo
      const numeracao = t("numeracao") as Numeracao
      const digitos = inteiro("digitos", 2, 5)
      if (!(formato in ROTULO_FORMATO) || !(numeracao in ROTULO_NUMERACAO) || digitos === null || !["-", ".", "/"].includes(t("separador")))
        return { erro: "Confira o formato do código." }
      if (formato === "tipo-numero" && numeracao === "departamento")
        return { erro: "Sem o departamento no código, dois documentos teriam o mesmo código. Escolha outra numeração." }
      r.codigo = { formato, numeracao, digitos, separador: t("separador"), confirma: t("confirma") === "gestao" ? "gestao" : "autor" }
      r.rodape = t("rodape").replace(/\s+/g, " ").slice(0, 160)
      return { regras: r }
    }
    case "partes": {
      const omitidas: RegrasDocumentos["partesOmitidas"] = {}
      for (const tipo of TIPOS_COM_SIGLA) {
        const usa = new Set(d.getAll(`partes_${tipo}`).map(String))
        const fora = partesDoTipo(tipo)
          .filter((p) => !usa.has(p.chave))
          .map((p) => p.chave)
        if (fora.length === partesDoTipo(tipo).length) return { erro: `${rotuloTipo(tipo)}: deixe pelo menos uma parte.` }
        if (fora.length) omitidas[tipo] = fora
      }
      r.partesOmitidas = omitidas
      return { regras: r }
    }
    case "elabora":
      r.elabora = t("elabora") === "departamento" ? "departamento" : "edicao"
      return { regras: r }
    case "aprova": {
      if (!t("cargo_maximo")) return { erro: "Informe o nome do cargo máximo da entidade." }
      r.aprova = {
        umDepartamento: t("um_departamento") === "maximo" ? "maximo" : "coordenador",
        cargoMaximo: t("cargo_maximo").slice(0, 120),
        autor: t("autor") === "1",
      }
      return { regras: r }
    }
    case "prazos": {
      const dias = inteiro("apos_mudanca", 1, 730)
      const meses = inteiro("periodica", 1, 120)
      if (dias === null) return { erro: "O prazo após mudança vai de 1 a 730 dias." }
      if (meses === null) return { erro: "A revisão periódica vai de 1 a 120 meses." }
      r.prazos = { aposMudancaDias: dias, periodicaMeses: meses }
      return { regras: r }
    }
    case "assinatura": {
      const marcados = new Set(d.getAll("assinatura").map(String))
      r.assinatura = TIPOS_COM_SIGLA.filter((x) => marcados.has(x))
      const leem = new Set(d.getAll("ciencia").map(String))
      const prazoDias = inteiro("ciencia_prazo", 1, 365)
      if (t("ciencia_prazo") !== "" && prazoDias === null) return { erro: "O prazo para ler vai de 1 a 365 dias. Deixe em branco para não ter prazo." }
      r.ciencia = { tipos: TIPOS_COM_SIGLA.filter((x) => leem.has(x)), quem: t("ciencia_quem") === "todos" ? "todos" : "departamentos", prazoDias }
      r.departamentoFormularios = departamentos.some((x) => x.id === t("departamento_formularios")) ? t("departamento_formularios") : null
      return { regras: r }
    }
    case "conferencia":
      return { regras: r }
  }
}

/** O que falta para gerar o procedimento, com a etapa onde se resolve. */
export function faltasDasRegras(
  r: RegrasDocumentos,
  departamentos: Departamento[],
  pessoas: { maximoId: string | null; alternativoId: string | null }
): { etapa: Etapa; texto: string }[] {
  const f: { etapa: Etapa; texto: string }[] = []
  const semTipo = TIPOS_COM_SIGLA.filter((t) => !r.siglasTipo[t])
  if (semTipo.length) f.push({ etapa: "tipos", texto: `Sigla de: ${semTipo.map(rotuloTipo).join(", ")}.` })
  if (departamentos.length === 0) f.push({ etapa: "departamentos", texto: "A entidade não tem departamentos cadastrados." })
  const semDepto = departamentos.filter((d) => !r.siglasDepartamento[d.id])
  if (semDepto.length) f.push({ etapa: "departamentos", texto: `Sigla de: ${semDepto.map((d) => d.nome).join(", ")}.` })
  if (!r.siglaVarios) f.push({ etapa: "departamentos", texto: "Sigla para documento de mais de um departamento." })
  if (!r.aprova.cargoMaximo) f.push({ etapa: "aprova", texto: "Nome do cargo máximo." })
  if (!pessoas.maximoId) f.push({ etapa: "aprova", texto: "Quem ocupa o cargo máximo." })
  if (!pessoas.alternativoId) f.push({ etapa: "aprova", texto: "Aprovador alternativo." })
  if (pessoas.maximoId && pessoas.maximoId === pessoas.alternativoId)
    f.push({ etapa: "aprova", texto: "O aprovador alternativo precisa ser outra pessoa." })
  if (!departamentos.some((d) => d.id === r.departamentoFormularios))
    f.push({ etapa: "assinatura", texto: "Departamento responsável pelos formulários padrão." })
  return f
}

// ── Código ───────────────────────────────────────────────────────────────────

export const ROTULO_FORMATO: Record<FormatoCodigo, string> = {
  "tipo-departamento-numero": "Tipo, departamento e número",
  "departamento-tipo-numero": "Departamento, tipo e número",
  "tipo-numero": "Tipo e número",
}
export const ROTULO_NUMERACAO: Record<Numeracao, string> = {
  departamento: "Uma sequência para cada tipo em cada departamento",
  tipo: "Uma sequência para cada tipo",
  geral: "Uma sequência única para todos os documentos",
}

/** Começo do código, antes do número; ou a sigla que falta. */
export function prefixoCodigo(
  r: RegrasDocumentos,
  tipo: TipoControlado,
  departamentos: string[]
): { prefixo: string; serie: string; erro?: undefined } | { erro: string } {
  const st = r.siglasTipo[tipo]
  if (!st) return { erro: `As regras não têm sigla para ${rotuloTipo(tipo)}.` }
  const unico = departamentos.length === 1 ? departamentos[0] : null
  const sd = unico ? r.siglasDepartamento[unico] : r.siglaVarios
  const usaDepto = r.codigo.formato !== "tipo-numero"
  if (usaDepto && !sd) {
    return { erro: "Este departamento ainda não tem sigla nas regras. Peça à gestão de Documentos para incluí-la numa nova revisão do procedimento." }
  }
  const s = r.codigo.separador
  const prefixo =
    r.codigo.formato === "tipo-numero" ? `${st}${s}` : r.codigo.formato === "departamento-tipo-numero" ? `${sd}${s}${st}${s}` : `${st}${s}${sd}${s}`
  const serie = r.codigo.numeracao === "geral" ? "geral" : r.codigo.numeracao === "tipo" ? `tipo:${tipo}` : `tipo:${tipo}|dep:${unico ?? "varios"}`
  return { prefixo, serie }
}

export const comNumero = (r: RegrasDocumentos, prefixo: string, n: number) => `${prefixo}${String(n).padStart(r.codigo.digitos, "0")}`

/** Código e revisão do próprio procedimento norteador na primeira emissão. */
export function identidadeDoProcedimento(r: RegrasDocumentos): {
  codigo: string | null
  numero: number | null
  revisao: number
  motivo: string | null
} {
  if (r.externo) {
    return {
      codigo: r.externo.codigo,
      numero: null,
      revisao: r.externo.revisao + 1,
      motivo: `Continua o procedimento ${r.externo.codigo}, revisão ${numeroRevisao(r.externo.revisao)}, emitido fora do sistema.`,
    }
  }
  const p = prefixoCodigo(r, "procedimento", [])
  return { codigo: p.erro !== undefined ? null : comNumero(r, p.prefixo, 1), numero: 1, revisao: r.primeiraRevisao, motivo: null }
}

/** Frase dos formulários sobre quem aprova. */
export function quemAprovaEmTexto(r: RegrasDocumentos): string {
  const cargo = r.aprova.cargoMaximo || "o cargo máximo da entidade"
  return r.aprova.umDepartamento === "maximo" ? `Aprova ${cargo}.` : `Com um departamento, aprova a coordenação dele. Com mais de um, ${cargo}.`
}

// ── Partes ───────────────────────────────────────────────────────────────────

export function partesPelasRegras(r: RegrasDocumentos, tipo: TipoControlado): ParteModelo[] {
  const fora = new Set(r.partesOmitidas[tipo] ?? [])
  return partesDoTipo(tipo).filter((p) => !fora.has(p.chave))
}

// ── Procedimento gerado ──────────────────────────────────────────────────────

export type ParteGerada = ParteModelo & { texto: string; travada: boolean; omitida: boolean }

const lista = (itens: string[]) => `[ul]${itens.map((i) => `[li]${i}[/li]`).join("")}[/ul]`
const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const enumerar = (v: string[]) => (v.length < 2 ? v.join("") : `${v.slice(0, -1).join(", ")} e ${v.at(-1)}`)
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export const CHAVE_COMPLEMENTAR = "complementar"

/** O texto do procedimento norteador. Só a parte complementar é livre. */
export function gerarProcedimento(r: RegrasDocumentos, ctx: { entidade: string; departamentos: Departamento[] }): ParteGerada[] {
  const deps = ctx.departamentos.filter((d) => r.siglasDepartamento[d.id])
  const exemplo = prefixoCodigo(r, "procedimento", deps[0] ? [deps[0].id] : [])
  const codigoExemplo = exemplo.erro !== undefined ? "" : comNumero(r, exemplo.prefixo, 4)
  const cargo = r.aprova.cargoMaximo
  const umDepto =
    r.aprova.umDepartamento === "coordenador"
      ? `Documento de um departamento: aprova a coordenação dele. Sem coordenação, ou se ela não puder decidir, aprova ${cargo}.`
      : `Documento de um departamento: aprova ${cargo}.`
  const partes: [string, string, string][] = [
    [
      "objetivo",
      "Objetivo",
      `Definir como os documentos controlados de ${ctx.entidade} são elaborados, codificados, aprovados, revisados e consultados.`,
    ],
    [
      "abrangencia",
      "Abrangência",
      `Todos os departamentos. São documentos controlados:\n${lista(
        TIPOS_COM_SIGLA.map((t) => `${rotuloTipo(t)}: ${minuscula(finalidadeTipo(t))}`)
      )}\nAlvarás, estatuto, certidões e outros arquivos recebidos prontos não são documentos controlados.`,
    ],
    [
      "responsabilidades",
      "Responsabilidades",
      lista([
        r.elabora === "departamento"
          ? "Elaborar e revisar: quem tem a permissão de criar documentos e faz parte de um dos departamentos abrangidos."
          : "Elaborar e revisar: quem tem a permissão de criar documentos.",
        umDepto,
        `Documento de mais de um departamento: aprova ${cargo}.`,
        `Este procedimento: elabora a gestão de documentos e aprova ${cargo}.`,
        r.aprova.autor
          ? "O autor pode aprovar o próprio documento, se for quem aprova."
          : "O autor não aprova o próprio documento: a decisão sobe para o nível seguinte.",
        `Se ${cargo} não puder decidir${r.aprova.autor ? "" : ", inclusive por ser autor"}, decide a pessoa indicada como aprovadora alternativa. Quem aprova pode ter substituto por período.`,
        "Todos os funcionários: consultar e seguir a revisão vigente.",
      ]),
    ],
    [
      "siglas",
      "Siglas e definições",
      `Tipos de documento:\n${lista(TIPOS_COM_SIGLA.map((t) => `${r.siglasTipo[t] ?? ""}: ${rotuloTipo(t)}`))}\nDepartamentos:\n${lista([
        ...deps.map((d) => `${r.siglasDepartamento[d.id]}: ${d.nome}`),
        `${r.siglaVarios}: mais de um departamento`,
      ])}`,
    ],
    [
      "descricao",
      "Descrição do procedimento",
      [
        "[h3]Código[/h3]",
        `O código é formado por ${minuscula(ROTULO_FORMATO[r.codigo.formato])}, como em ${codigoExemplo}. ${ROTULO_NUMERACAO[r.codigo.numeracao]}. O sistema sugere o número e ${
          r.codigo.confirma === "gestao" ? "a gestão de documentos confirma" : "quem elabora confirma"
        }. Um código já usado não é reaproveitado e continua localizando o documento.`,
        "[h3]Partes de cada tipo[/h3]",
        lista(TIPOS_COM_SIGLA.map((t) => `${rotuloTipo(t)}: ${enumerar(partesPelasRegras(r, t).map((p) => p.titulo))}`)),
        "Código, revisão, situação, aprovador e histórico de revisões são preenchidos pelo sistema e nunca são omitidos.",
        "[h3]Elaboração e aprovação[/h3]",
        `[ol]${[
          "Quem elabora escreve o rascunho no sistema.",
          "Dado que falta fica marcado, e o documento não segue para aprovação enquanto houver um.",
          "Quem aprova lê o texto, aprova ou devolve com o motivo.",
          ...(r.assinatura.length
            ? [`${enumerar(r.assinatura.map(rotuloTipo))}: depois da aprovação, ${cargo} assina eletronicamente em nome da entidade.`]
            : []),
          `${r.assinatura.length ? "Aprovado e, quando for o caso, assinado" : "Aprovado"}, o documento entra em vigor, e a revisão anterior sai de uso no mesmo momento.`,
        ]
          .map((i) => `[li]${i}[/li]`)
          .join("")}[/ol]`,
        "[h3]Revisão[/h3]",
        `A primeira emissão é a revisão ${numeroRevisao(r.primeiraRevisao)}. Toda alteração gera uma revisão nova, com o motivo. Há uma só revisão vigente de cada documento.`,
      ].join("\n"),
    ],
    [
      "controles",
      "Controles",
      lista([
        `Mudança destas regras: os documentos atingidos são revisados em até ${plural(r.prazos.aposMudancaDias, "dia", "dias")}.`,
        `Revisão periódica: cada documento é revisado a cada ${plural(r.prazos.periodicaMeses, "mês", "meses")}, contados da entrada em vigor.`,
        `Leitura: ${
          r.ciencia.tipos.length ? `${enumerar(r.ciencia.tipos.map(rotuloTipo))} e os documentos marcados pela gestão` : "os documentos marcados pela gestão"
        } pedem a confirmação de ${r.ciencia.quem === "todos" ? "todos os funcionários que podem consultá-los" : "quem trabalha nos departamentos abrangidos"}, a cada revisão que muda o texto${r.ciencia.prazoDias ? `, em até ${plural(r.ciencia.prazoDias, "dia", "dias")} do aviso` : ""}.`,
        "Documento controlado não é apagado: fica cancelado, se nunca vigorou, ou obsoleto, se saiu de uso.",
        "O sistema guarda quem elaborou, quem aprovou, as datas e os motivos.",
        ...(r.rodape ? [`Rodapé dos documentos: ${r.rodape}`] : []),
      ]),
    ],
    ["referencias", "Referências", "Estatuto da entidade e demais normas internas em vigor."],
    [
      "registros",
      "Registros associados",
      lista(["Histórico de cada documento no sistema.", "Ficha de presença em treinamento, formulário criado com base neste procedimento."]),
    ],
    [
      "vigencia",
      "Vigência e revisão",
      "Este procedimento vale a partir da aprovação. As regras que ele descreve só mudam com uma nova revisão deste documento.",
    ],
  ]
  return [
    ...partes.map(([chave, titulo, texto]) => ({ chave, titulo, texto, travada: true, omitida: false })),
    { chave: CHAVE_COMPLEMENTAR, titulo: "Texto complementar", texto: "", travada: false, omitida: true },
  ]
}

// ── O que muda ───────────────────────────────────────────────────────────────

type Alcance = { quem: "todos" | "nenhum" | "varios" } | { quem: "tipo"; tipo: TipoControlado } | { quem: "departamento"; id: string }
export type MudancaDeRegra = { texto: string; alcance: Alcance }

const NENHUM: Alcance = { quem: "nenhum" }

/** Um código de procedimento, para mostrar o formato. */
function codigoDeExemplo(r: RegrasDocumentos, departamentos: Departamento[]): string {
  const depto = departamentos.find((d) => r.siglasDepartamento[d.id])
  const p = prefixoCodigo(r, "procedimento", depto ? [depto.id] : [])
  return p.erro !== undefined ? "" : comNumero(r, p.prefixo, 4)
}

/** Compara duas configurações. Vazio = só correção de texto, que não atinge outros documentos. */
export function compararRegras(a: RegrasDocumentos, b: RegrasDocumentos, departamentos: Departamento[]): MudancaDeRegra[] {
  const m: MudancaDeRegra[] = []
  const nome = (id: string) => departamentos.find((d) => d.id === id)?.nome ?? "departamento fora de uso"
  const usaDepto = b.codigo.formato !== "tipo-numero"
  for (const t of TIPOS_COM_SIGLA) {
    if ((a.siglasTipo[t] ?? "") !== (b.siglasTipo[t] ?? ""))
      m.push({
        texto: `Sigla de ${rotuloTipo(t)}: ${a.siglasTipo[t] ?? "nenhuma"} para ${b.siglasTipo[t] ?? "nenhuma"}`,
        alcance: { quem: "tipo", tipo: t },
      })
    const pa = partesPelasRegras(a, t)
    const pb = partesPelasRegras(b, t)
    const saem = pa.filter((x) => !pb.some((y) => y.chave === x.chave)).map((x) => x.titulo)
    const entram = pb.filter((x) => !pa.some((y) => y.chave === x.chave)).map((x) => x.titulo)
    if (saem.length || entram.length)
      m.push({
        texto: `Partes de ${rotuloTipo(t)}: ${[entram.length && `entra ${enumerar(entram)}`, saem.length && `sai ${enumerar(saem)}`].filter(Boolean).join("; ")}`,
        alcance: { quem: "tipo", tipo: t },
      })
  }
  for (const id of new Set([...Object.keys(a.siglasDepartamento), ...Object.keys(b.siglasDepartamento)])) {
    const [x, y] = [a.siglasDepartamento[id], b.siglasDepartamento[id]]
    if (x === y) continue
    if (!x) m.push({ texto: `Departamento incluído: ${nome(id)}, sigla ${y}`, alcance: NENHUM })
    else
      m.push({
        texto: y ? `Sigla de ${nome(id)}: ${x} para ${y}` : `Departamento retirado: ${nome(id)}, sigla ${x}`,
        alcance: usaDepto && y ? { quem: "departamento", id } : NENHUM,
      })
  }
  if (a.siglaVarios !== b.siglaVarios)
    m.push({ texto: `Sigla de mais de um departamento: ${a.siglaVarios} para ${b.siglaVarios}`, alcance: usaDepto ? { quem: "varios" } : NENHUM })
  if (a.codigo.formato !== b.codigo.formato || a.codigo.separador !== b.codigo.separador || a.codigo.digitos !== b.codigo.digitos)
    m.push({ texto: `Formato do código: ${codigoDeExemplo(a, departamentos)} para ${codigoDeExemplo(b, departamentos)}`, alcance: { quem: "todos" } })
  if (a.rodape !== b.rodape) m.push({ texto: "Texto do rodapé", alcance: { quem: "todos" } })
  const outras: [boolean, string][] = [
    [a.titulo !== b.titulo, "Título do procedimento"],
    [a.codigo.numeracao !== b.codigo.numeracao, "Sequência da numeração"],
    [a.codigo.confirma !== b.codigo.confirma, "Quem confirma o número"],
    [a.primeiraRevisao !== b.primeiraRevisao, "Número da primeira revisão"],
    [a.elabora !== b.elabora, "Quem elabora"],
    [
      a.aprova.umDepartamento !== b.aprova.umDepartamento || a.aprova.autor !== b.aprova.autor || a.aprova.cargoMaximo !== b.aprova.cargoMaximo,
      "Quem aprova",
    ],
    [a.prazos.aposMudancaDias !== b.prazos.aposMudancaDias || a.prazos.periodicaMeses !== b.prazos.periodicaMeses, "Prazos"],
    [[...a.assinatura].sort().join() !== [...b.assinatura].sort().join(), "Tipos que exigem assinatura"],
    [a.ciencia.quem !== b.ciencia.quem || a.ciencia.prazoDias !== b.ciencia.prazoDias || [...a.ciencia.tipos].sort().join() !== [...b.ciencia.tipos].sort().join(), "Confirmação de leitura"],
    [a.departamentoFormularios !== b.departamentoFormularios, "Departamento dos formulários padrão"],
  ]
  for (const [mudou, texto] of outras) if (mudou) m.push({ texto, alcance: NENHUM })
  return m
}

/** O documento precisa de revisão por causa destas mudanças? */
export function documentoAtingido(mudancas: MudancaDeRegra[], doc: { tipo: string | null; departamentos: string[] }): boolean {
  return mudancas.some(({ alcance: x }) =>
    x.quem === "todos"
      ? true
      : x.quem === "tipo"
        ? x.tipo === doc.tipo
        : x.quem === "departamento"
          ? doc.departamentos.length === 1 && doc.departamentos[0] === x.id
          : x.quem === "varios"
            ? doc.departamentos.length > 1
            : false
  )
}

// ── Revisão em cadeia ────────────────────────────────────────────────────────

export type NaCadeia = {
  tipo: TipoControlado
  vigente: { mudancas: MudancaDeRegra[]; departamentos: string[]; numero: number | null } | null
  aberta: { mudancas: MudancaDeRegra[]; departamentos: string[]; numero: number | null; situacao: string } | null
}

/**
 * O que a mudança das regras faz com um documento. As mudanças de cada revisão
 * são contadas das regras dela até as que valem agora: uma mudança que a
 * revisão em aprovação já seguia não a devolve.
 */
export function conferirNaCadeia(d: NaCadeia): { atingido: boolean; devolver: boolean } {
  const atinge = (r: NaCadeia["aberta"] | NaCadeia["vigente"]) => r !== null && documentoAtingido(r.mudancas, { tipo: d.tipo, departamentos: r.departamentos })
  const devolver = d.aberta !== null && d.aberta.situacao !== "rascunho" && atinge(d.aberta)
  return { atingido: d.vigente ? atinge(d.vigente) || devolver : devolver, devolver }
}

/** Código pelas regras novas com o MESMO número: a cadeia nunca numera (null = uma pessoa define). */
export function codigoNaCadeia(r: RegrasDocumentos, tipo: TipoControlado, departamentos: string[], numero: number | null): string | null {
  const p = prefixoCodigo(r, tipo, departamentos)
  return p.erro !== undefined || numero === null ? null : comNumero(r, p.prefixo, numero)
}

/** O documento pede a confirmação de leitura? */
export function exigeCiencia(r: RegrasDocumentos, d: { tipo: string | null; marcado: boolean }): boolean {
  return d.marcado || r.ciencia.tipos.some((t) => t === d.tipo)
}

/** Data (AAAA-MM-DD) somada de dias ou meses; fim de mês não transborda. */
export function somarPrazo(inicio: string, p: { dias?: number; meses?: number }): string {
  const [a, m, d] = inicio.slice(0, 10).split("-").map(Number)
  if (p.meses) {
    const alvo = new Date(Date.UTC(a, m - 1 + p.meses, 1))
    const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate()
    alvo.setUTCDate(Math.min(d, ultimo))
    return alvo.toISOString().slice(0, 10)
  }
  return new Date(Date.UTC(a, m - 1, d + (p.dias ?? 0))).toISOString().slice(0, 10)
}

// ── Formulários padrão ───────────────────────────────────────────────────────

export const FORMULARIOS_PADRAO: { chave: string; titulo: string; textos: Record<string, string> }[] = [
  {
    chave: "ficha_presenca",
    titulo: "Ficha de presença em treinamento",
    textos: {
      objetivo: "Registrar quem participou de um treinamento.",
      abrangencia: "Todos os treinamentos oferecidos aos funcionários.",
      responsabilidades: "Quem conduz o treinamento confere os dados e recolhe as assinaturas.",
      siglas: "Não há siglas próprias neste formulário.",
      instrucoes: lista([
        "Preencha uma ficha para cada turma.",
        "Cada participante assina ao lado do próprio nome.",
        "Entregue a ficha assinada ao departamento responsável.",
      ]),
      campos: lista([
        "Treinamento",
        "Data, horário e local",
        "Carga horária",
        "Nome de quem conduziu",
        "Nome, departamento e assinatura de cada participante",
      ]),
      declaracoes: "Declaro que participei do treinamento identificado nesta ficha.",
      referencias: "Procedimento de elaboração e controle de documentos.",
      registros: "Ficha assinada, guardada pelo departamento responsável.",
      vigencia: "Vale a partir da aprovação e é revisto conforme o procedimento de elaboração e controle de documentos.",
    },
  },
]
