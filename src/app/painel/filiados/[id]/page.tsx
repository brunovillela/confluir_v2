import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  FileText,
  MessageCircle,
  Pencil,
  Plus,
  ShieldOff,
  TriangleAlert,
} from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ContatosEmergencia } from "@/components/contatos-emergencia"
import { FalhaDeLeitura } from "@/components/falha-de-leitura"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { TrilhaEtapas } from "@/components/trilha-etapas"
import { requirePermissao } from "@/lib/auth"
import { iniciarVisualizacaoFiliado } from "@/lib/actions/visualizacao"
import {
  ROTULOS_FORMA_RECEBIMENTO,
  formaRecebimento,
  marcosDaTrilha,
  avancoAvisaFiliado,
  avancoInformaEmpresa,
  proximaCondicao,
} from "@/lib/filiacao"
import { formatarCpf } from "@/lib/cpf"
import {
  obterTermosAceitos,
  type TermoAceito,
} from "@/lib/db/filiacao-termos"
import { emailDaEmpresaInformadaLigado } from "@/lib/db/filiacao-condicao-avisos"
import { listarContatosEmergencia } from "@/lib/db/filiacao-contatos-emergencia"
import { listarDadosBancariosFiliado } from "@/lib/db/filiacao-dados-bancarios"
import { buscarPerfilFiliado } from "@/lib/db/filiados"
import { pedidosDoFiliado } from "@/lib/db/filiacao-pedidos-portal"
import { nomesDeEmpresas as nomesDasEmpresasDosPedidos } from "@/lib/db/fontes"
import { matriculasAnterioresDoFiliado } from "@/lib/db/filiacao-matricula"
import { listarProntuario } from "@/lib/db/prontuario"
import {
  formatarCep,
  formatarData,
  formatarMoeda,
  formatarTelefone,
} from "@/lib/formato"
import { leiturasDaPagina } from "@/lib/falhas-de-leitura"
import { podeAcessar } from "@/lib/permissoes"
import { quaisBloqueados } from "@/lib/db/email-controles"
import { ROTULO_ORIGEM_DESCADASTRO, type OrigemDescadastro } from "@/lib/db/comunicacao-descadastro"

import { alterarComunicadosFichaAction } from "./comunicados-actions"
import { SemVinculoAberto } from "./sem-vinculo"
import { PedidosPortal } from "./pedidos-portal"
import { DadosBancariosFiliado } from "./dados-bancarios"
import { ContasOutrosCadastros } from "@/components/contas-outros-cadastros"
import { PedirDadosBancarios } from "@/components/pedir-dados-bancarios"
import { pedidoPendente } from "@/lib/db/pedidos-dados-bancarios"

import { SituacaoBadge } from "../../financeiro/situacao-badge"
import { rotuloMotivoDesfiliacao } from "@/lib/churn-constantes"

import { CondicaoBadge } from "../condicao-badge"
import { avancarEtapa } from "../acompanhamento/actions"
import { BotaoAvancarEtapa } from "../acompanhamento/botao-avancar-etapa"
import {
  excluirContatoEmergenciaAction,
  salvarContatoEmergenciaAction,
} from "./emergencia-actions"
import { EstadoVazio } from "@/components/estado-vazio"

export const metadata: Metadata = { title: "Filiado — Confluir" }

function Campo({
  rotulo,
  children,
}: {
  rotulo: string
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="mt-0.5 text-sm break-words">{children ?? "—"}</dd>
    </div>
  )
}

/** Texto do cadastro ou null (para sugerir e-mail/telefone). */
function ouNulo(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null
}

/** Aviso abaixo do e-mail da ficha: o provedor rejeitou de vez e o sistema não manda mais nada. */
function AvisoEmailBloqueado({ email, linkGestao }: { email: string; linkGestao: boolean }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
      <Badge variant="destructive">bloqueado</Badge>
      <span className="text-muted-foreground">
        O provedor rejeitou este endereço e o sistema não manda mais nada para ele (nem o código de acesso). Corrija o e-mail em Editar.
        {linkGestao && (
          <>
            {" "}
            <Link href={`/painel/gestao/email?b=${encodeURIComponent(email)}#bloqueados`} className="underline underline-offset-2">
              Ver em Gestão › E-mail
            </Link>
          </>
        )}
      </span>
    </span>
  )
}

function texto(valor: unknown): string {
  return typeof valor === "string" && valor.trim() ? valor : "—"
}

function Consentimento({
  titulo,
  data,
  termo,
}: {
  titulo: string
  data: string | null
  termo: TermoAceito | null
}) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-sm font-medium">{titulo}</p>
      {data ? (
        <>
          <p className="text-muted-foreground mt-1 text-xs">
            Aceito em {formatarData(data)}
            {termo?.codigo ? (
              <> · versão {termo.codigo}</>
            ) : (
              <> · versão não identificada</>
            )}
          </p>
          {termo?.texto && (
            <div className="mt-3">
              <GrupoColapsavel titulo="Ver texto aceito">
                <p className="text-sm whitespace-pre-wrap">{termo.texto}</p>
              </GrupoColapsavel>
            </div>
          )}
        </>
      ) : (
        <p className="text-muted-foreground mt-1 text-xs">
          Sem aceite registrado
        </p>
      )}
    </div>
  )
}

export default async function FiliadoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ salvo?: string; etapa?: string; mesclado?: string; vinculos?: string; naoUnidos?: string; pendentes?: string; visualizar?: string; semVinculo?: string; ultimoVinculo?: string; pedidoPortal?: string }>
}) {
  const sessao = await requirePermissao("filiacao_filiados", [
    "filiacao_gestao",
    "filiacao_receitas",
  ])
  const podeEditar = podeAcessar(sessao.permissoes, "filiacao_gestao")
  const podeComunicados = podeAcessar(sessao.permissoes, "filiacao_gestao", ["comunicacao_mensagens"])
  const podeReembolsar = podeAcessar(sessao.permissoes, "filiacao_reembolsos", ["filiacao_gestao"])
  const podeLgpd = podeAcessar(sessao.permissoes, "filiacao_lgpd", ["configuracoes"])

  const { id } = await params
  const { salvo, etapa, mesclado, vinculos: vinculosUnificados, naoUnidos, pendentes, visualizar, semVinculo, ultimoVinculo, pedidoPortal } = await searchParams
  const [perfil, prontuario, matriculasAnteriores] = await Promise.all([
    buscarPerfilFiliado(id),
    listarProntuario(id, 5),
    matriculasAnterioresDoFiliado(id),
  ])
  if (!perfil) notFound()
  // Dado bancário é financeiro: só quem edita a filiação ou lança reembolso vê.
  const verDadosBancarios = podeEditar || podeReembolsar
  const [emergencia, dadosBancarios, pedidoBancario] = await Promise.all([
    listarContatosEmergencia({
      filiadoId: perfil.filiacao.id as string,
      cpf: typeof perfil.filiacao.cpf === "string" ? perfil.filiacao.cpf : null,
    }),
    verDadosBancarios ? listarDadosBancariosFiliado(perfil.filiacao.id as string) : Promise.resolve([]),
    podeEditar ? pedidoPendente({ tipo: "filiado", id: perfil.filiacao.id as string }) : Promise.resolve(null),
  ])

  const {
    filiacao: f,
    outrosRegistros,
    vinculos,
    contribuicoes,
    reembolsos,
    reembolsosFiliacao,
    contatos,
  } = perfil
  // E-mails que o provedor rejeitou de vez: o sistema não manda nada para eles.
  const emailsBloqueados = await quaisBloqueados([
    f.email_pessoal as string | null,
    f.email_corporativo as string | null,
    ...contatos.emails.map((e) => e.email),
  ]).catch(() => new Set<string>())
  const podeGestaoEmail = podeAcessar(sessao.permissoes, "gestao_sistema")
  const avisoBloqueado = (email: unknown) =>
    typeof email === "string" && emailsBloqueados.has(email.trim().toLowerCase()) ? (
      <AvisoEmailBloqueado email={email.trim().toLowerCase()} linkGestao={podeGestaoEmail} />
    ) : null

  // Pedidos do portal (desfiliação, mudança de emprego) de todos os cadastros da pessoa.
  const leituras = leiturasDaPagina("ficha do filiado")
  const pedidosPortal = await leituras.ler(
    "os pedidos do portal",
    pedidosDoFiliado([String(f.id), ...outrosRegistros.map((o) => String(o.id))]),
    []
  )
  const empresasDosPedidos = await nomesDasEmpresasDosPedidos(
    pedidosPortal.map((p) => String((p.dados as { empresaId?: string | null }).empresaId ?? "")).filter(Boolean)
  ).catch(() => new Map<string, string>())

  const idTermo = (v: unknown) => (typeof v === "string" && v ? v : null)
  const aceites = await obterTermosAceitos(
    idTermo(f.tl_lgpd_id),
    idTermo(f.tl_desconto_id)
  )

  // Situação derivada dos vínculos de filiação (padrão do sistema antigo)
  const filiacaoAberta = vinculos.some(
    (v) => !v.data_desfiliacao && !v.filiacao_data_saida
  )
  const primeiraFiliacao = vinculos
    .flatMap((v) => [v.data_filiacao, v.filiacao_data_adesao])
    .filter((d): d is string => Boolean(d))
    .sort()[0]
  const endereco = [
    texto(f.endereco_logradouro) !== "—" &&
      `${f.endereco_logradouro}${f.endereco_numero ? `, ${f.endereco_numero}` : ""}`,
    texto(f.endereco_complemento) !== "—" && f.endereco_complemento,
    texto(f.endereco_bairro) !== "—" && f.endereco_bairro,
  ]
    .filter(Boolean)
    .join(" — ")

  // Gráfico de etapas: aparece só quando há processo (filiação/desfiliação)
  // em andamento. As datas dos marcos saem das colunas de filiacoes.
  const condicaoAtual =
    typeof f.filiacao_condicao === "string" ? f.filiacao_condicao : null
  const dataCol = (v: unknown) => (typeof v === "string" ? v : null)
  const trilha = marcosDaTrilha(condicaoAtual, {
    created_at: dataCol(f.created_at),
    ficha_assinada_em: dataCol(f.ficha_assinada_em),
    filiacao_informada_fonte_em: dataCol(f.filiacao_informada_fonte_em),
    ativo_em: dataCol(f.ativo_em),
    desfiliacao_informada_fonte_em: dataCol(f.desfiliacao_informada_fonte_em),
    inativo_em: dataCol(f.inativo_em),
  })
  const proximaEtapa = proximaCondicao(condicaoAtual)
  // A caixa de advertência do e-mail "Sua empresa foi informada" (decisão de
  // 15/12/2026): só no avanço que o manda, e só com a opção ligada.
  const avisaPorEmail =
    podeEditar && avancoInformaEmpresa(condicaoAtual, proximaEtapa) ? await emailDaEmpresaInformadaLigado() : false

  // Ativo com todos os vínculos encerrados e contribuição por desconto (item
  // 20): o cartão pede a decisão. Quem paga por Pix ou boleto não depende de
  // vínculo aberto.
  const formaAtual = formaRecebimento(f.forma_recebimento)
  const semVinculoAberto =
    podeEditar &&
    condicaoAtual === "Ativo" &&
    f.filiacao_excluida !== true &&
    vinculos.length > 0 &&
    !filiacaoAberta &&
    formaAtual !== "pix" &&
    formaAtual !== "boleto"
  const ultimoEncerrado = [...vinculos].sort((a, b) =>
    String(b.data_desfiliacao ?? b.filiacao_data_saida ?? "").localeCompare(String(a.data_desfiliacao ?? a.filiacao_data_saida ?? ""))
  )[0]

  return (
    <>
      <div>
        <div className="mb-3 flex items-center justify-between">
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link href="/painel/filiados/lista">
              <ArrowLeft />
              Filiados
            </Link>
          </Button>
          <div className="flex items-center gap-2">
            <form action={iniciarVisualizacaoFiliado}>
              <input type="hidden" name="filiacaoId" value={f.id} />
              <Button variant="outline" size="sm" type="submit">
                <Eye />
                Visualizar área
              </Button>
            </form>
            {f.filiacao_excluida !== true && (
              <Button variant="outline" size="sm" asChild>
                {/* A mesma declaração da área do associado, emitida pela entidade. */}
                <a href={`/painel/filiados/${f.id}/declaracao`} target="_blank" rel="noopener">
                  <FileText />
                  Declaração de filiação
                </a>
              </Button>
            )}
            {podeEditar && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/painel/filiados/${f.id}/editar`}>
                  <Pencil />
                  Editar cadastro
                </Link>
              </Button>
            )}
            {podeLgpd && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/painel/filiados/${f.id}/lgpd`}>
                  <ShieldOff />
                  LGPD
                </Link>
              </Button>
            )}
          </div>
        </div>
        {leituras.falhas.length > 0 && (
          <div className="mb-4">
            <FalhaDeLeitura falhas={leituras.falhas} />
          </div>
        )}
        {visualizar === "cpf" && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>
              Não dá para visualizar a área deste filiado: o CPF do cadastro está
              ausente ou inválido, e a área do associado é encontrada pelo CPF.
              Corrija o CPF em Editar cadastro e tente de novo.
            </AlertDescription>
          </Alert>
        )}
        {salvo === "1" && (
          <Alert variant="success" className="mb-4">
            <AlertDescription>
              {ultimoVinculo === "1" && semVinculoAberto
                ? "Vínculo salvo. Era o último vínculo em aberto — decida abaixo o que acontece com a filiação."
                : "Cadastro atualizado com sucesso."}
            </AlertDescription>
          </Alert>
        )}
        {semVinculo && (
          <Alert
            variant={semVinculo === "erro" ? "destructive" : undefined}
            className={semVinculo === "erro" ? "mb-4" : "mb-4 border-success/40 text-success-fg"}
          >
            <AlertDescription>
              {semVinculo === "inativo"
                ? "Desfiliação concluída: o cadastro está Inativo. Ficou no prontuário."
                : semVinculo === "desfiliacao"
                  ? "Desfiliação iniciada: informe a empresa e avance a etapa no Acompanhamento."
                  : semVinculo === "continua"
                    ? "Registrado: continua filiado, pagando direto. Ficou no prontuário."
                    : "Não foi possível gravar. Tente de novo."}
            </AlertDescription>
          </Alert>
        )}
        {pedidoPortal && (
          <Alert
            variant={
              pedidoPortal.startsWith("erro:") ? "destructive" : pedidoPortal.startsWith("aviso:") ? "warning" : undefined
            }
            className={
              pedidoPortal.startsWith("erro:") || pedidoPortal.startsWith("aviso:")
                ? "mb-4"
                : "mb-4 border-success/40 text-success-fg"
            }
          >
            <AlertDescription>
              {pedidoPortal.startsWith("erro:")
                ? decodeURIComponent(pedidoPortal.slice(5))
                : pedidoPortal.startsWith("aviso:")
                  ? `E-mail confirmado e gravado na ficha. ${decodeURIComponent(pedidoPortal.slice(6))}`
                  : pedidoPortal === "desfiliacao"
                  ? "Desfiliação iniciada: informe a empresa e avance a etapa no Acompanhamento. O motivo do pedido foi para os vínculos abertos."
                  : pedidoPortal === "email"
                    ? "E-mail confirmado e gravado na ficha. O nascimento informado e os outros e-mails arquivados, quando houve, ficaram no prontuário."
                    : pedidoPortal === "aplicado"
                    ? "Pedido marcado como tratado. Ficou no prontuário."
                    : "Pedido arquivado. Ficou no prontuário."}
            </AlertDescription>
          </Alert>
        )}
        <PedidosPortal pedidos={pedidosPortal} nomesEmpresas={empresasDosPedidos} podeEditar={podeEditar} />
        {semVinculoAberto && (
          <SemVinculoAberto
            filiadoId={String(f.id)}
            ultimo={
              ultimoEncerrado
                ? {
                    fonte: ultimoEncerrado.fontePagadora ?? null,
                    saida: (ultimoEncerrado.data_desfiliacao ?? ultimoEncerrado.filiacao_data_saida ?? null) as string | null,
                    motivo: (ultimoEncerrado.desfiliacao_motivo ?? null) as string | null,
                  }
                : null
            }
          />
        )}
        {mesclado && (
          <Alert variant="success" className="mb-4">
            <AlertDescription>
              {mesclado === "1" ? "1 cadastro duplicado incorporado" : `${mesclado} cadastros duplicados incorporados`} a este.
              O histórico foi movido e a mesclagem ficou no prontuário.
              {vinculosUnificados &&
                (vinculosUnificados === "1"
                  ? " 1 vínculo repetido foi unido a outro da mesma fonte."
                  : ` ${vinculosUnificados} vínculos repetidos foram unidos a outros da mesma fonte.`)}
              {naoUnidos && ` Não foi possível unir ${naoUnidos} vínculo(s): eles continuam separados.`}
              {pendentes &&
                ` Não foi possível mover: ${pendentes.split(",").join(", ")} (o cadastro principal já tinha o mesmo registro).`}
            </AlertDescription>
          </Alert>
        )}
        {typeof f.mesclado_em_id === "string" && (
          <Alert variant="warning" className="mb-4">
            <AlertDescription>
              Este cadastro era duplicado e foi incorporado a outro.{" "}
              <Link href={`/painel/filiados/${f.mesclado_em_id}`} className="font-medium underline underline-offset-4">
                Abrir o cadastro que ficou
              </Link>
              .
            </AlertDescription>
          </Alert>
        )}
        {etapa === "ok" && (
          <Alert variant="success" className="mb-4">
            <AlertDescription>Etapa avançada.</AlertDescription>
          </Alert>
        )}
        {etapa === "fim" && (
          <Alert variant="warning" className="mb-4">
            <AlertDescription>
              Este cadastro já está no estágio final do processo.
            </AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight break-words min-w-0">
            {texto(f.nome_completo)}
          </h1>
          {f.filiacao_excluida === true ? (
            <Badge variant="error">
              Filiação excluída
            </Badge>
          ) : typeof f.filiacao_condicao === "string" ? (
            <CondicaoBadge condicao={f.filiacao_condicao} />
          ) : filiacaoAberta ? (
            // Fallback para registros sem condição: situação derivada dos vínculos
            <Badge variant="success">
              Ativo
            </Badge>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">
              Desfiliado
            </Badge>
          )}
          {typeof f.nome_social === "string" && f.nome_social.trim() && (
            <span className="text-muted-foreground text-sm">
              Nome social: {f.nome_social}
            </span>
          )}
        </div>
        <p className="text-muted-foreground mt-1 font-mono text-sm">
          {f.cpf ? formatarCpf(f.cpf) : "CPF não informado"}
          {f.matricula_sindical && <> · matrícula {f.matricula_sindical}</>}
          {matriculasAnteriores.length > 0 && (
            <span
              title={matriculasAnteriores
                .map((m) => `${m.matricula} até ${formatarData(m.ate.slice(0, 10))}${m.motivo ? ` — ${m.motivo}` : ""}`)
                .join("\n")}
            >
              {" "}
              (antes {matriculasAnteriores.map((m) => m.matricula).join(", ")})
            </span>
          )}
        </p>
      </div>

      {trilha && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  {trilha.processo === "filiacao"
                    ? "Processo de filiação"
                    : "Processo de desfiliação"}
                </CardTitle>
                <CardDescription>
                  Etapa atual: {condicaoAtual}
                </CardDescription>
              </div>
              {podeEditar && proximaEtapa && (
                <form action={avancarEtapa} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="filiado_id" value={f.id} />
                  <input
                    type="hidden"
                    name="redirect_to"
                    value={`/painel/filiados/${f.id}`}
                  />
                  {avancoAvisaFiliado(condicaoAtual, proximaEtapa) && (
                    <label className="text-muted-foreground flex items-center gap-2 text-xs">
                      <Checkbox name="avisar_filiado" defaultChecked />
                      Avisar o filiado
                    </label>
                  )}
                  <BotaoAvancarEtapa avisaPorEmail={avisaPorEmail} variant="outline" size="sm">
                    Avançar etapa
                    <ArrowRight />
                  </BotaoAvancarEtapa>
                </form>
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-1">
            <TrilhaEtapas marcos={trilha.marcos} />
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Identificação</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Campo rotulo="Nascimento">
                {formatarData(f.nascimento_data as string | null)}
              </Campo>
              <Campo rotulo="Sexo">{texto(f.sexo)}</Campo>
              <Campo rotulo="Primeira filiação em">
                {formatarData(primeiraFiliacao)}
              </Campo>
              <Campo rotulo="Atualizado em">
                {formatarData(f.updated_at as string | null)}
              </Campo>
              <div className="col-span-2">
                <Campo rotulo="Forma de recebimento">
                  {(() => {
                    const forma = formaRecebimento(f.forma_recebimento)
                    return forma ? ROTULOS_FORMA_RECEBIMENTO[forma] : "Não informada"
                  })()}
                </Campo>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contato</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-y-3">
              <Campo rotulo="Email pessoal">
                {texto(f.email_pessoal)}
                {avisoBloqueado(f.email_pessoal)}
              </Campo>
              <Campo rotulo="Email corporativo">
                {texto(f.email_corporativo)}
                {avisoBloqueado(f.email_corporativo)}
              </Campo>
              <div className="grid grid-cols-2 gap-x-4 [&>*]:min-w-0">
                <Campo rotulo="Telefone 1">
                  <span className="inline-flex items-center gap-1.5">
                    {formatarTelefone(f.telefone_1 as string | null)}
                    {f.telefone_1_whatsapp === true && (
                      <MessageCircle className="size-3.5 text-success-fg" aria-label="WhatsApp" />
                    )}
                  </span>
                </Campo>
                <Campo rotulo="Telefone 2">
                  <span className="inline-flex items-center gap-1.5">
                    {formatarTelefone(f.telefone_2 as string | null)}
                    {f.telefone_2_whatsapp === true && (
                      <MessageCircle className="size-3.5 text-success-fg" aria-label="WhatsApp" />
                    )}
                  </span>
                </Campo>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Endereço</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-y-3">
              <Campo rotulo="Endereço">{endereco || "—"}</Campo>
              <div className="grid grid-cols-2 gap-x-4 [&>*]:min-w-0">
                <Campo rotulo="Cidade / UF">
                  {texto(f.endereco_cidade) !== "—"
                    ? `${f.endereco_cidade}${f.endereco_estado ? ` / ${f.endereco_estado}` : ""}`
                    : "—"}
                </Campo>
                <Campo rotulo="CEP">
                  {formatarCep(f.endereco_cep as string | null)}
                </Campo>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contatos de emergência</CardTitle>
          <CardDescription>
            Quem avisar em caso de acidente ou urgência. O filiado também pode
            cadastrar os seus em Meu cadastro, no portal.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {emergencia.disponivel ? (
            <ContatosEmergencia
              contatos={emergencia.contatos}
              salvar={salvarContatoEmergenciaAction}
              excluir={excluirContatoEmergenciaAction}
              podeEditar={podeEditar}
              campos={{ filiado_id: String(f.id) }}
              mostrarOrigem
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              Rode <code>supabase/filiacao-contatos-emergencia.sql</code> no
              Supabase para ativar os contatos de emergência.
            </p>
          )}
        </CardContent>
      </Card>

      {verDadosBancarios && (
        <Card id="dados-bancarios" className="scroll-mt-20">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="grid gap-1.5">
                <CardTitle className="text-base">Dados bancários</CardTitle>
                <CardDescription>
                  Contas e chaves Pix do filiado — o destino dos reembolsos e de
                  outros pagamentos a ele. O principal é o usado primeiro.
                </CardDescription>
              </div>
              {podeEditar && (
                <PedirDadosBancarios
                  dono={{ tipo: "filiado", id: String(f.id) }}
                  emailSugerido={ouNulo(f.email_pessoal) ?? ouNulo(f.email_corporativo)}
                  telefoneSugerido={f.telefone_2_whatsapp === true && f.telefone_1_whatsapp !== true ? ouNulo(f.telefone_2) : ouNulo(f.telefone_1)}
                  pendente={pedidoBancario}
                />
              )}
            </div>
          </CardHeader>
          <CardContent>
            <DadosBancariosFiliado
              filiadoId={String(f.id)}
              dados={dadosBancarios}
              podeEditar={podeEditar}
              cpfFiliado={typeof f.cpf === "string" ? f.cpf : null}
            />
            <div className="mt-3">
              <ContasOutrosCadastros tipo="filiado" id={String(f.id)} />
            </div>
          </CardContent>
        </Card>
      )}

      {(contatos.emails.length > 0 || contatos.telefones.length > 0 || contatos.enderecos.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Outros contatos
              <span className="text-muted-foreground ml-2 text-sm font-normal">
                {contatos.emails.length} e-mail(s) · {contatos.telefones.length} telefone(s) · {contatos.enderecos.length} endereço(s)
              </span>
            </CardTitle>
            <CardDescription>
              Tudo que a entidade tem desta pessoa além do que cabe no cadastro. O que
              já está no cadastro aparece marcado; o resto veio do sistema antigo ou de
              cadastros posteriores.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3 [&>*]:min-w-0">
            <div>
              <p className="text-muted-foreground mb-1 text-xs font-medium uppercase tracking-wide">E-mails</p>
              {contatos.emails.length === 0 ? (
                <p className="text-muted-foreground text-sm">—</p>
              ) : (
                <ul className="grid gap-1 text-sm">
                  {contatos.emails.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate">{e.email}</span>
                      {e.favorito && <Badge variant="outline">principal</Badge>}
                      {e.noCadastro && <Badge variant="secondary">no cadastro</Badge>}
                      {emailsBloqueados.has(e.email) && <Badge variant="destructive">bloqueado</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-muted-foreground mb-1 text-xs font-medium uppercase tracking-wide">Telefones</p>
              {contatos.telefones.length === 0 ? (
                <p className="text-muted-foreground text-sm">—</p>
              ) : (
                <ul className="grid gap-1 text-sm">
                  {contatos.telefones.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-1.5">
                      <span className="tabular-nums">{formatarTelefone(t.numero)}</span>
                      {t.whatsapp && <MessageCircle className="size-3.5 text-success-fg" aria-label="WhatsApp" />}
                      {t.tipo && <span className="text-muted-foreground text-xs">{t.tipo}</span>}
                      {t.noCadastro && <Badge variant="secondary">no cadastro</Badge>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-muted-foreground mb-1 text-xs font-medium uppercase tracking-wide">Endereços</p>
              {contatos.enderecos.length === 0 ? (
                <p className="text-muted-foreground text-sm">—</p>
              ) : (
                <ul className="grid gap-2 text-sm">
                  {contatos.enderecos.map((a) => (
                    <li key={a.id}>
                      <p className="flex flex-wrap items-center gap-1.5">
                        <span>{a.linha1 || "—"}</span>
                        {a.nome && <span className="text-muted-foreground text-xs">{a.nome}</span>}
                        {a.noCadastro && <Badge variant="secondary">no cadastro</Badge>}
                      </p>
                      {a.linha2 && <p className="text-muted-foreground text-xs">{a.linha2}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Consentimentos</CardTitle>
          <CardDescription>
            Termos de LGPD e de desconto que o filiado aceitou, e se recebe a mala direta
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Consentimento
            titulo="Proteção de dados (LGPD)"
            data={f.tl_lgpd_data as string | null}
            termo={aceites.lgpd}
          />
          <Consentimento
            titulo="Desconto em folha"
            data={f.tl_desconto_data as string | null}
            termo={aceites.desconto}
          />
          <div className="rounded-lg border p-4">
            <p className="text-sm font-medium">Comunicados por e-mail</p>
            <p className="text-muted-foreground mt-1 text-xs">
              {typeof f.comunicados_optout_em === "string" && f.comunicados_optout_em
                ? `Não recebe a mala direta: pediu em ${formatarData(f.comunicados_optout_em)}${
                    ROTULO_ORIGEM_DESCADASTRO[f.comunicados_optout_origem as OrigemDescadastro]
                      ? ` ${ROTULO_ORIGEM_DESCADASTRO[f.comunicados_optout_origem as OrigemDescadastro]}`
                      : ""
                  }`
                : "Recebe a mala direta"}
            </p>
            {podeComunicados && "comunicados_optout_em" in f && (
              <form action={alterarComunicadosFichaAction} className="mt-3">
                <input type="hidden" name="filiacao_id" value={String(f.id)} />
                <input type="hidden" name="receber" value={f.comunicados_optout_em ? "1" : "0"} />
                <Button type="submit" variant="outline" size="sm">
                  {f.comunicados_optout_em ? "Voltar a enviar" : "Parar de enviar"}
                </Button>
              </form>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">
              Histórico de filiação
              <span className="text-muted-foreground ml-2 text-sm font-normal">
                {vinculos.length} registro{vinculos.length === 1 ? "" : "s"}
              </span>
            </CardTitle>
            {podeEditar && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/painel/filiados/${f.id}/vinculos/novo`}>
                  <Plus />
                  Adicionar vínculo
                </Link>
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {vinculos.length === 0 ? (
            <EstadoVazio>
              Nenhum vínculo registrado.
            </EstadoVazio>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fonte pagadora</TableHead>
                    <TableHead>Cargo</TableHead>
                    <TableHead className="hidden md:table-cell">
                      Lotação
                    </TableHead>
                    <TableHead className="hidden lg:table-cell">
                      Matrícula
                    </TableHead>
                    <TableHead>Admissão</TableHead>
                    <TableHead className="hidden xl:table-cell">
                      Demissão
                    </TableHead>
                    <TableHead>Filiação</TableHead>
                    <TableHead>Desfiliação</TableHead>
                    <TableHead>Documentos</TableHead>
                    {podeEditar && <TableHead className="w-10" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vinculos.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="max-w-52 truncate font-medium">
                        {v.fontePagadora ?? "—"}
                        {v.reconstruido && (
                          <Badge
                            variant="outline"
                            className="ml-2 align-middle"
                            title="Vínculo derivado do cadastro do sistema antigo, não registrado por alguém aqui. Traz o que aquele cadastro guardava; campo em branco é campo que a origem não tinha."
                          >
                            reconstruído
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground max-w-40 truncate">
                        {v.cargo ??
                          v.fonte_pg_cargo ??
                          (v.fundoPensao ? "não aplicável" : "—")}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden max-w-40 truncate md:table-cell">
                        {v.lotacao ?? (v.fundoPensao ? "não aplicável" : "—")}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden lg:table-cell">
                        {v.matricula ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {formatarData(
                          v.data_entrada_admissao ?? v.fonte_pg_admissao
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden whitespace-nowrap xl:table-cell">
                        {formatarData(v.data_saida_demissao)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatarData(v.data_filiacao ?? v.filiacao_data_adesao)}
                      </TableCell>
                      <TableCell>
                        {formatarData(
                          v.data_desfiliacao ?? v.filiacao_data_saida
                        )}
                        {/* Motivo da desfiliação (alimenta o churn): é de
                            cada vínculo, editado no lápis da linha. */}
                        {(v.data_desfiliacao || v.filiacao_data_saida) && (
                          <span
                            className={
                              v.desfiliacao_motivo
                                ? "text-muted-foreground block text-xs"
                                : "text-warning-fg block text-xs"
                            }
                          >
                            {v.desfiliacao_motivo
                              ? rotuloMotivoDesfiliacao(v.desfiliacao_motivo)
                              : "Motivo não informado"}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="flex flex-wrap items-center gap-1">
                          {/* Só o documento que EXISTE aparece; a falta é
                              apontada pela advertência de pendências. */}
                          {v.fichaUrl && (
                            <a
                              href={v.fichaUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Abrir a ficha de filiação"
                            >
                              <Badge variant="success" className="hover:underline">
                                ficha
                              </Badge>
                            </a>
                          )}
                          {v.cartaUrl && (
                            <a
                              href={v.cartaUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Abrir a carta de desfiliação"
                            >
                              <Badge variant="success" className="hover:underline">
                                carta
                              </Badge>
                            </a>
                          )}
                          {v.pendencias.length > 0 && (
                            <span
                              className="text-warning-fg inline-flex items-center gap-1 text-xs"
                              title={`Faltam: ${v.pendencias.join(", ")}`}
                            >
                              <TriangleAlert className="size-4" aria-hidden />
                              <span className="sr-only">Pendências:</span>
                              {v.pendencias.length}
                            </span>
                          )}
                          {v.documentoNoBubble && (
                            <Badge
                              variant="warning"
                              title="Arquivo ainda hospedado no sistema antigo"
                            >
                              no Bubble
                            </Badge>
                          )}
                        </span>
                      </TableCell>
                      {podeEditar && (
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            asChild
                            className="size-7"
                          >
                            <Link
                              href={`/painel/filiados/${f.id}/vinculos/${v.id}`}
                              aria-label="Editar vínculo"
                            >
                              <Pencil className="size-3.5" />
                            </Link>
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">
                Contribuições
                <span className="text-muted-foreground ml-2 text-sm font-normal">
                  {contribuicoes.total.toLocaleString("pt-BR")} no total —
                  últimas {contribuicoes.ultimas.length}
                </span>
              </CardTitle>
              <Button variant="outline" size="sm" asChild>
                <Link href={`/painel/filiados/${f.id}/contribuicoes`}>
                  Ver todas
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {contribuicoes.ultimas.length === 0 ? (
              <EstadoVazio>
                Nenhuma contribuição registrada.
              </EstadoVazio>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Competência</TableHead>
                    <TableHead className="hidden sm:table-cell">Fonte</TableHead>
                    <TableHead className="hidden md:table-cell">Tipo</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contribuicoes.ultimas.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium whitespace-nowrap">
                        {c.competencia ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden max-w-40 truncate sm:table-cell">
                        {c.fonte ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden md:table-cell">
                        {c.tipo ?? "—"}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">
                        {formatarMoeda(c.valor)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">
                Reembolsos
                <span className="text-muted-foreground ml-2 text-sm font-normal">
                  {reembolsosFiliacao.total.toLocaleString("pt-BR")} no total
                  {reembolsosFiliacao.totalPago > 0 && ` · ${formatarMoeda(reembolsosFiliacao.totalPago)} pagos`}
                </span>
              </CardTitle>
              {podeReembolsar && (
                <div className="flex items-center gap-2">
                  {reembolsosFiliacao.total > 0 && (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/painel/filiados/reembolsos?filiado=${f.id}`}>Ver todos</Link>
                    </Button>
                  )}
                  <Button size="sm" asChild>
                    <Link href={`/painel/filiados/reembolsos/novo?filiado=${f.id}`}>
                      <Plus />
                      Lançar reembolso
                    </Link>
                  </Button>
                </div>
              )}
            </div>
            <CardDescription>
              O que a entidade devolveu a esta pessoa — desconto de greve, cobrança
              indevida, despesas — com a justificativa de cada um.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {reembolsosFiliacao.ultimos.length === 0 ? (
              <EstadoVazio>
                Nenhum reembolso registrado para este filiado.
              </EstadoVazio>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Justificativa</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead>Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reembolsosFiliacao.ultimos.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap">{formatarData(r.data)}</TableCell>
                      <TableCell className="max-w-64 truncate" title={r.justificativa ?? undefined}>
                        {r.justificativa ?? "—"}
                        {r.projeto && (
                          <span className="text-muted-foreground block truncate text-xs">{r.projeto}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">
                        {formatarMoeda(r.ordem?.valor_pago ?? r.valor)}
                      </TableCell>
                      <TableCell>
                        {r.ordem ? <SituacaoBadge situacao={r.ordem.situacao} /> : <span className="text-muted-foreground text-xs">sem ordem</span>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Ordens de pagamento em favor do filiado
              <span className="text-muted-foreground ml-2 text-sm font-normal">
                {reembolsos.total.toLocaleString("pt-BR")} no total
              </span>
            </CardTitle>
            <CardDescription>
              Pagamentos do Financeiro em que esta pessoa é a favorecida — alcança
              quem tem login no sistema.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {reembolsos.ultimos.length === 0 ? (
              <EstadoVazio>
                Nenhuma ordem de pagamento em favor deste filiado.
              </EstadoVazio>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Descrição</TableHead>
                    <TableHead className="hidden sm:table-cell">Tipo</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead>Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reembolsos.ultimos.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="max-w-44 truncate font-medium">
                        {r.descricao ?? r.codigo ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden max-w-36 truncate sm:table-cell">
                        {r.tipo ?? "—"}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap tabular-nums">
                        {formatarMoeda(r.valor_pago)}
                      </TableCell>
                      <TableCell>
                        <SituacaoBadge situacao={r.situacao} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">
              Prontuário
              <span className="text-muted-foreground ml-2 text-sm font-normal">
                {prontuario.disponivel
                  ? `${prontuario.total.toLocaleString("pt-BR")} apontamento${prontuario.total === 1 ? "" : "s"} — últimos ${prontuario.apontamentos.length}`
                  : "indisponível"}
              </span>
            </CardTitle>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/painel/filiados/${f.id}/prontuario`}>
                {podeEditar ? "Ver todos / registrar" : "Ver todos"}
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {!prontuario.disponivel ? (
            <p className="text-muted-foreground text-sm">
              A tabela do prontuário ainda não existe no banco.
            </p>
          ) : prontuario.apontamentos.length === 0 ? (
            <EstadoVazio className="py-4">
              Nenhum apontamento registrado.
            </EstadoVazio>
          ) : (
            <ul className="grid gap-2.5">
              {prontuario.apontamentos.map((a) => (
                <li key={a.id} className="flex items-start gap-3 text-sm">
                  <span className="text-muted-foreground w-20 shrink-0 text-xs leading-5 tabular-nums">
                    {formatarData(a.data)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate">
                      {a.descricao ?? "—"}
                    </span>
                    <span className="text-muted-foreground block text-xs">
                      {[a.tipo, a.autor && `por ${a.autor}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {outrosRegistros.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Outros registros deste CPF
              <span className="text-muted-foreground ml-2 text-sm font-normal">
                dado migrado do Bubble — mesma pessoa
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {outrosRegistros.map((o) => (
              <Link
                key={o.id}
                href={`/painel/filiados/${o.id}`}
                className="hover:bg-muted/60 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm transition-colors"
              >
                <span className="font-medium">{o.nome_completo ?? "(sem nome)"}</span>
                <span className="text-muted-foreground flex items-center gap-3 text-xs">
                  {o.matricula_sindical && <span>mat. {o.matricula_sindical}</span>}
                  <span>cadastro {formatarData(o.created_at)}</span>
                  {o.filiacao_excluida === true ? (
                    <Badge variant="error">
                      Excluída
                    </Badge>
                  ) : (
                    <CondicaoBadge condicao={o.filiacao_condicao} />
                  )}
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}
    </>
  )
}
