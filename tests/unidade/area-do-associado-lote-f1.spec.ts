import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import { indicadorDoPortal } from "@/app/painel/filiados/area-do-associado/resumo"
import {
  comPortalAberto,
  exigenciasDoPrimeiroAcesso,
  oQuePassaASerPedido,
  type ConfigDasExigencias,
} from "@/app/portal/primeiro-acesso/regras"
import {
  definicaoDaParte,
  mesmoValor,
  opcoesPadrao,
  parteMudou,
  type EstadoParte,
  type SituacaoParaComparar,
} from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote F1 da análise da Área do associado: o painel do gestor
// (histórico, confirmação, gravação e avisos), itens 24 a 29.

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Quebras de linha e recuos dos manuais viram um espaço só. */
const plano = (s: string) => s.replace(/\s+/g, " ")

const PAGINA = "src/app/painel/filiados/area-do-associado/page.tsx"
const FORMULARIO = "src/app/painel/filiados/area-do-associado/formulario-parte.tsx"
const MANUAL_AREA = "src/conteudo/ajuda/filiados/area-do-associado.mdx"

/** Configuração mínima para as exigências, a partir do padrão das opções. */
function config(o: {
  portal?: EstadoParte
  cadastro?: EstadoParte
  exigir?: boolean
  exigirTermo?: boolean
  campos?: string[]
  editaveis?: string[]
  contatosEmergencia?: boolean
}): ConfigDasExigencias {
  const pa = opcoesPadrao("primeiro_acesso")
  const cad = opcoesPadrao("cadastro")
  return {
    partes: {
      portal: { estado: o.portal ?? "habilitada" },
      primeiro_acesso: {
        opcoes: {
          exigir: o.exigir ?? pa.exigir,
          exigir_termo: o.exigirTermo ?? pa.exigir_termo,
          campos_obrigatorios: o.campos ?? pa.campos_obrigatorios,
        },
      },
      cadastro: {
        estado: o.cadastro ?? "habilitada",
        opcoes: {
          campos_editaveis: o.editaveis ?? cad.campos_editaveis,
          contatos_emergencia: o.contatosEmergencia ?? cad.contatos_emergencia,
        },
      },
    },
  }
}

test.describe("item 24: histórico das alterações de cada parte", () => {
  test("a Auditoria dá nome às partes do portal", () => {
    expect(ler("src/lib/db/auditoria.ts")).toContain(
      '{ tabela: "portal_partes", rotulo: "Área do associado (partes do portal)" }'
    )
  })

  test("a leitura da configuração traz o id da linha (o registro na Auditoria)", () => {
    const codigo = ler("src/lib/db/portal-partes.ts")
    expect(codigo).toContain('.select("id, parte, estado,')
    expect(codigo).toContain("id: linha.id != null ? String(linha.id) : null")
    // Parte nunca gravada: sem id, sem link.
    expect(codigo).toMatch(/function padraoDaParte[\s\S]*?id: null/)
  })

  test("o link Ver histórico vai filtrado e só para quem abre a Auditoria", () => {
    const pagina = ler(PAGINA)
    expect(pagina).toContain("tabela=portal_partes&registro=")
    expect(pagina).toContain('moduloDaRota("/painel/gestao/auditoria")')
    expect(pagina).toMatch(/veAuditoria = Boolean\(moduloAuditoria && podeAcessarModulo\(/)
    expect(pagina).toContain("veAuditoria && id")
    const formulario = ler(FORMULARIO)
    expect(formulario).toContain("Ver histórico")
    expect(formulario).toContain("historico && disponivel && lida")
  })

  test("na Auditoria, o valor longo abre inteiro em 'ver tudo'", () => {
    const codigo = ler("src/app/painel/gestao/auditoria/page.tsx")
    expect(codigo).toContain("<details")
    expect(codigo).toContain("ver tudo")
    expect(codigo).toContain("<Valor v={linha.antes?.[c]} />")
    expect(codigo).not.toContain("function valor(")
  })

  test("os manuais citam o Ver histórico", () => {
    const manual = plano(ler(MANUAL_AREA))
    expect(manual).toContain("**Ver histórico**")
    expect(manual).toContain("Área do associado (partes do portal)")
    expect(plano(ler("src/conteudo/ajuda/gestao/auditoria.mdx"))).toContain("partes da Área do associado")
  })
})

test.describe("item 25: o que passa a ser pedido no primeiro acesso (oQuePassaASerPedido)", () => {
  const TERMO = "o aceite do termo de privacidade em vigor"

  test("religar o aceite do termo, com termo em vigor, pede o termo", () => {
    const antes = config({ exigirTermo: false })
    const depois = config({ exigirTermo: true })
    expect(oQuePassaASerPedido(antes, depois, true)).toEqual([TERMO])
  })

  test("sem termo publicado com texto, religar o aceite não pede nada", () => {
    expect(oQuePassaASerPedido(config({ exigirTermo: false }), config({ exigirTermo: true }), false)).toEqual([])
  })

  test("acrescentar o contato de emergência com o cartão ligado pede o contato", () => {
    const antes = config({ campos: ["email"], contatosEmergencia: true })
    const depois = config({ campos: ["email", "contato_emergencia"], contatosEmergencia: true })
    expect(oQuePassaASerPedido(antes, depois, true)).toEqual(["um contato de emergência"])
  })

  test("com o cartão de contatos desligado, acrescentar o contato não pede nada", () => {
    const antes = config({ campos: ["email"], contatosEmergencia: false })
    const depois = config({ campos: ["email", "contato_emergencia"], contatosEmergencia: false })
    expect(oQuePassaASerPedido(antes, depois, true)).toEqual([])
  })

  test("acrescentar o endereço que Meu cadastro não deixa alterar não pede nada", () => {
    const editaveis = ["email_pessoal", "telefones"]
    const antes = config({ campos: ["email"], editaveis })
    const depois = config({ campos: ["email", "endereco"], editaveis })
    expect(oQuePassaASerPedido(antes, depois, true)).toEqual([])
  })

  test("só tirar exigência não pede nada", () => {
    const antes = config({ campos: ["email", "telefone", "endereco"] })
    const depois = config({ campos: ["email"], exigirTermo: false })
    expect(oQuePassaASerPedido(antes, depois, true)).toEqual([])
  })

  test("com o portal suspenso, diz o que passa a valer quando ele abrir", () => {
    const antes = config({ portal: "suspensa", campos: ["email"] })
    const depois = config({ portal: "suspensa", campos: ["email", "telefone"] })
    expect(oQuePassaASerPedido(antes, depois, true)).toEqual(["um telefone"])
  })

  test("desligar o portão não pede nada; ligá-lo lista tudo o que vale", () => {
    expect(oQuePassaASerPedido(config({}), config({ exigir: false }), true)).toEqual([])
    expect(oQuePassaASerPedido(config({ exigir: false }), config({}), true)).toEqual([
      TERMO,
      "um e-mail",
      "um telefone",
      "o endereço completo",
    ])
  })

  test("o formulário pergunta com o que passa a ser pedido, e a página passa a regra", () => {
    const formulario = ler(FORMULARIO)
    expect(formulario).toContain("oQuePassaASerPedido(")
    expect(formulario).toContain("Pedir mais no primeiro acesso?")
    expect(formulario).toContain("inicial.opcoes.exigir === true &&")
    const pagina = ler(PAGINA)
    expect(pagina).toMatch(/avisar\(\s*"cadastro"/)
    expect(pagina).toContain('regraDoPortao={c === "primeiro_acesso" ? regraDoPortao : undefined}')
  })

  test("o manual lista o que pede confirmação e o aviso de Meu cadastro", () => {
    const manual = plano(ler(MANUAL_AREA))
    expect(manual).toContain("ligar o aceite do termo ou acrescentar um dado obrigatório")
    expect(manual).toContain("**Meu cadastro** — com o Primeiro acesso exigido")
    expect(manual).toContain("o aviso continua e diz que vale assim que o portal for habilitado")
  })

  // Revisão de 15/12: com o portal pausado, a régua de agora não descarta
  // nada (nada é pedido), e o aviso de Meu cadastro sumia.
  test("com o portal pausado, o aviso de Meu cadastro usa a régua com o portal aberto", () => {
    const editaveis = ["email_pessoal", "telefones"]
    const consulta = config({ portal: "suspensa", campos: ["email", "endereco"], editaveis })
    expect(exigenciasDoPrimeiroAcesso(consulta).descartados).toEqual([])
    expect(exigenciasDoPrimeiroAcesso(comPortalAberto(consulta)).descartados.map((d) => d.item)).toEqual([
      "endereco",
    ])
    const foraDoAr = config({ portal: "desabilitada", cadastro: "suspensa", campos: ["email"] })
    expect(exigenciasDoPrimeiroAcesso(comPortalAberto(foraDoAr)).descartados.map((d) => d.item)).toEqual(["email"])

    const pagina = ler(PAGINA)
    expect(pagina).toContain("const aoAbrir = exigenciasDoPrimeiroAcesso(comPortalAberto(config))")
    expect(pagina).toContain("if (aoAbrir.ativo && aoAbrir.descartados.length > 0)")
    // Fora do `if (exigencias.ativo)`: o bloco vem depois do "nada é exigido agora".
    expect(pagina.indexOf("if (aoAbrir.ativo")).toBeGreaterThan(pagina.indexOf("nada é exigido agora"))
    expect(pagina).toContain("assim que o portal for habilitado (agora está ${pausa})")
  })
})

test.describe("item 26: salvar sem mudança não regrava (parteMudou)", () => {
  const base: SituacaoParaComparar = {
    estado: "habilitada",
    mensagem: null,
    retornoPrevisto: null,
    opcoes: opcoesPadrao("atendimento"),
  }

  test("igual, não mudou", () => {
    expect(parteMudou("atendimento", base, { ...base })).toBe(false)
  })

  test("lista com as mesmas escolhas em outra ordem, não mudou", () => {
    const assuntos = [...(opcoesPadrao("atendimento").assuntos as string[])]
    const antes = { ...base, opcoes: { ...base.opcoes, assuntos } }
    const depois = { ...base, opcoes: { ...base.opcoes, assuntos: [...assuntos].reverse() } }
    expect(parteMudou("atendimento", antes, depois)).toBe(false)
  })

  test("texto com espaços nas pontas e número como texto, não mudou", () => {
    const antes: SituacaoParaComparar = { ...base, opcoes: opcoesPadrao("convenios") }
    const texto = `  ${opcoesPadrao("convenios").texto_topo}  `
    expect(parteMudou("convenios", antes, { ...antes, opcoes: { ...antes.opcoes, texto_topo: texto } })).toBe(false)
    expect(parteMudou("atendimento", base, { ...base, opcoes: { ...base.opcoes, prazo_reabrir_dias: "15" } })).toBe(
      false
    )
    expect(mesmoValor(2, "2")).toBe(true)
  })

  test("número digitado com zero à esquerda ou casa decimal vale pelo número gravado", () => {
    // A gravação usa Number: "05" e "5.0" gravam 5. Depois de salvar, o
    // cartão não pode continuar "alterado" (Salvar aceso, guarda de saída).
    expect(mesmoValor(5, "05")).toBe(true)
    expect(mesmoValor("5.0", 5)).toBe(true)
    expect(mesmoValor(5, " 5 ")).toBe(true)
    expect(mesmoValor(5, "6")).toBe(false)
    expect(mesmoValor(0, "")).toBe(false)
    expect(mesmoValor(5, "cinco")).toBe(false)
    // Dois textos continuam comparados como texto.
    expect(mesmoValor("05", "5")).toBe(false)
    const antes: SituacaoParaComparar = { ...base, opcoes: { ...base.opcoes, prazo_reabrir_dias: 5 } }
    expect(parteMudou("atendimento", antes, { ...antes, opcoes: { ...antes.opcoes, prazo_reabrir_dias: "05" } })).toBe(
      false
    )
  })

  test("opção ausente vale o padrão do catálogo", () => {
    expect(parteMudou("atendimento", base, { ...base, opcoes: {} })).toBe(false)
  })

  test("aviso diferente com a parte habilitada não conta (a gravação o descarta)", () => {
    expect(parteMudou("atendimento", base, { ...base, mensagem: "Voltamos na segunda." })).toBe(false)
  })

  test("aviso ou volta diferente com a parte suspensa conta; em branco e ausente são o mesmo", () => {
    const suspensa: SituacaoParaComparar = { ...base, estado: "suspensa", mensagem: "Em reforma." }
    expect(parteMudou("atendimento", suspensa, { ...suspensa, mensagem: "Em reforma até sexta." })).toBe(true)
    expect(parteMudou("atendimento", suspensa, { ...suspensa, retornoPrevisto: "2026-12-20" })).toBe(true)
    expect(parteMudou("atendimento", suspensa, { ...suspensa, mensagem: " Em reforma. " })).toBe(false)
    expect(parteMudou("atendimento", { ...suspensa, mensagem: null }, { ...suspensa, mensagem: "" })).toBe(false)
    expect(parteMudou("atendimento", suspensa, { ...suspensa, retornoPrevisto: "" })).toBe(false)
  })

  test("estado diferente ou opção booleana trocada, mudou", () => {
    expect(parteMudou("atendimento", base, { ...base, estado: "suspensa" })).toBe(true)
    expect(parteMudou("atendimento", base, { ...base, opcoes: { ...base.opcoes, permitir_anexo: false } })).toBe(true)
  })

  test("a tela e a gravação usam a mesma regra", () => {
    const formulario = ler(FORMULARIO)
    expect(formulario).toContain("parteMudou(chave, inicial,")
    expect(formulario).toContain("|| !alterado}")
    expect(formulario).not.toContain("function mesmoValor(")
    const gravacao = ler("src/lib/db/portal-partes.ts")
    const iSem = gravacao.indexOf("semMudanca: true")
    // Lote F2 (item 31): o upsert virou gravação condicional (insert ou update).
    const iGrava = gravacao.indexOf('.from("portal_partes")', iSem)
    expect(iSem).toBeGreaterThan(0)
    expect(iGrava).toBeGreaterThan(iSem)
    expect(gravacao.slice(0, iSem)).not.toContain(".insert(")
    expect(gravacao.slice(0, iSem)).not.toContain(".update(")
    expect(gravacao).toContain("const mudou = parteMudou(")
    const acao = ler("src/app/painel/filiados/area-do-associado/actions.ts")
    expect(acao).toContain("nada mudou, nada foi gravado")
    // Sem mudança, a resposta sai antes de revalidar o portal (só esta página se atualiza).
    const semMudanca = acao.slice(acao.indexOf("if (semMudanca)"), acao.indexOf("nada mudou, nada foi gravado"))
    expect(semMudanca).toContain("revalidatePath(BASE)")
    expect(acao.indexOf("if (semMudanca)")).toBeLessThan(acao.indexOf('revalidatePath("/portal", "layout")'))
  })

  test("o manual diz que o Salvar só acende com mudança", () => {
    expect(plano(ler(MANUAL_AREA))).toContain("O **Salvar** só acende quando o cartão tem mudança")
  })
})

test.describe("item 27: Convênios e Hospedagem fora do menu por falta de oferta", () => {
  test("o cartão de Convênios diz que some sozinho sem convênio vigente", () => {
    expect(definicaoDaParte("convenios").observacao).toContain("convênio vigente")
  })

  test("a ajuda dos atalhos diz o que sai da barra", () => {
    const atalhos = definicaoDaParte("portal").opcoes.find((o) => o.chave === "atalhos")
    expect(atalhos?.ajuda).not.toContain("só os de partes habilitadas")
    expect(atalhos?.ajuda).toContain("Hospedagem")
    expect(atalhos?.ajuda).toContain("Convênios")
  })

  test("a casca e o painel usam a mesma regra (secoesSemOferta)", () => {
    const codigo = ler("src/lib/db/sindicato-portal.ts")
    expect(codigo).toContain("export const secoesSemOferta = cache(")
    expect(codigo).toMatch(/servicosOcultosDoPortal = cache\([\s\S]*?secoesSemOferta\(\)/)
    const pagina = ler(PAGINA)
    expect(pagina).toContain("secoesSemOferta()")
    expect(pagina).toMatch(/avisar\(\s*"convenios",\s*"Fora do menu agora/)
    expect(pagina).toMatch(/avisar\(\s*"hospedagem",\s*"Fora do menu agora/)
    expect(pagina).toContain("Fora do menu agora, por falta de oferta:")
  })

  test("o manual não repete a regra errada da barra e cita o aviso", () => {
    const manual = plano(ler(MANUAL_AREA))
    expect(manual).not.toContain("a barra mostra só os de partes habilitadas")
    expect(manual).toContain("**Convênios e Hospedagem**")
    expect(manual).toContain("**Fora do menu agora**")
  })

  // Revisão de 15/12: a falha na leitura do contrato virava "hotel sem
  // convênio" e dava o alarme falso que secoesSemOferta diz evitar.
  test("a leitura dos contratos do menu é estrita: falha não vira 'nenhum hotel'", () => {
    expect(ler("src/lib/db/sindicato-portal.ts")).toContain("hoteisParaPedido(hoteis, { estrito: true })")
    expect(ler("src/lib/db/filiado-portal.ts")).toContain("contratoDoHotel(h.id, { estrito: true })")
    const hospedagem = ler("src/lib/db/hospedagem.ts")
    expect(hospedagem).toContain("erroHotel && amb.estrito && !esquemaAusente(erroHotel)")
    expect(hospedagem).toContain("erroContrato && amb.estrito && !esquemaAusente(erroContrato)")
  })

  test("os textos ressalvam o Manter no menu e a parte suspensa fora do menu", () => {
    const atalhos = definicaoDaParte("portal").opcoes.find((o) => o.chave === "atalhos")
    expect(atalhos?.ajuda).toContain("a Hospedagem sem hotel que aceite pedido (com Manter no menu desligado)")
    const manual = plano(ler(MANUAL_AREA))
    expect(manual).toContain("a Hospedagem sem hotel que aceite pedido (com **Manter no menu** desligado)")
    expect(manual).toContain("sozinhos, mesmo habilitados ou suspensos")
    expect(manual).toContain("Convênios e Hospedagem sem oferta saem do menu sozinhos, mesmo suspensos")
    expect(plano(ler(PAGINA))).toContain(
      "continua no menu com um aviso (Convênios e Hospedagem sem oferta saem dele sozinhos)"
    )
  })
})

test.describe("item 28: falha na conferência do que está em uso aparece", () => {
  test("as leituras de contexto lançam o erro em vez de devolver zero", () => {
    const contexto = ler("src/app/painel/filiados/area-do-associado/contexto.ts")
    expect(contexto).not.toContain("error ? 0")
    expect(contexto).not.toContain("return { total: 0, primeiraVence: null }")
    expect(contexto).toContain("lancarErro: true")
    const votacao = ler("src/lib/db/votacao-sem-link.ts")
    expect(votacao).toContain("lancarErro?: boolean")
    expect(votacao).toContain("if (error && filtro.lancarErro) throw")
    expect(votacao).toContain("if (filtro.lancarErro) throw new Error(mensagemErro(erroA))")
  })

  test("a página lê por leiturasDaPagina e diz que não conferiu", () => {
    const pagina = ler(PAGINA)
    expect(pagina).toContain('leiturasDaPagina("área do associado")')
    expect(pagina).toContain("<FalhaDeLeitura falhas={leituras.falhas} />")
    expect(pagina).not.toContain(".catch(() => 0)")
    expect(pagina).not.toContain("catch(() => ({ total: 0")
    expect(pagina).toContain("Não foi possível conferir agora se há cobranças Pix em aberto")
    expect(pagina).toContain("Não foi possível conferir agora se há votação online aberta")
    expect(pagina).toContain("Não foi possível conferir agora se há vagas da lista de espera oferecidas")
    expect(pagina).toContain("Não foi possível conferir agora se há solicitações em aberto")
  })

  test("o manual explica o Não foi possível conferir agora", () => {
    expect(plano(ler(MANUAL_AREA))).toContain(
      "Se uma conferência falhar, o cartão diz **Não foi possível conferir agora**"
    )
  })
})

test.describe("item 29: configuração não lida não vira 'Tudo habilitado'", () => {
  test("disponível e não lida: sem indicador, mesmo com tudo no padrão", () => {
    expect(
      indicadorDoPortal({ portal: "habilitada", suspensas: 0, desabilitadas: 0, disponivel: true, lida: false })
    ).toBeNull()
  })

  test("sem a tabela, 'Tudo habilitado' é o que o portal aplica", () => {
    expect(
      indicadorDoPortal({ portal: "habilitada", suspensas: 0, desabilitadas: 0, disponivel: false, lida: false })
    ).toBe("Tudo habilitado")
  })

  test("lida: o portal manda; senão, a contagem", () => {
    expect(
      indicadorDoPortal({ portal: "suspensa", suspensas: 0, desabilitadas: 0, disponivel: true, lida: true })
    ).toBe("Portal em modo de consulta")
    expect(
      indicadorDoPortal({ portal: "habilitada", suspensas: 1, desabilitadas: 2, disponivel: true, lida: true })
    ).toBe("1 suspensa · 2 desabilitadas")
  })

  test("o hub de Filiados lê o resumo com aviso de falha e repassa o `lida`", () => {
    const hub = ler("src/app/painel/filiados/page.tsx")
    expect(hub).toContain('"a situação da Área do associado"')
    expect(hub).not.toContain("resumoDoPortal().catch(")
    expect(hub).toContain("indicador={indicadorPortal ?? undefined}")
    expect(ler("src/lib/db/portal-partes.ts")).toContain("lida: cfg.lida,")
  })

  test("a Situação das partes não afirma 'todas habilitadas' sem ler", () => {
    expect(ler(PAGINA)).toContain('"Não foi possível ler o estado das partes."')
  })
})
