"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight, Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { confirmar } from "@/components/ui/confirmacao"
import { SelectNativo } from "@/components/ui/select-nativo"
import { confirmacaoEmailEmpresaInformada } from "@/lib/filiacao"

import { avancarEtapasEmLote } from "./actions"
import { EstadoVazio } from "@/components/estado-vazio"

export type LinhaDaEtapa = {
  id: string
  nome: string
  identificacao: string
  fontes: string[]
  parado: string
}

const SEM_FONTE = "(sem fonte)"

/** Todos de uma etapa, com marcação e o avanço dos marcados de uma vez. */
export function AvancarLote({
  condicao,
  proxima,
  avisa,
  avisaPorEmail = false,
  itens,
}: {
  condicao: string
  proxima: string
  avisa: boolean
  /**
   * O avanço manda o e-mail "Sua empresa foi informada" (Minha filiação ›
   * E-mail quando a empresa for informada ligada): com Avisar os filiados
   * marcado, a confirmação vira a caixa de advertência do e-mail.
   */
  avisaPorEmail?: boolean
  itens: LinhaDaEtapa[]
}) {
  const router = useRouter()
  const [fonte, setFonte] = useState("")
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [avisar, setAvisar] = useState(true)
  const [mensagem, setMensagem] = useState<{ ok?: string; erro?: string }>({})
  const [gravando, iniciar] = useTransition()

  const fontes = useMemo(
    () => [...new Set(itens.flatMap((i) => (i.fontes.length ? i.fontes : [SEM_FONTE])))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [itens]
  )
  const naFonte = (i: LinhaDaEtapa) => !fonte || (fonte === SEM_FONTE ? i.fontes.length === 0 : i.fontes.includes(fonte))
  const visiveis = itens.filter(naFonte)
  // Só avança o que está à vista: trocar a fonte não leva marcado escondido.
  const escolhidos = visiveis.filter((i) => marcados.has(i.id)).map((i) => i.id)
  const todos = visiveis.length > 0 && escolhidos.length === visiveis.length

  const alternar = (ids: string[], ligar: boolean) =>
    setMarcados((atual) => {
      const novo = new Set(atual)
      for (const id of ids) {
        if (ligar) novo.add(id)
        else novo.delete(id)
      }
      return novo
    })

  const aplicar = async () => {
    if (escolhidos.length === 0) return
    const ok = await confirmar(
      avisa && avisar && avisaPorEmail
        ? confirmacaoEmailEmpresaInformada(escolhidos.length)
        : {
            titulo: `Avançar ${escolhidos.length} ${escolhidos.length === 1 ? "cadastro" : "cadastros"} para "${proxima}"?`,
            descricao: `Cada cadastro ganha a anotação no prontuário.${avisa ? (avisar ? " Cada pessoa recebe o aviso." : " Ninguém será avisado.") : ""}`,
            confirmar: "Avançar",
          }
    )
    if (!ok) return
    iniciar(async () => {
      try {
        const r = await avancarEtapasEmLote(condicao, escolhidos, avisa && avisar)
        setMensagem(r)
        if (!r.erro) setMarcados(new Set())
        router.refresh()
      } catch {
        setMensagem({ erro: "Não foi possível avançar agora. Recarregue a página para ver quem já avançou." })
      }
    })
  }

  return (
    <div className="grid gap-3">
      {mensagem.erro && (
        <Alert variant="destructive">
          <AlertDescription>{mensagem.erro}</AlertDescription>
        </Alert>
      )}
      {mensagem.ok && (
        <Alert variant="success">
          <AlertDescription>{mensagem.ok}</AlertDescription>
        </Alert>
      )}
      {itens.length === 0 ? (
        <EstadoVazio>Ninguém nesta etapa.</EstadoVazio>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={todos} onCheckedChange={(v) => alternar(visiveis.map((i) => i.id), v === true)} />
              Marcar todos ({visiveis.length.toLocaleString("pt-BR")})
            </label>
            <SelectNativo value={fonte} onChange={(e) => setFonte(e.target.value)} className="w-auto max-w-full" aria-label="Fonte pagadora">
              <option value="">Todas as fontes</option>
              {fontes.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </SelectNativo>
            {avisa && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={avisar} onCheckedChange={(v) => setAvisar(v === true)} />
                Avisar os filiados
              </label>
            )}
            <Button type="button" size="sm" disabled={gravando || escolhidos.length === 0} onClick={aplicar}>
              {gravando ? <Loader2 className="animate-spin" /> : <ArrowRight />}
              Avançar {escolhidos.length > 0 ? escolhidos.length.toLocaleString("pt-BR") : ""} para {proxima}
            </Button>
          </div>
          <ul className="divide-y rounded-lg border">
            {visiveis.map((i) => (
              <li key={i.id} className="flex items-start gap-3 p-2.5 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={marcados.has(i.id)}
                  onCheckedChange={(v) => alternar([i.id], v === true)}
                  aria-label={`Marcar ${i.nome}`}
                />
                <div className="min-w-0 flex-1">
                  <Link href={`/painel/filiados/${i.id}`} className="font-medium break-words hover:underline">
                    {i.nome}
                  </Link>
                  <p className="text-muted-foreground text-xs break-words">
                    {i.identificacao} · {i.fontes.join(", ") || "sem fonte"}
                  </p>
                </div>
                <span className="text-muted-foreground shrink-0 text-xs whitespace-nowrap">{i.parado}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
