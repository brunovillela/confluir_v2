/**
 * A CAT no prontuário do filiado: uma nota por CAT (filiacao_prontuario.
 * saude_cat_id, índice único), sempre igual ao estado da CAT.
 *  - CAT ligada a um filiado e não descartada → nota no prontuário dele;
 *  - trocou de filiado → a nota muda de prontuário;
 *  - desligada ou descartada como cópia → a nota sai.
 * A nota leva só o que identifica o fato (número, data do acidente,
 * empregador): quem lê o prontuário pode não ter acesso à Saúde, então
 * diagnóstico, CID, lesão e parte atingida ficam só na CAT.
 *
 * Recebe o cliente e a entidade para servir também à carga por script.
 */
import type { SupabaseClient } from "@supabase/supabase-js"

type Db = SupabaseClient

type CatParaNota = {
  id: string
  filiado_id: string | null
  numero_cat: string | null
  data_acidente: string | null
  empregador_razao_social: string | null
  descartada_em: string | null
  duplicada_de_id: string | null
  created_at: string | null
}

function dataBr(d: string | null): string | null {
  const t = String(d ?? "").slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t.split("-").reverse().join("/") : null
}

export function textoDaNotaCat(c: Pick<CatParaNota, "numero_cat" | "data_acidente" | "empregador_razao_social">): string {
  const numero = c.numero_cat?.trim() ? ` nº ${c.numero_cat.trim()}` : ""
  const quando = dataBr(c.data_acidente)
  const empregador = c.empregador_razao_social?.trim()
  return (
    `Comunicação de acidente de trabalho (CAT${numero})` +
    (quando ? `: acidente em ${quando}` : "") +
    (empregador ? `${quando ? "," : ":"} empregador ${empregador}` : "") +
    ". Os detalhes ficam em Saúde › CAT."
  )
}

/** A nota fica na data do acidente (meio-dia de Brasília), para cair no lugar certo da linha do tempo. */
function dataDaNota(c: CatParaNota): string {
  const d = String(c.data_acidente ?? "").slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return `${d}T12:00:00-03:00`
  return c.created_at ?? new Date().toISOString()
}

export async function sincronizarCatsNoProntuario(
  db: Db,
  emp: string,
  catIds: string[],
  usuarioId: string | null
): Promise<{ criadas: number; movidas: number; removidas: number }> {
  const r = { criadas: 0, movidas: 0, removidas: 0 }
  const ids = [...new Set(catIds.filter(Boolean))]
  for (let de = 0; de < ids.length; de += 200) {
    const bloco = ids.slice(de, de + 200)
    const [{ data: cats, error: e1 }, { data: notas, error: e2 }] = await Promise.all([
      db
        .from("saude_cat")
        .select("id, filiado_id, numero_cat, data_acidente, empregador_razao_social, descartada_em, duplicada_de_id, created_at")
        .eq("emp_proprietaria_id", emp)
        .in("id", bloco),
      db.from("filiacao_prontuario").select("id, saude_cat_id, filiacao_id").eq("emp_proprietaria_id", emp).in("saude_cat_id", bloco),
    ])
    if (e1 || e2) {
      console.error("sincronizarCatsNoProntuario:", (e1 ?? e2)?.message)
      continue
    }
    const notaDa = new Map((notas ?? []).map((n) => [String(n.saude_cat_id), n]))
    const novas: Record<string, unknown>[] = []
    const remover: string[] = []
    const agora = new Date().toISOString()
    for (const c of (cats ?? []) as CatParaNota[]) {
      const nota = notaDa.get(c.id)
      const deve = Boolean(c.filiado_id) && !c.descartada_em && !c.duplicada_de_id
      if (!deve) {
        if (nota) remover.push(String(nota.id))
        continue
      }
      if (nota && nota.filiacao_id === c.filiado_id) continue
      if (nota) {
        // Ligada a outra pessoa: a nota sai do prontuário antigo e vai para o novo.
        const { error } = await db
          .from("filiacao_prontuario")
          .update({ filiacao_id: c.filiado_id, descricao: textoDaNotaCat(c), modified_at: agora })
          .eq("id", nota.id)
          .eq("emp_proprietaria_id", emp)
        if (error) console.error("sincronizarCatsNoProntuario (mover):", error.message)
        else r.movidas++
        continue
      }
      novas.push({
        filiacao_id: c.filiado_id,
        saude_cat_id: c.id,
        data: dataDaNota(c),
        tipo: "CAT",
        descricao: textoDaNotaCat(c),
        diretor_funcionario_id: usuarioId,
        emp_proprietaria_id: emp,
        origem: "sistema",
        created_at: agora,
        modified_at: agora,
      })
    }
    if (remover.length) {
      const { error } = await db.from("filiacao_prontuario").delete().in("id", remover).eq("emp_proprietaria_id", emp)
      if (error) console.error("sincronizarCatsNoProntuario (remover):", error.message)
      else r.removidas += remover.length
    }
    if (novas.length) {
      const { error } = await db.from("filiacao_prontuario").insert(novas)
      if (error) console.error("sincronizarCatsNoProntuario (criar):", error.message)
      else r.criadas += novas.length
    }
  }
  return r
}
