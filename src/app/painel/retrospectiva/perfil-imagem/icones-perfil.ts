/**
 * O desenho (SVG) dos ícones de perfil para a imagem gerada no servidor.
 * O componente do lucide é de cliente e o gerador de imagem não o executa;
 * aqui entra só a geometria de cada ícone, a mesma dos stories (../icones.ts).
 */
import { __iconNode as archive } from "lucide-react/dist/esm/icons/archive.mjs"
import { __iconNode as cog } from "lucide-react/dist/esm/icons/cog.mjs"
import { __iconNode as headset } from "lucide-react/dist/esm/icons/headset.mjs"
import { __iconNode as megaphone } from "lucide-react/dist/esm/icons/megaphone.mjs"
import { __iconNode as puzzle } from "lucide-react/dist/esm/icons/puzzle.mjs"
import { __iconNode as route } from "lucide-react/dist/esm/icons/route.mjs"

import type { PerfilId } from "@/lib/retrospectiva/config"

export type NoDeIcone = readonly (readonly [string, Record<string, string>])[]

export const DESENHO_PERFIL: Record<PerfilId, NoDeIcone> = {
  linha_de_frente: headset,
  guardiao_da_memoria: archive,
  voz_da_base: megaphone,
  pe_na_estrada: route,
  engrenagem: cog,
  curinga: puzzle,
}
