"use client"

import { useEffect, useTransition } from "react"
import { useRouter } from "next/navigation"

import { confirmar } from "@/components/ui/confirmacao"
import { sairDoPainel } from "@/lib/actions/sessao"
import { juntarTitulos, partesAlteradas, saiDaPagina } from "@/lib/area-do-associado-alteracoes"

/**
 * Pergunta antes de sair da Área do associado por um link (Filiados, Também
 * se configura em, Ver histórico, o menu lateral, a trilha, a Ajuda do
 * cabeçalho) ou pelo Sair da conta, no menu lateral, enquanto algum cartão
 * tem "Alterações não salvas". Sem ela, a navegação do Next trocava a página
 * e a mudança sumia sem pergunta — o beforeunload dos cartões só vale para
 * fechar ou recarregar, e o Sair redireciona sem recarregar.
 *
 * Os links: uma escuta de clique no `window`, na fase de captura. Ela roda
 * antes da barra de progresso (ProgressoNavegacao, que escuta no `document`)
 * e antes do Link do Next. Cancelada a saída, nenhum dos dois chega a ver o
 * clique, e a barra não fica acesa à toa. Confirmada, o mesmo link é clicado
 * de novo (molde do confirmarEnvio), e o Link age como sempre: fecha o menu
 * no celular e liga a barra.
 *
 * O Sair: uma escuta de envio, também no `window` e na captura, só para os
 * formulários marcados com data-sair-da-conta (app-sidebar). Ela segura o
 * envio antes de a ação do formulário rodar.
 *
 * Limites conhecidos: o Voltar do navegador e as navegações por
 * router.push (a busca global, por exemplo) não perguntam.
 */
export function GuardaDeSaida() {
  const router = useRouter()
  const [, iniciarTransicao] = useTransition()

  useEffect(() => {
    function aoClicar(evento: MouseEvent) {
      // Só o clique simples com o botão principal: ctrl/cmd/shift abrem noutra aba.
      if (evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return
      const alvo = (evento.target as Element | null)?.closest?.("a")
      if (!alvo) return
      // Segunda passagem (o clique repetido depois de "Sair sem salvar"): deixa seguir.
      if (alvo.dataset.saidaConfirmada === "1") {
        delete alvo.dataset.saidaConfirmada
        return
      }
      const href = alvo.getAttribute("href")
      if (!href || alvo.target === "_blank" || alvo.hasAttribute("download")) return
      if (!saiDaPagina(href, window.location.href)) return
      const pendentes = partesAlteradas()
      if (pendentes.length === 0) return

      // Antes de qualquer espera: segura a navegação do navegador e a do Link.
      evento.preventDefault()
      evento.stopPropagation()
      void perguntarSaida(pendentes).then((ok) => {
        if (!ok) return
        if (alvo.isConnected) {
          alvo.dataset.saidaConfirmada = "1"
          alvo.click()
          delete alvo.dataset.saidaConfirmada
          return
        }
        // O link saiu da tela enquanto o diálogo estava aberto (ex.: o menu da
        // Ajuda fecha quando o diálogo pega o foco): navega direto. Mesma
        // origem, já conferida por saiDaPagina.
        const destino = new URL(href, window.location.href)
        router.push(`${destino.pathname}${destino.search}${destino.hash}`)
      })
    }

    function aoEnviar(evento: SubmitEvent) {
      const formulario = evento.target
      if (!(formulario instanceof HTMLFormElement) || !formulario.hasAttribute("data-sair-da-conta")) return
      const pendentes = partesAlteradas()
      if (pendentes.length === 0) return

      // Antes de qualquer espera: segura o envio e a ação do formulário.
      evento.preventDefault()
      evento.stopPropagation()
      void perguntarSaida(pendentes).then((ok) => {
        if (!ok) return
        // Sem reenviar o formulário: no computador ele fica no menu da conta,
        // que fecha ao escolher Sair e some da tela antes da resposta. Roda a
        // mesma ação numa transição, como o envio faria; o redirecionamento
        // para a entrada segue o caminho de sempre.
        iniciarTransicao(async () => {
          await sairDoPainel()
        })
      })
    }

    window.addEventListener("click", aoClicar, { capture: true })
    window.addEventListener("submit", aoEnviar, { capture: true })
    return () => {
      window.removeEventListener("click", aoClicar, { capture: true })
      window.removeEventListener("submit", aoEnviar, { capture: true })
    }
  }, [router, iniciarTransicao])

  return null
}

/** A mesma pergunta para o link e para o Sair da conta. */
function perguntarSaida(pendentes: string[]): Promise<boolean> {
  return confirmar({
    titulo: "Sair sem salvar?",
    descricao: `Há alterações não salvas em ${juntarTitulos(pendentes)}. Elas se perdem se você sair agora.`,
    confirmar: "Sair sem salvar",
    cancelar: "Ficar na página",
    destrutivo: true,
  })
}
