import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Plus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { convidadoEditavelPeloCusteio } from "@/lib/db/custeio"
import { listarContatos, type ContaBancaria } from "@/lib/db/fornecedores"
import { formatarCnpjCpf } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { ContaForm, ContatoForm } from "@/app/painel/compras/fornecedores/fornecedor-forms"
import { TrilhaPropria } from "@/components/layout/trilha-rotulos"
import { tenantAtual } from "@/lib/tenant"

import { salvarContaConvidadoAction, salvarContatoConvidadoAction } from "../../actions"

export const metadata: Metadata = { title: "Convidado — Confluir" }

/**
 * Corrigir o convidado pelo custeio (21/12/2026): contato e contas do
 * cadastro de fornecedores, para quem lança custeio sem a permissão de
 * Aquisição. Só abre o convidado de um custeio que a pessoa vê.
 */
export default async function ConvidadoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ contato?: string; conta?: string; salvo?: string; voltar?: string }>
}) {
  const sessao = await requirePermissao("custeio_institucional_edicao")
  const { id } = await params
  const brutos = await searchParams
  const convidado = await convidadoEditavelPeloCusteio(id, String(sessao.usuario.id), sessao.permissoes)
  if (!convidado) notFound()

  const admin = await createAdminClient()
  const [contatos, { data: contasBrutas }] = await Promise.all([
    listarContatos(id),
    admin
      .from("dados_bancarios")
      .select("*")
      .eq("fornecedor_id", id)
      .is("arquivada_em", null)
      .order("created_at", { ascending: true }),
  ])
  const contas = (contasBrutas ?? []) as ContaBancaria[]
  const voltar = brutos.voltar && /^[0-9a-f-]{36}$/i.test(brutos.voltar) ? brutos.voltar : null
  // Código do custeio de origem para a trilha (a lista antiga de convidados
  // não existe mais: o degrau "Convidados" levava ao cadastro de um novo).
  const { data: origem } = voltar
    ? await admin
        .from("institucional_custeios")
        .select("codigo")
        .eq("id", voltar)
        .eq("emp_proprietaria_id", await tenantAtual())
        .maybeSingle()
    : { data: null }
  const aqui = `/painel/institucional/custeios/convidados/${id}${voltar ? `?voltar=${voltar}` : ""}`
  const com = (p: string) => `${aqui}${voltar ? "&" : "?"}${p}`
  const contatoParam = brutos.contato ?? ""
  const contaParam = brutos.conta ?? ""

  return (
    <>
      <TrilhaPropria
        degraus={[
          { titulo: "Institucional", href: "/painel/institucional" },
          { titulo: "Custeio institucional", href: "/painel/institucional/custeios" },
          ...(voltar
            ? [{ titulo: origem?.codigo ? String(origem.codigo) : "Custeio", href: `/painel/institucional/custeios/${voltar}` }]
            : []),
          { titulo: convidado.nome, href: `/painel/institucional/custeios/convidados/${id}` },
        ]}
      />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={voltar ? `/painel/institucional/custeios/${voltar}` : "/painel/institucional/custeios"}>
            <ArrowLeft />
            {voltar ? "Custeio" : "Custeio institucional"}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">{convidado.nome}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Convidado{convidado.cpf ? ` · CPF ${formatarCnpjCpf(convidado.cpf)}` : ""} · cadastro de fornecedores (pessoa física).
          Aqui se corrigem o contato e as contas; nome, CPF e contas a arquivar ficam em Aquisição → Fornecedores.
        </p>
      </div>

      {brutos.salvo === "1" && (
        <Alert variant="success">
          <AlertDescription>Convidado atualizado. Os próximos pagamentos já usam os dados novos.</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Contato</CardTitle>
              {contatos !== null && contatoParam !== "novo" && (
                <Button variant="outline" size="sm" asChild>
                  <Link href={com("contato=novo")}>
                    <Plus />
                    Adicionar
                  </Link>
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            {(contatos ?? []).length === 0 && contatoParam !== "novo" && (
              <p className="text-muted-foreground text-sm">Nenhum contato cadastrado.</p>
            )}
            {(contatos ?? []).map((c) =>
              contatoParam === c.id ? (
                <ContatoForm key={c.id} fornecedorId={id} contato={c} aoCancelarHref={aqui} acao={salvarContatoConvidadoAction} />
              ) : (
                <div key={c.id} className="border-border flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {c.nome}
                      {c.principal && <span className="text-muted-foreground font-normal"> · principal</span>}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {[c.telefone, c.email, c.observacao].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={com(`contato=${c.id}`)}>Editar</Link>
                  </Button>
                </div>
              )
            )}
            {contatos !== null && contatoParam === "novo" && (
              <ContatoForm fornecedorId={id} aoCancelarHref={aqui} acao={salvarContatoConvidadoAction} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Contas e Pix</CardTitle>
              {contaParam !== "novo" && (
                <Button variant="outline" size="sm" asChild>
                  <Link href={com("conta=novo")}>
                    <Plus />
                    Adicionar
                  </Link>
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            {contas.length === 0 && contaParam !== "novo" && (
              <p className="text-muted-foreground text-sm">Nenhuma conta cadastrada.</p>
            )}
            {contas.map((c) =>
              contaParam === c.id ? (
                <ContaForm
                  key={c.id}
                  fornecedorId={id}
                  documentoPadrao={convidado.cpf}
                  conta={c}
                  aoCancelarHref={aqui}
                  acao={salvarContaConvidadoAction}
                />
              ) : (
                <div key={c.id} className="border-border flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {c.banco ?? (c.pix ? "Pix" : "(sem banco)")}
                      {c.tipo_conta && <span className="text-muted-foreground font-normal"> · {c.tipo_conta}</span>}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {[
                        c.agencia && `ag. ${c.agencia}`,
                        c.conta && `conta ${c.conta}`,
                        c.pix && `Pix${c.pix_tipo ? ` (${c.pix_tipo})` : ""} ${c.pix}`,
                        c.favorecido && `favorecido ${c.favorecido}`,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={com(`conta=${c.id}`)}>Editar</Link>
                  </Button>
                </div>
              )
            )}
            {contaParam === "novo" && (
              <ContaForm fornecedorId={id} documentoPadrao={convidado.cpf} aoCancelarHref={aqui} acao={salvarContaConvidadoAction} />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
