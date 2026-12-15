import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import {
  motivoSemAvisoDaCobranca,
  resumoDaBaixa,
  resumoDaGeracao,
  textoDaFaixa,
  type ResumoDaGeracao,
} from "@/lib/cobrancas-aviso"
import { ESTADOS_PARTE, fraseDaParada, paradaNoPortal } from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote G da análise da Área do associado: telas do painel que
// prometem o portal (itens 64, 66 e 68).

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Quebras de linha e recuos viram um espaço só. */
const plano = (s: string) => s.replace(/\s+/g, " ")

/** O trecho do código entre `inicio` e o próximo `fim` (ou o fim do arquivo). */
function trecho(codigo: string, inicio: string, fim: string): string {
  const i = codigo.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = codigo.indexOf(fim, i + inicio.length)
  return codigo.slice(i, j < 0 ? undefined : j)
}

// ── Item 64: cobranças Pix ───────────────────────────────────────────────────

/** A frase de antes (actions.ts até 15/12/2026), copiada como estava. */
function fraseAntigaDaGeracao(r: ResumoDaGeracao): string {
  return `${r.geradas} cobrança(s) gerada(s)${r.jaExistiam ? `, ${r.jaExistiam} já existia(m)` : ""}${r.semValor ? `, ${r.semValor} sem valor definido` : ""}; ${r.avisadas} avisado(s) por e-mail${r.soNoSino ? ` e ${r.soNoSino} só pelo portal (sem e-mail no cadastro, aviso por e-mail desligado ou envio recusado)` : ""}.`
}

const COBRANCAS_DB = "src/lib/db/cobrancas.ts"
const COBRANCAS_ACOES = "src/app/painel/filiados/cobrancas/actions.ts"
const COBRANCAS_PAGINA = "src/app/painel/filiados/cobrancas/page.tsx"

test.describe("item 64: motivo sem aviso da cobrança", () => {
  test("a Contribuição desabilitada vem antes do portal fora do ar", () => {
    expect(motivoSemAvisoDaCobranca({ contribuicao: "desabilitada", portal: "desabilitada" })).toBe("contribuicao_desabilitada")
    expect(motivoSemAvisoDaCobranca({ contribuicao: "desabilitada", portal: "habilitada" })).toBe("contribuicao_desabilitada")
    expect(motivoSemAvisoDaCobranca({ contribuicao: "habilitada", portal: "desabilitada" })).toBe("portal_fora_do_ar")
    expect(motivoSemAvisoDaCobranca({ contribuicao: "suspensa", portal: "desabilitada" })).toBe("portal_fora_do_ar")
  })

  test("suspensa (em qualquer dos dois) não para o aviso; leitura que falhou não dá motivo", () => {
    expect(motivoSemAvisoDaCobranca({ contribuicao: "suspensa", portal: "habilitada" })).toBeNull()
    expect(motivoSemAvisoDaCobranca({ contribuicao: "habilitada", portal: "suspensa" })).toBeNull()
    expect(motivoSemAvisoDaCobranca({ contribuicao: "suspensa", portal: "suspensa" })).toBeNull()
    expect(motivoSemAvisoDaCobranca({ contribuicao: "habilitada", portal: "habilitada" })).toBeNull()
    expect(motivoSemAvisoDaCobranca(null)).toBeNull()
  })
})

test.describe("item 64: resultado da geração", () => {
  const casos: ResumoDaGeracao[] = [
    { geradas: 12, jaExistiam: 3, semValor: 1, avisadas: 10, soNoSino: 2 },
    { geradas: 5, jaExistiam: 0, semValor: 0, avisadas: 5, soNoSino: 0 },
    { geradas: 0, jaExistiam: 7, semValor: 0, avisadas: 0, soNoSino: 0 },
    { geradas: 3, jaExistiam: 0, semValor: 2, avisadas: 0, soNoSino: 3 },
  ]

  test("sem motivo, a frase é a de sempre (regressão)", () => {
    for (const r of casos) {
      expect(resumoDaGeracao(r)).toBe(fraseAntigaDaGeracao(r))
      expect(resumoDaGeracao({ ...r, motivoSemAviso: null })).toBe(fraseAntigaDaGeracao(r))
    }
    expect(resumoDaGeracao(casos[0])).toBe(
      "12 cobrança(s) gerada(s), 3 já existia(m), 1 sem valor definido; 10 avisado(s) por e-mail e 2 só pelo portal (sem e-mail no cadastro, aviso por e-mail desligado ou envio recusado)."
    )
  })

  test("Contribuição desabilitada: diz que ninguém foi avisado, sem o '0 avisado(s)'", () => {
    const frase = resumoDaGeracao({
      geradas: 120,
      jaExistiam: 0,
      semValor: 0,
      avisadas: 0,
      soNoSino: 0,
      motivoSemAviso: "contribuicao_desabilitada",
    })
    expect(frase).toContain("120 cobrança(s) gerada(s)")
    expect(frase).toContain("Ninguém foi avisado")
    expect(frase).toContain("a Contribuição está desabilitada na Área do associado")
    expect(frase).not.toContain("0 avisado(s)")
    // O painel não mostra o copia e cola: a frase não manda enviá-lo.
    expect(frase).not.toContain("copia e cola")
    expect(frase).toContain("Avise por outro canal ou mude a Contribuição para suspensa.")
  })

  test("Contribuição desabilitada com o portal também fora do ar: suspender não basta", () => {
    const r: ResumoDaGeracao = {
      geradas: 8,
      jaExistiam: 0,
      semValor: 0,
      avisadas: 0,
      soNoSino: 0,
      motivoSemAviso: "contribuicao_desabilitada",
    }
    const frase = resumoDaGeracao({ ...r, portalForaDoAr: true })
    expect(frase).toContain("Ninguém foi avisado")
    expect(frase).toContain("O portal também está fora do ar")
    expect(frase).toContain("suspenda a Contribuição e ponha o portal no ar de novo")
    expect(frase).not.toContain("ou mude a Contribuição para suspensa.")
    // Sem o portal fora do ar (ou sem o campo), a frase de antes.
    expect(resumoDaGeracao({ ...r, portalForaDoAr: false })).toBe(resumoDaGeracao(r))
    // O campo só pesa com a Contribuição desabilitada.
    const sino = { geradas: 2, jaExistiam: 0, semValor: 0, avisadas: 0, soNoSino: 2, motivoSemAviso: "portal_fora_do_ar" as const }
    expect(resumoDaGeracao({ ...sino, portalForaDoAr: true })).toBe(resumoDaGeracao(sino))
  })

  test("portal fora do ar: o aviso ficou no sino, sem a lista de motivos genérica", () => {
    const frase = resumoDaGeracao({
      geradas: 4,
      jaExistiam: 1,
      semValor: 0,
      avisadas: 0,
      soNoSino: 4,
      motivoSemAviso: "portal_fora_do_ar",
    })
    expect(frase).toContain("4 cobrança(s) gerada(s), 1 já existia(m)")
    expect(frase).toContain("guardado no sino")
    expect(frase).toContain("porque o portal está fora do ar")
    expect(frase).not.toContain("sem e-mail no cadastro")
  })

  test("sem cobrança nova, ou com números que não batem com o motivo, a frase de sempre", () => {
    for (const motivoSemAviso of ["contribuicao_desabilitada", "portal_fora_do_ar"] as const) {
      const zero = { geradas: 0, jaExistiam: 9, semValor: 0, avisadas: 0, soNoSino: 0 }
      expect(resumoDaGeracao({ ...zero, motivoSemAviso })).toBe(fraseAntigaDaGeracao(zero))
      expect(resumoDaGeracao({ ...zero, motivoSemAviso })).not.toContain("Ninguém foi avisado")
      expect(resumoDaGeracao({ ...zero, motivoSemAviso })).not.toContain("guardado no sino")
    }
    // A configuração mudou no meio do laço: alguém recebeu e-mail.
    const misto = { geradas: 3, jaExistiam: 0, semValor: 0, avisadas: 1, soNoSino: 2 }
    expect(resumoDaGeracao({ ...misto, motivoSemAviso: "contribuicao_desabilitada" })).toBe(fraseAntigaDaGeracao(misto))
    expect(resumoDaGeracao({ ...misto, motivoSemAviso: "portal_fora_do_ar" })).toBe(fraseAntigaDaGeracao(misto))
  })
})

test.describe("item 64: resultado da baixa", () => {
  test("os quatro casos", () => {
    expect(resumoDaBaixa("email", null)).toBe("Baixa registrada; filiado avisado por e-mail.")
    expect(resumoDaBaixa("sino", null)).toBe(
      "Baixa registrada; o aviso ficou só no portal (sem e-mail no cadastro, aviso por e-mail desligado ou envio recusado)."
    )
    const foraDoAr = resumoDaBaixa("sino", "portal_fora_do_ar")
    expect(foraDoAr).toContain("guardado no sino")
    expect(foraDoAr).toContain("o portal está fora do ar")
    expect(foraDoAr).not.toContain("sem e-mail no cadastro")
    expect(resumoDaBaixa(false, "contribuicao_desabilitada")).toBe(
      "Baixa registrada; o filiado não foi avisado: a Contribuição está desabilitada no portal."
    )
    expect(resumoDaBaixa(false, null)).toBe("Baixa registrada.")
    // Cobrança que já estava paga: ninguém é avisado de novo.
    expect(resumoDaBaixa(undefined, undefined)).toBe("Baixa registrada.")
  })
})

test.describe("item 64: faixa da página", () => {
  test("cada motivo aponta o cartão certo e não sugere o copia e cola", () => {
    const contribuicao = textoDaFaixa("contribuicao_desabilitada")
    expect(contribuicao.parte).toBe("contribuicao")
    expect(contribuicao.titulo).toBe("A Contribuição está desabilitada no portal")
    expect(contribuicao.texto).toContain("continuam sendo geradas")
    const portal = textoDaFaixa("portal_fora_do_ar")
    expect(portal.parte).toBe("portal")
    expect(portal.texto).toContain("nenhum e-mail sai")
    for (const f of [contribuicao, portal]) {
      expect(`${f.titulo} ${f.texto} ${f.semAcesso}`).not.toContain("copia e cola")
      expect(f.semAcesso).toContain("peça a quem gerencia a Área do associado")
    }
  })

  test("Contribuição desabilitada com o portal fora do ar: a faixa não manda só suspender", () => {
    const sozinha = textoDaFaixa("contribuicao_desabilitada")
    expect(textoDaFaixa("contribuicao_desabilitada", false)).toEqual(sozinha)
    expect(sozinha.texto).not.toContain("fora do ar")
    expect(sozinha.semAcesso).toBe(
      "Avise por outro canal ou peça a quem gerencia a Área do associado para suspender a Contribuição."
    )
    const comPortal = textoDaFaixa("contribuicao_desabilitada", true)
    expect(comPortal.parte).toBe("contribuicao")
    expect(comPortal.texto).toContain("O portal inteiro também está fora do ar.")
    expect(comPortal.semAcesso).toContain("suspender a Contribuição e pôr o portal no ar de novo")
    // Com o motivo do portal, o indicador não muda nada.
    expect(textoDaFaixa("portal_fora_do_ar", true)).toEqual(textoDaFaixa("portal_fora_do_ar"))
  })

  test("a geração lê a Área do associado com o client e o tenant da volta", () => {
    const codigo = ler(COBRANCAS_DB)
    const gerar = trecho(codigo, "export async function gerarCobrancas(", "// ── Leitura")
    expect(gerar).toContain("lerConfigPortal({ client, tenantId })")
    expect(gerar).not.toContain("tenantAtual()")
    expect(gerar).not.toContain("configDoPortal(")
    expect(gerar).toMatch(/semAviso: geradas - avisadas - soNoSino/)
    expect(gerar).toContain("motivoSemAviso")
    // O portal fora do ar volta junto, para a frase da geração (resumoDaGeracao).
    expect(gerar).toContain('const portalForaDoAr = partes?.partes.portal.estado === "desabilitada"')
    expect(gerar).toMatch(/motivoSemAviso, portalForaDoAr \}/)
    const baixar = trecho(codigo, "export async function baixarCobranca(", "export async function desfazerBaixaCobranca(")
    expect(baixar).toContain("lerConfigPortal({ client, tenantId })")
    expect(baixar).not.toContain("tenantAtual()")
  })

  test("as ações usam as frases novas; a página lê o portal e só dá o link a quem pode", () => {
    const acoes = ler(COBRANCAS_ACOES)
    expect(acoes).toContain("resumoDaGeracao(r)")
    expect(acoes).toContain("resumoDaBaixa(r.aviso, r.motivoSemAviso)")
    expect(acoes).not.toContain("só pelo portal (sem e-mail no cadastro")
    const pagina = ler(COBRANCAS_PAGINA)
    expect(pagina).toContain("configDoPortal().catch(() => null)")
    expect(pagina).toContain("moduloDaRota(AREA)")
    expect(pagina).toContain("podeAcessarModulo(sessao.permissoes, moduloArea)")
    expect(pagina).toContain("textoDaFaixa(motivo, portalTambemForaDoAr)")
    expect(pagina).toContain(
      'const portalTambemForaDoAr = motivo === "contribuicao_desabilitada" && portal?.partes.portal.estado === "desabilitada"'
    )
    expect(pagina).toContain("#parte-contribuicao")
    expect(pagina).toContain("#parte-portal")
    // "Suspensa, os avisos saem" só no ramo sem o portal fora do ar.
    const texto = plano(pagina)
    expect(texto).toMatch(
      /faixa\.parte === "contribuicao" && portalTambemForaDoAr \? \( <> Avise por outro canal\. Para o associado ver o QR e receber os avisos, suspender a Contribuição não basta: ponha também o portal no ar, em\{" "\} <Link href=\{`\$\{AREA\}#parte-portal`\}.*?\) : faixa\.parte === "contribuicao" \? \(/
    )
    expect(texto.split(": suspensa, o QR continua no portal e os avisos saem.").length).toBe(2)
    expect(texto.indexOf(": suspensa, o QR continua no portal e os avisos saem.")).toBeGreaterThan(
      texto.indexOf('faixa.parte === "contribuicao" && portalTambemForaDoAr ?')
    )
  })

  test("o manual cita a exceção na geração e na baixa", () => {
    const manual = plano(ler("src/conteudo/ajuda/filiados/cobrancas.mdx"))
    const aviso = trecho(manual, 'titulo="Gerar avisa os filiados"', "</Aviso>")
    expect(aviso).toContain("**Contribuição desabilitada**")
    expect(aviso).toContain("**portal fora do ar**")
    expect(aviso).toContain("o resultado diz o motivo")
    expect(trecho(manual, "### Dar baixa à mão", "### Desfazer")).toContain("o filiado não foi avisado")
  })
})

// ── Item 66: Atendimento com o envio parado ─────────────────────────────────

const ATENDIMENTO_PAINEL = "src/app/painel/filiados/atendimentos/atendimento-painel.tsx"
const RESPOSTA_FORM = "src/app/painel/filiados/atendimentos/resposta-form.tsx"
const AREA_PAGINA = "src/app/painel/filiados/area-do-associado/page.tsx"

test.describe("item 66: paradaNoPortal", () => {
  test("as nove combinações de estado", () => {
    for (const parte of ESTADOS_PARTE) {
      // Portal fora do ar ganha de tudo; em consulta, ganha da parte.
      expect(paradaNoPortal({ portal: "desabilitada", parte })).toBe("portal_fora_do_ar")
      expect(paradaNoPortal({ portal: "suspensa", parte })).toBe("portal_em_consulta")
    }
    expect(paradaNoPortal({ portal: "habilitada", parte: "desabilitada" })).toBe("parte_desabilitada")
    expect(paradaNoPortal({ portal: "habilitada", parte: "suspensa" })).toBe("parte_suspensa")
    expect(paradaNoPortal({ portal: "habilitada", parte: "habilitada" })).toBeNull()
  })
})

test.describe("item 66: a página da solicitação e a Área do associado", () => {
  test("o bloco lê o portal inteiro, avisa o portal fora do ar e passa o envio parado", () => {
    const codigo = ler(ATENDIMENTO_PAINEL)
    expect(codigo).toContain("configDoPortal().catch(() => null)")
    expect(codigo).not.toContain('configDaParte("atendimento")')
    expect(codigo).toContain("#parte-portal")
    expect(codigo).toMatch(/envioParado=\{envioParado\}/)
    expect(codigo).toContain("paradaNoPortal({ portal: portal.estado, parte: parte.estado })")
    const texto = plano(codigo)
    expect(texto).toContain("O portal está fora do ar")
    expect(texto).toContain("Nenhum e-mail sai, e o prazo para ele reabrir continua correndo.")
    // Com prazo zero (não reabre pelo portal), a faixa não fala de prazo.
    expect(codigo).toContain("const reabrePeloPortal = (prazoReabrirDias ?? PRAZO_REABRIR_DIAS) > 0")
    expect(texto).toContain(
      '{reabrePeloPortal ? "Nenhum e-mail sai, e o prazo para ele reabrir continua correndo." : "Nenhum e-mail sai."}'
    )
    expect(texto.split("o prazo para ele reabrir continua correndo").length).toBe(2)
    expect(texto).toContain("peça a quem gerencia a Área do associado")
    // O cartão não promete o aviso com o portal fora do ar nem com o Atendimento desabilitado.
    expect(texto).toMatch(
      /portalForaDoAr \? "O que a entidade escreve aqui fica guardado[^"]*" : desabilitadoNoPortal \? "Hoje o que se escreve aqui não chega ao filiado[^"]*" : "O que a entidade escreve aqui aparece no portal e dispara um aviso ao filiado\."/
    )
  })

  test("a confirmação de concluir não promete a reabertura com o envio parado", () => {
    const codigo = ler(RESPOSTA_FORM)
    expect(codigo).toContain("envioParado = false")
    expect(codigo).toContain("envio pelo portal está parado")
    // A promessa de reabrir fica só no ramo sem envio parado.
    expect(plano(codigo)).toMatch(
      /envioParado \? `[^`]*envio pelo portal está parado[^`]*` : `Concluir a solicitação\? O filiado é avisado\. Se não tiver resolvido, ele pode reabri-la pelo portal/
    )
    // Com prazo zero e o envio parado: nem "O filiado é avisado" (desabilitado,
    // o aviso não sai) nem "abre uma nova solicitação" (o portal recusa).
    expect(plano(codigo)).toMatch(
      /: envioParado \? "Concluir a solicitação\? Ele não pode reabri-la, e o envio pelo portal está parado no momento: até voltar, ele também não abre uma nova solicitação\." : "Concluir a solicitação\? O filiado é avisado\. Pelo portal ele não reabre: se o assunto voltar, abre uma nova solicitação\."/
    )
    const parados = [...plano(codigo).matchAll(/envioParado \? [`"]([^`"]*)[`"]/g)].map((m) => m[1])
    expect(parados).toHaveLength(2)
    for (const frase of parados) expect(frase).not.toContain("O filiado é avisado")
  })

  test("o cartão Portal inteiro também avisa das solicitações em aberto", () => {
    const codigo = ler(AREA_PAGINA)
    const bloco = trecho(codigo, "} else if (atendimentosAbertos > 0) {", "if (vagas === null)")
    expect(bloco).toMatch(/avisar\(\s*"portal"/)
    expect(plano(bloco)).toContain(
      "fora do ar, o associado não vê as respostas nem recebe e-mail; em modo de consulta, ele lê mas não responde nem reabre."
    )
    const naoConferidos = trecho(codigo, "const naoConferidosDoPortal = [", "]")
    expect(naoConferidos).toContain("atendimentosAbertos === null")
  })

  test("os manuais contam o portal fora do ar e o envio parado", () => {
    const atendimentos = plano(ler("src/conteudo/ajuda/filiados/atendimentos.mdx"))
    expect(atendimentos).toContain("**O portal está fora do ar**")
    expect(atendimentos).toContain("o prazo para ele reabrir continua correndo")
    expect(atendimentos).toContain("Quando o envio pelo portal está parado")
    expect(atendimentos).toContain("o prazo para ele reabrir continua correndo (se não for zero)")
    expect(atendimentos).toContain("Com prazo zero, diz que ele não pode reabrir e que, até o envio voltar, também não abre uma nova solicitação.")
    const area = plano(ler("src/conteudo/ajuda/filiados/area-do-associado.mdx"))
    expect(trecho(area, "- **Portal inteiro** —", "- **Atendimento e O sindicato**")).toContain(
      "solicitações em aberto do Atendimento"
    )
  })
})

// ── Item 68: Eventos e Hospedagem ────────────────────────────────────────────

const FECHAR_INSCRICOES = "src/app/painel/eventos/[id]/fechar-inscricoes.tsx"
const EVENTO_PAGINA = "src/app/painel/eventos/[id]/page.tsx"
const MAPA_FORMULARIOS = "src/app/painel/hospedagem/mapa/formularios.tsx"
const MAPA_PAGINA = "src/app/painel/hospedagem/mapa/page.tsx"

test.describe("item 68: fraseDaParada", () => {
  test("as quatro paradas, para Eventos e Hospedagem", () => {
    for (const chave of ["eventos", "hospedagem"] as const) {
      expect(fraseDaParada(chave, "portal_fora_do_ar")).toBe("o portal está fora do ar")
      expect(fraseDaParada(chave, "portal_em_consulta")).toBe("o portal está em modo de consulta")
    }
    expect(fraseDaParada("hospedagem", "parte_suspensa")).toBe("a parte Hospedagem está suspensa")
    expect(fraseDaParada("hospedagem", "parte_desabilitada")).toBe("a parte Hospedagem está desabilitada")
    expect(fraseDaParada("eventos", "parte_suspensa")).toBe("a parte Eventos está suspensa")
    expect(fraseDaParada("eventos", "parte_desabilitada")).toBe("a parte Eventos está desabilitada")
  })

  test("com a parte habilitada e o portal em consulta, a frase é a do portal", () => {
    const parada = paradaNoPortal({ portal: "suspensa", parte: "habilitada" })
    expect(parada).not.toBeNull()
    expect(fraseDaParada("hospedagem", parada!)).toBe("o portal está em modo de consulta")
  })
})

test.describe("item 68: as confirmações do painel", () => {
  test("reabrir as inscrições só promete o portal sem parada", () => {
    const codigo = ler(FECHAR_INSCRICOES)
    expect(codigo).toContain("paradaPortal = null")
    // A frase de sempre aparece uma vez, no ramo sem paradaPortal.
    expect(codigo.split("O link público e o portal do associado voltam a aceitar").length).toBe(2)
    expect(plano(codigo)).toMatch(
      /descricao: paradaPortal \? `O link público volta a aceitar inscrições[^`]*Pelo portal do associado, ainda não: \$\{paradaPortal\}[^`]*` : "O link público e o portal do associado voltam a aceitar inscrições/
    )
  })

  test("cancelar a reserva no mapa avisa a fila parada", () => {
    const codigo = ler(MAPA_FORMULARIOS)
    expect(codigo).toContain("filaParada = null")
    expect(codigo).toContain("lista de espera está parada")
    expect(plano(codigo)).toMatch(
      /filaParada \? `Cancelar esta reserva\? O quarto fica livre, mas a lista de espera está parada[^`]*` : "Cancelar esta reserva\? A vaga vai para a lista de espera\."/
    )
  })

  test("as páginas leem o portal e calculam a parada", () => {
    for (const arquivo of [EVENTO_PAGINA, MAPA_PAGINA]) {
      const codigo = ler(arquivo)
      expect(codigo).toContain("configDoPortal()")
      expect(codigo).toContain("paradaNoPortal(")
      expect(codigo).toContain("fraseDaParada(")
      expect(codigo).toContain(".catch(() => null)")
    }
    expect(ler(EVENTO_PAGINA)).toContain("paradaPortal={paradaInscricaoPortal}")
    expect(ler(MAPA_PAGINA)).toContain("filaParada={filaParada}")
    // A mesma régua da fila: Hospedagem e portal.
    expect(plano(ler(MAPA_PAGINA))).toContain(
      "paradaNoPortal({ portal: cfg.partes.portal.estado, parte: cfg.partes.hospedagem.estado })"
    )
  })

  test("os manuais contam a exceção", () => {
    const eventos = plano(ler("src/conteudo/ajuda/eventos/criar.mdx"))
    expect(eventos).toContain("só o link público volta a aceitar inscrições")
    const hospedagem = plano(ler("src/conteudo/ajuda/hospedagem/demanda-garantida.mdx"))
    expect(hospedagem).toContain("Com a lista de espera parada")
    expect(hospedagem).toContain("o quarto liberado é oferecido na hora à próxima pessoa da fila; senão, quando os dois voltarem")
    expect(hospedagem).toContain("ou o portal em modo de consulta ou fora do ar")
  })
})
