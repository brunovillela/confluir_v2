"use client"

import { useActionState, useId, useRef, useState } from "react"
import { Check, Loader2, Save, Send, X } from "lucide-react"

import Link from "next/link"

import { OficioCorpo } from "@/components/oficio-corpo"
import { EditorOficio, type EditorOficioRef } from "@/components/editor-oficio"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { EstadoForm } from "@/lib/contas"
import type { SugestaoDaParte } from "@/lib/db/documentos-assistente"
import { confirmarReferencia, referenciasAConferir } from "@/lib/documentos-base"
import { finalidadeTipo, rotuloTipo, TIPOS_REDIGIDOS, type TipoControlado } from "@/lib/documentos-constantes"

import { AssistenteParte } from "./assistente-parte"
import { confirmarNumeroAction, criarControladoAction, enviarRevisaoAction, salvarCabecalhoAction, salvarParteAction } from "./actions"

type Opcao = { id: string; nome: string }

/** A gestão confirma o número do rascunho, sem abrir o texto. */
export function NumeroForm({
  documentoId,
  versaoId,
  numero,
  codigo,
}: {
  documentoId: string
  versaoId: string
  numero: number | null
  codigo: string | null
}) {
  const [estado, formAction, pendente] = useActionState(confirmarNumeroAction, {} as EstadoForm)
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <div>
        <h2 className="font-semibold">Número do documento</h2>
        <p className="text-muted-foreground text-sm">
          {codigo
            ? `Código: ${codigo}.`
            : "Falta confirmar: sem o número, o documento não pode ser enviado para aprovação. Em branco, vale o próximo da sequência."}
        </p>
      </div>
      {(estado.erro ?? estado.ok) && (
        <Alert variant={estado.erro ? "destructive" : "success"}>
          <AlertDescription>{estado.erro ?? estado.ok}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="documento_id" value={documentoId} />
      <input type="hidden" name="versao_id" value={versaoId} />
      <div className="flex flex-wrap items-center gap-2">
        <Input
          key={codigo ?? ""}
          name="numero"
          type="number"
          min={1}
          max={99999}
          defaultValue={numero ?? ""}
          placeholder="Próximo"
          aria-label="Número do documento"
          className="w-32"
        />
        <Button type="submit" size="sm" variant={codigo ? "outline" : "default"} disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          {codigo ? "Trocar número" : "Confirmar número"}
        </Button>
      </div>
    </form>
  )
}

function Departamentos({ opcoes, marcados = [], quemAprova }: { opcoes: Opcao[]; marcados?: string[]; quemAprova: string }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Departamentos abrangidos *</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {opcoes.map((d) => (
          <label key={d.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="departamento_id" value={d.id} defaultChecked={marcados.includes(d.id)} className="accent-primary size-4" />
            {d.nome}
          </label>
        ))}
      </div>
      <p className="text-muted-foreground text-xs">{quemAprova}</p>
    </fieldset>
  )
}

function Erro({ texto }: { texto?: string }) {
  return texto ? (
    <Alert variant="destructive">
      <AlertDescription>{texto}</AlertDescription>
    </Alert>
  ) : null
}

export function NovoControladoForm({
  departamentos,
  partes,
  quemAprova,
  aoCancelarHref,
}: {
  departamentos: Opcao[]
  /** Títulos das partes de cada tipo, pelas regras da entidade. */
  partes: Partial<Record<TipoControlado, string[]>>
  quemAprova: string
  aoCancelarHref: string
}) {
  const [estado, formAction, pendente] = useActionState(criarControladoAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  const [tipo, setTipo] = useState<TipoControlado | "">("")
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <Erro texto={estado.erro} />
      <div className="grid gap-1.5">
        <Label htmlFor="tipo">Tipo *</Label>
        <SelectNativo id="tipo" name="tipo" required value={tipo} onChange={(e) => setTipo(e.target.value as TipoControlado | "")}>
          <option value="">Escolha o tipo</option>
          {TIPOS_REDIGIDOS.map((t) => (
            <option key={t} value={t}>
              {rotuloTipo(t)}
            </option>
          ))}
        </SelectNativo>
        <p className="text-muted-foreground text-xs">O sistema sugere o código pelas regras da entidade.</p>
      </div>
      {tipo && (
        <p className="text-muted-foreground text-sm">
          {finalidadeTipo(tipo)}. Partes: {partes[tipo]?.join(", ")}.
        </p>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="titulo">Título *</Label>
        <Input id="titulo" name="titulo" required maxLength={200} />
      </div>
      <Departamentos opcoes={departamentos} quemAprova={quemAprova} />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="restrito" className="accent-primary mt-0.5 size-4" />
        <span>
          Acesso restrito
          <span className="text-muted-foreground block text-xs">
            Só abre para você, para quem aprova e para quem for liberado na página do documento.
          </span>
        </span>
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" asChild>
          <a href={aoCancelarHref}>Cancelar</a>
        </Button>
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Criar e escrever
        </Button>
      </div>
    </form>
  )
}

type Citacao = { id: string; parte: string; rotulo: string; quem: string | null }
type Parte = { chave: string; titulo: string; texto: string | null; omitida: boolean; travada: boolean; carimbo: string }

/** Número do documento no código: quem pode trocá-lo e o código que resulta. */
type Numero = { valor: number | null; codigo: string | null; editavel: boolean }

/** O rascunho inteiro: identificação, partes e envio. Cada parte é salva à parte. */
export function EditorRascunho({
  documentoId,
  versaoId,
  titulo,
  numero,
  motivo,
  pedeMotivo,
  departamentos,
  marcados,
  quemAprova,
  regrasHref,
  treinamento = null,
  partes,
  citacoes,
  faltas,
  aprovador,
  bloqueio,
  hash,
}: {
  documentoId: string
  versaoId: string
  titulo: string
  numero: Numero
  motivo: string | null
  /** Da revisão 01 em diante. */
  pedeMotivo: boolean
  departamentos: Opcao[]
  marcados: string[]
  quemAprova: string
  /** Procedimento norteador: a identificação e o texto travado vêm das regras. */
  regrasHref: string | null
  /** Especificação: o título e as partes travadas vêm do cadastro do treinamento. */
  treinamento?: { nome: string; href: string | null } | null
  partes: Parte[]
  citacoes: Citacao[]
  faltas: string[]
  aprovador: string | null
  bloqueio: string | null
  hash: string
}) {
  const [alteradas, setAlteradas] = useState<ReadonlySet<string>>(new Set())
  const marcar = (chave: string, alterada: boolean) =>
    setAlteradas((antes) => {
      if (antes.has(chave) === alterada) return antes
      const novo = new Set(antes)
      if (alterada) novo.add(chave)
      else novo.delete(chave)
      return novo
    })
  const ids = { documentoId, versaoId }
  return (
    <>
      {regrasHref ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground max-w-prose text-sm">
              O título, o código e as partes marcadas com &quot;Das regras&quot; são escritos pelo sistema. Para mudá-los, mude a regra; o texto
              acompanha.
            </p>
            <Button size="sm" variant="outline" asChild>
              <Link href={regrasHref}>Alterar as regras</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent>
            {treinamento && (
              <p className="text-muted-foreground mb-4 max-w-prose text-sm">
                O título e as partes marcadas com &quot;Do treinamento&quot; vêm do cadastro em Pessoal → Treinamentos. Para mudá-los, altere{" "}
                {treinamento.href ? (
                  <Link href={treinamento.href} className="text-primary hover:underline">
                    o cadastro do treinamento
                  </Link>
                ) : (
                  "o cadastro do treinamento"
                )}
                ; o texto acompanha.
              </p>
            )}
            <Cabecalho {...ids} tituloFixo={treinamento !== null} {...{ titulo, numero, motivo, pedeMotivo, departamentos, marcados, quemAprova }} aoMudar={(a) => marcar("_", a)} />
          </CardContent>
        </Card>
      )}
      {partes.map((p, i) =>
        p.travada ? (
          <Card key={p.chave}>
            <CardContent className="grid gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">
                  {i + 1}. {p.titulo}
                </h2>
                <Badge variant="outline">{treinamento ? "Do treinamento" : "Das regras"}</Badge>
              </div>
              <OficioCorpo corpo={p.texto} className="text-sm" />
            </CardContent>
          </Card>
        ) : (
          <ParteForm
            key={p.chave}
            {...ids}
            parte={p}
            citacoes={citacoes.filter((c) => c.parte === p.chave)}
            numero={i + 1}
            assistente={!regrasHref}
            alterada={alteradas.has(p.chave)}
            aoMudar={(a) => marcar(p.chave, a)}
          />
        )
      )}
      <Card>
        <CardContent>
          <Envio {...ids} {...{ faltas, aprovador, bloqueio, hash }} semSalvar={alteradas.size} />
        </CardContent>
      </Card>
    </>
  )
}

/** Avisa o pai depois de salvar: a action devolve "ok" e a tela deixa de ter alteração pendente. */
function useSalvar(
  acao: typeof salvarParteAction,
  aoMudar: (alterada: boolean) => void
): [{ ok?: string; erro?: string }, (d: FormData) => void, boolean] {
  return useActionState(async (prev: { ok?: string; erro?: string }, dados: FormData) => {
    const r = await acao(prev, dados)
    if (!r.erro) aoMudar(false)
    return r
  }, {})
}

function Cabecalho({
  documentoId,
  versaoId,
  titulo,
  numero,
  motivo,
  pedeMotivo,
  departamentos,
  marcados,
  quemAprova,
  tituloFixo,
  aoMudar,
}: {
  documentoId: string
  versaoId: string
  titulo: string
  numero: Numero
  motivo: string | null
  pedeMotivo: boolean
  departamentos: Opcao[]
  marcados: string[]
  quemAprova: string
  tituloFixo: boolean
  aoMudar: (alterada: boolean) => void
}) {
  const [estado, formAction, pendente] = useSalvar(salvarCabecalhoAction, aoMudar)
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  return (
    <form action={formAction} {...envio} onChange={() => aoMudar(true)} className="grid gap-4">
      <h2 className="font-semibold">Identificação</h2>
      <Erro texto={estado.erro} />
      <input type="hidden" name="documento_id" value={documentoId} />
      <input type="hidden" name="versao_id" value={versaoId} />
      <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
        <div className="grid gap-1.5">
          <Label htmlFor="titulo">Título *</Label>
          <Input id="titulo" name="titulo" required maxLength={200} defaultValue={titulo} key={titulo} readOnly={tituloFixo} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="numero">Número do documento</Label>
          <Input
            key={numero.codigo ?? ""}
            id="numero"
            name="numero"
            type="number"
            min={1}
            max={99999}
            defaultValue={numero.valor ?? ""}
            readOnly={!numero.editavel}
            aria-describedby="codigo-atual"
          />
          <p id="codigo-atual" className="text-muted-foreground text-xs">
            {numero.codigo ? `Código: ${numero.codigo}.` : numero.editavel ? "Em branco, o sistema usa o próximo ao salvar." : "Ainda sem código."}
            {!numero.editavel && " A gestão de Documentos confirma o número."}
          </p>
        </div>
      </div>
      {pedeMotivo && (
        <div className="grid gap-1.5">
          <Label htmlFor="motivo">Motivo da revisão *</Label>
          <Textarea id="motivo" name="motivo" rows={2} required defaultValue={motivo ?? ""} />
        </div>
      )}
      <Departamentos opcoes={departamentos} marcados={marcados} quemAprova={quemAprova} />
      <div>
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar identificação
        </Button>
      </div>
    </form>
  )
}

function ParteForm({
  documentoId,
  versaoId,
  parte,
  citacoes,
  numero,
  assistente,
  alterada,
  aoMudar,
}: {
  documentoId: string
  versaoId: string
  parte: Parte
  /** Em que o texto salvo se apoia. */
  citacoes: Citacao[]
  numero: number
  assistente: boolean
  alterada: boolean
  aoMudar: (alterada: boolean) => void
}) {
  const editor = useRef<EditorOficioRef>(null)
  const [retiradas, setRetiradas] = useState<ReadonlySet<string>>(new Set())
  const [novas, setNovas] = useState<{ chave: string; rotulo: string }[]>([])
  /** Leis e normas conferidas nesta edição, ainda não salvas. */
  const [leis, setLeis] = useState<string[]>([])
  const [porIA, setPorIA] = useState(false)
  const [aConferir, setAConferir] = useState(() => referenciasAConferir(parte.texto))
  const [estado, formAction, pendente] = useSalvar(salvarParteAction, (alterou) => {
    aoMudar(alterou)
    if (alterou) return
    // As novas voltam do servidor, já como salvas.
    setNovas([])
    setLeis([])
    setPorIA(false)
  })
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  const [omitida, setOmitida] = useState(parte.omitida)
  const id = useId()
  const mantidas = citacoes.filter((c) => !retiradas.has(c.id))

  function escrever(corpo: string) {
    editor.current?.definir(corpo)
    setAConferir(referenciasAConferir(corpo))
    aoMudar(true)
  }
  function usarSugestao(s: SugestaoDaParte, modo: "trocar" | "acrescentar") {
    const atual = editor.current?.valor() ?? ""
    escrever(modo === "acrescentar" && atual ? `${atual}\n${s.corpo}` : s.corpo)
    setPorIA(true)
    const rotulos = new Set(s.fontes.map((f) => f.rotulo))
    // Texto trocado: as referências do anterior saem com ele.
    if (modo === "trocar") setRetiradas(new Set(citacoes.filter((c) => !rotulos.has(c.rotulo)).map((c) => c.id)))
    const ficam = new Set(modo === "trocar" ? citacoes.map((c) => c.rotulo) : mantidas.map((c) => c.rotulo))
    const chegam = s.fontes.filter((f) => !ficam.has(f.rotulo))
    setNovas((antes) => (modo === "trocar" ? chegam : [...antes, ...chegam.filter((f) => !antes.some((a) => a.chave === f.chave))]))
  }
  return (
    <Card>
      <CardContent>
        <form
          action={formAction}
          {...envio}
          onInput={() => {
            aoMudar(true)
            setAConferir(referenciasAConferir(editor.current?.valor()))
          }}
          className="grid gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id={id} className="font-semibold">
              {numero}. {parte.titulo}
            </h2>
            {alterada ? (
              <Badge variant="warning">Não salva</Badge>
            ) : parte.omitida ? (
              <Badge variant="outline">Não se aplica</Badge>
            ) : parte.texto ? (
              <Badge variant="success">Escrita</Badge>
            ) : (
              <Badge variant="secondary">Vazia</Badge>
            )}
          </div>
          <Erro texto={estado.erro} />
          <input type="hidden" name="documento_id" value={documentoId} />
          <input type="hidden" name="versao_id" value={versaoId} />
          <input type="hidden" name="chave" value={parte.chave} />
          <input type="hidden" name="carimbo" value={parte.carimbo} />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="omitida"
              checked={omitida}
              onChange={(e) => setOmitida(e.target.checked)}
              className="accent-primary size-4"
            />
            Não se aplica a este documento
          </label>
          {porIA && <input type="hidden" name="por_ia" value="1" />}
          <div hidden={omitida} className="grid gap-3">
            <EditorOficio ref={editor} name="texto" valorInicial={parte.texto} rotuloId={id} />
            {aConferir.length > 0 && (
              <div className="text-sm">
                <p className="text-warning-fg">Leis e normas a conferir. Consulte a fonte oficial antes de confirmar:</p>
                <ul className="mt-1 grid gap-1">
                  {aConferir.map((r, i) => (
                    <li key={`${i}-${r}`} className="flex flex-wrap items-center gap-2">
                      {r}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!editor.current) return
                          escrever(confirmarReferencia(editor.current.valor(), i))
                          setLeis((antes) => (antes.includes(r) ? antes : [...antes, r]))
                        }}
                      >
                        <Check />
                        Conferi
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {mantidas.length + novas.length + leis.length > 0 && (
              <div className="text-sm">
                <p className="font-medium">Fontes desta parte</p>
                <ul className="mt-1 grid gap-1">
                  {mantidas.map((c) => (
                    <FonteDaParte
                      key={c.id}
                      campo="citacao"
                      valor={c.id}
                      rotulo={c.quem ? `${c.rotulo} (conferida por ${c.quem})` : c.rotulo}
                      aoRetirar={() => {
                        setRetiradas((a) => new Set(a).add(c.id))
                        aoMudar(true)
                      }}
                    />
                  ))}
                  {novas.map((f) => (
                    <FonteDaParte
                      key={f.chave}
                      campo="fonte"
                      valor={f.chave}
                      rotulo={f.rotulo}
                      aoRetirar={() => setNovas((a) => a.filter((x) => x.chave !== f.chave))}
                    />
                  ))}
                  {leis.map((l) => (
                    <FonteDaParte
                      key={l}
                      campo="lei"
                      valor={l}
                      rotulo={`${l} (conferida por você)`}
                      aoRetirar={() => setLeis((a) => a.filter((x) => x !== l))}
                    />
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div>
            <Button type="submit" size="sm" variant="outline" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <Save />}
              Salvar parte
            </Button>
          </div>
        </form>
        {assistente && !omitida && (
          <div className="mt-3">
            <AssistenteParte
              documentoId={documentoId}
              versaoId={versaoId}
              chave={parte.chave}
              texto={() => editor.current?.valor() ?? parte.texto ?? ""}
              aoUsar={usarSugestao}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function FonteDaParte({ campo, valor, rotulo, aoRetirar }: { campo: "citacao" | "fonte" | "lei"; valor: string; rotulo: string; aoRetirar: () => void }) {
  return (
    <li className="text-muted-foreground flex items-center gap-1">
      <input type="hidden" name={campo} value={valor} />
      {rotulo}
      <Button type="button" size="icon" variant="ghost" aria-label={`Retirar a fonte ${rotulo}`} onClick={aoRetirar}>
        <X />
      </Button>
    </li>
  )
}

function Envio({
  documentoId,
  versaoId,
  faltas,
  aprovador,
  bloqueio,
  hash,
  semSalvar,
}: {
  documentoId: string
  versaoId: string
  faltas: string[]
  aprovador: string | null
  bloqueio: string | null
  hash: string
  semSalvar: number
}) {
  const [estado, formAction, pendente] = useActionState(enviarRevisaoAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(e, {
        titulo: "Enviar para aprovação?",
        descricao: "Enquanto a revisão estiver em aprovação, o texto não muda. Dá para retirá-la da aprovação se precisar corrigir algo.",
        confirmar: "Enviar",
      }),
  })
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <h2 className="font-semibold">Enviar para aprovação</h2>
      <Erro texto={estado.erro} />
      <input type="hidden" name="documento_id" value={documentoId} />
      <input type="hidden" name="versao_id" value={versaoId} />
      <input type="hidden" name="hash" value={hash} />
      {aprovador && <p className="text-sm">{aprovador}</p>}
      {bloqueio && (
        <Alert variant="warning">
          <AlertDescription>Não há quem aprove: {bloqueio}</AlertDescription>
        </Alert>
      )}
      {semSalvar > 0 && <p className="text-warning-fg text-sm">Há alterações não salvas. Salve antes de enviar.</p>}
      {faltas.length > 0 && (
        <div className="text-sm">
          <p>Falta para enviar:</p>
          <ul className="text-muted-foreground mt-1 list-disc pl-5">
            {faltas.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <Button type="submit" disabled={pendente || faltas.length > 0 || semSalvar > 0 || Boolean(bloqueio)}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Enviar para aprovação
        </Button>
      </div>
    </form>
  )
}
