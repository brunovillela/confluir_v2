import type { Metadata } from "next"
import Link from "next/link"
import { Building2, ChevronRight } from "lucide-react"

import { AcaoVisualizacao } from "@/components/acao-visualizacao"
import { AvisoDaUrl } from "@/components/portal/aviso-da-url"
import { AvisoPrimeiroAcesso } from "@/components/portal/aviso-primeiro-acesso"
import { CabecalhoPagina } from "@/components/portal/cabecalho-pagina"
import { EstadoVazio } from "@/components/portal/estado-vazio"
import { CondicaoBadge } from "@/app/painel/filiados/condicao-badge"
import { TrilhaEtapas } from "@/components/trilha-etapas"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { getSessaoPortal } from "@/lib/auth"
import { requireVisualizacaoPortal } from "@/lib/visualizacao-filiado"
import { formatarCpf } from "@/lib/cpf"
import { vinculosDoFiliado, type VinculoDoPortal } from "@/lib/db/cadastro-portal"
import { cadastroDoFiliado } from "@/lib/db/filiado-portal"
import { bloqueioDaParte, opcoesDaParte, rotasDesabilitadas } from "@/lib/db/portal-partes"
import { primeiroAcessoDaSessao } from "@/lib/db/portal-primeiro-acesso"
import { marcosDaTrilha, ROTULOS_FORMA_RECEBIMENTO } from "@/lib/filiacao"
import { emailsParaASenha, MAX_EMAILS_SENHA } from "@/lib/email-da-senha"
import { formatarData } from "@/lib/formato"
import { opcoesPadrao } from "@/lib/portal-partes-constantes"

import { ContatosEmergencia } from "@/components/contatos-emergencia"
import { listarContatosEmergencia } from "@/lib/db/filiacao-contatos-emergencia"

import { minhasAlteracoes, minhasContas } from "@/lib/db/meus-dados-bancarios"
import { pedidoPendente } from "@/lib/db/filiacao-pedidos-portal"
import { opcoesFontesPublicas } from "@/lib/db/filiacao-publica"

import { excluirMeuContatoEmergencia, informarMudancaEmpregoAction, salvarMeuContatoEmergencia } from "./actions"
import { avisoDoEmail, resumoDoPrimeiroAcesso, TEXTO_AVISO_EMAIL } from "../primeiro-acesso/regras"
import { CadastroForm } from "./cadastro-form"
import { MinhasContas } from "./minhas-contas"
import { MudancaEmpregoForm } from "./mudanca-emprego-form"
import { GRUPOS_CADASTRO } from "./validacao"

export const metadata: Metadata = { title: "Meu cadastro" }

/** Pedidos de correção vão ao Atendimento com o assunto já escolhido (A34). */
function linkAtendimento(titulo: string): string {
  return `/portal/atendimento?${new URLSearchParams({ assunto: "cadastro", titulo })}`
}
const LINK_CORRECAO = linkAtendimento("Correção no meu cadastro")
const LINK_VINCULO = linkAtendimento("Mudança no vínculo com a fonte pagadora")

/** "a, b e c" */
function juntar(itens: string[]): string {
  return itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`
}

/**
 * O que o associado atualiza por aqui, conforme a Área do associado: os
 * grupos liberados e, se o cartão estiver ligado, os contatos de emergência.
 */
function oQueAtualiza(grupos: readonly string[], emergencia: boolean): string[] {
  const tem = (g: keyof typeof GRUPOS_CADASTRO) => grupos.includes(g)
  const itens: string[] = []
  if (tem("telefones")) itens.push("telefones")
  if (tem("email_pessoal") && tem("email_corporativo")) itens.push("e-mails")
  else if (tem("email_pessoal")) itens.push("o e-mail pessoal")
  else if (tem("email_corporativo")) itens.push("o e-mail corporativo")
  if (tem("endereco")) itens.push("endereço")
  if (emergencia) itens.push("contatos de emergência")
  return itens
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="mt-0.5 text-sm">{children ?? "—"}</dd>
    </div>
  )
}

/** Cargo/lotação: o valor, "não se aplica" em fundo de pensão, ou "não informado". */
function doPosto(valor: string | null, v: VinculoDoPortal): string {
  return valor ?? (v.fundoPensao ? "Não se aplica (fundo de pensão)" : "Não informado")
}

function um(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

export default async function CadastroPage({
  searchParams,
}: {
  searchParams: Promise<{ salvo?: string | string[] }>
}) {
  const { filiado, preview } = await requireVisualizacaoPortal()
  const salvo = um((await searchParams).salvo)
  const avisoEmail = avisoDoEmail(salvo)
  const [cadastro, emergencia, vinculos, sessao, opcoes, pausa, desligadas, primeiroAcesso] = await Promise.all([
    cadastroDoFiliado(filiado.cpf),
    listarContatosEmergencia({ cpf: filiado.cpf, filiadoId: filiado.filiacaoId }),
    // Falha na leitura dos vínculos não derruba a página: o card avisa.
    vinculosDoFiliado(filiado.cpf, filiado.filiacaoId).catch(() => null),
    // E-mail da conta de acesso (A25) — só na sessão do próprio filiado; na
    // visualização a sessão é a da gestão.
    preview ? Promise.resolve(null) : getSessaoPortal(),
    // Área do associado: na dúvida, vale o de sempre (tudo editável, sem pausa).
    opcoesDaParte("cadastro").catch(() => opcoesPadrao("cadastro")),
    // Meu cadastro suspenso ou o portal em modo de consulta: só consulta.
    bloqueioDaParte("cadastro").catch(() => null),
    rotasDesabilitadas().catch(() => [] as string[]),
    // Meu cadastro abre antes do primeiro acesso; o Atendimento, não.
    primeiroAcessoDaSessao(),
  ])
  const pausado = pausa !== null
  // Pedir a conta bancária e avisar a mudança de emprego esperam o primeiro
  // acesso (decisão de 15/12/2026); o resto da página é por onde ele se cumpre.
  // Em pausa, a pausa já explica: o aviso do primeiro acesso fica de fora.
  const esperaPrimeiroAcesso = primeiroAcesso.pendente && !pausado
  const ESPERA = "Espera o primeiro acesso — veja o aviso no topo da página."
  // A senha criada aqui vai para a conta da sessão, e a entrada por CPF passa
  // a conferir essa conta (marca da última senha, lib/email-da-senha.ts) — só
  // que ela só enxerga o e-mail de sempre e os que recebem o código. Fora
  // deles: a conta do e-mail que saiu do cadastro (depois de trocar o e-mail
  // de acesso) ou a de um e-mail além dos que recebem o código.
  const emailDaConta = sessao?.user.email?.trim().toLowerCase() ?? null
  const contaForaDoCadastro = !!emailDaConta && filiado.emails.length > 0 && !filiado.emails.includes(emailDaConta)
  const contaForaDaEntrada =
    contaForaDoCadastro ||
    (!!emailDaConta &&
      filiado.emails.length > 0 &&
      !emailsParaASenha(filiado.email, filiado.emails, MAX_EMAILS_SENHA).includes(emailDaConta))
  // Mudança de emprego (item 34): as empresas da entidade e o pedido em análise.
  const [empresasDaEntidade, mudancaPendente] = await Promise.all([
    opcoesFontesPublicas().catch(() => []),
    pedidoPendente(filiado.filiacaoId, "emprego").catch(() => null),
  ])
  // Conta bancária (item 34): só para o próprio associado. Na visualização pela
  // gestão nem é lida — o painel tem a ficha, com a permissão dele. Some sem a
  // migração ou se a leitura falhar.
  const contaBancaria =
    preview || !opcoes.dados_bancarios
      ? null
      : await (async () => {
          const dono = { tipo: "filiado" as const, id: filiado.filiacaoId }
          const { disponivel, lista } = await minhasAlteracoes(dono)
          return disponivel ? { alteracoes: lista, contas: await minhasContas(dono, lista) } : null
        })().catch(() => null)
  // Links para partes desabilitadas somem (o pedido à secretaria vira texto).
  // Com o primeiro acesso pendente, também: o Atendimento espera por ele, e o
  // link levaria ao "Antes de começar" — o vai-e-volta de quem está aqui
  // justamente para completar os dados (como na página do primeiro acesso).
  const comAtendimento = !desligadas.includes("/portal/atendimento") && !primeiroAcesso.pendente
  const comContribuicao = !desligadas.includes("/portal/contribuicao")
  const mostrarEmergencia = emergencia.disponivel && opcoes.contatos_emergencia
  const atualiza = oQueAtualiza(opcoes.campos_editaveis, mostrarEmergencia)
  const pecaCorrecao = comAtendimento ? (
    <Link href={LINK_CORRECAO} className="text-primary font-medium underline underline-offset-4">
      peça a correção pelo Atendimento
    </Link>
  ) : (
    "peça a correção à secretaria"
  )

  // Trilha de etapas (só quando há filiação/desfiliação em andamento).
  const trilha = cadastro
    ? marcosDaTrilha(cadastro.filiacao_condicao, {
        created_at: cadastro.created_at,
        ficha_assinada_em: cadastro.ficha_assinada_em,
        filiacao_informada_fonte_em: cadastro.filiacao_informada_fonte_em,
        ativo_em: cadastro.ativo_em,
        desfiliacao_informada_fonte_em: cadastro.desfiliacao_informada_fonte_em,
        inativo_em: cadastro.inativo_em,
      })
    : null
  const filiadoDesde = vinculos?.filiadoDesde ?? cadastro?.ativo_em?.slice(0, 10) ?? null

  return (
    <>
      <CabecalhoPagina
        secao="/portal/cadastro"
        titulo="Meu cadastro"
        subtitulo={
          atualiza.length > 0 ? (
            <>
              Você pode atualizar {juntar(atualiza)}. Os demais dados são
              alterados pela secretaria da entidade — {pecaCorrecao}.
            </>
          ) : (
            <>Os seus dados são alterados pela secretaria da entidade — {pecaCorrecao}.</>
          )
        }
      />

      {salvo === "1" && (
        <AvisoDaUrl parametros={["salvo"]}>
          <Alert variant="success">
            <AlertDescription>Cadastro atualizado com sucesso.</AlertDescription>
          </Alert>
        </AvisoDaUrl>
      )}
      {avisoEmail && (
        <AvisoDaUrl parametros={["salvo"]}>
          <Alert variant="success">
            <AlertDescription>{TEXTO_AVISO_EMAIL[avisoEmail]}</AlertDescription>
          </Alert>
        </AvisoDaUrl>
      )}
      {salvo === "emprego" && (
        <AvisoDaUrl parametros={["salvo"]}>
          <Alert variant="success">
            <AlertDescription>
              Recebemos a sua mudança de emprego. A entidade confere e atualiza o seu vínculo — o desconto passa a vir da
              nova empresa depois que ela for informada.
            </AlertDescription>
          </Alert>
        </AvisoDaUrl>
      )}

      {esperaPrimeiroAcesso && (contaBancaria || !mudancaPendente) && (
        <AvisoPrimeiroAcesso
          resumo={resumoDoPrimeiroAcesso(primeiroAcesso)}
          destino="/portal/cadastro"
          aqui="Aqui você confere e atualiza os seus dados."
          para={
            contaBancaria && !mudancaPendente
              ? "pedir a conta bancária ou informar mudança de emprego"
              : contaBancaria
                ? "pedir a conta bancária"
                : "informar mudança de emprego"
          }
        />
      )}

      {!cadastro ? (
        <Alert variant="destructive">
          <AlertDescription>
            Não foi possível carregar seu cadastro — fale com o sindicato.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {/* Retorno do pedido de desistência (contrato com a frente da
              desfiliação): a confirmação fica junto da trilha, e a trilha
              vem antes de tudo — é o que a pessoa veio acompanhar. */}
          {salvo === "desfiliacao" && (
            <AvisoDaUrl parametros={["salvo"]}>
              <Alert variant="success">
                <AlertDescription>
                  {trilha?.processo === "desfiliacao"
                    ? "Pedido de desistência registrado — acompanhe as etapas abaixo."
                    : "Pedido de desistência registrado. A secretaria dá andamento e você acompanha por aqui."}
                </AlertDescription>
              </Alert>
            </AvisoDaUrl>
          )}

          {trilha && (
            <Card>
              <CardHeader>
                <CardTitle role="heading" aria-level={2}>
                  {trilha.processo === "desfiliacao"
                    ? "Andamento da sua desfiliação"
                    : "Andamento da sua filiação"}
                </CardTitle>
                <CardDescription>
                  Acompanhe em que etapa está o seu processo.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-1">
                <TrilhaEtapas marcos={trilha.marcos} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>Identificação</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                <Campo rotulo="Nome completo">{cadastro.nome_completo}</Campo>
                <Campo rotulo="CPF">
                  {cadastro.cpf ? formatarCpf(cadastro.cpf) : "—"}
                </Campo>
                <Campo rotulo="Matrícula sindical">
                  {cadastro.matricula_sindical}
                </Campo>
                <Campo rotulo="Condição da filiação">
                  <CondicaoBadge condicao={cadastro.filiacao_condicao} />
                </Campo>
                <Campo rotulo="Filiação desde">{formatarData(filiadoDesde)}</Campo>
                <Campo rotulo="Nascimento">
                  {formatarData(cadastro.nascimento_data)}
                </Campo>
                <Campo rotulo="Sexo">{cadastro.sexo}</Campo>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>Seu vínculo com a fonte pagadora</CardTitle>
              <CardDescription>
                Onde a sua contribuição é descontada e com qual matrícula. Quem
                altera estes dados é a secretaria.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              {!vinculos ? (
                <Alert variant="warning">
                  <AlertDescription>
                    Não foi possível carregar os seus vínculos agora. Tente de
                    novo daqui a pouco.
                  </AlertDescription>
                </Alert>
              ) : vinculos.abertos.length === 0 ? (
                <EstadoVazio
                  compacto
                  icone={Building2}
                  titulo="Nenhum vínculo em aberto com fonte pagadora no seu cadastro."
                  descricao="Se você trabalha (ou é aposentado ou pensionista) em uma empresa ou fundo de pensão que desconta a contribuição, avise a secretaria."
                />
              ) : (
                vinculos.abertos.map((v) => (
                  <div key={v.id} className="grid gap-3 rounded-lg border p-3">
                    <p className="text-sm font-medium">
                      {v.fonte ?? "Fonte pagadora não informada"}
                    </p>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                      <Campo rotulo="Matrícula na fonte">{v.matricula ?? "Não informada"}</Campo>
                      <Campo rotulo="Condição na fonte">{v.condicaoNaFonte ?? "Não informada"}</Campo>
                      <Campo rotulo="Filiação por esta fonte desde">{formatarData(v.desde)}</Campo>
                      <Campo rotulo="Cargo">{doPosto(v.cargo, v)}</Campo>
                      <Campo rotulo="Lotação">{doPosto(v.lotacao, v)}</Campo>
                      {v.admissao && <Campo rotulo="Admissão">{formatarData(v.admissao)}</Campo>}
                    </dl>
                  </div>
                ))
              )}

              {vinculos?.forma && (
                <p className="text-sm">
                  <span className="text-muted-foreground">Forma de contribuição: </span>
                  {ROTULOS_FORMA_RECEBIMENTO[vinculos.forma]}
                </p>
              )}

              {vinculos && vinculos.anteriores.length > 0 && (
                <details className="group">
                  {/* `flex` tira o triângulo nativo do <summary>: a seta
                      diz que abre e fecha. */}
                  <summary className="text-primary flex min-h-11 cursor-pointer items-center gap-1 text-sm font-medium">
                    <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
                    Vínculos anteriores ({vinculos.anteriores.length})
                  </summary>
                  <ul className="grid gap-2 pt-1">
                    {vinculos.anteriores.map((v) => (
                      <li key={v.id} className="text-sm">
                        <span className="font-medium">{v.fonte ?? "Fonte pagadora não informada"}</span>
                        <span className="text-muted-foreground">
                          {v.matricula ? ` · matrícula ${v.matricula}` : ""} · de{" "}
                          {formatarData(v.desde)} a {formatarData(v.ate)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <div className="grid gap-2">
                {/* Mudança de emprego ou de lotação tem cartão próprio, logo
                    abaixo: o pedido estruturado chega a Pedidos do portal e à
                    ficha. Pelo Atendimento ficam aposentadoria e matrícula. Em
                    pausa o cartão não recebe pedido novo: fica o texto de
                    sempre (sem prometer o Atendimento, que no portal em modo
                    de consulta também recusa). Com uma mudança em conferência,
                    o cartão só mostra o envio (a action recusa outro pedido):
                    o texto manda ver o cartão, não informar. */}
                <p className="text-muted-foreground text-sm">
                  {pausado ? (
                    <>
                      Mudou de lotação, se aposentou ou a matrícula está diferente?
                      Avise a secretaria: é isso que garante o desconto no
                      contracheque certo.
                    </>
                  ) : (
                    <>
                      Se aposentou ou a matrícula está diferente? Avise a
                      secretaria: é isso que garante o desconto no contracheque
                      certo. Mudou de emprego ou de lotação?{" "}
                      {mudancaPendente
                        ? "Veja o cartão logo abaixo."
                        : esperaPrimeiroAcesso
                          ? "Informe no cartão logo abaixo, depois do primeiro acesso."
                          : "Informe no cartão logo abaixo."}
                    </>
                  )}
                </p>
                {(comAtendimento || comContribuicao) && (
                  <div className="flex flex-wrap gap-2">
                    {comAtendimento && (
                      <Button asChild variant="outline">
                        <Link href={LINK_VINCULO}>Avisar que algo mudou</Link>
                      </Button>
                    )}
                    {comContribuicao && (
                      <Button asChild variant="ghost">
                        <Link href="/portal/contribuicao">Ver minhas contribuições</Link>
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Em pausa, o pedido já enviado continua à vista ("o que você já
              tem aqui continua disponível para consulta", AvisoParteSuspensa);
              só o formulário sai (o envio também é recusado na action). Em
              pausa e sem pedido, o cartão não aparece. */}
          {(!pausado || mudancaPendente) && (
            <Card>
              <CardHeader>
                <CardTitle role="heading" aria-level={2}>Mudou de emprego ou de lotação?</CardTitle>
                <CardDescription>
                  Avise a entidade para o desconto da mensalidade continuar certo: ela confere e atualiza o seu vínculo.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {mudancaPendente ? (
                  <p className="text-sm">
                    Você informou uma mudança em {formatarData(mudancaPendente.criadoEm)}. A entidade está conferindo.
                  </p>
                ) : esperaPrimeiroAcesso ? (
                  <p className="text-muted-foreground text-sm">{ESPERA}</p>
                ) : !pausado ? (
                  <MudancaEmpregoForm action={informarMudancaEmpregoAction} empresas={empresasDaEntidade} preview={preview} />
                ) : null}
              </CardContent>
            </Card>
          )}

          <CadastroForm
            somenteLeitura={preview}
            pausado={pausado}
            gruposEditaveis={opcoes.campos_editaveis}
            emailAcesso={filiado.email}
            emailConta={sessao?.user.email ?? null}
            linkTrocaEmail={comAtendimento ? linkAtendimento("Trocar o e-mail de acesso") : null}
            linkCorrecao={comAtendimento ? LINK_CORRECAO : null}
            contato={{
              email_pessoal: cadastro.email_pessoal,
              email_corporativo: cadastro.email_corporativo,
              telefone_1: cadastro.telefone_1,
              telefone_1_whatsapp: cadastro.telefone_1_whatsapp,
              telefone_2: cadastro.telefone_2,
              telefone_2_whatsapp: cadastro.telefone_2_whatsapp,
              endereco_cep: cadastro.endereco_cep,
              endereco_logradouro: cadastro.endereco_logradouro,
              endereco_numero: cadastro.endereco_numero,
              endereco_complemento: cadastro.endereco_complemento,
              endereco_bairro: cadastro.endereco_bairro,
              endereco_cidade: cadastro.endereco_cidade,
              endereco_estado: cadastro.endereco_estado,
            }}
          />

          {/* Some sem o SQL ou quando a entidade desliga o cartão (Área do
              associado); em pausa, a lista fica só para consulta. */}
          {mostrarEmergencia && (
            <Card>
              <CardHeader>
                <CardTitle role="heading" aria-level={2}>Contatos de emergência</CardTitle>
                <CardDescription>
                  Quem o sindicato deve avisar se você sofrer um acidente ou
                  precisar de ajuda durante uma atividade. Até 5 pessoas.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ContatosEmergencia
                  contatos={emergencia.contatos}
                  salvar={salvarMeuContatoEmergencia}
                  excluir={excluirMeuContatoEmergencia}
                  podeEditar={!pausado}
                  preview={preview}
                />
              </CardContent>
            </Card>
          )}

          {contaBancaria && (
            <MinhasContas
              cpf={filiado.cpf}
              contas={contaBancaria.contas}
              alteracoes={contaBancaria.alteracoes}
              podeEditar={!pausado && !esperaPrimeiroAcesso}
              podeCancelar={!pausado}
              espera={esperaPrimeiroAcesso ? ESPERA : null}
            />
          )}

          {/* Quem só entra pelo código do e-mail precisa de onde criar a
              senha dentro do portal (A66): a tela é a /definir-senha, que
              exige a sessão aberta — o destino traz de volta para cá. */}
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>Senha de acesso</CardTitle>
              <CardDescription>
                Com uma senha você entra pelo CPF, sem esperar o código por
                e-mail. Também serve para trocar a senha que você já tem.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {contaForaDaEntrada ? (
                <p className="text-muted-foreground text-sm">
                  {contaForaDoCadastro
                    ? "Você entrou pelo e-mail que saiu do seu cadastro, e a senha criada agora ficaria ligada a ele — a entrada por CPF não a encontraria."
                    : "Você entrou por um e-mail que não recebe o código de acesso, e a senha criada agora ficaria ligada a ele — a entrada por CPF não a encontraria."}{" "}
                  Saia e entre pelo código enviado ao seu e-mail de acesso; depois, crie a senha aqui.
                </p>
              ) : (
                <AcaoVisualizacao preview={preview}>
                  <Button asChild variant="outline">
                    <Link href="/definir-senha?destino=/portal/cadastro">Criar ou trocar a senha</Link>
                  </Button>
                </AcaoVisualizacao>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  )
}
