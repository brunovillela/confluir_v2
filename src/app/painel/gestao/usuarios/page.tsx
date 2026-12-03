import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ShieldCheck, UserCheck, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { AvatarPessoa } from "@/components/pessoa-nome"
import { requirePermissao } from "@/lib/auth"
import { listarAcessos, previaOnboarding } from "@/lib/db/acessos"
import { administradoresEFatores, configSeguranca } from "@/lib/db/acessos-seguranca"
import { fotosDosUsuarios } from "@/lib/db/fotos-usuarios"

import { Exigir2faForm } from "./seguranca-forms"
import { ConcederAcesso, OnboardingLote } from "./usuarios-forms"

export const metadata: Metadata = { title: "Usuários e permissões — Confluir" }

export default async function UsuariosPage() {
  const sessao = await requirePermissao("permissoes", ["gestao_sistema"])
  const [acessos, previa, seguranca, admins] = await Promise.all([
    listarAcessos(),
    previaOnboarding(),
    configSeguranca(),
    administradoresEFatores().catch(() => []),
  ])
  const adminsSemFator = admins.filter((a) => a.ativo === false)
  const euSemFator = adminsSemFator.some((a) => a.usuarioId === String(sessao.usuario.id))
  const fotos = await fotosDosUsuarios(acessos.map((a) => a.id))

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/painel/gestao">
            <ArrowLeft />
            Gestão
          </Link>
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/painel/gestao/usuarios/revisao">
              <UserCheck />
              Revisão de acessos
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/painel/gestao/usuarios/quadro">
              <Users />
              Quadro da entidade
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/painel/gestao/usuarios/perfis">
              <ShieldCheck />
              Perfis de acesso
            </Link>
          </Button>
        </div>
      </div>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Usuários e permissões
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Quem tem perfil de acesso ao painel e o que cada um pode ver e editar
        </p>
      </div>

      <GrupoColapsavel titulo="Conceder acesso a uma pessoa">
        <ConcederAcesso />
      </GrupoColapsavel>

      <GrupoColapsavel
        titulo="Convidar funcionários em lote"
        descricao="Cria login e envia o convite de primeiro acesso aos funcionários do quadro"
        resumo={
          <Badge variant="secondary">{previa.aptos.length} aptos</Badge>
        }
      >
        <OnboardingLote
          emailOk={previa.emailConfigurado}
          aptos={previa.aptos}
          jaComLogin={previa.jaComLogin}
          semEmail={previa.semEmail}
        />
      </GrupoColapsavel>

      {seguranca.disponivel && (
        <div id="duas-etapas">
          <GrupoColapsavel
            titulo="Verificação em duas etapas dos administradores"
            descricao="Código do aplicativo autenticador além da senha, para quem administra o sistema"
            resumo={
              seguranca.exigir2faAdmins ? (
                <Badge className="bg-success text-success-foreground">Exigida</Badge>
              ) : adminsSemFator.length ? (
                <Badge variant="warning">{adminsSemFator.length} sem o aplicativo</Badge>
              ) : (
                <Badge variant="secondary">Opcional</Badge>
              )
            }
          >
            <div className="grid gap-4">
              {admins.length > 0 && (
                <ul className="grid gap-1 text-sm">
                  {admins.map((a) => (
                    <li key={a.usuarioId} className="flex flex-wrap items-center justify-between gap-2 border-b py-1 last:border-0">
                      <Link href={`/painel/gestao/usuarios/${a.usuarioId}`} className="hover:underline">
                        {a.nome}
                      </Link>
                      {a.ativo === true ? (
                        <Badge className="bg-success text-success-foreground">Ativa</Badge>
                      ) : a.ativo === false ? (
                        <Badge variant="secondary">Não cadastrada</Badge>
                      ) : (
                        <Badge variant="outline">Não foi possível conferir</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <Exigir2faForm exigir={seguranca.exigir2faAdmins} semFator={adminsSemFator.length} euSemFator={euSemFator} />
              <p className="text-muted-foreground text-xs">
                Cada pessoa cadastra o aplicativo em Meu perfil → Segurança da conta. Quem perder o celular tem a verificação redefinida na ficha
                (o administrador entra só com a senha e cadastra outro na hora).
              </p>
            </div>
          </GrupoColapsavel>
        </div>
      )}

      <Card>
        <CardContent>
          {acessos.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-sm">
              <ShieldCheck className="mx-auto mb-2 size-5" />
              Nenhum acesso concedido ainda.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pessoa</TableHead>
                  <TableHead>E-mail</TableHead>
                  <TableHead>Permissões</TableHead>
                  <TableHead>Login</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {acessos.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-start gap-2.5">
                      <AvatarPessoa nome={a.nome} fotoUrl={fotos.get(a.id)} className="mt-0.5" />
                      <div className="min-w-0">
                      <Link
                        href={`/painel/gestao/usuarios/${a.id}`}
                        className="text-primary hover:underline"
                      >
                        {a.nome ?? "(sem nome)"}
                      </Link>
                      {a.ehAdmin && (
                        <Badge variant="secondary" className="ml-2">
                          admin
                        </Badge>
                      )}
                      {a.contaFuncao && (
                        <>
                          <Badge variant="outline" className="ml-2">
                            conta de função
                          </Badge>
                          <span className="text-muted-foreground block text-xs font-normal">
                            {a.ocupanteAtual
                              ? `No posto: ${a.ocupanteAtual}`
                              : "Ninguém registrado no posto hoje"}
                          </span>
                        </>
                      )}
                      </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{a.email ?? "—"}</TableCell>
                    <TableCell className="tabular-nums text-sm">
                      {a.totalPermissoes}
                    </TableCell>
                    <TableCell>
                      {a.temLogin ? (
                        <Badge variant="outline" className="border-success/40 text-success-fg">
                          Ativo
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          Sem login
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-xs">
        O login (conta de acesso) é uma etapa à parte da integração — aqui se
        define o perfil de permissões. “Sem login” = perfil pronto, mas a pessoa
        ainda não pode entrar.
      </p>
    </>
  )
}
