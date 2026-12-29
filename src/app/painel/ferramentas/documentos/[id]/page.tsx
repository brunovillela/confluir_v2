import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Archive, ArchiveRestore, BellRing, CalendarClock, ArrowLeft, Check, FileText, FilePen, Lock, Pencil, Settings2, Undo2, X } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { SeloVersao, Validade } from "@/components/documentos/selo-documento"
import { EstadoVazio } from "@/components/estado-vazio"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { usuariosDoPainel } from "@/lib/db/auditoria"
import {
  acessosDoDocumento,
  historicoDoDocumento,
  listarCategoriasDocumentos,
  obterDocumento,
  tarefasDoProcedimento,
  type DetalheDocumento,
  type VersaoDocumento,
} from "@/lib/db/documentos"
import { hojeSP } from "@/lib/db/comum"
import { acessoAoDocumento } from "@/lib/db/documentos-acesso"
import { quadroDeLeitura, type QuadroDeLeitura } from "@/lib/db/documentos-ciencia"
import {
  aprovadorDaRevisao,
  departamentosParaDocumento,
  numeroAConfirmar,
  procedimentoDaRevisao,
  recusaDeEditar,
} from "@/lib/db/documentos-controlados"
import { treinamentoDaEspecificacao } from "@/lib/db/documentos-especificacao"
import { descarteSuspenso } from "@/lib/db/documentos-guarda"
import { fontesAlteradas, type FonteAlterada } from "@/lib/db/documentos-fontes"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { documentosARevisar } from "@/lib/db/documentos-regras"
import { numeroRevisao, ROTULO_EVENTO, ROTULO_SITUACAO_DOCUMENTO, rotuloTipo, valeDesde } from "@/lib/documentos-constantes"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"

import {
  abrirRevisaoAction,
  conferirFonteAction,
  acompanharTreinamentoAction,
  arquivarDocumentoAction,
  cobrarLeituraAction,
  definirExibicaoAction,
  mudarVersaoAction,
  retirarAcessoAction,
  retirarDaAprovacaoAction,
} from "../actions"
import { NumeroForm } from "../controlado-forms"
import { liberarDescarteAction, suspenderDescarteAction } from "../guarda/actions"
import { DocumentoForm, IncluirAcessoForm, NovaVersaoForm } from "../documento-forms"

export const metadata: Metadata = { title: "Documento — Confluir" }

const BASE = "/painel/ferramentas/documentos"

function Voltar({ href, rotulo }: { href: string; rotulo: string }) {
  return (
    <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
      <Link href={href}>
        <ArrowLeft />
        {rotulo}
      </Link>
    </Button>
  )
}

function AbrirPdf({ versaoId, principal = false }: { versaoId: string; principal?: boolean }) {
  return (
    <Button variant={principal ? "default" : "outline"} size="sm" asChild>
      <a href={`/painel/perfil/documentos/arquivo/${versaoId}`} target="_blank" rel="noopener noreferrer">
        <FileText />
        Abrir PDF
      </a>
    </Button>
  )
}

function nomeDaVersao(v: VersaoDocumento, controlado: boolean): string {
  if (controlado) return `Revisão ${numeroRevisao(v.revisao)}`
  return v.nome ?? (v.criadoEm ? `Versão de ${formatarData(v.criadoEm)}` : "Versão sem nome")
}

export default async function DocumentoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ editar?: string; salvo?: string; erroArquivo?: string; versao?: string; enviado?: string }>
}) {
  const sessao = await requirePermissao("ferramentas_documentos", ["ferramentas_documentos_edicao", "ferramentas_documentos_gestao"])
  const edita = podeAcessar(sessao.permissoes, "ferramentas_documentos_edicao")
  const gestao = podeAcessar(sessao.permissoes, "ferramentas_documentos_gestao")
  const veTarefas = podeAcessar(sessao.permissoes, "ferramentas_tarefas", ["ferramentas_demandas"])
  const { id } = await params
  const brutos = await searchParams

  const acesso = await acessoAoDocumento(String(sessao.usuario.id), id)
  if (!acesso.existe || (!acesso.abre && !gestao)) notFound()
  const doc = await obterDocumento(id)
  if (!doc) notFound()
  const aqui = `${BASE}/${id}`
  const numero = gestao && doc.controlado && doc.situacao === "ativo" ? await numeroAConfirmar(id) : null
  const formNumero = numero && (
    <Card>
      <CardContent>
        <NumeroForm documentoId={id} versaoId={numero.versaoId} numero={numero.numero} codigo={numero.codigo} />
      </CardContent>
    </Card>
  )

  // Restrito para esta pessoa: a gestão só vê o título e quem tem acesso.
  if (!acesso.abre) {
    return (
      <>
        <div>
          <Voltar href={BASE} rotulo="Documentos" />
          <h1 className="text-2xl font-semibold tracking-tight">{doc.documento ?? "(sem nome)"}</h1>
        </div>
        <Alert>
          <Lock />
          <AlertDescription>
            Este documento é de acesso restrito e você não está na lista de quem pode abri-lo. Como gestão, você cuida de quem tem acesso.
          </AlertDescription>
        </Alert>
        {formNumero}
        <QuemVe doc={doc} />
      </>
    )
  }
  // Quem pode mexer no documento controlado: a permissão e a regra da entidade.
  const recusa = doc.controlado ? await recusaDeEditar(id, String(sessao.usuario.id), { edita, gestao }) : null
  const escreve = doc.controlado ? recusa === null : edita

  if (brutos.editar === "1" && escreve) {
    return (
      <>
        <div>
          <Voltar href={aqui} rotulo="Documento" />
          <h1 className="text-2xl font-semibold tracking-tight">Editar documento</h1>
        </div>
        <Card>
          <CardContent>
            <DocumentoForm
              documento={{ id: doc.id, documento: doc.documento, categoriaIds: doc.categoriaIds, controlado: doc.controlado }}
              categorias={await listarCategoriasDocumentos()}
              aoCancelarHref={aqui}
            />
          </CardContent>
        </Card>
      </>
    )
  }

  const ativo = doc.situacao === "ativo"
  const vigente = doc.versoes.find((v) => v.situacao === "vigente")
  const desde = vigente?.vigenciaInicio ? valeDesde(vigente.vigenciaInicio, vigente.vigenteDesde, hojeSP()) : null
  const aberta = doc.versoes.find((v) => v.situacao === "rascunho" || v.situacao === "em_aprovacao" || v.situacao === "aguardando_assinatura")
  const programada = doc.versoes.find((v) => v.situacao === "programada")
  const anteriores = doc.versoes.filter((v) => v !== vigente && v !== aberta && v !== programada)
  const usuarioId = String(sessao.usuario.id)
  const [tarefas, historico, quem, revisar, leitura, procedimento, mudancas, treinamento, suspenso] = await Promise.all([
    tarefasDoProcedimento(id),
    historicoDoDocumento(id),
    aberta ? aprovadorDaRevisao(id) : null,
    doc.controlado && !doc.norteador && ativo && vigente ? documentosARevisar(id).then((r) => r[0] ?? null) : null,
    doc.controlado && ativo && vigente && (edita || gestao) ? quadroDeLeitura(id) : null,
    doc.controlado && !doc.norteador && vigente ? procedimentoDaRevisao(vigente.id) : null,
    doc.controlado && ativo && escreve ? createAdminClient().then(async (c) => fontesAlteradas(c, await tenantAtual(), id)) : [],
    doc.tipo === "especificacao_treinamento" ? treinamentoDaEspecificacao(id) : null,
    gestao && !doc.controlado ? descarteSuspenso(id) : null,
  ])
  const minhaVez =
    aberta?.situacao === "em_aprovacao"
      ? (quem?.aprovador.decisores.includes(usuarioId) ?? false)
      : aberta?.situacao === "aguardando_assinatura" && (quem?.assinantes?.ids.includes(usuarioId) ?? false)
  const ids = (v: VersaoDocumento) => ({ documento_id: doc.id, versao_id: v.id })

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Voltar href={BASE} rotulo="Documentos" />
          <h1 className="text-2xl font-semibold tracking-tight">{doc.documento ?? "(sem nome)"}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {doc.controlado && (
              <span className="text-muted-foreground mr-1 text-sm">{[rotuloTipo(doc.tipo), doc.codigo].filter(Boolean).join(" · ")}</span>
            )}
            {!ativo && <Badge variant="outline">{ROTULO_SITUACAO_DOCUMENTO[doc.situacao]}</Badge>}
            {doc.restrito && (
              <Badge variant="warning">
                <Lock />
                Acesso restrito
              </Badge>
            )}
            {doc.categorias.map((c) => (
              <Badge key={c} variant="secondary">
                {c}
              </Badge>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {escreve && ativo && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`${aqui}?editar=1`}>
                <Pencil />
                Editar
              </Link>
            </Button>
          )}
          {gestao && !doc.controlado && (
            <AcaoDocumento
              key={doc.situacao}
              acao={arquivarDocumentoAction}
              campos={{ documento_id: doc.id, arquivar: ativo ? "1" : "0" }}
              rotulo={ativo ? "Arquivar" : "Voltar a usar"}
              icone={ativo ? <Archive /> : <ArchiveRestore />}
              motivo={ativo ? { rotulo: "Por que sai de uso", obrigatorio: false } : undefined}
            />
          )}
        </div>
      </div>

      {(brutos.salvo === "1" || (brutos.versao === "programada" ? programada : brutos.versao) || (brutos.enviado === "1" && aberta)) && (
        <Alert variant="success">
          <AlertDescription>
            {brutos.enviado === "1"
              ? "Enviado para aprovação."
              : brutos.versao === "programada"
                ? "Versão guardada. Ela passa a valer na data de início."
                : brutos.versao === "substituida"
                  ? "Versão guardada em Versões anteriores, porque começa antes da que está valendo."
                  : brutos.versao
                    ? "Nova versão valendo."
                    : "Alteração salva."}
          </AlertDescription>
        </Alert>
      )}
      {brutos.erroArquivo === "1" && !vigente && (
        <Alert variant="warning">
          <AlertDescription>O documento foi criado, mas o arquivo não pôde ser enviado. Tente de novo em Adicionar nova versão.</AlertDescription>
        </Alert>
      )}
      {doc.baixa && (
        <Alert>
          <AlertDescription>
            {ROTULO_SITUACAO_DOCUMENTO[doc.situacao]}
            {doc.baixa.em && ` em ${formatarData(doc.baixa.em)}`}
            {doc.baixa.por && ` por ${doc.baixa.por}`}
            {doc.baixa.motivo && `: ${doc.baixa.motivo}`}
          </AlertDescription>
        </Alert>
      )}

      {recusa && edita && ativo && !doc.norteador && <p className="text-muted-foreground text-sm">{recusa}</p>}

      {treinamento && (
        <Card>
          <CardContent className="grid justify-items-start gap-2 text-sm">
            <p>
              O conteúdo vem de Pessoal → Treinamentos:{" "}
              {podeAcessar(sessao.permissoes, "pessoal_gestao") ? (
                <Link href={`/painel/pessoal/treinamentos/${treinamento.id}`} className="text-primary font-medium hover:underline">
                  {treinamento.nome}
                </Link>
              ) : (
                <span className="font-medium">{treinamento.nome}</span>
              )}
            </p>
            {treinamento.desatualizada && <p className="text-warning-fg">O treinamento mudou, e este documento ainda não acompanhou.</p>}
            {treinamento.desatualizada && escreve && (
              <AcaoDocumento
                acao={acompanharTreinamentoAction}
                campos={{ documento_id: id }}
                rotulo={aberta ? "Atualizar pelo treinamento" : "Abrir revisão pelo treinamento"}
              />
            )}
          </CardContent>
        </Card>
      )}

      {mudancas.length > 0 && <FontesAlteradas documentoId={id} mudancas={mudancas} />}

      {aberta && ativo && (
        <Card>
          <CardContent className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">Revisão {numeroRevisao(aberta.revisao)}</h2>
              <SeloVersao situacao={aberta.situacao} />
            </div>
            {aberta.motivo && <p className="text-muted-foreground text-sm">{aberta.motivo}</p>}
            {aberta.situacao === "em_aprovacao" && quem && (
              <p className="text-sm">
                {quem.aprovador.bloqueio !== undefined
                  ? `Não há quem aprove: ${quem.aprovador.bloqueio}`
                  : `Aguardando a decisão de ${quem.nomes.join(" ou ")}.`}
              </p>
            )}
            {aberta.situacao === "aguardando_assinatura" && (
              <p className="text-sm">
                {quem?.assinantes?.nomes.length
                  ? `Aprovada. Aguardando a assinatura de ${quem.assinantes.nomes.join(" ou ")}.`
                  : "Aprovada, mas não há quem assine: a gestão precisa indicar quem ocupa o cargo máximo."}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {aberta.situacao === "rascunho" && escreve && (
                <Button size="sm" asChild>
                  <Link href={`${aqui}/rascunho`}>
                    <FilePen />
                    Continuar escrevendo
                  </Link>
                </Button>
              )}
              {minhaVez && (
                <Button size="sm" asChild>
                  <Link href={`/painel/perfil/documentos/${aberta.id}`}>
                    <Check />
                    {aberta.situacao === "aguardando_assinatura" ? "Ler e assinar" : "Ler e decidir"}
                  </Link>
                </Button>
              )}
              <AbrirPdf versaoId={aberta.id} />
              {aberta.situacao !== "rascunho" && escreve && (
                <AcaoDocumento
                  acao={retirarDaAprovacaoAction}
                  campos={ids(aberta)}
                  rotulo="Retirar da aprovação"
                  icone={<Undo2 />}
                  pergunta="Retirar da aprovação? O texto volta a rascunho e precisa ser enviado de novo."
                />
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {formNumero}

      <Card>
        <CardContent className="grid gap-3">
          <h2 className="font-semibold">{doc.controlado ? "Revisão vigente" : "Versão que está valendo"}</h2>
          {vigente ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{nomeDaVersao(vigente, doc.controlado)}</p>
                <p className="text-muted-foreground text-sm">
                  {doc.controlado ? (
                    [
                      vigente.vigenteDesde && `Em vigor desde ${formatarData(vigente.vigenteDesde)}`,
                      procedimento && `feita sob o procedimento ${procedimento.codigo ?? ""}, revisão ${numeroRevisao(procedimento.revisao)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  ) : (
                    <>
                      {desde && `Desde ${formatarData(desde)} · `}
                      Validade: <Validade termino={vigente.vigenciaTermino} semVigencia={vigente.semVigencia} />
                    </>
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {doc.controlado || vigente.temArquivo ? (
                  <AbrirPdf versaoId={vigente.id} principal />
                ) : (
                  <span className="text-muted-foreground text-sm">Arquivo indisponível</span>
                )}
                {edita && ativo && !doc.controlado && (
                  <AcaoDocumento
                    acao={mudarVersaoAction}
                    campos={{ ...ids(vigente), acao: "retirar" }}
                    rotulo="Tirar de uso"
                    icone={<X />}
                    variante="ghost"
                    pergunta="Retirar esta versão de uso? O arquivo continua guardado, e a versão anterior volta a valer, se houver."
                  />
                )}
                {doc.norteador && gestao && !aberta && (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`${BASE}/regras`}>
                      <Settings2 />
                      Regras
                    </Link>
                  </Button>
                )}
                {escreve && doc.controlado && !doc.norteador && ativo && !aberta && (
                  <AcaoDocumento
                    acao={abrirRevisaoAction}
                    campos={{ documento_id: doc.id }}
                    rotulo="Abrir revisão"
                    icone={<FilePen />}
                    motivo={{ rotulo: "Motivo da revisão", obrigatorio: true }}
                  />
                )}
              </div>
            </div>
          ) : (
            <EstadoVazio className="py-4">
              {doc.controlado
                ? ativo
                  ? "Ainda não há revisão aprovada."
                  : "Nenhuma revisão em vigor."
                : "Nenhuma versão valendo. Adicione um PDF ou torne vigente uma versão anterior."}
            </EstadoVazio>
          )}
          {revisar && (
            <p className={revisar.motivo === "regras" || revisar.ate < hojeSP() ? "text-warning-fg text-sm" : "text-muted-foreground text-sm"}>
              {revisar.motivo === "regras"
                ? `As regras dos documentos mudaram e atingem este. ${aberta ? "Conclua a revisão" : "Abra uma revisão"} até ${formatarData(revisar.ate)}.`
                : revisar.ate < hojeSP()
                  ? `A revisão periódica venceu em ${formatarData(revisar.ate)}.`
                  : `Revisão periódica até ${formatarData(revisar.ate)}.`}
            </p>
          )}
          {programada && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
              <div>
                <p className="font-medium">{nomeDaVersao(programada, doc.controlado)}</p>
                <p className="text-muted-foreground text-sm">
                  Passa a valer em {programada.vigenciaInicio ? formatarData(programada.vigenciaInicio) : "data futura"}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <AbrirPdf versaoId={programada.id} />
                {edita && (
                  <>
                    <AcaoDocumento acao={mudarVersaoAction} campos={{ ...ids(programada), acao: "valer" }} rotulo="Valer agora" icone={<Check />} />
                    <AcaoDocumento
                      acao={mudarVersaoAction}
                      campos={{ ...ids(programada), acao: "retirar" }}
                      rotulo="Tirar de uso"
                      variante="ghost"
                      pergunta="Retirar esta versão? Ela não entrará em vigor na data prevista."
                    />
                  </>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {edita && ativo && !doc.controlado && (
        <GrupoColapsavel titulo="Adicionar nova versão" descricao="Envie o PDF novo ou renovado" aberto={doc.versoes.length === 0}>
          <NovaVersaoForm documentoId={doc.id} />
        </GrupoColapsavel>
      )}

      {anteriores.length > 0 && (
        <GrupoColapsavel
          titulo={doc.controlado ? "Revisões anteriores" : "Versões anteriores"}
          resumo={<Badge variant="secondary">{anteriores.length}</Badge>}
        >
          <ul className="divide-y">
            {anteriores.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {nomeDaVersao(v, doc.controlado)}
                    <SeloVersao situacao={v.situacao} />
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {[
                      doc.controlado && v.codigo,
                      v.criadoEm && `Adicionada em ${formatarData(v.criadoEm)}`,
                      !doc.controlado && (v.vigenciaInicio || v.vigenciaTermino)
                        ? `Vigência ${v.vigenciaInicio ? `de ${formatarData(v.vigenciaInicio)} ` : ""}${v.vigenciaTermino ? `até ${formatarData(v.vigenciaTermino)}` : ""}`.trim()
                        : null,
                      v.motivo,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {(doc.controlado || v.temArquivo) && <AbrirPdf versaoId={v.id} />}
                  {v.descarteId &&
                    (gestao ? (
                      <Link href={`${BASE}/guarda/termos/${v.descarteId}`} className="text-primary text-sm hover:underline">
                        Arquivo descartado
                      </Link>
                    ) : (
                      <span className="text-muted-foreground text-sm">Arquivo descartado</span>
                    ))}
                  {edita && ativo && !doc.controlado && !v.descarteId && (
                    <AcaoDocumento
                      acao={mudarVersaoAction}
                      campos={{ ...ids(v), acao: "valer" }}
                      rotulo="Tornar vigente"
                      variante="ghost"
                      pergunta="Trocar a versão que está valendo por esta?"
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        </GrupoColapsavel>
      )}

      {tarefas.length > 0 && (
        <GrupoColapsavel
          titulo="Tarefas que seguem este documento"
          descricao="Quem executa a tarefa abre a versão vigente pela própria tarefa"
          resumo={<Badge variant="secondary">{tarefas.length}</Badge>}
        >
          <ul className="grid divide-y text-sm">
            {tarefas.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className={t.concluido ? "text-muted-foreground line-through" : ""}>{t.titulo ?? "(sem título)"}</span>
                <span className="text-muted-foreground text-xs">
                  {t.concluido ? "Concluída" : t.prazo ? `Prazo ${formatarData(t.prazo)}` : "Sem prazo"}
                </span>
              </li>
            ))}
          </ul>
          {veTarefas && (
            <Link href="/painel/ferramentas/tarefas" className="text-primary mt-2 inline-block text-xs hover:underline">
              Ir para Tarefas
            </Link>
          )}
        </GrupoColapsavel>
      )}

      {leitura && <Leitura q={leitura} documentoId={doc.id} gestao={gestao} />}

      {gestao && <QuemVe doc={doc} pedidaPeloTipo={leitura !== null && !doc.exigeCiencia} />}

      {gestao && !doc.controlado && (
        <GrupoColapsavel titulo="Guarda e descarte" descricao={suspenso ? "Descarte suspenso" : "Prazo pela categoria do documento"}>
          <div className="grid justify-items-start gap-3 text-sm">
            <p>
              {suspenso
                ? `Suspenso desde ${formatarData(suspenso.em)}: ${suspenso.motivo}`
                : "Se o documento é prova num processo ou precisa ser mantido por outro motivo, suspenda o descarte. Os arquivos dele não poderão ser apagados."}
            </p>
            <div className="flex w-full flex-wrap gap-2">
              {suspenso ? (
                <AcaoDocumento
                  key="liberar"
                  acao={liberarDescarteAction}
                  campos={{ documento_id: doc.id }}
                  rotulo="Encerrar a suspensão"
                  pergunta="Encerrar a suspensão? O prazo de guarda volta a valer para os arquivos deste documento."
                />
              ) : (
                <AcaoDocumento
                  key="suspender"
                  acao={suspenderDescarteAction}
                  campos={{ documento_id: doc.id }}
                  rotulo="Suspender o descarte"
                  icone={<CalendarClock />}
                  motivo={{ rotulo: "Motivo", obrigatorio: true }}
                />
              )}
            </div>
          </div>
        </GrupoColapsavel>
      )}

      {historico.length > 0 && (
        <GrupoColapsavel titulo="Histórico" descricao="O que foi feito neste documento, por quem e quando">
          <ul className="grid divide-y text-sm">
            {historico.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5">
                <span>
                  {ROTULO_EVENTO[e.tipo] ?? "Alteração"}
                  {e.detalhe && <span className="text-muted-foreground"> · {e.detalhe}</span>}
                </span>
                <span className="text-muted-foreground text-xs">{[e.quem, formatarDataHora(e.em)].filter(Boolean).join(", ")}</span>
              </li>
            ))}
          </ul>
        </GrupoColapsavel>
      )}
    </>
  )
}

/** Fontes citadas que mudaram: conferir ou rever o texto. */
function FontesAlteradas({ documentoId, mudancas }: { documentoId: string; mudancas: FonteAlterada[] }) {
  return (
    <Card>
      <CardContent className="grid gap-3">
        <div>
          <h2 className="font-semibold">Fonte alterada</h2>
          <p className="text-muted-foreground text-sm">
            Leia a fonte e compare com este documento. Se o texto não vale mais, corrija a parte numa revisão. Depois, confirme aqui que o documento está de acordo.
          </p>
        </div>
        <ul className="divide-y text-sm">
          {mudancas.map((m) => (
            <li key={m.trecho} className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <span className="min-w-0">
                <span className="block font-medium">{m.rotulo}</span>
                <span className="text-muted-foreground">{m.motivo}</span>
              </span>
              <AcaoDocumento
                acao={conferirFonteAction}
                campos={{ documento_id: documentoId, trecho: m.trecho, estado: m.estado }}
                rotulo="Conferi: está de acordo com a fonte"
                icone={<Check />}
              />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

/** Quem confirmou a leitura da revisão em vigor e quem falta. */
function Leitura({ q, documentoId, gestao }: { q: QuadroDeLeitura; documentoId: string; gestao: boolean }) {
  const atrasadas = q.faltam.filter((p) => p.atrasada).length
  return (
    <GrupoColapsavel
      titulo="Confirmação de leitura"
      descricao={`${q.leram.length} ${q.leram.length === 1 ? "leu" : "leram"} · ${q.faltam.length} ${q.faltam.length === 1 ? "falta" : "faltam"}${atrasadas ? ` · ${atrasadas} fora do prazo` : ""}`}
      aberto={q.oculto}
    >
      <div className="grid gap-3 text-sm">
        {q.oculto && (
          <Alert variant="warning">
            <AlertDescription>
              Este documento não aparece em Meu perfil → Documentos, e por isso a leitura ainda não é pedida. A gestão pode mostrá-lo em Quem vê.
            </AlertDescription>
          </Alert>
        )}
        {q.faltam.length > 0 && (
          <div>
            <p className="font-medium">Falta ler</p>
            <ul className="divide-y">
              {q.faltam.map((p, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-x-3 py-1">
                  <span>{p.nome}</span>
                  <span className="text-muted-foreground text-xs">
                    {p.avisadoEm ? `Avisado em ${formatarData(p.avisadoEm)}` : "Ainda não avisado"}
                    {p.cobradoEm && ` · cobrado em ${formatarData(p.cobradoEm)}`}
                    {p.prazo && (
                      <span className={p.atrasada ? "text-destructive font-medium" : undefined}>
                        {p.atrasada ? " · o prazo era " : " · prazo "}
                        {formatarData(p.prazo)}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {q.leram.length > 0 && (
          <div>
            <p className="font-medium">Já leu</p>
            <ul className="divide-y">
              {q.leram.map((l, i) => (
                <li key={i} className="flex justify-between gap-2 py-1">
                  <span>{l.nome}</span>
                  <span className="text-muted-foreground text-xs">{formatarDataHora(l.em)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {q.leram.length + q.faltam.length === 0 && !q.oculto && (
          <p className="text-muted-foreground">Ninguém trabalha nos departamentos deste documento.</p>
        )}
        {q.leram.length + q.faltam.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {gestao && q.faltam.length > 0 && !q.oculto && (
              <AcaoDocumento
                acao={cobrarLeituraAction}
                campos={{ documento_id: documentoId }}
                rotulo="Cobrar quem falta"
                icone={<BellRing />}
                pergunta={{
                  titulo: "Cobrar quem falta?",
                  descricao: `${q.faltam.length === 1 ? "1 pessoa recebe" : `${q.faltam.length} pessoas recebem`} um aviso no sino e por e-mail. Cada pessoa é cobrada no máximo uma vez por dia.`,
                  confirmar: "Cobrar",
                }}
              />
            )}
            <Button size="sm" variant="outline" asChild>
              <a href={`${BASE}/${documentoId}/leitura`} target="_blank" rel="noopener">
                <FileText />
                Lista em PDF
              </a>
            </Button>
          </div>
        )}
      </div>
    </GrupoColapsavel>
  )
}

/** Quem vê o documento fora e dentro da área (só para a gestão). */
async function QuemVe({ doc, pedidaPeloTipo = false }: { doc: DetalheDocumento; pedidaPeloTipo?: boolean }) {
  const [acessos, pessoas, departamentos] = await Promise.all([
    acessosDoDocumento(doc.id),
    doc.restrito ? usuariosDoPainel() : [],
    doc.restrito ? departamentosParaDocumento() : [],
  ])
  const campos = { documento_id: doc.id }
  return (
    <GrupoColapsavel
      titulo="Quem vê"
      descricao={
        doc.restrito
          ? "Só quem está na lista, quem elaborou e quem aprova"
          : doc.visivelPerfil
            ? "Todos que usam o painel, em Meu perfil → Documentos"
            : "Só quem tem acesso à área Documentos"
      }
      aberto={doc.restrito && acessos.length === 0}
    >
      <div className="grid gap-4 text-sm">
        {!doc.restrito && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">Meu perfil</p>
              <p className="text-muted-foreground">
                {doc.visivelPerfil ? "Todos que usam o painel consultam a versão vigente." : "O documento não aparece em Meu perfil → Documentos."}
              </p>
            </div>
            <AcaoDocumento
              key={String(doc.visivelPerfil)}
              acao={definirExibicaoAction}
              campos={{ ...campos, campo: "visivel_perfil", ligado: doc.visivelPerfil ? "0" : "1" }}
              rotulo={doc.visivelPerfil ? "Ocultar" : "Mostrar em Meu perfil"}
              pergunta={
                doc.visivelPerfil
                  ? undefined
                  : { titulo: "Mostrar em Meu perfil?", descricao: "Todos que usam o painel poderão abrir a versão vigente.", confirmar: "Mostrar" }
              }
            />
          </div>
        )}
        {doc.controlado && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">Confirmação de leitura</p>
              <p className="text-muted-foreground">
                {pedidaPeloTipo
                  ? "As regras já pedem a confirmação para este tipo de documento."
                  : doc.exigeCiencia
                    ? "Os funcionários confirmam que leram, a cada revisão que muda o texto."
                    : "Ninguém precisa confirmar que leu."}
              </p>
            </div>
            {!pedidaPeloTipo && (
              <AcaoDocumento
                key={String(doc.exigeCiencia)}
                acao={definirExibicaoAction}
                campos={{ ...campos, campo: "exige_ciencia", ligado: doc.exigeCiencia ? "0" : "1" }}
                rotulo={doc.exigeCiencia ? "Deixar de pedir" : "Pedir confirmação"}
              />
            )}
          </div>
        )}
        {!doc.norteador && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">Acesso restrito</p>
              <p className="text-muted-foreground">
                {doc.restrito
                  ? "Ninguém fora da lista abre o documento, nem quem tem acesso à área."
                  : "Limita a leitura às pessoas e aos departamentos que você escolher."}
              </p>
            </div>
            <AcaoDocumento
              key={String(doc.restrito)}
              acao={definirExibicaoAction}
              campos={{ ...campos, campo: "restrito", ligado: doc.restrito ? "0" : "1" }}
              rotulo={doc.restrito ? "Retirar restrição" : "Restringir"}
              icone={<Lock />}
              pergunta={
                doc.restrito
                  ? "Retirar a restrição? Quem tem acesso à área Documentos volta a abrir este documento."
                  : {
                      titulo: "Restringir o acesso?",
                      descricao: "Só abre quem elaborou, quem aprova e quem você liberar em seguida. Se você também precisa ler, inclua o seu nome.",
                      confirmar: "Restringir",
                    }
              }
            />
          </div>
        )}
        {doc.restrito && (
          <div className="grid gap-3 border-t pt-3">
            {acessos.length === 0 ? (
              <p className="text-muted-foreground">Ninguém liberado ainda.</p>
            ) : (
              <ul className="divide-y">
                {acessos.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span>
                      {a.nome}
                      {a.tipo === "departamento" && <span className="text-muted-foreground"> (departamento)</span>}
                    </span>
                    <AcaoDocumento
                      acao={retirarAcessoAction}
                      campos={{ ...campos, acesso_id: a.id }}
                      rotulo="Retirar"
                      variante="ghost"
                      pergunta={`Retirar o acesso de ${a.nome}?`}
                    />
                  </li>
                ))}
              </ul>
            )}
            <IncluirAcessoForm documentoId={doc.id} pessoas={pessoas} departamentos={departamentos} />
          </div>
        )}
      </div>
    </GrupoColapsavel>
  )
}
