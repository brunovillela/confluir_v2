"use client"

import { useState } from "react"
import { useFormStatus } from "react-dom"
import { Eye, Loader2 } from "lucide-react"

import { FiliadoPicker } from "@/components/filiado-picker"
import { Button } from "@/components/ui/button"
import { iniciarVisualizacaoFiliado } from "@/lib/actions/visualizacao"
import { juntarTitulos, partesAlteradas } from "@/lib/area-do-associado-alteracoes"

function BotaoVer() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" variant="outline" disabled={pending}>
      {pending ? <Loader2 className="animate-spin" /> : <Eye />}
      Ver como o associado
    </Button>
  )
}

/**
 * "Ver como filiado" a partir daqui: escolhe a pessoa e abre o portal dela
 * em somente leitura (o mesmo fluxo do botão "Visualizar área" do cadastro).
 * A busca é a do módulo Filiados, que já exige a permissão.
 *
 * Com cartão alterado e não salvo, não abre: a conferência mostra o que está
 * SALVO, e conferir a mudança por salvar enganaria quem confere (molde da
 * guarda do envio de Ofícios). Sem "abrir mesmo assim": a visualização sai
 * desta página, e a mudança se perderia.
 */
export function ConferirComoAssociado() {
  const [erro, setErro] = useState<string | null>(null)

  return (
    <form
      action={iniciarVisualizacaoFiliado}
      className="grid gap-2"
      onSubmit={(e) => {
        if (!new FormData(e.currentTarget).get("filiacaoId")) {
          e.preventDefault()
          setErro("Escolha um filiado na busca.")
          return
        }
        const pendentes = partesAlteradas()
        if (pendentes.length > 0) {
          e.preventDefault()
          setErro(
            `Há alterações não salvas em ${juntarTitulos(pendentes)}. A conferência mostra o que está salvo: salve ${
              pendentes.length === 1 ? "esse cartão" : "esses cartões"
            } (ou desfaça a mudança) e clique de novo.`
          )
          return
        }
        setErro(null)
      }}
    >
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <FiliadoPicker endpoint="/painel/filiados/busca" nome="filiacaoId" />
        <BotaoVer />
      </div>
      {erro && (
        <p role="alert" className="text-destructive text-xs">
          {erro}
        </p>
      )}
    </form>
  )
}
