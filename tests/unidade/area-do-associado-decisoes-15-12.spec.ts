import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import { avancoAvisaFiliado, avancoInformaEmpresa, confirmacaoEmailEmpresaInformada } from "@/lib/filiacao"
import { definicaoDaParte, opcoesPadrao } from "@/lib/portal-partes-constantes"
import { resumoDaAlteracaoDaParte } from "@/lib/portal-partes-historico"

// 15/12/2026 — decisões do dono sobre a análise da Área do associado:
// item 24 (últimas alterações no cartão, para quem tem Gestão da filiação) e
// item 32 (o e-mail da véspera respeita a preferência de Eventos) e item 37
// (o e-mail "Sua empresa foi informada", com a caixa de advertência e a opção
// por entidade). Os itens 12, 40 e 44 estão nos testes dos lotes J e I; o 9,
// no lote D. Os módulos de banco têm "server-only": as checagens deles são
// estáticas.

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
const plano = (s: string) => s.replace(/\s+/g, " ")

function trecho(codigo: string, inicio: string, fim: string): string {
  const i = codigo.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = codigo.indexOf(fim, i + inicio.length)
  return codigo.slice(i, j < 0 ? undefined : j)
}

test.describe("item 24: as últimas alterações de cada parte, em frases", () => {
  test("estado, mensagem e previsão de uma atualização", () => {
    const frases = resumoDaAlteracaoDaParte("hospedagem", {
      operacao: "UPDATE",
      antes: { estado: "habilitada", mensagem: null, retorno_previsto: null },
      depois: { estado: "suspensa", mensagem: "Reforma do hotel", retorno_previsto: "2027-01-10" },
    })
    expect(frases).toEqual([
      "Estado: de habilitada para suspensa.",
      "Mensagem ao associado: “Reforma do hotel”.",
      "Previsão de retorno: 10/01/2027.",
    ])
  })

  test("a volta para habilitada apaga recado e previsão", () => {
    const frases = resumoDaAlteracaoDaParte("hospedagem", {
      operacao: "UPDATE",
      antes: { estado: "suspensa", mensagem: "Reforma do hotel", retorno_previsto: "2027-01-10" },
      depois: { estado: "habilitada", mensagem: null, retorno_previsto: null },
    })
    expect(frases).toEqual([
      "Estado: de suspensa para habilitada.",
      "Mensagem ao associado apagada.",
      "Previsão de retorno apagada.",
    ])
  })

  test("só as opções que mudaram, com o rótulo do catálogo e o valor em palavras", () => {
    const padrao = opcoesPadrao("eventos") as Record<string, unknown>
    const frases = resumoDaAlteracaoDaParte("eventos", {
      operacao: "UPDATE",
      antes: { opcoes: { ...padrao } },
      depois: { opcoes: { ...padrao, lembrete_vespera: false } },
    })
    expect(frases).toEqual(["Lembrete da véspera também no portal (sino): desligada."])
    // Nunca o JSON cru.
    expect(frases.join(" ")).not.toMatch(/[{}]|lembrete_vespera/)
  })

  test("na primeira gravação, o antes é o padrão do catálogo: só o que difere dele aparece", () => {
    const padrao = opcoesPadrao("eventos") as Record<string, unknown>
    const semMudanca = resumoDaAlteracaoDaParte("eventos", {
      operacao: "INSERT",
      antes: null,
      depois: { estado: "habilitada", mensagem: null, retorno_previsto: null, opcoes: { ...padrao }, atualizada_por: "u1" },
    })
    expect(semMudanca).toEqual([])
    const desabilitou = resumoDaAlteracaoDaParte("eventos", {
      operacao: "INSERT",
      antes: null,
      depois: { estado: "desabilitada", mensagem: null, retorno_previsto: null, opcoes: {} },
    })
    // Antes da primeira gravação a parte estava habilitada (padraoDaParte). Opção
    // que falta na linha vale o padrão: não aparece como mudança.
    expect(desabilitou).toEqual(["Estado: de habilitada para desabilitada."])
  })

  test("gravação sem mudança de negócio não vira frase; a exclusão vira uma", () => {
    expect(
      resumoDaAlteracaoDaParte("convenios", { operacao: "UPDATE", antes: { atualizada_por: "a" }, depois: { atualizada_por: "b" } })
    ).toEqual([])
    expect(resumoDaAlteracaoDaParte("convenios", { operacao: "DELETE", antes: {}, depois: null })).toEqual([
      "Configuração apagada: a parte voltou ao padrão.",
    ])
  })

  test("a página lê a trilha de uma vez, mostra as 5 últimas a quem tem Gestão da filiação e mantém o Ver histórico da Auditoria", () => {
    const pagina = plano(ler("src/app/painel/filiados/area-do-associado/page.tsx"))
    expect(pagina).toContain('const sessao = await requirePermissao("filiacao_gestao")')
    expect(pagina).toContain(
      'ultimasAlteracoesDaTabela("portal_partes", { porRegistro: 8, ignorarSo: ["atualizada_por"] })'
    )
    expect(pagina).toContain(".filter((a) => a.frases.length > 0) .slice(0, 5)")
    expect(pagina).toContain("{alteracoes && alteracoes.length > 0 && <UltimasAlteracoes alteracoes={alteracoes} />}")
    // O link da Auditoria continua só para quem a abre.
    expect(pagina).toContain("return veAuditoria && id")
  })

  test("a leitura da trilha é uma só, da entidade atual, e devolve no máximo porRegistro por parte", () => {
    const fn = plano(trecho(ler("src/lib/db/auditoria.ts"), "export async function ultimasAlteracoesDaTabela", "\n}\n"))
    expect(fn).toContain('.eq("emp_proprietaria_id", emp)')
    expect(fn).toContain('.eq("tabela", tabela)')
    expect(fn).toContain(".limit(teto)")
    expect(fn).toContain("if (lista.length >= porRegistro) continue")
    expect(fn).toContain('if (l.operacao === "UPDATE" && campos.every((c) => ignorar.has(c))) continue')
  })

  test("o manual cita as Últimas alterações", () => {
    const manual = plano(ler("src/conteudo/ajuda/filiados/area-do-associado.mdx"))
    expect(manual).toContain("**Últimas alterações**: as cinco mais recentes")
  })
})

test.describe("item 32: o e-mail da véspera respeita quem desligou os e-mails de Eventos", () => {
  const ARQ = "src/lib/db/eventos-portal.ts"

  test("lê as preferências com o client e a entidade do tick, nunca pela requisição", () => {
    const helper = plano(trecho(ler(ARQ), "async function emailDeEventosDesligadoNoTick", "\n}\n"))
    expect(helper).toContain('.from("portal_avisos_preferencias")')
    expect(helper).toContain('.eq("emp_proprietaria_id", tenantId)')
    expect(helper).toContain("normalizarPreferenciasPortal(linha.email_prefs).eventos")
    expect(helper).not.toContain("createAdminClient")
    expect(helper).not.toContain("tenantAtual")
    // Falha na leitura não corta ninguém.
    expect(helper).toContain("if (error) break")
  })

  test("só os filiados, e só quando o lembrete do portal não roda; sem marcar como lembrado", () => {
    const fn = plano(trecho(ler(ARQ), "export async function lembretesVesperaInscritos", "\n}\n"))
    expect(fn).toContain("const desligados = opcoes.incluirFiliados ? await emailDeEventosDesligadoNoTick(")
    expect(fn).toContain("inscricoes.filter((i) => i.filiacao_id)")
    expect(fn).toContain("const cpf = i.filiacao_id ? cpfConfiavel(texto(i.cpf)) : null")
    expect(fn).toContain("resultado.preferenciaDesligada++ continue")
    // O pulo vem antes da fila de envio (e da marca lembrete_vespera_para).
    expect(fn.indexOf("resultado.preferenciaDesligada++")).toBeLessThan(fn.indexOf("fila.push("))
  })

  test("o catálogo e os manuais dizem que quem desligou fica sem o lembrete", () => {
    const constantes = ler("src/lib/portal-partes-constantes.ts")
    expect(constantes).toContain("menos quem desligou os e-mails de Eventos nas preferências do portal, que fica sem lembrete")
    expect(plano(ler("src/conteudo/ajuda/eventos/inscricoes.mdx"))).toContain(
      "se não tiver desligado os e-mails de Eventos nas preferências do portal (quem desligou fica sem lembrete)"
    )
    expect(plano(ler("src/conteudo/ajuda/filiados/area-do-associado.mdx"))).toContain(
      "(quem desligou os e-mails de Eventos nas preferências fica sem lembrete)"
    )
  })
})

test.describe("item 37: e-mail de empresa informada, com caixa de advertência e opção por entidade", () => {
  test("a transição é só a de não informada para aguarda fonte, e continua entre as que avisam", () => {
    expect(avancoInformaEmpresa("Desfiliação não informada à fonte", "Desfiliação aguarda fonte")).toBe(true)
    expect(avancoInformaEmpresa("Desfiliação aguarda fonte", "Inativo")).toBe(false)
    expect(avancoInformaEmpresa(null, "Desfiliação aguarda fonte")).toBe(false)
    expect(avancoAvisaFiliado("Desfiliação não informada à fonte", "Desfiliação aguarda fonte")).toBe(true)
    expect(avancoAvisaFiliado("Desfiliação aguarda fonte", "Desfiliação aguarda fonte")).toBe(false)
  })

  test("a opção mora em Minha filiação e nasce ligada", () => {
    expect(opcoesPadrao("desfiliacao").email_empresa_informada).toBe(true)
    const opcao = definicaoDaParte("desfiliacao").opcoes.find((o) => o.chave === "email_empresa_informada")
    expect(opcao?.tipo).toBe("booleano")
    expect(opcao?.ajuda).toContain("caixa de advertência")
    expect(opcao?.ajuda).toContain("Desligada: não sai e-mail nem aparece a caixa")
  })

  test("a caixa diz que o trabalhador será avisado por e-mail, sem prometer o que não sai", () => {
    const um = confirmacaoEmailEmpresaInformada()
    expect(um.titulo).toBe("O trabalhador será avisado por e-mail")
    expect(um.confirmar).toBe("Avançar e avisar")
    expect(um.descricao).toContain("a entidade informou a empresa da desfiliação")
    expect(um.descricao).toContain("não tem e-mail no cadastro ou desligou os avisos de Filiação e oposição")
    expect(um.descricao).toContain("desmarque Avisar o filiado.")
    // O botão de recusa da caixa se chama Voltar (rótulo padrão do confirmar).
    expect(um.descricao).toContain("toque em Voltar e desmarque")
    expect(um).not.toHaveProperty("cancelar")
    expect(um.descricao).not.toContain("prontuário")
    const varios = confirmacaoEmailEmpresaInformada(12)
    expect(varios.titulo).toBe("12 trabalhadores serão avisados por e-mail")
    expect(varios.descricao).toContain("cada um recebe")
    expect(varios.descricao).toContain("Cada cadastro ganha a anotação no prontuário.")
    expect(varios.descricao).toContain("desmarque Avisar os filiados.")
    expect(confirmacaoEmailEmpresaInformada(1).titulo).toBe("1 trabalhador será avisado por e-mail")
  })

  test("o botão do Avançar etapa só pergunta com a opção ligada e a caixa Avisar o filiado marcada", () => {
    const botao = plano(ler("src/app/painel/filiados/acompanhamento/botao-avancar-etapa.tsx"))
    expect(botao).toContain("if (!avisaPorEmail) return")
    expect(botao).toContain('new FormData(form).get("avisar_filiado") !== "on"')
    expect(botao).toContain("confirmarEnvio(e, confirmacaoEmailEmpresaInformada())")
  })

  test("os quatro caminhos usam a caixa: coluna, lote, página do filiado e edição", () => {
    const acompanhamento = plano(ler("src/app/painel/filiados/acompanhamento/page.tsx"))
    expect(acompanhamento).toContain(
      "const avisaPorEmail = emailEmpresaInformada && avancoInformaEmpresa(etapa.condicao, proxima)"
    )
    expect(acompanhamento).toContain("<BotaoAvancarEtapa avisaPorEmail={avisaPorEmail}")
    expect(acompanhamento).toContain("avisaPorEmail={emailEmpresaInformada}")
    const lote = plano(ler("src/app/painel/filiados/acompanhamento/avancar-lote.tsx"))
    expect(lote).toContain("avisa && avisar && avisaPorEmail ? confirmacaoEmailEmpresaInformada(escolhidos.length)")
    const filiado = plano(ler("src/app/painel/filiados/[id]/page.tsx"))
    expect(filiado).toContain("<BotaoAvancarEtapa avisaPorEmail={avisaPorEmail}")
    expect(filiado).toContain("avancoInformaEmpresa(condicaoAtual, proximaEtapa) ? await emailDaEmpresaInformadaLigado()")
    const edicao = plano(ler("src/app/painel/filiados/[id]/editar/editar-form.tsx"))
    expect(edicao).toContain("const avisaPorEmail = emailEmpresaInformada && avancoInformaEmpresa(condicaoOriginal, condicao)")
    expect(edicao).toContain("confirmarEnvio(e, confirmacaoEmailEmpresaInformada())")
    expect(plano(ler("src/app/painel/filiados/[id]/editar/page.tsx"))).toContain(
      "<EditarForm filiacao={filiacao} emailEmpresaInformada={emailEmpresaInformada} />"
    )
  })

  test("na dúvida (leitura falhou), a opção vale ligada: melhor perguntar a mais", () => {
    const avisos = plano(ler("src/lib/db/filiacao-condicao-avisos.ts"))
    expect(avisos).toContain(
      'opcoesDaParte("desfiliacao") .then((o) => o.email_empresa_informada !== false) .catch(() => true)'
    )
  })

  test("os manuais contam a caixa e a opção", () => {
    const acompanhamento = plano(ler("src/conteudo/ajuda/filiados/acompanhamento.mdx"))
    expect(acompanhamento).toContain("**O trabalhador será avisado por e-mail**")
    expect(acompanhamento).toContain("**Avançar e avisar**")
    // Desligada: o texto não diz "só no sino" (quem está em desfiliação não vê o sino).
    expect(acompanhamento).toContain("aí a caixa não aparece e o aviso não sai por e-mail")
    expect(acompanhamento).toContain("que quem está em desfiliação não vê")
    expect(acompanhamento).not.toContain("só no sino")
    expect(acompanhamento).not.toContain("imediato, sem confirmação")
    expect(acompanhamento).toContain('a exceção é o "Aguardando fonte" com **Avisar o filiado** marcado')
    const perfil = plano(ler("src/conteudo/ajuda/filiados/perfil.mdx"))
    expect(perfil).not.toContain("O avanço é imediato, sem confirmação.")
    expect(perfil).toContain("**O trabalhador será avisado por e-mail**")
    const area = plano(ler("src/conteudo/ajuda/filiados/area-do-associado.mdx"))
    expect(area).toContain("e-mail quando a empresa for informada da desfiliação (ligada:")
  })
})

test.describe("revisão das decisões de 15/12: o que a revisão independente achou", () => {
  test("a opção desligada não promete o sino a quem está em desfiliação", () => {
    const opcao = definicaoDaParte("desfiliacao").opcoes.find((o) => o.chave === "email_empresa_informada")
    expect(opcao?.ajuda).toContain("quem está em desfiliação não vê o sino")
    expect(opcao?.ajuda).not.toContain("fica só no sino")
    const edicao = plano(ler("src/app/painel/filiados/[id]/editar/editar-form.tsx"))
    expect(edicao).not.toContain("fica só no sino")
    expect(plano(ler("src/conteudo/ajuda/filiados/area-do-associado.mdx"))).not.toContain("desligada: o aviso fica só no sino")
  })

  test("Minha filiação no portal só promete o e-mail de empresa informada com a opção ligada", () => {
    const pagina = plano(ler("src/app/portal/desfiliacao/page.tsx"))
    expect(pagina).toContain("{opcoes.email_empresa_informada !== false ?")
    // "Pode avisar": a equipe pode desmarcar Avisar o filiado, e sem e-mail no cadastro nada sai.
    expect(pagina).toContain("A entidade pode avisar por e-mail quando informar a sua empresa")
    expect(pagina).toContain("O andamento aparece na página de acompanhamento quando você entrar no portal")
    const manual = plano(ler("src/conteudo/portal/contribuicao/desfiliacao.mdx"))
    expect(manual).toContain("A entidade pode avisar por e-mail quando **informar a sua empresa**")
  })

  test("item 40: sem nada a cancelar, Minhas reservas e Minhas inscrições dizem isso", () => {
    const hospedagem = plano(ler("src/app/portal/hospedagem/page.tsx"))
    expect(hospedagem).toContain(
      'complemento: temOQueCancelar ? undefined : "Você não tem reserva por vir, cupom aguardando nem pedido na lista de espera."'
    )
    // O aindaSeCancela continua como era (lote 2 a 6).
    expect(hospedagem).toContain("aindaSeCancela: algoSeCancela")
    const eventos = plano(ler("src/app/portal/eventos/page.tsx"))
    expect(eventos).toContain("mensagem={minhas.length === 0 ?")
    expect(eventos).toContain("Você não tem inscrição em evento por vir que ainda se cancele.")
  })

  test("item 9: o aviso do primeiro acesso não promete informar emprego com uma mudança já em conferência", () => {
    const pagina = plano(ler("src/app/portal/cadastro/page.tsx"))
    expect(pagina).toContain(
      'contaBancaria && !mudancaPendente ? "pedir a conta bancária ou informar mudança de emprego" : contaBancaria ? "pedir a conta bancária" : "informar mudança de emprego"'
    )
    expect(pagina).toContain("{esperaPrimeiroAcesso && (contaBancaria || !mudancaPendente) && (")
  })

  test("os comentários não restauram a regra antiga", () => {
    const foraDoAr = plano(ler("src/components/portal/portal-fora-do-ar.tsx"))
    expect(foraDoAr).not.toContain("sem as partes desabilitadas")
    const aviso = plano(ler("src/components/portal/aviso-primeiro-acesso.tsx"))
    expect(aviso).toContain("e Meu cadastro, onde pedir a conta")
  })
})
