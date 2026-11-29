import { requirePermissao } from "@/lib/auth"
import { obterEvento } from "@/lib/db/eventos"
import { certificadosDoEvento } from "@/lib/db/eventos-certificados"
import { registrarExportacao } from "@/lib/exportacoes"
import { pdfCertificadosEvento } from "@/lib/pdf/certificado-evento"
import { origemAtual } from "@/lib/tenant-url"

export const runtime = "nodejs"
// Um certificado por página, com QR: evento grande leva dezenas de segundos.
export const maxDuration = 120

/** Os certificados válidos do evento num PDF só (`?certificado=<id>` baixa um). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("eventos_gestao")
  const { id } = await params
  const evento = await obterEvento(id)
  if (!evento) return new Response("Não encontrado", { status: 404 })
  const um = new URL(request.url).searchParams.get("certificado")
  const todos = await certificadosDoEvento(id)
  const lista = um ? todos.filter((c) => c.id === um) : todos
  if (lista.length === 0) {
    return new Response("Nenhum certificado emitido.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } })
  }
  await registrarExportacao(request, {
    usuarioId: sessao.usuario.id,
    recurso: "eventos_certificados",
    formato: "pdf",
    quantidade: lista.length,
    filtros: { evento: evento.titulo ?? id, ...(um ? { certificado: lista[0].codigo } : {}) },
  })
  const pdf = await pdfCertificadosEvento(evento, lista, await origemAtual())
  const nome = um ? `certificado-${lista[0].codigo}` : `certificados-${evento.slug || id.slice(0, 8)}`
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${nome}.pdf"`,
      "cache-control": "no-store",
    },
  })
}
