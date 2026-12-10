import { Building, HandCoins, Users } from "lucide-react"

import { Alternador } from "@/components/alternador"

/**
 * As sub-áreas da Diretoria: mandatos (e seus integrantes), instâncias e as
 * diárias — esta última só aparece para quem tem a permissão própria dela.
 */
export function AbasDiretoria({
  atual,
  comDiarias = false,
}: {
  atual: "mandatos" | "instancias" | "diarias"
  comDiarias?: boolean
}) {
  const abas = [
    { chave: "mandatos", rotulo: "Mandatos", href: "/painel/institucional/diretoria", icone: Users },
    { chave: "instancias", rotulo: "Instâncias", href: "/painel/institucional/diretoria/instancias", icone: Building },
    ...(comDiarias
      ? [
          {
            chave: "diarias" as const,
            rotulo: "Diárias",
            href: "/painel/institucional/diretoria/diarias",
            icone: HandCoins,
          },
        ]
      : []),
  ] as const
  return (
    <Alternador
      rotulo="Áreas da Diretoria"
      itens={abas.map(({ chave, rotulo, href, icone }) => ({ href, rotulo, icone, ativo: atual === chave }))}
    />
  )
}
