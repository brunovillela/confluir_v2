import Link from "next/link"
import { Inbox } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { resumoDoPedido, type DadosEmprego, type PedidoPortal } from "@/lib/db/filiacao-pedidos-portal"
import { formatarData, formatarDataHora } from "@/lib/formato"

import { concluirPedidoAction, iniciarDesfiliacaoPedidoAction } from "./pedidos-portal-actions"

/**
 * Pedidos que o filiado fez pelo portal (revisão da Filiação, itens 32 e 34):
 * os pendentes com as ações, e os últimos tratados para contexto. Também usado
 * na lista Filiados › Pedidos do portal (`origem="lista"`).
 */
export function PedidosPortal({
  pedidos,
  nomesEmpresas,
  podeEditar,
  origem = "ficha",
}: {
  pedidos: PedidoPortal[]
  nomesEmpresas: Map<string, string>
  podeEditar: boolean
  origem?: "ficha" | "lista"
}) {
  const pendentes = pedidos.filter((p) => p.situacao === "pendente")
  const tratados = origem === "ficha" ? pedidos.filter((p) => p.situacao !== "pendente").slice(0, 3) : []
  if (pendentes.length === 0 && tratados.length === 0) return null
  return (
    <Card id={origem === "ficha" ? "pedidos-portal" : undefined} className={pendentes.length ? "border-warning/50 mb-4" : "mb-4"}>
      {origem === "ficha" && (
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Inbox className="size-4" />
            Pedidos pelo portal
          </CardTitle>
          <CardDescription>
            O que o filiado pediu pelo portal e só a equipe faz. A conversa segue no atendimento, quando houver.
          </CardDescription>
        </CardHeader>
      )}
      <CardContent className={origem === "ficha" ? "grid gap-3" : "grid gap-3 pt-6"}>
        {pendentes.map((p) => (
          <ItemPedido key={p.id} pedido={p} nomesEmpresas={nomesEmpresas} podeEditar={podeEditar} origem={origem} />
        ))}
        {tratados.map((p) => (
          <p key={p.id} className="text-muted-foreground text-xs">
            {formatarData(p.criadoEm)} · {resumoDoPedido(p.tipo, p.dados, empresaDo(p, nomesEmpresas))} —{" "}
            {p.situacao === "aplicado" ? "tratado" : "arquivado"}
            {p.resolvidoEm ? ` em ${formatarData(p.resolvidoEm)}` : ""}
            {p.resolucao ? `: ${p.resolucao}` : ""}
          </p>
        ))}
      </CardContent>
    </Card>
  )
}

function empresaDo(p: PedidoPortal, nomes: Map<string, string>): string | null {
  const id = (p.dados as Partial<DadosEmprego>).empresaId
  return id ? (nomes.get(id) ?? null) : null
}

function ItemPedido({
  pedido: p,
  nomesEmpresas,
  podeEditar,
  origem,
}: {
  pedido: PedidoPortal
  nomesEmpresas: Map<string, string>
  podeEditar: boolean
  origem: "ficha" | "lista"
}) {
  const ocultos = (
    <>
      <input type="hidden" name="pedido_id" value={p.id} />
      <input type="hidden" name="filiado_id" value={p.filiacaoId} />
      <input type="hidden" name="origem" value={origem} />
    </>
  )
  const d = p.dados as Partial<DadosEmprego>
  const novoVinculo =
    p.tipo === "emprego"
      ? `/painel/filiados/${p.filiacaoId}/vinculos/novo?${new URLSearchParams(
          Object.entries({
            fonte: d.empresaId ?? "",
            matricula: d.matricula ?? "",
            cargo: d.cargo ?? "",
            lotacao: d.lotacao ?? "",
            admissao: d.admissao ?? "",
          }).filter(([, v]) => v)
        )}`
      : null
  return (
    <div className="grid gap-2 rounded-md border p-3">
      <p className="text-sm">
        {origem === "lista" && (
          <>
            <Link href={`/painel/filiados/${p.filiacaoId}#pedidos-portal`} className="font-medium underline">
              {p.nome ?? "(sem nome)"}
            </Link>{" "}
            ·{" "}
          </>
        )}
        <strong>{p.tipo === "desfiliacao" ? "Pedido de desfiliação" : "Mudança de emprego"}</strong>{" "}
        <span className="text-muted-foreground">em {formatarDataHora(p.criadoEm)}</span>
      </p>
      <p className="text-sm">{resumoDoPedido(p.tipo, p.dados, empresaDo(p, nomesEmpresas))}</p>
      {p.atendimentoId && (
        <p className="text-xs">
          <Link href={`/painel/filiados/atendimentos/${p.atendimentoId}`} className="underline">
            Abrir o atendimento
          </Link>
        </p>
      )}
      {podeEditar && (
        <div className="flex flex-wrap items-end gap-2">
          {p.tipo === "desfiliacao" ? (
            <form action={iniciarDesfiliacaoPedidoAction}>
              {ocultos}
              <Button type="submit" size="sm">
                Iniciar a desfiliação
              </Button>
            </form>
          ) : (
            novoVinculo && (
              <Button asChild size="sm" variant="outline">
                <Link href={novoVinculo}>Abrir o novo vínculo com estes dados</Link>
              </Button>
            )
          )}
          <form action={concluirPedidoAction} className="flex flex-wrap items-end gap-2">
            {ocultos}
            <Input name="resolucao" placeholder="Anotação (opcional)" className="h-8 w-56" maxLength={500} />
            {p.tipo === "emprego" && (
              <Button type="submit" name="situacao" value="aplicado" size="sm" variant="outline">
                Marcar como tratado
              </Button>
            )}
            <Button type="submit" name="situacao" value="arquivado" size="sm" variant="ghost">
              {p.tipo === "desfiliacao" ? "Arquivar (desistiu ou não se aplica)" : "Arquivar"}
            </Button>
          </form>
        </div>
      )}
    </div>
  )
}
