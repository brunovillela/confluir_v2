import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Trash2 } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { alcanceDe, listarFontes, opcoesDaBase, type FonteDaBase } from "@/lib/db/documentos-base"
import { controleAtivo } from "@/lib/db/documentos-controlados"
import { ROTULO_FONTE } from "@/lib/documentos-base"

import { retirarFonteAction } from "./actions"
import { EnviarForm, IncluirForm } from "./base-forms"

export const metadata: Metadata = { title: "Base de informações — Confluir" }

const DOCUMENTOS = "/painel/ferramentas/documentos"

/** O que o assistente de redação consulta, escolhido pela gestão. */
export default async function BasePage() {
  const sessao = await requirePermissao("ferramentas_documentos_gestao")
  if (!(await controleAtivo())) notFound()
  const alcance = alcanceDe(sessao.permissoes)
  const [fontes, opcoes] = await Promise.all([listarFontes(alcance), opcoesDaBase(alcance)])
  const pendentes = fontes.filter((f) => f.impedimento).length

  const destino = (f: FonteDaBase) => {
    if (f.documentoId) return `${DOCUMENTOS}/${f.documentoId}`
    return f.acordoId && alcance.acordos ? `/painel/representacao/acordos/${f.acordoId}` : null
  }
  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
          <Link href={DOCUMENTOS}>
            <ArrowLeft />
            Documentos
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Base de informações</h1>
        <p className="text-muted-foreground mt-1 max-w-prose text-sm">
          O que a IA consulta ao sugerir textos para os documentos controlados. Os documentos controlados em vigor já são consultados e não precisam
          entrar aqui; os de acesso restrito ficam de fora. Acordos e deliberações só são consultados para quem tem acesso a essas áreas.
        </p>
      </div>

      <Card>
        <CardContent>
          <h2 className="font-semibold">
            Na Base{fontes.length > 0 && <span className="text-muted-foreground font-normal"> · {fontes.length}</span>}
          </h2>
          {pendentes > 0 && (
            <p className="text-warning-fg mt-1 text-sm">
              {pendentes === 1 ? "1 item ainda não pode ser usado" : `${pendentes} itens ainda não podem ser usados`}. O motivo aparece em cada um.
            </p>
          )}
          {fontes.length === 0 ? (
            <p className="text-muted-foreground mt-2 text-sm">Nada incluído ainda. Comece pelo estatuto.</p>
          ) : (
            <ul className="divide-border mt-2 divide-y">
              {fontes.map((f) => {
                const href = destino(f)
                return (
                  <li key={f.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {href ? (
                          <Link href={href} className="hover:underline">
                            {f.nome}
                          </Link>
                        ) : (
                          f.nome
                        )}
                        <Badge variant="outline">{ROTULO_FONTE[f.tipo]}</Badge>
                        {f.impedimento ? <Badge variant="warning">Fora de uso</Badge> : <Badge variant="success">Em uso</Badge>}
                      </p>
                      {f.detalhe && <p className="text-muted-foreground mt-0.5">{f.detalhe}</p>}
                      {f.impedimento && <p className="text-warning-fg mt-0.5">{f.impedimento}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {f.versaoId && (
                        <Button size="sm" variant="outline" asChild>
                          <Link href={`${DOCUMENTOS}/base/${f.versaoId}`}>{f.impedimento ? "Ler e conferir" : "Ver o texto"}</Link>
                        </Button>
                      )}
                      <AcaoDocumento
                        acao={retirarFonteAction}
                        campos={{ id: f.id }}
                        rotulo="Retirar"
                        icone={<Trash2 />}
                        variante="ghost"
                        pergunta={{
                          titulo: "Retirar da Base?",
                          descricao: "A IA deixa de consultar este item. O original continua onde está, e as referências já salvas nos documentos ficam.",
                          confirmar: "Retirar",
                        }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <IncluirForm {...opcoes} />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <EnviarForm />
        </CardContent>
      </Card>
    </>
  )
}
