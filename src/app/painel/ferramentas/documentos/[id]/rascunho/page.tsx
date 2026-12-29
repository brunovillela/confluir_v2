import type { Metadata } from "next"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ArrowLeft, FileText, RefreshCw, Trash2 } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import { obterDocumento } from "@/lib/db/documentos"
import { acessoAoDocumento } from "@/lib/db/documentos-acesso"
import { rascunhoDaCadeia } from "@/lib/db/documentos-cadeia"
import { aprovadorDaRevisao, departamentosParaDocumento, obterRevisao } from "@/lib/db/documentos-controlados"
import { recusaDeEditar } from "@/lib/db/documentos-controlados"
import { treinamentoDaEspecificacao } from "@/lib/db/documentos-especificacao"
import { regrasEmVigor, resumoDaMudanca, regrasDaRevisao } from "@/lib/db/documentos-regras"
import { impedimentosDoEnvio, numeroRevisao, ROTULO_PAPEL, rotuloTipo, type TipoControlado } from "@/lib/documentos-constantes"
import { partesPelasRegras, quemAprovaEmTexto, REGRAS_PADRAO } from "@/lib/documentos-regras"
import { podeAcessar } from "@/lib/permissoes"
import { ResumoMudanca } from "@/components/documentos/resumo-mudanca"

import { acompanharTreinamentoAction, atualizarPelasRegrasAction, descartarRascunhoAction } from "../../actions"
import { EditorRascunho } from "../../controlado-forms"

export const metadata: Metadata = { title: "Rascunho do documento — Confluir" }

export default async function RascunhoPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("ferramentas_documentos_edicao", ["ferramentas_documentos_gestao"])
  const edita = podeAcessar(sessao.permissoes, "ferramentas_documentos_edicao")
  const gestao = podeAcessar(sessao.permissoes, "ferramentas_documentos_gestao")
  const { id } = await params
  const aqui = `/painel/ferramentas/documentos/${id}`
  if (!(await acessoAoDocumento(String(sessao.usuario.id), id)).abre) notFound()
  const doc = await obterDocumento(id)
  const aberta = doc?.versoes.find((v) => v.situacao === "rascunho")
  if (!doc) notFound()
  if (!aberta || (await recusaDeEditar(id, String(sessao.usuario.id), { edita, gestao }))) redirect(aqui)

  const [r, quem, vigor, cadeia] = await Promise.all([
    obterRevisao(aberta.id),
    aprovadorDaRevisao(id),
    regrasEmVigor(),
    rascunhoDaCadeia(aberta.id),
  ])
  if (!r) notFound()
  const treinamento = r.tipo === "especificacao_treinamento" ? await treinamentoDaEspecificacao(id) : null
  const regras = vigor?.regras ?? REGRAS_PADRAO
  const antigas = !r.norteador && vigor !== null && r.configId !== vigor.configId
  const proprias = r.norteador ? await regrasDaRevisao(r.configId) : null
  const resumo = proprias ? await resumoDaMudanca(proprias) : null
  const marcados = r.departamentos.map((d) => d.id)
  const departamentos = await departamentosParaDocumento(marcados)
  const faltas = impedimentosDoEnvio({ codigo: r.codigo, departamentos: marcados, partes: r.partes }).map((f) =>
    f === "Informe o código do documento." && regras.codigo.confirma === "gestao" && !gestao
      ? "A gestão de Documentos precisa confirmar o número do documento."
      : f
  )
  if (antigas) faltas.unshift("Atualize o rascunho pelas regras em vigor.")
  else if (vigor && !r.norteador) {
    const usadas = new Set(partesPelasRegras(regras, r.tipo as TipoControlado).map((p) => p.chave))
    for (const p of r.partes)
      if (!p.omitida && !usadas.has(p.chave))
        faltas.push(`${p.titulo}: a entidade não usa mais esta parte. Passe o texto para outra e marque como não aplicável.`)
  }
  if (treinamento?.desatualizada) faltas.unshift("Atualize o rascunho pelo cadastro do treinamento.")
  const novas = r.partes.filter((p) => cadeia?.novas.includes(p.chave)).map((p) => p.titulo)
  const a = quem?.aprovador
  const devolucao = r.decisoes[0]?.decisao === "devolvida" ? r.decisoes[0] : null
  const nova = !doc.versoes.some((v) => v.situacao === "vigente")

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
            <Link href={aqui}>
              <ArrowLeft />
              Documento
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">{r.titulo}</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            {rotuloTipo(r.tipo)} · Rascunho da revisão {numeroRevisao(r.numero)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={`/painel/perfil/documentos/arquivo/${r.id}`} target="_blank" rel="noopener noreferrer">
              <FileText />
              Ver em PDF
            </a>
          </Button>
          <AcaoDocumento
            acao={descartarRascunhoAction}
            campos={{ documento_id: id, versao_id: r.id }}
            rotulo={nova && !r.norteador ? "Cancelar documento" : "Descartar rascunho"}
            icone={<Trash2 />}
            motivo={{ rotulo: "Motivo", obrigatorio: true }}
            pergunta={
              r.norteador
                ? nova
                  ? "Descartar o procedimento? As regras preenchidas voltam quando você começar de novo."
                  : "Descartar esta mudança das regras? As que estão em vigor continuam valendo."
                : nova
                  ? "Cancelar este documento? Ele nunca entrou em vigor e fica guardado em Arquivados."
                  : "Descartar este rascunho? A revisão vigente continua valendo."
            }
          />
        </div>
      </div>

      {devolucao && (
        <Alert variant="warning">
          <AlertDescription>
            {devolucao.quem ?? "Quem aprova"} devolveu para ajuste: {devolucao.motivo}
          </AlertDescription>
        </Alert>
      )}
      {cadeia && !antigas && (
        <Alert variant={cadeia.aviso || cadeia.mantidas.length > 0 ? "warning" : "default"}>
          <AlertDescription className="grid gap-1">
            <span>
              O sistema ajustou este rascunho porque as regras dos documentos mudaram. Confira e envie para aprovação: o envio registra que você
              verificou.
            </span>
            {novas.length > 0 && <span>Partes novas, com texto sugerido ou a preencher: {novas.join(", ")}.</span>}
            {cadeia.mantidas.length > 0 && (
              <span>
                As regras não usam mais {cadeia.mantidas.length === 1 ? "esta parte" : "estas partes"}, mas alguém já tinha escrito:{" "}
                {cadeia.mantidas.join(", ")}. O texto foi mantido para você decidir.
              </span>
            )}
            {cadeia.aviso && <span>{cadeia.aviso}</span>}
          </AlertDescription>
        </Alert>
      )}
      {antigas && (
        <Alert variant="warning">
          <AlertDescription className="grid gap-2">
            <span>
              As regras dos documentos mudaram depois que este rascunho começou. Atualizar ajusta o código e as partes; o que você já escreveu fica.
              Salve o que estiver aberto antes.
            </span>
            <AcaoDocumento
              acao={atualizarPelasRegrasAction}
              campos={{ documento_id: id, versao_id: r.id }}
              rotulo="Atualizar o rascunho"
              icone={<RefreshCw />}
            />
          </AlertDescription>
        </Alert>
      )}
      {treinamento?.desatualizada && !antigas && (
        <Alert variant="warning">
          <AlertDescription className="grid gap-2">
            <span>O treinamento mudou em Pessoal, e este rascunho ainda não acompanhou. Salve o que estiver aberto antes de atualizar.</span>
            <AcaoDocumento
              acao={acompanharTreinamentoAction}
              campos={{ documento_id: id }}
              rotulo="Atualizar o rascunho"
              icone={<RefreshCw />}
            />
          </AlertDescription>
        </Alert>
      )}
      {resumo && <ResumoMudanca resumo={resumo} />}
      <p className="text-muted-foreground text-sm">
        Se faltar um dado, escreva [PREENCHER: o que falta] no lugar. O envio para aprovação fica bloqueado enquanto houver um.
        {!r.norteador && " O mesmo vale para [CONFERIR: ...], que marca uma lei ou norma sugerida pela IA até alguém confirmá-la."}
      </p>

      <EditorRascunho
        documentoId={id}
        versaoId={r.id}
        titulo={r.titulo}
        numero={{ valor: r.sequencia, codigo: r.codigo, editavel: gestao || regras.codigo.confirma === "autor" }}
        quemAprova={quemAprovaEmTexto(regras)}
        regrasHref={r.norteador ? "/painel/ferramentas/documentos/regras?etapa=conferencia" : null}
        treinamento={
          treinamento && {
            nome: treinamento.nome,
            href: podeAcessar(sessao.permissoes, "pessoal_gestao") ? `/painel/pessoal/treinamentos/${treinamento.id}` : null,
          }
        }
        motivo={r.motivo}
        pedeMotivo={!nova}
        departamentos={departamentos}
        marcados={marcados}
        partes={r.partes}
        citacoes={r.citacoes}
        faltas={faltas}
        aprovador={a && a.bloqueio === undefined ? `Quem aprova: ${quem!.nomes.join(" ou ")} (${ROTULO_PAPEL[a.papel]}). ${a.motivo}.` : null}
        bloqueio={a?.bloqueio ?? null}
        hash={r.hash ?? ""}
      />
    </>
  )
}
