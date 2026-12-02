import "server-only"

import { limparCpf, validarCpf } from "@/lib/cpf"
import { escopoAptos, filtroAptos } from "@/lib/db/votacao-escopo"
import { createAdminClient } from "@/lib/supabase/admin"
import { motivoNascimentoSuspeito } from "@/lib/saude-cadastros"
import { tenantAtual } from "@/lib/tenant"
import { semAcento } from "@/lib/texto"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Primeiro acesso do eleitor que entrou pelo E-MAIL CORPORATIVO.
 *
 * As empregadoras não mandam CPF na lista de aptos (LGPD). Sem CPF, a mesma
 * pessoa pode estar na lista duas vezes — pelo e-mail corporativo e pelo CPF,
 * vinda de outra fonte — e votar por cada porta. Por isso, antes da cédula, o
 * eleitor informa CPF, nome completo e data de nascimento.
 *
 * Conferência (a da Receita exigiria contratar o Serpro — Consulta CPF ou
 * Datavalid; aqui é a que dá para fazer com a base da entidade):
 *  1. CPF com dígitos válidos, nome com nome e sobrenome, nascimento plausível;
 *  2. se o CPF é de um FILIADO, nome e nascimento têm de bater com o cadastro;
 *  3. se o CPF já está em OUTRO apto da votação: se esse outro já votou, não
 *     abre; se não votou, só junta quando a identidade confere (filiado
 *     conferido no passo 2, ou o nome do outro apto bate). Senão, marca o
 *     conflito para a gestão e não abre a cédula.
 * Ao juntar, o CPF é gravado no apto do e-mail — e as duas portas de votação
 * passam a enxergar a mesma pessoa (a trava de voto único é por CPF ou e-mail).
 */

type AptoLinha = {
  id: string
  cpf: string | null
  nome_completo: string | null
  hora_voto: string | null
  presenca_em: string | null
  rod_assembleia_id: string | null
  dados_informados_em?: string | null
}

/** Os aptos desta assembleia com aquele e-mail corporativo. */
async function aptosDoEmail(email: string, assembleiaId: string): Promise<AptoLinha[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("voto_assembleias_aptos")
    .select(
      "id, cpf, nome_completo, hora_voto, presenca_em, rod_assembleia_id, dados_informados_em"
    )
    .eq("emp_proprietaria_id", await tenantAtual())
    .or(filtroAptos(await escopoAptos(assembleiaId)))
    .eq("email_corporativo", email.trim().toLowerCase())
  return (data ?? []) as AptoLinha[]
}

/**
 * Quando a LISTA já traz o CPF, não há primeiro acesso — e aí ninguém confere
 * quem está do outro lado. Então, antes da cédula, a pessoa digita o próprio
 * CPF e ele tem de ser o do cadastro. É a trava de quem recebeu o link por um
 * e-mail cadastrado errado.
 */
export async function precisaConfirmarCpf(
  email: string,
  assembleiaId: string
): Promise<boolean> {
  const aptos = await aptosDoEmail(email, assembleiaId)
  if (aptos.length === 0) return false
  if (!aptos.some((a) => a.cpf)) return false
  // Sem a coluna (SQL do primeiro acesso não rodado), não trava nada.
  if (aptos.every((a) => a.dados_informados_em === undefined)) return false
  return aptos.every((a) => !a.dados_informados_em)
}

/** Confere o CPF digitado contra o da lista e libera a cédula. */
export async function confirmarCpfEleitor(dados: {
  email: string
  assembleiaId: string
  cpf: string
}): Promise<{ erro?: string }> {
  const cpf = limparCpf(dados.cpf)
  if (!validarCpf(cpf)) return { erro: "CPF inválido — confira os números." }
  const aptos = await aptosDoEmail(dados.email, dados.assembleiaId)
  if (aptos.length === 0) return { erro: "Este e-mail não está na lista de aptos desta votação." }
  const doCadastro = aptos.map((a) => limparCpf(a.cpf ?? "")).filter(Boolean)
  const admin = await createAdminClient()
  const ids = aptos.map((a) => a.id)
  if (!doCadastro.includes(cpf)) {
    await admin
      .from("voto_assembleias_aptos")
      .update({
        cpf_conflito: cpf,
        conflito_motivo: "CPF digitado na confirmação não confere com o da lista de aptos.",
        conflito_em: new Date().toISOString(),
      })
      .in("id", ids)
    return {
      erro: "O CPF informado não confere com o cadastro desta lista. Se este e-mail não é seu, avise o sindicato — pode ser um endereço cadastrado errado.",
    }
  }
  const agora = new Date().toISOString()
  await admin
    .from("voto_assembleias_aptos")
    .update({
      dados_informados_em: agora,
      cpf_conflito: null,
      conflito_motivo: null,
      conflito_em: null,
      updated_at: agora,
    })
    .in("id", ids)
  return {}
}

/**
 * "Não sou eu": quem recebeu o aviso num e-mail que não é dele avisa o
 * sindicato. O apto fica marcado para a secretaria e o link para de abrir a
 * cédula.
 */
export const MARCA_NAO_RECONHECE = "O destinatário informou que este e-mail não é dele."

export async function marcarEmailNaoReconhecido(aptoId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("voto_assembleias_aptos")
    .update({ conflito_motivo: MARCA_NAO_RECONHECE, conflito_em: new Date().toISOString() })
    .eq("id", aptoId)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: "Não foi possível registrar o aviso." } : {}
}

/** O eleitor do e-mail ainda precisa informar os dados? (nenhum apto com CPF) */
export async function precisaInformarDados(email: string, assembleiaId: string): Promise<boolean> {
  const aptos = await aptosDoEmail(email, assembleiaId)
  return aptos.length > 0 && aptos.every((a) => !a.cpf)
}

const PARTICULAS = ["de", "da", "do", "das", "dos", "e"]
const SUFIXOS = ["junior", "jr", "filho", "neto", "sobrinho", "segundo", "terceiro"]

/** Pedaços úteis do nome: sem acento, sem partículas e sem sufixo de família. */
function partesDoNome(v: string | null): string[] {
  const p = semAcento(v ?? "")
    .replace(/[^a-z ]/g, " ")
    .split(/\s+/)
    .filter((x) => x.length > 1 && !PARTICULAS.includes(x))
  // "João Silva Júnior" e "João Silva" são a mesma pessoa.
  while (p.length > 2 && SUFIXOS.includes(p[p.length - 1])) p.pop()
  return p
}

/** Distância de edição, limitada — só interessa saber se é 0, 1 ou 2. */
function distancia(a: string, b: string): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > 2) return 3
  const linha = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let anterior = linha[0]
    linha[0] = i
    for (let j = 1; j <= b.length; j++) {
      const guardado = linha[j]
      linha[j] = Math.min(
        linha[j] + 1,
        linha[j - 1] + 1,
        anterior + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
      anterior = guardado
    }
  }
  return linha[b.length]
}

/** Mesmo pedaço de nome, tolerando erro de digitação proporcional ao tamanho. */
function mesmoPedaco(a: string, b: string): boolean {
  if (a === b) return true
  const tamanho = Math.max(a.length, b.length)
  if (tamanho < 5) return false
  return distancia(a, b) <= (tamanho >= 8 ? 2 : 1)
}

/**
 * "Maria da Silva Souza" ~ "MARIA SOUZA": a mesma pessoa, escrita de jeitos
 * diferentes. A comparação aceita o que a vida real produz — acento, partícula,
 * "Júnior", sobrenome a mais depois do casamento e erro de digitação de uma ou
 * duas letras (de qualquer um dos lados: a lista da empresa erra tanto quanto o
 * eleitor). O que ela NÃO aceita é sobrenome final diferente sem parentesco de
 * escrita, que é o caso de duas pessoas distintas.
 */
export function nomesConferem(a: string | null, b: string | null): boolean {
  const pa = partesDoNome(a)
  const pb = partesDoNome(b)
  if (pa.length < 2 || pb.length < 2) return false
  if (!mesmoPedaco(pa[0], pb[0])) return false

  const sobraA = pa.slice(1)
  const sobraB = pb.slice(1)
  // Último sobrenome igual (ou quase) resolve a maioria.
  if (mesmoPedaco(sobraA[sobraA.length - 1], sobraB[sobraB.length - 1])) return true
  // Senão, um dos lados precisa ser um recorte do outro: "Maria Souza" dentro
  // de "Maria Souza Lima" (casamento), nunca "Maria Souza" × "Maria Lima".
  const contido = (menor: string[], maior: string[]) =>
    menor.every((x) => maior.some((y) => mesmoPedaco(x, y)))
  return contido(sobraA, sobraB) || contido(sobraB, sobraA)
}

/**
 * Régua RÍGIDA do link único (07/10/2026): ali o e-mail da empresa é só
 * digitado, não provado — então o nome declarado precisa trazer TODOS os
 * pedaços do nome da lista (com tolerância de digitação), não só primeiro e
 * último. "Joao Silva" não passa por "JOAO CARLOS DA SILVA".
 */
export function nomeCobreLista(declarado: string | null, lista: string | null): boolean {
  const pd = partesDoNome(declarado)
  const pl = partesDoNome(lista)
  if (pd.length < 2 || pl.length < 2) return false
  return pl.every((x) => pd.some((y) => mesmoPedaco(x, y)))
}

/** Dá para comparar? (nome com pelo menos dois pedaços úteis) */
export function temSobrenome(nome: string | null): boolean {
  return (
    semAcento(nome ?? "")
      .replace(/[^a-z ]/g, " ")
      .split(/\s+/)
      .filter((p) => p.length > 1 && !["de", "da", "do", "das", "dos", "e"].includes(p)).length >= 2
  )
}

export function nascimentoValido(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T12:00:00Z`)
  if (Number.isNaN(d.getTime())) return false
  const idade = (Date.now() - d.getTime()) / (365.25 * 86400000)
  return idade >= 14 && idade <= 110
}

export async function registrarDadosEleitor(dados: {
  email: string
  assembleiaId: string
  cpf: string
  nome: string
  nascimento: string
}): Promise<{ erro?: string }> {
  const cpf = limparCpf(dados.cpf)
  const nome = dados.nome.trim().replace(/\s+/g, " ")
  if (!validarCpf(cpf)) return { erro: "CPF inválido — confira os números." }
  if (nome.split(" ").filter((p) => p.length > 1).length < 2) {
    return { erro: "Informe o nome completo, com sobrenome." }
  }
  if (!nascimentoValido(dados.nascimento)) return { erro: "Informe uma data de nascimento válida." }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const meus = await aptosDoEmail(dados.email, dados.assembleiaId)
  if (meus.length === 0) return { erro: "Este e-mail não está na lista de aptos desta votação." }
  if (meus.some((a) => a.cpf)) return {} // já informado antes
  const meusIds = meus.map((a) => a.id)
  const rodadaId = meus.find((a) => a.rod_assembleia_id)?.rod_assembleia_id ?? null

  const marcarConflito = async (motivo: string) => {
    await admin
      .from("voto_assembleias_aptos")
      .update({ cpf_conflito: cpf, conflito_motivo: motivo, conflito_em: new Date().toISOString() })
      .in("id", meusIds)
  }

  const nomeDaLista = meus.map((a) => a.nome_completo).find(Boolean) ?? null

  // 2. CPF de filiado: a ficha da entidade confere nome e nascimento.
  //    AJUSTE 19/11/2026 (eleitores da SLB barrados em massa): a regra
  //    antiga pegava UMA ficha qualquer do CPF (até excluída) e exigia nome e
  //    nascimento idênticos. Os barrados eram todos de fichas INATIVAS, com
  //    dado antigo errado (nascimento igual à data de filiação, ano 2025,
  //    nome de solteira). Agora:
  //    - ficha excluída não conta; com várias, basta uma conferir;
  //    - nascimento suspeito na ficha (futuro, idade impossível) não conta;
  //    - ficha ATIVA: o nome pode bater com a ficha OU com a lista da
  //      empresa (casamento), e o nascimento plausível tem de bater;
  //    - só fichas INATIVAS que não conferem: a referência passa a ser a
  //      lista da empresa (como para quem não é filiado) e o voto é liberado,
  //      com "Conferir cadastro" para a secretaria acertar a ficha.
  const { data: fichasDoCpf } = await admin
    .from("filiacoes")
    .select("id, nome_completo, nascimento_data, filiacao_condicao")
    .eq("emp_proprietaria_id", emp)
    .eq("cpf", cpf)
    .not("filiacao_excluida", "is", true)
    .limit(10)
  const fichas = (fichasDoCpf ?? []) as {
    id: string
    nome_completo: string | null
    nascimento_data: string | null
    filiacao_condicao: string | null
  }[]
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
  const nascimentoConfere = (f: (typeof fichas)[number]) => {
    const n = f.nascimento_data ? String(f.nascimento_data).slice(0, 10) : null
    return !n || n === dados.nascimento || motivoNascimentoSuspeito(n, [], hoje) !== null
  }
  const nomeDaListaUtil = nomeDaLista && temSobrenome(nomeDaLista) ? nomeDaLista : null
  const confere = (f: (typeof fichas)[number]) =>
    nascimentoConfere(f) &&
    (nomesConferem(nome, f.nome_completo) ||
      // Nome de casada etc.: vale o da lista, só para ficha ATIVA (a inativa
      // cai no caminho da lista logo abaixo, de todo jeito).
      (f.filiacao_condicao === "Ativo" && nomeDaListaUtil !== null && nomesConferem(nome, nomeDaListaUtil)))
  const filiado = fichas.find(confere) ?? null
  const temAtiva = fichas.some((f) => f.filiacao_condicao === "Ativo")
  let identidadeConferida = false
  let divergenciaDaLista: string | null = null
  if (filiado) {
    identidadeConferida = true
    // A lista da empresa está com outro nome: não barra, mas fica anotado — a
    // marca é gravada DEPOIS da atualização final, que limpa conflitos antigos.
    if (nomeDaListaUtil && !nomesConferem(nome, nomeDaListaUtil)) {
      divergenciaDaLista = `Nome da lista ("${nomeDaLista}") difere do cadastro de filiação ("${filiado.nome_completo ?? nome}"). O voto foi liberado pelo cadastro da entidade.`
    } else if (!nomesConferem(nome, filiado.nome_completo)) {
      divergenciaDaLista = `Nome do cadastro de filiação ("${filiado.nome_completo ?? ""}") difere do declarado e da lista ("${nome}"). O voto foi liberado pela lista da empresa; atualize a ficha.`
    } else if (filiado.nascimento_data && String(filiado.nascimento_data).slice(0, 10) !== dados.nascimento) {
      divergenciaDaLista = `Nascimento da ficha de filiação (${String(filiado.nascimento_data).slice(0, 10)}) parece errado; o eleitor informou ${dados.nascimento}. O voto foi liberado; confira e atualize a ficha.`
    }
  } else if (fichas.length > 0 && temAtiva) {
    await marcarConflito("Nome ou nascimento não conferem com o cadastro de filiado (ativo) deste CPF.")
    return {
      erro: "Os dados informados não conferem com o cadastro da entidade para este CPF. Procure o sindicato para liberar o seu voto.",
    }
  } else if (fichas.length > 0) {
    // Só fichas inativas, que não conferem: segue pela lista da empresa (2b).
    // Diz O QUE não confere: com o mesmo nome, é o nascimento (26/11/2026 —
    // o aviso "não confere" com dois nomes iguais confundia).
    const f = fichas[0]
    const nomeOk = nomesConferem(nome, f.nome_completo)
    const nascFicha = f.nascimento_data ? String(f.nascimento_data).slice(0, 10) : null
    const partes = [
      !nomeOk ? `o nome da ficha ("${f.nome_completo ?? "sem nome"}") difere do declarado ("${nome}")` : null,
      !nascimentoConfere(f) ? `o nascimento da ficha (${nascFicha}) difere do declarado (${dados.nascimento})` : null,
    ].filter(Boolean)
    divergenciaDaLista = `Ficha de filiado inativa deste CPF ("${f.nome_completo ?? "sem nome"}"): ${partes.join(" e ") || "não confere com o declarado"}. O voto foi liberado pela lista da empresa; atualize a ficha.`
  }

  // 2b. CPF sem ficha que confira (não filiado ou ficha inativa divergente):
  //     a referência é a lista da empresa. É o que protege quem teve o e-mail
  //     digitado errado — se o link cair na caixa de outra pessoa, ela não
  //     vota no lugar do titular.
  if (!filiado && nomeDaLista && temSobrenome(nomeDaLista) && !nomesConferem(nome, nomeDaLista)) {
    await marcarConflito(
      `Nome declarado ("${nome}") não confere com o nome da lista de aptos ("${nomeDaLista}").`
    )
    return {
      erro: "O nome informado não confere com o cadastro desta lista de aptos. Se este e-mail não é seu, avise o sindicato — pode ser um endereço cadastrado errado.",
    }
  }

  // 3. CPF já em OUTRO apto da mesma votação.
  let consulta = admin
    .from("voto_assembleias_aptos")
    .select("id, cpf, nome_completo, hora_voto, presenca_em, rod_assembleia_id")
    .eq("emp_proprietaria_id", emp)
    .eq("cpf", cpf)
  consulta = rodadaId
    ? consulta.eq("rod_assembleia_id", rodadaId)
    : consulta.eq("assembleia_id", dados.assembleiaId)
  const { data: outros } = await consulta
  const concorrentes = ((outros ?? []) as AptoLinha[]).filter((o) => !meusIds.includes(o.id))
  if (concorrentes.some((o) => o.hora_voto || o.presenca_em)) {
    await marcarConflito("Já havia voto registrado para este CPF em outro apto da votação.")
    // O conflito fica gravado para a equipe; a tela não confirma que "este
    // CPF já votou" — isso revelava a participação de terceiros.
    return { erro: "Não foi possível confirmar os seus dados. Procure o sindicato." }
  }
  if (
    concorrentes.length > 0 &&
    !identidadeConferida &&
    !concorrentes.some((o) => nomesConferem(nome, o.nome_completo))
  ) {
    await marcarConflito("CPF já está em outro apto da votação com outro nome.")
    return {
      erro: "Este CPF já está na lista de aptos com outro cadastro. Procure o sindicato para conferir.",
    }
  }

  // Tudo certo: grava o CPF (e o que foi declarado) nos aptos do e-mail.
  const agora = new Date().toISOString()
  const completos = {
    cpf,
    nome_informado: nome,
    nascimento_informado: dados.nascimento,
    dados_informados_em: agora,
    cpf_conflito: null,
    conflito_motivo: null,
    conflito_em: null,
    updated_at: agora,
  }
  let { error } = await admin.from("voto_assembleias_aptos").update(completos).in("id", meusIds)
  // Sem o SQL do primeiro acesso as colunas novas não existem: grava só o CPF.
  if (error?.code === "PGRST204") {
    ;({ error } = await admin.from("voto_assembleias_aptos").update({ cpf, updated_at: agora }).in("id", meusIds))
  }
  if (error) return { erro: `Não foi possível salvar os seus dados: ${mensagemErro(error)}` }

  if (divergenciaDaLista) {
    await admin
      .from("voto_assembleias_aptos")
      .update({ conflito_motivo: divergenciaDaLista, conflito_em: new Date().toISOString() })
      .in("id", meusIds)
    // O setor de filiação é quem acerta cadastro — avisa pelo sino do painel.
    const { avisarSetorFiliacao } = await import("@/lib/db/notificacoes")
    // O aviso abre a fila "Divergências das votações", já no caso (26/11/2026).
    await avisarSetorFiliacao(
      `Possível divergência de cadastro: ${divergenciaDaLista} Confira a ficha do filiado e a lista de aptos da rodada.`,
      `/painel/filiados/divergencias-votacao?apto=${meusIds[0]}#${meusIds[0]}`
    )
  }

  // Nome vazio no apto: completa com o declarado (a lista da empresa vem crua).
  await admin
    .from("voto_assembleias_aptos")
    .update({ nome_completo: nome })
    .in("id", meusIds)
    .is("nome_completo", null)
  return {}
}

/**
 * "Meu nome está diferente na lista": quando a lista da empregadora traz o nome
 * errado, tentar de novo nunca resolve — quem conserta é a secretaria. O
 * eleitor avisa por aqui e o apto fica marcado, com o nome que ele declarou.
 * O acesso NÃO é derrubado: corrigido o cadastro, ele entra e vota.
 */
export const MARCA_NOME_DIVERGENTE = "O eleitor avisou que o nome da lista está escrito errado."

export async function marcarNomeDivergente(dados: {
  email: string
  assembleiaId: string
  nomeDeclarado: string
}): Promise<{ erro?: string }> {
  const nome = dados.nomeDeclarado.trim().replace(/\s+/g, " ")
  if (nome.split(" ").filter((p) => p.length > 1).length < 2) {
    return { erro: "Informe o seu nome completo antes de avisar." }
  }
  const aptos = await aptosDoEmail(dados.email, dados.assembleiaId)
  if (aptos.length === 0) return { erro: "Este e-mail não está na lista de aptos desta votação." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("voto_assembleias_aptos")
    .update({
      conflito_motivo: `${MARCA_NOME_DIVERGENTE} Nome informado: "${nome}".`,
      conflito_em: new Date().toISOString(),
    })
    .in(
      "id",
      aptos.map((a) => a.id)
    )
  return error ? { erro: "Não foi possível registrar o aviso." } : {}
}
