import type { Metadata } from "next"

import { Landing } from "./landing"
import "./site.css"

export const metadata: Metadata = {
  title: "Confluir — O dia inteiro do sindicato, numa fila só",
  description:
    "Gestão para sindicatos em 16 módulos: filiados, financeiro, pessoal, frota, saúde, jurídico e votação online, com portal do associado e área do hotel parceiro.",
}

export default function SitePage() {
  return <Landing />
}
