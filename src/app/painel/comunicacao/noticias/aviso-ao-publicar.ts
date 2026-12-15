import { formatarData } from "@/lib/formato"
import type { EstadoParte } from "@/lib/portal-partes-constantes"

/**
 * Comunicação › Notícias: o que acontece de fato ao publicar, pela parte
 * Notícias da Área do associado (Filiados › Área do associado). A frase abaixo
 * de "Publicar notícia" diz isso a quem publica — que, com a permissão de
 * Notícias, nem sempre abre a Área do associado para conferir.
 *
 * - Parte desabilitada: o aviso em massa é descartado sem gravar (decisão
 *   registrada no catálogo) e nada o reenvia quando a parte volta.
 * - "Avisar no sino quando sai notícia" desligado: a notícia aparece, sem aviso.
 *
 * A parte "portal" fica de fora: com o portal fora do ar o sino continua
 * gravando para a volta. Sem leitura (null), vale a frase de sempre — na
 * dúvida, a parte vale, como em lib/db/portal-partes.ts.
 *
 * Puro (sem banco): o formulário de cliente e os testes de unidade importam.
 */

export type TipoAvisoAoPublicar = "sai" | "desligado" | "parte_desabilitada"

export type AvisoAoPublicar = {
  tipo: TipoAvisoAoPublicar
  /** Só no caso "parte_desabilitada": a volta prevista (AAAA-MM-DD), se houver. */
  retornoPrevisto: string | null
}

/** O que importa da parte Notícias (o formato de configDaParte("noticias")). */
export type ConfigNoticiasParaAviso = {
  /** O estado que vale hoje (com a volta prevista já alcançada, "habilitada"). */
  estado: EstadoParte
  retornoPrevisto: string | null
  opcoes: { avisar_no_sino: boolean }
}

export function avisoAoPublicar(cfg: ConfigNoticiasParaAviso | null): AvisoAoPublicar {
  if (!cfg) return { tipo: "sai", retornoPrevisto: null }
  // Desabilitada vem antes: aí nem a notícia aparece, ligado ou não o aviso.
  if (cfg.estado === "desabilitada") {
    return { tipo: "parte_desabilitada", retornoPrevisto: cfg.retornoPrevisto ?? null }
  }
  if (!cfg.opcoes.avisar_no_sino) return { tipo: "desligado", retornoPrevisto: null }
  return { tipo: "sai", retornoPrevisto: null }
}

export const TEXTO_AO_PUBLICAR_SAI =
  "Ao publicar, a notícia aparece no portal do associado e vai para o sino dos filiados ativos (sem e-mail)."

/** A frase abaixo do botão "Publicar notícia". */
export function textoAoPublicar(a: AvisoAoPublicar): string {
  switch (a.tipo) {
    case "parte_desabilitada": {
      const volta = a.retornoPrevisto ? ` (volta em ${formatarData(a.retornoPrevisto)})` : ""
      return (
        `Notícias está desabilitada no portal${volta}: a notícia fica guardada, não aparece para o ` +
        "associado e ninguém é avisado no sino, nem quando a parte voltar."
      )
    }
    case "desligado":
      return "O aviso no sino está desligado: a notícia aparece no portal, mas os filiados não são avisados."
    default:
      return TEXTO_AO_PUBLICAR_SAI
  }
}

/**
 * O que vem depois da frase: nada quando o aviso sai; fora disso, o link para
 * Filiados › Área do associado a quem abre essa área ("link") e, aos outros,
 * a quem pedir ("pedir"). O formulário decide só por este retorno.
 */
export type ComplementoAoPublicar = "link" | "pedir" | null

export function complementoAoPublicar(a: AvisoAoPublicar, podeMudar: boolean): ComplementoAoPublicar {
  if (a.tipo === "sai") return null
  return podeMudar ? "link" : "pedir"
}
