import "server-only"

import type { MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * GRAVAR AS MARCAÇÕES SEM PERDER O QUE OUTRO GRAVOU (04/12/2026, trava
 * otimista). Antes, cada tela lia as marcações, mudava e gravava por cima: um
 * ajuste do gestor feito durante um "Aplicar AFD" (ou a leitura do espelho pela
 * IA, que leva um minuto) sumia.
 *
 * Agora cada mudança é uma função do estado atual (`transformar`). Lê as
 * marcações e a versão, aplica, e só grava se a versão ainda é a mesma (o
 * gatilho do banco soma 1 a cada mudança das marcações). Se mudou no meio,
 * relê e aplica de novo sobre o que o outro gravou.
 */

const TENTATIVAS = 3

export const AVISO_MARCACOES_CONCORRENTES =
  "As marcações mudaram enquanto isto era gravado (outra pessoa ou o AFD). Nada foi gravado: abra o registro de novo e confira."

export async function atualizarMarcacoes(
  registroId: string,
  /** O novo estado a partir do atual. Devolver o próprio `atual` = nada a gravar. */
  transformar: (atual: MarcacoesEspelho | null) => MarcacoesEspelho | null,
  /** Outras colunas gravadas junto (horas, data da leitura…). */
  extras: Record<string, unknown> = {}
): Promise<{ erro?: string; novo?: MarcacoesEspelho | null; semMudanca?: boolean }> {
  const admin = await createAdminClient()
  for (let i = 0; i < TENTATIVAS; i++) {
    const { data: reg, error: eLer } = await admin
      .from("pessoal_registro_ponto")
      .select("marcacoes, marcacoes_versao")
      .eq("id", registroId)
      .maybeSingle()
    if (eLer) return { erro: mensagemErro(eLer) }
    if (!reg) return { erro: "Registro não encontrado." }
    const atual = (reg.marcacoes ?? null) as MarcacoesEspelho | null
    const novo = transformar(atual)
    if (novo === atual && !Object.keys(extras).length) return { novo, semMudanca: true }
    const { data, error } = await admin
      .from("pessoal_registro_ponto")
      .update({ ...extras, marcacoes: novo })
      .eq("id", registroId)
      .eq("marcacoes_versao", Number(reg.marcacoes_versao ?? 0))
      .select("id")
    if (error) return { erro: mensagemErro(error) }
    // Zero linhas sem erro: outro gravou no meio. Relê e tenta de novo.
    if (data?.length) return { novo, semMudanca: novo === atual }
  }
  return { erro: AVISO_MARCACOES_CONCORRENTES }
}
