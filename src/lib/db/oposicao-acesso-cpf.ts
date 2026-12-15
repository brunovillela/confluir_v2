import "server-only"

import { grafiasDoCpf } from "@/lib/cpf"
import { hojeSP } from "@/lib/db/comum"
import { regrasDaCampanha, regrasDaEntidade } from "@/lib/db/oposicao-regras"
import { lerConfigPortal } from "@/lib/db/portal-partes"
import { nomesConferem } from "@/lib/db/votacao-primeiro-acesso"
import { emailsDeEnvio } from "@/lib/email-cadastro"
import { mensagemErro } from "@/lib/erro-amigavel"
import { padraoDaDecisao } from "@/lib/oposicao-constantes"
import { motivoNascimentoSuspeito } from "@/lib/saude-cadastros"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * ENTRADA DA OPOSIÇÃO PELO CPF (22/11/2026). Antes, a pessoa escolhia entre
 * "Sou filiado" e "Não sou filiado" — e quem achava que era filiado (ou não)
 * caía no caminho errado; o filiado sem e-mail no cadastro não tinha saída.
 * Agora o CPF decide:
 *  - filiado ATIVO com e-mail → código para os e-mails do cadastro;
 *  - filiado ATIVO sem e-mail → nome, nascimento e um e-mail novo, conferidos
 *    com a ficha, segundo a decisão "Filiado sem e-mail no cadastro"
 *    (padrão da entidade ou da campanha); o e-mail vai para a ficha, com
 *    registro no prontuário — ou, se a entidade escolheu (15/12/2026), fica
 *    aguardando a equipe confirmar e vale só para a Oposição (pedido do
 *    portal do tipo "email", lib/db/filiacao-pedidos-portal.ts);
 *  - qualquer outro (desfiliado, nunca filiado) → trabalhador: nome + e-mail.
 * Mostrar o caminho revela se o CPF é de filiado ativo — o mesmo que a aba do
 * filiado já mostrava (e-mails com máscara média), decisão de 30/10/2026.
 */

export const MAX_EMAILS_FILIADO = 3

/** Marca, no prontuário, de quem entrou conferido só pelo nome (a avaliação mostra). */
export const MARCA_SO_PELO_NOME = "conferido só pelo nome"

export type RotaCpf =
  | { rota: "filiado"; emails: string[] }
  | { rota: "filiado_sem_email" }
  | { rota: "trabalhador" }

type Ficha = {
  id: string
  nome_completo: string | null
  nascimento_data: string | null
  filiacao_condicao: string | null
  email_pessoal: string | null
  email_corporativo: string | null
}

async function fichasDoCpf(cpf: string): Promise<Ficha[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacoes")
    .select("id, nome_completo, nascimento_data, filiacao_condicao, email_pessoal, email_corporativo")
    .in("cpf", grafiasDoCpf(cpf))
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("filiacao_excluida", "is", true)
    .order("updated_at", { ascending: false, nullsFirst: false })
    .limit(10)
  return (data ?? []) as Ficha[]
}

// Pela régua de lib/email-cadastro.ts: só ficha com e-mail que recebe conta
// como "com e-mail" — a de e-mail estragado segue o caminho do sem e-mail.
const emailsDe = (fichas: Ficha[]) => emailsDeEnvio(fichas.flatMap((f) => [f.email_pessoal, f.email_corporativo]))

/**
 * Alguma ficha não excluída deste CPF tem e-mail que recebe? Com ficha
 * repetida, o e-mail cadastrado em OUTRA ficha também conta: a porta passa a
 * ser a comum (rotaDoCpf), e o e-mail que aguardava a equipe deixa de valer.
 * `null` = não deu para ler (quem chama não abre nem grava nada).
 */
export async function cpfTemEmailQueRecebe(cpf: string): Promise<boolean | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("filiacoes")
    .select("email_pessoal, email_corporativo")
    .in("cpf", grafiasDoCpf(cpf))
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("filiacao_excluida", "is", true)
    .limit(50)
  if (error) return null
  return emailsDeEnvio((data ?? []).flatMap((f) => [f.email_pessoal as string | null, f.email_corporativo as string | null])).length > 0
}

export async function rotaDoCpf(cpf: string): Promise<RotaCpf> {
  const fichas = await fichasDoCpf(cpf)
  if (!fichas.some((f) => f.filiacao_condicao === "Ativo")) return { rota: "trabalhador" }
  const emails = emailsDe(fichas).slice(0, MAX_EMAILS_FILIADO)
  return emails.length > 0 ? { rota: "filiado", emails } : { rota: "filiado_sem_email" }
}

/** A decisão que vale: a da campanha (se a entrada veio de uma), senão o padrão da entidade. */
export async function regraFiliadoSemEmail(campanhaId: string | null): Promise<string> {
  if (campanhaId) {
    const r = await regrasDaCampanha(campanhaId).catch(() => null)
    if (r?.efetivas.filiado_sem_email) return r.efetivas.filiado_sem_email
  }
  const entidade = (await regrasDaEntidade()).regras
  return entidade.filiado_sem_email ?? padraoDaDecisao("filiado_sem_email") ?? "nome_nascimento"
}

export const ERRO_PROCURE_SINDICATO =
  "Seu cadastro de filiado está sem e-mail. Procure o sindicato para cadastrar um e-mail seu e depois volte aqui."
const ERRO_NAO_CONFERE =
  "Os dados informados não conferem com o seu cadastro de filiado. Confira o nome completo e a data de nascimento ou procure o sindicato."
const ERRO_SEM_NASCIMENTO =
  "Seu cadastro de filiado não tem a data de nascimento para conferirmos. Procure o sindicato para cadastrar um e-mail seu e depois volte aqui."

export type FichaConferida = {
  id: string
  /** A ficha não tinha nascimento (nem suspeito): o informado pode entrar nela. */
  semNascimento: boolean
  /** O e-mail pessoal como foi lido (vazio ou fora do formato): a gravação só substitui este valor. */
  emailPessoal: string | null
}

/**
 * Filiado ativo sem e-mail: confere nome e nascimento com a ficha, segundo a
 * regra, SEM gravar nada. Serve aos dois modos da entidade (opção "E-mail do
 * filiado sem e-mail entra direto no cadastro", parte Contribuição
 * assistencial): no direto, `liberarFiliadoSemEmail` grava em seguida; no que
 * aguarda a equipe, a conferência se repete depois do código e vira pedido.
 */
export async function conferirFiliadoSemEmail(d: {
  cpf: string
  nome: string
  nascimento: string
  regra: string
}): Promise<{ erro: string } | { ficha: FichaConferida; soPeloNome: boolean }> {
  if (d.regra === "sindicato") return { erro: ERRO_PROCURE_SINDICATO }
  const fichas = await fichasDoCpf(d.cpf)
  const ativas = fichas.filter((f) => f.filiacao_condicao === "Ativo")
  if (ativas.length === 0) return { erro: "Não encontramos filiação ativa para este CPF. Volte e entre como trabalhador." }
  if (emailsDe(fichas).length > 0) {
    return { erro: "Seu cadastro já tem e-mail: volte e peça o código para os e-mails do cadastro." }
  }
  const ficha = ativas.find((f) => nomesConferem(d.nome, f.nome_completo))
  if (!ficha) return { erro: ERRO_NAO_CONFERE }
  const hoje = hojeSP()
  const nascFicha = ficha.nascimento_data ? String(ficha.nascimento_data).slice(0, 10) : null
  const nascConfiavel = nascFicha && motivoNascimentoSuspeito(nascFicha, [], hoje) === null ? nascFicha : null
  let soPeloNome = false
  if (nascConfiavel) {
    if (nascConfiavel !== d.nascimento) return { erro: ERRO_NAO_CONFERE }
  } else if (d.regra === "nome_basta") {
    soPeloNome = true
  } else {
    return { erro: ERRO_SEM_NASCIMENTO }
  }
  return { ficha: { id: ficha.id, semNascimento: !nascFicha, emailPessoal: ficha.email_pessoal }, soPeloNome }
}

/** Como a identidade foi conferida, no texto do prontuário (a marca "só pelo nome" é procurada por entrouSoPeloNome). */
export function comoFoiConferido(soPeloNome: boolean, nascimentoGravado: string | null): string {
  return soPeloNome
    ? `Identidade ${MARCA_SO_PELO_NOME} (a ficha não tinha data de nascimento confiável)${nascimentoGravado ? `; nascimento informado (${nascimentoGravado.split("-").reverse().join("/")}) gravado na ficha` : ""}`
    : "Identidade conferida por nome e data de nascimento"
}

/**
 * Filiado ativo sem e-mail, com a opção da entidade no padrão (o e-mail entra
 * direto no cadastro): confere nome e nascimento com a ficha (segundo a regra)
 * e grava o e-mail novo nela, com registro no prontuário. O código de acesso
 * vai depois para esse e-mail — é ele que prova a posse.
 */
export async function liberarFiliadoSemEmail(d: {
  cpf: string
  nome: string
  nascimento: string
  email: string
  regra: string
}): Promise<{ erro?: string; soPeloNome?: boolean }> {
  const conferido = await conferirFiliadoSemEmail(d)
  if ("erro" in conferido) return { erro: conferido.erro }
  const { ficha, soPeloNome } = conferido

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const campos: Record<string, string> = { email_pessoal: d.email }
  // Sem nascimento na ficha: o informado entra (o suspeito não é sobrescrito).
  if (soPeloNome && ficha.semNascimento) campos.nascimento_data = d.nascimento
  // A ficha pode ter um e-mail ESTRAGADO (ex.: "fulanozøea@gmail.com"), que a
  // régua de lib/email-cadastro.ts descarta — por isso a pessoa caiu aqui. Antes
  // (até 15/12/2026) o update só valia com o campo vazio: com o estragado, não
  // gravava nada, sem erro, e a conferência do código recusava qualquer código
  // ("inválido ou expirado"). Agora substitui o valor que foi lido, desde que
  // ninguém o tenha mudado no meio, e confere que uma linha foi gravada.
  const emailAnterior = (ficha.emailPessoal ?? "").trim()
  let atualizacao = admin
    .from("filiacoes")
    .update(campos)
    .eq("id", ficha.id)
    .eq("emp_proprietaria_id", emp)
  atualizacao = ficha.emailPessoal
    ? atualizacao.eq("email_pessoal", ficha.emailPessoal)
    : atualizacao.or("email_pessoal.is.null,email_pessoal.eq.")
  const { data: gravadas, error } = await atualizacao.select("id")
  if (error || !gravadas?.length) {
    console.error(
      "[oposicao] e-mail novo do filiado sem e-mail não gravado:",
      error ? mensagemErro(error) : "nenhuma linha atualizada"
    )
    return { erro: "Não foi possível registrar o seu e-mail. Tente de novo." }
  }
  const agora = new Date().toISOString()
  const como = comoFoiConferido(soPeloNome, campos.nascimento_data ?? null)
  const { error: erroProntuario } = await admin.from("filiacao_prontuario").insert({
    filiacao_id: ficha.id,
    data: agora,
    tipo: "Atualização cadastral",
    descricao: `E-mail pessoal informado pelo próprio filiado ao entrar na Oposição à contribuição: ${d.email}${emailAnterior ? ` (substitui "${emailAnterior}", fora do formato de e-mail)` : ""}. ${como}. O acesso só se conclui com o código enviado a esse e-mail.`,
    emp_proprietaria_id: emp,
    created_at: agora,
    modified_at: agora,
  })
  if (erroProntuario) console.error("[oposicao] prontuário do e-mail novo não gravado:", erroProntuario.message)
  return { soPeloNome }
}

/**
 * A opção da entidade (parte Contribuição assistencial da Área do associado):
 * o e-mail do filiado sem e-mail aguarda a equipe confirmar? `null` quando a
 * configuração não pôde ser lida — quem chama recusa e pede para tentar de
 * novo, em vez de recair no padrão (que é o lado que abre o cadastro).
 */
export async function emailSemCadastroAguarda(): Promise<boolean | null> {
  const cfg = await lerConfigPortal().catch(() => null)
  if (!cfg) return null
  // Sem a configuração da Área do associado instalada, a opção não pode ter
  // sido desligada: vale o padrão (direto), como antes da opção existir.
  if (!cfg.disponivel) return false
  if (!cfg.lida) return null
  return cfg.partes.oposicao.opcoes.email_sem_cadastro_direto === false
}

/** O filiado entrou na oposição conferido só pelo nome (marca no prontuário)? */
export async function entrouSoPeloNome(filiacaoId: string): Promise<boolean> {
  const admin = await createAdminClient()
  const { count } = await admin
    .from("filiacao_prontuario")
    .select("id", { count: "exact", head: true })
    .eq("filiacao_id", filiacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .ilike("descricao", `%${MARCA_SO_PELO_NOME}%`)
  return (count ?? 0) > 0
}
