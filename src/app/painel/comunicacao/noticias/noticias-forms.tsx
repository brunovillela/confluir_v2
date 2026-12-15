"use client"

import { useActionState } from "react"
import Link from "next/link"
import { Loader2, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { NoticiaCompleta } from "@/lib/db/painel"

import {
  atualizarNoticiaAction,
  criarNoticiaAction,
  excluirNoticiaAction,
} from "./actions"
import {
  complementoAoPublicar,
  textoAoPublicar,
  type AvisoAoPublicar,
} from "./aviso-ao-publicar"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

function CamposNoticia({
  noticia,
}: {
  noticia?: NoticiaCompleta
}) {
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor="manchete">Manchete</Label>
        <Input
          id="manchete"
          name="manchete"
          required
          maxLength={300}
          defaultValue={noticia?.manchete ?? ""}
          placeholder="Título da notícia"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="noticia">Conteúdo</Label>
        <Textarea
          id="noticia"
          name="noticia"
          rows={8}
          defaultValue={noticia?.noticia ?? ""}
          placeholder="Texto da notícia"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="imagem">
          Imagem {noticia ? "(deixe vazio para manter a atual)" : "(opcional)"}
        </Label>
        <Input
          id="imagem"
          name="imagem"
          type="file"
          accept="image/*"
        />
        {noticia?.imagem && (
          <label className="text-muted-foreground flex items-center gap-2 text-sm">
            <input type="checkbox" name="remover_imagem" className="size-4" />
            Remover a imagem atual
          </label>
        )}
      </div>
    </>
  )
}

export function NovaNoticiaForm({
  aviso,
  podeMudar,
}: {
  /** O que publicar faz de fato, pela parte Notícias da Área do associado. */
  aviso: AvisoAoPublicar
  /** Quem abre Filiados › Área do associado ganha o link para mudar. */
  podeMudar: boolean
}) {
  const [estado, formAction, pendente] = useActionState(
    criarNoticiaAction,
    {}
  )
  const envio1 = useEnvioFormulario(formAction, estado)
  const complemento = complementoAoPublicar(aviso, podeMudar)
  return (
    <form action={formAction} {...envio1} className="grid gap-4">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <CamposNoticia />
      <div className="grid gap-1.5">
        <div>
          <Button type="submit" disabled={pendente}>
            {pendente && <Loader2 className="animate-spin" />}
            Publicar notícia
          </Button>
        </div>
        {/* A123: quem publica sabe se o associado é avisado (lib/db/noticias.ts). A
            frase segue a parte Notícias da Área do associado: desabilitada, a
            notícia não aparece e o aviso se perde de vez; com o aviso desligado,
            aparece sem avisar. Mudar depois de publicar não reenvia o aviso. */}
        <p className="text-muted-foreground text-xs">
          {textoAoPublicar(aviso)}
          {complemento === "link" && (
            <>
              {" "}Para mudar, ajuste a parte Notícias em{" "}
              <Link
                href="/painel/filiados/area-do-associado#parte-noticias"
                className="underline underline-offset-2"
              >
                Filiados › Área do associado
              </Link>{" "}
              antes de publicar.
            </>
          )}
          {complemento === "pedir" &&
            " Para mudar, peça a quem gerencia a Área do associado antes de publicar."}
        </p>
      </div>
    </form>
  )
}

export function EditarNoticiaForm({
  noticia,
  aoCancelarHref,
}: {
  noticia: NoticiaCompleta
  aoCancelarHref: string
}) {
  const [estado, formAction, pendente] = useActionState(
    atualizarNoticiaAction,
    {}
  )
  const envio2 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio2} className="grid gap-4">
      <input type="hidden" name="id" value={noticia.id} />
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <CamposNoticia noticia={noticia} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Salvar
        </Button>
        <Button type="button" variant="ghost" asChild>
          <a href={aoCancelarHref}>Cancelar</a>
        </Button>
      </div>
    </form>
  )
}

export function BotaoExcluirNoticia({ id }: { id: string }) {
  const [estado, formAction, pendente] = useActionState(
    excluirNoticiaAction,
    {}
  )
  const envio3 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio3}>
      <input type="hidden" name="id" value={id} />
      {estado.erro && (
        <p className="text-destructive mb-1 text-xs">{estado.erro}</p>
      )}
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={pendente}
        onClick={(e) => {
          confirmarEnvio(e, "Excluir esta notícia?")}}
      >
        {pendente ? (
          <Loader2 className="animate-spin" />
        ) : (
          <Trash2 className="text-destructive" />
        )}
        Excluir
      </Button>
    </form>
  )
}
