import { soDigitos } from "./validacao"

/** Campos que o filiado altera sozinho, como aparecem no prontuário. */
const ROTULOS: Record<string, string> = {
  email_pessoal: "e-mail pessoal",
  email_corporativo: "e-mail corporativo",
  telefone_1: "telefone 1",
  telefone_1_whatsapp: "WhatsApp no telefone 1",
  telefone_2: "telefone 2",
  telefone_2_whatsapp: "WhatsApp no telefone 2",
  endereco_cep: "CEP",
  endereco_logradouro: "logradouro",
  endereco_numero: "número",
  endereco_complemento: "complemento",
  endereco_bairro: "bairro",
  endereco_cidade: "cidade",
  endereco_estado: "UF",
}

const SO_DIGITOS = new Set(["telefone_1", "telefone_2", "endereco_cep"])

/**
 * "campo: de → para" só do que mudou de fato: telefone e CEP comparam os
 * dígitos (o cadastro antigo guarda a máscara) e o e-mail ignora maiúsculas. O
 * e-mail de acesso trocado fica de fora: ele tem a própria anotação.
 */
export function descreverMudancas(
  antes: Record<string, unknown>,
  depois: Record<string, unknown>,
  emailJaAnotado: string | null = null
): string[] {
  const partes: string[] = []
  for (const [campo, rotulo] of Object.entries(ROTULOS)) {
    if (!(campo in depois)) continue
    if (campo.endsWith("_whatsapp")) {
      if (Boolean(antes[campo]) !== Boolean(depois[campo])) partes.push(`${rotulo}: ${depois[campo] ? "sim" : "não"}`)
      continue
    }
    const de = String(antes[campo] ?? "").trim()
    const para = String(depois[campo] ?? "").trim()
    const igualar = (v: string) => (SO_DIGITOS.has(campo) ? soDigitos(v) : campo.startsWith("email_") ? v.toLowerCase() : v)
    if (igualar(de) === igualar(para)) continue
    if (emailJaAnotado && campo.startsWith("email_") && para.toLowerCase() === emailJaAnotado.toLowerCase()) continue
    partes.push(`${rotulo}: ${de || "(vazio)"} → ${para || "(vazio)"}`)
  }
  return partes
}
