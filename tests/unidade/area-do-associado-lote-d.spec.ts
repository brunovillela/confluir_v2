import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import { avisoErro, avisoOk, codigoDoErro } from "@/app/portal/acompanhamento/avisos"
import { avisosSemCanal, definicaoDaParte, opcoesPadrao, type EstadoParte } from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote D da análise da Área do associado: travas no servidor e
// opções do catálogo (itens 9, 8, 16, 17, 7 e 13).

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

const MANUAL_AREA = "src/conteudo/ajuda/filiados/area-do-associado.mdx"

test.describe("item 9: Meu cadastro abre antes do primeiro acesso, mas a conta e o emprego esperam (decisão de 15/12/2026)", () => {
  test("o catálogo cita a conta bancária e a mudança de emprego, e o efeito de suspender diz o de cada uma", () => {
    const def = definicaoDaParte("cadastro")
    expect(def.descricao).toContain("conta bancária")
    expect(def.descricao).toContain("mudança de emprego")
    expect(def.efeitoSuspensa).toContain("só para consulta")
    expect(def.efeitoSuspensa).toContain("mudança de emprego")
  })

  test("os comentários das partes e das rotas livres citam a conta bancária", () => {
    // Lote LM (item 51): a lista do servidor foi para o catálogo puro, onde o teste a alcança.
    const partes = trecho(
      ler("src/lib/portal-partes-constantes.ts"),
      "Partes que o primeiro acesso pendente não trava",
      "export const PARTES_LIVRES_DO_PRIMEIRO_ACESSO"
    )
    expect(partes).toContain("conta bancária")
    expect(partes).toContain("ESPERAM o primeiro acesso")
    expect(partes).toContain("esperaPrimeiroAcesso")
    // "cadastro" continua na lista: é por Meu cadastro que se completam os dados.
    expect(partes).toContain("\"cadastro\" fica nesta lista")
    const rotas = trecho(
      ler("src/app/portal/primeiro-acesso/regras.ts"),
      "O que abre mesmo com o primeiro acesso pendente",
      "export const ROTAS_LIVRES_DO_PRIMEIRO_ACESSO"
    )
    expect(rotas).toContain("conta bancária")
    expect(rotas).toContain("esperam por ele")
  })

  test("as actions de pedir conta, excluir conta e informar emprego esperam o primeiro acesso; cancelar, não", () => {
    const actions = ler("src/app/portal/cadastro/actions.ts")
    const emprego = trecho(actions, "export async function informarMudancaEmpregoAction(", "\n}\n")
    expect(emprego).toContain(
      'bloqueioDaParte("cadastro", undefined, { esperaPrimeiroAcesso: true, pessoa: vis.filiado })'
    )
    const dono = trecho(actions, "async function donoDaConta(", "\n}\n")
    expect(dono).toContain(
      'bloqueioDaParte("cadastro", undefined, { cfg, esperaPrimeiroAcesso: pedido, pessoa: vis.filiado })'
    )
    expect(trecho(actions, "export async function pedirMinhaContaAction(", "\n}\n")).toContain(
      "donoDaConta({ pedido: true })"
    )
    expect(trecho(actions, "export async function excluirMinhaContaAction(", "\n}\n")).toContain(
      "donoDaConta({ pedido: true })"
    )
    expect(trecho(actions, "export async function cancelarMeuPedidoContaAction(", "\n}\n")).toContain(
      "donoDaConta({ pedido: false })"
    )
  })

  test("bloqueioDaParte confere o primeiro acesso numa parte livre quando o pedido espera por ele", () => {
    const partes = ler("src/lib/db/portal-partes.ts")
    const corpo = trecho(partes, "export async function bloqueioDaParte(", "\n}\n")
    expect(corpo).toContain("(op.esperaPrimeiroAcesso || !PARTES_LIVRES_DO_PRIMEIRO_ACESSO.includes(chave))")
    // A pausa e o portal fora do ar respondem antes: a mensagem deles vence.
    expect(corpo.indexOf('if (parte.estado !== "habilitada")')).toBeLessThan(corpo.indexOf("op.esperaPrimeiroAcesso"))
  })

  test("Meu cadastro troca os dois pedidos pelo aviso do primeiro acesso, e o cancelar continua", () => {
    const pagina = plano(ler("src/app/portal/cadastro/page.tsx"))
    expect(pagina).toContain("const esperaPrimeiroAcesso = primeiroAcesso.pendente && !pausado")
    expect(pagina).toContain("<AvisoPrimeiroAcesso")
    expect(pagina).toContain('destino="/portal/cadastro"')
    expect(pagina).toContain(") : esperaPrimeiroAcesso ? ( <p className=\"text-muted-foreground text-sm\">{ESPERA}</p> ) : !pausado ? ( <MudancaEmpregoForm")
    expect(pagina).toContain("podeEditar={!pausado && !esperaPrimeiroAcesso}")
    expect(pagina).toContain("podeCancelar={!pausado}")
    const contas = ler("src/app/portal/cadastro/minhas-contas.tsx")
    expect((contas.match(/\{podeCancelar && <CancelarPedido/g) ?? []).length).toBe(2)
    expect(contas).toContain("{podeEditar && <IncluirConta")
  })

  test("os manuais dizem que a conta e a mudança de emprego esperam o primeiro acesso", () => {
    const nota = plano(trecho(ler(MANUAL_AREA), 'titulo="O que continua aberto antes do primeiro acesso"', "</Aviso>"))
    expect(nota).toContain("pedir a conta bancária (incluir, trocar ou excluir) e avisar mudança de emprego esperam o primeiro acesso")
    expect(nota).not.toContain("inteiro: também")
    const portal = plano(
      trecho(ler("src/conteudo/portal/visao-geral/index.mdx"), 'titulo="O que continua aberto enquanto isso"', "</Aviso>")
    )
    expect(portal).toContain("pedir a conta bancária e informar mudança de emprego esperam o primeiro acesso")
    const cadastro = plano(ler("src/conteudo/portal/cadastro/index.mdx"))
    expect(cadastro).toContain("incluir, alterar e excluir esperam por ele")
    expect(cadastro).toContain("Com o primeiro acesso pendente (o termo de privacidade a aceitar ou dados a completar)")
  })
})

test.describe("item 8: Cadastrar conta bancária nasce ligada, e os textos dizem isso", () => {
  test("o padrão é ligado (se mudar, mude também o painel e o manual)", () => {
    expect(opcoesPadrao("cadastro").dados_bancarios).toBe(true)
  })

  test("o cabeçalho do catálogo cita a segunda exceção", () => {
    const cabecalho = trecho(ler("src/lib/portal-partes-constantes.ts"), "Área do associado (Filiados", "export const ESTADOS_PARTE")
    // A quebra do comentário traz o " * " entre as palavras.
    expect(cabecalho).toMatch(/duas[\s*]+exceções/)
    expect(cabecalho).toContain("Cadastrar conta bancária")
  })

  test("o painel cita a opção na frase do \"exceto\", com o link para o cartão", () => {
    const frase = trecho(ler("src/app/painel/filiados/area-do-associado/page.tsx"), "tudo funciona como sempre funcionou", "</p>")
    expect(frase).toContain("Cadastrar conta bancária")
    expect(frase).toContain('href="#parte-cadastro"')
  })

  test("o manual fala de duas exceções, não de uma", () => {
    const manual = ler(MANUAL_AREA)
    expect(manual).toMatch(/duas\s+exceções/)
    expect(manual).not.toMatch(/com\s+uma\s+exceção/)
    const opcoes = plano(trecho(manual, "## As opções de cada parte", "| Parte | Opções |"))
    expect(opcoes).toContain("Cadastrar conta bancária, que já começa ligada")
  })
})

test.describe("item 16: o formulário da desfiliação desligado vale também no servidor", () => {
  const corpo = trecho(
    ler("src/app/portal/desfiliacao/actions.ts"),
    "export async function pedirDesfiliacaoAction",
    "\nexport async function"
  )

  test("lê a opção com a folga da página e recusa antes de abrir o atendimento e gravar o pedido", () => {
    expect(corpo).toContain('opcoesDaParte("desfiliacao")')
    expect(corpo).toContain('.catch(() => opcoesPadrao("desfiliacao"))')
    const i = corpo.indexOf("solicitacao_online")
    expect(i).toBeGreaterThan(0)
    expect(i).toBeLessThan(corpo.indexOf("abrirAtendimento("))
    expect(i).toBeLessThan(corpo.indexOf("registrarPedidoPortal("))
  })

  test("recusa a visualização da gestão antes de ler a sessão", () => {
    const i = corpo.indexOf("getVisualizacaoPortal())?.preview")
    expect(i).toBeGreaterThan(0)
    expect(i).toBeLessThan(corpo.indexOf("requireSessaoPortal("))
  })

  test("a mensagem se explica sozinha (sem \"veja acima\") e está no manual do associado", () => {
    expect(corpo).not.toContain("acima")
    const m = /erro: "(A entidade não recebe mais[^"]+)"/.exec(corpo)
    expect(m, "mensagem da recusa").not.toBeNull()
    const manual = ler("src/conteudo/portal/contribuicao/desfiliacao.mdx")
    expect(plano(manual)).toContain(m![1])
    expect(manual).not.toContain("Abrir solicitação de desfiliação")
  })
})

test.describe("item 17: sem canal no portal, os contatos da entidade (e o aviso no painel)", () => {
  const estados = (portal: EstadoParte, atendimento: EstadoParte, sindicato: EstadoParte) =>
    avisosSemCanal({ portal, atendimento, sindicato })

  test("tudo habilitado: nenhum aviso", () => {
    expect(estados("habilitada", "habilitada", "habilitada")).toEqual({})
  })

  test("O sindicato desabilitado e o Atendimento recebendo: o cuidado ao suspender, no Atendimento e no Portal", () => {
    const a = estados("habilitada", "habilitada", "desabilitada")
    expect(Object.keys(a).sort()).toEqual(["atendimento", "portal"])
    expect(a.atendimento).toContain("suspender o Atendimento")
    expect(a.portal).toContain("modo de consulta")
  })

  test("O sindicato desabilitado e o Atendimento suspenso: o aviso de hoje nos três cartões", () => {
    const a = estados("habilitada", "suspensa", "desabilitada")
    expect(Object.keys(a).sort()).toEqual(["atendimento", "portal", "sindicato"])
    for (const t of Object.values(a)) {
      expect(t).toContain("Hoje o associado está sem canal")
      expect(t).toContain("o Atendimento suspenso")
    }
  })

  test("O sindicato desabilitado e o portal em modo de consulta: o aviso de hoje", () => {
    const a = estados("suspensa", "habilitada", "desabilitada")
    expect(Object.keys(a).sort()).toEqual(["atendimento", "portal", "sindicato"])
    expect(a.portal).toContain("Hoje o associado está sem canal")
    expect(a.portal).toContain("modo de consulta")
  })

  test("Atendimento suspenso com O sindicato no ar: só o cartão de O sindicato", () => {
    const a = estados("habilitada", "suspensa", "habilitada")
    expect(Object.keys(a)).toEqual(["sindicato"])
    expect(a.sindicato).toContain("desabilitar O sindicato")
  })

  test("portal em modo de consulta com O sindicato no ar: só o cartão de O sindicato", () => {
    const a = estados("suspensa", "habilitada", "habilitada")
    expect(Object.keys(a)).toEqual(["sindicato"])
    expect(a.sindicato).toContain("modo de consulta")
  })

  test("Atendimento desabilitado com O sindicato no ar: nada (salvarParte já recusa desabilitar os dois)", () => {
    expect(estados("habilitada", "desabilitada", "habilitada")).toEqual({})
    expect(estados("suspensa", "desabilitada", "habilitada")).toEqual({})
  })

  test("os dois desabilitados (dado antigo): o aviso de hoje", () => {
    const a = estados("habilitada", "desabilitada", "desabilitada")
    expect(a.sindicato).toContain("Hoje o associado está sem canal")
  })

  test("portal fora do ar: nada (a manutenção já mostra os contatos)", () => {
    expect(estados("desabilitada", "suspensa", "desabilitada")).toEqual({})
    expect(estados("desabilitada", "habilitada", "habilitada")).toEqual({})
  })

  test("os textos não falam de banco nem de configuração técnica", () => {
    const todos = [
      ...Object.values(estados("habilitada", "suspensa", "desabilitada")),
      ...Object.values(estados("habilitada", "habilitada", "desabilitada")),
      ...Object.values(estados("suspensa", "habilitada", "habilitada")),
    ]
    for (const t of todos) expect(t).not.toMatch(/SQL|Supabase|tabela|migra/i)
  })

  test("a página indisponível mostra os contatos no lugar de \"fale com a secretaria\"", () => {
    const guarda = ler("src/components/portal/guarda-parte.tsx")
    expect(guarda).toContain(
      'import { CanaisDaEntidade, temContatoDaEntidade } from "@/components/portal/canais-da-entidade"'
    )
    expect(guarda).toContain("canaisDoSindicato()")
    expect(guarda).toContain("<CanaisDaEntidade canais={contatos} />")
    expect(guarda).not.toContain("fale com a secretaria da entidade")
  })

  test("o aviso de envio parado do Atendimento traz os contatos sem O sindicato", () => {
    const aviso = ler("src/app/portal/atendimento/aviso-envio-parado.tsx")
    expect(aviso).toContain("contatos?: CanaisDoSindicato | null")
    expect(aviso).toContain("<CanaisDaEntidade canais={contatos} />")
    expect(ler("src/app/portal/atendimento/page.tsx")).toContain("contatos={")
    expect(ler("src/app/portal/atendimento/[id]/page.tsx")).toContain("contatos={contatos}")
  })

  test("o painel chama os avisos do canal", () => {
    expect(ler("src/app/painel/filiados/area-do-associado/page.tsx")).toContain("avisosSemCanal({")
  })

  // Revisão do lote D: o primeiro acesso pendente e a entidade sem contato cadastrado.
  test("O sindicato desabilitado e o Primeiro acesso pedindo algo: o aviso de hoje em O sindicato e no Primeiro acesso", () => {
    const a = avisosSemCanal({
      portal: "habilitada",
      atendimento: "habilitada",
      sindicato: "desabilitada",
      primeiroAcessoExigido: true,
    })
    expect(Object.keys(a).sort()).toEqual(["atendimento", "portal", "primeiro_acesso", "sindicato"])
    expect(a.primeiro_acesso).toContain("quem ainda não concluiu o primeiro acesso está sem canal")
    expect(a.sindicato).toBe(a.primeiro_acesso)
    // Com O sindicato no ar, a página do primeiro acesso tem o link para ele: nada.
    expect(
      avisosSemCanal({ portal: "habilitada", atendimento: "habilitada", sindicato: "habilitada", primeiroAcessoExigido: true })
    ).toEqual({})
  })

  test("sem nenhum contato cadastrado, os avisos não prometem os contatos", () => {
    const hoje = avisosSemCanal({
      portal: "habilitada",
      atendimento: "suspensa",
      sindicato: "desabilitada",
      semContatos: true,
    })
    expect(hoje.sindicato).not.toContain("as páginas mostram só os contatos")
    expect(hoje.sindicato).toContain("não tem e-mail, site nem sede cadastrados em Institucional › Organização")
    const cuidado = avisosSemCanal({
      portal: "habilitada",
      atendimento: "habilitada",
      sindicato: "desabilitada",
      primeiroAcessoExigido: true,
      semContatos: true,
    })
    for (const t of Object.values(cuidado)) {
      expect(t).not.toContain("verá só os contatos")
      expect(t).not.toContain("mostra só os contatos")
      expect(t).toContain("não tem e-mail, site nem sede cadastrados")
    }
  })

  test("\"pelos contatos abaixo\" só com contato a mostrar, e a página do primeiro acesso mostra os contatos", () => {
    const canais = ler("src/components/portal/canais-da-entidade.tsx")
    expect(canais).toContain("export function temContatoDaEntidade(")
    const guarda = ler("src/components/portal/guarda-parte.tsx")
    expect(plano(guarda)).toContain(
      'temContatoDaEntidade(contatos ?? null) ? "Se precisar de algo desta parte, fale com a entidade pelos contatos abaixo."'
    )
    const aviso = ler("src/app/portal/atendimento/aviso-envio-parado.tsx")
    expect(aviso).toContain("temContatoDaEntidade(contatos) && <p>Precisa falar com a entidade agora? Use os contatos abaixo.</p>")
    const primeiro = ler("src/app/portal/primeiro-acesso/page.tsx")
    expect(primeiro).toContain("canaisDoSindicato()")
    expect(primeiro).toContain("<CanaisDaEntidade canais={contatos} />")
    expect(primeiro).toContain("ou fale com a entidade pelos contatos abaixo.")
    const painel = ler("src/app/painel/filiados/area-do-associado/page.tsx")
    expect(painel).toContain("primeiroAcessoExigido:")
    expect(painel).toContain("semContatos:")
  })
})

test.describe("item 7: o acompanhamento só mostra avisos de código fixo", () => {
  test("ok: os dois códigos; texto livre e nomes do protótipo não aparecem", () => {
    expect(avisoOk("pedido")).toBe("Pedido enviado. A resposta da entidade aparece aqui e chega por e-mail.")
    expect(avisoOk("mensagem")).toBe("Mensagem enviada.")
    expect(avisoOk(["mensagem", "pedido"])).toBe("Mensagem enviada.")
    expect(avisoOk("Ligue para 0800 000 0000")).toBeNull()
    expect(avisoOk(undefined)).toBeNull()
    for (const c of ["constructor", "__proto__", "toString", "hasOwnProperty"]) expect(avisoOk(c)).toBeNull()
  })

  test("erro: código desconhecido não aparece; \"atendimento\" mostra a pausa que a página calcula", () => {
    expect(avisoErro("Seu prazo acabou, ligue para 0800", null)).toBeNull()
    expect(avisoErro(undefined, "Pausa de fim de ano.")).toBeNull()
    for (const c of ["constructor", "__proto__", "toString"]) expect(avisoErro(c, null)).toBeNull()
    expect(avisoErro("atendimento", "Pausa de fim de ano.")).toBe("Pausa de fim de ano.")
    expect(avisoErro("atendimento", null)).toBe("O atendimento pelo portal está parado agora.")
    expect(avisoErro("confirmacao", null)).toBe("Digite CONFIRMO para concluir a desistência.")
  })

  test("codigoDoErro: o campo que o Atendimento aponta, ou o genérico de envio", () => {
    expect(codigoDoErro({ campo: "assunto" }, "pedido")).toBe("assunto")
    expect(codigoDoErro({ campo: "titulo" }, "pedido")).toBe("titulo")
    expect(codigoDoErro({ campo: "texto" }, "pedido")).toBe("texto")
    expect(codigoDoErro({ campo: "anexo" }, "pedido")).toBe("envio")
    expect(codigoDoErro({}, "pedido")).toBe("envio")
    expect(codigoDoErro({ campo: "texto" }, "resposta")).toBe("resposta")
    expect(codigoDoErro({}, "resposta")).toBe("envio")
  })

  test("pedido de quem está com o cadastro sem CPF: falar com a entidade, e não \"tente de novo\"", () => {
    expect(codigoDoErro({ codigo: "sem_cpf" }, "pedido")).toBe("sem_cpf")
    expect(avisoErro("sem_cpf", null)).toBe("Seu cadastro está sem CPF válido. Fale com a entidade para corrigir.")
    const abrir = trecho(
      ler("src/lib/db/portal-atendimentos.ts"),
      "export async function abrirAtendimento(",
      "const assunto = assuntoAtendimento"
    )
    expect(abrir).toContain('codigo: "sem_cpf"')
  })

  test("resposta numa solicitação concluída com a página aberta: o motivo, e não \"tente de novo\"", () => {
    expect(codigoDoErro({ codigo: "concluida" }, "resposta")).toBe("concluida")
    expect(avisoErro("concluida", null)).toBe(
      "Esta solicitação foi concluída. Se o assunto voltou, faça um novo pedido nesta página."
    )
    expect(codigoDoErro({ codigo: "nao_encontrada" }, "resposta")).toBe("invalido")
    // O Atendimento marca as duas recusas com código, além do texto.
    const responder = trecho(
      ler("src/lib/db/portal-atendimentos.ts"),
      "export async function responderComoFiliado",
      "\nexport "
    )
    expect(responder).toContain('codigo: "concluida"')
    expect(responder).toContain('codigo: "nao_encontrada"')
  })

  test("as actions mandam só códigos que a página conhece, e a desistência volta com \"1\"", () => {
    const actions = ler("src/app/portal/acompanhamento/actions.ts")
    expect(actions).not.toMatch(/voltar\(\{[^)]*(r\.erro|recusa|r\.protocolo)/)
    expect(actions).toContain('voltar({ desistencia: "1" })')
    const erros = [...actions.matchAll(/voltar\(\{ erro: "(\w+)" \}/g)].map((m) => m[1])
    expect(erros.length).toBeGreaterThan(0)
    for (const c of erros) expect(avisoErro(c, "pausa"), c).not.toBeNull()
    const oks = [...actions.matchAll(/voltar\(\{ ok: "(\w+)" \}/g)].map((m) => m[1])
    expect(oks.sort()).toEqual(["mensagem", "pedido"])
  })

  test("a página traduz os códigos, limpa a URL e confere a desistência no banco", () => {
    const pagina = ler("src/app/portal/acompanhamento/page.tsx")
    expect(pagina).not.toContain("{sp.erro}")
    expect(pagina).not.toContain("{sp.ok}")
    expect(pagina).not.toContain("protocolo ${sp.desistencia}")
    expect(pagina).toContain("<AvisoDaUrl")
    expect(pagina).toContain("desistenciaRegistrada(")
  })

  test("a desistência sai do item do lote e, sem ele, só da regra do prazo de um lote coletivo", () => {
    const fn = trecho(
      ler("src/lib/db/desistencia-coletiva.ts"),
      "export async function desistenciaRegistrada",
      "\nexport "
    )
    expect(fn).toContain('.from("filiacao_coletiva_itens")')
    expect(fn).toContain("protocoloDaDesistencia(")
    expect(fn).not.toContain("condicao_desde")
    // O que vale sem o item: cadastro de lote coletivo, já na desfiliação, ainda no prazo.
    expect(fn).toContain("filiacao_coletiva_id")
    expect(fn).toContain("EM_DESFILIACAO.has(")
    expect(fn).toContain("prazo >= hoje")
  })
})

test.describe("item 13: Visualizar área de quem não está ativo avisa na faixa", () => {
  test("a faixa lê ativo e emProcesso e aponta Minha filiação", () => {
    const faixa = trecho(ler("src/app/portal/layout.tsx"), "function FaixaVisualizacao", "\n}\n")
    expect(faixa).toContain("filiado.ativo")
    expect(faixa).toContain("filiado.emProcesso")
    expect(plano(faixa)).toContain("só a página de acompanhamento")
    expect(faixa).toContain('href="/portal/desfiliacao"')
  })

  test("o acompanhamento continua sem abrir na visualização (decisão: só avisar na faixa)", () => {
    expect(ler("src/app/portal/acompanhamento/page.tsx")).not.toContain("getVisualizacaoPortal")
  })

  test("os três manuais citam o acompanhamento na passagem da visualização", () => {
    const index = plano(trecho(ler("src/conteudo/ajuda/filiados/index.mdx"), "## Ver a área do filiado", "\n## "))
    expect(index).toContain("acompanhamento")
    const perfil = plano(trecho(ler("src/conteudo/ajuda/filiados/perfil.mdx"), "**Visualizar área**", "- **Declaração"))
    expect(perfil).toContain("acompanhamento")
    const area = plano(trecho(ler(MANUAL_AREA), "## Conferir como o associado vê", "<Aviso"))
    expect(area).toContain("acompanhamento")
  })
})
