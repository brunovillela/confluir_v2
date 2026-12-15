import { erroCep, erroEmail, erroTelefone } from "@/app/portal/cadastro/validacao"
import { destinoDoPortal } from "@/lib/portal-destino"
import type { EstadoParte } from "@/lib/portal-partes-constantes"

/**
 * Primeiro acesso (Filiados › Área do associado › Primeiro acesso): as regras
 * puras, iguais no navegador e no servidor — as rotas que continuam abertas
 * enquanto há pendência, os endereços de ida e volta e o que conta como dado
 * faltando. Sem "use server" nem import de servidor: servem ao portão da
 * casca (cliente), à página, ao formulário de Meu cadastro e às actions.
 *
 * O cálculo das pendências de cada associado mora em
 * src/lib/db/portal-primeiro-acesso.ts.
 */

export const ROTA_PRIMEIRO_ACESSO = "/portal/primeiro-acesso"

/**
 * O que abre mesmo com o primeiro acesso pendente: a própria página, os dois
 * caminhos de cumpri-lo (Meu cadastro e Privacidade e dados), os direitos com
 * prazo (desistência da filiação coletiva, contribuição assistencial e a
 * Votação — decisão do Bruno, 16/11/2026: o voto tem prazo e não espera o
 * termo nem o cadastro), o desligar dos avisos, a Ajuda e os canais de O
 * sindicato (quem tem dúvida sobre o termo ou não consegue concluir precisa
 * de a quem recorrer) — e a solicitação do pedido de desfiliação no
 * Atendimento, pela marca abaixo. "Sair" é da casca e nunca some. Rotas
 * públicas, fora de /portal, não passam pelo portão.
 *
 * Hospedagem e Eventos abrem para CANCELAR o que já foi pedido (reserva que
 * vira falta, inscrição que prende a vaga) — como com o portal fora do ar
 * (ABERTOS_COM_PORTAL_FORA_DO_AR). Pedir, entrar na fila, confirmar vaga,
 * inscrever-se e responder presença continuam recusados no servidor: essas
 * partes NÃO estão entre as livres do bloqueioDaParte
 * (PARTES_LIVRES_DO_PRIMEIRO_ACESSO, no catálogo
 * src/lib/portal-partes-constantes.ts, junto de
 * PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO), e as páginas trocam
 * esses botões pelo aviso de concluir o primeiro acesso (AvisoPrimeiroAcesso).
 *
 * Meu cadastro abre (é um dos caminhos de cumprir o primeiro acesso), mas
 * pedir a conta bancária e avisar a mudança de emprego esperam por ele
 * (decisão de 15/12/2026 — ver PARTES_LIVRES_DO_PRIMEIRO_ACESSO).
 *
 * Mexer aqui pede mexer também na lista do servidor: o teste de unidade
 * area-do-associado-lote-lm.spec.ts confere que as duas batem.
 */
export const ROTAS_LIVRES_DO_PRIMEIRO_ACESSO: readonly string[] = [
  ROTA_PRIMEIRO_ACESSO,
  "/portal/cadastro",
  "/portal/lgpd",
  "/portal/desfiliacao",
  "/portal/oposicao",
  // Inteira (cédula, rodada, comprovante): votar grava, e a parte é livre também no servidor.
  "/portal/votacao",
  "/portal/avisos/preferencias",
  "/portal/ajuda",
  "/portal/sindicato",
  // Só para cancelar (ver acima). O prefixo cobre /hospedagem/reserva/<id>.
  "/portal/hospedagem",
  "/portal/eventos",
]

/**
 * O pedido de desfiliação é direito do associado e não espera o primeiro
 * acesso. Ele nasce em Minha filiação (com o motivo), que abre a solicitação
 * no Atendimento e leva a ela com esta marca (?motivo=desfiliacao). A marca
 * acompanha só a solicitação já aberta (ver, responder, encerrar, reabrir) e
 * só dispensa o primeiro acesso — o Atendimento e o portal suspensos ou
 * desabilitados continuam valendo. Na lista do Atendimento, a marca é o
 * endereço antigo do pedido: a página e a action levam a Minha filiação. O
 * resumo do pedido (TITULO_DESFILIACAO) era o outro endereço antigo, o da
 * página pública de desistência, sem a marca: na URL, a página leva a Minha
 * filiação; digitado no formulário, o envio recusa no campo, sem perder o
 * texto.
 */
export const MOTIVO_DESFILIACAO = "desfiliacao"

/**
 * O resumo que o servidor grava no pedido de desfiliação (pedirDesfiliacaoAction,
 * em Minha filiação): é por ele que a solicitação se reconhece como o pedido.
 */
export const TITULO_DESFILIACAO = "Desfiliação"

/**
 * A solicitação é o pedido de desfiliação? Pelo resumo gravado (o assunto
 * varia com os que a entidade oferece). Só nela a marca vale depois de
 * aberta: avisos da conversa, responder, encerrar e reabrir.
 */
export function ehPedidoDeDesfiliacao(titulo: string | null | undefined): boolean {
  return (titulo ?? "").trim().startsWith(TITULO_DESFILIACAO)
}

const ROTA_ATENDIMENTO = "/portal/atendimento"

/**
 * Atendimento com a marca da desfiliação: a solicitação aberta por Minha
 * filiação (para onde a action e os avisos da conversa levam, com a marca) e
 * a lista — o endereço antigo do pedido, que a página leva a Minha filiação.
 * A lista continua livre de propósito: um link antigo que passa pelo login
 * (destinoAoEntrar) chega a Minha filiação sem cumprir antes o primeiro
 * acesso. O endereço antigo sem a marca (?titulo=Desfiliação) não fica
 * livre: o resumo é texto aberto e não abre o portão. Pelo login, a pessoa
 * conclui antes o primeiro acesso, e a página a leva a Minha filiação. Ver
 * uma solicitação com a marca é só leitura: a página e as actions só
 * dispensam o primeiro acesso no pedido de desfiliação (ehPedidoDeDesfiliacao).
 */
function pedidoDeDesfiliacao(caminho: string, busca: string): boolean {
  if (caminho !== ROTA_ATENDIMENTO && !/^\/portal\/atendimento\/[^/]+$/.test(caminho)) return false
  return new URLSearchParams(busca).get("motivo") === MOTIVO_DESFILIACAO
}

/**
 * O caminho abre mesmo com o primeiro acesso pendente? A busca só conta para
 * a marca da desfiliação no Atendimento; a âncora nunca.
 */
export function livreDoPrimeiroAcesso(caminho: string): boolean {
  const semAncora = caminho.split("#")[0]
  const i = semAncora.indexOf("?")
  const c = i < 0 ? semAncora : semAncora.slice(0, i)
  if (ROTAS_LIVRES_DO_PRIMEIRO_ACESSO.some((r) => c === r || c.startsWith(`${r}/`))) return true
  return i >= 0 && pedidoDeDesfiliacao(c, semAncora.slice(i + 1))
}

/** Por onde falar com o sindicato: o Atendimento, os canais de O sindicato ou nenhum. */
export type CanalParaFalar = "atendimento" | "sindicato" | null

/**
 * Por onde mandar quem precisa falar com o sindicato numa página que abre
 * antes do primeiro acesso (Votação, Privacidade e dados, o comprovante da
 * oposição, Eventos, a tela de erro do portal): o Atendimento, se estiver no
 * portal e aberto para a pessoa — ele espera o primeiro acesso —; senão, os
 * canais de O sindicato, que abrem antes dele. Fora do ar, nenhum dos dois:
 * levariam à manutenção. O Atendimento só suspenso continua valendo: a
 * página dele mostra a pausa e o caminho para O sindicato.
 */
export function canalParaFalar(c: {
  atendimento: EstadoParte
  sindicato: EstadoParte
  primeiroAcessoPendente: boolean
  foraDoAr?: boolean
}): CanalParaFalar {
  if (c.foraDoAr) return null
  if (c.atendimento !== "desabilitada" && !c.primeiroAcessoPendente) return "atendimento"
  return c.sindicato !== "desabilitada" ? "sindicato" : null
}

const INICIO = "/portal/inicio"

/**
 * Para onde ir ao concluir: o destino pedido, se for do portal (validado como
 * o `next` da entrada), ou o Início. Nunca a própria página do primeiro acesso.
 */
export function destinoAoConcluir(bruto: unknown): string {
  const d = destinoDoPortal(bruto)
  if (!d || d.split("?")[0] === ROTA_PRIMEIRO_ACESSO) return INICIO
  return d
}

/** Os avisos de passo concluído que a página mostra ao voltar (?feito=…). */
export const PASSOS_FEITOS = ["termo", "dados", "contato"] as const
export type PassoFeito = (typeof PASSOS_FEITOS)[number]

/** /portal/primeiro-acesso, com o destino (o Início fica implícito) e o passo concluído. */
export function hrefPrimeiroAcesso(destino?: string | null, feito?: PassoFeito): string {
  const busca = new URLSearchParams()
  const d = destino ? destinoAoConcluir(destino) : INICIO
  if (d !== INICIO) busca.set("next", d)
  if (feito) busca.set("feito", feito)
  const q = busca.toString()
  return q ? `${ROTA_PRIMEIRO_ACESSO}?${q}` : ROTA_PRIMEIRO_ACESSO
}

/**
 * O campo `voltar` dos formulários reaproveitados (aceite do termo, Meu
 * cadastro, contatos de emergência): vem do cliente, então só vale a página
 * do primeiro acesso — remontada aqui só com o destino validado e o passo
 * conhecido. Qualquer outra coisa é ignorada, e a action segue como sempre.
 */
export function voltarAoPrimeiroAcesso(bruto: unknown): string | null {
  if (typeof bruto !== "string" || bruto.length > 2048) return null
  let url: URL
  try {
    url = new URL(bruto, "http://portal.invalido")
  } catch {
    return null
  }
  if (url.origin !== "http://portal.invalido" || url.pathname !== ROTA_PRIMEIRO_ACESSO) return null
  const feito = url.searchParams.get("feito")
  return hrefPrimeiroAcesso(
    url.searchParams.get("next"),
    (PASSOS_FEITOS as readonly string[]).includes(feito ?? "") ? (feito as PassoFeito) : undefined
  )
}

/** /portal/oposicao/<id da campanha>: a página da oposição (30/10/2026). */
const ROTA_OPOSICAO_CAMPANHA = /^\/portal\/oposicao\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Os avisos que a página da oposição mostra ao voltar (?feito=…). */
export const FEITOS_DA_OPOSICAO = ["termo", "dados"] as const

/**
 * O `voltar` dos mesmos formulários quando vêm da oposição do filiado
 * (aceite do termo e Meu cadastro, antes de se opor): só a página de uma
 * campanha, com o passo conhecido.
 */
export function voltarDaOposicao(bruto: unknown): string | null {
  if (typeof bruto !== "string" || bruto.length > 2048) return null
  let url: URL
  try {
    url = new URL(bruto, "http://portal.invalido")
  } catch {
    return null
  }
  if (url.origin !== "http://portal.invalido" || !ROTA_OPOSICAO_CAMPANHA.test(url.pathname)) return null
  const feito = url.searchParams.get("feito") ?? ""
  return (FEITOS_DA_OPOSICAO as readonly string[]).includes(feito) ? `${url.pathname}?feito=${feito}` : url.pathname
}

/** Para onde os formulários reaproveitados voltam: o primeiro acesso ou a oposição. */
export function voltarDoFormulario(bruto: unknown): string | null {
  return voltarAoPrimeiroAcesso(bruto) ?? voltarDaOposicao(bruto)
}

// ── Dados obrigatórios ─────────────────────────────────────────────────────

/** Os itens da opção `campos_obrigatorios` (catálogo da Área do associado). */
export type ItemObrigatorio = "email" | "telefone" | "endereco" | "contato_emergencia"

/** Os itens que o formulário de Meu cadastro preenche (o contato de emergência tem cartão próprio). */
export type ItemDoFormulario = Exclude<ItemObrigatorio, "contato_emergencia">

/** O endereço completo: o complemento é o único que pode ficar em branco. */
export const CAMPOS_DO_ENDERECO = [
  "endereco_cep",
  "endereco_logradouro",
  "endereco_numero",
  "endereco_bairro",
  "endereco_cidade",
  "endereco_estado",
] as const

type Valores = Partial<Record<string, string | null | undefined>>

const vazio = (v: string | null | undefined) => !(v ?? "").trim()

/**
 * Os campos que faltam para cumprir os itens: um e-mail (o pessoal marca),
 * um telefone (o primeiro marca) e cada parte do endereço em branco. Lista
 * vazia = itens cumpridos. A mesma regra no cálculo das pendências (servidor)
 * e na conferência do formulário (navegador).
 */
export function camposQueFaltam(itens: readonly ItemObrigatorio[], v: Valores): string[] {
  const faltam: string[] = []
  if (itens.includes("email") && vazio(v.email_pessoal) && vazio(v.email_corporativo)) faltam.push("email_pessoal")
  if (itens.includes("telefone") && vazio(v.telefone_1) && vazio(v.telefone_2)) faltam.push("telefone_1")
  if (itens.includes("endereco")) for (const c of CAMPOS_DO_ENDERECO) if (vazio(v[c])) faltam.push(c)
  return faltam
}

/** O que o associado altera em Meu cadastro (os grupos da opção campos_editaveis). */
export type EditaveisDoCadastro = {
  emailPessoal: boolean
  emailCorporativo: boolean
  telefones: boolean
  endereco: boolean
}

/**
 * Primeiro acesso: o item conta como cumprido só com um valor UTILIZÁVEL —
 * pela régua de Meu cadastro (src/app/portal/cadastro/validacao.ts), e não só
 * preenchido. Falta o e-mail sem nenhum endereço válido; o telefone sem
 * nenhum número com DDD; o endereço com campo em branco ou CEP incompleto. E
 * falta também o item com um campo EDITÁVEL inválido, mesmo havendo outro bom:
 * Meu cadastro recusaria salvar (telefone 2 sem DDD barraria o endereço), e o
 * passo precisa listar o que a pessoa vai ter de corrigir. Campo travado pela
 * entidade não conta contra: a pessoa não teria como corrigi-lo.
 *
 * A oposição segue com camposQueFaltam (só em branco).
 */
export function faltaNoPrimeiroAcesso(
  item: ItemDoFormulario,
  v: Valores,
  editaveis: EditaveisDoCadastro
): boolean {
  const s = (c: string) => (v[c] ?? "").trim()
  if (item === "email") {
    const bons = ["email_pessoal", "email_corporativo"].filter((c) => s(c) && !erroEmail("", s(c)))
    const ruim =
      (editaveis.emailPessoal && Boolean(erroEmail("", s("email_pessoal")))) ||
      (editaveis.emailCorporativo && Boolean(erroEmail("", s("email_corporativo"))))
    return bons.length === 0 || ruim
  }
  if (item === "telefone") {
    const bons = ["telefone_1", "telefone_2"].filter((c) => s(c) && !erroTelefone("", s(c)))
    const ruim =
      editaveis.telefones && Boolean(erroTelefone("", s("telefone_1")) || erroTelefone("", s("telefone_2")))
    return bons.length === 0 || ruim
  }
  return camposQueFaltam(["endereco"], v).length > 0 || (editaveis.endereco && Boolean(erroCep(s("endereco_cep"))))
}

/** O que a configuração precisa trazer para dizer o que o primeiro acesso exige (a ConfigPortal serve). */
export type ConfigDasExigencias = {
  partes: {
    portal: { estado: EstadoParte }
    primeiro_acesso: { opcoes: { exigir: boolean; exigir_termo: boolean; campos_obrigatorios: readonly string[] } }
    cadastro: { estado: EstadoParte; opcoes: { campos_editaveis: readonly string[]; contatos_emergencia: boolean } }
  }
}

export type ExigenciasDoPrimeiroAcesso = {
  /** Algo pode ser pedido agora (opção ligada e portal habilitado). */
  ativo: boolean
  /** Por que nada é pedido (null quando está ativo). */
  inativoPor: "desligado" | "portal_suspenso" | "portal_fora_do_ar" | null
  /** O aceite do termo em vigor é pedido (quando há termo com texto). */
  termo: boolean
  /** Os dados obrigatórios que valem de fato. */
  itens: ItemObrigatorio[]
  editaveis: EditaveisDoCadastro
  /** Marcados na opção, mas sem efeito — e por quê (o associado não teria como cumprir). */
  descartados: { item: ItemObrigatorio; motivo: string }[]
}

const ITENS_OBRIGATORIOS: readonly ItemObrigatorio[] = ["email", "telefone", "endereco", "contato_emergencia"]

/**
 * O que o primeiro acesso exige de fato, só pela configuração (sem olhar a
 * pessoa): o portão (calcularPendencias) e o cartão do painel usam a MESMA
 * regra. Só se exige o que dá para cumprir: portal suspenso ou fora do ar
 * não pede nada; Meu cadastro suspenso pede só o termo; um dado só vale se o
 * associado pode alterá-lo em Meu cadastro (o contato de emergência, com o
 * cartão ligado).
 */
export function exigenciasDoPrimeiroAcesso(cfg: ConfigDasExigencias): ExigenciasDoPrimeiroAcesso {
  const op = cfg.partes.primeiro_acesso.opcoes
  const cadastro = cfg.partes.cadastro
  const ed = cadastro.opcoes.campos_editaveis
  const editaveis: EditaveisDoCadastro = {
    emailPessoal: ed.includes("email_pessoal"),
    emailCorporativo: ed.includes("email_corporativo"),
    telefones: ed.includes("telefones"),
    endereco: ed.includes("endereco"),
  }
  const vazio = { termo: false, itens: [], editaveis, descartados: [] }
  // Desligado vem antes: com a opção desligada nada "volta a valer" quando o portal reabrir.
  if (!op.exigir) return { ...vazio, ativo: false, inativoPor: "desligado" }
  const portal = cfg.partes.portal.estado
  if (portal !== "habilitada") {
    return { ...vazio, ativo: false, inativoPor: portal === "suspensa" ? "portal_suspenso" : "portal_fora_do_ar" }
  }

  const marcados = ITENS_OBRIGATORIOS.filter((i) => op.campos_obrigatorios.includes(i))
  if (cadastro.estado !== "habilitada") {
    return {
      ativo: true,
      inativoPor: null,
      termo: op.exigir_termo,
      itens: [],
      editaveis,
      descartados: marcados.map((item) => ({
        item,
        motivo: op.exigir_termo ? "Meu cadastro está suspenso, e só o termo é pedido" : "Meu cadastro está suspenso",
      })),
    }
  }
  const podeAlterar: Record<ItemObrigatorio, boolean> = {
    email: editaveis.emailPessoal || editaveis.emailCorporativo,
    telefone: editaveis.telefones,
    endereco: editaveis.endereco,
    contato_emergencia: cadastro.opcoes.contatos_emergencia,
  }
  const MOTIVO: Record<ItemObrigatorio, string> = {
    email: "Meu cadastro não deixa o associado alterar os e-mails",
    telefone: "Meu cadastro não deixa o associado alterar os telefones",
    endereco: "Meu cadastro não deixa o associado alterar o endereço",
    contato_emergencia: "o cartão de contatos de emergência está desligado em Meu cadastro",
  }
  return {
    ativo: true,
    inativoPor: null,
    termo: op.exigir_termo,
    itens: marcados.filter((i) => podeAlterar[i]),
    editaveis,
    descartados: marcados.filter((i) => !podeAlterar[i]).map((item) => ({ item, motivo: MOTIVO[item] })),
  }
}

/** "o termo de privacidade, um e-mail e um telefone" — o que vale hoje, para o painel. */
export function descreverExigencias(ex: Pick<ExigenciasDoPrimeiroAcesso, "termo" | "itens">): string {
  const partes = [...(ex.termo ? ["o termo de privacidade"] : []), ...ex.itens.map((i) => NOME_DO_ITEM[i])]
  return partes.length > 0 ? juntarComE(partes) : "nada (sem termo e sem dados obrigatórios)"
}

/** "a, b e c" */
export function juntarComE(itens: string[]): string {
  return itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`
}

const NOME_DO_ITEM: Record<ItemObrigatorio, string> = {
  email: "um e-mail",
  telefone: "um telefone",
  endereco: "o endereço completo",
  contato_emergencia: "um contato de emergência",
}

/** "um telefone e o endereço completo" */
export function oQueFalta(itens: readonly ItemObrigatorio[]): string {
  return juntarComE(itens.map((i) => NOME_DO_ITEM[i]))
}

/**
 * A mesma configuração com o portal habilitado: o que valeria com ele aberto.
 * A confirmação do Primeiro acesso e o aviso de Meu cadastro, no painel,
 * usam esta régua: com o portal pausado, falam do que vale quando ele voltar.
 */
export function comPortalAberto(cfg: ConfigDasExigencias): ConfigDasExigencias {
  return { partes: { ...cfg.partes, portal: { estado: "habilitada" } } }
}

/**
 * O que uma mudança na configuração passa a pedir no primeiro acesso, para a
 * confirmação do painel ("Passa a ser pedido: …"): o aceite do termo, quando
 * passa a valer e há termo com texto (`temTermo`), e cada dado obrigatório
 * que não valia antes — todos, se antes o portão estava desligado. Pela
 * MESMA régua do portão (exigenciasDoPrimeiroAcesso), com o portal forçado
 * em habilitado: a pergunta fala do que vale quando o portal estiver aberto.
 * Lista vazia quando depois nada é pedido ou a mudança só tira exigência.
 */
export function oQuePassaASerPedido(
  antes: ConfigDasExigencias,
  depois: ConfigDasExigencias,
  temTermo: boolean
): string[] {
  const a = exigenciasDoPrimeiroAcesso(comPortalAberto(antes))
  const d = exigenciasDoPrimeiroAcesso(comPortalAberto(depois))
  if (!d.ativo) return []
  const novos: string[] = []
  if (d.termo && temTermo && !(a.ativo && a.termo)) novos.push("o aceite do termo de privacidade em vigor")
  for (const i of d.itens) if (!a.ativo || !a.itens.includes(i)) novos.push(NOME_DO_ITEM[i])
  return novos
}

/**
 * O resumo do que falta, para o portão e a página: "aceitar o termo de
 * privacidade e completar seus dados".
 */
export function resumoDoPrimeiroAcesso(p: { termo: { renovacao: boolean } | null; dados: readonly unknown[] }): string {
  const partes: string[] = []
  if (p.termo) partes.push(p.termo.renovacao ? "aceitar a nova versão do termo de privacidade" : "aceitar o termo de privacidade")
  if (p.dados.length > 0) partes.push("completar seus dados")
  return juntarComE(partes)
}

/**
 * O que o primeiro acesso pede de fato a uma pessoa hoje (calcularPendencias,
 * em src/lib/db/portal-primeiro-acesso.ts): o termo só quando há termo
 * publicado com texto, e os dados que valem.
 */
export type PedidoDoPrimeiroAcesso = Pick<ExigenciasDoPrimeiroAcesso, "termo" | "itens">

/**
 * "Ver como filiado", sem pendência: o que a tela afirma sai do que foi pedido
 * e conferido. Antes dizia sempre "já aceitou o termo de privacidade em vigor
 * e tem os dados obrigatórios preenchidos", mesmo sem termo publicado e sem
 * dado nenhum a conferir. Sem nada pedido, o mesmo selo do painel.
 */
export function textoSemPendencias(pede: PedidoDoPrimeiroAcesso): { titulo: string; descricao: string } {
  if (!pede.termo && pede.itens.length === 0) {
    return {
      titulo: "Não pede nada agora",
      descricao:
        "O primeiro acesso está ligado, mas não pede o aceite do termo (desmarcado nas opções ou sem termo publicado com texto) nem dado obrigatório que valha: o associado entra direto no portal.",
    }
  }
  return {
    titulo: "Nada pendente",
    descricao: `Este associado já cumpre o que o primeiro acesso pede hoje (${descreverExigencias(pede)}): ele entra direto no portal.`,
  }
}

// ── E-mails do cadastro e a senha ───────────────────────────────────────────

/**
 * O aviso de Meu cadastro quando os e-mails mudam: `email` — trocou o e-mail
 * de acesso (confirmado por código): entre pelo código do novo;
 * `email-senha` — e a senha, se a pessoa entrava com uma, deixa de valer,
 * porque ficou na conta do e-mail anterior (a entrada por CPF só confere
 * contas de e-mails do cadastro); `senha` — sem trocar o de acesso, saiu do
 * cadastro o e-mail cuja conta guardava a senha. Meu cadastro o mostra por
 * ?salvo=…; o primeiro acesso, por ?aviso=… (antes, a troca feita lá seguia
 * direto, sem aviso nenhum).
 */
export const AVISOS_DO_EMAIL = ["email", "email-senha", "senha"] as const
export type AvisoDoEmail = (typeof AVISOS_DO_EMAIL)[number]

export const TEXTO_AVISO_EMAIL: Record<AvisoDoEmail, string> = {
  email:
    "E-mail de acesso trocado. Na próxima vez, entre pelo código enviado ao novo e-mail. O anterior ficou guardado no seu cadastro.",
  "email-senha":
    "E-mail de acesso trocado. Na próxima vez, entre pelo código enviado ao novo e-mail. Se você entrava com CPF e senha, essa senha deixa de valer, porque estava ligada ao e-mail anterior: depois de entrar pelo código, crie outra em Meu cadastro › Senha de acesso. O e-mail anterior ficou guardado no seu cadastro.",
  senha:
    "Cadastro atualizado. A senha com que você entrava estava ligada ao e-mail que saiu do cadastro e deixa de valer: na próxima vez, entre pelo código enviado ao seu e-mail e crie outra em Meu cadastro › Senha de acesso.",
}

export function avisoDoEmail(bruto: unknown): AvisoDoEmail | null {
  return typeof bruto === "string" && (AVISOS_DO_EMAIL as readonly string[]).includes(bruto)
    ? (bruto as AvisoDoEmail)
    : null
}

/** O `voltar` do primeiro acesso com o aviso dos e-mails (os outros destinos não mudam). */
export function comAvisoDoEmail(href: string, aviso: AvisoDoEmail): string {
  if (href.split("?")[0] !== ROTA_PRIMEIRO_ACESSO) return href
  return `${href}${href.includes("?") ? "&" : "?"}aviso=${aviso}`
}
