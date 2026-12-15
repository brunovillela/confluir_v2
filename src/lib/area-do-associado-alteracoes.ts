import { CHAVES_PARTES, definicaoDaParte, type ChaveParte } from "@/lib/portal-partes-constantes"

/**
 * Ponte entre os cartões de Filiados › Área do associado (formulario-parte.tsx)
 * e o que tira a pessoa da página: os links (guarda-alteracoes.tsx) e o "Ver
 * como o associado" (conferir-como-associado.tsx). Molde de
 * src/lib/oficio-alteracoes.ts.
 *
 * POR QUÊ: o beforeunload de cada cartão só pergunta ao fechar ou recarregar.
 * A navegação do Next (links, menu lateral) e o redirecionamento do "Ver como
 * o associado" não o disparam, e a mudança por salvar sumia sem pergunta.
 *
 * Só client (estado de módulo); sem `window` aqui, para as regras rodarem nos
 * testes de unidade.
 */

const alteradas = new Set<ChaveParte>()

/** O cartão diz se tem mudança por salvar (a mesma condição da marca "Alterações não salvas"). */
export function marcarParteAlterada(chave: ChaveParte, alterada: boolean): void {
  if (alterada) alteradas.add(chave)
  else alteradas.delete(chave)
}

/** Os títulos das partes com mudança por salvar, na ordem do catálogo (a da página). */
export function partesAlteradas(): string[] {
  return CHAVES_PARTES.filter((c) => alteradas.has(c)).map((c) => definicaoDaParte(c).titulo)
}

/** "A", "A e B", "A, B e C". */
export function juntarTitulos(lista: readonly string[]): string {
  if (lista.length <= 1) return lista[0] ?? ""
  return `${lista.slice(0, -1).join(", ")} e ${lista[lista.length - 1]}`
}

/**
 * O link tira a pessoa desta página? As mesmas exclusões da barra de
 * progresso (components/layout/progresso-navegacao.tsx): âncora (#…),
 * mailto:, tel:, outra origem (o próprio navegador pergunta, pelo
 * beforeunload) e o mesmo caminho com a mesma consulta (âncora da própria
 * página) não saem. `atual` é o endereço completo da página aberta.
 */
export function saiDaPagina(href: string, atual: string): boolean {
  if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return false
  let aqui: URL
  let destino: URL
  try {
    aqui = new URL(atual)
    destino = new URL(href, aqui)
  } catch {
    return false
  }
  if (destino.origin !== aqui.origin) return false
  return destino.pathname !== aqui.pathname || destino.search !== aqui.search
}
