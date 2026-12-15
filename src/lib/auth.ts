import "server-only"
import { tenantAtual } from "@/lib/tenant"

import { cache } from "react"
import { redirect } from "next/navigation"
import type { User } from "@supabase/supabase-js"

import { identidadeDaConta } from "@/lib/auth-identidade"
import { fatorVerificado, ROTA_VERIFICACAO } from "@/lib/mfa"
import { buscarFiliadoPorCpf, type Filiado } from "@/lib/contas"
import {
  usuarioHotelDaConta,
  type Hotel,
  type UsuarioHotel,
} from "@/lib/db/hospedagem"
import {
  PERMISSOES_USUARIO_FK,
  podeAcessar,
  type Permissoes,
} from "@/lib/permissoes"
import { resolverPermissoes } from "@/lib/permissoes-resolver"
// O usuário logado vem de usuarioDaRequisicao: uma ida ao Auth por
// renderização, dividida por todas as sessões abaixo, pelo alternador de
// áreas (areasDaConta) e pelo carimbo de auditoria do createAdminClient.
import { usuarioDaRequisicao } from "@/lib/sessao-atual"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { escaparLike } from "@/lib/texto"

/**
 * RLS está habilitado com deny-all para anon/authenticated: toda leitura de
 * dados acontece server-side com o service role. O client anon serve apenas
 * para a sessão de autenticação (cookies).
 *
 * `usuarios` é a tabela de contas migrada do Bubble (11,5k pessoas, não só
 * funcionários) — por isso o acesso ao painel exige registro em `permissoes`
 * (só os funcionários que operam o sistema o possuem).
 */

export type Usuario = {
  id: string
  nome_completo: string | null
  nome_guerra: string | null
  email: string | null
  inativo: boolean | null
  deletado: boolean | null
  [coluna: string]: unknown
}

export type SessaoPainel = {
  user: User
  usuario: Usuario
  permissoes: Permissoes
}

/** Funcionário está apto a usar o painel? */
export function usuarioAtivo(usuario: Pick<Usuario, "inativo" | "deletado">) {
  return usuario.inativo !== true && usuario.deletado !== true
}

/**
 * Sessão do funcionário logado no painel: auth user + registro ativo em
 * `usuarios` + registro em `permissoes` (obrigatório — é ele que define
 * quem é funcionário do sistema). Cacheada por request (React cache).
 */
export const getSessaoPainel = cache(
  async (): Promise<SessaoPainel | null> => {
    const user = await usuarioDaRequisicao()
    if (!user) return null

    const admin = await createAdminClient()
    const { data: usuario } = await admin
      .from("usuarios")
      .select("*")
      .eq("auth_user_id", user.id)
      .eq("emp_proprietaria_id", await tenantAtual())
      .maybeSingle()
    if (!usuario || !usuarioAtivo(usuario)) return null

    const { data: permissoes } = await admin
      .from("permissoes")
      .select("*")
      .eq(PERMISSOES_USUARIO_FK, usuario.id)
      .maybeSingle()
    if (!permissoes) return null

    // Permissões efetivas = overrides (linha `permissoes`) ∪ chaves dos perfis.
    const permissoesEfetivas = await resolverPermissoes(
      admin,
      usuario.id,
      permissoes as Permissoes
    )
    return { user, usuario: usuario as Usuario, permissoes: permissoesEfetivas }
  }
)

export async function requireSessaoPainel(): Promise<SessaoPainel> {
  const sessao = await getSessaoPainel()
  if (!sessao) redirect("/login")
  // Defesa em profundidade do 2FA (o proxy já barra): conta com fator só
  // usa o painel com a sessão elevada. O nível vem do JWT, sem ida à rede.
  if (fatorVerificado(sessao.user)) {
    const supabase = await createClient()
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (data?.currentLevel !== "aal2") redirect(ROTA_VERIFICACAO)
  }
  return sessao
}

/** Guarda de página: redireciona se o usuário não tiver a permissão. */
export async function requirePermissao(
  chave: string | null,
  chavesAlternativas: string[] = []
): Promise<SessaoPainel> {
  const sessao = await requireSessaoPainel()
  if (!podeAcessar(sessao.permissoes, chave, chavesAlternativas)) {
    redirect("/painel/sem-acesso")
  }
  return sessao
}

export type SessaoPortal = {
  user: User
  filiado: Filiado
}

/**
 * Sessão do filiado no portal. A identidade é o CPF em `auth_identidades`
 * (gravado pelo servidor após prova de posse do e-mail — ver
 * lib/auth-identidade.ts; NUNCA `user_metadata`, que o usuário edita); os
 * dados vêm de `filiacoes` agregados por CPF (ver contas.ts).
 */
export const getSessaoPortal = cache(
  async (): Promise<SessaoPortal | null> => {
    const user = await usuarioDaRequisicao()
    if (!user) return null

    const identidade = await identidadeDaConta(user.id)
    if (!identidade || identidade.tipo !== "filiado") return null

    const filiado = await buscarFiliadoPorCpf(identidade.cpf)
    if (!filiado) return null
    // Portal exige filiação ativa (filiacao_condicao = 'Ativo').
    if (!filiado.ativo) return null

    return { user, filiado }
  }
)

/**
 * Sessão de quem está EM PROCESSO (filiação, coletiva ou desfiliação em
 * andamento, sem cadastro Ativo — revisão da Filiação, item 24). Não abre o
 * portal: só /portal/acompanhamento, com a etapa, a desistência da coletiva e
 * o atendimento. A mesma prova de identidade do portal (auth_identidades).
 */
export const getSessaoAcompanhamento = cache(
  async (): Promise<SessaoPortal | null> => {
    const user = await usuarioDaRequisicao()
    if (!user) return null
    const identidade = await identidadeDaConta(user.id)
    if (!identidade || identidade.tipo !== "filiado") return null
    const filiado = await buscarFiliadoPorCpf(identidade.cpf)
    if (!filiado || filiado.ativo || !filiado.emProcesso) return null
    return { user, filiado }
  }
)

export async function requireSessaoPortal(): Promise<SessaoPortal> {
  const sessao = await getSessaoPortal()
  if (!sessao) redirect("/portal")
  return sessao
}

/**
 * Sessão do TRABALHADOR — filiado OU não-filiado autocadastrado. Usada na área
 * de Oposição à Contribuição Assistencial (portal como hub p/ público não
 * administrativo). O filiado vem de `filiacoes` (ativo); o não-filiado, de
 * `portal_nao_filiado` quando a identidade da conta é `nao_filiado`.
 */
export type SessaoTrabalhador = {
  userId: string
  cpf: string
  nome: string | null
  email: string | null
  perfil: "filiado" | "nao_filiado"
  /** id da filiação (perfil filiado) ou do perfil não-filiado. */
  refId: string | null
  /**
   * Filiado sem e-mail no cadastro cujo e-mail informado na Oposição aguarda a
   * equipe confirmar (opção da entidade, 15/12/2026): a conta NÃO tem
   * identidade — portal, acompanhamento e votação continuam fechados — e só a
   * Oposição a reconhece, pelo pedido pendente. O passo "Seus dados" não
   * mostra nem altera o cadastro.
   */
  emailAguardando?: true
}

/**
 * O recorte das oposições que a sessão vê e mexe: a sessão cujo e-mail
 * aguarda a equipe só alcança o que ESTE e-mail registrou (comprovante,
 * carta, PDF, documento, lista) — provou nome e nascimento, não o cadastro.
 * As outras sessões: null, o CPF inteiro, como sempre.
 */
export function emailDoRecorte(sessao: Pick<SessaoTrabalhador, "email" | "emailAguardando">): string | null {
  return sessao.emailAguardando && sessao.email ? sessao.email.trim().toLowerCase() : null
}

export const getSessaoTrabalhador = cache(
  async (): Promise<SessaoTrabalhador | null> => {
    const user = await usuarioDaRequisicao()
    if (!user) return null
    const identidade = await identidadeDaConta(user.id)
    if (!identidade) {
      // Sem identidade, só o e-mail que aguarda a equipe abre a Oposição (e
      // nada mais). Falha na leitura = sem sessão, nunca "não filiado".
      const { emailAguardandoDaConta } = await import("@/lib/db/filiacao-pedidos-portal")
      const aguardando = await emailAguardandoDaConta(user.id, user.email).catch(() => null)
      if (!aguardando) return null
      return {
        userId: user.id,
        cpf: aguardando.cpf,
        nome: aguardando.nome,
        email: aguardando.email,
        perfil: "filiado",
        refId: aguardando.filiacaoId,
        emailAguardando: true,
      }
    }
    const cpf = identidade.cpf

    const comoNaoFiliado = async (padrao: { nome: string | null; email: string | null }) => {
      const cadastro = await garantirCadastroNaoFiliado({ cpf, ...padrao })
      if (!cadastro) return null
      return {
        userId: user.id,
        cpf,
        nome: cadastro.nome,
        email: cadastro.email,
        perfil: "nao_filiado" as const,
        refId: cadastro.id,
      }
    }

    if (identidade.tipo === "nao_filiado") {
      return await comoNaoFiliado({ nome: identidade.nome, email: user.email ?? null })
    }

    const filiado = await buscarFiliadoPorCpf(cpf)
    // Quem se desfiliou (ou teve a filiação encerrada) continua podendo se
    // opor, agora como trabalhador — antes voltava à tela de entrada sem
    // mensagem nenhuma (achado A4 da avaliação da oposição).
    if (!filiado || !filiado.ativo) {
      return await comoNaoFiliado({
        nome: filiado?.nome_completo ?? identidade.nome,
        email: user.email ?? null,
      })
    }
    return {
      userId: user.id,
      cpf,
      nome: filiado.nome_completo,
      email: filiado.email,
      perfil: "filiado",
      refId: filiado.filiacaoId,
    }
  }
)

/**
 * Cadastro do trabalhador não filiado (`portal_nao_filiado`) pelo CPF da
 * identidade. Existindo, devolve como está e só completa o que faltar
 * (o nome e o e-mail que a pessoa informou ao pedir o código prevalecem
 * quando `atualizar`); não existindo, cria. Serve aos dois caminhos de
 * entrada — código e link — e ao desfiliado (A3, A4).
 */
export async function garantirCadastroNaoFiliado(dados: {
  cpf: string
  nome: string | null
  email: string | null
  atualizar?: boolean
}): Promise<{ id: string; nome: string | null; email: string | null } | null> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const { data: existente } = await admin
    .from("portal_nao_filiado")
    .select("id, nome, email")
    .eq("cpf", dados.cpf)
    .eq("emp_proprietaria_id", empId)
    .maybeSingle()
  if (existente) {
    const nome = (dados.atualizar && dados.nome) || (existente.nome as string | null) || dados.nome
    const email = (dados.atualizar && dados.email) || (existente.email as string | null) || dados.email
    if (nome !== existente.nome || email !== existente.email) {
      await admin.from("portal_nao_filiado").update({ nome, email }).eq("id", existente.id)
    }
    return { id: String(existente.id), nome: nome ?? null, email: email ?? null }
  }
  const { data: criado, error } = await admin
    .from("portal_nao_filiado")
    .insert({ cpf: dados.cpf, nome: dados.nome, email: dados.email, emp_proprietaria_id: empId })
    .select("id")
    .single()
  if (error || !criado) {
    console.error("[oposicao] cadastro do não filiado falhou:", error?.message)
    return null
  }
  return { id: String(criado.id), nome: dados.nome, email: dados.email }
}

/**
 * `voltar`: a página pedida (o comprovante do link do e-mail). Sem sessão, a
 * entrada da Oposição recebe o destino e, depois do código, leva a pessoa
 * de volta para ele (M7) — antes ela caía na lista.
 */
export async function requireSessaoTrabalhador(voltar?: string): Promise<SessaoTrabalhador> {
  const sessao = await getSessaoTrabalhador()
  if (!sessao) redirect(voltar ? `/portal/oposicao?voltar=${encodeURIComponent(voltar)}` : "/portal/oposicao")
  return sessao
}

/** O destino depois da entrada: só uma página da própria Oposição (sem open redirect). */
export function destinoDaOposicao(voltar: string | null | undefined): string {
  const v = (voltar ?? "").trim()
  return /^\/portal\/oposicao\/[A-Za-z0-9/_-]+$/.test(v) ? v : "/portal/oposicao"
}

export type SessaoHotel = {
  user: User
  usuarioHotel: UsuarioHotel
  hotel: Hotel
}

/**
 * Porta 4 — pessoal dos hotéis parceiros (/hotel). A identidade vem de
 * `hospedagem_hotel_usuarios` (convite enviado pela gestão no painel); o
 * usuário só enxerga cupons e reservas do próprio hotel.
 */
export const getSessaoHotel = cache(async (): Promise<SessaoHotel | null> => {
  const user = await usuarioDaRequisicao()
  if (!user) return null

  const vinculo = await usuarioHotelDaConta(user.id, user.email ?? null)
  if (!vinculo) return null

  return { user, ...vinculo }
})

export async function requireSessaoHotel(): Promise<SessaoHotel> {
  const sessao = await getSessaoHotel()
  if (!sessao) redirect("/hotel")
  return sessao
}

export type AreaDaConta = { titulo: string; href: string }

/**
 * Áreas que a conta logada pode acessar (painel, hotel, portal) — para o
 * alternador de interface de quem tem mais de um perfil. Cacheado por request.
 */
export const areasDaConta = cache(async (): Promise<AreaDaConta[]> => {
  const user = await usuarioDaRequisicao()
  if (!user) return []

  const admin = await createAdminClient()

  const [sessaoPainel, hotel, portal] = await Promise.all([
    getSessaoPainel(),
    (async () => {
      // Tabela ausente ou erro: sem área de hotel.
      const { data, error } = await admin
        .from("hospedagem_hotel_usuarios")
        .select("id")
        .eq("ativo", true)
        .or(
          [
            `auth_user_id.eq.${user.id}`,
            user.email ? `email.ilike.${escaparLike(user.email)}` : null,
          ]
            .filter(Boolean)
            .join(",")
        )
        .limit(1)
      return !error && (data ?? []).length > 0
    })(),
    (async () => {
      // A mesma regra da sessão do portal (identidade de filiado e filiação
      // ativa), lida pela função com cache: no layout do portal a casca já a
      // resolveu e nada é lido de novo; no painel e no hotel, uma leitura,
      // como antes.
      if (!(await getSessaoPortal())) return false
      // Portal fora do ar (Filiados › Área do associado): a entrada levaria só
      // à página de manutenção. Na dúvida (leitura que falha), ela fica.
      // Import dinâmico: portal-partes não entra no grafo de quem importa
      // este arquivo (e não fecha ciclo com o que ele vier a importar).
      const portal = await import("@/lib/db/portal-partes")
        .then((m) => m.situacaoDoPortal())
        .catch(() => null)
      return portal?.estado !== "desabilitada"
    })(),
  ])

  const areas: AreaDaConta[] = []
  if (sessaoPainel) areas.push({ titulo: "Painel interno", href: "/painel" })
  // A recepção é uma PORTA separada, fora do /painel: sem esta entrada quem
  // opera a porta não tem como chegar nela — foi o que aconteceu no primeiro
  // teste.
  if (
    sessaoPainel &&
    (sessaoPainel.permissoes.eventos_recepcao === true ||
      sessaoPainel.permissoes.eventos_gestao === true)
  ) {
    areas.push({ titulo: "Recepção de eventos", href: "/recepcao" })
  }
  if (hotel) areas.push({ titulo: "Área do hotel", href: "/hotel/inicio" })
  if (portal) areas.push({ titulo: "Portal do associado", href: "/portal/inicio" })
  return areas
})
