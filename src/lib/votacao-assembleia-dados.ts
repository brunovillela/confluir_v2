/**
 * Leitura e validação dos campos de uma assembleia vindos de formulário.
 * Compartilhada pelo cadastro completo (rodadas/[id]/actions.ts) e pelo
 * cadastro guiado (guiado/actions.ts): as duas portas aplicam a mesma regra.
 * Módulo comum (não "use server"): só exporta funções síncronas.
 */
import { flagsDaModalidade, MODALIDADES, temUrna } from "@/lib/assembleias-constantes"

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

export function dataISO(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null
}

/** "14:30" do <input type="time"> → "14:30:00". */
export function horaISO(valor: string): string | null {
  return /^\d{2}:\d{2}$/.test(valor) ? `${valor}:00` : null
}

export type DadosAssembleiaForm = {
  nome: string
  descricao: string | null
  online: boolean
  urnas_de_votacao: boolean
  voto_em_separado: boolean
  somente_filiados: boolean
  data_inicio: string | null
  data_termino: string | null
  hora_inicio: string | null
  hora_termino: string | null
  sala_link: string | null
  sala_data: string | null
  sala_hora: string | null
}

export function lerDadosAssembleia(formData: FormData): {
  dados?: DadosAssembleiaForm
  erro?: string
} {
  const nome = texto(formData, "nome")
  if (!nome) return { erro: "Informe o nome da assembleia." }
  const modalidadeBruta = texto(formData, "modalidade")
  const modalidade = (MODALIDADES as readonly string[]).includes(
    modalidadeBruta
  )
    ? (modalidadeBruta as (typeof MODALIDADES)[number])
    : null
  if (!modalidade) return { erro: "Escolha a modalidade da assembleia." }

  // Sala da assembleia virtual: link com data e hora, ou nada.
  const salaLink = texto(formData, "sala_link") || null
  const salaData = dataISO(texto(formData, "sala_data"))
  const salaHora = horaISO(texto(formData, "sala_hora"))
  if (salaLink) {
    let url: URL | null = null
    try {
      url = new URL(salaLink)
    } catch {
      url = null
    }
    if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) {
      return { erro: "O link da sala virtual precisa ser um endereço completo, começando com https://." }
    }
    if (!salaData || !salaHora) return { erro: "Informe a data e a hora da reunião na sala virtual." }
  } else if (salaData || salaHora) {
    return { erro: "Informe o link da sala virtual, ou deixe a data e a hora em branco." }
  }

  return {
    dados: {
      nome,
      descricao: texto(formData, "descricao") || null,
      ...flagsDaModalidade(modalidade),
      // Voto em separado só existe nas urnas (16/10/2026).
      voto_em_separado: temUrna(modalidade) && texto(formData, "voto_em_separado") === "on",
      somente_filiados: texto(formData, "somente_filiados") === "on",
      data_inicio: dataISO(texto(formData, "data_inicio")),
      data_termino: dataISO(texto(formData, "data_termino")),
      hora_inicio: horaISO(texto(formData, "hora_inicio")),
      hora_termino: horaISO(texto(formData, "hora_termino")),
      sala_link: salaLink,
      sala_data: salaLink ? salaData : null,
      sala_hora: salaLink ? salaHora : null,
    },
  }
}

