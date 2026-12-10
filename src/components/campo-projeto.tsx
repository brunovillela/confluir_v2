import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"

/**
 * "Projeto (se houver)": o pedido (diária, viagem) do projeto entra no gasto
 * dele. Sem projetos em andamento, não aparece.
 */
export function CampoProjeto({ projetos, className }: { projetos: { id: string; titulo: string }[]; className?: string }) {
  if (projetos.length === 0) return null
  return (
    <div className={`grid gap-1.5 ${className ?? ""}`}>
      <Label htmlFor="projeto_id">Projeto (se houver)</Label>
      <SelectNativo id="projeto_id" name="projeto_id" defaultValue="">
        <option value="">Nenhum</option>
        {projetos.map((p) => (
          <option key={p.id} value={p.id}>
            {p.titulo}
          </option>
        ))}
      </SelectNativo>
    </div>
  )
}
