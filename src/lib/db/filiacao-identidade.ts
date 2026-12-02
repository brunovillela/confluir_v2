import "server-only"

import { cpfConfiavel, formatarCpf, grafiasDoCpf, limparCpf, validarCpf } from "@/lib/cpf"
import { texto } from "@/lib/db/comum"
import { invalidarCacheCadastrosPendentes } from "@/lib/db/filiacao-cadastros-pendentes"
import { atribuirMenorMatricula, normalizarMatricula, proximaMatriculaSindical } from "@/lib/db/filiacao-matricula"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { semAcento } from "@/lib/texto"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Identidade do cadastro de filiação: CPF e matrícula sindical.
 *
 * Varredura de 16/09/2026: 507 cadastros com CPF "0" (o perfil de qualquer um
 * juntava todos), 165 CPFs válidos em mais de um cadastro, 10 matrículas
 * sindicais repetidas (2 em pessoas diferentes) e cadastros novos do Confluir
 * nascendo SEM matrícula — o sistema antigo numerava em sequência e o novo não.
 *
 * Regras daqui:
 *  - CPF, quando informado, precisa ser válido e não pode estar em outro
 *    cadastro não excluído (nas duas grafias, com e sem máscara);
 *  - matrícula sindical é da ENTIDADE, não da empresa: sequencial (a próxima
 *    livre), única entre os cadastros não excluídos;
 *  - mesmo nome + mesma data de nascimento em outro cadastro é AVISO, não
 *    bloqueio — homônimos existem; quem cadastra confirma.
 */

export { normalizarMatricula, proximaMatriculaSindical }

export type CadastroParecido = {
  id: string
  nome: string | null
  cpf: string | null
  matricula: string | null
  condicao: string | null
}

/** Cadastros NÃO excluídos com o CPF (qualquer grafia), fora os ignorados. */
export async function cadastrosComCpf(cpf: string, ignorarIds: string[]): Promise<CadastroParecido[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacoes")
    .select("id, nome_completo, cpf, matricula_sindical, filiacao_condicao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("cpf", grafiasDoCpf(cpf))
    .not("filiacao_excluida", "is", true)
  return (data ?? []).filter((f) => !ignorarIds.includes(String(f.id))).map(paraParecido)
}

async function cadastrosComMatricula(matricula: string, ignorarIds: string[]): Promise<CadastroParecido[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacoes")
    .select("id, nome_completo, cpf, matricula_sindical, filiacao_condicao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("matricula_sindical", [...new Set([matricula, matricula.padStart(5, "0")])])
    .not("filiacao_excluida", "is", true)
  return (data ?? []).filter((f) => !ignorarIds.includes(String(f.id))).map(paraParecido)
}

function paraParecido(f: Record<string, unknown>): CadastroParecido {
  return {
    id: String(f.id),
    nome: texto(f.nome_completo),
    cpf: texto(f.cpf),
    matricula: texto(f.matricula_sindical),
    condicao: texto(f.filiacao_condicao),
  }
}

/** Mesmo nome (sem acento/caixa) e mesma data de nascimento. */
async function cadastrosComNomeENascimento(
  nome: string,
  nascimento: string,
  ignorarIds: string[]
): Promise<CadastroParecido[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacoes")
    .select("id, nome_completo, cpf, matricula_sindical, filiacao_condicao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("nascimento_data", nascimento)
    .not("filiacao_excluida", "is", true)
    .limit(50)
  const alvo = semAcento(nome).replace(/\s+/g, " ")
  return (data ?? [])
    .filter((f) => !ignorarIds.includes(String(f.id)))
    .filter((f) => semAcento(String(f.nome_completo ?? "")).replace(/\s+/g, " ") === alvo)
    .map(paraParecido)
}

const descrever = (c: CadastroParecido) =>
  `${c.nome ?? "sem nome"}${c.matricula ? `, matrícula ${c.matricula}` : ""}${c.condicao ? ` (${c.condicao})` : ""}`

export type ConferenciaIdentidade = {
  erro?: string
  /** Cadastros que batem nome + nascimento: pede confirmação, não bloqueia. */
  parecidos: CadastroParecido[]
  cpf: string | null
  matricula: string | null
}

/**
 * Confere CPF e matrícula antes de gravar. CPF repetido e matrícula repetida
 * BLOQUEIAM (com o cadastro que já existe na mensagem); nome + nascimento
 * repetidos voltam em `parecidos` para quem cadastra confirmar.
 */
export async function conferirIdentidade(dados: {
  cpf: string | null
  matricula: string | null
  nome?: string | null
  nascimento?: string | null
  ignorarIds?: string[]
  /** CPF em branco é permitido (cadastro antigo); no cadastro novo, não. */
  cpfObrigatorio?: boolean
}): Promise<ConferenciaIdentidade> {
  const ignorar = dados.ignorarIds ?? []
  const cpfDigitado = limparCpf(dados.cpf ?? "")
  const matricula = normalizarMatricula(dados.matricula)
  const vazio = { parecidos: [], cpf: null, matricula }

  if (!cpfDigitado && dados.cpfObrigatorio) return { ...vazio, erro: "Informe o CPF." }
  if (cpfDigitado && !validarCpf(cpfDigitado)) {
    return { ...vazio, erro: `CPF ${formatarCpf(cpfDigitado)} inválido — confira os dígitos.` }
  }
  const cpf = cpfConfiavel(cpfDigitado)

  if (cpf) {
    const mesmos = await cadastrosComCpf(cpf, ignorar)
    if (mesmos.length > 0) {
      return {
        ...vazio,
        cpf,
        erro: `O CPF ${formatarCpf(cpf)} já está no cadastro de ${descrever(mesmos[0])}. Abra esse cadastro — se for a mesma pessoa, adicione o vínculo por lá; se for outra, confira qual dos dois CPFs está errado.`,
      }
    }
  }

  if (matricula) {
    if (matricula.length > 7) {
      return { ...vazio, cpf, erro: `A matrícula sindical ${matricula} tem dígitos demais — parece um CPF ou outro número.` }
    }
    const mesmas = await cadastrosComMatricula(matricula, ignorar)
    if (mesmas.length > 0) {
      return {
        ...vazio,
        cpf,
        erro: `A matrícula sindical ${matricula} já é de ${descrever(mesmas[0])}. Deixe o campo em branco para usar a próxima livre.`,
      }
    }
  }

  const parecidos =
    dados.nome && dados.nascimento
      ? await cadastrosComNomeENascimento(dados.nome, dados.nascimento, ignorar)
      : []
  return { parecidos, cpf, matricula }
}

async function registrarNoProntuario(filiacaoId: string, descricao: string, usuarioId: string | null) {
  const admin = await createAdminClient()
  const agora = new Date().toISOString()
  await admin.from("filiacao_prontuario").insert({
    filiacao_id: filiacaoId,
    data: agora,
    tipo: "Atualização cadastral",
    descricao,
    diretor_funcionario_id: usuarioId,
    emp_proprietaria_id: await tenantAtual(),
    created_at: agora,
    modified_at: agora,
  })
}

/**
 * Corrige CPF e/ou matrícula sindical de um cadastro — a tela comum de
 * edição não mexe nesses campos. Fica registrado no prontuário o antes e o
 * depois.
 */
export async function corrigirIdentidade(
  id: string,
  novo: { cpf: string; matricula: string },
  usuarioId: string | null
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: atual } = await admin
    .from("filiacoes")
    .select("cpf, matricula_sindical, nome_completo, nascimento_data")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!atual) return { erro: "Cadastro não encontrado." }

  const conferencia = await conferirIdentidade({
    cpf: novo.cpf,
    matricula: novo.matricula,
    ignorarIds: [id],
  })
  if (conferencia.erro) return { erro: conferencia.erro }

  const cpfAntes = texto(atual.cpf)
  const matriculaAntes = texto(atual.matricula_sindical)
  const cpfDepois = conferencia.cpf
  const matriculaDepois = conferencia.matricula
  if (cpfAntes === cpfDepois && normalizarMatricula(matriculaAntes) === matriculaDepois) {
    return { erro: "Nada mudou." }
  }
  if (matriculaAntes && !matriculaDepois) {
    return { erro: "A matrícula sindical não pode ficar em branco depois de atribuída." }
  }

  const { error } = await admin
    .from("filiacoes")
    .update({
      cpf: cpfDepois,
      matricula_sindical: matriculaDepois,
      matricula_sindical_numero: matriculaDepois ? Number(matriculaDepois) : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
  if (error) return { erro: `Falha ao gravar: ${mensagemErro(error)}` }

  const mudancas = [
    cpfAntes !== cpfDepois
      ? `CPF: ${cpfAntes ? `"${cpfAntes}"` : "em branco"} → ${cpfDepois ? formatarCpf(cpfDepois) : "em branco"}`
      : null,
    normalizarMatricula(matriculaAntes) !== matriculaDepois
      ? `matrícula sindical: ${matriculaAntes ?? "em branco"} → ${matriculaDepois ?? "em branco"}`
      : null,
  ].filter(Boolean)
  await registrarNoProntuario(id, `Identidade corrigida — ${mudancas.join("; ")}.`, usuarioId)
  invalidarCacheCadastrosPendentes()
  return {}
}

/**
 * Grava a matrícula sindical automática (a menor livre) num cadastro
 * recém-criado. A escolha e a gravação são do banco, numa transação com trava
 * por entidade (filiacao_atribuir_matricula): sem número repetido entre
 * cadastros feitos no mesmo instante.
 */
export async function atribuirMatriculaSindical(id: string): Promise<string | null> {
  return atribuirMenorMatricula(id)
}

/**
 * Saúde da numeração: dá a menor matrícula sindical livre a um cadastro que
 * está sem nenhuma (o banco escolhe, com trava). Fica no prontuário.
 */
export async function darMenorMatricula(id: string, usuarioId: string | null): Promise<{ erro?: string; matricula?: string }> {
  const matricula = await atribuirMenorMatricula(id)
  if (!matricula) return { erro: "Não foi possível dar a matrícula a este cadastro." }
  await registrarNoProntuario(id, `Matrícula sindical ${matricula} atribuída pela saúde da numeração (a menor livre).`, usuarioId)
  invalidarCacheCadastrosPendentes()
  return { matricula }
}

/**
 * Saúde da numeração: o cadastro unido passa a usar o menor número do grupo
 * (o de um cadastro que foi incorporado a ele), se ninguém o usa. O número
 * maior fica livre; o antigo vai para as matrículas anteriores pelo gatilho.
 */
export async function ficarComMenorMatricula(
  id: string,
  menor: number,
  usuarioId: string | null
): Promise<{ erro?: string }> {
  if (!Number.isInteger(menor) || menor < 1) return { erro: "Número inválido." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [{ data: atual }, { data: incorporado }] = await Promise.all([
    admin.from("filiacoes").select("matricula_sindical").eq("id", id).eq("emp_proprietaria_id", emp).maybeSingle(),
    admin
      .from("filiacoes")
      .select("id")
      .eq("emp_proprietaria_id", emp)
      .eq("mesclado_em_id", id)
      .eq("matricula_sindical_numero", menor)
      .limit(1),
  ])
  if (!atual) return { erro: "Cadastro não encontrado." }
  if (!incorporado?.length) return { erro: `Nenhum cadastro unido a este tinha a matrícula ${menor}.` }
  if ((await cadastrosComMatricula(String(menor), [id])).length > 0) {
    return { erro: `A matrícula ${menor} já está em uso por outro cadastro.` }
  }
  const antes = atual.matricula_sindical as string | null
  if (Number(antes) <= menor) return {}
  const { error } = await admin
    .from("filiacoes")
    .update({ matricula_sindical: String(menor), updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
  if (error) return { erro: `Falha ao gravar: ${mensagemErro(error)}` }
  await registrarNoProntuario(
    id,
    `Matrícula sindical alterada de ${antes ?? "em branco"} para ${menor} pela saúde da numeração: cadastro unido fica com o menor número do grupo.`,
    usuarioId
  )
  invalidarCacheCadastrosPendentes()
  return {}
}
