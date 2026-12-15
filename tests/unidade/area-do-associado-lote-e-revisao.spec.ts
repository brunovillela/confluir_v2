import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import { definicaoDaParte } from "@/lib/portal-partes-constantes"

// 15/12/2026 — revisão do lote E da Área do associado (itens 18, 37 e 38).
// O catálogo das partes é puro e roda de verdade; o resto (módulos com
// "server-only" e banco, tela e manuais) é conferido lendo os arquivos.

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Quebras de linha e recuos viram um espaço só. */
const plano = (s: string) => s.replace(/\s+/g, " ")

/** O trecho entre `inicio` e o próximo `fim` (ou o fim do texto). */
function trecho(texto: string, inicio: string, fim: string): string {
  const i = texto.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = texto.indexOf(fim, i + inicio.length)
  return texto.slice(i, j < 0 ? undefined : j)
}

const MANUAL_AREA = "src/conteudo/ajuda/filiados/area-do-associado.mdx"

test.describe("item 18: o \"vou\" só grava com a pergunta de presença aberta no evento", () => {
  const corpo = () =>
    plano(trecho(ler("src/lib/db/eventos-publico.ts"), "export async function responderRsvp(", "\n}\n"))

  test("confere o evento antes de gravar o \"vou\"; o \"não vou\" passa", () => {
    const c = corpo()
    const conferencia = c.indexOf("if (vem) {")
    expect(conferencia).toBeGreaterThanOrEqual(0)
    expect(conferencia).toBeLessThan(c.indexOf(".update("))
    expect(c).toContain('.select("exige_rsvp, rsvp_abre_em")')
    expect(c).toContain(
      "const aberta = ev?.exige_rsvp === true && abreEm !== null && new Date(abreEm) <= new Date()"
    )
    expect(c).toContain("if (!aberta) {")
  })

  test("a inscrição é lida pelo token dentro da entidade", () => {
    const c = corpo()
    const leitura = trecho(c, '.select("evento_id")', ".maybeSingle()")
    expect(leitura).toContain('.eq("emp_proprietaria_id", tenantId)')
    expect(leitura).toContain('.eq("token", token)')
  })

  test("o manual de inscrições diz como pausar a pergunta", () => {
    const manual = plano(ler("src/conteudo/ajuda/eventos/inscricoes.mdx"))
    expect(manual).toContain("Para pausar a pergunta, desligue o RSVP ou adie a data em Editar")
    expect(manual).toContain("O &quot;não vou&quot; continua aceito, porque libera a vaga.")
  })
})

test.describe("item 37: o portal fora do ar e o lembrete da véspera", () => {
  test("o catálogo cita as duas exceções e a véspera dos eventos", () => {
    const efeito = definicaoDaParte("portal").efeitoDesabilitada ?? ""
    expect(efeito).toContain("os avisos do portal por e-mail e celular param")
    expect(efeito).toContain("menos os da contribuição assistencial e os e-mails da desfiliação")
    expect(efeito).toContain("O lembrete da véspera dos eventos continua por e-mail aos confirmados")
  })

  test("o manual diz o mesmo na linha do Desabilitado", () => {
    const manual = plano(ler(MANUAL_AREA))
    const desabilitado = trecho(manual, "- **Desabilitado** —", "<Aviso")
    expect(desabilitado).toContain("os avisos do portal por e-mail e celular param")
    expect(desabilitado).toContain("O lembrete da véspera dos eventos continua por e-mail aos confirmados")
    expect(desabilitado).toContain("**Lembrar os confirmados na véspera**")
  })

  test("a caixa da edição não promete e-mail para a filiação ativa", () => {
    const tela = plano(ler("src/app/painel/filiados/[id]/editar/editar-form.tsx"))
    expect(tela).not.toContain("Avisar o filiado por e-mail")
    expect(tela).toContain(
      "Avisar o filiado quando a filiação ficar ativa, a empresa for informada da desfiliação ou a desfiliação for concluída"
    )
    // Decisão de 15/12/2026: o texto segue a opção de Minha filiação.
    expect(tela).toContain("só os da desfiliação saem por e-mail: o de empresa informada e o de desfiliação concluída")
    expect(tela).toContain("só o da desfiliação concluída sai por e-mail")
    const manual = plano(ler("src/conteudo/ajuda/filiados/perfil.mdx"))
    expect(manual).not.toContain("Avisar o filiado por e-mail")
    expect(manual).toContain(
      "**Avisar o filiado quando a filiação ficar ativa, a empresa for informada da desfiliação ou a desfiliação for concluída**"
    )
  })
})

test.describe("item 38: o cartão Avisos cita a exceção da parte desabilitada", () => {
  test("a observação não diz mais que parte desabilitada nunca avisa", () => {
    const obs = definicaoDaParte("avisos").observacao ?? ""
    expect(obs).toContain("parte desabilitada não manda aviso, menos os que tratam do que já está no nome do associado")
    expect(obs).toContain("a reserva e o cupom que a equipe ou o hotel fez ou cancelou")
    expect(obs.endsWith("esses continuam no sino.")).toBe(true)
  })
})
