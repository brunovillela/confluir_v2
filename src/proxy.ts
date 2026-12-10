import { createServerClient } from "@supabase/ssr"
import { createClient as createServiceClient, type SupabaseClient } from "@supabase/supabase-js"
import { NextResponse, type NextRequest } from "next/server"

import { APP_DOMAIN, EMP_PROPRIETARIA_ID, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env"
import {
  ehAdministrador,
  fatorVerificado,
  mfaObrigatorio,
  permissoesExigem2FA,
  ROTA_SEGURANCA,
  ROTA_VERIFICACAO,
} from "@/lib/mfa"
import {
  moduloDaRota,
  podeAcessarModulo,
} from "@/lib/permissoes"
import { resolverPermissoesComPerfis } from "@/lib/permissoes-resolver"
import { destinoDoPortal } from "@/lib/portal-destino"
import { assinarTenant } from "@/lib/tenant-assinatura"
import { subdominioDoHost } from "@/lib/tenant-host"

/**
 * A entidade exige 2FA dos administradores? (Gestão › Usuários, 03/12/2026.)
 * Lido só quando um administrador sem fator abre o painel, e guardado por um
 * minuto por instância: mudar a opção vale em até um minuto. Sem a tabela
 * (migração pendente) ou com erro, não exige — nunca tranca o painel.
 */
const exige2faCache = new Map<string, { valor: boolean; ate: number }>()
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- o cliente do proxy é criado sem tipos do banco
async function entidadeExige2faAdmins(admin: SupabaseClient<any>, tenantId: string): Promise<boolean> {
  const c = exige2faCache.get(tenantId)
  if (c && c.ate > Date.now()) return c.valor
  const { data, error } = await admin
    .from("acessos_seguranca_config")
    .select("exigir_2fa_admins")
    .eq("emp_proprietaria_id", tenantId)
    .maybeSingle()
  const valor = !error && data?.exigir_2fa_admins === true
  exige2faCache.set(tenantId, { valor, ate: Date.now() + 60_000 })
  return valor
}

/**
 * Proxy (ex-middleware) — responsável por:
 * 1. Renovar o token de sessão do Supabase a cada request (cookies).
 * 2. Bloquear /painel para quem não está autenticado ou não é funcionário.
 * 3. Aplicar o mapa rota → permissão (tabela `permissoes`) no /painel.
 * 4. Bloquear a área logada do /portal para quem não está autenticado.
 *
 * As páginas repetem as checagens via requireSessaoPainel/requirePermissao
 * (defesa em profundidade) — o proxy é a primeira barreira, não a única.
 *
 * O RLS isola cada tenant pela claim `tenant_id` do JWT (policy
 * `tenant_isolation`); o proxy roda antes de existir esse contexto, por isso
 * as consultas a `tenants`/`usuarios`/`permissoes` aqui usam o service role
 * (server-side). Ver docs/arquitetura/adr/0001 e 0003.
 */
/** Cache em memória do slug→tenant (por instância; TTL curto). */
type TenantCache = { empresa_id: string; status: string | null } | null
const TENANT_TTL_MS = 60_000
const cacheTenants = new Map<string, { valor: TenantCache; ate: number }>()

function tenantDoCache(slug: string): TenantCache {
  const item = cacheTenants.get(slug)
  if (!item || item.ate < Date.now()) {
    cacheTenants.delete(slug)
    return null
  }
  return item.valor
}

function guardarTenantNoCache(slug: string, valor: TenantCache): void {
  cacheTenants.set(slug, { valor, ate: Date.now() + TENANT_TTL_MS })
}

export async function proxy(request: NextRequest) {
  // ── Landing pública no apex da plataforma ─────────────────────────────
  // `confluir.online` e `www.confluir.online` (sem subdomínio de tenant)
  // mostram a landing em `/`. Subdomínios de tenant (<slug>.confluir.online),
  // localhost e previews *.vercel.app mantêm o app normalmente.
  const hostname = (request.headers.get("host") ?? "").split(":")[0].toLowerCase()
  const appDomain = APP_DOMAIN.split(":")[0].toLowerCase()
  if (
    appDomain !== "localhost" &&
    request.nextUrl.pathname === "/" &&
    (hostname === appDomain || hostname === `www.${appDomain}`)
  ) {
    const url = request.nextUrl.clone()
    url.pathname = "/site"
    return NextResponse.rewrite(url)
  }

  // ── Resolução do tenant ───────────────────────────────────────────────
  // O tenant vem do subdomínio (<slug>.<APP_DOMAIN>). SEM subdomínio de tenant
  // (localhost, apex, admin…) cai no tenant do .env — mantém dev e o deploy
  // atual funcionando. COM subdomínio, a resolução é ESTRITA: subdomínio
  // desconhecido → /tenant-inexistente; tenant suspenso → /tenant-suspenso;
  // ativo → injeta `x-tenant-id`, lido por `tenantAtual()` no servidor.
  const paginaStatusTenant =
    request.nextUrl.pathname.startsWith("/tenant-inexistente") ||
    request.nextUrl.pathname.startsWith("/tenant-suspenso") ||
    request.nextUrl.pathname.startsWith("/tenant-indisponivel")

  let tenantId = EMP_PROPRIETARIA_ID
  const sub = subdominioDoHost(request.headers.get("host"))
  if (sub && !paginaStatusTenant) {
    const admin = createServiceClient(
      SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    )
    // Cache curto do slug→tenant: esta consulta rodava em TODA navegação, e o
    // dado quase nunca muda. O TTL baixo mantém suspensão/criação de tenant
    // valendo em segundos, sem pagar uma viagem ao banco por request.
    let tenant = tenantDoCache(sub)
    if (!tenant) {
      // Banco fora do ar (ex.: 522 em 10/12/2026) NÃO é "organização
      // inexistente": sem esta distinção a consulta voltava vazia, a tela dizia
      // "Organização não encontrada" e o vazio ficava 60 s no cache. Erro ou
      // demora → página de indisponível (503), sem gravar nada no cache.
      const { data, error } = await admin
        .from("tenants")
        .select("empresa_id, status")
        .eq("slug", sub)
        .abortSignal(AbortSignal.timeout(8_000))
        .maybeSingle()
      if (error) {
        console.error("[proxy] falha ao resolver o tenant", sub, error)
        const url = request.nextUrl.clone()
        url.pathname = "/tenant-indisponivel"
        url.search = ""
        const resp = NextResponse.rewrite(url, { status: 503 })
        resp.headers.set("Retry-After", "60")
        resp.headers.set("Cache-Control", "no-store")
        return resp
      }
      tenant = data ?? null
      guardarTenantNoCache(sub, tenant)
    }

    if (!tenant) {
      const url = request.nextUrl.clone()
      url.pathname = "/tenant-inexistente"
      url.search = ""
      return NextResponse.rewrite(url)
    }
    if (tenant.status === "suspenso") {
      const url = request.nextUrl.clone()
      url.pathname = "/tenant-suspenso"
      url.search = ""
      return NextResponse.rewrite(url)
    }
    tenantId = tenant.empresa_id as string
  }

  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-tenant-id", tenantId)
  // Assinado: tenantAtual() só aceita o id que veio daqui (S18).
  const assinatura = await assinarTenant(tenantId)
  if (assinatura) requestHeaders.set("x-tenant-assinatura", assinatura)
  else requestHeaders.delete("x-tenant-assinatura")

  let response = NextResponse.next({ request: { headers: requestHeaders } })

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        )
        response = NextResponse.next({ request: { headers: requestHeaders } })
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        )
      },
    },
  })

  // Não executar nada entre a criação do client e o getUser() — o refresh
  // do token acontece aqui e precisa dos cookies intactos.
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  const redirecionar = (destino: string, params?: Record<string, string>) => {
    const url = request.nextUrl.clone()
    url.pathname = destino
    url.search = ""
    if (params) {
      Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v))
    }
    const redirect = NextResponse.redirect(url)
    // Preserva cookies de sessão renovados pelo Supabase.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
    return redirect
  }

  // ── Verificação em duas etapas (ver lib/mfa.ts) ───────────────────────
  // Conta com aplicativo autenticador cadastrado só usa /painel e /admin com
  // a sessão elevada (aal2). O nível vem do JWT da sessão — sem ida à rede.
  const precisaSegundoFator = async (): Promise<boolean> => {
    if (!user || !fatorVerificado(user)) return false
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    return data?.currentLevel !== "aal2"
  }

  // ── Segurança da conta (cadastro do 2FA) exige sessão ─────────────────
  if (pathname.startsWith(ROTA_SEGURANCA) && !user) {
    return redirecionar("/login", { next: pathname })
  }

  // ── Controlador da plataforma (super-admin, fora dos tenants) ─────────
  if (pathname.startsWith("/admin")) {
    if (!user) return redirecionar("/login", { next: pathname })
    const admin = createServiceClient(
      SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    )
    const { data: sa } = await admin
      .from("plataforma_admins")
      .select("id")
      .eq("auth_user_id", user.id)
      .maybeSingle()
    if (!sa) return redirecionar("/login", { erro: "sem_acesso_admin" })
    if (await precisaSegundoFator()) return redirecionar(ROTA_VERIFICACAO, { next: pathname })
    // Super-admin sem fator: com MFA_OBRIGATORIO=1, só a tela de cadastro.
    if (mfaObrigatorio() && !fatorVerificado(user)) {
      return redirecionar(ROTA_SEGURANCA, { obrigatorio: "1", voltar: pathname })
    }
    return response
  }

  // ── Painel interno (funcionários) ─────────────────────────────────────
  if (pathname.startsWith("/painel")) {
    if (!user) {
      return redirecionar("/login", { next: pathname })
    }
    if (await precisaSegundoFator()) {
      return redirecionar(ROTA_VERIFICACAO, { next: pathname })
    }

    const admin = createServiceClient(
      SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    )

    // UMA consulta com tudo embutido: usuário + overrides (`permissoes`) +
    // perfis com suas chaves. Antes eram três viagens ao banco EM SÉRIE, em
    // toda navegação do painel — o maior custo fixo de cada request.
    const { data: usuario } = await admin
      .from("usuarios")
      .select(
        `id, inativo, deletado, permissoes(*), usuario_perfis(perfis(ativo, concede_tudo, alcada_aprovacao, perfil_permissoes(chave)))`
      )
      .eq("auth_user_id", user.id)
      .eq("emp_proprietaria_id", tenantId)
      .maybeSingle()

    if (!usuario || usuario.inativo === true || usuario.deletado === true) {
      // Autenticado mas sem registro ativo de funcionário — pode ser um filiado.
      return redirecionar("/login", { erro: "sem_vinculo" })
    }

    // `usuarios` veio da tabela única de contas do Bubble (11,5k pessoas).
    // Quem define funcionário do sistema é o registro em `permissoes`.
    const bruto = usuario.permissoes as unknown
    const permissoes = (Array.isArray(bruto) ? bruto[0] : bruto) as
      | Record<string, unknown>
      | null

    if (!permissoes) {
      return redirecionar("/login", { erro: "sem_vinculo" })
    }

    // Permissões efetivas = overrides (linha `permissoes`) ∪ chaves dos perfis
    // — compostas a partir do que já veio embutido, sem nova ida ao banco.
    const permissoesEfetivas = resolverPermissoesComPerfis(
      (usuario.usuario_perfis as unknown[]) ?? [],
      permissoes as Parameters<typeof resolverPermissoesComPerfis>[1]
    )

    // Permissão sensível sem fator cadastrado (MFA_OBRIGATORIO=1): o painel
    // só abre a tela de cadastro do aplicativo autenticador.
    if (permissoesExigem2FA(permissoesEfetivas) && !fatorVerificado(user)) {
      return redirecionar(ROTA_SEGURANCA, { obrigatorio: "1", voltar: "/painel/perfil" })
    }
    // Administrador sem fator numa entidade que exige o 2FA deles.
    if (ehAdministrador(permissoesEfetivas) && !fatorVerificado(user) && (await entidadeExige2faAdmins(admin, tenantId))) {
      return redirecionar(ROTA_SEGURANCA, { obrigatorio: "1", voltar: "/painel/gestao" })
    }

    const modulo = moduloDaRota(pathname)
    if (
      modulo?.chave &&
      pathname !== "/painel/sem-acesso" &&
      !podeAcessarModulo(permissoesEfetivas, modulo)
    ) {
      return redirecionar("/painel/sem-acesso")
    }
  }

  // ── Portal do filiado (área logada; /portal é a tela de login) ────────
  // Exceção: /portal/oposicao é aberto ao público (trabalhador filiado OU
  // não-filiado) — tem autocadastro/login próprios; as sub-páginas do fluxo
  // exigem sessão via requireSessaoTrabalhador.
  if (
    pathname.startsWith("/portal/") &&
    !pathname.startsWith("/portal/oposicao") &&
    // "Como entrar" é a ajuda de quem ainda não entrou (só esse artigo).
    pathname !== "/portal/como-entrar" &&
    !user
  ) {
    // O destino vai junto (A30): o "Abrir no portal" dos avisos por e-mail
    // cai no login e, depois de entrar, volta ao item — não ao Início. Só
    // caminhos do portal passam; `_rsc` é da navegação interna do Next.
    const busca = new URLSearchParams(request.nextUrl.search)
    busca.delete("_rsc")
    const consulta = busca.toString()
    const next = destinoDoPortal(consulta ? `${pathname}?${consulta}` : pathname)
    return redirecionar("/portal", next && next !== "/portal/inicio" ? { next } : undefined)
  }

  // ── Interface do hotel (área logada; /hotel é a tela de login) ────────
  // O vínculo com o hotel é verificado por requireSessaoHotel nas páginas.
  if (pathname.startsWith("/hotel/") && !user) {
    return redirecionar("/hotel")
  }

  // ── Definição de senha (pós-convite/recuperação) exige sessão ─────────
  if (pathname.startsWith("/definir-senha") && !user) {
    return redirecionar("/login")
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Todas as rotas exceto estáticos — o refresh de sessão precisa rodar
     * em toda navegação, não só nas rotas protegidas.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
}
