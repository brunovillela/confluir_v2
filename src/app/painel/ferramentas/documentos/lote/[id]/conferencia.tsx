"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { CheckCircle2, FileText, Loader2, Save, X } from "lucide-react"

import { EstadoVazio } from "@/components/estado-vazio"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import type { DadosDoItem, ItemDoLote } from "@/lib/db/documentos-lote"
import { rotuloTipo } from "@/lib/documentos-constantes"
import { documentoParecido } from "@/lib/documentos-guarda"
import { mensagemErro } from "@/lib/erro-amigavel"

import { incluirItemAction, retirarItemAction } from "../actions"

type Opcao = { id: string; nome: string }
type Campos = { destinoId: string; titulo: string; categoriaIds: string[]; inicio: string; termino: string; semVigencia: boolean; conferido: boolean }

const LEITURAS_JUNTAS = 3

function camposDe(i: ItemDoLote): Campos {
  const s = i.sugestao
  return {
    destinoId: "",
    titulo: s?.titulo ?? "",
    categoriaIds: s?.categoriaIds ?? [],
    inicio: s?.inicio ?? "",
    termino: s?.termino ?? "",
    semVigencia: s?.semVigencia ?? false,
    conferido: false,
  }
}

export function Conferencia({
  loteId,
  itens: iniciais,
  categorias,
  destinos,
  controle,
}: {
  loteId: string
  itens: ItemDoLote[]
  categorias: Opcao[]
  destinos: Opcao[]
  controle: boolean
}) {
  const [itens, setItens] = useState(iniciais)
  const [campos, setCampos] = useState<Record<string, Campos>>(() => Object.fromEntries(iniciais.map((i) => [i.id, camposDe(i)])))
  const [erros, setErros] = useState<Record<string, string>>({})
  const [ocupados, setOcupados] = useState<string[]>([])
  const comecou = useRef(false)

  const trocar = (item: ItemDoLote) => setItens((l) => l.map((i) => (i.id === item.id ? item : i)))
  const mudar = (id: string, c: Partial<Campos>) => setCampos((t) => ({ ...t, [id]: { ...t[id], ...c } }))
  const comErro = (id: string, erro: string | null) =>
    setErros((e) => ({ ...Object.fromEntries(Object.entries(e).filter(([k]) => k !== id)), ...(erro ? { [id]: erro } : {}) }))

  // Lê o que falta, alguns por vez. Sair da página não perde o que já foi lido.
  useEffect(() => {
    if (comecou.current) return
    comecou.current = true
    const fila = iniciais.filter((i) => i.situacao === "esperando" || i.situacao === "lendo").map((i) => i.id)
    const ler = async (id: string) => {
      try {
        const r = await fetch(`/painel/ferramentas/documentos/lote/${loteId}/ler`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ itemId: id }),
        })
        const { item, erro } = (await r.json()) as { item?: ItemDoLote; erro?: string }
        if (!item) return comErro(id, erro ?? "Não foi possível ler este arquivo. Atualize a página.")
        setCampos((t) => ({ ...t, [id]: camposDe(item) }))
        trocar(item)
        if (item.situacao === "lendo") comErro(id, "A leitura já começou em outra janela. Atualize a página em instantes.")
      } catch {
        comErro(id, "A leitura foi interrompida. Atualize a página para continuar.")
      }
    }
    for (let n = 0; n < LEITURAS_JUNTAS; n++) {
      void (async () => {
        for (let id = fila.shift(); id; id = fila.shift()) await ler(id)
      })()
    }
  }, [iniciais, loteId])

  async function agir(id: string, acao: () => Promise<{ item?: ItemDoLote; erro?: string }>) {
    setOcupados((o) => [...o, id])
    comErro(id, null)
    try {
      const r = await acao()
      if (r.item) trocar(r.item)
      else {
        comErro(id, r.erro ?? "Não foi possível concluir.")
        mudar(id, { conferido: false })
      }
    } catch (e) {
      comErro(id, mensagemErro(e))
      mudar(id, { conferido: false })
    } finally {
      setOcupados((o) => o.filter((x) => x !== id))
    }
  }

  const incluir = (id: string) => {
    const c = campos[id]
    const dados: DadosDoItem = {
      destinoId: c.destinoId || null,
      titulo: c.titulo,
      categoriaIds: c.categoriaIds,
      inicio: c.inicio || null,
      termino: c.semVigencia ? null : c.termino || null,
      semVigencia: c.semVigencia,
    }
    return agir(id, () => incluirItemAction(id, dados))
  }

  const lendo = itens.filter((i) => i.situacao === "esperando" || i.situacao === "lendo")
  const prontos = itens.filter((i) => i.situacao === "pronto" || i.situacao === "incluindo")
  const incluidos = itens.filter((i) => i.situacao === "incluido")
  const fora = itens.filter((i) => i.situacao === "retirado")
  const conferidos = prontos.filter((i) => campos[i.id].conferido)
  const trabalhando = ocupados.length > 0

  async function incluirConferidos() {
    for (const i of conferidos) await incluir(i.id)
  }

  return (
    <div className="grid gap-4">
      {lendo.length > 0 && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Loader2 className="text-primary size-4 animate-spin" />
          {lendo.length === 1 ? "Lendo 1 arquivo" : `Lendo ${lendo.length} arquivos`}. Você já pode conferir os que estão prontos.
        </p>
      )}
      {lendo
        .filter((i) => erros[i.id])
        .map((i) => (
          <Alert key={i.id} variant="warning">
            <AlertDescription>
              {i.nome}: {erros[i.id]}
            </AlertDescription>
          </Alert>
        ))}

      {prontos.map((i) => {
        const c = campos[i.id]
        const ocupado = ocupados.includes(i.id)
        const parecido = c.destinoId ? null : documentoParecido(c.titulo, destinos)
        // A inclusão parou no meio: o destino já foi decidido.
        const decidido = i.documentoId !== null
        return (
          <Card key={i.id}>
            <CardContent>
              <fieldset disabled={ocupado} className="grid gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium break-all">{i.nome}</p>
                    {i.sugestao?.resumo && <p className="text-muted-foreground text-sm">{i.sugestao.resumo}</p>}
                  </div>
                  <Button size="sm" variant="outline" asChild>
                    <a href={`/painel/ferramentas/documentos/lote/${loteId}/arquivo/${i.id}`} target="_blank" rel="noopener noreferrer">
                      <FileText />
                      Abrir PDF
                    </a>
                  </Button>
                </div>
                {i.aviso && (
                  <Alert variant="warning">
                    <AlertDescription>{i.aviso}</AlertDescription>
                  </Alert>
                )}
                {controle && i.sugestao?.tipo && (
                  <p className="text-sm">
                    <Badge variant="info">Parece {rotuloTipo(i.sugestao.tipo)?.toLowerCase()}</Badge> Aqui ele entra como arquivo, sem aprovação nem revisões. Para
                    controlá-lo, crie depois em Novo documento controlado.
                  </p>
                )}
                {!decidido && (
                  <div className="grid gap-1.5">
                    <Label htmlFor={`destino-${i.id}`}>Guardar como</Label>
                    <SelectNativo id={`destino-${i.id}`} value={c.destinoId} onChange={(e) => mudar(i.id, { destinoId: e.target.value })}>
                      <option value="">Documento novo</option>
                      {destinos.length > 0 && (
                        <optgroup label="Nova versão de">
                          {destinos.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.nome}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </SelectNativo>
                    {parecido && (
                      <p className="text-warning-fg flex flex-wrap items-center gap-x-2 text-sm">
                        Já existe “{parecido.nome}”.
                        <Button type="button" size="sm" variant="outline" onClick={() => mudar(i.id, { destinoId: parecido.id })}>
                          É a renovação dele
                        </Button>
                      </p>
                    )}
                  </div>
                )}
                {!decidido && !c.destinoId && (
                  <>
                    <div className="grid gap-1.5">
                      <Label htmlFor={`titulo-${i.id}`}>Título do documento *</Label>
                      <Input id={`titulo-${i.id}`} value={c.titulo} maxLength={200} onChange={(e) => mudar(i.id, { titulo: e.target.value })} />
                    </div>
                    {categorias.length > 0 && (
                      <div role="group" aria-label="Categorias" className="flex flex-wrap gap-x-4 gap-y-2">
                        {categorias.map((k) => (
                          <label key={k.id} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={c.categoriaIds.includes(k.id)}
                              onChange={(e) =>
                                mudar(i.id, { categoriaIds: e.target.checked ? [...c.categoriaIds, k.id] : c.categoriaIds.filter((x) => x !== k.id) })
                              }
                              className="accent-primary size-4"
                            />
                            {k.nome}
                          </label>
                        ))}
                      </div>
                    )}
                  </>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor={`inicio-${i.id}`}>Início da vigência</Label>
                    <Input id={`inicio-${i.id}`} type="date" value={c.inicio} onChange={(e) => mudar(i.id, { inicio: e.target.value })} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={`termino-${i.id}`}>Término da vigência</Label>
                    <Input
                      id={`termino-${i.id}`}
                      type="date"
                      value={c.semVigencia ? "" : c.termino}
                      disabled={c.semVigencia}
                      onChange={(e) => mudar(i.id, { termino: e.target.value })}
                    />
                  </div>
                  <label className="flex items-center gap-2 text-sm sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={c.semVigencia}
                      onChange={(e) => mudar(i.id, { semVigencia: e.target.checked })}
                      className="accent-primary size-4"
                    />
                    Sem vigência definida (validade indeterminada)
                  </label>
                </div>
                {erros[i.id] && (
                  <p role="alert" className="text-destructive text-sm">
                    {erros[i.id]}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={c.conferido}
                      onChange={(e) => mudar(i.id, { conferido: e.target.checked })}
                      className="accent-primary size-4"
                    />
                    Conferi este arquivo
                  </label>
                  {ocupado ? (
                    <Loader2 className="size-4 animate-spin" aria-label="Guardando" />
                  ) : (
                    !decidido && (
                      <Button type="button" size="sm" variant="ghost" onClick={() => agir(i.id, () => retirarItemAction(i.id))}>
                        <X />
                        Não guardar
                      </Button>
                    )
                  )}
                </div>
              </fieldset>
            </CardContent>
          </Card>
        )
      })}

      {/* Botão à esquerda: no canto direito fica o botão flutuante da IA. */}
      {prontos.length > 0 && (
        <div className="bg-background sticky bottom-0 flex flex-wrap items-center gap-3 border-t py-3">
          <Button type="button" disabled={trabalhando || conferidos.length === 0} onClick={incluirConferidos}>
            {trabalhando ? <Loader2 className="animate-spin" /> : <Save />}
            Guardar conferidos
          </Button>
          <p className="text-muted-foreground text-sm">
            {conferidos.length} de {prontos.length}
          </p>
        </div>
      )}

      {incluidos.length > 0 && (
        <Card>
          <CardContent className="grid gap-2">
            <h2 className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="text-success-fg size-4" />
              Guardados
            </h2>
            <ul className="divide-y text-sm">
              {incluidos.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="break-all">{i.nome}</span>
                  {i.documentoId && (
                    <Link href={`/painel/ferramentas/documentos/${i.documentoId}`} className="text-primary hover:underline">
                      Abrir documento
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {fora.length > 0 && (
        <p className="text-muted-foreground text-sm">
          Não guardados: {fora.map((i) => (i.aviso ? `${i.nome} (${i.aviso.replace(/\.$/, "").toLowerCase()})` : i.nome)).join("; ")}.
        </p>
      )}
      {itens.length === 0 && <EstadoVazio icone={FileText}>Este envio não tem arquivos.</EstadoVazio>}
    </div>
  )
}
