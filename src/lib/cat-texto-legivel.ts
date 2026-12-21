/**
 * O texto extraído de um PDF de CAT dá para ler, ou é preciso ler pela imagem?
 *
 * Alguns PDFs saem do PDFCreator (Ghostscript) com a codificação das fontes
 * trocada: o texto existe, mas vem embaralhado (`!"#$%&$%'!"()%*+,-)…` no
 * lugar de "CAT – Comunicação de Acidente…"). Medido em 21/12/2026: 10 das 133
 * CATs em PDF de produção. Mandar esse texto para a IA faz o modelo "decifrar"
 * e inventar nome, CPF, CNPJ e datas. Pela imagem, a mesma CAT sai certa.
 *
 * Por isso não basta ter texto: ele precisa trazer palavras do formulário.
 * Os dois modelos (eSocial e INSS antigo) trazem várias destas.
 */
const PALAVRAS_DO_FORMULARIO = [
  "acidente",
  "acidentado",
  "empregador",
  "emitente",
  "previdencia",
  "atendimento",
  "diagnostico",
  "lesao",
  "cnpj",
  "nascimento",
  "municipio",
  "medico",
]

/** Mínimo de palavras diferentes do formulário para confiar no texto. */
const MINIMO = 3

function semAcento(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

export function textoDeCatLegivel(texto: string): boolean {
  const t = semAcento(texto)
  let achadas = 0
  for (const p of PALAVRAS_DO_FORMULARIO) {
    if (new RegExp(`\\b${p}\\b`).test(t) && ++achadas >= MINIMO) return true
  }
  return false
}
