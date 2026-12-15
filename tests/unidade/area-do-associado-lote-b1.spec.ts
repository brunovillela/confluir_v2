import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import {
  avisoAoPublicar,
  complementoAoPublicar,
  type ConfigNoticiasParaAviso,
  TEXTO_AO_PUBLICAR_SAI,
  textoAoPublicar,
} from "@/app/painel/comunicacao/noticias/aviso-ao-publicar"

// 15/12/2026 — lote B1 da análise da Área do associado: Notícias no painel
// (item 65) e no manual (item 69).

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Manual e componentes quebram linha no meio da frase: compara sem as quebras. */
const corrido = (arquivo: string) => ler(arquivo).replace(/\s+/g, " ")

function parte(c: Partial<ConfigNoticiasParaAviso> & { avisar?: boolean } = {}): ConfigNoticiasParaAviso {
  return {
    estado: c.estado ?? "habilitada",
    retornoPrevisto: c.retornoPrevisto ?? null,
    opcoes: { avisar_no_sino: c.avisar ?? true },
  }
}

test.describe("Notícias: a frase abaixo de Publicar notícia (item 65)", () => {
  test("sem leitura da parte, vale a frase de sempre", () => {
    expect(avisoAoPublicar(null)).toEqual({ tipo: "sai", retornoPrevisto: null })
  })

  test("habilitada com o aviso ligado sai; com o aviso desligado, não avisa", () => {
    expect(avisoAoPublicar(parte()).tipo).toBe("sai")
    expect(avisoAoPublicar(parte({ avisar: false })).tipo).toBe("desligado")
  })

  test("desabilitada vence o aviso desligado e leva a volta prevista", () => {
    expect(avisoAoPublicar(parte({ estado: "desabilitada", avisar: false }))).toEqual({
      tipo: "parte_desabilitada",
      retornoPrevisto: null,
    })
    expect(avisoAoPublicar(parte({ estado: "desabilitada", retornoPrevisto: "2026-12-01" }))).toEqual({
      tipo: "parte_desabilitada",
      retornoPrevisto: "2026-12-01",
    })
  })

  test("a volta prevista não vaza para os outros casos", () => {
    expect(avisoAoPublicar(parte({ retornoPrevisto: "2026-12-01", avisar: false })).retornoPrevisto).toBeNull()
  })

  test("parte desabilitada com volta: a data em DD/MM/AAAA e o aviso perdido de vez", () => {
    const t = textoAoPublicar({ tipo: "parte_desabilitada", retornoPrevisto: "2026-12-01" })
    expect(t).toContain("(volta em 01/12/2026)")
    expect(t).toContain("nem quando a parte voltar")
    expect(t).toContain("não aparece para o associado")
  })

  test("parte desabilitada sem volta: nem parêntese nem traço", () => {
    const t = textoAoPublicar({ tipo: "parte_desabilitada", retornoPrevisto: null })
    expect(t).not.toContain("volta em")
    expect(t).not.toContain("—")
    expect(t.startsWith("Notícias está desabilitada no portal: ")).toBe(true)
  })

  test("aviso desligado: aparece no portal, sem avisar", () => {
    const t = textoAoPublicar({ tipo: "desligado", retornoPrevisto: null })
    expect(t).toContain("O aviso no sino está desligado")
    expect(t).toContain("os filiados não são avisados")
  })

  test("o caso de sempre mantém a frase de antes", () => {
    expect(textoAoPublicar({ tipo: "sai", retornoPrevisto: null })).toBe(
      "Ao publicar, a notícia aparece no portal do associado e vai para o sino dos filiados ativos (sem e-mail)."
    )
    expect(TEXTO_AO_PUBLICAR_SAI).toBe(textoAoPublicar({ tipo: "sai", retornoPrevisto: null }))
  })

  test("a página lê só a parte Notícias (o portal fora do ar ainda grava o sino)", () => {
    const pagina = ler("src/app/painel/comunicacao/noticias/page.tsx")
    expect(pagina).toContain('configDaParte("noticias")')
    expect(pagina).not.toContain('configDaParte("portal")')
    expect(pagina).toContain("avisoAoPublicar(")
    expect(pagina).toContain("podeAcessarModulo(sessao.permissoes")
  })

  test("o complemento: nada quando sai; link para quem pode mudar; a quem pedir para os outros", () => {
    const sai = { tipo: "sai", retornoPrevisto: null } as const
    expect(complementoAoPublicar(sai, true)).toBeNull()
    expect(complementoAoPublicar(sai, false)).toBeNull()
    for (const tipo of ["desligado", "parte_desabilitada"] as const) {
      const aviso = { tipo, retornoPrevisto: null }
      expect(complementoAoPublicar(aviso, true)).toBe("link")
      expect(complementoAoPublicar(aviso, false)).toBe("pedir")
    }
  })

  test("o formulário usa a frase calculada e não a fixa, e o complemento decide o link", () => {
    const form = corrido("src/app/painel/comunicacao/noticias/noticias-forms.tsx")
    expect(form).toContain("textoAoPublicar(aviso)")
    expect(form).not.toContain("vai para o sino dos filiados ativos")
    expect(form).toContain("complementoAoPublicar(aviso, podeMudar)")
    // O link fica no ramo "link" e o "peça a quem gerencia" no ramo "pedir".
    const ramoLink = form.indexOf('complemento === "link"')
    const ramoPedir = form.indexOf('complemento === "pedir"')
    const link = form.indexOf("/painel/filiados/area-do-associado#parte-noticias")
    const pedir = form.indexOf("peça a quem gerencia a Área do associado")
    expect(ramoLink).toBeGreaterThan(-1)
    expect(ramoPedir).toBeGreaterThan(ramoLink)
    expect(link).toBeGreaterThan(ramoLink)
    expect(link).toBeLessThan(ramoPedir)
    expect(pedir).toBeGreaterThan(ramoPedir)
    // Sem outra escolha por fora do complemento.
    expect(form).not.toContain('aviso.tipo !== "sai"')
    expect(form).not.toMatch(/podeMudar \?/)
  })

  test("o manual diz que, com Notícias desabilitada, o aviso não sai nem na volta", () => {
    const manual = corrido("src/conteudo/ajuda/noticias/noticias.mdx")
    expect(manual).toContain("ninguém é avisado, nem quando a parte voltar")
    expect(manual).toContain("**Publicar notícia** diz qual é o caso")
  })
})

test.describe("Manual de Notícias: corrigir a manchete atualiza o sino (item 69)", () => {
  test("Erros comuns não diz mais que o aviso fica com o texto antigo", () => {
    const manual = corrido("src/conteudo/ajuda/noticias/noticias.mdx")
    expect(manual).not.toContain("continua com o texto antigo")
    expect(manual).toContain("Corrigir a manchete também troca o texto do aviso no sino")
    expect(manual).toContain("Não publique a notícia de novo")
  })

  test("o código continua trocando o texto do aviso quando a manchete muda", () => {
    const db = corrido("src/lib/db/noticias.ts")
    expect(db).toMatch(/atualizarTextoDosAvisosDoLink\(linkDaNoticia\(id\), textoDoAvisoDaNoticia\(manchete\)\)/)
  })
})
