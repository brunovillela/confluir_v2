/**
 * RELATÓRIO DE FUNCIONÁRIOS (09/12/2026). Módulo puro: colunas, filtros,
 * ordenação e formatação. A base (uma linha por pessoa) é montada em
 * `src/lib/db/pessoal-relatorio.ts`; a tela e o CSV usam as mesmas funções.
 *
 * Pedido: "ao entrar na área de funcionários, eu só vejo a lista deles" —
 * aqui se escolhe o recorte (filtros) e o que aparece (colunas), com CSV e
 * impressão. Atalhos prontos em ATALHOS_RELATORIO.
 */

import { ORDEM_SITUACAO, ROTULO_SITUACAO, type ChaveSituacao } from "@/lib/ferias-painel"
import { formatarData, formatarMoeda, formatarTelefone } from "@/lib/formato"
import type { GrupoTitular } from "@/lib/plano-saude"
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
  /** Os mesmos dependentes, com nome, parentesco e nascimento (AAAA-MM-DD). */
  dependentesLista?: DependenteRelatorio[]
  /** Férias (só de quem está ativo): a mesma situação da tela de Férias. */
  ferias?: FeriasRelatorio | null
  /** Plano de saúde no mês corrente (a mesma conta da conferência do mês). */
  plano?: PlanoRelatorio | null
  /** ASO mais recente: só data, tipo e vencimento (nunca o parecer nem o arquivo). */
  aso?: AsoRelatorio | null
  /** Endereço principal (o favorito, senão o mais recente). */
  endereco?: EnderecoRelatorio | null
  /** Treinamentos feitos, do mais recente para o mais antigo. */
  treinamentos?: TreinamentoRelatorio[]
  /** Conta para pagamento: só se existe e o banco (nunca agência, conta ou Pix). */
  contaBancaria?: { banco: string | null } | null
  /** Contatos de emergência (nome, parentesco e telefone só com dígitos). */
  contatosEmergencia?: { nome: string; vinculo: string | null; telefone: string }[]
}

export type AsoRelatorio = { data: string | null; tipo: string | null; vencimento: string | null }

export type EnderecoRelatorio = {
  logradouro: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  estado: string | null
  cep: string | null
}

export type TreinamentoRelatorio = { nome: string; termino: string | null }

export type PlanoRelatorio = {
  /** "Contrato — Produto" de cada grupo em que a pessoa é titular. */
  planos: string[]
  /** Vidas: o titular e os dependentes e agregados dele. */
  vidas: number
  mensalidade: number
  entidade: number
  /** Desconto do funcionário no mês (mensalidade + coparticipação). */
  desconto: number
  alertas: string[]
}

export type DependenteRelatorio = { nome: string | null; parentesco: string | null; nascimento: string | null }

export type FeriasRelatorio = {
  chave: ChaveSituacao
  /** Complemento já em texto ("vence em 32 dias", "até 10/12/2026"). */
  detalhe: string | null
  /** Dias de saldo nos períodos em aberto (já descontados os gozos marcados). */
  saldo: number
  /** Fim do período concessivo em aberto que vence primeiro e ainda tem saldo. */
  prazo: string | null
  proximoInicio: string | null
  proximoAutorizado: boolean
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
  { chave: "whatsapp", rotulo: "WhatsApp", grupo: "Contato" },
  { chave: "email", rotulo: "E-mail (login)", grupo: "Contato" },
  { chave: "emailCorporativo", rotulo: "E-mail corporativo", grupo: "Contato" },
  { chave: "cidade", rotulo: "Cidade", grupo: "Contato" },
  { chave: "bairro", rotulo: "Bairro", grupo: "Contato" },
  { chave: "endereco", rotulo: "Endereço completo", grupo: "Contato" },
  { chave: "contatoEmergencia", rotulo: "Contato de emergência", grupo: "Contato" },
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
  { chave: "feriasSituacao", rotulo: "Situação das férias", grupo: "Férias" },
  { chave: "feriasSaldo", rotulo: "Saldo de férias (dias)", grupo: "Férias" },
  { chave: "feriasPrazo", rotulo: "Prazo para gozar", grupo: "Férias" },
  { chave: "feriasProximas", rotulo: "Próximas férias", grupo: "Férias" },
  { chave: "planoNome", rotulo: "Plano de saúde", grupo: "Plano de saúde" },
  { chave: "planoVidas", rotulo: "Vidas no plano", grupo: "Plano de saúde" },
  { chave: "planoMensalidade", rotulo: "Mensalidade do mês", grupo: "Plano de saúde" },
  { chave: "planoEntidade", rotulo: "Parte da entidade", grupo: "Plano de saúde" },
  { chave: "planoDesconto", rotulo: "Desconto do funcionário", grupo: "Plano de saúde" },
  { chave: "planoAlertas", rotulo: "Alertas do plano", grupo: "Plano de saúde" },
  { chave: "dependentes", rotulo: "Dependentes", grupo: "Dependentes" },
  { chave: "dependentesMenores14", rotulo: "Menores de 14 anos", grupo: "Dependentes" },
  { chave: "dependentesMenores21", rotulo: "Menores de 21 anos", grupo: "Dependentes" },
  { chave: "dependentesNomes", rotulo: "Dependentes (nome, parentesco e idade)", grupo: "Dependentes" },
  { chave: "asoUltimo", rotulo: "Último ASO", grupo: "Saúde e treinamentos" },
  { chave: "asoVencimento", rotulo: "Vencimento do ASO", grupo: "Saúde e treinamentos" },
  { chave: "asoSituacao", rotulo: "Situação do ASO", grupo: "Saúde e treinamentos" },
  { chave: "treinamentos", rotulo: "Treinamentos", grupo: "Saúde e treinamentos" },
  { chave: "pendencias", rotulo: "Pendências de cadastro", grupo: "Cadastro" },
  { chave: "contaBancaria", rotulo: "Conta bancária", grupo: "Cadastro" },
] as const

export type ColunaFuncionario = (typeof COLUNAS_FUNCIONARIOS)[number]["chave"]

// Na ordem da lista: é como a tabela sempre as mostrou.
export const COLUNAS_PADRAO: ColunaFuncionario[] = ["nome", "matricula", "cargo", "lotacao", "admissao", "tempoCasa", "situacao"]

export const ORDENS_FUNCIONARIOS = [
  { chave: "nome", rotulo: "Nome" },
  { chave: "admissao", rotulo: "Admissão" },
  { chave: "aniversario", rotulo: "Aniversário (dia e mês)" },
  { chave: "idade", rotulo: "Idade" },
  { chave: "matricula", rotulo: "Matrícula" },
  { chave: "cargo", rotulo: "Cargo" },
  { chave: "lotacao", rotulo: "Lotação" },
  { chave: "feriasPrazo", rotulo: "Prazo das férias" },
  { chave: "salarioBase", rotulo: "Salário-base" },
  { chave: "demissao", rotulo: "Desligamento" },
  { chave: "pendencias", rotulo: "Pendências de cadastro" },
  { chave: "asoSituacao", rotulo: "Situação do ASO" },
  { chave: "asoVencimento", rotulo: "Vencimento do ASO" },
] as const

export type FiltrosRelatorioFuncionarios = {
  busca?: string
  situacao?: string
  /** Filtros de lista aceitam mais de um valor, separados por SEPARADOR_FILTRO. */
  lotacao?: string
  cargo?: string
  departamento?: string
  contrato?: string
  jornada?: string
  sexo?: string
  funcao?: string
  estadoCivil?: string
  escolaridade?: string
  nivel?: string
  cidade?: string
  /** Situação do ASO: "atencao" (vencido, vencendo ou sem ASO) ou uma das chaves de SituacaoAso. */
  aso?: string
  /** "com" ou "sem" contato de emergência. */
  emergencia?: string
  salarioMin?: string
  salarioMax?: string
  demissaoDe?: string
  demissaoAte?: string
  /** "com": quem tem alguma pendência de cadastro. */
  pendencias?: string
  aniversarioMes?: string
  admissaoDe?: string
  admissaoAte?: string
  idadeMin?: string
  idadeMax?: string
  /** Anos completos de casa (até o desligamento, para quem saiu). */
  tempoCasaMin?: string
  tempoCasaMax?: string
  dependentes?: string
  feriasSituacao?: string
  plano?: string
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
  "funcao",
  "estadoCivil",
  "escolaridade",
  "nivel",
  "cidade",
  "aso",
  "emergencia",
  "salarioMin",
  "salarioMax",
  "demissaoDe",
  "demissaoAte",
  "pendencias",
  "aniversarioMes",
  "admissaoDe",
  "admissaoAte",
  "idadeMin",
  "idadeMax",
  "tempoCasaMin",
  "tempoCasaMax",
  "dependentes",
  "feriasSituacao",
  "plano",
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

/** Filtros de lista com mais de um valor: "Sede|Regional" (o formulário manda repetido). */
export const SEPARADOR_FILTRO = "|"

/** Filtros de lista (aceitam vários valores e "Não informado"). */
export const FILTROS_LISTA = [
  "lotacao",
  "cargo",
  "departamento",
  "funcao",
  "contrato",
  "jornada",
  "sexo",
  "estadoCivil",
  "escolaridade",
  "nivel",
  "cidade",
] as const satisfies readonly (keyof FiltrosRelatorioFuncionarios)[]

/** Valores escolhidos num filtro de lista (sem vazio nem "todos"). */
export function valoresDoFiltro(v: string | undefined): string[] {
  return [...new Set((v ?? "").split(SEPARADOR_FILTRO).map((x) => x.trim()).filter((x) => x && x !== "todos"))]
}

/** Parâmetro da URL (um ou vários) → valor do filtro. Vazio → undefined. */
export function valorDoParametro(v: string | string[] | null | undefined): string | undefined {
  const lista = (Array.isArray(v) ? v : v ? [v] : []).flatMap((x) => valoresDoFiltro(x))
  return lista.length ? [...new Set(lista)].join(SEPARADOR_FILTRO) : undefined
}

/**
 * Situação do recorte: "ativos" por padrão. Pedir um período de desligamento
 * já inclui quem saiu (o formulário manda "ativos" no seletor de situação,
 * e "ativos que saíram em 2026" não existe).
 */
export function situacaoDoFiltro(f: FiltrosRelatorioFuncionarios): string {
  const s = f.situacao ?? "ativos"
  return s === "ativos" && (f.demissaoDe || f.demissaoAte) ? "todos" : s
}

/** Aniversário "no mês corrente": um modelo salvo com ele acompanha o mês. */
export const MES_ATUAL = "atual"

/** Mês do filtro de aniversário (1 a 12), resolvendo o "mês corrente". */
export function mesDoAniversario(valor: string | undefined, hoje: string): number | null {
  if (valor === MES_ATUAL) return Number(hoje.slice(5, 7))
  const n = numero(valor)
  return n !== null && n >= 1 && n <= 12 ? n : null
}

/** Atalhos: filtros e colunas prontos (o mês do aniversário é o corrente). */
export function atalhosRelatorio(hoje: string): { rotulo: string; descricao: string; filtros: FiltrosRelatorioFuncionarios }[] {
  return [
    {
      rotulo: "Aniversariantes do mês",
      descricao: `Quem faz aniversário no mês corrente (agora, ${MESES[Number(hoje.slice(5, 7)) - 1]})`,
      filtros: { aniversarioMes: MES_ATUAL, ordem: "aniversario", colunas: "nome,aniversario,idade,lotacao,departamentos" },
    },
    {
      rotulo: "Contatos",
      descricao: "WhatsApp e e-mails",
      filtros: { colunas: "nome,whatsapp,email,emailCorporativo,lotacao,departamentos,contatoEmergencia" },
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
      rotulo: "Férias",
      descricao: "Situação, saldo, prazo e próximas férias",
      filtros: { ordem: "feriasPrazo", colunas: "nome,lotacao,feriasSituacao,feriasSaldo,feriasPrazo,feriasProximas" },
    },
    {
      rotulo: "Dependentes",
      descricao: "Quem tem dependentes, quantos são menores e os nomes",
      filtros: { dependentes: "com", colunas: "nome,lotacao,dependentes,dependentesMenores14,dependentesMenores21,dependentesNomes" },
    },
    {
      rotulo: "Plano de saúde",
      descricao: "Plano, vidas, mensalidade, parte da entidade e desconto do mês",
      filtros: { plano: "com", situacao: "todos", colunas: "nome,planoNome,planoVidas,planoMensalidade,planoEntidade,planoDesconto,planoAlertas" },
    },
    {
      rotulo: "Pendências de cadastro",
      descricao: "Quem está sem CPF, nascimento, estado civil, jornada, departamento ou outro dado",
      filtros: { pendencias: "com", ordem: "pendencias", dir: "desc", colunas: "nome,cargo,lotacao,pendencias" },
    },
    {
      rotulo: "Exames (ASO)",
      descricao: "Último exame, vencimento e quem está sem ASO ou com ele vencendo",
      filtros: { ordem: "asoSituacao", colunas: "nome,lotacao,asoUltimo,asoVencimento,asoSituacao" },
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

/**
 * Colunas pedidas (CSV na URL) na ordem pedida (11/12/2026: dá para escolher
 * a ordem); repetidas e inválidas saem. Nenhuma válida → as padrão.
 */
export function colunasDoPedido(pedido: string | undefined): ColunaFuncionario[] {
  const validas: ColunaFuncionario[] = []
  for (const c of (pedido ?? "").split(",").map((x) => x.trim())) {
    if (ehColuna(c) && !validas.includes(c)) validas.push(c)
  }
  return validas.length ? validas : [...COLUNAS_PADRAO]
}

/** Mesmas colunas na ordem da lista (a "ordem padrão"). */
export function colunasNaOrdemDaLista(colunas: ColunaFuncionario[]): ColunaFuncionario[] {
  return COLUNAS_FUNCIONARIOS.map((c) => c.chave).filter((c) => colunas.includes(c))
}

/** Troca a coluna da posição `i` com a vizinha (`delta` −1 = esquerda, +1 = direita). */
export function moverColuna(colunas: ColunaFuncionario[], i: number, delta: -1 | 1): ColunaFuncionario[] {
  const j = i + delta
  if (i < 0 || i >= colunas.length || j < 0 || j >= colunas.length) return colunas
  const nova = [...colunas]
  ;[nova[i], nova[j]] = [nova[j], nova[i]]
  return nova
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

/**
 * Busca livre (11/12/2026: mais campos). Cada palavra precisa aparecer em
 * algum campo — "ana sede" acha a Ana lotada na Sede. Texto: nome, nome de
 * guerra, matrícula, cargo, função, lotação, departamento, e-mails, jornada e
 * nível, sem acento nem maiúscula. Número (3 dígitos ou mais, aceitando
 * pontos, traços, barras e parênteses): também no CPF e no WhatsApp.
 */
function confereBusca(l: LinhaRelatorioFuncionario, palavras: string[]): boolean {
  const texto = [
    l.nome,
    l.nomeGuerra,
    l.matricula,
    l.cargo,
    ...(l.funcoes ?? []),
    l.lotacao,
    ...(l.departamentos ?? []),
    l.email,
    l.emailCorporativo,
    l.jornada,
    l.nivel,
    l.endereco?.cidade,
    l.endereco?.bairro,
  ]
    .map((c) => semAcento(c ?? ""))
    .join(" ")
  const numeros = [l.cpf, l.whatsapp].map((c) => (c ?? "").replace(/\D/g, "")).join(" ")
  return palavras.every((p) => {
    if (texto.includes(p)) return true
    const digitos = p.replace(/\D/g, "")
    const soNumero = digitos.length === p.replace(/[.\-()/]/g, "").length
    return soNumero && digitos.length >= 3 && numeros.includes(digitos)
  })
}

/** "4.200,50", "4200,5", "R$ 4200" ou "4200.50" → número. */
function valorEmReais(v: string | undefined): number | null {
  const t = (v ?? "").replace(/[R$\s]/g, "")
  return numero(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t)
}

function numero(v: string | undefined): number | null {
  if (!v || !v.trim()) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Filtro de lista: nada escolhido passa; vale qualquer um dos valores; SEM_VALOR pede o campo vazio. */
function confere(valor: string | null, filtro: string | undefined): boolean {
  const vals = valoresDoFiltro(filtro)
  return !vals.length || vals.some((v) => (v === SEM_VALOR ? !valor : valor === v))
}

/** O mesmo, para campo com vários valores (departamentos, funções). */
function confereLista(valores: string[], filtro: string | undefined): boolean {
  const vals = valoresDoFiltro(filtro)
  return !vals.length || vals.some((v) => (v === SEM_VALOR ? valores.length === 0 : valores.includes(v)))
}

/** O que falta no cadastro da pessoa (a coluna e o atalho "Pendências de cadastro"). */
export function pendenciasDeCadastro(l: LinhaRelatorioFuncionario): string[] {
  const falta: [unknown, string][] = [
    [l.cpf, "CPF"],
    [l.nascimento, "nascimento"],
    [l.sexo, "sexo"],
    [l.estadoCivil, "estado civil"],
    [l.escolaridade, "escolaridade"],
    [l.whatsapp, "WhatsApp"],
    [l.matricula, "matrícula"],
    [l.cargo, "cargo"],
    [l.lotacao, "lotação"],
    [l.admissao, "admissão"],
    [l.contrato, "tipo de contrato"],
    [l.jornada, "jornada"],
    [l.departamentos.length, "departamento"],
    [l.nivel, "nível salarial"],
  ]
  const p = falta.filter(([v]) => !v).map(([, rotulo]) => rotulo)
  const semNascimento = (l.dependentesLista ?? []).filter((d) => !d.nascimento).length
  if (semNascimento) p.push(semNascimento === 1 ? "nascimento de 1 dependente" : `nascimento de ${semNascimento} dependentes`)
  return p
}

export function filtrarFuncionarios(
  base: LinhaRelatorioFuncionario[],
  f: FiltrosRelatorioFuncionarios,
  hoje: string
): LinhaRelatorioFuncionario[] {
  const busca = f.busca?.trim() ?? ""
  // Só número (CPF, telefone "(11) 99999-0000"): um termo, sem os separadores.
  const palavras = /^[\d\s.\-()/+]+$/.test(busca)
    ? [busca.replace(/\D/g, "")].filter(Boolean)
    : semAcento(busca).split(/\s+/).filter(Boolean)
  const situacao = situacaoDoFiltro(f)
  const mes = mesDoAniversario(f.aniversarioMes, hoje)
  const idadeMin = numero(f.idadeMin)
  const idadeMax = numero(f.idadeMax)
  const casaMin = numero(f.tempoCasaMin)
  const casaMax = numero(f.tempoCasaMax)
  const salarioMin = valorEmReais(f.salarioMin)
  const salarioMax = valorEmReais(f.salarioMax)

  const linhas = base.filter((l) => {
    const ativo = vinculoAtivo(l.demissao, hoje)
    if (situacao === "ativos" && !ativo) return false
    if (situacao === "desligados" && ativo) return false
    if (palavras.length > 0 && !confereBusca(l, palavras)) return false
    if (!confere(l.lotacao, f.lotacao)) return false
    if (!confere(l.cargo, f.cargo)) return false
    if (!confere(l.contrato, f.contrato)) return false
    if (!confere(l.jornada, f.jornada)) return false
    if (!confere(l.sexo, f.sexo)) return false
    if (!confere(l.estadoCivil, f.estadoCivil)) return false
    if (!confere(l.escolaridade, f.escolaridade)) return false
    if (!confere(l.nivel, f.nivel)) return false
    if (!confere(l.endereco?.cidade ?? null, f.cidade)) return false
    if (f.emergencia === "com" && !(l.contatosEmergencia ?? []).length) return false
    if (f.emergencia === "sem" && (l.contatosEmergencia ?? []).length) return false
    if (f.aso && f.aso !== "todos") {
      const a = situacaoAso(l, hoje)
      if (!a) return false
      if (f.aso === "atencao" ? !["vencido", "vence", "sem"].includes(a.chave) : a.chave !== f.aso) return false
    }
    if (!confereLista(l.departamentos, f.departamento)) return false
    if (!confereLista(l.funcoes, f.funcao)) return false
    if (salarioMin !== null && (l.salarioBase === null || l.salarioBase < salarioMin)) return false
    if (salarioMax !== null && (l.salarioBase === null || l.salarioBase > salarioMax)) return false
    if (f.demissaoDe && (!l.demissao || l.demissao < f.demissaoDe)) return false
    if (f.demissaoAte && (!l.demissao || l.demissao > f.demissaoAte)) return false
    if (f.pendencias === "com" && pendenciasDeCadastro(l).length === 0) return false
    if (f.pendencias === "sem" && pendenciasDeCadastro(l).length > 0) return false
    if (mes !== null && (!l.nascimento || Number(l.nascimento.slice(5, 7)) !== mes)) return false
    if (f.admissaoDe && (!l.admissao || l.admissao < f.admissaoDe)) return false
    if (f.admissaoAte && (!l.admissao || l.admissao > f.admissaoAte)) return false
    if (idadeMin !== null || idadeMax !== null) {
      const i = idade(l, hoje)
      if (i === null) return false
      if (idadeMin !== null && i < idadeMin) return false
      if (idadeMax !== null && i > idadeMax) return false
    }
    if (casaMin !== null || casaMax !== null) {
      const m = tempoDeCasaMeses(l, hoje)
      if (m === null) return false
      const anos = Math.floor(m / 12)
      if (casaMin !== null && anos < casaMin) return false
      if (casaMax !== null && anos > casaMax) return false
    }
    if (f.dependentes === "com" && l.dependentes === 0) return false
    if (f.dependentes === "sem" && l.dependentes > 0) return false
    if (f.dependentes === "menores14" && dependentesAbaixoDe(l, 14, hoje) === 0) return false
    if (f.plano === "com" && !l.plano) return false
    if (f.plano === "sem" && l.plano) return false
    if (f.plano === "alerta" && !l.plano?.alertas.length) return false
    if (f.feriasSituacao && f.feriasSituacao !== "todos" && l.ferias?.chave !== f.feriasSituacao) return false
    return true
  })

  const fator = f.dir === "desc" ? -1 : 1
  const nome = (a: LinhaRelatorioFuncionario, b: LinhaRelatorioFuncionario) => (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR")
  const ordem = f.ordem && f.ordem !== "nome" ? f.ordem : null
  if (!ordem || (!ehColuna(ordem) && ordem !== "idade")) {
    return [...linhas].sort((a, b) => fator * nome(a, b))
  }
  // A chave de cada linha uma vez só (pendências e férias custam um pouco).
  const chaves = new Map(linhas.map((l) => [l, chaveDeOrdem(l, ordem as ColunaFuncionario | "idade", hoje)]))
  return [...linhas].sort((a, b) => {
    const x = chaves.get(a) ?? null
    const y = chaves.get(b) ?? null
    // Vazio sempre no fim, nos dois sentidos.
    if (x === null || y === null) return x === y ? nome(a, b) : x === null ? 1 : -1
    const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", { numeric: true })
    return fator * r || nome(a, b)
  })
}

/**
 * Valor que ordena a coluna (11/12/2026: qualquer coluna ordena, clicando no
 * título). Número compara como número, data como AAAA-MM-DD, texto em ordem
 * natural ("9" antes de "10"). Vazio → null (vai para o fim).
 */
export function chaveDeOrdem(l: LinhaRelatorioFuncionario, c: ColunaFuncionario | "idade", hoje: string): number | string | null {
  switch (c) {
    case "idade":
      return idade(l, hoje)
    case "aniversario":
      // Dia e mês: o ano não importa.
      return l.nascimento ? l.nascimento.slice(5, 10) : null
    case "tempoCasa":
      return tempoDeCasaMeses(l, hoje)
    case "situacao":
      // Ativos, depois quem tem desligamento marcado, depois desligados (pela data).
      return !l.demissao ? "0" : vinculoAtivo(l.demissao, hoje) ? `1 ${l.demissao}` : `2 ${l.demissao}`
    case "feriasSituacao":
      return l.ferias ? ORDEM_SITUACAO.indexOf(l.ferias.chave) : null
    case "feriasProximas":
      return l.ferias?.proximoInicio ?? null
    case "planoNome":
    case "planoAlertas":
    case "dependentesNomes":
      return valorDaColuna(l, c, hoje) || null
    case "pendencias": {
      const n = pendenciasDeCadastro(l).length
      return n
    }
    case "asoSituacao": {
      const a = situacaoAso(l, hoje)
      return a ? ORDEM_ASO.indexOf(a.chave) : null
    }
    case "treinamentos":
      return (l.treinamentos ?? []).length || null
    default: {
      const v = valorPlanilha(l, c, hoje)
      if (v === null) return null
      return typeof v === "object" ? v.data : v
    }
  }
}

/** Rótulo da ordem (as do seletor e, clicando no título, qualquer coluna). */
export function rotuloDaOrdem(ordem: string | undefined): string {
  return (
    ORDENS_FUNCIONARIOS.find((o) => o.chave === ordem)?.rotulo ?? COLUNAS_FUNCIONARIOS.find((c) => c.chave === ordem)?.rotulo ?? "Nome"
  )
}

/** Dependentes com idade abaixo de `anos` (sem nascimento não conta). */
export function dependentesAbaixoDe(l: Pick<LinhaRelatorioFuncionario, "dependentesLista">, anos: number, hoje: string): number {
  return (l.dependentesLista ?? []).filter((d) => d.nascimento && anosCompletos(d.nascimento, hoje) < anos).length
}

/** "Maria Souza (Filho ou enteado, 8 anos)". */
export function rotuloDependente(d: DependenteRelatorio, hoje: string): string {
  const extra = [d.parentesco, d.nascimento ? `${anosCompletos(d.nascimento, hoje)} anos` : null].filter(Boolean).join(", ")
  return `${d.nome ?? "(sem nome)"}${extra ? ` (${extra})` : ""}`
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
    case "dependentesMenores14":
      return String(dependentesAbaixoDe(l, 14, hoje))
    case "dependentesMenores21":
      return String(dependentesAbaixoDe(l, 21, hoje))
    case "dependentesNomes":
      return (l.dependentesLista ?? []).map((d) => rotuloDependente(d, hoje)).join("; ")
    case "pendencias":
      return pendenciasDeCadastro(l).join(", ")
    case "cidade":
      return [l.endereco?.cidade, l.endereco?.estado].filter(Boolean).join("/")
    case "bairro":
      return l.endereco?.bairro ?? ""
    case "endereco":
      return enderecoPorExtenso(l.endereco)
    case "contatoEmergencia":
      return (l.contatosEmergencia ?? [])
        .map((c) => `${c.nome}${c.vinculo ? ` (${c.vinculo})` : ""} ${formatarTelefone(c.telefone)}`)
        .join("; ")
    case "asoUltimo":
      return l.aso?.data ? [formatarData(l.aso.data), l.aso.tipo].filter(Boolean).join(" · ") : (l.aso?.tipo ?? "")
    case "asoVencimento":
      return l.aso?.vencimento ? formatarData(l.aso.vencimento) : ""
    case "asoSituacao":
      return situacaoAso(l, hoje)?.texto ?? ""
    case "treinamentos":
      return (l.treinamentos ?? []).map((t) => (t.termino ? `${t.nome} (${formatarData(t.termino)})` : t.nome)).join("; ")
    case "contaBancaria":
      return l.contaBancaria ? ["Sim", l.contaBancaria.banco].filter(Boolean).join(" · ") : "Não"
    case "planoNome":
      return l.plano?.planos.join("; ") ?? ""
    case "planoVidas":
      return l.plano ? String(l.plano.vidas) : ""
    case "planoMensalidade":
      return l.plano ? formatarMoeda(l.plano.mensalidade) : ""
    case "planoEntidade":
      return l.plano ? formatarMoeda(l.plano.entidade) : ""
    case "planoDesconto":
      return l.plano ? formatarMoeda(l.plano.desconto) : ""
    case "planoAlertas":
      return l.plano?.alertas.join("; ") ?? ""
    case "feriasSituacao":
      return l.ferias ? [ROTULO_SITUACAO[l.ferias.chave], l.ferias.detalhe].filter(Boolean).join(" · ") : ""
    case "feriasSaldo":
      return l.ferias ? String(l.ferias.saldo) : ""
    case "feriasPrazo":
      return l.ferias?.prazo ? formatarData(l.ferias.prazo) : ""
    case "feriasProximas":
      return l.ferias?.proximoInicio
        ? `${formatarData(l.ferias.proximoInicio)}${l.ferias.proximoAutorizado ? "" : " (aguardando)"}`
        : ""
    default:
      return l[c] ?? ""
  }
}

/** Colunas de valor do plano: o mês da conta vai no rótulo ("Mensalidade (12/2026)"). */
const COLUNAS_VALOR_PLANO: ColunaFuncionario[] = ["planoMensalidade", "planoEntidade", "planoDesconto"]

/** "2026-12" → "12/2026". */
export function rotuloCompetencia(competencia: string): string {
  return `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}`
}

/** Rótulo da coluna (tela, impressão e CSV); as de valor do plano dizem o mês. */
export function rotuloColuna(c: ColunaFuncionario, competenciaPlano?: string | null): string {
  const rotulo = COLUNAS_FUNCIONARIOS.find((x) => x.chave === c)?.rotulo ?? c
  if (!competenciaPlano || !COLUNAS_VALOR_PLANO.includes(c)) return rotulo
  return `${rotulo.replace(/ do mês$/, "")} (${rotuloCompetencia(competenciaPlano)})`
}

/** Valores distintos (não vazios) de um campo, para os selects. */
export function opcoesDe(
  base: LinhaRelatorioFuncionario[],
  campo: "lotacao" | "cargo" | "contrato" | "jornada" | "sexo" | "estadoCivil" | "escolaridade" | "nivel"
): string[] {
  return [...new Set(base.map((l) => l[campo]).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt-BR"))
}

export function departamentosDe(base: LinhaRelatorioFuncionario[]): string[] {
  return [...new Set(base.flatMap((l) => l.departamentos))].sort((a, b) => a.localeCompare(b, "pt-BR"))
}

export function cidadesDe(base: LinhaRelatorioFuncionario[]): string[] {
  return [...new Set(base.map((l) => l.endereco?.cidade).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "pt-BR"))
}

/** Janela do aviso de ASO: a mesma dos vencimentos do painel (90 dias). */
export const DIAS_AVISO_ASO = 90

export type SituacaoAso = "sem" | "vencido" | "vence" | "semVencimento" | "emDia"

/** Ordem de atenção: sem ASO e vencido primeiro. */
export const ORDEM_ASO: SituacaoAso[] = ["sem", "vencido", "vence", "semVencimento", "emDia"]

export const FILTRO_ASO = {
  atencao: "Precisa de atenção (vencido, vencendo ou sem ASO)",
  vencido: "Vencido",
  vence: `Vence em até ${DIAS_AVISO_ASO} dias`,
  sem: "Sem ASO",
  semVencimento: "Sem vencimento",
  emDia: "Em dia",
} as const

/**
 * Situação do ASO (11/12/2026). Só de quem está ativo — para quem saiu não
 * faz sentido cobrar exame. Vale o ASO mais recente.
 */
export function situacaoAso(l: Pick<LinhaRelatorioFuncionario, "aso" | "demissao">, hoje: string): { chave: SituacaoAso; texto: string } | null {
  if (!vinculoAtivo(l.demissao, hoje)) return null
  if (!l.aso) return { chave: "sem", texto: "Sem ASO" }
  const v = l.aso.vencimento
  if (!v) return { chave: "semVencimento", texto: "Sem vencimento" }
  if (v < hoje) return { chave: "vencido", texto: `Vencido em ${formatarData(v)}` }
  const dias = Math.round((Date.parse(v + "T12:00:00Z") - Date.parse(hoje.slice(0, 10) + "T12:00:00Z")) / 86400000)
  if (dias <= DIAS_AVISO_ASO) return { chave: "vence", texto: dias === 0 ? "Vence hoje" : `Vence em ${dias} dia${dias === 1 ? "" : "s"}` }
  return { chave: "emDia", texto: "Em dia" }
}

/** "Rua X, 10, apto 2 — Centro — Macaé/RJ — CEP 27900-000". */
export function enderecoPorExtenso(e: EnderecoRelatorio | null | undefined): string {
  if (!e) return ""
  const rua = [e.logradouro, e.numero, e.complemento].filter(Boolean).join(", ")
  const cidade = [e.cidade, e.estado].filter(Boolean).join("/")
  return [rua, e.bairro, cidade, e.cep ? `CEP ${e.cep}` : null].filter(Boolean).join(" — ")
}

export function funcoesDe(base: LinhaRelatorioFuncionario[]): string[] {
  return [...new Set(base.flatMap((l) => l.funcoes))].sort((a, b) => a.localeCompare(b, "pt-BR"))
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
  if (c === "planoMensalidade" || c === "planoEntidade" || c === "planoDesconto") {
    const v = l.plano ? { planoMensalidade: l.plano.mensalidade, planoEntidade: l.plano.entidade, planoDesconto: l.plano.desconto }[c] : null
    return v === null ? "" : v.toFixed(2).replace(".", ",")
  }
  const v = valorDaColuna(l, c, hoje)
  if (c === "matricula" && /^0\d*$/.test(v)) return `="${v}"`
  if (/^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v)) return `'${v}`
  return v
}

/**
 * Célula da planilha Excel (11/12/2026): número continua número (salário,
 * valores do plano, idade, contagens — dá para somar e filtrar), data vira
 * data de verdade (`{ data: "AAAA-MM-DD" }`, que a rota converte) e o resto
 * vai como texto — inclusive a matrícula, que assim guarda o zero à
 * esquerda. Texto em planilha não vira fórmula, então não precisa do
 * apóstrofo do CSV.
 */
export type CelulaPlanilha = string | number | { data: string } | null

export function valorPlanilha(l: LinhaRelatorioFuncionario, c: ColunaFuncionario, hoje: string): CelulaPlanilha {
  const data = (v: string | null | undefined) => (v ? { data: v.slice(0, 10) } : null)
  switch (c) {
    case "nascimento":
      return data(l.nascimento)
    case "admissao":
      return data(l.admissao)
    case "demissao":
      return data(l.demissao)
    case "feriasPrazo":
      return data(l.ferias?.prazo)
    case "asoUltimo":
      return data(l.aso?.data)
    case "asoVencimento":
      return data(l.aso?.vencimento)
    case "idade":
      return idade(l, hoje)
    case "salarioBase":
      return l.salarioBase
    case "dependentes":
      return l.dependentes
    case "dependentesMenores14":
      return dependentesAbaixoDe(l, 14, hoje)
    case "dependentesMenores21":
      return dependentesAbaixoDe(l, 21, hoje)
    case "feriasSaldo":
      return l.ferias ? l.ferias.saldo : null
    case "planoVidas":
      return l.plano ? l.plano.vidas : null
    case "planoMensalidade":
      return l.plano ? l.plano.mensalidade : null
    case "planoEntidade":
      return l.plano ? l.plano.entidade : null
    case "planoDesconto":
      return l.plano ? l.plano.desconto : null
    default: {
      const v = valorDaColuna(l, c, hoje)
      return v === "" ? null : v
    }
  }
}

/** Largura da coluna na planilha, em caracteres. */
export function larguraPlanilha(c: ColunaFuncionario): number {
  if (
    c === "nome" ||
    c === "dependentesNomes" ||
    c === "planoAlertas" ||
    c === "pendencias" ||
    c === "endereco" ||
    c === "treinamentos" ||
    c === "contatoEmergencia"
  )
    return c === "nome" ? 36 : 50
  if (c === "asoSituacao" || c === "contaBancaria" || c === "cidade" || c === "bairro") return 22
  if (c === "email" || c === "emailCorporativo" || c === "cargo" || c === "funcoes" || c === "departamentos" || c === "planoNome") return 30
  if (c === "motivoDesligamento" || c === "feriasSituacao" || c === "jornada" || c === "nivel") return 26
  if (c === "idade" || c === "sexo" || c === "dependentes" || c === "dependentesMenores14" || c === "dependentesMenores21" || c === "planoVidas") return 10
  return 16
}

export type CategoriaColuna = "identificacao" | "cpf" | "trabalhista" | "financeiro" | "saude"

/** Categorias de dado pessoal que as colunas escolhidas levam (livro de exportações). */
export function categoriasDasColunas(colunas: ColunaFuncionario[]): CategoriaColuna[] {
  const grupo = (c: ColunaFuncionario) => COLUNAS_FUNCIONARIOS.find((x) => x.chave === c)?.grupo
  const cats: CategoriaColuna[] = ["identificacao"]
  if (colunas.includes("cpf")) cats.push("cpf")
  if (colunas.some((c) => grupo(c) === "Vínculo" || grupo(c) === "Férias")) cats.push("trabalhista")
  if (colunas.some((c) => grupo(c) === "Carreira" || grupo(c) === "Plano de saúde" || c === "contaBancaria")) cats.push("financeiro")
  if (colunas.some((c) => c.startsWith("aso"))) cats.push("saude")
  if (colunas.includes("treinamentos") && !cats.includes("trabalhista")) cats.push("trabalhista")
  return cats
}

/** Colunas do pedido: checkboxes "col" (uma por coluna) ou "colunas" (CSV, nos atalhos). */
export function pedidoDeColunas(
  col: string | string[] | null | undefined,
  colunas: string | null | undefined,
  ordemColunas?: string | string[] | null
): string | undefined {
  const lista = Array.isArray(col) ? col : col ? [col] : []
  if (!lista.length) return colunas ?? undefined
  // As caixas chegam na ordem da lista; "ordemColunas" (campo oculto do
  // formulário) traz a ordem escolhida. Fica a ordem escolhida para as que
  // continuam marcadas, e as recém-marcadas entram no fim.
  const ordem = (Array.isArray(ordemColunas) ? ordemColunas[0] : ordemColunas ?? "").split(",").filter((c) => lista.includes(c))
  return [...ordem, ...lista.filter((c) => !ordem.includes(c))].join(",")
}

/** CSV com ";" e BOM (abre direto no Excel em português). */
export function csvFuncionarios(
  linhas: LinhaRelatorioFuncionario[],
  colunas: ColunaFuncionario[],
  hoje: string,
  competenciaPlano?: string | null
): string {
  const escapar = (v: string) => (/[";\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const cabecalho = colunas.map((c) => rotuloColuna(c, competenciaPlano))
  return (
    "﻿" +
    [cabecalho.join(";"), ...linhas.map((l) => colunas.map((c) => escapar(valorCsv(l, c, hoje))).join(";"))].join("\r\n")
  )
}

// ── Resumo com totais (09/12/2026) ──────────────────────────────────────────

export type FatiaResumo = {
  nome: string
  quantidade: number
  /** Resto agregado além do limite ("Outros"). */
  outros?: boolean
  /** Campo vazio ("Não informado"). */
  vazio?: boolean
  /** Filtro que esta fatia aplica no relatório (sem ele, a fatia não é clicável). */
  filtro?: FiltrosRelatorioFuncionarios
}

export type ResumoFuncionarios = {
  total: number
  idadeMedia: number | null
  comIdade: number
  tempoCasaMedioMeses: number | null
  comAdmissao: number
  /**
   * Salário-base do nível: só de quem está ativo e tem lançamento de carreira
   * (quem saiu não pesa na folha).
   */
  salario: { soma: number; media: number; com: number } | null
  /** Quantos do recorte estão ativos (as férias e o salário contam só eles). */
  ativos: number
  comDependentes: number
  totalDependentes: number
  /** Plano de saúde do mês: só de quem é titular no recorte. */
  plano: { titulares: number; vidas: number; mensalidade: number; entidade: number; desconto: number } | null
  porLotacao: FatiaResumo[]
  porCargo: FatiaResumo[]
  /** Cada departamento da pessoa conta (o mesmo critério do filtro). */
  porDepartamento: FatiaResumo[]
  /** Alguém do recorte está em mais de um departamento (a soma passa do total). */
  departamentoRepete: boolean
  porSexo: FatiaResumo[]
  porContrato: FatiaResumo[]
  porFaixaEtaria: FatiaResumo[]
  porTempoCasa: FatiaResumo[]
  /** Só de quem tem férias calculadas (os ativos), na ordem de gravidade. */
  porFerias: FatiaResumo[]
}

export const FAIXAS_ETARIAS = [
  { nome: "Até 24 anos", min: 0, max: 24 },
  { nome: "25 a 34 anos", min: 25, max: 34 },
  { nome: "35 a 44 anos", min: 35, max: 44 },
  { nome: "45 a 54 anos", min: 45, max: 54 },
  { nome: "55 a 64 anos", min: 55, max: 64 },
  { nome: "65 anos ou mais", min: 65, max: null },
] as const

export const FAIXAS_TEMPO_CASA = [
  { nome: "Menos de 1 ano", min: 0, max: 0 },
  { nome: "1 a 4 anos", min: 1, max: 4 },
  { nome: "5 a 9 anos", min: 5, max: 9 },
  { nome: "10 a 19 anos", min: 10, max: 19 },
  { nome: "20 anos ou mais", min: 20, max: null },
] as const

/**
 * Contagem por valor, da maior para a menor; além de `limite` valores, o resto
 * vira "Outros"; o vazio vem por último como "Não informado".
 */
function agrupar(
  valores: (string | null)[],
  campo: "lotacao" | "cargo" | "departamento" | "sexo" | "contrato",
  limite = 8
): FatiaResumo[] {
  const conta = new Map<string, number>()
  let vazios = 0
  for (const v of valores) {
    if (!v) vazios++
    else conta.set(v, (conta.get(v) ?? 0) + 1)
  }
  const ordenadas = [...conta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))
  // Um "Outros" com um valor só não poupa nada: mostra o valor.
  const corte = ordenadas.length > limite + 1 ? limite : ordenadas.length
  const fatias: FatiaResumo[] = ordenadas.slice(0, corte).map(([nome, quantidade]) => ({ nome, quantidade, filtro: { [campo]: nome } }))
  const resto = ordenadas.slice(corte)
  if (resto.length) {
    fatias.push({ nome: `Outros (${resto.length})`, quantidade: resto.reduce((s, [, q]) => s + q, 0), outros: true })
  }
  if (vazios) fatias.push({ nome: "Não informado", quantidade: vazios, vazio: true, filtro: { [campo]: SEM_VALOR } })
  return fatias
}

/** Faixas em ordem fixa (não por tamanho); faixas sem ninguém ficam de fora. */
function porFaixas(
  valores: (number | null)[],
  faixas: readonly { nome: string; min: number; max: number | null }[],
  filtro?: (f: { min: number; max: number | null }) => FiltrosRelatorioFuncionarios
): FatiaResumo[] {
  const fatias: FatiaResumo[] = faixas.map((f) => ({
    nome: f.nome,
    quantidade: valores.filter((v) => v !== null && v >= f.min && (f.max === null || v <= f.max)).length,
    filtro: filtro?.(f),
  }))
  const vazios = valores.filter((v) => v === null).length
  return [...fatias.filter((f) => f.quantidade > 0), ...(vazios ? [{ nome: "Não informado", quantidade: vazios, vazio: true }] : [])]
}

/** Totais e distribuições do recorte (as mesmas linhas da tabela). */
export function resumoFuncionarios(linhas: LinhaRelatorioFuncionario[], hoje: string): ResumoFuncionarios {
  const idades = linhas.map((l) => idade(l, hoje))
  const meses = linhas.map((l) => tempoDeCasaMeses(l, hoje))
  const comIdade = idades.filter((i): i is number => i !== null)
  const comMeses = meses.filter((m): m is number => m !== null)
  const ativos = linhas.filter((l) => vinculoAtivo(l.demissao, hoje))
  const salarios = ativos.map((l) => l.salarioBase).filter((s): s is number => s !== null && Number.isFinite(s))
  const soma = salarios.reduce((s, v) => s + v, 0)
  const media = (xs: number[]) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null)
  return {
    total: linhas.length,
    idadeMedia: media(comIdade),
    comIdade: comIdade.length,
    tempoCasaMedioMeses: media(comMeses),
    comAdmissao: comMeses.length,
    salario: salarios.length ? { soma, media: soma / salarios.length, com: salarios.length } : null,
    ativos: ativos.length,
    comDependentes: linhas.filter((l) => l.dependentes > 0).length,
    totalDependentes: linhas.reduce((s, l) => s + l.dependentes, 0),
    plano: (() => {
      const comPlano = linhas.filter((l) => l.plano).map((l) => l.plano!)
      if (!comPlano.length) return null
      const soma = (f: (x: PlanoRelatorio) => number) => Math.round(comPlano.reduce((t, x) => t + f(x), 0) * 100) / 100
      return {
        titulares: comPlano.length,
        vidas: comPlano.reduce((t, x) => t + x.vidas, 0),
        mensalidade: soma((x) => x.mensalidade),
        entidade: soma((x) => x.entidade),
        desconto: soma((x) => x.desconto),
      }
    })(),
    porLotacao: agrupar(
      linhas.map((l) => l.lotacao),
      "lotacao"
    ),
    porCargo: agrupar(
      linhas.map((l) => l.cargo),
      "cargo"
    ),
    // Cada departamento conta, como no filtro que a barra aplica (quem está
    // em dois aparece nos dois); sem departamento → "Não informado".
    porDepartamento: agrupar(
      linhas.flatMap((l) => (l.departamentos.length ? l.departamentos : [null])),
      "departamento"
    ),
    departamentoRepete: linhas.some((l) => l.departamentos.length > 1),
    porSexo: agrupar(
      linhas.map((l) => l.sexo),
      "sexo"
    ),
    porContrato: agrupar(
      linhas.map((l) => l.contrato),
      "contrato"
    ),
    porFaixaEtaria: porFaixas(idades, FAIXAS_ETARIAS, (f) => ({
      idadeMin: String(f.min),
      idadeMax: f.max === null ? undefined : String(f.max),
    })),
    porFerias: ORDEM_SITUACAO.map((chave) => ({
      nome: ROTULO_SITUACAO[chave],
      quantidade: linhas.filter((l) => l.ferias?.chave === chave).length,
      filtro: { feriasSituacao: chave },
    })).filter((f) => f.quantidade > 0),
    porTempoCasa: porFaixas(
      meses.map((m) => (m === null ? null : Math.floor(m / 12))),
      FAIXAS_TEMPO_CASA,
      (f) => ({ tempoCasaMin: String(f.min), tempoCasaMax: f.max === null ? undefined : String(f.max) })
    ),
  }
}

// ── Modelos salvos (09/12/2026) ─────────────────────────────────────────────

/**
 * A consulta do relatório em forma canônica: é o que se grava num modelo
 * salvo e o que se compara para marcar o modelo ativo. Chaves em ordem
 * alfabética; fora os valores vazios e os padrões (situação "ativos", ordem
 * por nome crescente, "todos" e as colunas padrão), para que o mesmo recorte
 * dê sempre o mesmo texto. A busca livre fica de fora: um modelo é um recorte,
 * não a procura por uma pessoa (e assim não guarda nome nem CPF).
 */
export function consultaCanonicaRelatorio(entrada: FiltrosRelatorioFuncionarios | Record<string, string | undefined>): string {
  const f = entrada as Record<string, string | undefined>
  const p = new URLSearchParams()
  for (const chave of [...CHAVES_FILTRO_FUNCIONARIOS].sort()) {
    if (chave === "busca") continue
    let v = String(f[chave] ?? "").trim()
    if (!v || v === "todos") continue
    if (chave === "situacao" && v === "ativos") continue
    if (chave === "ordem" && v === "nome") continue
    if (chave === "dir" && v === "asc") continue
    if (chave === "colunas") {
      const cols = colunasDoPedido(v)
      // As padrão, na ordem padrão, são "sem escolha"; noutra ordem, são uma escolha.
      if (cols.join(",") === COLUNAS_PADRAO.join(",")) continue
      v = cols.join(",")
    } else if ((FILTROS_LISTA as readonly string[]).includes(chave)) {
      // Vários valores: em ordem, para o mesmo recorte dar o mesmo texto.
      const vals = valoresDoFiltro(v).sort((a, b) => a.localeCompare(b, "pt-BR"))
      if (!vals.length) continue
      v = vals.join(SEPARADOR_FILTRO).slice(0, 400)
    } else {
      v = v.slice(0, 120)
    }
    p.set(chave, v)
  }
  return p.toString()
}

// ── Plano de saúde por titular (10/12/2026) ─────────────────────────────────

/**
 * Os grupos da conferência do mês somados por titular (quem é titular em mais
 * de um contrato soma os dois). Alertas: os de cada beneficiário — com o nome
 * de quem não é o titular — e os só do grupo (`g.alertas` já repete os das
 * linhas, que não entram duas vezes).
 */
export function planosPorTitular(
  contratos: { contrato: { nome: string }; grupos: GrupoTitular[] }[],
  nomeProduto: Map<string, string>
): Map<string, PlanoRelatorio> {
  const centavos = (v: number) => Math.round(v * 100) / 100
  const porTitular = new Map<string, PlanoRelatorio>()
  for (const c of contratos) {
    for (const g of c.grupos) {
      const titular = g.linhas.find((l) => l.beneficiario.tipo === "titular") ?? g.linhas[0]
      const produto = titular ? nomeProduto.get(titular.beneficiario.produtoId) : null
      const atual = porTitular.get(g.titular.id) ?? { planos: [], vidas: 0, mensalidade: 0, entidade: 0, desconto: 0, alertas: [] }
      const daLinha = g.linhas.flatMap((l) =>
        l.alertas.map((a) => (l.beneficiario.tipo === "titular" ? a : `${l.beneficiario.nome ?? "(sem nome)"}: ${a}`))
      )
      const soDoGrupo = g.alertas.filter((a) => !g.linhas.some((l) => l.alertas.includes(a)))
      porTitular.set(g.titular.id, {
        planos: [...atual.planos, [c.contrato.nome, produto].filter(Boolean).join(" — ")],
        vidas: atual.vidas + g.linhas.length,
        mensalidade: centavos(atual.mensalidade + g.mensalidade),
        entidade: centavos(atual.entidade + g.entidade),
        desconto: centavos(atual.desconto + g.desconto),
        alertas: [...new Set([...atual.alertas, ...daLinha, ...soDoGrupo])],
      })
    }
  }
  return porTitular
}

// ── Recorte por extenso, para o papel (11/12/2026) ──────────────────────────

/**
 * O recorte aplicado em frases curtas ("Ativos", "Lotação: Sede", "Tempo de
 * casa: 10 a 19 anos", "Ordem: Admissão, decrescente"). Vai no cabeçalho da
 * impressão: quem pegar a folha depois sabe o que está vendo.
 */
export function descreverRecorte(f: FiltrosRelatorioFuncionarios, hoje: string): string[] {
  const partes: string[] = []
  const situacao = situacaoDoFiltro(f)
  partes.push(situacao === "desligados" ? "Desligados" : situacao === "todos" ? "Ativos e desligados" : "Ativos")
  const busca = f.busca?.trim()
  if (busca) partes.push(`Busca: "${busca.slice(0, 60)}"`)
  const lista: [keyof FiltrosRelatorioFuncionarios, string, string][] = [
    ["lotacao", "Lotação", "não informada"],
    ["cargo", "Cargo", "não informado"],
    ["departamento", "Departamento", "nenhum"],
    ["funcao", "Função", "nenhuma"],
    ["contrato", "Tipo de contrato", "não informado"],
    ["jornada", "Jornada", "não informada"],
    ["sexo", "Sexo", "não informado"],
    ["estadoCivil", "Estado civil", "não informado"],
    ["escolaridade", "Escolaridade", "não informada"],
    ["nivel", "Nível", "sem nível"],
    ["cidade", "Cidade", "não informada"],
  ]
  for (const [chave, rotulo, vazio] of lista) {
    const vals = valoresDoFiltro(f[chave])
    if (vals.length) partes.push(`${rotulo}: ${vals.map((v) => (v === SEM_VALOR ? vazio : v)).join(" ou ")}`)
  }
  if (f.emergencia === "com") partes.push("Com contato de emergência")
  if (f.emergencia === "sem") partes.push("Sem contato de emergência")
  if (f.pendencias === "com") partes.push("Com pendência de cadastro")
  if (f.pendencias === "sem") partes.push("Cadastro completo")
  const dependentes = { com: "Com dependentes", sem: "Sem dependentes", menores14: "Com dependentes menores de 14 anos" }[f.dependentes ?? ""]
  if (dependentes) partes.push(dependentes)
  const plano = { com: "Titulares do plano de saúde", sem: "Fora do plano de saúde", alerta: "Com alerta no plano de saúde" }[f.plano ?? ""]
  if (plano) partes.push(plano)
  if (f.aso && f.aso !== "todos" && f.aso in FILTRO_ASO) {
    const t: string = FILTRO_ASO[f.aso as keyof typeof FILTRO_ASO]
    partes.push(`ASO: ${t.charAt(0).toLocaleLowerCase("pt-BR")}${t.slice(1)}`)
  }
  if (f.feriasSituacao && f.feriasSituacao !== "todos" && f.feriasSituacao in ROTULO_SITUACAO) {
    partes.push(`Férias: ${ROTULO_SITUACAO[f.feriasSituacao as ChaveSituacao]}`)
  }
  const mes = mesDoAniversario(f.aniversarioMes, hoje)
  if (mes !== null) partes.push(`Aniversário em ${MESES[mes - 1]}`)
  const anos = (n: number) => `${n} ${n === 1 ? "ano" : "anos"}`
  const faixa = (rotulo: string, min: string | undefined, max: string | undefined) => {
    const a = numero(min)
    const b = numero(max)
    if (a === null && b === null) return
    partes.push(`${rotulo}: ${a !== null && b !== null ? `${a} a ${anos(b)}` : a !== null ? `${anos(a)} ou mais` : `até ${anos(b!)}`}`)
  }
  faixa("Idade", f.idadeMin, f.idadeMax)
  faixa("Tempo de casa", f.tempoCasaMin, f.tempoCasaMax)
  const periodo = (rotulo: string, de?: string, ate?: string) => {
    if (!de && !ate) return
    const a = de ? formatarData(de) : null
    const b = ate ? formatarData(ate) : null
    partes.push(`${rotulo}: ${a && b ? `de ${a} a ${b}` : a ? `a partir de ${a}` : `até ${b}`}`)
  }
  periodo("Admissão", f.admissaoDe, f.admissaoAte)
  periodo("Desligamento", f.demissaoDe, f.demissaoAte)
  const sMin = valorEmReais(f.salarioMin)
  const sMax = valorEmReais(f.salarioMax)
  if (sMin !== null || sMax !== null) {
    partes.push(
      `Salário-base: ${sMin !== null && sMax !== null ? `de ${formatarMoeda(sMin)} a ${formatarMoeda(sMax)}` : sMin !== null ? `a partir de ${formatarMoeda(sMin)}` : `até ${formatarMoeda(sMax!)}`}`
    )
  }
  if ((f.ordem && f.ordem !== "nome") || f.dir === "desc") {
    partes.push(`Ordem: ${rotuloDaOrdem(f.ordem)}${f.dir === "desc" ? ", decrescente" : ""}`)
  }
  return partes
}

