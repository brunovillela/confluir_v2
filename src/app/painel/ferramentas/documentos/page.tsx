import type { Metadata } from "next"
import Link from "next/link"
import { CalendarClock, FilePlus2, Files, FileText, Library, Lock, Plus, Settings2, Tags } from "lucide-react"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { SeloVersao, Validade } from "@/components/documentos/selo-documento"
import { EstadoVazio } from "@/components/estado-vazio"
import { AbasLink } from "@/components/pessoal/abas-link"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { listarCategoriasDocumentos, listarDocumentos, type AbaDocumentos } from "@/lib/db/documentos"
import { controleAtivo, departamentosParaDocumento } from "@/lib/db/documentos-controlados"
import { obterConfiguracao } from "@/lib/db/documentos-regras"
import { numeroRevisao, ROTULO_SITUACAO_DOCUMENTO, rotuloTipo, TIPOS_REDIGIDOS } from "@/lib/documentos-constantes"
import { formatarData } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"

export const metadata: Metadata = { title: "Documentos — Confluir" }

type Params = { busca?: string; categoria?: string; tipo?: string; departamento?: string; aba?: string }

const BASE = "/painel/ferramentas/documentos"
/** Os que se redigem aqui e a especificação, criada em Pessoal › Treinamentos. */
const TIPOS_DO_FILTRO: string[] = [...TIPOS_REDIGIDOS, "especificacao_treinamento"]

export default async function DocumentosPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sessao = await requirePermissao("ferramentas_documentos", ["ferramentas_documentos_edicao", "ferramentas_documentos_gestao"])
  const edita = podeAcessar(sessao.permissoes, "ferramentas_documentos_edicao")
  const gestao = podeAcessar(sessao.permissoes, "ferramentas_documentos_gestao")

  const brutos = await searchParams
  const busca = (brutos.busca ?? "").trim()
  const [categorias, controlados] = await Promise.all([listarCategoriasDocumentos(), controleAtivo()])
  const [departamentos, config] = controlados ? await Promise.all([departamentosParaDocumento(), obterConfiguracao()]) : [[], null]
  const categoriaId = categorias.some((c) => c.id === brutos.categoria) ? brutos.categoria! : ""
  const tipo = controlados && [...TIPOS_DO_FILTRO, "comum"].includes(brutos.tipo ?? "") ? brutos.tipo! : ""
  const departamentoId = departamentos.some((d) => d.id === brutos.departamento) ? brutos.departamento! : ""

  const abas: { chave: AbaDocumentos; rotulo: string }[] = [
    { chave: "vigentes", rotulo: controlados ? "Vigentes" : "Em uso" },
    ...(controlados
      ? [
          { chave: "elaboracao" as const, rotulo: "Em elaboração" },
          ...(edita && config?.vigente ? [{ chave: "verificar" as const, rotulo: "A verificar" }, { chave: "fonte" as const, rotulo: "Fonte alterada" }] : []),
          // Fila da gestão (Caixa de entrada), quando a regra deixa o número com ela.
          ...(gestao && config?.vigente?.regras.codigo.confirma === "gestao" ? [{ chave: "numero" as const, rotulo: "Aguardando número" }] : []),
          { chave: "aprovacao" as const, rotulo: "Aguardando aprovação" },
        ]
      : []),
    { chave: "arquivados", rotulo: "Arquivados" },
  ]
  const aba = abas.find((a) => a.chave === brutos.aba)?.chave ?? "vigentes"
  const documentos = await listarDocumentos({
    usuarioId: String(sessao.usuario.id),
    gestao,
    aba,
    busca,
    categoriaId,
    tipo,
    departamentoId,
  })

  const filtros = new URLSearchParams(
    Object.entries({ busca, categoria: categoriaId, tipo, departamento: departamentoId }).filter(([, v]) => v)
  )
  const filtrando = filtros.size > 0
  const hrefAba = (chave: AbaDocumentos) => {
    const q = new URLSearchParams(filtros)
    if (chave !== "vigentes") q.set("aba", chave)
    return q.size ? `${BASE}?${q}` : BASE
  }

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CabecalhoPagina titulo="Documentos">Alvarás, certidões, estatuto e procedimentos, com a versão que está valendo</CabecalhoPagina>
        <div className="flex flex-wrap gap-2">
          {gestao && (
            <Button variant="outline" asChild>
              <Link href={`${BASE}/categorias`}>
                <Tags />
                Categorias
              </Link>
            </Button>
          )}
          {gestao && (
            <Button variant="outline" asChild>
              <Link href={`${BASE}/guarda`}>
                <CalendarClock />
                Guarda e descarte
              </Link>
            </Button>
          )}
          {gestao && controlados && (
            <Button variant="outline" asChild>
              <Link href={`${BASE}/base`}>
                <Library />
                Base de informações
              </Link>
            </Button>
          )}
          {gestao && controlados && (
            <Button variant="outline" asChild>
              <Link href={`${BASE}/regras`}>
                <Settings2 />
                Regras
              </Link>
            </Button>
          )}
          {edita && config?.vigente && (
            <Button variant="outline" asChild>
              <Link href={`${BASE}/novo?controlado=1`}>
                <FilePlus2 />
                Novo documento controlado
              </Link>
            </Button>
          )}
          {edita && (
            <Button variant="outline" asChild>
              <Link href={`${BASE}/lote`}>
                <Files />
                Enviar vários
              </Link>
            </Button>
          )}
          {edita && (
            <Button asChild>
              <Link href={`${BASE}/novo`}>
                <Plus />
                Novo documento
              </Link>
            </Button>
          )}
        </div>
      </div>

      {gestao && config && !config.vigente && (
        <Alert>
          <AlertDescription>
            {config.aberta?.situacao === "em_aprovacao"
              ? "O procedimento com as regras dos documentos está em aprovação. Depois dela, a criação de documentos controlados fica liberada."
              : "Para criar políticas, manuais, procedimentos, instruções e formulários aqui, defina antes as regras da entidade."}{" "}
            <Link href={`${BASE}/regras`} className="font-medium underline">
              {config.aberta ? "Continuar" : "Definir as regras"}
            </Link>
          </AlertDescription>
        </Alert>
      )}

      <AbasLink rotulo="Situação dos documentos" abas={abas.map((a) => ({ href: hrefAba(a.chave), rotulo: a.rotulo, ativo: a.chave === aba }))} />

      {aba === "verificar" && (
        <p className="text-muted-foreground text-sm">
          As regras mudaram, e o sistema preparou estes rascunhos. Abra cada um, confira e envie para aprovação.
        </p>
      )}

      {aba === "fonte" && (
        <p className="text-muted-foreground text-sm">
          Uma fonte citada nestes documentos mudou ou saiu de vigor. Abra cada um e diga se o texto continua valendo ou precisa de revisão.
        </p>
      )}

      <form className="flex flex-wrap items-center gap-2" action={BASE}>
        {aba !== "vigentes" && <input type="hidden" name="aba" value={aba} />}
        <Input
          type="search"
          name="busca"
          aria-label="Buscar documento"
          defaultValue={busca}
          placeholder={controlados ? "Título ou código" : "Nome do documento"}
          className="w-64 max-w-full"
        />
        <SelectNativo name="categoria" aria-label="Categoria" defaultValue={categoriaId} className="w-auto max-w-52 truncate">
          <option value="">Todas as categorias</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </SelectNativo>
        {controlados && (
          <>
            <SelectNativo name="tipo" aria-label="Tipo" defaultValue={tipo} className="w-auto max-w-52 truncate">
              <option value="">Todos os tipos</option>
              {TIPOS_DO_FILTRO.map((t) => (
                <option key={t} value={t}>
                  {rotuloTipo(t)}
                </option>
              ))}
              <option value="comum">Arquivo (sem controle)</option>
            </SelectNativo>
            <SelectNativo name="departamento" aria-label="Departamento" defaultValue={departamentoId} className="w-auto max-w-52 truncate">
              <option value="">Todos os departamentos</option>
              {departamentos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </SelectNativo>
          </>
        )}
        <Button type="submit" variant="outline" size="sm">
          Filtrar
        </Button>
        {filtrando && (
          <Button variant="ghost" size="sm" asChild>
            <Link href={aba === "vigentes" ? BASE : `${BASE}?aba=${aba}`}>Limpar</Link>
          </Button>
        )}
      </form>

      <Card>
        <CardContent>
          {documentos.length === 0 ? (
            <EstadoVazio icone={FileText}>
              {filtrando ? "Nenhum documento encontrado com estes filtros." : "Nenhum documento nesta situação."}
            </EstadoVazio>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Documento</TableHead>
                  <TableHead>Categorias</TableHead>
                  <TableHead>{aba === "vigentes" ? "Validade" : "Situação"}</TableHead>
                  <TableHead className="text-right">Versões</TableHead>
                  <TableHead>Atualizado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {documentos.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="max-w-96 whitespace-normal">
                      <Link href={`${BASE}/${d.id}`} className="text-primary font-medium hover:underline">
                        <span className="line-clamp-2">{d.documento ?? "(sem nome)"}</span>
                      </Link>
                      {(d.controlado || d.restrito) && (
                        <p className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                          {d.controlado && (
                            <span>
                              {[rotuloTipo(d.tipo), d.codigo, `Revisão ${numeroRevisao(d.vigente?.revisao ?? d.aberta?.revisao)}`]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          )}
                          {d.restrito && (
                            <span className="inline-flex items-center gap-1">
                              <Lock className="size-3" />
                              {d.semAcesso ? "Restrito, sem acesso para você" : "Restrito"}
                            </span>
                          )}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <div className="flex flex-wrap gap-1">
                        {d.categorias.map((c) => (
                          <Badge key={c} variant="secondary" className="whitespace-nowrap">
                            {c}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {aba === "arquivados" ? (
                        <Badge variant="outline">{ROTULO_SITUACAO_DOCUMENTO[d.situacao]}</Badge>
                      ) : aba !== "vigentes" && d.aberta ? (
                        <SeloVersao situacao={d.aberta.situacao} />
                      ) : d.controlado ? (
                        d.aberta ? (
                          <span className="text-muted-foreground">Em vigor, com revisão em andamento</span>
                        ) : (
                          "Em vigor"
                        )
                      ) : d.vigente ? (
                        <Validade termino={d.vigente.termino} semVigencia={d.vigente.semVigencia} />
                      ) : (
                        <span className="text-muted-foreground">Sem versão em uso</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{d.versoes}</TableCell>
                    <TableCell className="text-sm whitespace-nowrap">{d.atualizadoEm ? formatarData(d.atualizadoEm) : ""}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  )
}
