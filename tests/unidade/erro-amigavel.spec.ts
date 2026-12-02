import { expect, test } from "playwright/test"

import { ERRO_GENERICO, mensagemErro } from "../../src/lib/erro-amigavel"

const silencio = () => {
  const original = console.error
  console.error = () => {}
  return () => {
    console.error = original
  }
}

test("códigos conhecidos do banco viram frase para o usuário", () => {
  const volta = silencio()
  expect(mensagemErro({ code: "23505", message: 'duplicate key value violates unique constraint "x"' })).toBe(
    "Já existe um registro com esses dados."
  )
  expect(mensagemErro({ code: "23503", message: "violates foreign key constraint" })).toMatch(/ligado a outros/)
  expect(mensagemErro({ code: "PGRST301", message: "JWT expired" })).toMatch(/sessão expirou/)
  volta()
})

test("mensagem nossa (raise exception e Error em português) passa como está", () => {
  expect(mensagemErro({ code: "P0001", message: "O cadastro principal não pode estar entre os incorporados." })).toBe(
    "O cadastro principal não pode estar entre os incorporados."
  )
  expect(mensagemErro(new Error("Informe o CPF do filiado."))).toBe("Informe o CPF do filiado.")
  expect(mensagemErro("Ordem já paga.")).toBe("Ordem já paga.")
})

test("texto técnico desconhecido vira o aviso genérico", () => {
  const volta = silencio()
  expect(mensagemErro({ code: "42703", message: 'column "x" does not exist' })).toBe(ERRO_GENERICO)
  expect(mensagemErro(new TypeError("Cannot read properties of undefined"))).toBe(ERRO_GENERICO)
  expect(mensagemErro(null)).toBe(ERRO_GENERICO)
  expect(mensagemErro({})).toBe(ERRO_GENERICO)
  volta()
})

test("falha de rede ganha mensagem própria", () => {
  const volta = silencio()
  expect(mensagemErro(new Error("TypeError: fetch failed"))).toMatch(/falar com o servidor/)
  volta()
})

// Regra (AGENTS.md, "Texto de tela"): o texto cru do erro não vai para a tela.
// Procura `{ erro: X.message }` e `${X.message}` em retornos de erro, fora das
// rotinas automáticas (api/**/tick), cujo retorno é log para quem opera.
test("nenhuma tela devolve error.message cru", async () => {
  const { readdirSync, readFileSync, statSync } = await import("node:fs")
  const { join } = await import("node:path")
  const arquivos: string[] = []
  const andar = (dir: string) => {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome)
      if (statSync(p).isDirectory()) andar(p)
      else if (/\.tsx?$/.test(nome)) arquivos.push(p)
    }
  }
  andar("src")
  const cru = /erro\s*:\s*[^}\n]*\b[A-Za-z_]\w*\??\.message\b(?!\s*[.(])/
  // Arquivo do banco citado dentro da frase: `{ erro: "… rode supabase/x.sql" }`.
  const arquivoSql = /\berro\s*:\s*["'`][^"'`]*\.sql\b/
  const achados: string[] = []
  for (const f of arquivos) {
    const caminho = f.split("\\").join("/")
    if (/\/api\/.*\/tick\/|\/api\/schema\/|erro-amigavel/.test(caminho)) continue
    readFileSync(f, "utf8").split("\n").forEach((linha, i) => {
      const t = linha.trim()
      if (t.startsWith("//") || t.startsWith("*") || /console\./.test(linha)) return
      if (cru.test(linha) || arquivoSql.test(linha)) achados.push(`${caminho}:${i + 1}: ${t.slice(0, 120)}`)
    })
  }
  expect(achados, "use mensagemErro(error) de src/lib/erro-amigavel.ts").toEqual([])
})
