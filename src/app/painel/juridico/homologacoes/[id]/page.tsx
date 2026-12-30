import type { Metadata } from "next"
import { podeAbrirCadastro } from "@/components/nome-filiado"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink, FileText, Send } from "lucide-react"

import { CartaoEditavel } from "@/components/cartao-editavel"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { formatarCpf } from "@/lib/cpf"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { obterHomologacao, urlParecer, type Homologacao } from "@/lib/db/juridico"
import { hojeSP } from "@/lib/db/comum"
import { candidatosDaHomologacao, listarIrregularidades, listarVerbas, modoDesfiliacao } from "@/lib/db/juridico-homologacao"
import { formatarCnpjCpf, formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import {
  decidirAutomatica,
  diferencaVerba,
  FALECIMENTO,
  prazoRescisao,
  rotuloIrregularidade,
  rotuloResultado,
  rotuloVerba,
  totaisVerbas,
  type Candidato,
  type ModoDesfiliacao,
} from "@/lib/juridico-homologacao"

import { DecidirDesfiliacao, DesfazerDecisao } from "../../../filiados/homologacoes/formularios"
import { AcoesIrregularidade, NovaIrregularidadeForm, VerbasForm } from "../conferencia"
import { EditarHomologacaoForm } from "../homologacao-forms"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

export const metadata: Metadata = { title: "Homologação — Confluir" }

export default async function HomologacaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ salvo?: string; parecer?: string; desfiliacao?: string }>
}) {
  const sessao = await requirePermissao("juridico_geral", [
    "juridico_gestao",
    "juridico_homologacoes",
  ])

  const { id } = await params
  const { salvo, parecer, desfiliacao } = await searchParams

  const [h, fontes] = await Promise.all([
    obterHomologacao(id),
    listarFontesPagadoras(),
  ])
  if (!h) notFound()
  const [verbas, irregularidades, modo, candidatos] = await Promise.all([
    listarVerbas(id),
    listarIrregularidades(id),
    modoDesfiliacao(),
    candidatosDaHomologacao(id),
  ])
  const totais = totaisVerbas(verbas)
  const prazo = prazoRescisao(h)

  const parecerUrl = await urlParecer(h.parecer_url)

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/painel/juridico/homologacoes">
            <ArrowLeft />
            Homologações
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <CabecalhoPagina titulo={<>{h.trabalhador ?? "Trabalhador não informado"}</>}>
            Rescisão homologada em {formatarData(h.data)}
          </CabecalhoPagina>
          <div className="flex flex-wrap items-center gap-2">
          {h.filiado ? (
            <Badge variant="secondary" asChild={Boolean(h.filiado_id && podeAbrirCadastro(sessao.permissoes))}>
              {h.filiado_id && podeAbrirCadastro(sessao.permissoes) ? (
                <Link href={`/painel/filiados/${h.filiado_id}`} title="Abrir o cadastro">Filiado · abrir cadastro</Link>
              ) : (
                "Filiado"
              )}
            </Badge>
          ) : (
            <Badge variant="outline">Não-filiado</Badge>
          )}
          <Button variant="outline" size="sm" asChild>
            <Link href={`/painel/juridico/encaminhamentos/novo?homologacao=${h.id}`}>
              <Send />
              Encaminhar a um escritório
            </Link>
          </Button>
          </div>
        </div>
      </div>

      {salvo && (
        <Alert variant="success">
          <AlertDescription>Homologação salva com sucesso.</AlertDescription>
        </Alert>
      )}
      {parecer === "falhou" && (
        <Alert variant="destructive">
          <AlertDescription>
            A homologação foi salva, mas o parecer não subiu. Anexe o PDF de novo na
            edição abaixo — não cadastre a homologação outra vez.
          </AlertDescription>
        </Alert>
      )}

      {desfiliacao === "feita" && h.desfiliacao_situacao === "efetivada" && (
        <Alert>
          <AlertDescription>O vínculo com a empresa foi encerrado pela regra automática da entidade. Veja o cartão Filiação, abaixo.</AlertDescription>
        </Alert>
      )}
      {desfiliacao === "falhou" && (
        <Alert variant="warning">
          <AlertDescription>
            A homologação foi salva, mas a desfiliação automática não aconteceu. O caso continua como proposta para a Filiação decidir.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Dado rotulo="Data da homologação" valor={formatarData(h.data)} />
            <Dado
              rotulo="Data da demissão"
              valor={h.data_demissao ? formatarData(h.data_demissao) : "—"}
            />
            <Dado rotulo="Motivo da rescisão" valor={h.motivo ?? "—"} />
            <Dado rotulo="Empregador" valor={h.empregador ?? "—"} />
            <Dado
              rotulo="CPF do trabalhador"
              valor={h.cpf ? formatarCpf(h.cpf) : "—"}
            />
            <Dado
              rotulo="Vínculo"
              valor={h.filiado ? "Filiado ao sindicato" : "Não-filiado"}
            />
            <Dado rotulo="Resultado" valor={rotuloResultado(h.resultado) ?? "—"} />
            <Dado rotulo="Prazo do pagamento e dos documentos" valor={prazo ? `${formatarData(prazo.limite)} (10 dias depois da demissão)` : "Informe a data da demissão"} />
            <Dado rotulo="Verbas pagas em" valor={comAtraso(h.data_pagamento, prazo?.atrasoPagamento)} />
            <Dado rotulo="Documentos entregues em" valor={comAtraso(h.data_entrega_documentos, prazo?.atrasoDocumentos)} />
            {h.ressalvas && (
              <div className="sm:col-span-2">
                <Dado rotulo={h.resultado === "recusada" ? "Por que não foi homologada" : "Ressalvas"} valor={h.ressalvas} />
              </div>
            )}
            {h.observacoes && (
              <div className="sm:col-span-2">
                <Dado rotulo="Observações" valor={h.observacoes} />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="grid gap-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              <FileText className="text-muted-foreground size-4" />
              Parecer jurídico
            </p>
            {parecerUrl ? (
              <Button variant="outline" size="sm" asChild>
                <a href={parecerUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink />
                  Abrir parecer
                </a>
              </Button>
            ) : (
              <p className="text-muted-foreground text-sm">
                Nenhum parecer anexado. Use a edição abaixo para enviar um PDF.
              </p>
            )}
            <div className="text-muted-foreground mt-2 grid gap-1 text-xs">
              {h.registradoPor && <p>Registrado por {h.registradoPor}</p>}
              {h.created_at && (
                <p>Cadastrado em {formatarDataHora(h.created_at)}</p>
              )}
              {h.updated_at && h.updated_at !== h.created_at && (
                <p>Atualizado em {formatarDataHora(h.updated_at)}</p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <CartaoEditavel
        titulo="Verbas rescisórias"
        descricao="O que a empresa pôs no termo e o que vocês apuraram como devido"
        resumo={
          verbas.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhuma verba registrada. Clique no lápis para informar.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Verba</TableHead>
                    <TableHead className="text-right">No termo</TableHead>
                    <TableHead className="text-right">Devido</TableHead>
                    <TableHead className="text-right">Faltou</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {verbas.map((v, i) => (
                    <TableRow key={i}>
                      <TableCell>{[rotuloVerba(v.verba) ?? v.verba, v.descricao].filter(Boolean).join(": ")}</TableCell>
                      <TableCell className="text-right tabular-nums">{valor(v.valor_termo)}</TableCell>
                      <TableCell className="text-right tabular-nums">{valor(v.valor_devido)}</TableCell>
                      <TableCell className="text-right tabular-nums">{valor(diferencaVerba(v))}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="font-medium">
                    <TableCell>Total</TableCell>
                    <TableCell className="text-right tabular-nums">{formatarMoeda(totais.termo)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatarMoeda(totais.devido)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatarMoeda(totais.diferenca)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )
        }
      >
        <VerbasForm homologacaoId={h.id} verbas={verbas} />
      </CartaoEditavel>

      <Card>
        <CardContent className="grid gap-4">
          <div>
            <p className="font-medium">Irregularidades</p>
            <p className="text-muted-foreground mt-0.5 text-sm">O que a empresa fez de errado nesta rescisão e no que deu</p>
          </div>
          {irregularidades.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhuma irregularidade registrada.</p>
          ) : (
            <ul className="grid gap-3">
              {irregularidades.map((i) => (
                <li key={i.id} className="grid gap-1.5 border-b pb-3 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{rotuloIrregularidade(i.tipo) ?? i.tipo}</span>
                    <Badge variant={i.situacao === "aberta" ? "destructive" : "secondary"}>
                      {i.situacao === "aberta" ? "Em aberto" : i.situacao === "resolvida" ? "Resolvida" : "Sem solução"}
                    </Badge>
                    {i.valor_estimado !== null && <span className="text-muted-foreground">Estimado: {formatarMoeda(i.valor_estimado)}</span>}
                    {i.valor_recuperado !== null && <span className="text-muted-foreground">Recuperado: {formatarMoeda(i.valor_recuperado)}</span>}
                  </div>
                  {i.detalhe && <p className="text-sm whitespace-pre-wrap">{i.detalhe}</p>}
                  {i.situacao !== "aberta" && (
                    <p className="text-muted-foreground text-sm">
                      Encerrada em {formatarData(i.resolvida_em)}
                      {i.resolucao ? `: ${i.resolucao}` : ""}
                    </p>
                  )}
                  <AcoesIrregularidade homologacaoId={h.id} id={i.id} aberta={i.situacao === "aberta"} />
                </li>
              ))}
            </ul>
          )}
          <details>
            <summary className="text-primary cursor-pointer text-sm">Registrar irregularidade</summary>
            <div className="mt-3">
              <NovaIrregularidadeForm homologacaoId={h.id} />
            </div>
          </details>
        </CardContent>
      </Card>

      {h.filiado_id && (
        <CartaoFiliacao h={h} modo={modo} candidatos={candidatos} podeDecidir={sessao.permissoes.filiacao_gestao === true} />
      )}

      <CartaoEditavel
        titulo="Editar homologação"
        descricao="Corrija os dados da rescisão ou anexe o parecer jurídico"
        resumo={
          <p className="text-muted-foreground text-sm">
            Clique no lápis para alterar datas, motivo, empregador,
            identificação do trabalhador ou o parecer.
          </p>
        }
      >
        <EditarHomologacaoForm
          buscaFiliadoEndpoint="/painel/juridico/homologacoes/busca-filiado"
          fontes={fontes.map((f) => ({ id: f.id, rotulo: nomeFonte(f) }))}
          inicial={{
            id: h.id,
            data: h.data,
            data_demissao: h.data_demissao,
            motivo: h.motivo,
            fonte_pg_id: h.fonte_pg_id,
            observacoes: h.observacoes,
            filiadoInicial: h.filiado_id
              ? {
                  id: h.filiado_id,
                  nome_completo: h.trabalhador,
                  cpf: h.cpf,
                  matricula_sindical: null,
                  filiacao_condicao: null,
                }
              : null,
            trabalhador_nome: h.trabalhador_nome,
            trabalhador_cpf: h.trabalhador_cpf,
            temParecer: Boolean(h.parecer_url),
            resultado: h.resultado,
            ressalvas: h.ressalvas,
            data_pagamento: h.data_pagamento,
            data_entrega_documentos: h.data_entrega_documentos,
          }}
        />
      </CartaoEditavel>
    </>
  )
}

const valor = (v: number | null) => (v === null ? "—" : formatarMoeda(v))

function comAtraso(data: string | null, atraso: number | null | undefined): string {
  if (!data) return "—"
  if (atraso === null || atraso === undefined) return formatarData(data)
  return `${formatarData(data)} (${atraso === 0 ? "no prazo" : atraso === 1 ? "1 dia de atraso" : `${atraso} dias de atraso`})`
}

/** O que a homologação fez, ou pode fazer, com a filiação da pessoa. */
function CartaoFiliacao({
  h,
  modo,
  candidatos,
  podeDecidir,
}: {
  h: Homologacao
  modo: ModoDesfiliacao
  candidatos: Candidato[]
  podeDecidir: boolean
}) {
  const hoje = hojeSP()
  const automatica = modo === "automatica" ? decidirAutomatica({ ...h, legado: Boolean(h.bubble_id) }, candidatos) : null
  const quem = h.desfiliacaoPor ? ` por ${h.desfiliacaoPor}` : ""
  const quando = h.desfiliacao_decidida_em ? ` em ${formatarDataHora(h.desfiliacao_decidida_em)}` : ""
  return (
    <Card>
      <CardContent className="grid gap-3">
        <p className="font-medium">Filiação</p>
        {h.desfiliacao_situacao ? (
          <>
            <p className="text-sm">
              {h.desfiliacao_situacao === "efetivada"
                ? `O vínculo com ${h.empregador ?? "a empresa"} foi encerrado em ${formatarData(h.desfiliacao_data)}, ${
                    h.desfiliacao_modo === "automatica" ? `pela regra automática, ao salvar a homologação${quem}` : `com a confirmação dada${quem}`
                  }${quando}.`
                : `O vínculo continua aberto, por decisão registrada${quem}${quando}.`}
            </p>
            {h.desfiliacao_obs && <p className="text-muted-foreground text-sm">{h.desfiliacao_obs}</p>}
            {podeDecidir && <DesfazerDecisao id={h.id} efetivada={h.desfiliacao_situacao === "efetivada"} />}
          </>
        ) : modo === "desligada" ? (
          <p className="text-muted-foreground text-sm">A entidade escolheu não mexer na filiação a partir das homologações.</p>
        ) : h.data_demissao && h.data_demissao > hoje ? (
          <p className="text-muted-foreground text-sm">O contrato ainda não terminou. A proposta de encerrar o vínculo aparece a partir de {formatarData(h.data_demissao)}.</p>
        ) : candidatos.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {h.fonte_pg_id
              ? "A pessoa não tem vínculo aberto com esta empresa que tenha começado antes da demissão. Nada a encerrar."
              : "Informe o empregador para saber se há vínculo a encerrar."}
          </p>
        ) : (
          <>
            <p className="text-sm">
              O vínculo com {h.empregador ?? "a empresa"} continua aberto.
              {automatica && !automatica.agir && ` A regra automática não agiu: ${automatica.porque}`}
            </p>
            {podeDecidir ? (
              <DecidirDesfiliacao id={h.id} dataDemissao={h.data_demissao} hoje={hoje} falecimento={h.motivo === FALECIMENTO} candidatos={candidatos} />
            ) : (
              <p className="text-muted-foreground text-sm">Quem tem a Gestão da filiação decide se ele é encerrado.</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{rotulo}</p>
      <p className="mt-0.5 text-sm whitespace-pre-wrap">{valor}</p>
    </div>
  )
}

function nomeFonte(f: {
  nome_fantasia: string | null
  nome_razao: string | null
  cnpj_cpf: string | null
}): string {
  const nome = f.nome_fantasia ?? f.nome_razao ?? "(sem nome)"
  return f.cnpj_cpf ? `${nome} — ${formatarCnpjCpf(f.cnpj_cpf)}` : nome
}
