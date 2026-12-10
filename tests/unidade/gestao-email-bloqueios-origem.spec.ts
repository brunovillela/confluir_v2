import { expect, test } from "playwright/test"

test("bloqueados: o que se corrige daqui e o que não", async () => {
  const { origemEditavel } = await import("../../src/lib/email-bloqueios-origem")
  for (const t of ["filiado_pessoal", "filiado_corporativo", "filiado_contato", "vinculo", "usuario_contato"] as const) expect(origemEditavel(t)).toBe(true)
  // E-mail de acesso é o login; votação, oposição, eventos e portal são retrato/trilha.
  for (const t of ["usuario", "apto", "opositor", "evento", "portal_nao_filiado"] as const) expect(origemEditavel(t)).toBe(false)
})

test("bloqueados: resumo da planilha, ordem e normalização", async () => {
  const { normEmail, ordenarOrigens, resumoOrigens } = await import("../../src/lib/email-bloqueios-origem")
  expect(normEmail("  Fulano@Exemplo.COM ")).toBe("fulano@exemplo.com")
  expect(normEmail(null)).toBe("")
  expect(resumoOrigens([])).toMatch(/^Não encontrado nos cadastros/)
  const os = [
    { tipo: "apto" as const, id: "3", nome: "Maria Teste", href: null },
    { tipo: "filiado_contato" as const, id: "2", nome: "Maria Teste", href: "/painel/filiados/1" },
    { tipo: "filiado_pessoal" as const, id: "1", nome: "Maria Teste", href: "/painel/filiados/1" },
  ]
  expect(ordenarOrigens(os).map((o) => o.tipo)).toEqual(["filiado_pessoal", "filiado_contato", "apto"])
  expect(resumoOrigens(ordenarOrigens(os))).toBe("Filiado (e-mail pessoal): Maria Teste; Filiado (outros e-mails): Maria Teste; Lista de votação: Maria Teste")
})

test("bloqueados: confirmação diz o que muda e onde", async () => {
  const { textoConfirmacaoCorrecao } = await import("../../src/lib/email-bloqueios-origem")
  const os = [
    { tipo: "filiado_pessoal" as const, id: "1", nome: "Maria Teste", href: null },
    { tipo: "filiado_contato" as const, id: "2", nome: "Maria Teste", href: null },
  ]
  const excluir = textoConfirmacaoCorrecao("velho@exemplo.com", os, null)
  expect(excluir).toContain("Excluir velho@exemplo.com de 2 cadastros")
  expect(excluir).toContain("Filiado (e-mail pessoal): Maria Teste")
  expect(excluir).toContain("O bloqueio continua")
  const trocar = textoConfirmacaoCorrecao("velho@exemplo.com", os.slice(0, 1), "novo@exemplo.com")
  expect(trocar).toContain("Trocar velho@exemplo.com por novo@exemplo.com em 1 cadastro?")
})

test("saúde dos cadastros: e-mail bloqueado nasce apontamento e sobrevive à config antiga", async () => {
  const { niveisPadrao, normalizarConfigSaude, categoriasSistema } = await import("../../src/lib/saude-cadastros")
  expect(niveisPadrao("empregador").email_bloqueado).toBe("apontamento")
  expect(niveisPadrao("fundo_pensao").email_bloqueado).toBe("apontamento")
  // Configuração gravada antes do campo existir: vale o padrão.
  const cfg = normalizarConfigSaude({ empregador: { email: "pendencia" } }, categoriasSistema())
  expect(cfg.empregador.email_bloqueado).toBe("apontamento")
  expect(cfg.empregador.email).toBe("pendencia")
})
