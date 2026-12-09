/**
 * RELATÓRIO DE FUNCIONÁRIOS (09/12/2026). Módulo puro: colunas, filtros,
 * ordenação e formatação. A base (uma linha por pessoa) é montada em
 * `src/lib/db/pessoal-relatorio.ts`; a tela e o CSV usam as mesmas funções.
 *
 * Pedido: "ao entrar na área de funcionários, eu só vejo a lista deles" —
 * aqui se escolhe o recorte (filtros) e o que aparece (colunas), com CSV e
 * impressão. Atalhos prontos em ATALHOS_RELATORIO.
 */

import { formatarData, formatarMoeda, formatarTelefone } from "@/lib/formato"
import { vinculoAtivo } from "@/lib/vinculo-ativo"

export type LinhaRelatorioFuncionario = {
  usuarioId: string
  nome: string | null
  nomeGuerra: string | null
  cpf: string | null
  /** AAAA-MM-DD. */
  nascimento: string | null
  sexo: string | null
  estadoCivil: string | null
  escolaridade: string | null
  whatsapp: string | null
  email: string | null
  emailCorporativo: string | null
  matricula: string | null
  cargo: string | null
  cbo: string | null
  lotacao: string | null
  regime: string | null
  contrato: string | null
  admissao: string | null
  demissao: string | null
  motivoDesligamento: string | null
  jornada: string | null
  funcoes: string[]
  /** O principal primeiro. */
  departamentos: string[]
  /** Degrau do lançamento mais recente ('428-B · Júnior'). */
  nivel: string | null
  salarioBase: number | null
  /** Alíquota do anuênio mais recente ('4%'). */
  anuenio: string | null
  /** Dependentes ativos no cadastro do Pessoal. */
  dependentes: number
}

export const COLUNAS_FUNCIONARIOS = [
  { chave: "nome", rotulo: "Nome", grupo: "Pessoa" },
  { chave: "nomeGuerra", rotulo: "Nome de guerra", grupo: "Pessoa" },
  { chave: "cpf", rotulo: "CPF", grupo: "Pessoa" },
  { chave: "nascimento", rotulo: "Nascimento", grupo: "Pessoa" },
  { chave: "idade", rotulo: "Idade", grupo: "Pessoa" },
  { chave: "aniversario", rotulo: "Aniversário", grupo: "Pessoa" },
  { chave: "sexo", rotulo: "Sexo", grupo: "Pessoa" },
  { chave: "estadoCivil", rotulo: "Estado civil", grupo: "Pessoa" },
  { chave: "escolaridade", rotulo: "Escolaridade", grupo: "Pessoa" },
  { chave: "dependentes", rotulo: "Dependentes", grupo: "Pessoa" },
  { chave: "whatsapp", rotulo: "WhatsApp", grupo: "Contato" },
  { chave: "email", rotulo: "E-mail (login)", grupo: "Contato" },
  { chave: "emailCorporativo", rotulo: "E-mail corporativo", grupo: "Contato" },
  { chave: "matricula", rotulo: "Matrícula", grupo: "Vínculo" },
  { chave: "cargo", rotulo: "Cargo", grupo: "Vínculo" },
  { chave: "cbo", rotulo: "CBO", grupo: "Vínculo" },
  { chave: "lotacao", rotulo: "Lotação", grupo: "Vínculo" },
  { chave: "departamentos", rotulo: "Departamento", grupo: "Vínculo" },
  { chave: "funcoes", rotulo: "Funções", grupo: "Vínculo" },
  { chave: "jornada", rotulo: "Jornada", grupo: "Vínculo" },
  { chave: "contrato", rotulo: "Tipo de contrato", grupo: "Vínculo" },
  { chave: "regime", rotulo: "Regime de trabalho", grupo: "Vínculo" },
  { chave: "admissao", rotulo: "Admissão", grupo: "Vínculo" },
  { chave: "tempoCasa", rotulo: "Tempo de casa", grupo: "Vínculo" },
  { chave: "situacao", rotulo: "Situação", grupo: "Vínculo" },
  { chave: "demissao", rotulo: "Desligamento", grupo: "Vínculo" },
  { chave: "motivoDesligamento", rotulo: "Motivo do desligamento", grupo: "Vínculo" },
  { chave: "nivel", rotulo: "Nível salarial", grupo: "Carreira" },
  { chave: "salarioBase", rotulo: "Salário-base do nível", grupo: "Carreira" },
  { chave: "anuenio", rotulo: "Anuênio", grupo: "Carreira" },
] as const

export type ColunaFuncionario = (typeof COLUNAS_FUNCIONARIOS)[number]["chave"]

export const COLUNAS_PADRAO: ColunaFuncionario[] = ["nome", "cargo", "lotacao", "matricula", "admissao", "tempoCasa", "situacao"]

export const ORDENS_FUNCIONARIOS = [
  { chave: "nome", rotulo: "Nome" },
  { chave: "admissao", rotulo: "Admissão" },
  { chave: "aniversario", rotulo: "Aniversário (dia e mês)" },
  { chave: "nascimento", rotulo: "Idade" },
  { chave: "matricula", rotulo: "Matrícula" },
  { chave: "cargo", rotulo: "Cargo" },
  { chave: "lotacao", rotulo: "Lotação" },
] as const

export type FiltrosRelatorioFuncionarios = {
  busca?: string
  situacao?: string
  lotacao?: string
  cargo?: string
  departamento?: string
  contrato?: string
  jornada?: string
  sexo?: string
  aniversarioMes?: string
  admissaoDe?: string
  admissaoAte?: string
  idadeMin?: string
  idadeMax?: string
  dependentes?: string
  ordem?: string
  dir?: string
  colunas?: string
}

export const CHAVES_FILTRO_FUNCIONARIOS: (keyof FiltrosRelatorioFuncionarios)[] = [
  "busca",
  "situacao",
  "lotacao",
  "cargo",
  "departamento",
  "contrato",
  "jornada",
  "sexo",
  "aniversarioMes",
  "admissaoDe",
  "admissaoAte",
  "idadeMin",
  "idadeMax",
  "dependentes",
  "ordem",
  "dir",
  "colunas",
]

export const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const

/** Valor do filtro de lista que significa "campo vazio". */
export const SEM_VALOR = "__sem"

/** Atalhos: filtros e colunas prontos (o mês do aniversário é o corrente). */
export function atalhosRelatorio(hoje: string): { rotulo: string; descricao: string; filtros: FiltrosRelatorioFuncionarios }[] {
  const mes = String(Number(hoje.slice(5, 7)))
  return [
    {
      rotulo: "Aniversariantes do mês",
      descricao: `Quem faz aniversário em ${MESES[Number(mes) - 1]}`,
      filtros: { aniversarioMes: mes, ordem: "aniversario", colunas: "nome,aniversario,idade,lotacao,departamentos" },
    },
    {
      rotulo: "Contatos",
      descricao: "WhatsApp e e-mails",
      filtros: { colunas: "nome,whatsapp,email,emailCorporativo,lotacao,departamentos" },
    },
    {
      rotulo: "Tempo de casa",
      descricao: "Do mais antigo ao mais novo",
      filtros: { ordem: "admissao", colunas: "nome,cargo,admissao,tempoCasa,contrato" },
    },
    {
      rotulo: "Carreira",
      descricao: "Nível, salário-base e anuênio",
      filtros: { colunas: "nome,cargo,nivel,salarioBase,anuenio,admissao" },
    },
    {
      rotulo: "Dados pessoais",
      descricao: "CPF, nascimento, estado civil, dependentes",
      filtros: { colunas: "nome,cpf,nascimento,idade,sexo,estadoCivil,escolaridade,dependentes" },
    },
    {
      rotulo: "Desligados",
      descricao: "Quem saiu, quando e por quê",
      filtros: { situacao: "desligados", ordem: "admissao", colunas: "nome,cargo,admissao,demissao,tempoCasa,motivoDesligamento" },
    },
  ]
}

export function ehColuna(c: string): c is ColunaFuncionario {
  return COLUNAS_FUNCIONARIOS.some((x) => x.chave === c)
}

/** Colunas pedidas (CSV na URL) na ordem da lista; nenhuma válida → as padrão. */
export function colunasDoPedido(pedido: string | undefined): ColunaFuncionario[] {
  const pedidas = new Set((pedido ?? "").split(",").map((c) => c.trim()))
  const validas = COLUNAS_FUNCIONARIOS.map((c) => c.chave).filter((c) => pedidas.has(c))
  return validas.length ? validas : COLUNAS_PADRAO
}

/** Anos completos entre duas datas AAAA-MM-DD. */
export function anosCompletos(de: string, ate: string): number {
  const [a1, m1, d1] = de.slice(0, 10).split("-").map(Number)
  const [a2, m2, d2] = ate.slice(0, 10).split("-").map(Number)
  let anos = a2 - a1
  if (m2 < m1 || (m2 === m1 && d2 < d1)) anos--
  return anos
}

/** Meses completos entre duas datas AAAA-MM-DD. */
export function mesesCompletos(de: string, ate: string): number {
  const [a1, m1, d1] = de.slice(0, 10).split("-").map(Number)
  const [a2, m2, d2] = ate.slice(0, 10).split("-").map(Number)
  let meses = (a2 - a1) * 12 + (m2 - m1)
  if (d2 < d1) meses--
  return meses
}

export function idade(l: Pick<LinhaRelatorioFuncionario, "nascimento">, hoje: string): number | null {
  return l.nascimento ? anosCompletos(l.nascimento, hoje) : null
}

/** Da admissão até hoje — ou até o desligamento, para quem já saiu. */
export function tempoDeCasaMeses(l: Pick<LinhaRelatorioFuncionario, "admissao" | "demissao">, hoje: string): number | null {
  if (!l.admissao) return null
  const fim = l.demissao && l.demissao.slice(0, 10) < hoje ? l.demissao : hoje
  const meses = mesesCompletos(l.admissao, fim)
  return meses < 0 ? null : meses
}

export function formatarTempoDeCasa(meses: number | null): string {
  if (meses === null) return ""
  const anos = Math.floor(meses / 12)
  const resto = meses % 12
  const a = anos ? `${anos} ano${anos === 1 ? "" : "s"}` : ""
  const m = resto ? `${resto} ${resto === 1 ? "mês" : "meses"}` : ""
  return [a, m].filter(Boolean).join(" e ") || "menos de 1 mês"
}

export function situacaoDe(l: Pick<LinhaRelatorioFuncionario, "demissao">, hoje: string): string {
  if (!vinculoAtivo(l.demissao, hoje)) return "Desligado"
  return l.demissao ? `Desliga em ${formatarData(l.demissao)}` : "Ativo"
}

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR")
}

function numero(v: string | undefined): number | null {
  if (!v || !v.trim()) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Filtro de lista: vazio/"todos" passa; SEM_VALOR pede o campo vazio. */
function confere(valor: string | null, filtro: string | undefined): boolean {
  if (!filtro || filtro === "todos") return true
  if (filtro === SEM_VALOR) return !valor
  return valor === filtro
}

export function filtrarFuncionarios(
  base: LinhaRelatorioFuncionario[],
  f: FiltrosRelatorioFuncionarios,
  hoje: string
): LinhaRelatorioFuncionario[] {
  const termo = semAcento(f.busca?.trim() ?? "")
  const digitos = (f.busca ?? "").replace(/\D/g, "")
  const situacao = f.situacao ?? "ativos"
  const mes = numero(f.aniversarioMes)
  const idadeMin = numero(f.idadeMin)
  const idadeMax = numero(f.idadeMax)

  const linhas = base.filter((l) => {
    const ativo = vinculoAtivo(l.demissao, hoje)
    if (situacao === "ativos" && !ativo) return false
    if (situacao === "desligados" && ativo) return false
    if (termo) {
      const texto = [l.nome, l.nomeGuerra, l.matricula, l.cargo].map((c) => semAcento(c ?? "")).join(" ")
      const noCpf = digitos.length >= 3 && (l.cpf ?? "").replace(/\D/g, "").includes(digitos)
      if (!texto.includes(termo) && !noCpf) return false
    }
    if (!confere(l.lotacao, f.lotacao)) return false
    if (!confere(l.cargo, f.cargo)) return false
    if (!confere(l.contrato, f.contrato)) return false
    if (!confere(l.jornada, f.jornada)) return false
    if (!confere(l.sexo, f.sexo)) return false
    if (f.departamento && f.departamento !== "todos") {
      if (f.departamento === SEM_VALOR ? l.departamentos.length > 0 : !l.departamentos.includes(f.departamento)) return false
    }
    if (mes !== null && (!l.nascimento || Number(l.nascimento.slice(5, 7)) !== mes)) return false
    if (f.admissaoDe && (!l.admissao || l.admissao < f.admissaoDe)) return false
    if (f.admissaoAte && (!l.admissao || l.admissao > f.admissaoAte)) return false
    if (idadeMin !== null || idadeMax !== null) {
      const i = idade(l, hoje)
      if (i === null) return false
      if (idadeMin !== null && i < idadeMin) return false
      if (idadeMax !== null && i > idadeMax) return false
    }
    if (f.dependentes === "com" && l.dependentes === 0) return false
    if (f.dependentes === "sem" && l.dependentes > 0) return false
    return true
  })

  const fator = f.dir === "desc" ? -1 : 1
  const texto = (a: string | null, b: string | null) =>
    // Vazio sempre no fim, nos dois sentidos.
    !a && !b ? 0 : !a ? 1 / fator : !b ? -1 / fator : a.localeCompare(b, "pt-BR", { numeric: true })
  const nome = (a: LinhaRelatorioFuncionario, b: LinhaRelatorioFuncionario) => (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR")
  return [...linhas].sort((a, b) => {
    let r = 0
    switch (f.ordem) {
      case "admissao":
        r = texto(a.admissao, b.admissao)
        break
      case "aniversario":
        r = texto(a.nascimento?.slice(5, 10) ?? null, b.nascimento?.slice(5, 10) ?? null)
        break
      case "nascimento":
        // Idade crescente = nascimento decrescente.
        r = -texto(a.nascimento, b.nascimento)
        if (!a.nascimento || !b.nascimento) r = -r
        break
      case "matricula":
        // Ordem natural ("9" antes de "10"; "A12" entre as letras); vazio no fim.
        r = texto(a.matricula, b.matricula)
        break
      case "cargo":
        r = texto(a.cargo, b.cargo)
        break
      case "lotacao":
        r = texto(a.lotacao, b.lotacao)
        break
      default:
        r = nome(a, b)
    }
    return fator * r || nome(a, b)
  })
}

function cpfFormatado(cpf: string | null): string {
  const d = (cpf ?? "").replace(/\D/g, "")
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : (cpf ?? "")
}

/** Texto da célula (tela e CSV). Vazio → "". */
export function valorDaColuna(l: LinhaRelatorioFuncionario, c: ColunaFuncionario, hoje: string): string {
  switch (c) {
    case "cpf":
      return cpfFormatado(l.cpf)
    case "nascimento":
      return l.nascimento ? formatarData(l.nascimento) : ""
    case "idade": {
      const i = idade(l, hoje)
      return i === null ? "" : String(i)
    }
    case "aniversario":
      return l.nascimento ? `${l.nascimento.slice(8, 10)}/${l.nascimento.slice(5, 7)}` : ""
    case "whatsapp":
      return l.whatsapp ? formatarTelefone(l.whatsapp) : ""
    case "admissao":
      return l.admissao ? formatarData(l.admissao) : ""
    case "demissao":
      return l.demissao ? formatarData(l.demissao) : ""
    case "tempoCasa":
      return formatarTempoDeCasa(tempoDeCasaMeses(l, hoje))
    case "situacao":
      return situacaoDe(l, hoje)
    case "funcoes":
      return l.funcoes.join(", ")
    case "departamentos":
      return l.departamentos.join(", ")
    case "salarioBase":
      return l.salarioBase === null ? "" : formatarMoeda(l.salarioBase)
    case "dependentes":
      return String(l.dependentes)
    default:
      return l[c] ?? ""
  }
}

/** Valores distintos (não vazios) de um campo, para os selects. */
export function opcoesDe(base: LinhaRelatorioFuncionario[], campo: "lotacao" | "cargo" | "contrato" | "jornada" | "sexo"): string[] {
  return [...new Set(base.map((l) => l[campo]).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt-BR"))
}

export function departamentosDe(base: LinhaRelatorioFuncionario[]): string[] {
  return [...new Set(base.flatMap((l) => l.departamentos))].sort((a, b) => a.localeCompare(b, "pt-BR"))
}

/**
 * Célula do CSV. Difere da tela em dois pontos, por causa do Excel:
 * - salário vai como número com vírgula ("4200,00"), que dá para somar;
 * - matrícula com zero à esquerda vai como ="0123", senão o Excel corta o zero.
 * Texto que começa com = + - @ (ou tab/CR) ganha um apóstrofo na frente: o
 * Excel executaria como fórmula um nome ou contato digitado assim (CSV injection).
 */
export function valorCsv(l: LinhaRelatorioFuncionario, c: ColunaFuncionario, hoje: string): string {
  if (c === "salarioBase") return l.salarioBase === null ? "" : l.salarioBase.toFixed(2).replace(".", ",")
  const v = valorDaColuna(l, c, hoje)
  if (c === "matricula" && /^0\d*$/.test(v)) return `="${v}"`
  if (/^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v)) return `'${v}`
  return v
}

export type CategoriaColuna = "identificacao" | "cpf" | "trabalhista" | "financeiro"

/** Categorias de dado pessoal que as colunas escolhidas levam (livro de exportações). */
export function categoriasDasColunas(colunas: ColunaFuncionario[]): CategoriaColuna[] {
  const grupo = (c: ColunaFuncionario) => COLUNAS_FUNCIONARIOS.find((x) => x.chave === c)?.grupo
  const cats: CategoriaColuna[] = ["identificacao"]
  if (colunas.includes("cpf")) cats.push("cpf")
  if (colunas.some((c) => grupo(c) === "Vínculo")) cats.push("trabalhista")
  if (colunas.some((c) => grupo(c) === "Carreira")) cats.push("financeiro")
  return cats
}

/** Colunas do pedido: checkboxes "col" (uma por coluna) ou "colunas" (CSV, nos atalhos). */
export function pedidoDeColunas(col: string | string[] | null | undefined, colunas: string | null | undefined): string | undefined {
  const lista = Array.isArray(col) ? col : col ? [col] : []
  return lista.length ? lista.join(",") : (colunas ?? undefined)
}

/** CSV com ";" e BOM (abre direto no Excel em português). */
export function csvFuncionarios(linhas: LinhaRelatorioFuncionario[], colunas: ColunaFuncionario[], hoje: string): string {
  const escapar = (v: string) => (/[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const cabecalho = colunas.map((c) => COLUNAS_FUNCIONARIOS.find((x) => x.chave === c)?.rotulo ?? c)
  return (
    "﻿" +
    [cabecalho.join(";"), ...linhas.map((l) => colunas.map((c) => escapar(valorCsv(l, c, hoje))).join(";"))].join("\r\n")
  )
}
