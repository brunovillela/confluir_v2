import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, FileWarning } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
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
import { PessoaNome } from "@/components/pessoa-nome"
import { CobrancaBadge } from "@/components/veiculos"
import { requirePermissao } from "@/lib/auth"
import {
  listarInfracoes,
  listarUsuariosAtivos,
  listarVeiculos,
  obterEmailsCopiaInfracoes,
} from "@/lib/db/veiculos"
import { fotosDosUsuarios } from "@/lib/db/fotos-usuarios"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"

import { CopiaAvisoForm, NovaInfracaoForm } from "./infracao-forms"
import { EstadoVazio } from "@/components/estado-vazio"

export const metadata: Metadata = { title: "Infrações de trânsito — Confluir" }

/** Teto de uma consulta do PostgREST; acima disso a tela avisa. */
const LIMITE = 1000

export default async function InfracoesPage() {
  const sessao = await requirePermissao("veiculos", ["veiculos_gestao", "veiculos_infracoes"])
  const gestor = podeAcessar(sessao.permissoes, "veiculos_gestao")
  // "Infrações" vê todas e registra; a cópia do aviso, a avaliação e as
  // ordens continuam com a Gestão de veículos.
  const verTodas = podeAcessar(sessao.permissoes, "veiculos_infracoes", ["veiculos_gestao"])

  const [infracoes, frota, usuarios, copia] = await Promise.all([
    verTodas
      ? listarInfracoes({ limite: LIMITE })
      : listarInfracoes({ condutorId: sessao.usuario.id, limite: LIMITE }),
    verTodas ? listarVeiculos({ situacao: "todos" }) : Promise.resolve([]),
    verTodas ? listarUsuariosAtivos() : Promise.resolve([]),
    verTodas ? obterEmailsCopiaInfracoes() : Promise.resolve({ disponivel: false, emails: [] }),
  ])
  // Só quem vê todas (Infrações ou Gestão) vê a coluna do condutor.
  const fotos = verTodas ? await fotosDosUsuarios(infracoes.map((i) => i.condutor_id)) : new Map<string, string>()

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/painel/veiculos">
            <ArrowLeft />
            Veículos
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          Infrações de trânsito
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          {verTodas
            ? "Multas da frota: notificação, justificativa, avaliação e cobrança"
            : "Suas infrações — apresente a justificativa quando notificado"}
        </p>
      </div>

      {verTodas && (
        <GrupoColapsavel
          titulo="Registrar infração"
          descricao="O aviso chega ao condutor por sino e e-mail, com cópia para os endereços configurados"
        >
          <NovaInfracaoForm
            veiculos={frota.map((v) => ({
              id: v.id,
              rotulo: `${v.placa ?? "s/ placa"} — ${v.marca_modelo ?? ""}`,
            }))}
            usuarios={usuarios.map((u) => ({ id: u.id, rotulo: u.nome }))}
            emailsCopia={copia.disponivel ? copia.emails : null}
          />
        </GrupoColapsavel>
      )}

      {gestor && (
        <GrupoColapsavel
          titulo="Configurar a cópia do aviso"
          descricao={
            !copia.disponivel
              ? // Falta rodar supabase/veiculos-infracoes-aviso.sql.
                "Ainda não ativada nesta instalação"
              : copia.emails.length
                ? `Cópia para ${copia.emails.join(", ")}`
                : "Sem cópia: só o infrator recebe o aviso"
          }
        >
          {copia.disponivel ? (
            <CopiaAvisoForm emails={copia.emails} />
          ) : (
            <p className="text-muted-foreground text-sm">
              {/* Falta rodar supabase/veiculos-infracoes-aviso.sql. */}
              A cópia do aviso ainda não está ativada nesta instalação (avise o
              suporte do Confluir). Até lá, o infrator continua recebendo o aviso
              normalmente.
            </p>
          )}
        </GrupoColapsavel>
      )}

      {infracoes.length >= LIMITE && (
        <Alert variant="warning">
          <AlertDescription>
            Mostrando as {LIMITE.toLocaleString("pt-BR")} infrações mais recentes; as mais antigas não aparecem nesta lista.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent>
          {infracoes.length === 0 ? (
            <EstadoVazio>
              <FileWarning className="mx-auto mb-2 size-5" />
              {verTodas
                ? "Nenhuma infração registrada."
                : "Você não tem infrações registradas."}
            </EstadoVazio>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Veículo</TableHead>
                  {verTodas && <TableHead>Condutor</TableHead>}
                  <TableHead>Gravidade</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Justificativa</TableHead>
                  <TableHead>Cobrança</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {infracoes.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell>
                      <Link
                        href={`/painel/veiculos/infracoes/${i.id}`}
                        className="text-primary whitespace-nowrap hover:underline"
                      >
                        {formatarData(i.infracao_data)}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {i.veiculoPlaca ?? "—"}
                    </TableCell>
                    {verTodas && (
                      <TableCell>
                        {i.condutorNome ? (
                          <PessoaNome nome={i.condutorNome} fotoUrl={i.condutor_id ? fotos.get(i.condutor_id) : null} />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                    )}
                    <TableCell>{i.infracao_tipo ?? "—"}</TableCell>
                    <TableCell className="max-w-72">
                      <span className="line-clamp-1">{i.descricao ?? "—"}</span>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {formatarMoeda(i.custo)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {i.justificativa_em
                        ? i.avaliadorNome
                          ? i.justificativa_sindical
                            ? "Aceita (sindical)"
                            : "Não sindical"
                          : "Aguardando avaliação"
                        : "Pendente"}
                    </TableCell>
                    <TableCell>
                      <CobrancaBadge situacao={i.cobranca_situacao} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {!verTodas && (
        <Alert variant="info">
          <AlertDescription>
            Infrações em atividade sindical são assumidas pelo sindicato; nas
            demais, o valor é descontado em contracheque ou nas diárias,
            conforme avaliação.
          </AlertDescription>
        </Alert>
      )}
    </>
  )
}
