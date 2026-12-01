/**
 * Cadastro "vivo": não excluído (inclui o que foi unido a outro numa
 * mesclagem) e não anonimizado. Toda contagem de filiados — o "Ativos" do
 * painel, a Saúde dos cadastros, o Acompanhamento e as bases de votação e
 * cobrança — passa por aqui, para darem o mesmo número (revisão da Filiação,
 * item 17).
 */
type ComFiltros = {
  not(coluna: string, operador: string, valor: unknown): ComFiltros
  is(coluna: string, valor: null): ComFiltros
}

export function soCadastrosVivos<Q>(consulta: Q): Q {
  return (consulta as unknown as ComFiltros)
    .not("filiacao_excluida", "is", true)
    .is("anonimizada_em", null) as unknown as Q
}
