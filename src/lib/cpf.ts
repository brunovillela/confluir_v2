/** Remove tudo que não for dígito. CPF é armazenado sem máscara (11 dígitos). */
export function limparCpf(valor: string): string {
  return valor.replace(/\D/g, "")
}

/** 12345678901 → 123.456.789-01 */
export function formatarCpf(cpf: string): string {
  const limpo = limparCpf(cpf)
  if (limpo.length !== 11) return cpf
  return limpo.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
}

/** Aplica a máscara progressivamente enquanto o usuário digita. */
export function mascararCpfParcial(valor: string): string {
  const limpo = limparCpf(valor).slice(0, 11)
  return limpo
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2")
}

/** Validação completa com dígitos verificadores. */
/** CPF para conferência em tela, sem expor o número inteiro: ***.456.789-** (LGPD). */
export function cpfOculto(valor: string): string {
  const d = limparCpf(valor)
  if (d.length !== 11) return "***"
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`
}

export function validarCpf(cpf: string): boolean {
  const limpo = limparCpf(cpf)
  if (limpo.length !== 11) return false
  if (/^(\d)\1{10}$/.test(limpo)) return false

  const calcularDigito = (base: string, pesoInicial: number) => {
    const soma = base
      .split("")
      .reduce((acc, d, i) => acc + Number(d) * (pesoInicial - i), 0)
    const resto = (soma * 10) % 11
    return resto === 10 ? 0 : resto
  }

  const digito1 = calcularDigito(limpo.slice(0, 9), 10)
  const digito2 = calcularDigito(limpo.slice(0, 10), 11)

  return digito1 === Number(limpo[9]) && digito2 === Number(limpo[10])
}

/**
 * CPF que pode identificar uma PESSOA: 11 dígitos com verificadores certos.
 * Devolve só os dígitos, ou null para "0", "000.000.000-00", máscara vazia e
 * afins.
 *
 * Use sempre que um CPF lido de um cadastro servir para BUSCAR outros registros
 * da "mesma pessoa". Em 16/09/2026 havia 507 cadastros com CPF "0": agrupar
 * pelo texto do campo juntava as filiações, vínculos e contribuições de todos
 * num único perfil.
 */
export function cpfConfiavel(valor: string | null | undefined): string | null {
  const limpo = limparCpf(valor ?? "")
  return validarCpf(limpo) ? limpo : null
}

/**
 * As grafias em que um CPF confiável aparece gravado — só dígitos e com
 * máscara (o legado tem os dois). Para `.in("cpf", grafiasDoCpf(cpf))`.
 */
export function grafiasDoCpf(cpf: string): string[] {
  return [...new Set([cpf, formatarCpf(cpf)])]
}

/** CNPJ (14 dígitos) com dígitos verificadores certos. */
export function validarCnpj(cnpj: string): boolean {
  const limpo = limparCpf(cnpj)
  if (limpo.length !== 14) return false
  if (/^(\d)\1{13}$/.test(limpo)) return false

  const digito = (base: string) => {
    const pesos = base.length === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const soma = base
      .split("")
      .reduce((acc, d, i) => acc + Number(d) * pesos[i], 0)
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }

  return (
    digito(limpo.slice(0, 12)) === Number(limpo[12]) &&
    digito(limpo.slice(0, 13)) === Number(limpo[13])
  )
}

/**
 * CPF/CNPJ do titular de uma conta bancária, como vem do formulário: vazio →
 * null; senão os dígitos, conferidos (11 = CPF, 14 = CNPJ). Seguro para o client.
 */
export function lerDocumentoTitular(valor: string | null | undefined): { documento: string | null; erro?: string } {
  const limpo = limparCpf(valor ?? "")
  if (!limpo) return { documento: null }
  if (limpo.length === 11 ? validarCpf(limpo) : limpo.length === 14 ? validarCnpj(limpo) : false) {
    return { documento: limpo }
  }
  return { documento: null, erro: "CPF/CNPJ do titular da conta inválido." }
}

/**
 * Mesmo titular para fins de conta bancária: documentos iguais ou, em CNPJ,
 * a mesma RAIZ (8 primeiros dígitos) — matriz e filial são a mesma pessoa
 * jurídica. Recebe só dígitos. Seguro para o client.
 */
export function mesmoTitular(a: string, b: string): boolean {
  if (a === b) return true
  return a.length === 14 && b.length === 14 && a.slice(0, 8) === b.slice(0, 8)
}

/**
 * NIT/PIS/PASEP (11 dígitos): pesos 3,2,9,8,7,6,5,4,3,2 nos dez primeiros;
 * dígito = 11 − (soma mod 11), e vira 0 quando dá 10 ou 11.
 */
export function validarNitPis(valor: string): boolean {
  const d = valor.replace(/\D/g, "")
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const pesos = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const soma = pesos.reduce((s, p, i) => s + p * Number(d[i]), 0)
  const resto = 11 - (soma % 11)
  return (resto >= 10 ? 0 : resto) === Number(d[10])
}

/** 000.00000.00-0 */
export function formatarNitPis(valor: string): string {
  const d = valor.replace(/\D/g, "")
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 8)}.${d.slice(8, 10)}-${d[10]}` : valor
}
