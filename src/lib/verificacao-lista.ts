import { normalizarData } from "@/lib/atualizacao-lista"
import { chaveMatricula, chaveNome, nomesCompativeis } from "@/lib/casamento"
import { limparCpf, validarCpf } from "@/lib/cpf"

/**
 * Verificar filiação por lista (19/12/2026): a IA lê uma lista de pessoas
 * (presença, relação de empresa, inscritos) e o código confere cada linha
 * contra os cadastros. Aqui fica a parte pura — padronizar o que a IA leu,
 * casar com os cadastros e dizer a situação de cada linha. Seguro para o
 * client (rótulos). A gravação mora em lib/db/filiacao-verificacao-lista.ts.
 *
 * Ter cadastro não é ser filiado: a situação sai da condição do cadastro
 * achado, lida na hora de mostrar (o resultado acompanha o cadastro).
 */

/** O que a IA devolve de cada pessoa (tudo texto; "" quando não há). */
export const CHAVES_PESSOA = ["nome", "cpf", "matricula", "nascimento"] as const
export type PessoaBruta = Record<(typeof CHAVES_PESSOA)[number], string>

/** Como a linha foi ligada ao cadastro. */
export type ViaVerificacao = "cpf" | "matricula" | "nome_nascimento" | "nome"

export type LinhaVerificada = {
  /** Posição na lista (1, 2, …), na ordem lida. */
  linha: number
  nome: string | null
  /** CPF válido, só dígitos. */
  cpf: string | null
  /** O que veio no lugar do CPF quando não é um CPF válido. */
  cpfLido: string | null
  matricula: string | null
  /** AAAA-MM-DD. */
  nascimento: string | null
  filiadoId: string | null
  via: ViaVerificacao | null
  /** Sem cadastro decidido: quantos cadastros têm esse nome (2 ou mais). */
  homonimos?: number
  /** Achado pelo nome, mas o cadastro tem outro CPF. */
  cpfDivergente?: boolean
  /** A mesma pessoa já apareceu nesta linha da lista. */
  repeteLinha?: number
}

export type CadastroBase = {
  id: string
  cpf: string | null
  nome: string | null
  nascimento: string | null
  condicao: string | null
  criadoEm: string | null
}

export type MatriculaBase = { filiadoId: string; matricula: string | null }

/** CPF lido → 11 dígitos válidos (completa o zero à esquerda que a planilha come). */
export function cpfDaLista(v: string | null | undefined): string | null {
  const d = limparCpf(String(v ?? ""))
  if (d.length < 9 || d.length > 11) return null
  const cpf = d.padStart(11, "0")
  return validarCpf(cpf) ? cpf : null
}

function limpo(v: string | null | undefined): string | null {
  const t = String(v ?? "").replace(/\s+/g, " ").trim()
  return t || null
}

/** Linha da IA → linha padronizada; null quando não há nome, CPF nem matrícula. */
export function padronizarPessoa(bruta: Partial<PessoaBruta>, linha: number): Omit<LinhaVerificada, "filiadoId" | "via"> | null {
  const nome = limpo(bruta.nome)
  const cpfBruto = limpo(bruta.cpf)
  const cpf = cpfDaLista(cpfBruto)
  const matricula = limpo(bruta.matricula)
  if (!nome && !cpf && !matricula) return null
  return {
    linha,
    nome,
    cpf,
    cpfLido: cpf ? null : cpfBruto,
    matricula,
    nascimento: bruta.nascimento ? normalizarData(bruta.nascimento) : null,
  }
}

/**
 * Casa cada linha com um cadastro: CPF → matrícula (de qualquer vínculo, só
 * se apontar para uma pessoa e o nome for compatível) → nome com a mesma data
 * de nascimento → nome único. Nome sozinho é "provável", nunca certeza; nome
 * repetido em vários cadastros fica sem decisão (homônimos).
 */
export function casarLinhas(
  linhas: Omit<LinhaVerificada, "filiadoId" | "via">[],
  cadastros: CadastroBase[],
  matriculas: MatriculaBase[]
): LinhaVerificada[] {
  const porId = new Map(cadastros.map((c) => [c.id, c]))
  // Mais de um cadastro com o mesmo CPF: vale o Ativo, depois o mais recente.
  const melhor = (a: CadastroBase, b: CadastroBase) => {
    const pa = a.condicao === "Ativo" ? 1 : 0
    const pb = b.condicao === "Ativo" ? 1 : 0
    return pa !== pb ? pa > pb : String(a.criadoEm ?? "") > String(b.criadoEm ?? "")
  }
  const porCpf = new Map<string, CadastroBase>()
  const porNome = new Map<string, CadastroBase[]>()
  for (const c of cadastros) {
    const cpf = c.cpf ? limparCpf(c.cpf) : ""
    if (cpf.length === 11) {
      const atual = porCpf.get(cpf)
      if (!atual || melhor(c, atual)) porCpf.set(cpf, c)
    }
    const nome = chaveNome(c.nome)
    if (nome) porNome.set(nome, [...(porNome.get(nome) ?? []), c])
  }
  const porMatricula = new Map<string, string | null>()
  for (const m of matriculas) {
    const chave = chaveMatricula(m.matricula)
    if (!chave) continue
    porMatricula.set(chave, porMatricula.has(chave) && porMatricula.get(chave) !== m.filiadoId ? null : m.filiadoId)
  }

  const primeiraVez = new Map<string, number>()
  return linhas.map((l) => {
    let filiadoId: string | null = null
    let via: ViaVerificacao | null = null
    let homonimos: number | undefined
    let cpfDivergente: boolean | undefined

    // CPF fora do padrão (dígito verificador errado) ainda casa se for igual ao do cadastro.
    const digitosLidos = l.cpfLido ? limparCpf(l.cpfLido) : ""
    const chaveCpf = l.cpf ?? (digitosLidos.length === 11 ? digitosLidos : null)
    if (chaveCpf && porCpf.has(chaveCpf)) {
      filiadoId = porCpf.get(chaveCpf)!.id
      via = "cpf"
    }
    if (!filiadoId && l.matricula) {
      const id = porMatricula.get(chaveMatricula(l.matricula))
      const c = id ? porId.get(id) : undefined
      if (c && nomesCompativeis(l.nome, c.nome)) {
        filiadoId = c.id
        via = "matricula"
      }
    }
    if (!filiadoId && l.nome) {
      const candidatos = porNome.get(chaveNome(l.nome)) ?? []
      let achado: CadastroBase | null = null
      if (l.nascimento) {
        const iguais = candidatos.filter((c) => c.nascimento?.slice(0, 10) === l.nascimento)
        if (iguais.length === 1) {
          achado = iguais[0]
          via = "nome_nascimento"
        } else if (iguais.length === 0 && candidatos.length === 1 && !candidatos[0].nascimento) {
          achado = candidatos[0]
          via = "nome"
        } else if (iguais.length > 1) {
          homonimos = iguais.length
        }
      } else if (candidatos.length === 1) {
        achado = candidatos[0]
        via = "nome"
      } else if (candidatos.length > 1) {
        homonimos = candidatos.length
      }
      if (achado) {
        filiadoId = achado.id
        const cpfCadastro = achado.cpf ? limparCpf(achado.cpf) : ""
        if (l.cpf && cpfCadastro.length === 11 && cpfCadastro !== l.cpf) cpfDivergente = true
      } else {
        via = null
      }
    }

    const saida: LinhaVerificada = { ...l, filiadoId, via }
    if (homonimos) saida.homonimos = homonimos
    if (cpfDivergente) saida.cpfDivergente = true
    if (filiadoId) {
      const antes = primeiraVez.get(filiadoId)
      if (antes) saida.repeteLinha = antes
      else primeiraVez.set(filiadoId, l.linha)
    }
    return saida
  })
}

/** Situação de uma linha, com a condição atual do cadastro achado. */
export type Situacao = "filiado" | "em_filiacao" | "em_desfiliacao" | "sem_filiacao" | "homonimos" | "nao_encontrado"

export const ROTULOS_SITUACAO: Record<Situacao, string> = {
  filiado: "Filiado",
  em_filiacao: "Em filiação",
  em_desfiliacao: "Em desfiliação",
  sem_filiacao: "Cadastro sem filiação ativa",
  homonimos: "Mais de um cadastro com o nome",
  nao_encontrado: "Não encontrado",
}

export const ORDEM_SITUACOES: Situacao[] = ["filiado", "em_filiacao", "em_desfiliacao", "sem_filiacao", "homonimos", "nao_encontrado"]

export function situacaoDaCondicao(condicao: string | null | undefined): Situacao {
  const c = condicao ?? ""
  if (c === "Ativo") return "filiado"
  if (/^Desfilia/i.test(c)) return "em_desfiliacao"
  if (/^(Filia|Aguarda|Em processo)/i.test(c)) return "em_filiacao"
  return "sem_filiacao"
}

/**
 * `condicao`: a condição atual do cadastro achado; `undefined` quando o
 * cadastro sumiu (excluído ou mesclado depois) — conta como não encontrado.
 */
export function situacaoDaLinha(l: LinhaVerificada, condicao: string | null | undefined): Situacao {
  if (l.filiadoId && condicao !== undefined) return situacaoDaCondicao(condicao)
  if (!l.filiadoId && l.homonimos) return "homonimos"
  return "nao_encontrado"
}

/** Achado só pelo nome (sem nascimento) ou com CPF diferente: a equipe confere. */
export function ehProvavel(l: LinhaVerificada): boolean {
  return Boolean(l.filiadoId) && (l.via === "nome" || Boolean(l.cpfDivergente))
}

export const ROTULOS_VIA: Record<ViaVerificacao, string> = {
  cpf: "CPF",
  matricula: "Matrícula",
  nome_nascimento: "Nome e nascimento",
  nome: "Só o nome",
}

/** Para a frase "Ativo · pelo CPF". */
export const FRASE_VIA: Record<ViaVerificacao, string> = {
  cpf: "pelo CPF",
  matricula: "pela matrícula",
  nome_nascimento: "pelo nome e nascimento",
  nome: "só pelo nome",
}
