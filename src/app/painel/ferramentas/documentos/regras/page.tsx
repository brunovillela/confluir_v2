import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Check, FilePen, FilePlus2, FileText, RefreshCw, Trash2, X } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { ResumoMudanca } from "@/components/documentos/resumo-mudanca"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { OficioCorpo } from "@/components/oficio-corpo"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { andamentoDaCadeia, type AndamentoDaCadeia } from "@/lib/db/documentos-cadeia"
import { controleAtivo } from "@/lib/db/documentos-controlados"
import {
  departamentosAtivos,
  documentosARevisar,
  formulariosFaltando,
  listarSubstitutos,
  obterConfiguracao,
  pessoasQueDecidem,
  resumoDaMudanca,
  textoDoProcedimento,
  type Configuracao,
} from "@/lib/db/documentos-regras"
import { ehEtapa, ETAPAS, faltasDasRegras, identidadeDoProcedimento, type Departamento, type Etapa } from "@/lib/documentos-regras"
import { numeroRevisao } from "@/lib/documentos-constantes"
import { formatarData } from "@/lib/formato"
import { cn } from "@/lib/utils"

import { abrirRegrasAction, criarFormulariosAction, descartarRegrasAction, repetirItemAction, retirarSubstitutoAction } from "./actions"
import { EtapaForm, GerarForm, PessoasForm, SubstitutoForm } from "./regras-forms"

export const metadata: Metadata = { title: "Regras dos documentos — Confluir" }

// A revisão em cadeia começa depois da resposta desta página.
export const maxDuration = 300

const BASE = "/painel/ferramentas/documentos"
const REGRAS = `${BASE}/regras`

/** Configuração inicial, mudança das regras e pessoas que decidem. */
export default async function RegrasPage({ searchParams }: { searchParams: Promise<{ etapa?: string }> }) {
  await requirePermissao("ferramentas_documentos_gestao")
  if (!(await controleAtivo())) notFound()
  const [{ etapa: pedida }, c, departamentos] = await Promise.all([searchParams, obterConfiguracao(), departamentosAtivos()])
  const editando = c.aberta?.situacao === "rascunho"

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
            <Link href={BASE}>
              <ArrowLeft />
              Documentos
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">Regras dos documentos</h1>
          <p className="text-muted-foreground mt-1 text-xs">Siglas, código, partes, aprovação e prazos dos documentos controlados</p>
        </div>
        {editando && c.vigente && !c.procedimento?.abertaId && (
          <AcaoDocumento
            acao={descartarRegrasAction}
            campos={{}}
            rotulo="Descartar mudança"
            icone={<Trash2 />}
            variante="ghost"
            pergunta="Descartar esta mudança? As regras em vigor continuam valendo."
          />
        )}
      </div>

      {editando ? (
        <Assistente c={c} departamentos={departamentos} etapa={ehEtapa(pedida) ? pedida : "procedimento"} />
      ) : (
        <>
          {!c.vigente && !c.aberta && <Inicio />}
          {c.aberta && c.procedimento && (
            <Alert>
              <AlertDescription>
                O procedimento com {c.vigente ? "as regras novas" : "as regras"} está em aprovação.{" "}
                <Link href={`${BASE}/${c.procedimento.documentoId}`} className="font-medium underline">
                  Acompanhar
                </Link>
              </AlertDescription>
            </Alert>
          )}
          {c.vigente && <EmVigor c={c} departamentos={departamentos} />}
        </>
      )}
    </>
  )
}

function Inicio() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Comece pelas regras da entidade</CardTitle>
        <CardDescription>
          Em 10 etapas curtas, você define como os documentos são codificados, escritos e aprovados. O sistema escreve o procedimento com essas
          regras, e ele passa por aprovação. Depois disso, a criação de políticas, manuais, procedimentos, instruções e formulários fica liberada.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        <p>Tenha em mãos: a sigla de cada departamento, o nome do cargo máximo e quem decide quando o cargo máximo é o autor.</p>
        <div>
          <AcaoDocumento acao={abrirRegrasAction} campos={{}} rotulo="Começar" variante="default" />
        </div>
      </CardContent>
    </Card>
  )
}

async function Assistente({ c, departamentos, etapa }: { c: Configuracao; departamentos: Departamento[]; etapa: Etapa }) {
  const aberta = c.aberta!
  const i = ETAPAS.findIndex((e) => e.chave === etapa)
  const faltas = faltasDasRegras(aberta.regras, departamentos, c.pessoas)
  const pessoas = etapa === "aprova" ? await pessoasQueDecidem() : []
  return (
    <>
      {c.vigente && (
        <Alert>
          <AlertDescription>
            As regras em vigor continuam valendo até a aprovação desta mudança.{aberta.motivo && ` Motivo: ${aberta.motivo}`}
          </AlertDescription>
        </Alert>
      )}
      {c.procedimento?.abertaId && (
        <Alert>
          <AlertDescription>
            O procedimento já foi gerado: cada etapa salva aqui atualiza o texto dele.{" "}
            <Link href={`${BASE}/${c.procedimento.documentoId}/rascunho`} className="font-medium underline">
              Abrir o procedimento
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Etapas da configuração">
          <ol className="flex gap-1 overflow-x-auto pb-1 lg:grid lg:overflow-visible lg:pb-0">
            {ETAPAS.map((e, n) => {
              const falta = faltas.some((f) => f.etapa === e.chave)
              return (
                <li key={e.chave} className="shrink-0">
                  <Link
                    href={`${REGRAS}?etapa=${e.chave}`}
                    aria-current={e.chave === etapa ? "step" : undefined}
                    className={cn(
                      "hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                      e.chave === etapa ? "bg-muted font-medium" : "text-muted-foreground"
                    )}
                  >
                    <span className="tabular-nums">{n + 1}.</span>
                    {e.titulo}
                    {falta && <span className="text-warning-fg text-xs">falta</span>}
                  </Link>
                </li>
              )
            })}
          </ol>
        </nav>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{ETAPAS[i].titulo}</CardTitle>
            <CardDescription>
              Etapa {i + 1} de {ETAPAS.length}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {etapa === "conferencia" ? (
              <Conferencia c={c} departamentos={departamentos} faltas={faltas} />
            ) : (
              <EtapaForm
                key={`${etapa}:${aberta.carimbo}`}
                etapa={etapa}
                regras={aberta.regras}
                carimbo={aberta.carimbo}
                departamentos={departamentos}
                pessoas={pessoas}
                indicadas={c.pessoas}
                mudanca={c.vigente !== null}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

async function Conferencia({
  c,
  departamentos,
  faltas,
}: {
  c: Configuracao
  departamentos: Departamento[]
  faltas: { etapa: Etapa; texto: string }[]
}) {
  const aberta = c.aberta!
  const [partes, resumo] = await Promise.all([textoDoProcedimento(aberta.regras, departamentos), resumoDaMudanca(aberta.regras)])
  const ident = identidadeDoProcedimento(aberta.regras)
  return (
    <div className="grid gap-5">
      {faltas.length > 0 ? (
        <Alert variant="warning">
          <AlertDescription>
            <p>Falta para gerar o procedimento:</p>
            <ul className="mt-1 list-disc pl-5">
              {faltas.map((f) => (
                <li key={f.texto}>
                  <Link href={`${REGRAS}?etapa=${f.etapa}`} className="underline">
                    {f.texto}
                  </Link>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : (
        <p className="flex items-center gap-2 text-sm">
          <Check className="text-success size-4" />
          Todas as regras estão preenchidas. Na próxima tela você pode acrescentar um texto complementar e enviar para aprovação.
        </p>
      )}
      {resumo && <ResumoMudanca resumo={resumo} />}
      {faltas.length === 0 && (
        <section className="grid gap-4 rounded-md border p-4">
          <div>
            <h2 className="font-semibold">{aberta.regras.titulo}</h2>
            <p className="text-muted-foreground text-xs">
              {ident.codigo}
              {!c.vigente && ` · Revisão ${numeroRevisao(ident.revisao)}`} · Prévia
            </p>
          </div>
          {partes
            .filter((p) => p.travada)
            .map((p, n) => (
              <div key={p.chave} className="grid gap-1">
                <h3 className="text-sm font-semibold">
                  {n + 1}. {p.titulo}
                </h3>
                <OficioCorpo corpo={p.texto} className="text-sm" />
              </div>
            ))}
        </section>
      )}
      <GerarForm carimbo={aberta.carimbo} falta={faltas.length > 0} jaGerado={Boolean(c.procedimento?.abertaId)} />
    </div>
  )
}

/** Onde está a revisão dos documentos depois da última mudança das regras. */
function Cadeia({ a }: { a: AndamentoDaCadeia }) {
  const linhas: [string, number, string?][] = [
    ["O sistema ainda confere", a.aConferir],
    ["Para verificar e enviar", a.aVerificar, `${BASE}?aba=verificar`],
    ["Em aprovação", a.emAprovacao, `${BASE}?aba=aprovacao`],
    ["Revisão concluída", a.concluidos],
    ["Não atingidos pela mudança", a.naoAtingidos],
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Revisão em cadeia</CardTitle>
        <CardDescription>
          Mudança das regras em vigor desde {formatarData(a.iniciadaEm)}. {a.total === 1 ? "1 documento" : `${a.total} documentos`} na conferência.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        <ul className="divide-y">
          {linhas
            .filter(([, n]) => n > 0)
            .map(([rotulo, n, href]) => (
              <li key={rotulo} className="flex justify-between gap-2 py-1.5">
                {href ? (
                  <Link href={href} className="text-primary hover:underline">
                    {rotulo}
                  </Link>
                ) : (
                  <span>{rotulo}</span>
                )}
                <span className="tabular-nums">{n}</span>
              </li>
            ))}
        </ul>
        {a.atencao.length > 0 && (
          <Alert variant="warning">
            <AlertDescription className="grid gap-2">
              <span>O sistema não conseguiu preparar a revisão destes documentos:</span>
              <ul className="grid gap-2">
                {a.atencao.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <Link href={`${BASE}/${i.documentoId}`} className="font-medium underline">
                        {i.nome}
                      </Link>
                      <span className="block text-xs">{i.erro}</span>
                    </span>
                    <AcaoDocumento acao={repetirItemAction} campos={{ id: i.id }} rotulo="Tentar de novo" icone={<RefreshCw />} />
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}

async function EmVigor({ c, departamentos }: { c: Configuracao; departamentos: Departamento[] }) {
  const regras = c.vigente!.regras
  const [pessoas, substitutos, revisar, faltando, cadeia] = await Promise.all([
    pessoasQueDecidem(),
    listarSubstitutos(),
    documentosARevisar(),
    formulariosFaltando(),
    andamentoDaCadeia(),
  ])
  const semSigla = departamentos.filter((d) => !regras.siglasDepartamento[d.id])
  return (
    <>
      {semSigla.length > 0 && !c.aberta && (
        <Alert variant="warning">
          <AlertDescription>
            Sem sigla nas regras: {semSigla.map((d) => d.nome).join(", ")}. Para criar documentos de{" "}
            {semSigla.length === 1 ? "um departamento assim" : "departamentos assim"}, mude as regras e inclua a sigla. Os documentos dos outros
            departamentos não são atingidos.
          </AlertDescription>
        </Alert>
      )}
      {faltando.length > 0 && (
        <Alert variant="warning">
          <AlertDescription className="grid gap-2">
            <span>Formulário padrão ainda não criado: {faltando.join(", ")}.</span>
            <AcaoDocumento acao={criarFormulariosAction} campos={{}} rotulo="Criar agora" icone={<FilePlus2 />} />
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Regras em vigor</CardTitle>
          <CardDescription>
            Estão escritas no procedimento {c.procedimento?.codigo}. Mudá-las abre uma nova revisão dele, que passa por aprovação.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-start gap-2">
          {c.procedimento?.vigenteId && (
            <Button size="sm" variant="outline" asChild>
              <Link href={`/painel/perfil/documentos/${c.procedimento.vigenteId}`}>
                <FileText />
                Ler o procedimento
              </Link>
            </Button>
          )}
          {!c.aberta && (
            <AcaoDocumento
              acao={abrirRegrasAction}
              campos={{}}
              rotulo="Mudar as regras"
              icone={<FilePen />}
              motivo={{ rotulo: "Motivo da mudança", obrigatorio: true }}
            />
          )}
        </CardContent>
      </Card>

      {cadeia && <Cadeia a={cadeia} />}

      {revisar.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Documentos a revisar</CardTitle>
            <CardDescription>Atingidos por mudança das regras, ou com a revisão periódica vencida ou a vencer em 60 dias</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {revisar.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <Link href={`${BASE}/${d.id}`} className="text-primary hover:underline">
                    {[d.codigo, d.restrito ? "Documento de acesso restrito" : d.titulo].filter(Boolean).join(" · ")}
                  </Link>
                  <span className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs">{d.motivo === "regras" ? "Mudança das regras" : "Revisão periódica"}</span>
                    <Badge variant={d.ate < hojeSP() ? "warning" : "secondary"}>
                      {d.ate < hojeSP() ? "Venceu em" : "Até"} {formatarData(d.ate)}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quem decide</CardTitle>
          <CardDescription>Trocar a pessoa não muda as regras nem exige revisão. A coordenação de cada departamento vem de Pessoal.</CardDescription>
        </CardHeader>
        <CardContent>
          <PessoasForm
            key={`${c.pessoas.maximoId}:${c.pessoas.alternativoId}`}
            pessoas={pessoas}
            indicadas={c.pessoas}
            cargo={regras.aprova.cargoMaximo}
          />
        </CardContent>
      </Card>

      <GrupoColapsavel
        titulo="Substitutos"
        descricao="Decidem no lugar de quem aprova, por período"
        resumo={substitutos.length > 0 ? <Badge variant="secondary">{substitutos.length}</Badge> : undefined}
      >
        <div className="grid gap-4">
          {substitutos.length > 0 && (
            <ul className="divide-y text-sm">
              {substitutos.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {s.substituto} no lugar de {s.titular}, de {formatarData(s.inicio)} a {formatarData(s.fim)}
                  </span>
                  <AcaoDocumento
                    acao={retirarSubstitutoAction}
                    campos={{ id: s.id }}
                    rotulo="Retirar"
                    icone={<X />}
                    variante="ghost"
                    pergunta={`Retirar a substituição de ${s.titular} por ${s.substituto}?`}
                  />
                </li>
              ))}
            </ul>
          )}
          <SubstitutoForm pessoas={pessoas} hoje={hojeSP()} />
        </div>
      </GrupoColapsavel>
    </>
  )
}
