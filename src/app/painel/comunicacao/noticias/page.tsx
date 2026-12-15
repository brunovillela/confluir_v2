import type { Metadata } from "next"
import Link from "next/link"
import { Newspaper } from "lucide-react"

import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { listarNoticias } from "@/lib/db/noticias"
import { configDaParte } from "@/lib/db/portal-partes"
import { formatarData } from "@/lib/formato"
import { moduloDaRota, podeAcessarModulo } from "@/lib/permissoes"

import { avisoAoPublicar } from "./aviso-ao-publicar"
import { NovaNoticiaForm } from "./noticias-forms"
import { Input } from "@/components/ui/input"
import { EstadoVazio } from "@/components/estado-vazio"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

export const metadata: Metadata = { title: "Notícias — Confluir" }

/** Imagens migradas do Bubble vêm protocolo-relativas (//cdn…). */
function normalizarImagem(url: string | null): string | null {
  if (!url) return null
  return url.startsWith("//") ? `https:${url}` : url
}

export default async function NoticiasPage({
  searchParams,
}: {
  searchParams: Promise<{ busca?: string; excluido?: string }>
}) {
  const sessao = await requirePermissao("noticias")

  const { busca = "", excluido } = await searchParams
  const termo = busca.trim()
  // A parte Notícias da Área do associado decide se a notícia aparece no
  // portal e se avisa no sino; na dúvida (leitura falhou), a frase de sempre.
  const [noticias, parteNoticias] = await Promise.all([
    listarNoticias(termo),
    configDaParte("noticias").catch(() => null),
  ])
  const aviso = avisoAoPublicar(parteNoticias)
  // O link para mudar só para quem abre a Área do associado (filiacao_gestao),
  // como no Atendimento; quem só publica notícias lê a quem pedir.
  const moduloArea = moduloDaRota("/painel/filiados/area-do-associado")
  const podeMudar = !moduloArea || podeAcessarModulo(sessao.permissoes, moduloArea)

  return (
    <>
      <CabecalhoPagina titulo="Notícias">
        Notícias exibidas no painel e no portal do filiado.
      </CabecalhoPagina>

      {excluido === "1" && (
        <Alert variant="success">
          <AlertDescription>Notícia excluída.</AlertDescription>
        </Alert>
      )}

      <GrupoColapsavel
        titulo="Nova notícia"
        descricao="Publique uma notícia com manchete, texto e imagem"
      >
        <NovaNoticiaForm aviso={aviso} podeMudar={podeMudar} />
      </GrupoColapsavel>

      <form
        className="flex flex-wrap items-center gap-2"
        action="/painel/comunicacao/noticias"
      >
        <Input
          type="search"
          name="busca"
          defaultValue={termo}
          placeholder="Manchete"
          className="max-w-52 truncate w-64 max-w-full"
        />
        <Button type="submit" variant="outline" size="sm">
          Filtrar
        </Button>
      </form>

      {noticias.length === 0 ? (
        <Card>
          <CardContent>
            <EstadoVazio>
              <Newspaper className="mx-auto mb-2 size-5" />
              {termo
                ? "Nenhuma notícia encontrada com esse filtro."
                : "Nenhuma notícia publicada ainda."}
            </EstadoVazio>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {noticias.map((n) => {
            const img = normalizarImagem(n.imagem)
            return (
              <Link key={n.id} href={`/painel/comunicacao/noticias/${n.id}`} className="group">
                <Card className="transition-colors group-hover:border-primary/40">
                  <CardContent className="flex items-center gap-4">
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={img}
                        alt=""
                        className="size-16 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <div className="bg-muted text-muted-foreground flex size-16 shrink-0 items-center justify-center rounded-md">
                        <Newspaper className="size-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="group-hover:text-primary font-medium text-balance">
                        {n.manchete ?? "(sem manchete)"}
                      </p>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {formatarData(n.created_at)}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      )}
    </>
  )
}
