import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  ROTULO_CATEGORIA,
  SEM_ATENDENTE,
  ROTULO_SEM_ATENDENTE,
  resolverPeriodo,
  type CategoriaAtendimento,
  type ChavePeriodo,
} from "@/lib/atendimentos-relatorio"

import { CampoPeriodo } from "./campo-periodo"

export const SELECT =
  "border-input bg-background text-foreground h-9 max-w-56 truncate rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

export const BASE = "/painel/filiados/atendimentos"

export type FiltrosAtendimento = {
  aba: "registrados" | "atendentes"
  periodo: ChavePeriodo
  de: string
  ate: string
  /** Só o que veio na URL (para manter "Outro período" ao navegar). */
  deUrl: string
  ateUrl: string
  atendente: string
  categoria: CategoriaAtendimento | ""
  busca: string
  ordem: string
  dir: "asc" | "desc"
}

export function lerFiltros(
  aba: FiltrosAtendimento["aba"],
  p: Record<string, string | undefined>,
  hoje: string,
  primeiroDia: string | null
): FiltrosAtendimento {
  const periodo = resolverPeriodo(p, hoje, primeiroDia)
  const categoria = p.categoria === "atendimento" || p.categoria === "autoatendimento" ? p.categoria : ""
  return {
    aba,
    periodo: periodo.chave,
    de: periodo.de,
    ate: periodo.ate,
    deUrl: p.de ?? "",
    ateUrl: p.ate ?? "",
    atendente: p.atendente ?? "",
    categoria,
    busca: (p.busca ?? "").trim(),
    ordem: p.ordem ?? "",
    dir: p.dir === "asc" ? "asc" : "desc",
  }
}

/** URL da tela com os filtros atuais e as mudanças (página volta à 1). */
export function urlAtendimentos(f: FiltrosAtendimento, mudancas: Partial<FiltrosAtendimento> = {}): string {
  const m = { ...f, ...mudancas }
  const q = new URLSearchParams()
  q.set("aba", m.aba)
  if (m.periodo !== "12s") q.set("periodo", m.periodo)
  if (m.periodo === "outro") {
    if (m.deUrl) q.set("de", m.deUrl)
    if (m.ateUrl) q.set("ate", m.ateUrl)
  }
  if (m.atendente) q.set("atendente", m.atendente)
  if (m.categoria) q.set("categoria", m.categoria)
  if (m.busca) q.set("busca", m.busca)
  if (m.ordem) q.set("ordem", m.ordem)
  if (m.ordem && m.dir !== "desc") q.set("dir", m.dir)
  return `${BASE}?${q.toString()}`
}

/** Período, atendente, tipo e (na lista) busca — GET na própria tela. */
export function FormFiltros({
  f,
  atendentes,
  comBusca,
}: {
  f: FiltrosAtendimento
  atendentes: { chave: string; nome: string }[]
  comBusca: boolean
}) {
  return (
    <form method="GET" action={BASE} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="aba" value={f.aba} />
      {f.ordem && <input type="hidden" name="ordem" value={f.ordem} />}
      {f.ordem && <input type="hidden" name="dir" value={f.dir} />}
      <CampoPeriodo periodo={f.periodo} de={f.periodo === "outro" ? f.de : ""} ate={f.periodo === "outro" ? f.ate : ""} classeSelect={SELECT} />
      {comBusca && (
        <label className="grid gap-1 text-xs">
          Atendente
          <select name="atendente" defaultValue={f.atendente} className={SELECT}>
            <option value="">Todos</option>
            {atendentes.map((a) => (
              <option key={a.chave} value={a.chave}>
                {a.nome}
              </option>
            ))}
            <option value={SEM_ATENDENTE}>{ROTULO_SEM_ATENDENTE}</option>
          </select>
        </label>
      )}
      <label className="grid gap-1 text-xs">
        Tipo
        <select name="categoria" defaultValue={f.categoria} className={SELECT}>
          <option value="">Todos</option>
          {(Object.keys(ROTULO_CATEGORIA) as CategoriaAtendimento[]).map((c) => (
            <option key={c} value={c}>
              {ROTULO_CATEGORIA[c]}
            </option>
          ))}
        </select>
      </label>
      {comBusca && (
        <label className="grid gap-1 text-xs">
          Buscar
          <Input name="busca" defaultValue={f.busca} placeholder="Filiado ou texto" className="h-9 w-56" />
        </label>
      )}
      <Button type="submit" variant="outline" size="lg">
        Filtrar
      </Button>
    </form>
  )
}
