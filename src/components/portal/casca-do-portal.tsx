"use client"

import { createContext, useContext, useEffect, useRef } from "react"
import { useRouter } from "next/navigation"

import type { EstadoParte } from "@/lib/portal-partes-constantes"

/**
 * O estado do portal inteiro (Filiados › Área do associado) que a casca leu
 * ao ser montada. A casca não se refaz ao navegar: quem estava com o portal
 * aberto quando ele saiu do ar ou entrou em modo de consulta continuaria com
 * o menu, as páginas e a falta da faixa de antes até recarregar.
 *
 * null: fora da casca (o layout devolve só os filhos — a tela de entrada, a
 * Oposição sem login) ou a leitura da casca falhou. Aí ninguém atualiza nada.
 */
const EstadoDaCasca = createContext<EstadoParte | null>(null)

/**
 * Publicado pelo layout do portal nos DOIS ramos (o normal e o fora do ar):
 * sem ele no ramo fora do ar, Hospedagem e Eventos, que seguem abertas para
 * cancelar, pediriam uma atualização a cada entrada. Componente de cliente
 * em volta do contexto: o layout é de servidor e não monta o contexto direto.
 */
export function EstadoDoPortalNaCasca({ value, children }: { value: EstadoParte | null; children: React.ReactNode }) {
  return <EstadoDaCasca.Provider value={value}>{children}</EstadoDaCasca.Provider>
}

/**
 * Posto pelo CascaDoPortal (GuardaParte de cada seção, Início, Avisos,
 * Atendimento, Ajuda e as páginas que seguem abertas com o portal fora do ar:
 * Privacidade e dados, Minha filiação, Preferências de avisos e a Oposição
 * na casca — o que se refaz ao navegar), com o estado lido agora
 * no servidor. Se a casca leu outro, atualiza a casca uma vez
 * (router.refresh): o layout decide de novo, e aparece a manutenção, a faixa
 * do modo de consulta ou o portal de volta.
 *
 * O ref guarda o estado já pedido, não um "já fiz": depois da atualização a
 * casca passa a ler o mesmo e nada se repete; se o portal mudar de novo com
 * a página aberta, o estado novo pede outra atualização. Por isso não entra
 * em laço.
 */
export function AtualizarCascaSePortalMudou({ estado }: { estado: EstadoParte }) {
  const daCasca = useContext(EstadoDaCasca)
  const router = useRouter()
  const pedido = useRef<EstadoParte | null>(null)
  useEffect(() => {
    if (daCasca === null || daCasca === estado || pedido.current === estado) return
    pedido.current = estado
    router.refresh()
  }, [daCasca, estado, router])
  return null
}
