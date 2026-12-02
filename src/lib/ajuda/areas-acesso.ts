import type { FonteAjuda } from "@/lib/ajuda/fontes"
import { AREAS_AJUDA } from "@/lib/ajuda/manifesto"
import { podeAcessar, type Permissoes } from "@/lib/permissoes"
import { CATALOGO_PERMISSOES } from "@/lib/permissoes-catalogo"

/** Áreas do sistema a que a pessoa tem acesso, como a IA da ajuda as recebe. */
export function areasDeAcesso(perms: Permissoes): string[] {
  const admin = perms.permissoes === true || perms.configuracoes === true
  return (
    admin ? CATALOGO_PERMISSOES : CATALOGO_PERMISSOES.filter((a) => a.flags.some((f) => perms[f.chave] === true))
  ).map((a) => a.area)
}

/** Artigos do manual que a pessoa vê (a mesma regra do índice do manual). */
export function artigosVisiveis(perms: Permissoes): FonteAjuda[] {
  return AREAS_AJUDA.filter((a) => a.disponivel && podeAcessar(perms, a.chave, a.chavesAlternativas)).flatMap((a) =>
    a.artigos.map((art) => ({
      href: `/painel/ajuda/${a.slug}${art.slug === "index" ? "" : `/${art.slug}`}`,
      titulo: art.titulo,
    }))
  )
}
