import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink, FileText } from "lucide-react"

import { CartaoEditavel } from "@/components/cartao-editavel"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { NomeFiliado, podeAbrirCadastro } from "@/components/nome-filiado"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { formatarCpf } from "@/lib/cpf"
import { hashTexto } from "@/lib/db/assinatura-comum"
import { hojeSP } from "@/lib/db/comum"
import { somarDias } from "@/lib/db/ferias"
import { emailDoEscritorio, historicoDoEncaminhamento, obterEncaminhamento, textoDe, urlArquivoEncaminhamento } from "@/lib/db/juridico-encaminhamentos"
import { nomeEntidade } from "@/lib/db/organizacao"
import { podeVerAtendimento } from "@/lib/db/portal-atendimentos"
import { formatarData, formatarDataHora, formatarTelefone } from "@/lib/formato"
import { DIAS_COBRAR_RETORNO, MAX_TENTATIVAS_CPF, rotuloDesfecho, rotuloTipoPessoa, situacaoExibida } from "@/lib/juridico-encaminhamento"

import { CancelarForm, ConcluirForm, EncaminhamentoForm, EncaminharForm, ExcluirBotao, HistoricoForm, PedirAutorizacao, ProcessoForm, ReabrirBotao } from "../formularios"
import { opcoesDoFormulario } from "../opcoes"

export const metadata: Metadata = { title: "Encaminhamento — Confluir" }

const ROTULO_EVENTO = { sistema: "Registro", anotacao: "Anotação", retorno: "Retorno do escritório" } as const

export default async function EncaminhamentoPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("juridico_geral", ["juridico_gestao", "juridico_homologacoes"])
  const { id } = await params
  const e = await obterEncaminhamento(id)
  if (!e) notFound()

  const aberto = e.situacao === "aberto"
  const emCurso = e.situacao === "encaminhado" || e.situacao === "em_atendimento"
  const encerrado = !aberto && !emCurso
  const hoje = hojeSP()
  const [historico, opcoes, entidade, emailEscritorio, carta, termo] = await Promise.all([
    historicoDoEncaminhamento(id),
    aberto ? opcoesDoFormulario(e) : null,
    nomeEntidade(),
    aberto && e.autorizado_em ? emailDoEscritorio(e.escritorio_id) : null,
    urlArquivoEncaminhamento(e.carta_caminho),
    urlArquivoEncaminhamento(e.autorizacao_documento),
  ])
  const texto = e.autorizacao_texto ?? textoDe(e, entidade)
  const situacao = situacaoExibida(e, hoje)
  const linkVale = aberto && !e.autorizado_em && !e.autorizacao_recusada_em && !!e.autorizacao_expira_em && Date.parse(e.autorizacao_expira_em) > new Date().getTime()
  const linkBloqueado = e.autorizacao_tentativas >= MAX_TENTATIVAS_CPF
  const cobrarEm = somarDias(hoje, DIAS_COBRAR_RETORNO)

  const resumo = (
    <dl className="grid gap-4 sm:grid-cols-2">
      <Dado rotulo={rotuloTipoPessoa(e.pessoa_tipo)}>
        {e.pessoa_tipo === "filiado" ? <NomeFiliado id={e.filiado_id} nome={e.nome} vazio="(sem nome)" abre={podeAbrirCadastro(sessao.permissoes)} /> : e.nome}
      </Dado>
      <Dado rotulo="CPF">{e.cpf ? formatarCpf(e.cpf) : "Não informado"}</Dado>
      {e.pessoa_tipo === "dependente" && (
        <Dado rotulo="Dependente de">
          <NomeFiliado id={e.filiado_id} nome={e.filiadoNome} vazio="(sem nome)" abre={podeAbrirCadastro(sessao.permissoes)} /> ({e.parentesco})
        </Dado>
      )}
      <Dado rotulo="Telefone">{e.telefone ? formatarTelefone(e.telefone) : "—"}</Dado>
      <Dado rotulo="E-mail">{e.email ?? "—"}</Dado>
      <Dado rotulo="Escritório">{e.escritorio ?? "A escolher"}</Dado>
      <Dado rotulo="Empregador">{e.empregador ?? "—"}</Dado>
      <Dado rotulo="Área do direito">{e.area ?? "—"}</Dado>
      <Dado rotulo="Quem acompanha">{e.responsavel ?? "—"}</Dado>
      {e.relato && (
        <div className="sm:col-span-2">
          <Dado rotulo="Relato">
            <span className="whitespace-pre-line">{e.relato}</span>
          </Dado>
        </div>
      )}
    </dl>
  )

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/painel/juridico/encaminhamentos">
            <ArrowLeft />
            Encaminhamentos
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight break-words">{e.assunto}</h1>
            <p className="text-muted-foreground mt-1 text-xs">
              Aberto em {formatarData(e.created_at)}
              {e.encaminhado_em && <> · enviado em {formatarData(e.encaminhado_em)}</>}
              {e.cobrar_retorno_em && <> · cobrar retorno em {formatarData(e.cobrar_retorno_em)}</>}
              {e.encerrado_em && <> · encerrado em {formatarData(e.encerrado_em)}</>}
            </p>
          </div>
          <Badge variant={situacao.tom}>{situacao.rotulo}</Badge>
        </div>
      </div>

      {e.desfecho && (
        <Alert variant="info">
          <AlertDescription>
            {rotuloDesfecho(e.desfecho)}
            {e.desfecho_obs && `: ${e.desfecho_obs}`}
          </AlertDescription>
        </Alert>
      )}

      {/* O próximo passo primeiro. */}
      {aberto && !e.autorizado_em && (
        <Card>
          <CardContent className="grid gap-4">
            <div>
              <p className="font-medium">1. Pedir a autorização</p>
              <p className="text-muted-foreground mt-1 text-xs">Sem a autorização da pessoa, os dados dela não vão ao escritório.</p>
            </div>
            {e.autorizacao_recusada_em && (
              <Alert variant="warning">
                <AlertDescription>A pessoa respondeu que não autoriza, em {formatarDataHora(e.autorizacao_recusada_em)}. Um link novo permite responder de novo.</AlertDescription>
              </Alert>
            )}
            {linkVale && (
              <Alert variant={linkBloqueado ? "warning" : "info"}>
                <AlertDescription>
                  {linkBloqueado
                    ? "O link foi bloqueado depois de várias tentativas com CPF diferente. Confira o CPF do cadastro e gere outro."
                    : `Há um link esperando resposta, válido até ${formatarData(e.autorizacao_expira_em)}.`}
                </AlertDescription>
              </Alert>
            )}
            {texto ? (
              <>
                <PedirAutorizacao id={e.id} email={e.email} temCpf={!!e.cpf} textoLido={hashTexto(texto)} />
                <TextoAutorizacao texto={texto} titulo="Ver o texto que a pessoa vai ler" />
              </>
            ) : (
              <p className="text-sm">Escolha o escritório nos dados abaixo: a autorização diz a quem os dados vão.</p>
            )}
          </CardContent>
        </Card>
      )}

      {aberto && e.autorizado_em && (
        <Card>
          <CardContent className="grid gap-4">
            <div>
              <p className="font-medium">2. Enviar ao escritório</p>
              <p className="text-muted-foreground mt-1 text-xs">Depois do envio, os dados do encaminhamento não mudam mais.</p>
            </div>
            <EncaminharForm id={e.id} escritorio={e.escritorio ?? ""} email={emailEscritorio} pessoaEmail={e.email} cobrarEm={cobrarEm} hoje={hoje} />
          </CardContent>
        </Card>
      )}

      {aberto && opcoes ? (
        <CartaoEditavel titulo="Dados do encaminhamento" descricao={e.autorizado_em ? "Mudar o que a pessoa leu derruba a autorização dela." : undefined} resumo={resumo}>
          <EncaminhamentoForm
            opcoes={opcoes}
            inicial={{
              id: e.id,
              tipo: e.pessoa_tipo,
              filiado: e.filiado_id ? { id: e.filiado_id, nome_completo: e.filiadoNome, cpf: null, matricula_sindical: null, filiacao_condicao: null } : null,
              nome: e.pessoa_nome,
              cpf: e.pessoa_cpf,
              email: e.pessoa_email,
              telefone: e.pessoa_telefone,
              parentesco: e.parentesco,
              escritorioId: e.escritorio_id,
              empregadorId: e.empregador_id,
              area: e.area,
              assunto: e.assunto,
              relato: e.relato,
              responsavelId: e.responsavel_id,
            }}
          />
        </CartaoEditavel>
      ) : (
        <Card>
          <CardContent>{resumo}</CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="grid gap-3">
          <p className="font-medium">Documentos</p>
          <div className="flex flex-wrap gap-2">
            {carta ? (
              <LinkArquivo href={carta}>Carta enviada</LinkArquivo>
            ) : (
              aberto && e.escritorio && <LinkArquivo href={`/painel/juridico/encaminhamentos/${e.id}/carta`}>{e.autorizado_em ? "Ver a carta" : "Prévia da carta"}</LinkArquivo>
            )}
            {termo && <LinkArquivo href={termo}>Termo assinado</LinkArquivo>}
            {e.processo_id && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/painel/juridico/processos/${e.processo_id}`}>Processo judicial</Link>
              </Button>
            )}
            {e.atendimento_id && podeVerAtendimento(sessao.permissoes, "juridico") && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/painel/filiados/atendimentos/${e.atendimento_id}`}>Solicitação do portal</Link>
              </Button>
            )}
          </div>
          {e.autorizado_em && (
            <>
              <p className="text-muted-foreground text-xs">
                Autorizado em {formatarDataHora(e.autorizado_em)}, {e.autorizacao_forma === "link" ? "pelo link, com o CPF confirmado" : "em termo assinado"}.
              </p>
              {texto && <TextoAutorizacao texto={texto} titulo="Ver o texto autorizado" />}
            </>
          )}
        </CardContent>
      </Card>

      {!e.processo_id && e.encaminhado_em && e.situacao !== "cancelado" && (
        <GrupoColapsavel titulo="Virou processo" descricao="Ligue o processo judicial para acompanhar publicações, prazos e audiências">
          <ProcessoForm id={e.id} />
        </GrupoColapsavel>
      )}

      <Card>
        <CardContent className="grid gap-5">
          <p className="font-medium">Histórico</p>
          <GrupoColapsavel titulo={emCurso ? "Registrar retorno ou anotação" : "Registrar anotação"}>
            <HistoricoForm key={e.situacao} id={e.id} emCurso={emCurso} hoje={hoje} cobrarEm={cobrarEm} />
          </GrupoColapsavel>
          <ol className="grid gap-4">
            {historico.map((h) => (
              <li key={h.id} className="border-l-2 pl-4">
                <p className="text-muted-foreground text-xs">
                  {formatarDataHora(h.created_at)} · {ROTULO_EVENTO[h.tipo]}
                  {h.autor && ` · ${h.autor}`}
                </p>
                <p className="text-sm break-words whitespace-pre-line">{h.texto}</p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      {emCurso && (
        <GrupoColapsavel titulo="Concluir" descricao="Registre no que deu">
          <ConcluirForm id={e.id} />
        </GrupoColapsavel>
      )}
      {!encerrado && (
        <GrupoColapsavel titulo="Cancelar">
          <CancelarForm id={e.id} podeExcluir={aberto} />
        </GrupoColapsavel>
      )}
      {encerrado && (
        <div className="flex flex-wrap items-start gap-2">
          <ReabrirBotao id={e.id} />
          {!e.encaminhado_em && <ExcluirBotao id={e.id} />}
        </div>
      )}
    </>
  )
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  )
}

function TextoAutorizacao({ texto, titulo }: { texto: string; titulo: string }) {
  return (
    <details className="text-sm">
      <summary className="text-primary cursor-pointer text-xs hover:underline">{titulo}</summary>
      <p className="mt-2 rounded-lg border p-3 break-words whitespace-pre-line">{texto}</p>
    </details>
  )
}

function LinkArquivo({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button variant="outline" size="sm" asChild>
      <a href={href} target="_blank" rel="noopener noreferrer">
        <FileText />
        {children}
        <ExternalLink className="size-3.5" />
      </a>
    </Button>
  )
}
