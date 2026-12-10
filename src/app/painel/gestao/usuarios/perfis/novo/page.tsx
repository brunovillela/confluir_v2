import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"

import { PerfilForm } from "../perfil-forms"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

export const metadata: Metadata = { title: "Novo perfil — Confluir" }

export default async function NovoPerfilPage() {
  await requirePermissao("permissoes", ["gestao_sistema"])

  return (
    <>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/painel/gestao/usuarios/perfis">
            <ArrowLeft />
            Perfis de acesso
          </Link>
        </Button>
      </div>
      <CabecalhoPagina titulo="Novo perfil">
        Depois de criar, você escolhe as permissões que ele concede.
      </CabecalhoPagina>
      <Card>
        <CardContent className="pt-6">
          <PerfilForm />
        </CardContent>
      </Card>
    </>
  )
}
