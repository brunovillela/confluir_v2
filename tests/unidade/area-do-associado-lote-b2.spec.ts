import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

// 15/12/2026 — lote B2 da análise da Área do associado: Convênios no painel
// com a parte Convênios desabilitada (item 67). Sem regra pura nova: as
// páginas são de servidor e leem o banco, então a conferência é estática.

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Manual e componentes quebram linha no meio da frase: compara sem as quebras. */
const corrido = (arquivo: string) => ler(arquivo).replace(/\s+/g, " ")

const LISTA = "src/app/painel/filiados/convenios/page.tsx"
const FICHA = "src/app/painel/filiados/convenios/[id]/page.tsx"
const NOVO = "src/app/painel/filiados/convenios/novo/page.tsx"
const FORM = "src/app/painel/filiados/convenios/convenio-form.tsx"
const MANUAL = "src/conteudo/ajuda/filiados/convenios.mdx"

/** A frase passada ao formulário, como está escrita na página. */
function avisoDaPagina(arquivo: string): string | null {
  return /"(Convênios está desabilitada no portal: o associado não vê este convênio[^"]*)"/.exec(ler(arquivo))?.[1] ?? null
}

test.describe("Convênios no painel com a parte desabilitada (item 67)", () => {
  test("lista, ficha e cadastro leem a parte Convênios (e não a do portal inteiro)", () => {
    for (const arquivo of [LISTA, FICHA, NOVO]) {
      const pagina = ler(arquivo)
      expect(pagina, arquivo).toContain('configDaParte("convenios").catch(() => null)')
      expect(pagina, arquivo).not.toContain('configDaParte("portal")')
      // Só a desabilitada muda o texto: suspensa mantém a lista e o aviso.
      expect(pagina, arquivo).toContain('=== "desabilitada"')
      expect(pagina, arquivo).not.toContain('"suspensa"')
    }
  })

  test("a lista só promete o portal com a parte valendo e avisa, com o link só para quem pode", () => {
    const lista = corrido(LISTA)
    expect(lista).toContain('{!desabilitadaNoPortal && " O filiado vê os vigentes no portal."}')
    expect(lista).toContain("{desabilitadaNoPortal && ( <Alert variant=\"warning\">")
    expect(lista).toContain("Convênios está desabilitada no portal{volta}")
    expect(lista).toContain("O associado não vê nenhum convênio")
    expect(lista).toContain("nem quando a parte voltar")
    expect(lista).toContain("(volta em ${formatarData(parte.retornoPrevisto)})")
    expect(lista).toContain("moduloDaRota(AREA)")
    expect(lista).toContain("podeAcessarModulo(sessao.permissoes, moduloArea)")
    expect(lista).toContain("#parte-convenios")
    expect(lista).toContain("peça a quem gerencia a Área do associado")
  })

  test("a ficha só diz que o filiado vê o convênio quando a parte não está desabilitada", () => {
    const ficha = corrido(FICHA)
    expect(ficha).toContain('const desabilitadaNoPortal = parte?.estado === "desabilitada"')
    expect(ficha).toMatch(
      /!vigente \? "Este convênio não aparece no portal\." : desabilitadaNoPortal \? "Vigente, mas Convênios está desabilitada no portal: o associado não vê este convênio\." : "O filiado vê este convênio no portal\."/
    )
  })

  test("cadastro e edição avisam sob a chave Ativo, com a mesma frase nas duas páginas", () => {
    const novo = avisoDaPagina(NOVO)
    const ficha = avisoDaPagina(FICHA)
    expect(novo).not.toBeNull()
    expect(novo).toBe(ficha)
    expect(novo).toContain("não recebe o aviso “Novo convênio”, nem quando a parte voltar")
    expect(novo).toContain("Quem tem Gestão da filiação muda isso em Filiados › Área do associado.")

    expect(ler(NOVO)).toContain("avisoPortal={avisoPortal}")
    expect(ler(FICHA)).toContain("avisoPortal={avisoPortal}")

    const form = corrido(FORM)
    expect(form).toContain("avisoPortal?: string | null")
    expect(form).toContain("{avisoPortal && <p")
    // O rótulo da chave fica.
    expect(form).toContain("Ativo (aparece no portal enquanto vigente)")
  })

  test("o manual cita a parte Convênios no passo final, o aviso “Novo convênio” e a terceira causa", () => {
    const manual = corrido(MANUAL)
    expect(manual).toContain("a parte Convênios habilitada em Filiados › Área do associado")
    expect(manual).toContain("Novo convênio para associados")
    expect(manual).toContain("o aviso não sai, nem quando a parte voltar")
    expect(manual).toContain("publique uma notícia")

    const erros = manual.slice(manual.indexOf("## Erros comuns"))
    expect(erros).toContain("pode estar desabilitada na Área do associado")
    expect(erros).toContain("quem tem Gestão da filiação confere e muda lá")
  })
})
