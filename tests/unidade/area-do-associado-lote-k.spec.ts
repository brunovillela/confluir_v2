import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import * as regrasDoPrimeiroAcesso from "@/app/portal/primeiro-acesso/regras"
import {
  comprovanteEnviadoDaUrl,
  DEPOIS_DO_PRAZO,
  EM_DESFILIACAO,
  estadoDoLink,
  fraseDoComprovante,
} from "@/lib/desistencia-coletiva-link"
import { CONDICAO_COLETIVA, CONDICOES_EM_PROCESSO } from "@/lib/filiacao"
import { oQueSeFazNoPortal } from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote K da análise da Área do associado: textos e manual
// (itens 10, 49, 53, 63, 62 e 61).

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Quebras de linha e recuos dos manuais viram um espaço só. */
const plano = (s: string) => s.replace(/\s+/g, " ")

/** O trecho do código entre `inicio` e o próximo `fim` (ou o fim do arquivo). */
function trecho(codigo: string, inicio: string, fim: string): string {
  const i = codigo.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = codigo.indexOf(fim, i + inicio.length)
  return codigo.slice(i, j < 0 ? undefined : j)
}

const COMO_ENTRAR = "src/conteudo/portal/visao-geral/como-entrar.mdx"
const VISAO_GERAL = "src/conteudo/portal/visao-geral/index.mdx"
const MANUAL_DESFILIACAO = "src/conteudo/portal/contribuicao/desfiliacao.mdx"
const PAGINA_DESISTIR = "src/app/desistir/[token]/page.tsx"
const ACOES_DESISTIR = "src/app/desistir/[token]/actions.ts"
const PAGINA_ACOMPANHAMENTO = "src/app/portal/acompanhamento/page.tsx"
const ACOES_ACOMPANHAMENTO = "src/app/portal/acompanhamento/actions.ts"
const DESISTENCIA_DB = "src/lib/db/desistencia-coletiva.ts"

test.describe("item 10: Como entrar fala dos e-mails do cadastro e do acompanhamento", () => {
  test("o artigo não cita a mensagem da coletiva, que ninguém vê mais", () => {
    const manual = plano(ler(COMO_ENTRAR))
    expect(manual).not.toContain("Sua filiação coletiva está em andamento")
    expect(manual).not.toContain("vê o aviso de como desistir")
  })

  test("o código vai para os e-mails do cadastro (plural), como diz a tela", () => {
    const manual = plano(ler(COMO_ENTRAR))
    expect(manual).not.toMatch(/\bo e-mail do seu cadastro\b/)
    expect(manual).not.toContain("no e-mail do seu cadastro")
    expect(manual).not.toContain("para o e-mail que está no seu cadastro")
    expect(manual).toContain("e-mails do seu cadastro (o pessoal e o da empresa, se houver)")
    expect(manual).toContain("nunca para um e-mail digitado")
    // A tela de entrada diz o mesmo (RESPOSTA_PEDIDO).
    expect(plano(ler("src/app/portal/actions.ts"))).toContain("os e-mails do cadastro (o pessoal e o da empresa, se houver)")
  })

  test("quem está em processo entra e vê o acompanhamento — o artigo e o código dizem o mesmo", () => {
    const manual = plano(ler(COMO_ENTRAR))
    expect(manual).toContain("a desfiliação em andamento também entra")
    expect(manual).toContain("página de acompanhamento")
    expect(manual).toContain("desistir da filiação coletiva dentro do prazo")
    const acoes = ler("src/app/portal/actions.ts")
    expect(acoes).toContain('if (!filiado.ativo) redirect("/portal/acompanhamento")')
    expect(acoes).toContain("filiado.emProcesso")
  })

  test("a visão geral também: e-mails no plural e o acompanhamento para quem está em processo", () => {
    const secao = plano(trecho(ler(VISAO_GERAL), "## Como entrar", "\n## "))
    expect(secao).not.toContain("e-mail do seu cadastro")
    expect(secao).toContain("e-mails do seu cadastro")
    expect(secao).toContain("página de acompanhamento")
    expect(secao).toContain("O portal completo é liberado para quem está com a filiação **ativa**")
  })

  test("o ramo da coletiva fica no código como rede de segurança, explicado", () => {
    const apoio = plano(ler("src/app/portal/situacao-entrada.ts"))
    expect(apoio).toContain("rede de segurança")
    expect(apoio).toContain("CONDICOES_EM_PROCESSO")
    expect(plano(ler("src/app/portal/actions.ts"))).not.toContain("esse não entra no portal")
  })
})

test.describe("item 49: o pedido de desfiliação depende do Atendimento, e a Ajuda diz", () => {
  test("\"Direitos não param\" não põe o pedido de desfiliação entre o que não pausa", () => {
    const aviso = plano(trecho(ler(VISAO_GERAL), 'titulo="Direitos não param"', "</Aviso>"))
    const naoDependem = aviso.indexOf("não dependem")
    expect(naoDependem).toBeGreaterThan(0)
    expect(aviso.slice(0, naoDependem)).not.toContain("pedido de desfiliação")
    expect(aviso).toContain("O pedido de desfiliação pelo portal passa pelo Atendimento")
    expect(aviso).toContain("**Minha filiação**")
    expect(aviso).toContain("contato da entidade")
  })

  test("o artigo de desfiliação cita os nomes que a tela mostra", () => {
    const manual = plano(ler(MANUAL_DESFILIACAO))
    expect(manual).not.toContain("Abrir solicitação de desfiliação")
    const tela = ler("src/app/portal/desfiliacao/page.tsx") + ler("src/app/portal/desfiliacao/pedido-form.tsx")
    for (const nome of [
      "Enviar o pedido de desfiliação",
      "Recebemos o seu pedido de desfiliação",
      "Acompanhar pelo Atendimento",
      "Pedir a desfiliação",
    ]) {
      expect(manual, nome).toContain(`**${nome}**`)
      expect(tela, nome).toContain(nome)
    }
  })

  test("\"Já pedi\" passa pelas duas etapas, na ordem: Minha filiação e, iniciada a desfiliação, o acompanhamento", () => {
    const manual = plano(ler(MANUAL_DESFILIACAO))
    const jaPedi = trecho(manual, "Já pedi. Onde acompanho?", "- **")
    const recebemos = jaPedi.indexOf("Recebemos o seu pedido de desfiliação")
    const acompanhamento = jaPedi.indexOf("página de acompanhamento")
    expect(recebemos).toBeGreaterThan(0)
    expect(acompanhamento).toBeGreaterThan(recebemos)
    // Iniciada a desfiliação, quem tem um cadastro só sai do portal completo:
    // o cartão "em andamento" de Minha filiação e Meu cadastro não abrem para ele.
    expect(jaPedi).not.toContain("Seu pedido de desfiliação está em andamento")
    expect(jaPedi).not.toContain("Acompanhar em Meu cadastro")
    expect(manual).not.toContain("O andamento fica em **Meu cadastro**")
    expect(manual).not.toContain("Onde acompanhar o andamento do pedido")
    // O código que leva lá: sem cadastro Ativo, a sessão do portal não abre, e
    // quem está com a desfiliação em andamento vai ao acompanhamento.
    expect(CONDICOES_EM_PROCESSO.has("Desfiliação não informada à fonte")).toBe(true)
    expect(CONDICOES_EM_PROCESSO.has("Desfiliação aguarda fonte")).toBe(true)
    expect(ler("src/lib/auth.ts")).toContain("if (!filiado.ativo) return null")
    expect(ler("src/app/portal/page.tsx")).toContain('if (await getSessaoAcompanhamento()) redirect("/portal/acompanhamento")')
  })

  test("sem e-mail de contato e sem O sindicato, Minha filiação mostra os contatos publicados da entidade", () => {
    const pagina = ler("src/app/portal/desfiliacao/page.tsx")
    expect(pagina).toContain(
      "const canais = !email && !comSindicato ? await canaisDoSindicato().catch(() => null) : undefined"
    )
    const contato = plano(trecho(pagina, "function ContatoDaEntidade(", "\n}\n"))
    expect(contato).toContain('{comContatos ? " pelos contatos abaixo" : null}')
    expect(contato).toContain("{(canais === null || comContatos) && <CanaisDaEntidade canais={canais ?? null} />}")
    // As duas chamadas levam os canais.
    expect(plano(pagina).match(/<ContatoDaEntidade email=\{email\} comSindicato=\{comSindicato\} canais=\{canais\}/g)).toHaveLength(2)
  })

  test("sem o formulário, os quatro motivos e o contato da entidade", () => {
    const manual = plano(ler(MANUAL_DESFILIACAO))
    const entrada = trecho(manual, "Não aparece o formulário", "- **")
    expect(entrada).toContain("não recebe o pedido pelo portal")
    expect(entrada).toContain("pausado ou desligado")
    expect(entrada).toContain("fora do ar")
    expect(entrada).toContain("contato da entidade")
  })
})

test.describe("item 53: o manual de Termos cita o erro como ele aparece", () => {
  test("a mensagem do manual é a do código", () => {
    const manual = plano(ler("src/conteudo/ajuda/filiados/termos.mdx"))
    expect(manual).not.toContain("O resumo O que mudou não foi salvo")
    expect(manual).toContain("O termo foi salvo, mas o resumo")
    expect(manual).toContain("suporte do Confluir")
    const codigo = ler("src/lib/db/filiacao-termos.ts")
    expect(codigo).toContain("O termo foi salvo, mas o resumo")
    expect(codigo).toContain("Avise o suporte do Confluir.")
  })

  test("nomeDoItem, sem uso, saiu; o resto das regras continua", () => {
    expect(Object.keys(regrasDoPrimeiroAcesso)).not.toContain("nomeDoItem")
    expect(regrasDoPrimeiroAcesso.oQueFalta(["telefone", "endereco"])).toBe("um telefone e o endereço completo")
  })
})

test.describe("item 63: a carteirinha só é prometida quando está no portal", () => {
  test("oQueSeFazNoPortal nas quatro combinações", () => {
    expect(oQueSeFazNoPortal({ comContribuicao: true, comCarteirinha: true })).toBe(
      "acompanha a sua contribuição, vê a carteirinha e usa os serviços para associados"
    )
    const semCarteirinha = oQueSeFazNoPortal({ comContribuicao: true, comCarteirinha: false })
    expect(semCarteirinha).toBe("acompanha a sua contribuição e usa os serviços para associados")
    expect(semCarteirinha).not.toContain("carteirinha")
    const semContribuicao = oQueSeFazNoPortal({ comContribuicao: false, comCarteirinha: true })
    expect(semContribuicao).toBe("vê a carteirinha e usa os serviços para associados")
    expect(semContribuicao).not.toContain("contribuição")
    expect(oQueSeFazNoPortal({ comContribuicao: false, comCarteirinha: false })).toBe("usa os serviços para associados")
  })

  test("a ficha de filiação só cita a carteirinha com comCarteirinha", () => {
    const form = ler("src/app/filiar/filiar-form.tsx")
    expect(form).not.toContain("Seus dados e sua carteirinha ficam")
    expect(form).toContain('resultado.comCarteirinha ? " e sua carteirinha" : ""')
    const ramo = trecho(ler("src/lib/db/filiacao-ficha-online.ts"), 'cadastro.condicao === "Ativo" && cadastro.vinculoAberto', "\n  }")
    expect(ramo).toContain('estadoDaParte("carteirinha")')
    // Na dúvida (leitura que falhou), promete, como as boas-vindas.
    expect(ramo).toContain('.catch((): EstadoParte => "habilitada")')
    expect(ramo).toContain('comCarteirinha: carteirinha !== "desabilitada"')
  })

  test("o e-mail de aprovação e as boas-vindas montam a frase pela mesma função", () => {
    const aprovacao = ler("src/app/painel/filiados/solicitacoes/actions.ts")
    expect(aprovacao).not.toContain("vê a carteirinha")
    expect(aprovacao).toContain("oQueSeFazNoPortal(")
    expect(aprovacao).toContain("No portal do associado você ${r.noPortal}.")
    expect(aprovacao).toContain("lerConfigPortal().catch(() => null)")
    const boasVindas = ler("src/lib/db/filiacao-condicao-avisos.ts")
    expect(boasVindas).toContain("oQueSeFazNoPortal({ comContribuicao, comCarteirinha })")
    expect(boasVindas).not.toContain('"vê a carteirinha"')
  })
})

test.describe("item 62: o comprovante por e-mail só é afirmado quando saiu", () => {
  test("fraseDoComprovante: enviado, não enviado e não se sabe", () => {
    expect(fraseDoComprovante(true)).toContain("enviado para o seu e-mail")
    const semEnvio = fraseDoComprovante(false)
    expect(semEnvio).not.toContain("enviado")
    expect(semEnvio).toContain("Anote o protocolo")
    expect(semEnvio).toContain("print")
    const neutra = fraseDoComprovante(null)
    expect(neutra).not.toContain("foi enviado")
    expect(neutra).toContain("Se houver e-mail")
    expect(neutra).toContain("Guarde o protocolo")
  })

  test("sem protocolo na tela, não pede para anotá-lo", () => {
    expect(fraseDoComprovante(false, false)).toBe("")
    expect(fraseDoComprovante(null, false)).toBe("")
    expect(fraseDoComprovante(true, false)).toContain("enviado para o seu e-mail")
  })

  test("a marca da URL é fechada: só \"1\" quer dizer enviado", () => {
    expect(comprovanteEnviadoDaUrl("1")).toBe(true)
    expect(comprovanteEnviadoDaUrl("0")).toBe(false)
    expect(comprovanteEnviadoDaUrl(undefined)).toBe(false)
    expect(comprovanteEnviadoDaUrl("sim")).toBe(false)
    expect(comprovanteEnviadoDaUrl(["1", "0"])).toBe(true)
    expect(comprovanteEnviadoDaUrl(["0", "1"])).toBe(false)
  })

  test("o registro devolve se o e-mail saiu (o retorno de enviarEmail, não a existência do e-mail)", () => {
    const fn = trecho(ler(DESISTENCIA_DB), "export async function registrarDesistenciaColetiva", "\nexport ")
    expect(fn).toContain("comprovanteEnviado = await enviarEmail({")
    expect(fn).toContain("return { protocolo, em: agora, comprovanteEnviado }")
    expect(trecho(ler(DESISTENCIA_DB), "export async function desistirPeloLink", "\n}")).toContain(
      "comprovanteEnviado?: boolean"
    )
  })

  test("as duas portas levam só a marca, e as páginas escolhem a frase", () => {
    const acaoLink = ler(ACOES_DESISTIR)
    expect(acaoLink).toContain('?feito=1&email=${comprovanteEnviado ? "1" : "0"}')
    const acaoPortal = ler(ACOES_ACOMPANHAMENTO)
    expect(acaoPortal).toContain('if (r.comprovanteEnviado) voltar({ desistencia: "1", email: "1" })')
    expect(acaoPortal).not.toMatch(/email: r\./)

    for (const arquivo of [PAGINA_DESISTIR, PAGINA_ACOMPANHAMENTO]) {
      const pagina = ler(arquivo)
      expect(pagina, arquivo).not.toContain("O comprovante foi enviado para o seu e-mail")
      expect(pagina, arquivo).not.toContain("O comprovante vai para o seu e-mail cadastrado")
      expect(pagina, arquivo).toContain("fraseDoComprovante(")
      expect(pagina, arquivo).toContain("comprovanteEnviadoDaUrl(")
    }
    // Reabrir o link (sem ?feito=1): não se sabe, frase neutra.
    expect(ler(PAGINA_DESISTIR)).toContain('feito === "1" ? comprovanteEnviadoDaUrl(marcaEmail) : null')
    // F5 não repete o aviso: a marca sai da barra junto da desistência.
    expect(ler(PAGINA_ACOMPANHAMENTO)).toContain('<AvisoDaUrl parametros={["desistencia", "email"]}>')
  })

  test("painel e manual da coletiva ressalvam quem não tem e-mail", () => {
    const painel = plano(ler("src/app/painel/representacao/filiacao-coletiva/[id]/page.tsx"))
    expect(painel).toContain("e tem e-mail no cadastro recebe o comprovante por e-mail")
    expect(painel).toContain("o protocolo aparece na tela")
    const manual = plano(ler("src/conteudo/ajuda/representacao/filiacao-coletiva.mdx"))
    expect(manual).not.toContain("Quem desiste recebe por e-mail o **comprovante**")
    expect(manual).toContain("Sem e-mail no cadastro, nada é enviado")
    expect(manual).toContain("**Ver como filiado**")
  })

  test("os comentários não dizem mais que o lote coletivo não envia e-mail", () => {
    for (const arquivo of ["src/app/portal/desfiliacao/page.tsx", "src/app/portal/desfiliacao/actions.ts"]) {
      expect(plano(ler(arquivo)), arquivo).not.toContain("o lote coletivo não envia e-mail")
    }
  })
})

test.describe("item 61: lote revertido desliga o link também depois do prazo", () => {
  const HOJE = "2026-12-15"
  const LOTE = "lote-1"
  const ANTES = "2026-12-10" // prazo que já passou
  const DEPOIS = "2026-12-20" // prazo por vir

  const link = (prazo: string) => ({ coletivaId: LOTE, prazo })
  const filiacao = (condicao: string, prazo: string | null, coletivaId: string | null = LOTE) => ({
    condicao,
    prazo,
    coletivaId,
  })

  test("as condições da trilha: desfiliação e o que vem depois do prazo", () => {
    expect(EM_DESFILIACAO.has("Desfiliação não informada à fonte")).toBe(true)
    expect(DEPOIS_DO_PRAZO.has("Filiação aguarda fonte")).toBe(true)
    expect(DEPOIS_DO_PRAZO.has("Ativo")).toBe(true)
    expect(DEPOIS_DO_PRAZO.has(CONDICAO_COLETIVA)).toBe(false)
  })

  test("cadastro criado pelo lote e excluído na reversão, depois do prazo: encerrado", () => {
    expect(estadoDoLink({ link: link(ANTES), filiacao: null, desistencia: null, hoje: HOJE })).toEqual({
      estado: "encerrado",
    })
  })

  test("recarimbado devolvido (sem lote e sem prazo): encerrado depois e dentro do prazo", () => {
    const devolvido = filiacao("Inativo", null, null)
    expect(estadoDoLink({ link: link(ANTES), filiacao: devolvido, desistencia: null, hoje: HOJE })).toEqual({
      estado: "encerrado",
    })
    expect(estadoDoLink({ link: link(DEPOIS), filiacao: devolvido, desistencia: null, hoje: HOJE })).toEqual({
      estado: "encerrado",
    })
    // Devolvido ao Ativo que tinha antes: também não é "vencido".
    expect(
      estadoDoLink({ link: link(ANTES), filiacao: filiacao("Ativo", null, null), desistencia: null, hoje: HOJE })
    ).toEqual({ estado: "encerrado" })
  })

  test("cadastro que passou a outro lote: encerrado", () => {
    expect(
      estadoDoLink({ link: link(ANTES), filiacao: filiacao("Ativo", ANTES, "lote-2"), desistencia: null, hoje: HOJE })
    ).toEqual({ estado: "encerrado" })
  })

  test("filiação amadurecida no mesmo lote, depois do prazo: vencido (como antes)", () => {
    for (const condicao of ["Ativo", "Filiação aguarda fonte"]) {
      expect(
        estadoDoLink({ link: link(ANTES), filiacao: filiacao(condicao, ANTES), desistencia: null, hoje: HOJE }),
        condicao
      ).toEqual({ estado: "vencido", prazo: ANTES })
    }
  })

  test("último dia, já amadurecida pela rotina diária: vencido", () => {
    expect(
      estadoDoLink({
        link: link(HOJE),
        filiacao: filiacao("Filiação aguarda fonte", HOJE),
        desistencia: null,
        hoje: HOJE,
      })
    ).toEqual({ estado: "vencido", prazo: HOJE })
  })

  test("desistência registrada no item do lote: registrado com a data, mesmo depois do prazo", () => {
    const em = "2026-12-05T13:00:00.000Z"
    expect(
      estadoDoLink({
        link: link(ANTES),
        filiacao: filiacao("Desfiliação aguarda fonte", ANTES),
        desistencia: { em },
        hoje: HOJE,
      })
    ).toEqual({ estado: "registrado", em })
    // Registrada mesmo com o cadastro excluído depois.
    expect(estadoDoLink({ link: link(ANTES), filiacao: null, desistencia: { em }, hoje: HOJE })).toEqual({
      estado: "registrado",
      em,
    })
  })

  test("mesmo lote já na desfiliação, dentro do prazo: registrado sem data (item não marcado)", () => {
    expect(
      estadoDoLink({
        link: link(DEPOIS),
        filiacao: filiacao("Desfiliação não informada à fonte", DEPOIS),
        desistencia: null,
        hoje: HOJE,
      })
    ).toEqual({ estado: "registrado", em: null })
  })

  test("coletiva do mesmo lote dentro do prazo: aberto, com o menor prazo", () => {
    expect(
      estadoDoLink({ link: link(DEPOIS), filiacao: filiacao(CONDICAO_COLETIVA, DEPOIS), desistencia: null, hoje: HOJE })
    ).toEqual({ estado: "aberto", prazo: DEPOIS })
    // O do banco menor que o do link: vale o do banco.
    expect(
      estadoDoLink({
        link: link(DEPOIS),
        filiacao: filiacao(CONDICAO_COLETIVA, "2026-12-18"),
        desistencia: null,
        hoje: HOJE,
      })
    ).toEqual({ estado: "aberto", prazo: "2026-12-18" })
    // O do link menor que o do banco: vale o do link.
    expect(
      estadoDoLink({
        link: link("2026-12-16"),
        filiacao: filiacao(CONDICAO_COLETIVA, DEPOIS),
        desistencia: null,
        hoje: HOJE,
      })
    ).toEqual({ estado: "aberto", prazo: "2026-12-16" })
  })

  test("o prazo do banco já vencido manda, mesmo com o do link por vir", () => {
    expect(
      estadoDoLink({
        link: link(DEPOIS),
        filiacao: filiacao(CONDICAO_COLETIVA, "2026-12-12"),
        desistencia: null,
        hoje: HOJE,
      })
    ).toEqual({ estado: "vencido", prazo: "2026-12-12" })
  })

  test("mesmo lote, condição trocada na ficha, depois do prazo: encerrado (sem oferecer a desfiliação)", () => {
    for (const condicao of [
      "Excluído(a) do quadro associativo",
      "Falecido",
      "Inativo",
      "Desfiliação não informada à fonte", // sem a marca no item
      "Desfiliação aguarda fonte",
    ]) {
      expect(
        estadoDoLink({ link: link(ANTES), filiacao: filiacao(condicao, ANTES), desistencia: null, hoje: HOJE }),
        condicao
      ).toEqual({ estado: "encerrado" })
    }
    // Excluído do quadro: o mesmo antes e depois do prazo.
    expect(
      estadoDoLink({
        link: link(DEPOIS),
        filiacao: filiacao("Excluído(a) do quadro associativo", DEPOIS),
        desistencia: null,
        hoje: HOJE,
      })
    ).toEqual({ estado: "encerrado" })
    // A coletiva que a rotina ainda não amadureceu continua "vencido".
    expect(
      estadoDoLink({ link: link(ANTES), filiacao: filiacao(CONDICAO_COLETIVA, ANTES), desistencia: null, hoje: HOJE })
    ).toEqual({ estado: "vencido", prazo: ANTES })
  })

  test("situacaoDoLink decide pela regra pura, sem o teste de prazo antes do lote", () => {
    const fn = trecho(ler(DESISTENCIA_DB), "export async function situacaoDoLink", "\nexport ")
    expect(fn).toContain("estadoDoLink({")
    expect(fn).not.toContain('if (prazo < hojeSP()) return { estado: "vencido", prazo }')
    expect(ler(DESISTENCIA_DB)).not.toMatch(/^const (EM_DESFILIACAO|DEPOIS_DO_PRAZO) =/m)
  })
})
