/**
 * Permissão específica que uma ordem exige de quem a aprova, além da alçada
 * (regra pura, sem banco: usada na aprovação, na tela de Avaliações, na caixa
 * de entrada e nos avisos aos aprovadores).
 *
 * - custeio institucional → "Custeio institucional — autorizar";
 * - contrato (tipo Contrato, com contrato e sem compra) → "Contratos —
 *   autorizar", salvo contrato de apoio institucional.
 */
export type ExigenciaOrdem = { chave: string; rotulo: string; origem: string }

export function exigenciaDaOrdem(o: Record<string, unknown>, contratosDeApoio: Set<string>): ExigenciaOrdem | null {
  if (o.custeio_id) {
    return { chave: "custeio_institucional_autorizacao", rotulo: "Custeio institucional — autorizar", origem: "custeio" }
  }
  if (o.contrato_id && o.tipo === "Contrato" && !o.processo_compra_id) {
    if (contratosDeApoio.has(String(o.contrato_id))) return null
    return { chave: "aquisicoes_contratos_autorizacao", rotulo: "Contratos — autorizar", origem: "contrato" }
  }
  return null
}

/** Quem tem estas permissões (efetivas) pode aprovar a ordem — alçada à parte. */
export function temExigenciaDaOrdem(
  permissoes: Record<string, unknown>,
  o: Record<string, unknown>,
  contratosDeApoio: Set<string>
): boolean {
  const e = exigenciaDaOrdem(o, contratosDeApoio)
  return !e || permissoes[e.chave] === true
}
