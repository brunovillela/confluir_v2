import { soDigitos } from "./validacao"

/**
 * Campos do cadastro como aparecem no prontuário. O portal só manda os que o
 * filiado altera sozinho; Editar cadastro (painel) manda também os de cima.
 */
const ROTULOS: Record<string, string> = {
  nome_completo: "nome",
  nome_social: "nome social",
  sexo: "sexo",
  nascimento_data: "data de nascimento",
  forma_recebimento: "forma de recebimento",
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
    const legivel = (v: unknown) => {
      const t = String(v ?? "").trim()
      // Data ISO vira dd/mm/aaaa, como a equipe lê.
      return /^\d{4}-\d{2}-\d{2}/.test(t) && campo.endsWith("_data") ? t.slice(0, 10).split("-").reverse().join("/") : t
    }
    const de = legivel(antes[campo])
    const para = legivel(depois[campo])
    const igualar = (v: string) => (SO_DIGITOS.has(campo) ? soDigitos(v) : campo.startsWith("email_") ? v.toLowerCase() : v)
    if (igualar(de) === igualar(para)) continue
    if (emailJaAnotado && campo.startsWith("email_") && para.toLowerCase() === emailJaAnotado.toLowerCase()) continue
    partes.push(`${rotulo}: ${de || "(vazio)"} → ${para || "(vazio)"}`)
  }
  return partes
}
