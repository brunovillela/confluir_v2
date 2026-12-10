import { expect, test } from "playwright/test"

import {
  dividirRateio,
  itensDaViagem,
  pesosDoRateio,
  podeAlterar,
  podeEncaminhar,
  resumoDoOrcamento,
  situacaoDaLogistica,
  totalARatear,
  validarLogistica,
  type EntradaLogistica,
} from "@/lib/congressos/logistica"
import { EXERCICIOS, gerarFicticios, nomeDoEnsaio, periodoDoEnsaio, progressoDoEnsaio, recusaNoEnsaio, type Ficticio } from "@/lib/congressos/ensaio"
import { caminhoDoAnexo, entradaDaLista, faltasDoPapel, folhaDeOutraVersao, ordemDaLista, resumoDoLote } from "@/lib/congressos/papel"

import {
  ajustesDiferentes,
  bloqueioDaAprovacao,
  compararTextos,
  deslocamentoEntreEdicoes,
  deslocarDataHora,
  diaDe,
  estadoDoRegimento,
  maioriaDoRegimento,
  marcosDoCongresso,
  resumoDiff,
  sincronizarMarcos,
  situacaoDoCronograma,
  tarefasCopiadas,
  tarefasPadrao,
} from "@/lib/congressos/preparacao"

import {
  cabeRecursoPlenaria,
  cargosDaMesa,
  conferirMesa,
  decidirMesa,
  efeitoDoDeferimento,
  mesaDaSessao,
  avisosDosCasos,
  casoQueLibera,
  efeitoLibera,
  efeitoTirouCredencial,
  quemJulgaTexto,
  pedidoPadrao,
  podeAbrirCaso,
  resultadoDoRecurso,
  reverterEfeito,
  votoSuspenso,
} from "@/lib/congressos/poderes"

import {
  AJUSTES,
  aplicarMudancas,
  ajusteVisivel,
  AJUSTE_POR_CHAVE,
  normalizarConfig,
  valor,
} from "@/lib/congressos/config"
import {
  alocarPorOrdem,
  configCopiada,
  configDoModelo,
  conferirConsistencia,
  conferirCotaGenero,
  DIREITOS_PADRAO,
  gerarSlug,
  inscricaoAberta,
  situacaoNaInscricao,
  limparCpf,
  minimoDaCota,
  MODELOS,
  normalizarDireitos,
  resumoDireitos,
  vagasDaBase,
} from "@/lib/congressos/regras"
import { basesQueFaltam, casarPapel, conferirLinhas, lerGrade } from "@/lib/congressos/importacao"
import {
  aplicarBarreira,
  apurar,
  conferirParidadeDaChapa,
  conferirUrna,
  descreverParidade,
  eleitosComParidade,
  minimoPorGenero,
  naDelegacao,
  podeVotarNaUrna,
  resumoTeses,
  separarTeses,
  somarUrnas,
  type ChapaApuracao,
  type RegrasEleicaoB,
} from "@/lib/congressos/eleicoes"
import { codigoAtual, codigoRecente, codigoValido } from "@/lib/congressos/codigo-sala"
import {
  alertasDeSentido,
  blocos,
  lerCaderno,
  lerCorrelacao,
  lerMesclagem,
  lerRefino,
  lerRegimento,
  lerTriagem,
  lerTriagemMocao,
  listaParaIA,
  semDadosPessoais,
  sugestaoObsoleta,
  usoPorFuncao,
} from "@/lib/congressos/ia"
import {
  codigoCertificado,
  conferirChapa,
  direitoAoCertificado,
  dividirVagas,
  eleitosDaChapa,
  frequencia,
  janelaDeChapas,
  lembrar,
  resolucaoAtrasada,
  resumoResolucoes,
} from "@/lib/congressos/encerramento"
import {
  apurarSimples,
  classificarPriorizacao,
  ordenarFila,
  podeInscrever,
  podeVotar,
  relogio,
  segundosDaFala,
  tempoRestante,
  type PedidoVoto,
} from "@/lib/congressos/ao-vivo"
import {
  conferirIndicacao,
  cpfValido,
  entraPeloMinimo,
  idadeEm,
  inscricaoNaCreche,
  percentualAFavor,
  situacaoDaTaxa,
  taxaDaEntidade,
  textoDaIndicacao,
} from "@/lib/congressos/entidades"
import {
  calcularQuorum,
  conferirSubstituicao,
  cpfParcial,
  emExercicio,
  lerQr,
  prazoCredenciamento,
  type PessoaTroca,
} from "@/lib/congressos/credenciamento"
import {
  abrangencias,
  classificarApreciacao,
  conferirCotas,
  destinoPelosGrupos,
  grupoTravado,
  podeNovaNoGrupo,
  resultadoPlenaria,
  separarPropostas,
} from "@/lib/congressos/relatoria"
import { calcularLimiar, codigoMocao, lerCodigoMocao, podeAssinar, quantoFalta, tiposDeMocao } from "@/lib/congressos/mocoes"
import {
  PERGUNTAS_PADRAO,
  buscarNaMemoria,
  comparacaoEntreEdicoes,
  conferirPergunta,
  notaGeral,
  perguntasTravadas,
  resultadoDaPesquisa,
  situacaoDaPesquisa,
  temasQueVoltam,
  termosDaBusca,
  validarRespostas,
  type ItemMemoria,
  type Pergunta,
} from "@/lib/congressos/pesquisa"

test.describe("catálogo e normalização", () => {
  test("chaves únicas e padrões válidos", () => {
    const chaves = AJUSTES.map((a) => a.chave)
    expect(new Set(chaves).size).toBe(chaves.length)
    for (const a of AJUSTES) {
      if (a.tipo === "escolha") expect(a.opcoes?.some((o) => o.valor === a.padrao)).toBe(true)
      for (const c of a.visivelSe ?? []) expect(AJUSTE_POR_CHAVE.has(c.chave)).toBe(true)
    }
  })

  test("configuração vazia vira o catálogo inteiro com padrões", () => {
    const c = normalizarConfig({})
    expect(Object.keys(c.valores)).toHaveLength(AJUSTES.length)
    expect(valor(c, "delegacao.forma")).toBe("ordem_inscricao")
    expect(c.origem["delegacao.forma"]).toBe("padrao")
  })

  test("valor inválido volta ao padrão e número respeita limites", () => {
    const c = normalizarConfig({
      valores: { "delegacao.forma": "sorteio", "cotas.genero_minimo": 80, "plenaria.tempo_fala": "4,5" },
    })
    expect(valor(c, "delegacao.forma")).toBe("ordem_inscricao")
    expect(valor(c, "cotas.genero_minimo")).toBe(50)
    expect(valor(c, "plenaria.tempo_fala")).toBe(4.5)
  })

  test("mudança marca só o que mudou como decisão da comissão", () => {
    const c = configDoModelo("sindical_regional")
    const { config, alteradas } = aplicarMudancas(c, {
      "delegacao.forma": "ordem_inscricao",
      "mocoes.minimo_numero": "25",
    })
    expect(alteradas).toEqual(["mocoes.minimo_numero"])
    expect(config.origem["mocoes.minimo_numero"]).toBe("comissao")
    expect(config.origem["delegacao.forma"]).toBe("modelo")
  })

  test("artigo do regimento muda a origem para regimento", () => {
    const c = configDoModelo("em_branco")
    const { config, alteradas } = aplicarMudancas(
      c,
      { "mocoes.minimo_numero": 20 },
      { "mocoes.minimo_numero": "Art. 21, parágrafo único" }
    )
    expect(alteradas).toContain("mocoes.minimo_numero")
    expect(config.origem["mocoes.minimo_numero"]).toBe("regimento")
    expect(config.artigos["mocoes.minimo_numero"]).toBe("Art. 21, parágrafo único")
  })

  test("ajuste condicional aparece só quando se aplica", () => {
    const coef = AJUSTE_POR_CHAVE.get("delegacao.coef_a_cada")!
    expect(ajusteVisivel(coef, { "delegacao.calculo_vagas": "fixo" })).toBe(false)
    expect(ajusteVisivel(coef, { "delegacao.calculo_vagas": "coeficiente" })).toBe(true)
    const doc = AJUSTE_POR_CHAVE.get("delegacao.documento_indicacao")!
    expect(ajusteVisivel(doc, { "delegacao.forma": "eleicao_base" })).toBe(true)
    expect(ajusteVisivel(doc, { "delegacao.forma": "ordem_inscricao" })).toBe(false)
  })
})

test.describe("modelos e cópia", () => {
  test("todo modelo gera configuração válida com papel de delegado", () => {
    for (const m of MODELOS) {
      const c = configDoModelo(m.id)
      expect(c.modelo).toBe(m.id)
      expect(m.papeis.some((p) => p.categoria === "delegado")).toBe(true)
      for (const [k, v] of Object.entries(m.valores)) expect(valor(c, k)).toBe(v)
    }
  })

  test("cópia da edição anterior mantém regras e descarta datas", () => {
    const anterior = normalizarConfig({
      valores: { "mocoes.minimo_numero": 20, "inscricao.abre": "2025-05-01T08:00:00.000Z" },
      origem: { "mocoes.minimo_numero": "regimento" },
      artigos: { "mocoes.minimo_numero": "Art. 21" },
    })
    const nova = configCopiada(anterior)
    expect(valor(nova, "mocoes.minimo_numero")).toBe(20)
    expect(nova.origem["mocoes.minimo_numero"]).toBe("copia")
    expect(nova.artigos["mocoes.minimo_numero"]).toBe("Art. 21")
    expect(valor(nova, "inscricao.abre")).toBeNull()
  })
})

test.describe("direitos", () => {
  test("padrão completa o que não foi gravado", () => {
    const d = normalizarDireitos("observador", { voz_plenaria: "livre", voto_plenaria: "sim" })
    expect(d.voz_plenaria).toBe("livre")
    expect(d.voto_plenaria).toBe(false)
  })

  test("resumo em linguagem clara", () => {
    expect(resumoDireitos(DIREITOS_PADRAO.delegado)).toContain("Tem voz e voto nos grupos e na plenária")
    expect(resumoDireitos(DIREITOS_PADRAO.suplente)).toContain("Vota só quando substitui um titular")
    expect(resumoDireitos(DIREITOS_PADRAO.observador)).toContain("Fala na plenária com autorização da mesa")
    expect(resumoDireitos(DIREITOS_PADRAO.observador)).toContain("Não vota")
  })
})

test.describe("vagas por base", () => {
  test("FUP: 16 + 1 a cada 360, fração desprezada", () => {
    const c = normalizarConfig({
      valores: { "delegacao.calculo_vagas": "coeficiente", "delegacao.coef_minimo": 16, "delegacao.coef_a_cada": 360 },
    })
    expect(vagasDaBase(c, { limite_delegados: null, socios: 1000 }).vagas).toBe(18)
  })

  test("Concut: 1 a cada 1.500, fração acima da metade conta", () => {
    const c = configDoModelo("central_nacional")
    expect(vagasDaBase(c, { limite_delegados: null, socios: 3700 }).vagas).toBe(2)
    expect(vagasDaBase(c, { limite_delegados: null, socios: 3800 }).vagas).toBe(3)
    expect(vagasDaBase(c, { limite_delegados: null, socios: 750 }).vagas).toBe(0)
    expect(vagasDaBase(c, { limite_delegados: null, socios: 751 }).vagas).toBe(1)
  })

  test("limite fixo e inscrição livre", () => {
    const fixo = configDoModelo("sindical_regional")
    expect(vagasDaBase(fixo, { limite_delegados: 12, socios: null }).vagas).toBe(12)
    expect(vagasDaBase(fixo, { limite_delegados: null, socios: null }).vagas).toBeNull()
    const livre = configDoModelo("assembleia_simples")
    expect(vagasDaBase(livre, { limite_delegados: 3, socios: null }).vagas).toBeNull()
  })
})

test.describe("ordem de inscrição", () => {
  const inscritos = [
    { id: "c", inscrito_em: "2027-05-01T10:02:00Z", situacao: "inscrito", ocupaVaga: true },
    { id: "a", inscrito_em: "2027-05-01T10:00:00Z", situacao: "inscrito", ocupaVaga: true },
    { id: "nato", inscrito_em: "2027-04-01T00:00:00Z", situacao: "confirmado", ocupaVaga: false },
    { id: "b", inscrito_em: "2027-05-01T10:01:00Z", situacao: "cancelado", ocupaVaga: true },
    { id: "d", inscrito_em: "2027-05-01T10:03:00Z", situacao: "lista_espera", ocupaVaga: true },
  ]

  test("os primeiros ocupam as vagas, o resto vai para a espera na ordem", () => {
    expect(alocarPorOrdem(inscritos, 1, "lista_espera")).toEqual([
      { id: "a", situacao: "confirmado", posicao: null },
      { id: "c", situacao: "lista_espera", posicao: 1 },
      { id: "d", situacao: "lista_espera", posicao: 2 },
    ])
  })

  test("cancelamento libera a vaga para o próximo", () => {
    const r = alocarPorOrdem(inscritos.map((i) => (i.id === "a" ? { ...i, situacao: "cancelado" } : i)), 1, "lista_espera")
    expect(r[0]).toEqual({ id: "c", situacao: "confirmado", posicao: null })
  })

  test("sem limite confirma todos; recusa quando configurado", () => {
    expect(alocarPorOrdem(inscritos, null, "lista_espera").every((r) => r.situacao === "confirmado")).toBe(true)
    expect(alocarPorOrdem(inscritos, 2, "recusa").map((r) => r.situacao)).toEqual(["confirmado", "confirmado", "recusado"])
  })
})

test.describe("cotas", () => {
  test("arredondamento", () => {
    expect(minimoDaCota(8, 30, "cima")).toBe(3)
    expect(minimoDaCota(8, 30, "baixo")).toBe(2)
    expect(minimoDaCota(10, 30, "cima")).toBe(3)
    expect(minimoDaCota(7, 30, "proximo")).toBe(2)
  })

  test("cota de gênero aponta quantos faltam", () => {
    const c = normalizarConfig({ valores: { "cotas.genero_minimo": 30 } })
    const r = conferirCotaGenero(c, ["F", "masculino", "M", "m", "Homem", "homem", "m", "M", null, "mulher"])!
    expect(r.exigido).toBe(3)
    expect(r.ok).toBe(false)
    expect(r.mensagem).toContain("Faltam 1 mulher(es)")
    expect(r.semInformacao).toBe(1)
  })

  test("sem cota configurada não confere", () => {
    expect(conferirCotaGenero(normalizarConfig({}), ["F"])).toBeNull()
  })
})

test.describe("consistência", () => {
  const base = {
    eventoInicio: "2027-06-08T11:00:00.000Z",
    eventoTermino: "2027-06-10T16:00:00.000Z",
    papeis: [
      { nome: "Delegado", categoria: "delegado" as const },
      { nome: "Suplente", categoria: "suplente" as const },
    ],
    unidades: [{ nome: "Macaé", limite_delegados: 10, socios: null }],
    grupos: [{ nome: "GT 1", vagas: 40 }],
    temParticipanteSemBase: false,
  }

  test("configuração coerente não gera alerta", () => {
    expect(conferirConsistencia({ ...base, config: configDoModelo("em_branco") })).toEqual([])
  })

  test("prazos contraditórios e papel faltando", () => {
    const c = normalizarConfig({
      valores: {
        "inscricao.abre": "2027-05-10T12:00:00.000Z",
        "inscricao.fecha": "2027-05-01T12:00:00.000Z",
        "credenciamento.titular_ate": "2027-06-08T20:00:00.000Z",
        "credenciamento.suplente_ate": "2027-06-08T15:00:00.000Z",
        "delegacao.natos": "diretoria",
      },
    })
    const msgs = conferirConsistencia({ ...base, config: c }).map((a) => a.mensagem)
    expect(msgs).toContain("As inscrições fecham antes de abrir.")
    expect(msgs).toContain("O prazo dos suplentes termina antes do prazo dos titulares.")
    expect(msgs).toContain("A configuração prevê natos, mas não há papel de delegado nato.")
  })

  test("evento virtual que exige presença", () => {
    const c = normalizarConfig({ valores: { "identidade.formato": "virtual" } })
    expect(conferirConsistencia({ ...base, config: c }).some((a) => a.nivel === "erro")).toBe(true)
  })
})

test.describe("inscrição pública", () => {
  const agora = new Date("2027-05-10T12:00:00Z")
  test("janela e situação do congresso", () => {
    const base = { inscricaoPublica: true, situacao: "inscricoes", abre: "2027-05-01T00:00:00Z", fecha: "2027-05-20T00:00:00Z", agora }
    expect(inscricaoAberta(base).aberta).toBe(true)
    expect(inscricaoAberta({ ...base, inscricaoPublica: false }).aberta).toBe(false)
    expect(inscricaoAberta({ ...base, abre: "2027-05-11T00:00:00Z" }).motivo).toBe("As inscrições ainda não começaram.")
    expect(inscricaoAberta({ ...base, fecha: "2027-05-09T00:00:00Z" }).motivo).toBe("As inscrições estão encerradas.")
    expect(inscricaoAberta({ ...base, situacao: "cancelado" }).aberta).toBe(false)
    expect(inscricaoAberta({ ...base, abre: null, fecha: null }).aberta).toBe(true)
  })

  test("situação de quem se inscreve", () => {
    const ordem = configDoModelo("sindical_regional")
    expect(situacaoNaInscricao({ config: ordem, ocupaVaga: true, vagas: 2, ocupadas: 1 })).toBe("confirmado")
    expect(situacaoNaInscricao({ config: ordem, ocupaVaga: true, vagas: 2, ocupadas: 2 })).toBe("lista_espera")
    expect(situacaoNaInscricao({ config: ordem, ocupaVaga: false, vagas: 2, ocupadas: 2 })).toBe("confirmado")
    const comissao = aplicarMudancas(ordem, { "inscricao.aprovacao": "comissao" }).config
    expect(situacaoNaInscricao({ config: comissao, ocupaVaga: true, vagas: 2, ocupadas: 0 })).toBe("inscrito")
    const indicacao = configDoModelo("conferencia_publica")
    expect(situacaoNaInscricao({ config: indicacao, ocupaVaga: true, vagas: 5, ocupadas: 0 })).toBe("inscrito")
    expect(situacaoNaInscricao({ config: configDoModelo("assembleia_simples"), ocupaVaga: true, vagas: null, ocupadas: 9 })).toBe("confirmado")
  })

  test("endereço da página", () => {
    expect(gerarSlug("22 Congrenf — Energia, Democracia")).toBe("22-congrenf-energia-democracia")
  })
})

test.describe("importação de listas", () => {
  const papeis = [
    { id: "pd", nome: "Delegado", categoria: "delegado" },
    { id: "ps", nome: "Suplente", categoria: "suplente" },
    { id: "pn", nome: "Delegado nato", categoria: "nato" },
  ]
  const unidades = [
    { id: "u1", nome: "Macaé" },
    { id: "u2", nome: "P-51" },
  ]

  test("reconhece o cabeçalho e devolve o zero do CPF", () => {
    const grade = [
      ["Relação de delegados"],
      ["Nome completo", "C.P.F.", "Local de trabalho", "Condição"],
      ["Ana Souza", "529.982.247-25", "Macae", "Titular"],
      ["", "", "", ""],
      ["Bruno Lima", "1234567890", "P-51", "Suplente"],
    ]
    const linhas = lerGrade(grade)!
    expect(linhas).toHaveLength(2)
    expect(linhas[0]).toMatchObject({ linha: 3, nome: "Ana Souza", cpf: "52998224725", base: "Macae", papel: "Titular" })
    expect(linhas[1].linha).toBe(5)
    expect(lerGrade([["a", "b"], ["c", "d"]])).toBeNull()
  })

  test("papel por palavra-chave: suplente não vira delegado", () => {
    expect(casarPapel("Suplente", papeis, "pd")).toBe("ps")
    expect(casarPapel("Delegada suplente", papeis, "pd")).toBe("ps")
    expect(casarPapel("Membro nato", papeis, "pd")).toBe("pn")
    expect(casarPapel("Titular", papeis, null)).toBe("pd")
    expect(casarPapel(null, papeis, "pd")).toBe("pd")
  })

  test("conferência aponta repetidos, já existentes e base desconhecida", () => {
    const linhas = [
      { linha: 2, nome: "Ana Souza", cpf: "52998224725", email: null, telefone: null, genero: null, base: "macaé", papel: null },
      { linha: 3, nome: "Ana de novo", cpf: "52998224725", email: null, telefone: null, genero: null, base: null, papel: null },
      { linha: 4, nome: "Carlos", cpf: null, email: null, telefone: null, genero: null, base: "Campos", papel: null },
      { linha: 5, nome: "Dora Já", cpf: null, email: null, telefone: null, genero: null, base: null, papel: null },
      { linha: 6, nome: "Eva", cpf: "11111111112", email: null, telefone: null, genero: null, base: null, papel: null },
    ]
    const r = conferirLinhas(linhas, {
      unidades,
      papeis,
      papelPadrao: "pd",
      unidadePadrao: "u2",
      cpfsExistentes: new Set(),
      nomesExistentes: new Set(["dora ja"]),
    })
    expect(r.map((x) => x.situacao)).toEqual(["nova", "problema", "problema", "ja_esta", "problema"])
    expect(r[0]).toMatchObject({ unidadeId: "u1", papelId: "pd" })
    expect(r[1].unidadeId).toBe("u2")
    expect(r[2].motivo).toContain("Campos")
    expect(r[4].motivo).toBe("CPF inválido.")
  })
})

test.describe("credenciamento", () => {
  test("prazo por categoria, com e sem justificativa", () => {
    const c = normalizarConfig({
      valores: { "credenciamento.titular_ate": "2027-06-08T20:00:00Z", "credenciamento.suplente_ate": "2027-06-09T15:00:00Z" },
    })
    const depois = new Date("2027-06-09T10:00:00Z")
    expect(prazoCredenciamento(c, "delegado", depois)).toMatchObject({ permitido: false })
    expect(prazoCredenciamento(c, "suplente", depois)).toMatchObject({ permitido: true, exigeJustificativa: false })
    const flex = aplicarMudancas(c, { "credenciamento.apos_prazo": "justificativa" }).config
    expect(prazoCredenciamento(flex, "delegado", depois)).toMatchObject({ permitido: true, exigeJustificativa: true })
    expect(prazoCredenciamento(normalizarConfig({}), "delegado", depois).permitido).toBe(true)
  })

  const pessoa = (id: string, extra: Partial<PessoaTroca> = {}): PessoaTroca => ({
    id,
    categoria: "delegado",
    unidadeId: "u1",
    titularId: null,
    credenciado: false,
    situacao: "confirmado",
    inscritoEm: "2027-05-01T10:00:00Z",
    ...extra,
  })

  test("suplente assume titular ausente, com autorização", () => {
    const c = normalizarConfig({})
    const base = {
      config: c,
      titular: pessoa("t1"),
      suplente: pessoa("s1", { categoria: "suplente" }),
      suplentesDaBase: [],
      substituidos: new Set<string>(),
      assumiram: new Set<string>(),
      autorizadoPor: "Coordenação de Macaé",
    }
    expect(conferirSubstituicao(base).ok).toBe(true)
    expect(conferirSubstituicao({ ...base, autorizadoPor: null }).erro).toContain("coordenação da base")
    expect(conferirSubstituicao({ ...base, titular: pessoa("t1", { credenciado: true }) }).erro).toContain("titular ausente")
    expect(conferirSubstituicao({ ...base, suplente: pessoa("s1", { categoria: "suplente", unidadeId: "u2" }) }).erro).toContain("bases diferentes")
    expect(conferirSubstituicao({ ...base, suplente: pessoa("s1", { categoria: "suplente", titularId: "t9" }) }).erro).toContain("outro titular")
    expect(conferirSubstituicao({ ...base, assumiram: new Set(["s1"]) }).erro).toContain("já assumiu")
  })

  test("pela ordem da base, o primeiro suplente assume antes", () => {
    const c = aplicarMudancas(normalizarConfig({}), { "credenciamento.suplente_assume": "ordem", "credenciamento.autoriza_troca": "ninguem" }).config
    const s1 = pessoa("s1", { categoria: "suplente", inscritoEm: "2027-05-01T09:00:00Z" })
    const s2 = pessoa("s2", { categoria: "suplente", inscritoEm: "2027-05-01T11:00:00Z" })
    const d = { config: c, titular: pessoa("t1"), suplentesDaBase: [s1, s2], substituidos: new Set<string>(), assumiram: new Set<string>(), autorizadoPor: null }
    expect(conferirSubstituicao({ ...d, suplente: s2 }).erro).toContain("outro suplente")
    expect(conferirSubstituicao({ ...d, suplente: s1 }).ok).toBe(true)
  })

  test("quem está em exercício e o quórum", () => {
    const pessoas = [
      { id: "t1", situacao: "confirmado", credenciado: true, categoria: "delegado" as const, direitos: DIREITOS_PADRAO.delegado },
      { id: "t2", situacao: "confirmado", credenciado: false, categoria: "delegado" as const, direitos: DIREITOS_PADRAO.delegado },
      { id: "t3", situacao: "confirmado", credenciado: true, categoria: "delegado" as const, direitos: DIREITOS_PADRAO.delegado },
      { id: "s1", situacao: "confirmado", credenciado: true, categoria: "suplente" as const, direitos: DIREITOS_PADRAO.suplente },
      { id: "s2", situacao: "confirmado", credenciado: true, categoria: "suplente" as const, direitos: DIREITOS_PADRAO.suplente },
      { id: "o1", situacao: "confirmado", credenciado: true, categoria: "observador" as const, direitos: DIREITOS_PADRAO.observador },
      { id: "e1", situacao: "lista_espera", credenciado: true, categoria: "delegado" as const, direitos: DIREITOS_PADRAO.delegado },
    ]
    const r = emExercicio(pessoas, [{ titularId: "t3", suplenteId: "s1" }])
    expect([...r].sort()).toEqual(["s1", "t1"])
    const c = normalizarConfig({ valores: { "presenca.quorum_instalacao": 50 } })
    expect(calcularQuorum(c, 9, 4)).toMatchObject({ exigido: 5, atingido: false })
    expect(calcularQuorum(c, 9, 5).atingido).toBe(true)
    expect(calcularQuorum(normalizarConfig({}), 9, 1).atingido).toBeNull()
  })

  test("leitura dos QR", () => {
    expect(lerQr("CGRC:abcDEF123_-xyz")).toEqual({ tipo: "cracha", codigo: "abcDEF123_-xyz" })
    const token = "a".repeat(32)
    expect(lerQr(`CGRP:${token}`)).toEqual({ tipo: "pessoal", token })
    expect(lerQr(`https://nf.confluir.app/congresso/eu/${token}?nova=1`)).toEqual({ tipo: "pessoal", token })
    expect(lerQr("CGRS:3f1c2b7e-1111-4111-8111-222222222222:AB12CD")).toEqual({
      tipo: "sala",
      sessaoId: "3f1c2b7e-1111-4111-8111-222222222222",
      codigo: "AB12CD",
    })
    expect(lerQr("qualquer coisa")).toBeNull()
    expect(cpfParcial("12345678909")).toBe("***.456.789-**")
  })

  test("código da sala muda por janela e aceita a anterior", () => {
    const semente = "semente-de-teste"
    const t = Date.parse("2027-06-09T12:00:00Z")
    const { codigo } = codigoAtual(semente, 20, t)
    expect(codigo).toMatch(/^[A-Z2-9]{6}$/)
    expect(codigoValido(semente, 20, codigo, t + 5000)).toBe(true)
    expect(codigoValido(semente, 20, codigo, t + 25000)).toBe(true)
    expect(codigoValido(semente, 20, codigo, t + 45000)).toBe(false)
    expect(codigoValido("outra", 20, codigo, t)).toBe(false)
    // fora da validade: recente (expirou) × nunca foi desta sala (não confere)
    expect(codigoRecente(semente, 20, codigo, t + 45000)).toBe(true)
    expect(codigoRecente(semente, 20, codigo, t + 3600000)).toBe(false)
    expect(codigoRecente(semente, 20, "ZZZZZZ", t + 45000)).toBe(false)
  })
})

test("CPF", () => {
  expect(limparCpf("123.456.789-09")).toBe("12345678909")
  expect(limparCpf("123")).toBeNull()
  expect(limparCpf(null)).toBeNull()
})

test.describe("relatoria e plenária", () => {
  test("apreciação no grupo pelas regras configuradas", () => {
    const sem = { aprovaDireto: 0, vencidaSobe: 0 }
    expect(classificarApreciacao({ aFavor: 10, contra: 5, abstencao: 1 }, sem).resultado).toBe("plenaria")
    expect(classificarApreciacao({ aFavor: 5, contra: 5, abstencao: 0 }, sem).resultado).toBe("rejeitada")
    // Saúde/SC: 70% aprova direto
    expect(classificarApreciacao({ aFavor: 14, contra: 6, abstencao: 0 }, { aprovaDireto: 70, vencidaSobe: 0 }).resultado).toBe("aprovada_direto")
    expect(classificarApreciacao({ aFavor: 13, contra: 7, abstencao: 0 }, { aprovaDireto: 70, vencidaSobe: 0 }).resultado).toBe("plenaria")
    // Plenafup: vencida com mais de 1/3 sobe junto
    expect(classificarApreciacao({ aFavor: 12, contra: 8, abstencao: 0 }, { aprovaDireto: 0, vencidaSobe: 33 }).resultado).toBe("plenaria_com_vencida")
    expect(classificarApreciacao({ aFavor: 8, contra: 12, abstencao: 0 }, { aprovaDireto: 0, vencidaSobe: 33 }).resultado).toBe("plenaria_com_vencida")
    expect(classificarApreciacao({ aFavor: 5, contra: 15, abstencao: 0 }, { aprovaDireto: 0, vencidaSobe: 33 }).resultado).toBe("rejeitada")
    expect(classificarApreciacao({ aFavor: 0, contra: 0, abstencao: 0 }, sem).resultado).toBe("rejeitada")
  })

  test("destino de uma proposta apreciada em vários grupos", () => {
    expect(destinoPelosGrupos([], "um").destino).toBe("pendente")
    expect(destinoPelosGrupos(["aprovada_direto", "aprovada_direto"], "um").destino).toBe("aprovada")
    expect(destinoPelosGrupos(["plenaria", "rejeitada", "rejeitada"], "um").destino).toBe("plenaria")
    expect(destinoPelosGrupos(["plenaria", "rejeitada", "rejeitada"], "mais_de_um").destino).toBe("rejeitada")
    expect(destinoPelosGrupos(["plenaria", "plenaria_com_vencida", "rejeitada", "rejeitada"], "metade").destino).toBe("plenaria")
    expect(destinoPelosGrupos(["plenaria", "rejeitada", "rejeitada", "rejeitada"], "metade").destino).toBe("rejeitada")
    expect(destinoPelosGrupos(["plenaria"], "mais_de_um").destino).toBe("plenaria")
  })

  test("resultado da plenária pela maioria", () => {
    expect(resultadoPlenaria({ forma: "sem_oposicao", maioria: "simples" }).resultado).toBe("aprovada")
    expect(resultadoPlenaria({ forma: "visual", maioria: "simples", declarado: "rejeitada" }).resultado).toBe("rejeitada")
    expect(resultadoPlenaria({ forma: "visual", maioria: "simples" }).erro).toBeTruthy()
    expect(resultadoPlenaria({ forma: "contagem", maioria: "simples", aFavor: 40, contra: 30, abstencao: 50 }).resultado).toBe("aprovada")
    expect(resultadoPlenaria({ forma: "contagem", maioria: "simples", aFavor: 30, contra: 30 }).resultado).toBe("empate")
    expect(resultadoPlenaria({ forma: "contagem", maioria: "absoluta", aFavor: 50, contra: 10, credenciadosComVoto: 100 }).resultado).toBe("rejeitada")
    expect(resultadoPlenaria({ forma: "contagem", maioria: "absoluta", aFavor: 51, contra: 10, credenciadosComVoto: 100 }).resultado).toBe("aprovada")
    expect(resultadoPlenaria({ forma: "contagem", maioria: "dois_tercos", aFavor: 60, contra: 30, abstencao: 0 }).resultado).toBe("aprovada")
    expect(resultadoPlenaria({ forma: "contagem", maioria: "dois_tercos", aFavor: 59, contra: 30, abstencao: 1 }).resultado).toBe("rejeitada")
    expect(resultadoPlenaria({ forma: "contagem", maioria: "simples", aFavor: null, contra: 3 }).erro).toBeTruthy()
  })

  test("propostas novas, trava, cotas, abrangências e caderno colado", () => {
    expect(podeNovaNoGrupo("livres", 0, 50).pode).toBe(true)
    expect(podeNovaNoGrupo("proibidas", 0, 0).pode).toBe(false)
    expect(podeNovaNoGrupo("limitadas", 2, 1).pode).toBe(true)
    expect(podeNovaNoGrupo("limitadas", 2, 2).pode).toBe(false)
    const agora = Date.parse("2027-06-10T13:00:00Z")
    expect(grupoTravado({ trava: null, entregueEm: null, agora }).travado).toBe(false)
    expect(grupoTravado({ trava: "2027-06-10T12:59:00Z", entregueEm: null, agora }).travado).toBe(true)
    expect(grupoTravado({ trava: "2027-06-10T14:00:00Z", entregueEm: null, agora }).travado).toBe(false)
    expect(grupoTravado({ trava: null, entregueEm: "2027-06-10T11:00:00Z", agora }).travado).toBe(true)
    const ps = [
      { grupo: "GT 1", eixo: "A" }, { grupo: "GT 1", eixo: "A" }, { grupo: "GT 1", eixo: "B" }, { grupo: "GT 2", eixo: "A" },
    ]
    expect(conferirCotas(ps, { porGrupo: 0, porEixo: 0 })).toEqual([])
    expect(conferirCotas(ps, { porGrupo: 2, porEixo: 0 })).toHaveLength(1)
    expect(conferirCotas(ps, { porGrupo: 0, porEixo: 1 })[0]).toContain("GT 1, eixo A")
    expect(abrangencias("Local, Estadual;Nacional, Local")).toEqual(["Local", "Estadual", "Nacional"])
    expect(abrangencias("")).toEqual([])
    expect(separarPropostas("1. Lutar pela\nredução da jornada\n\n2) Defender a Petrobras pública\n\n\nx")).toEqual([
      "Lutar pela redução da jornada",
      "Defender a Petrobras pública",
    ])
  })
})

test.describe("moções", () => {
  const base = { numero: 0, percentual: 0, combinacao: "ou" as const, percentualDe: "congresso" as const, denominadorCongresso: 100, denominadorBase: 23, validas: 0, validasDaBase: 0 }

  test("limiar do Congrenf: 90% da base de origem ou 20 delegados", () => {
    const regra = { ...base, numero: 20, percentual: 90, percentualDe: "base_origem" as const }
    expect(calcularLimiar({ ...regra, validas: 19, validasDaBase: 20 }).atingido).toBe(false)
    expect(calcularLimiar({ ...regra, validas: 20, validasDaBase: 3 }).atingido).toBe(true)
    const pelaBase = calcularLimiar({ ...regra, validas: 21, validasDaBase: 21 })
    expect(pelaBase.alternativas[1]).toMatchObject({ exigido: 21, atingido: true })
    expect(quantoFalta(calcularLimiar({ ...regra, validas: 15, validasDaBase: 19 }))).toBe("Faltam 2 para 90% da base de origem (21 de 23).")
  })

  test("limiar com \"e\", percentual do congresso e sem base de origem", () => {
    expect(calcularLimiar({ ...base, percentual: 10, validas: 10 }).atingido).toBe(true)
    expect(calcularLimiar({ ...base, percentual: 10, validas: 9 }).atingido).toBe(false)
    expect(calcularLimiar({ ...base, numero: 5, percentual: 10, combinacao: "e", validas: 7 }).atingido).toBe(false)
    const semBase = calcularLimiar({ ...base, percentual: 90, percentualDe: "base_origem", denominadorBase: null, validas: 50 })
    expect(semBase.atingido).toBe(false)
    expect(semBase.aviso).toBeTruthy()
    expect(calcularLimiar({ ...base }).atingido).toBe(true)
  })

  const pedido = {
    situacao: "coleta",
    prazo: null,
    direito: true,
    categoria: "delegado",
    emExercicio: true,
    credenciado: true,
    modalidade: "presencial" as const,
    meio: "link" as const,
    meioPermitido: "ambos" as const,
    regraLocal: "so_local" as const,
    provaExigida: "C" as const,
    presenteNaSessao: true,
    codigoValido: false,
  }

  test("quem pode assinar e com que prova", () => {
    expect(podeAssinar(pedido)).toMatchObject({ pode: false, precisaCodigo: true })
    expect(podeAssinar({ ...pedido, codigoValido: true })).toMatchObject({ pode: true, nivel: "C" })
    expect(podeAssinar({ ...pedido, meio: "estacao" })).toMatchObject({ pode: true, nivel: "D" })
    expect(podeAssinar({ ...pedido, provaExigida: "B" })).toMatchObject({ pode: true, nivel: "B" })
    expect(podeAssinar({ ...pedido, provaExigida: "A", presenteNaSessao: false })).toMatchObject({ pode: true, nivel: "A" })
    expect(podeAssinar({ ...pedido, modalidade: "distancia" }).pode).toBe(false)
    expect(podeAssinar({ ...pedido, modalidade: "distancia", regraLocal: "local_ou_distancia" })).toMatchObject({ pode: true, nivel: null })
    expect(podeAssinar({ ...pedido, direito: false }).motivo).toContain("não assina")
    expect(podeAssinar({ ...pedido, categoria: "suplente", emExercicio: false }).pode).toBe(false)
    expect(podeAssinar({ ...pedido, credenciado: false }).pode).toBe(false)
    expect(podeAssinar({ ...pedido, situacao: "protocolada" }).pode).toBe(false)
    expect(podeAssinar({ ...pedido, prazo: "2027-06-10T09:00:00Z", agora: Date.parse("2027-06-10T09:01:00Z") }).pode).toBe(false)
    expect(podeAssinar({ ...pedido, meioPermitido: "papel", codigoValido: true }).pode).toBe(false)
    expect(podeAssinar({ ...pedido, meio: "papel", meioPermitido: "eletronico" }).pode).toBe(false)
    expect(podeAssinar({ ...pedido, meio: "papel" })).toMatchObject({ pode: true, nivel: "E" })
  })

  test("código da moção", () => {
    const c = codigoMocao(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]))
    expect(c).toMatch(/^M[A-Z2-9]{7}$/)
    expect(lerCodigoMocao(`https://x.confluir.app/congresso/mocao/${c}`)).toBe(c)
    expect(lerCodigoMocao(`CGRM:${c.toLowerCase()}`)).toBe(c)
    expect(lerCodigoMocao("qualquer coisa")).toBeNull()
    expect(tiposDeMocao("Apoio, Repúdio, Apoio")).toEqual(["Apoio", "Repúdio"])
  })
})

test.describe("congressos — IA na relatoria", () => {
  test("tira dados pessoais e autoria do que vai à IA", () => {
    expect(semDadosPessoais("Contato 123.456.789-09, ana@x.org, (22) 99876-5432; reajuste de 10%")).toBe(
      "Contato [CPF], [e-mail], [telefone]; reajuste de 10%"
    )
    expect(listaParaIA([{ numero: 7, texto: "Garantir  PLR\nintegral", eixo: "ACT", grupo: "GT 1" }], { comGrupo: true })).toBe("P7 [GT 1]: Garantir PLR integral")
  })

  test("blocos não separam o eixo que cabe inteiro", () => {
    const b = blocos([["a", [1, 2, 3]], ["b", [4, 5]], ["c", [6, 7, 8, 9, 10, 11]]], 5)
    expect(b).toEqual([[1, 2, 3, 4, 5], [6, 7, 8, 9, 10], [11]])
    expect(blocos([["a", [1, 2, 3]], ["b", [4, 5, 6]]], 5)).toEqual([[1, 2, 3], [4, 5, 6]])
  })

  test("alerta quando a redação nova parece mudar o sentido", () => {
    expect(alertasDeSentido("Lutar pela manutenção do regime de turno", "Lutar pela manutenção do regime de turno de 12 horas")[0]).toContain("Números")
    expect(alertasDeSentido("Não aceitar a venda das refinarias", "Aceitar a venda das refinarias")[0]).toContain("Negação")
    expect(alertasDeSentido("O sindicato deve exigir PLR", "O sindicato pode sugerir PLR").some((a) => a.includes("Força"))).toBe(true)
    expect(alertasDeSentido("Garantir o reajuste de 10% para todos os trabalhadores", "Garantir reajuste de 10% a todos os trabalhadores")).toEqual([])
  })

  test("lê as respostas da IA só com propostas enviadas", () => {
    expect(lerRefino({ texto: "Texto melhor aqui", muda_sentido: true, alerta: "x" }, "Texto ruim")).toMatchObject({ mudaSentido: true })
    expect(lerRefino({ texto: "Igual" }, "Igual")).toBeNull()
    expect(lerRefino({ texto: "P6: Proposta de teste" }, "Proposta de teste")).toBeNull()
    expect(lerRefino({ texto: "Proposta 12 - Garantir PLR" }, "garantir plr")?.texto).toBe("Garantir PLR")
    expect(lerRefino({ texto: "10% de reajuste" }, "x")?.texto).toBe("10% de reajuste")
    const validos = new Set([1, 2, 3, 4])
    expect(lerMesclagem({ grupos: [{ propostas: ["P1", 2, 99], texto: "Unida", motivo: "m" }, { propostas: [2, 3], texto: "Outra" }, { propostas: [3, 4], texto: "Terceira" }] }, validos)).toEqual([
      { numeros: [1, 2], texto: "Unida", motivo: "m" },
      { numeros: [3, 4], texto: "Terceira", motivo: "" },
    ])
    const atuais = new Map([[1, { eixo: "ACT", abrangencia: null }], [2, { eixo: "ACT", abrangencia: "Local" }]])
    expect(
      lerTriagem(
        { propostas: [{ proposta: "P1", eixo: "saúde", abrangencia: "nacional", fora_competencia: "" }, { proposta: 2, eixo: "ACT", abrangencia: "Local" }, { proposta: 9, eixo: "Saúde" }] },
        atuais,
        ["ACT", "Saúde"],
        ["Local", "Nacional"]
      )
    ).toEqual([{ numero: 1, eixo: "Saúde", motivoEixo: "", abrangencia: "Nacional", foraCompetencia: null }])
    const grupos = new Map<number, string | null>([[1, "g1"], [2, "g1"], [3, "g2"]])
    expect(lerCorrelacao({ pares: [{ a: 1, b: 2, relacao: "igual" }, { a: 3, b: 1, relacao: "contraditoria", motivo: "m" }, { a: 1, b: 3, relacao: "igual" }, { a: 2, b: 3, relacao: "talvez" }] }, grupos)).toEqual([
      { a: 1, b: 3, relacao: "contraditoria", motivo: "m" },
    ])
    expect(lerTriagemMocao({ tipo: "repúdio", destinatario: "Petrobras", alerta_conteudo: "" }, ["Apoio", "Repúdio"])).toMatchObject({ tipo: "Repúdio", alertaConteudo: null })
    expect(lerCaderno({ propostas: [{ texto: "Primeira proposta", eixo: "act" }, { texto: "primeira proposta" }, { texto: "x" }] }, ["ACT"])).toEqual([
      { texto: "Primeira proposta", eixo: "ACT", origem: "" },
    ])
  })

  test("regimento lido vira só ajustes válidos do catálogo", () => {
    const r = lerRegimento({
      ajustes: [
        { chave: "plenaria.maioria", valor: "absoluta", artigo: "Art. 12", trecho: "maioria absoluta" },
        { chave: "plenaria.maioria", valor: "simples", artigo: "Art. 13" },
        { chave: "plenaria.maioria_x", valor: "1" },
        { chave: "propostas.ia", valor: "talvez" },
        { chave: "propostas.consenso_debate", valor: false, artigo: "Art. 9" },
      ],
    })
    expect(r.map((a) => [a.chave, a.valor, a.artigo])).toEqual([
      ["propostas.consenso_debate", false, "Art. 9"],
      ["plenaria.maioria", "absoluta", "Art. 12"],
    ])
  })

  test("uso medido e sugestão velha", () => {
    expect(usoPorFuncao([{ funcao: "mesclagem", situacao: "aceita" }, { funcao: "refino", situacao: "recusada" }, { funcao: "mesclagem", situacao: "ajustada" }, { funcao: "mesclagem", situacao: "pendente" }])).toEqual([
      { funcao: "refino", total: 1, aceitas: 0, recusadas: 1, pendentes: 0 },
      { funcao: "mesclagem", total: 3, aceitas: 2, recusadas: 0, pendentes: 1 },
    ])
    const atuais = new Map([["a", { versao: 2, situacao: "entregue" }], ["b", { versao: 1, situacao: "fundida" }]])
    expect(sugestaoObsoleta({ a: 2 }, atuais)).toBe(false)
    expect(sugestaoObsoleta({ a: 1 }, atuais)).toBe(true)
    expect(sugestaoObsoleta({ b: 1 }, atuais)).toBe(true)
  })
})

test.describe("congressos — encerramento", () => {
  const c = (id: string, votos: number, inscritaEm = "2027-06-12T12:0" + id.length + ":00Z") => ({ id, votos, inscritaEm })

  test("maioria: a mais votada leva todas; empate é apontado", () => {
    const r = dividirVagas([c("a", 120), c("b", 80)], 18, "maioria")
    expect([r.vagas.get("a"), r.vagas.get("b"), r.empate]).toEqual([18, 0, false])
    const e = dividirVagas([c("a", 90), c("b", 90)], 18, "maioria")
    expect(e.empate).toBe(true)
    expect(e.vagas.get("a")).toBe(0)
  })

  test("proporcional: quociente e maiores restos", () => {
    // 200 votos, 10 vagas → quociente 20: A 110 (5,5), B 60 (3), C 30 (1,5) → 9 inteiras; resto 0,5 empata A e C, A tem mais votos
    const r = dividirVagas([c("A", 110), c("B", 60), c("C", 30)], 10, "proporcional")
    expect([r.vagas.get("A"), r.vagas.get("B"), r.vagas.get("C")]).toEqual([6, 3, 1])
    const s = dividirVagas([c("A", 50), c("B", 30), c("C", 20)], 18, "proporcional")
    expect([...s.vagas.values()].reduce((x, y) => x + y, 0)).toBe(18)
    expect(dividirVagas([c("A", 0)], 5, "proporcional").aviso).toContain("Nenhuma")
  })

  test("eleitos pela ordem da chapa e conferência da chapa", () => {
    const m = [
      { participanteId: "t2", condicao: "titular" as const, ordem: 2 },
      { participanteId: "t1", condicao: "titular" as const, ordem: 1 },
      { participanteId: "s1", condicao: "suplente" as const, ordem: 1 },
      { participanteId: "t3", condicao: "titular" as const, ordem: 3 },
    ]
    expect([...eleitosDaChapa(m, 2, 1)].sort()).toEqual(["s1", "t1", "t2"])
    const membro = (id: string, extra = {}) => ({ participanteId: id, nome: id, condicao: "titular" as const, podeCompor: true, outraChapa: null, ...extra })
    expect(conferirChapa({ membros: [membro("a"), membro("b")], vagas: 2, suplentes: 0, completa: true }).ok).toBe(true)
    const r = conferirChapa({ membros: [membro("a"), membro("b", { podeCompor: false }), membro("c", { outraChapa: "1" })], vagas: 4, suplentes: 0, completa: true })
    expect(r.problemas).toEqual(["Faltam 1 titular(es): o regimento pede a chapa completa, com 4.", "b não pode compor chapa pela regra do congresso.", "c já está na chapa 1."])
    expect(janelaDeChapas("2027-06-12T15:00:00Z", "2027-06-12T15:15:00Z", Date.parse("2027-06-12T15:16:00Z")).aberta).toBe(false)
    expect(janelaDeChapas(null, null).aberta).toBe(true)
  })

  test("certificado pela frequência e código", () => {
    expect(frequencia(3, 4)).toBe(75)
    expect(frequencia(2, 0)).toBeNull()
    expect(direitoAoCertificado({ credenciado: true, frequencia: 75, minimo: 75, regra: "todos" }).tem).toBe(true)
    expect(direitoAoCertificado({ credenciado: true, frequencia: 50, minimo: 75, regra: "todos" }).motivo).toContain("50%")
    expect(direitoAoCertificado({ credenciado: false, frequencia: null, minimo: 75, regra: "todos" }).tem).toBe(false)
    expect(direitoAoCertificado({ credenciado: true, frequencia: null, minimo: 75, regra: "nao" }).tem).toBe(false)
    expect(codigoCertificado(new Uint8Array([1, 2, 3, 4, 5, 6, 7]))).toMatch(/^C[A-Z2-9]{7}$/)
  })

  test("acompanhamento das resoluções", () => {
    expect(resolucaoAtrasada({ prazo: "2027-07-01", situacao: "em_andamento" }, "2027-07-02")).toBe(true)
    expect(resolucaoAtrasada({ prazo: "2027-07-01", situacao: "cumprida" }, "2027-07-02")).toBe(false)
    const r = resumoResolucoes([{ prazo: null, situacao: "cumprida" }, { prazo: "2027-01-01", situacao: "a_encaminhar" }, { prazo: null, situacao: "parcial" }, { prazo: null, situacao: "em_andamento" }], "2027-07-02")
    expect([r.total, r.atrasadas, r.percentualConcluido, r.porSituacao.cumprida]).toEqual([4, 1, 50, 1])
  })

  test("memória acha o que já foi decidido, sem acento e sem palavras vazias", () => {
    const candidatos = [
      { item: "R3", texto: "Lutar pela reposição integral da inflação no acordo coletivo" },
      { item: "R7", texto: "Defender a Petrobras pública e integrada" },
    ]
    expect(lembrar("Reposicao integral da inflacao no proximo acordo", candidatos).map((x) => x.item)).toEqual(["R3"])
    expect(lembrar("Creche para os filhos dos delegados", candidatos)).toEqual([])
    expect(lembrar("de a o", candidatos)).toEqual([])
  })
})

test.describe("congressos — plenária ao vivo", () => {
  const pedido: PedidoVoto = {
    aberta: true,
    votoPlenaria: true,
    categoria: "delegado",
    votoSoSubstituindo: false,
    emExercicio: true,
    credenciado: true,
    modalidade: "presencial",
    canal: "link",
    regraLocal: "so_local",
    provaExigida: "B",
    presenteNaSessao: true,
    codigoValido: false,
  }

  test("quem pode votar e com que prova", () => {
    expect(podeVotar(pedido)).toMatchObject({ pode: true, nivel: "B" })
    expect(podeVotar({ ...pedido, presenteNaSessao: false }).motivo).toContain("presença")
    expect(podeVotar({ ...pedido, provaExigida: "C" })).toMatchObject({ pode: false, precisaCodigo: true })
    expect(podeVotar({ ...pedido, provaExigida: "C", codigoValido: true })).toMatchObject({ pode: true, nivel: "C" })
    expect(podeVotar({ ...pedido, provaExigida: "D", canal: "estacao", presenteNaSessao: false })).toMatchObject({ pode: true, nivel: "D" })
    expect(podeVotar({ ...pedido, votoPlenaria: false }).pode).toBe(false)
    expect(podeVotar({ ...pedido, votoPlenaria: false, votoSoSubstituindo: true, emExercicio: false }).motivo).toContain("Suplente")
    expect(podeVotar({ ...pedido, credenciado: false }).pode).toBe(false)
    expect(podeVotar({ ...pedido, aberta: false }).pode).toBe(false)
    expect(podeVotar({ ...pedido, modalidade: "distancia" }).pode).toBe(false)
    expect(podeVotar({ ...pedido, modalidade: "distancia", regraLocal: "local_ou_distancia" })).toMatchObject({ pode: true, nivel: null })
  })

  test("apuração simples e priorização", () => {
    expect(apurarSimples([{ opcao: "favor" }, { opcao: "favor" }, { opcao: "contra" }, { opcao: "abstencao" }, { opcao: "x" }])).toEqual({ aFavor: 2, contra: 1, abstencao: 1 })
    const itens = [{ chave: "a", rotulo: "A" }, { chave: "b", rotulo: "B" }, { chave: "c", rotulo: "C" }]
    expect(classificarPriorizacao(itens, [{ opcao: "b" }, { opcao: "b" }, { opcao: "c" }, { opcao: "a" }]).map((x) => [x.chave, x.votos, x.posicao])).toEqual([
      ["b", 2, 1],
      ["a", 1, 2],
      ["c", 1, 2],
    ])
  })

  test("fila de fala: questões passam à frente e limite de oradores", () => {
    const f = (id: string, tipo: "fala" | "questao_ordem" | "encaminhamento", ordem: number, situacao = "inscrita") => ({ id, tipo, ordem, situacao })
    expect(ordenarFila([f("1", "fala", 1), f("2", "encaminhamento", 2), f("3", "questao_ordem", 3), f("4", "fala", 0, "concluida")]).map((x) => x.id)).toEqual(["3", "2", "1"])
    const base = { tipo: "fala" as const, inscricoesAbertas: true, oradoresNaRodada: 2, maxOradores: 3, declaracoesNaRodada: 0, maxDeclaracoes: 2, jaNaFila: false }
    expect(podeInscrever(base).pode).toBe(true)
    expect(podeInscrever({ ...base, oradoresNaRodada: 3 }).motivo).toContain("3º orador")
    expect(podeInscrever({ ...base, inscricoesAbertas: false }).pode).toBe(false)
    expect(podeInscrever({ ...base, tipo: "questao_ordem", inscricoesAbertas: false }).pode).toBe(true)
    expect(podeInscrever({ ...base, tipo: "declaracao_voto", declaracoesNaRodada: 2 }).pode).toBe(false)
    expect(podeInscrever({ ...base, jaNaFila: true }).pode).toBe(false)
  })

  test("cronômetro com pausa", () => {
    expect(segundosDaFala("fala", 3, 1)).toBe(180)
    expect(segundosDaFala("questao_ordem", 3, 1)).toBe(60)
    const ini = Date.parse("2027-06-11T10:00:00Z")
    const fala = { segundos: 180, inicioEm: new Date(ini).toISOString(), pausadaEm: null, pausadoMs: 0 }
    expect(tempoRestante(fala, ini + 60_000)).toBe(120)
    expect(tempoRestante({ ...fala, pausadoMs: 30_000 }, ini + 60_000)).toBe(150)
    expect(tempoRestante({ ...fala, pausadaEm: new Date(ini + 10_000).toISOString() }, ini + 99_000)).toBe(170)
    expect(tempoRestante(fala, ini + 200_000)).toBe(-20)
    expect(tempoRestante({ ...fala, inicioEm: null })).toBe(180)
    expect([relogio(125), relogio(9), relogio(-12)]).toEqual(["2:05", "0:09", "-0:12"])
  })
})

test.describe("congressos — entidades e cadeia de etapas", () => {
  test("indicação da entidade: vagas e o texto assinado", () => {
    const ind = (categoria: string) => ({ categoria })
    expect(conferirIndicacao({ vagas: 2, suplentesPorTitular: 1, indicados: [ind("delegado"), ind("delegado"), ind("suplente")] })).toEqual([])
    expect(conferirIndicacao({ vagas: 1, suplentesPorTitular: 1, indicados: [ind("delegado"), ind("delegado"), ind("suplente"), ind("suplente")] })).toEqual([
      "São 2 delegados para 1 vaga(s) da entidade.",
      "São 2 suplentes para 1 vaga(s) de suplente.",
    ])
    expect(conferirIndicacao({ vagas: null, suplentesPorTitular: 1, indicados: [ind("delegado"), ind("delegado")] })).toEqual([])
    const a = textoDaIndicacao({
      congresso: "Conferência",
      entidade: "Sindicato X",
      indicados: [
        { nome: "Bia", cpf: null, categoria: "delegado", papel: "Delegado" },
        { nome: "Ana", cpf: "12345678909", categoria: "delegado", papel: "Delegado" },
      ],
    })
    const b = textoDaIndicacao({
      congresso: "Conferência",
      entidade: "Sindicato X",
      indicados: [
        { nome: "Ana", cpf: "12345678909", categoria: "delegado", papel: "Delegado" },
        { nome: "Bia", cpf: null, categoria: "delegado", papel: "Delegado" },
      ],
    })
    expect(a).toBe(b)
    expect(a.split("\n")[1]).toBe("Delegado: Ana (CPF 12345678909)")
    expect(cpfValido("123.456.789-09")).toBe(true)
    expect(cpfValido("111.111.111-11")).toBe(false)
    expect(cpfValido("123.456.789-00")).toBe(false)
  })

  test("taxa por pessoa e rateio", () => {
    expect(taxaDaEntidade({ modo: "pessoa", valor: 50, delegadosDaEntidade: 3, delegadosTotal: 10 })).toBe(150)
    expect(taxaDaEntidade({ modo: "rateio", valor: 1000, delegadosDaEntidade: 3, delegadosTotal: 9 })).toBe(333.33)
    expect(taxaDaEntidade({ modo: "nenhuma", valor: 1000, delegadosDaEntidade: 3, delegadosTotal: 9 })).toBe(0)
    expect(situacaoDaTaxa(150, null, null)).toBe("pendente")
    expect(situacaoDaTaxa(150, 100, "2027-05-01")).toBe("parcial")
    expect(situacaoDaTaxa(150, 150, "2027-05-01")).toBe("paga")
    expect(situacaoDaTaxa(0, null, null)).toBe("isenta")
  })

  test("percentual de origem e mínimo para entrar", () => {
    expect(percentualAFavor({ forma: "sem_oposicao", aFavor: null, contra: null, abstencao: null })).toBe(100)
    expect(percentualAFavor({ forma: "visual", aFavor: null, contra: null, abstencao: null })).toBeNull()
    expect(percentualAFavor({ forma: "contagem", aFavor: 30, contra: 60, abstencao: 10 })).toBe(30)
    expect(entraPeloMinimo(30, 20)).toBe(true)
    expect(entraPeloMinimo(15, 20)).toBe(false)
    expect(entraPeloMinimo(null, 20)).toBe(false)
    expect(entraPeloMinimo(null, 0)).toBe(true)
  })

  test("creche: idade na data e vagas", () => {
    expect(idadeEm("2021-06-11", "2027-06-10")).toBe(5)
    expect(idadeEm("2021-06-10", "2027-06-10")).toBe(6)
    expect(inscricaoNaCreche({ idade: 7, minima: 1, maxima: 6, vagas: 0, inscritas: 0 }).pode).toBe(false)
    expect(inscricaoNaCreche({ idade: 3, minima: 1, maxima: 6, vagas: 10, inscritas: 10 })).toMatchObject({ pode: true, situacao: "lista_espera" })
    expect(inscricaoNaCreche({ idade: 3, minima: 1, maxima: 6, vagas: 0, inscritas: 99 })).toMatchObject({ pode: true, situacao: "inscrita" })
  })
})

test.describe("congressos — eleições com urnas e paridade (Fase 8B)", () => {
  const P = (id: string, genero: string | null) => ({ id, genero })

  test("mínimo de cada gênero: arredonda para cima, sem passar da metade", () => {
    expect(minimoPorGenero(9, 50)).toBe(4)
    expect(minimoPorGenero(5, 50)).toBe(2)
    expect(minimoPorGenero(8, 30)).toBe(3)
    expect(minimoPorGenero(8, 0)).toBe(0)
    expect(minimoPorGenero(1, 50)).toBe(0)
  })

  test("paridade pula quem impediria o mínimo e mantém a ordem", () => {
    const lista = [P("h1", "masculino"), P("h2", "masculino"), P("h3", "masculino"), P("m1", "feminino"), P("h4", "masculino"), P("m2", "feminino")]
    const r = eleitosComParidade(lista, 4, 50)
    expect(r.eleitos.map((x) => x.id)).toEqual(["h1", "h2", "m1", "m2"])
    expect(r.pulados.map((x) => x.id)).toEqual(["h3", "h4"])
    expect(r.aviso).toBeUndefined()
  })

  test("sem gente bastante de um gênero, completa pela ordem e avisa", () => {
    const r = eleitosComParidade([P("h1", "M"), P("h2", "M"), P("h3", "M"), P("m1", "F")], 4, 50)
    expect(r.eleitos.map((x) => x.id).sort()).toEqual(["h1", "h2", "h3", "m1"])
    expect(r.aviso).toContain("completada pela ordem")
  })

  test("sem paridade, os primeiros pela ordem", () => {
    expect(eleitosComParidade([P("a", null), P("b", null), P("c", null)], 2, 0).eleitos.map((x) => x.id)).toEqual(["a", "b"])
  })

  test("chapa sem titulares bastantes de um gênero é apontada", () => {
    expect(conferirParidadeDaChapa(["F", "M", "M", "M"], 4, 50)).toContain("faltam 1 mulher")
    expect(conferirParidadeDaChapa(["F", "F", "M", "M"], 4, 50)).toBeNull()
    expect(conferirParidadeDaChapa(["M"], 4, 0)).toBeNull()
  })

  test("cláusula de barreira tira a chapa abaixo do percentual", () => {
    const r = aplicarBarreira([{ id: "a", votos: 60 }, { id: "b", votos: 35 }, { id: "c", votos: 5 }], 10)
    expect(r.ficam.map((x) => x.id)).toEqual(["a", "b"])
    expect(r.barradas.map((x) => x.id)).toEqual(["c"])
  })

  const regras = (x: Partial<RegrasEleicaoB>): RegrasEleicaoB => ({
    candidatura: "chapa",
    porSegmento: false,
    vagasSegmento: {},
    vagas: 4,
    suplentes: 0,
    apuracao: "proporcional",
    barreira: 0,
    paridade: 0,
    ...x,
  })
  const chapa = (id: string, votos: number, generos: string[], inscritaEm = "2027-06-10T10:00:00Z", unidadeId: string | null = null): ChapaApuracao => ({
    id,
    votos,
    inscritaEm,
    membros: generos.map((g, i) => ({ participanteId: `${id}-${i + 1}`, condicao: "titular" as const, ordem: i + 1, genero: g, unidadeId })),
  })

  test("proporcional com barreira e paridade dentro da chapa", () => {
    const r = apurar(regras({ barreira: 10, paridade: 50 }), [chapa("A", 600, ["M", "M", "F", "F"]), chapa("B", 350, ["M", "F", "M", "F"]), chapa("C", 50, ["F", "F", "F", "F"])])
    expect(r.barradas).toEqual(["C"])
    expect(r.vagas.get("A")?.titulares).toBe(3)
    expect(r.vagas.get("B")?.titulares).toBe(1)
    // Dentro de A (3 vagas, mínimo 1) daria A-1, A-2 e A-3, e B leva o B-1 (homem):
    // 1 mulher em 4. A paridade vale para a composição (mínimo 2 em 4): A, a
    // maior bancada, troca o último homem eleito (A-2) pela próxima mulher (A-4).
    expect(["A-1", "A-3", "A-4"].every((id) => r.eleitos.get(id) === "titular")).toBe(true)
    expect(r.eleitos.has("A-2")).toBe(false)
    expect(r.eleitos.get("B-1")).toBe("titular")
    expect(r.eleitos.has("C-1")).toBe(false)
    expect(r.avisos.some((x) => x.startsWith("Paridade na composição"))).toBe(true)
  })

  test("paridade na composição: sem mulher sobrando nas listas, avisa", () => {
    const r = apurar(regras({ paridade: 50 }), [chapa("A", 700, ["M", "M", "F"]), chapa("B", 300, ["M", "M"])])
    expect(r.vagas.get("A")?.titulares).toBe(3)
    expect(r.avisos.some((x) => x.includes("não houve candidatos bastantes"))).toBe(true)
  })

  test("majoritária com empate não elege", () => {
    const r = apurar(regras({ apuracao: "majoritaria" }), [chapa("A", 10, ["M"]), chapa("B", 10, ["F"])])
    expect(r.empate).toBe(true)
    expect(r.eleitos.size).toBe(0)
  })

  test("individual: os mais votados com paridade; os seguintes, suplentes", () => {
    const cand = (id: string, votos: number, g: string) => chapa(id, votos, [g])
    const r = apurar(regras({ candidatura: "individual", vagas: 2, suplentes: 1, paridade: 50 }), [cand("h1", 50, "M"), cand("h2", 40, "M"), cand("m1", 30, "F"), cand("m2", 10, "F")])
    expect(r.eleitos.get("h1-1")).toBe("titular")
    expect(r.eleitos.get("m1-1")).toBe("titular")
    expect(r.eleitos.get("h2-1")).toBe("suplente")
    expect(r.eleitos.has("m2-1")).toBe(false)
  })

  test("por segmento: cada segmento elege as suas vagas entre os seus", () => {
    const cand = (id: string, votos: number, seg: string) => chapa(id, votos, ["F"], "2027-06-10T10:00:00Z", seg)
    const r = apurar(regras({ porSegmento: true, candidatura: "individual", vagasSegmento: { usu: 2, trab: 1 } }), [
      cand("u1", 9, "usu"),
      cand("u2", 7, "usu"),
      cand("u3", 3, "usu"),
      cand("t1", 2, "trab"),
      cand("t2", 5, "trab"),
      cand("x1", 99, "outro"),
    ])
    expect([...r.eleitos.keys()].sort()).toEqual(["t2-1", "u1-1", "u2-1"])
    expect(r.avisos.some((a) => a.includes("sem vagas"))).toBe(true)
  })

  test("soma das urnas: só as apuradas contam", () => {
    const m = somarUrnas(
      [
        { urnaId: "u1", chapaId: "A", votos: 10 },
        { urnaId: "u2", chapaId: "A", votos: 5 },
        { urnaId: "u3", chapaId: "A", votos: 100 },
      ],
      new Set(["u1", "u2"])
    )
    expect(m.get("A")).toBe(15)
  })

  test("conferência da urna aponta diferença entre cédulas, votantes e votos", () => {
    expect(conferirUrna({ cedulas: 50, votantes: 50, votosNasChapas: 45, brancos: 3, nulos: 2 })).toEqual([])
    const p = conferirUrna({ cedulas: 51, votantes: 50, votosNasChapas: 45, brancos: 3, nulos: 2 })
    expect(p).toHaveLength(2)
  })

  test("quem pode votar na urna", () => {
    const base = { votaEleicao: true, votoSoSubstituindo: false, emExercicio: true, credenciado: true, jaVotou: false, segmentoUrna: null, segmentoPessoa: null, urnaAberta: true }
    expect(podeVotarNaUrna(base).pode).toBe(true)
    expect(podeVotarNaUrna({ ...base, jaVotou: true }).motivo).toContain("Já votou")
    expect(podeVotarNaUrna({ ...base, credenciado: false }).pode).toBe(false)
    expect(podeVotarNaUrna({ ...base, segmentoUrna: "usu", segmentoPessoa: "trab" }).motivo).toContain("outro segmento")
    expect(podeVotarNaUrna({ ...base, votaEleicao: false, votoSoSubstituindo: true, emExercicio: false }).motivo).toContain("Suplente")
    expect(podeVotarNaUrna({ ...base, urnaAberta: false }).pode).toBe(false)
  })

  test("teses: separa por parágrafo e resume o resultado", () => {
    expect(separarTeses("1. Reajuste pelo ICV.\n\nTese 2: Fim do banco de horas.\n\n  ")).toEqual(["Reajuste pelo ICV.", "Fim do banco de horas."])
    expect(resumoTeses(["aprovada", "aprovada_alterada", "rejeitada", "pendente", "nao_apreciada"])).toEqual({ total: 5, aprovadas: 2, apreciadas: 3, pendentes: 1 })
  })
})

test.describe("congressos — verificação de poderes e mesa diretora (Fase 9)", () => {
  const ana = { situacao: "confirmado", credenciado: true, papelId: "delegado" }
  const base = { quemJulga: "comissao" as const, prazo: null, parecerLidoEm: null, agora: new Date("2027-06-10T12:00:00Z"), motivo: "Não é da base que a inscreveu." }

  test("caso que libera o credenciamento fora do prazo", () => {
    const k = (pedido: string, situacao: string, plenaria: string | null) => [{ numero: 4, pedido, situacao, plenaria }] as Parameters<typeof casoQueLibera>[0]
    expect(casoQueLibera(k("credenciar", "deferido", null))).toBe(4)
    expect(casoQueLibera(k("credenciar", "deferido", "reformada"))).toBeNull()
    expect(casoQueLibera(k("confirmar", "indeferido", "reformada"))).toBe(4)
    expect(casoQueLibera(k("confirmar", "indeferido", "mantida"))).toBeNull()
    expect(casoQueLibera(k("descredenciar", "deferido", "reformada"))).toBe(4)
    expect(casoQueLibera(k("descredenciar", "deferido", null))).toBeNull()
  })

  test("pedido padrão pelo tipo e pela situação", () => {
    expect(pedidoPadrao("impugnacao", ana)).toBe("descredenciar")
    expect(pedidoPadrao("recurso", { ...ana, situacao: "lista_espera", credenciado: false })).toBe("confirmar")
    expect(pedidoPadrao("excecao", { ...ana, credenciado: false })).toBe("credenciar")
  })

  test("abrir caso: regra, prazo, motivo e pedido coerente", () => {
    expect(podeAbrirCaso({ ...base, tipo: "impugnacao", pedido: "descredenciar", pessoa: ana })).toBeNull()
    expect(podeAbrirCaso({ ...base, quemJulga: "nao_ha", tipo: "impugnacao", pedido: "descredenciar", pessoa: ana })).toMatch(/não prevê/)
    expect(podeAbrirCaso({ ...base, prazo: "2027-06-10T11:00:00Z", tipo: "impugnacao", pedido: "descredenciar", pessoa: ana })).toMatch(/prazo/)
    expect(podeAbrirCaso({ ...base, parecerLidoEm: "2027-06-10T09:00:00Z", tipo: "impugnacao", pedido: "descredenciar", pessoa: ana })).toMatch(/parecer/)
    // Com prazo definido, a leitura do parecer não encerra antes da hora.
    expect(podeAbrirCaso({ ...base, prazo: "2027-06-10T18:00:00Z", parecerLidoEm: "2027-06-10T09:00:00Z", tipo: "impugnacao", pedido: "descredenciar", pessoa: ana })).toBeNull()
    expect(podeAbrirCaso({ ...base, motivo: "curto", tipo: "impugnacao", pedido: "descredenciar", pessoa: ana })).toMatch(/motivo/)
    expect(podeAbrirCaso({ ...base, tipo: "impugnacao", pedido: "confirmar", pessoa: ana })).toMatch(/não admite/)
    expect(podeAbrirCaso({ ...base, tipo: "recurso", pedido: "confirmar", pessoa: ana })).toMatch(/já está confirmada/)
    expect(podeAbrirCaso({ ...base, tipo: "recurso", pedido: "trocar_papel", pessoa: ana })).toMatch(/papel pedido/)
    expect(podeAbrirCaso({ ...base, tipo: "recurso", pedido: "trocar_papel", papelPedidoId: "delegado", pessoa: ana })).toMatch(/já tem/)
  })

  test("deferir: efeito guarda o antes e a plenária reverte só o que mudou", () => {
    const e = efeitoDoDeferimento("descredenciar", ana, null)!
    expect(e.mudanca).toEqual({ situacao: "recusado", credenciado: false })
    expect(reverterEfeito(e)).toEqual({ situacao: "confirmado" })
    const t = efeitoDoDeferimento("trocar_papel", ana, { id: "observador", nome: "Observador" })!
    expect(t.descricao).toMatch(/Observador/)
    expect(reverterEfeito(t)).toEqual({ papelId: "delegado" })
    expect(efeitoDoDeferimento("confirmar", { ...ana, situacao: "lista_espera" }, null)?.mudanca).toEqual({ situacao: "confirmado" })
    expect(efeitoDoDeferimento("outro", ana, null)).toBeNull()
  })

  test("impugnação aberta suspende o voto só quando a regra manda", () => {
    const casos = [
      { participanteId: "a", tipo: "impugnacao" as const, situacao: "aberto" as const, numero: 1 },
      { participanteId: "b", tipo: "impugnacao" as const, situacao: "indeferido" as const, numero: 2 },
      { participanteId: "c", tipo: "recurso" as const, situacao: "aberto" as const, numero: 3 },
    ]
    expect(votoSuspenso(casos, "mantem").size).toBe(0)
    const m = votoSuspenso(casos, "suspende")
    expect([...m.keys()]).toEqual(["a"])
    expect(m.get("a")).toMatch(/caso 1/)
  })

  test("recurso à plenária", () => {
    expect(cabeRecursoPlenaria(true, { situacao: "deferido", plenaria: null })).toBe(true)
    expect(cabeRecursoPlenaria(true, { situacao: "aberto", plenaria: null })).toBe(false)
    expect(cabeRecursoPlenaria(false, { situacao: "indeferido", plenaria: null })).toBe(false)
    expect(cabeRecursoPlenaria(true, { situacao: "deferido", plenaria: "mantida" })).toBe(false)
    expect(resultadoDoRecurso(40, 12)).toBe("mantida")
    expect(resultadoDoRecurso(10, 30)).toBe("reformada")
    expect(resultadoDoRecurso(5, 5)).toBeNull()
  })

  test("mesa: funções, conferência e decisão", () => {
    expect(cargosDaMesa("Coordenação, Secretaria; secretaria\nRelatoria")).toEqual(["Coordenação", "Secretaria", "Relatoria"])
    const membros = [
      { id: "1", participanteId: "p1", nome: "Ana", cargo: "Coordenação", saiuEm: null },
      { id: "2", participanteId: "p1", nome: "Ana", cargo: "Secretaria", saiuEm: null },
      { id: "3", participanteId: "p2", nome: "Bruno", cargo: "Relatoria", saiuEm: "2027-06-10T10:00:00Z" },
    ]
    const avisos = conferirMesa(membros, ["Coordenação", "Secretaria", "Relatoria"])
    expect(avisos[0]).toMatch(/Relatoria/)
    expect(avisos[1]).toMatch(/Ana/)
    expect(decidirMesa("indicada", { aclamada: false, favor: null, contra: null })).toEqual({ situacao: "instalada", forma: "indicada" })
    expect(decidirMesa("referendada", { aclamada: true, favor: null, contra: null }).forma).toBe("aclamada")
    expect(decidirMesa("referendada", { aclamada: false, favor: null, contra: null }).erro).toMatch(/contagem/)
    expect(decidirMesa("eleita", { aclamada: false, favor: 30, contra: 10 })).toEqual({ situacao: "instalada", forma: "eleita" })
    expect(decidirMesa("referendada", { aclamada: false, favor: 10, contra: 30 }).situacao).toBe("rejeitada")
    expect(decidirMesa("referendada", { aclamada: false, favor: 10, contra: 10 }).erro).toMatch(/Empate/)
  })

  test("mesa da sessão: a própria, senão a do congresso", () => {
    const mesas = [
      { id: "geral", sessaoId: null, situacao: "instalada" as const },
      { id: "s2", sessaoId: "s2", situacao: "instalada" as const },
      { id: "s3", sessaoId: "s3", situacao: "proposta" as const },
    ]
    expect(mesaDaSessao(mesas, "s2")?.id).toBe("s2")
    expect(mesaDaSessao(mesas, "s3")?.id).toBe("geral")
    expect(mesaDaSessao(mesas, null)?.id).toBe("geral")
  })
})

test.describe("congressos — preparação (Fase 10)", () => {
  test("estado do regimento: proposta, aprovado e alteração em apreciação", () => {
    expect(estadoDoRegimento([]).fase).toBe("sem_texto")
    const v1 = { id: "1", numero: 1, tipo: "proposta" as const }
    const v2 = { id: "2", numero: 2, tipo: "aprovada" as const }
    const v3 = { id: "3", numero: 3, tipo: "proposta" as const }
    expect(estadoDoRegimento([v1])).toMatchObject({ fase: "proposta", vigente: null, emApreciacao: v1 })
    expect(estadoDoRegimento([v2, v1])).toMatchObject({ fase: "aprovado", vigente: v2, emApreciacao: null })
    expect(estadoDoRegimento([v1, v2, v3])).toMatchObject({ fase: "alteracao_proposta", vigente: v2, emApreciacao: v3 })
  })

  test("maioria: simples para aprovar, a configurada para alterar", () => {
    const c = normalizarConfig({ valores: { "regimento.maioria_alteracao": "dois_tercos" } })
    expect(maioriaDoRegimento(c, false)).toBe("simples")
    expect(maioriaDoRegimento(c, true)).toBe("dois_tercos")
    expect(bloqueioDaAprovacao({ temProposta: true, textoVazio: false, destaquesPendentes: 2 })).toMatch(/2 destaque/)
    expect(bloqueioDaAprovacao({ temProposta: true, textoVazio: false, destaquesPendentes: 0 })).toBeNull()
  })

  test("comparação de textos linha a linha", () => {
    const antes = ["Art. 1 Abertura", "Art. 2 Quórum de 50%", "Art. 3 Moções"].join("\n")
    const depois = ["Art. 1 Abertura", "Art. 2 Quórum de 30%", "Art. 3 Moções", "Art. 4 Casos omissos"].join("\n")
    const d = compararTextos(antes, depois)
    expect(resumoDiff(d)).toEqual({ removidas: 1, incluidas: 2, iguais: 2 })
    expect(d.find((x) => x.tipo === "removida")?.texto).toBe("Art. 2 Quórum de 50%")
  })

  test("ajustes diferentes entre versões da configuração", () => {
    const a = normalizarConfig({ valores: { "mocoes.minimo_numero": 20 } })
    const b = normalizarConfig({ valores: { "mocoes.minimo_numero": 30 } })
    expect(ajustesDiferentes(a, b)).toEqual(["mocoes.minimo_numero"])
    expect(ajustesDiferentes(a, a)).toEqual([])
  })

  test("datas: dia em São Paulo e deslocamento mantendo a hora", () => {
    expect(diaDe("2027-06-10T02:00:00.000Z")).toBe("2027-06-09")
    expect(diaDe("2027-06-10")).toBe("2027-06-10")
    expect(deslocarDataHora("2027-06-10T08:00", 30)).toBe("2027-07-10T08:00")
    expect(deslocarDataHora("2025-05-01T08:00:00.000Z", 365)).toBe("2026-05-01T08:00:00.000Z")
    expect(deslocamentoEntreEdicoes("2025-06-12", "2027-06-10")).toBe(728)
    expect(deslocamentoEntreEdicoes(null, "2027-06-10")).toBeNull()
  })

  test("cópia da edição anterior desloca as datas com a abertura", () => {
    const anterior = normalizarConfig({ valores: { "inscricao.abre": "2025-05-01T11:00:00.000Z" } })
    expect(valor(configCopiada(anterior, 7), "inscricao.abre")).toBe("2025-05-08T11:00:00.000Z")
    expect(valor(configCopiada(anterior), "inscricao.abre")).toBeNull()
  })

  test("marcos nascem das datas da configuração e do evento", () => {
    const c = normalizarConfig({ valores: { "inscricao.abre": "2027-04-01T12:00:00.000Z", "inscricao.fecha": "2027-05-01T12:00:00.000Z" } })
    const m = marcosDoCongresso(c, { inicio: "2027-06-10T12:00:00.000Z", termino: "2027-06-12T20:00:00.000Z" })
    expect(m.map((x) => x.chave)).toEqual(["inscricao.abre", "inscricao.fecha", "evento.inicio", "evento.termino"])
    expect(m[2]).toMatchObject({ titulo: "Abertura do congresso", data: "2027-06-10" })
  })

  test("sincronizar marcos: cria, atualiza e só remove o que não foi cumprido", () => {
    const r = sincronizarMarcos(
      [
        { chave: "inscricao.abre", titulo: "Inscrições abrem", data: "2027-04-02" },
        { chave: "evento.inicio", titulo: "Abertura do congresso", data: "2027-06-10" },
      ],
      [
        { chave: "inscricao.abre", marcoId: "m1", titulo: "Inscrições abrem", data: "2027-04-01", concluido: false },
        { chave: "mocoes.prazo", marcoId: "m2", titulo: "Prazo de entrega", data: "2027-06-11", concluido: false },
        { chave: "inscricao.fecha", marcoId: "m3", titulo: "Inscrições fecham", data: "2027-05-01", concluido: true },
      ]
    )
    expect(r.criar.map((x) => x.chave)).toEqual(["evento.inicio"])
    expect(r.atualizar).toEqual([{ marcoId: "m1", titulo: "Inscrições abrem", data: "2027-04-02" }])
    expect(r.remover).toEqual(["m2"])
  })

  test("tarefas padrão pelo que o congresso usa, com prazo pela abertura", () => {
    const sem = tarefasPadrao(normalizarConfig({ valores: {} }), "2027-06-10T12:00:00.000Z")
    const com = tarefasPadrao(normalizarConfig({ valores: { "eleicao.ha": true, "programa.creche": true } }), "2027-06-10T12:00:00.000Z")
    expect(com.length).toBeGreaterThan(sem.length)
    expect(com.some((t) => /chapas/.test(t.titulo))).toBe(true)
    expect(sem.some((t) => /chapas/.test(t.titulo))).toBe(false)
    expect(sem.find((t) => /crachás/.test(t.titulo))?.prazo).toBe("2027-06-07")
    expect(tarefasPadrao(normalizarConfig({ valores: {} }), null).every((t) => t.prazo === null)).toBe(true)
  })

  test("tarefas copiadas andam com a abertura", () => {
    const t = tarefasCopiadas([{ titulo: "Reservar hotel", prazo: "2025-05-12", prioridade: null }, { titulo: " ", prazo: null, prioridade: null }], "2025-06-12", "2027-06-10")
    expect(t).toEqual([{ titulo: "Reservar hotel", prazo: "2027-05-10", prioridade: "media" }])
    expect(tarefasCopiadas([{ titulo: "X", prazo: "2025-05-12", prioridade: "alta" }], null, "2027-06-10")[0].prazo).toBeNull()
  })

  test("situação do cronograma", () => {
    const s = situacaoDoCronograma(
      [
        { prazo: "2027-01-01", concluida: false },
        { prazo: "2027-01-05", concluida: false },
        { prazo: "2027-01-03", concluida: true },
        { prazo: null, concluida: false },
      ],
      "2027-01-02"
    )
    expect(s).toEqual({ total: 4, concluidas: 1, atrasadas: 1, proximos7: 1, semPrazo: 1 })
  })
})

// ── Fase 11: pesquisa de avaliação e memória entre edições ──

test.describe("congressos — pesquisa de avaliação (Fase 11)", () => {
  const perguntas: Pergunta[] = [
    { id: "g", ordem: 1, texto: "Como você avalia o congresso no geral?", tipo: "nota", opcoes: [], obrigatoria: true },
    { id: "e", ordem: 2, texto: "Como ficou sabendo?", tipo: "escolha", opcoes: ["Base", "Site"], obrigatoria: false },
    { id: "s", ordem: 3, texto: "Participaria de novo?", tipo: "sim_nao", opcoes: [], obrigatoria: false },
    { id: "t", ordem: 4, texto: "O que melhorar?", tipo: "texto", opcoes: [], obrigatoria: false },
  ]

  test("situação: sem pesquisa, sem perguntas, antes e depois do encerramento", () => {
    const agora = new Date("2026-12-10T12:00:00Z")
    expect(situacaoDaPesquisa({ modo: "nao", dias: 15, encerradoEm: null, perguntas: 3, agora }).aberta).toBe(false)
    expect(situacaoDaPesquisa({ modo: "ao_encerrar", dias: 15, encerradoEm: "2026-12-01T00:00:00Z", perguntas: 0, agora }).aberta).toBe(false)
    expect(situacaoDaPesquisa({ modo: "ao_encerrar", dias: 15, encerradoEm: null, perguntas: 3, agora })).toMatchObject({ aberta: false, motivo: /abre quando/ })
    expect(situacaoDaPesquisa({ modo: "durante", dias: 15, encerradoEm: null, perguntas: 3, agora })).toMatchObject({ aberta: true, fechaEm: null })
    expect(situacaoDaPesquisa({ modo: "ao_encerrar", dias: 15, encerradoEm: "2026-12-01T00:00:00Z", perguntas: 3, agora })).toMatchObject({
      aberta: true,
      fechaEm: "2026-12-16T00:00:00.000Z",
    })
    expect(situacaoDaPesquisa({ modo: "ao_encerrar", dias: 5, encerradoEm: "2026-12-01T00:00:00Z", perguntas: 3, agora })).toMatchObject({ aberta: false, motivo: /fechou/ })
  })

  test("validação: obrigatória, valores fora das opções, texto cortado, perguntas estranhas ignoradas", () => {
    expect(validarRespostas(perguntas, { e: "Base" })).toEqual({ erro: expect.stringMatching(/Responda: "Como você avalia/) })
    expect(validarRespostas(perguntas, { g: "6" })).toEqual({ erro: expect.stringMatching(/inválida/) })
    expect(validarRespostas(perguntas, { g: "4", e: "Rádio" })).toEqual({ erro: expect.stringMatching(/inválida/) })
    const r = validarRespostas(perguntas, { g: 5, s: "Não", t: "  x".padEnd(1500, "y"), intrusa: "1" })
    expect("respostas" in r && r.respostas.g).toBe("5")
    expect("respostas" in r && r.respostas.t.length).toBe(1000)
    expect("respostas" in r && "intrusa" in r.respostas).toBe(false)
    expect(validarRespostas([{ ...perguntas[1] }], {})).toEqual({ erro: "Responda pelo menos uma pergunta." })
  })

  test("resultado: média, contagem por opção, textos em ordem alfabética", () => {
    const r = resultadoDaPesquisa(perguntas, [
      { g: "5", e: "Site", t: "mais tempo nos grupos" },
      { g: "4", s: "Sim" },
      { g: "4", e: "Site", s: "Sim", t: "Almoço atrasou" },
    ])
    expect(r.total).toBe(3)
    expect(r.perguntas[0].media).toBe(4.3)
    expect(r.perguntas[0].contagem.map((c) => c.n)).toEqual([0, 0, 0, 2, 1])
    expect(r.perguntas[1].contagem).toEqual([{ opcao: "Base", n: 0 }, { opcao: "Site", n: 2 }])
    expect(r.perguntas[2].contagem).toEqual([{ opcao: "Sim", n: 2 }, { opcao: "Não", n: 0 }])
    expect(r.perguntas[3].textos).toEqual(["Almoço atrasou", "mais tempo nos grupos"])
    expect(notaGeral(r)).toBe(4.3)
  })

  test("comparação entre edições pelo texto da pergunta, sem acento nem pontuação", () => {
    const atual = resultadoDaPesquisa(perguntas, [{ g: "5" }]).perguntas
    const outra = resultadoDaPesquisa([{ ...perguntas[0], id: "x", texto: "como voce avalia o congresso no geral" }], [{ x: "3" }, { x: "4" }]).perguntas
    expect(comparacaoEntreEdicoes(atual, outra).get("g")).toBe(3.5)
  })

  test("perguntas: conferência, padrão válido e trava depois da primeira resposta", () => {
    expect(conferirPergunta({ texto: " ", tipo: "nota", opcoes: [] })).toMatch(/Escreva/)
    expect(conferirPergunta({ texto: "Qual?", tipo: "escolha", opcoes: ["A"] })).toMatch(/duas opções/)
    expect(conferirPergunta({ texto: "Qual?", tipo: "escolha", opcoes: ["A", "a"] })).toMatch(/repetidas/)
    for (const p of PERGUNTAS_PADRAO) expect(conferirPergunta(p)).toBeNull()
    expect(perguntasTravadas(0)).toBeNull()
    expect(perguntasTravadas(2)).toMatch(/2 resposta/)
  })
})

test.describe("congressos — memória entre edições (Fase 11)", () => {
  const item = (id: string, congressoId: string, quando: string, titulo: string, texto: string): ItemMemoria => ({
    id,
    congressoId,
    congresso: `Congresso ${congressoId}`,
    quando,
    numero: Number(id.replace(/\D/g, "")) || 1,
    titulo,
    texto,
    situacao: "a_encaminhar",
    reservada: false,
  })
  const itens = [
    item("r1", "A", "2023-06-01", "Plano de saúde", "Lutar pela manutenção do plano de saúde autogestão sem aumento de mensalidade para aposentados."),
    item("r2", "B", "2025-06-01", "Saúde", "Manter o plano de saúde em autogestão, sem aumento de mensalidade dos aposentados e pensionistas."),
    item("r3", "B", "2025-06-01", "Teletrabalho", "Regulamentar o teletrabalho com ajuda de custo para internet e energia."),
    item("r4", "C", "2027-06-01", "PLR", "Distribuição linear da PLR entre todos os empregados."),
  ]

  test("termos: sem acento e frase entre aspas", () => {
    expect(termosDaBusca('Saúde "ajuda de custo" x')).toEqual(["ajuda de custo", "saude"])
  })

  test("busca: exige todos os termos, título pesa mais, sem acento", () => {
    const r = buscarNaMemoria(itens, "saude aposentados")
    expect(r.map((a) => a.item.id).sort()).toEqual(["r1", "r2"])
    expect(r.every((a) => a.forma === "texto")).toBe(true)
    expect(buscarNaMemoria(itens, '"ajuda de custo"').map((a) => a.item.id)).toEqual(["r3"])
    expect(buscarNaMemoria(itens, "")).toEqual([])
  })

  test("busca: sem termo exato, cai nas parecidas", () => {
    const r = buscarNaMemoria(itens, "manutenção da autogestão do plano de saúde para aposentada")
    expect(r.length).toBeGreaterThan(0)
    expect(r[0].forma).toBe("parecida")
    expect(["r1", "r2"]).toContain(r[0].item.id)
  })

  test("temas que voltam: só grupos que atravessam edições", () => {
    const t = temasQueVoltam(itens)
    expect(t).toHaveLength(1)
    expect(t[0].edicoes).toBe(2)
    expect(t[0].itens.map((i) => i.id)).toEqual(["r2", "r1"])
  })
})

test.describe("papel como reserva (Fase 12)", () => {
  const agora = new Date("2026-12-04T15:00:00Z")

  test("caminho do anexo: tenant/congresso/tipo, extensão pelo tipo, sufixo limpo", () => {
    expect(caminhoDoAnexo({ tenantId: "t1", congressoId: "c1", tipo: "mocao", mime: "image/jpeg", agora, sufixo: "a1b2c3" })).toBe(`t1/c1/mocao/${agora.getTime()}-a1b2c3.jpg`)
    expect(caminhoDoAnexo({ tenantId: "t1", congressoId: "c1", tipo: "urna", mime: "application/pdf", agora, sufixo: "AB-12" })).toBe(`t1/c1/urna/${agora.getTime()}-ab12.pdf`)
    expect(caminhoDoAnexo({ tenantId: "t1", congressoId: "c1", tipo: "urna", mime: "text/html", agora, sufixo: "x" })).toBeNull()
    expect(caminhoDoAnexo({ tenantId: "t1", congressoId: "c1", tipo: "grupo", mime: "image/png", agora, sufixo: "%%%" })).toBe(`t1/c1/grupo/${agora.getTime()}-x.png`)
  })

  test("folha de outra versão da moção", () => {
    expect(folhaDeOutraVersao(1, 2)).toBe(true)
    expect(folhaDeOutraVersao(2, 2)).toBe(false)
    expect(folhaDeOutraVersao(null, 2)).toBe(false)
  })

  test("entrada da lista: vazia = início da sessão; nem futuro nem mais de 1 dia antes", () => {
    const ini = "2026-12-03T12:00:00.000Z"
    expect(entradaDaLista({ informada: "", inicioSessao: ini, agora })).toEqual({ entrada: ini })
    expect(entradaDaLista({ informada: "2026-12-03T13:30:00Z", inicioSessao: ini, agora })).toEqual({ entrada: "2026-12-03T13:30:00.000Z" })
    expect("erro" in entradaDaLista({ informada: "2026-12-05T10:00:00Z", inicioSessao: ini, agora })).toBe(true)
    expect("erro" in entradaDaLista({ informada: "2026-12-01T10:00:00Z", inicioSessao: ini, agora })).toBe(true)
    expect("erro" in entradaDaLista({ informada: null, inicioSessao: null, agora })).toBe(true)
    expect("erro" in entradaDaLista({ informada: "ontem", inicioSessao: ini, agora })).toBe(true)
  })

  test("resumo do lote conta lançadas, já presentes e recusadas", () => {
    const r = resumoDoLote([{ nome: "A" }, { nome: "B", jaEstava: true }, { nome: "C", erro: "Não credenciada." }, { nome: "D" }])
    expect(r.lancadas).toBe(2)
    expect(r.jaPresentes).toBe(1)
    expect(r.recusadas).toEqual([{ nome: "C", motivo: "Não credenciada." }])
    expect(r.texto).toBe("2 presença(s) lançada(s) · 1 já estava(m) registrada(s) · 1 recusada(s).")
    expect(resumoDoLote([]).texto).toBe("0 presença(s) lançada(s).")
  })

  test("faltas do papel: sessão sem lista, moção sem folha da versão atual, urna apurada sem boletim", () => {
    const f = faltasDoPapel({
      sessoes: [
        { id: "s1", nome: "Abertura", presencasPapel: 3, anexos: 0 },
        { id: "s2", nome: "Plenária", presencasPapel: 3, anexos: 1 },
        { id: "s3", nome: "Grupos", presencasPapel: 0, anexos: 0 },
      ],
      mocoes: [
        { id: "m1", numero: 1, versao: 2, assinaturasPapel: 5, versoesComFolha: [1] },
        { id: "m2", numero: 2, versao: 1, assinaturasPapel: 5, versoesComFolha: [1] },
        { id: "m3", numero: 3, versao: 1, assinaturasPapel: 0, versoesComFolha: [] },
      ],
      urnas: [
        { id: "u1", nome: "Urna 1", apurada: true, anexos: 0 },
        { id: "u2", nome: "Urna 2", apurada: false, anexos: 0 },
        { id: "u3", nome: "Urna 3", apurada: true, anexos: 1 },
      ],
    })
    expect(f.map((x) => `${x.tipo}:${x.alvoId}`)).toEqual(["presenca:s1", "mocao:m1", "urna:u1"])
    expect(f[1].texto).toContain("versão 2")
  })

  test("ordem da lista: por base, Sem base no fim, nomes em ordem e numeração contínua", () => {
    const g = ordemDaLista([
      { nome: "Zélia", base: "Rio" },
      { nome: "Ana", base: null },
      { nome: "Bruno", base: "Bahia" },
      { nome: "Álvaro", base: "Rio" },
      { nome: "Carla", base: "  " },
    ])
    expect(g.map((x) => x.base)).toEqual(["Bahia", "Rio", "Sem base"])
    expect(g[1].linhas.map((l) => `${l.n}-${l.nome}`)).toEqual(["2-Álvaro", "3-Zélia"])
    expect(g[2].linhas.map((l) => l.n)).toEqual([4, 5])
  })
})

test.describe("logística e custos (Fase 13)", () => {
  const periodo = { inicio: "2027-06-10", fim: "2027-06-12" }
  const base: EntradaLogistica = {
    naoPrecisa: false, hospedagem: false, chegada: null, saida: null, quarto: null, dividirCom: null,
    transporte: false, cidadeOrigem: null, modal: null, alimentacao: null, observacoes: null,
  }

  test("validar: sem datas vale o período; saída antes da chegada e datas longe do congresso são recusadas", () => {
    const r = validarLogistica({ ...base, hospedagem: true, quarto: "coletivo", dividirCom: " Ana " }, periodo)
    expect("valor" in r && r.valor).toMatchObject({ chegada: "2027-06-10", saida: "2027-06-12", quarto: "coletivo", dividirCom: "Ana" })
    expect("erro" in validarLogistica({ ...base, hospedagem: true, chegada: "2027-06-12", saida: "2027-06-10" }, periodo)).toBe(true)
    expect("erro" in validarLogistica({ ...base, hospedagem: true, chegada: "2027-06-01", saida: "2027-06-12" }, periodo)).toBe(true)
    expect("erro" in validarLogistica({ ...base, transporte: true }, periodo)).toBe(true)
    expect("erro" in validarLogistica(base, periodo)).toBe(true)
    const n = validarLogistica({ ...base, naoPrecisa: true, hospedagem: true, cidadeOrigem: "X" }, periodo)
    expect("valor" in n && n.valor).toMatchObject({ naoPrecisa: true, hospedagem: false, cidadeOrigem: null })
    // Só passagem também guarda as datas (ida e volta), com o período como padrão.
    const so = validarLogistica({ ...base, transporte: true, cidadeOrigem: "Rio", chegada: "2027-06-09" }, periodo)
    expect("valor" in so && so.valor).toMatchObject({ chegada: "2027-06-09", saida: "2027-06-12" })
    const ind = validarLogistica({ ...base, hospedagem: true, quarto: "individual", dividirCom: "Ana" }, periodo)
    expect("valor" in ind && ind.valor.dividirCom).toBeNull()
  })

  test("situação vem da viagem, nunca de cópia", () => {
    const l = { naoPrecisa: false, hospedagem: true, transporte: false, viagemId: null as string | null }
    expect(situacaoDaLogistica(null, null)).toBe("sem_resposta")
    expect(situacaoDaLogistica({ ...l, naoPrecisa: true }, null)).toBe("nao_precisa")
    expect(situacaoDaLogistica({ ...l, hospedagem: false }, null)).toBe("nao_precisa")
    expect(situacaoDaLogistica(l, null)).toBe("a_encaminhar")
    expect(situacaoDaLogistica({ ...l, viagemId: "v" }, "solicitada")).toBe("encaminhado")
    expect(situacaoDaLogistica({ ...l, viagemId: "v" }, "em_atendimento")).toBe("em_atendimento")
    expect(situacaoDaLogistica({ ...l, viagemId: "v" }, "atendida")).toBe("atendido")
    expect(situacaoDaLogistica({ ...l, viagemId: "v" }, "cancelada")).toBe("devolvido")
    expect(situacaoDaLogistica({ ...l, viagemId: "v" }, null)).toBe("a_encaminhar")
    // Pedido vivo vem antes de "não preciso": a reserva continua até a Viagens cancelar.
    expect(situacaoDaLogistica({ ...l, naoPrecisa: true, viagemId: "v" }, "solicitada")).toBe("encaminhado")
    expect(situacaoDaLogistica({ ...l, naoPrecisa: true, viagemId: "v" }, "cancelada")).toBe("nao_precisa")
    // Reservada para encaminhar e ainda sem viagem: "sendo encaminhado" por 5 minutos, depois volta.
    const agora = Date.parse("2027-01-01T12:00:00Z")
    expect(situacaoDaLogistica({ ...l, encaminhadoEm: "2027-01-01T11:58:00Z" }, null, agora)).toBe("encaminhando")
    expect(situacaoDaLogistica({ ...l, encaminhadoEm: "2027-01-01T11:50:00Z" }, null, agora)).toBe("a_encaminhar")
    expect(podeEncaminhar("encaminhando")).toBe(false)
    expect(podeAlterar("encaminhando")).toBe(false)
    expect(podeEncaminhar("devolvido")).toBe(true)
    expect(podeEncaminhar("encaminhado")).toBe(false)
    expect(podeAlterar("encaminhado")).toBe(true)
    expect(podeAlterar("em_atendimento")).toBe(false)
  })

  test("itens da viagem: ida e volta pelas datas, hospedagem com o quarto, tanto faz vira observação", () => {
    const r = itensDaViagem(
      { ...base, hospedagem: true, chegada: "2027-06-09", saida: "2027-06-12", quarto: "tanto_faz", dividirCom: "Ana", transporte: true, cidadeOrigem: "Campos/RJ", modal: "tanto_faz" },
      { cidade: "Macaé/RJ", ...periodo }
    )
    expect("itens" in r).toBe(true)
    if (!("itens" in r)) return
    expect(r.itens.map((i) => i.tipo)).toEqual(["passagem", "passagem", "hospedagem"])
    const [ida, volta, hosp] = r.itens
    expect(ida).toMatchObject({ origem: "Campos/RJ", destino: "Macaé/RJ", data: "2027-06-09", modal: "aerea" })
    expect(volta).toMatchObject({ origem: "Macaé/RJ", destino: "Campos/RJ", data: "2027-06-12" })
    expect(hosp).toMatchObject({ cidade: "Macaé/RJ", checkin: "2027-06-09", checkout: "2027-06-12", quartoPedido: "coletivo", dividirCom: "Ana" })
    expect(ida.tipo === "passagem" && ida.observacoes).toContain("tanto faz")
    const so = itensDaViagem({ ...base, transporte: true, cidadeOrigem: "Rio", modal: "rodoviaria" }, { cidade: "Macaé/RJ", ...periodo })
    expect("itens" in so && so.itens.map((i) => (i.tipo === "passagem" ? `${i.modal}:${i.data}` : ""))).toEqual(["rodoviaria:2027-06-10", "rodoviaria:2027-06-12"])
    expect("erro" in itensDaViagem(base, { cidade: "X", ...periodo })).toBe(true)
  })

  test("rateio: maiores restos, soma exata, peso zero não paga", () => {
    const r = dividirRateio(100, [{ id: "a", peso: 1 }, { id: "b", peso: 1 }, { id: "c", peso: 1 }])
    expect(Array.isArray(r) && r.map((x) => x.valor)).toEqual([33.34, 33.33, 33.33])
    const r2 = dividirRateio(1000.01, [{ id: "a", peso: 7 }, { id: "b", peso: 0 }, { id: "c", peso: 3 }, { id: "d", peso: 11 }])
    expect(Array.isArray(r2)).toBe(true)
    if (!Array.isArray(r2)) return
    expect(Math.round(r2.reduce((s, x) => s + x.valor, 0) * 100)).toBe(100001)
    expect(r2.find((x) => x.id === "b")?.valor).toBe(0)
    expect("erro" in (dividirRateio(10, [{ id: "a", peso: 0 }]) as object)).toBe(true)
    for (let i = 0; i < 50; i++) {
      const total = Math.round(Math.random() * 1e7) / 100
      const partes = Array.from({ length: 1 + (i % 9) }, (_, k) => ({ id: String(k), peso: Math.floor(Math.random() * 40) + (k === 0 ? 1 : 0) }))
      const d = dividirRateio(total, partes)
      if (!Array.isArray(d)) throw new Error("erro inesperado")
      expect(Math.round(d.reduce((s, x) => s + x.valor, 0) * 100)).toBe(Math.round(total * 100))
    }
  })

  test("pesos do rateio pela base", () => {
    const e = [{ id: "a", inscritos: 5, credenciados: 3 }, { id: "b", inscritos: 0, credenciados: 0 }, { id: "c", inscritos: 2, credenciados: 2 }]
    expect(pesosDoRateio("inscritos", e).map((x) => x.peso)).toEqual([5, 0, 2])
    expect(pesosDoRateio("credenciados", e).map((x) => x.peso)).toEqual([3, 0, 2])
    expect(pesosDoRateio("partes_iguais", e).map((x) => x.peso)).toEqual([1, 0, 1])
  })

  test("orçamento: previsto por categoria, realizado só onde dá para atribuir, total a ratear", () => {
    const linhas = [
      { categoria: "hospedagem" as const, previsto: 1000, ratear: true },
      { categoria: "hospedagem" as const, previsto: 500.5, ratear: true },
      { categoria: "local" as const, previsto: 2000, ratear: false },
    ]
    const r = resumoDoOrcamento(linhas, { hospedagem: 800, transporte: 300, outros: 50 })
    expect(r).toEqual([
      { categoria: "hospedagem", previsto: 1500.5, realizado: 800 },
      { categoria: "transporte", previsto: 0, realizado: 300 },
      { categoria: "local", previsto: 2000, realizado: null },
      { categoria: "outros", previsto: 0, realizado: 50 },
    ])
    expect(totalARatear(linhas)).toBe(1500.5)
    expect(resumoDoOrcamento(linhas, null).map((x) => x.realizado)).toEqual([null, null])
  })
})

test.describe("congressos — ensaio geral (Fase 14)", () => {
  const estrutura = {
    unidades: [
      { id: "u1", limite: 3 },
      { id: "u2", limite: null },
    ],
    papeis: [
      { id: "pd", categoria: "delegado" as const },
      { id: "ps", categoria: "suplente" as const },
      { id: "pn", categoria: "nato" as const },
      { id: "po", categoria: "observador" as const },
    ],
    grupos: [{ id: "g1" }, { id: "g2" }],
  }

  test("gera sempre as mesmas pessoas para a mesma semente, e outras para outra", () => {
    const a = gerarFicticios("semente-a", 40, estrutura) as Ficticio[]
    const b = gerarFicticios("semente-a", 40, estrutura) as Ficticio[]
    const c = gerarFicticios("semente-b", 40, estrutura) as Ficticio[]
    expect(a).toEqual(b)
    expect(a.map((x) => x.nome)).not.toEqual(c.map((x) => x.nome))
  })

  test("distribui papéis, bases e grupos como numa delegação; quem passa do limite vai para a espera", () => {
    const r = gerarFicticios("s", 40, estrutura) as Ficticio[]
    expect(r).toHaveLength(40)
    const de = (p: string) => r.filter((x) => x.papelId === p)
    expect(de("pn")).toHaveLength(4)
    expect(de("ps")).toHaveLength(4)
    // 28 delegados em rodízio: 14 para u1 (limite 3); 4 vão para a espera (10% de 40) e 7 viram observadores.
    expect(de("po")).toHaveLength(4 + 7)
    expect(de("pd")).toHaveLength(28 - 7)
    expect(de("po").every((x) => x.unidadeId === null)).toBe(true)
    const u1 = de("pd").filter((x) => x.unidadeId === "u1")
    expect(u1.filter((x) => x.situacao === "confirmado")).toHaveLength(3)
    expect(u1.filter((x) => x.situacao === "lista_espera")).toHaveLength(4)
    expect(r.filter((x) => x.situacao === "lista_espera")).toHaveLength(4)
    expect(de("pd").filter((x) => x.unidadeId === "u2").every((x) => x.situacao === "confirmado")).toBe(true)
    expect(new Set(de("pd").map((x) => x.grupoId))).toEqual(new Set(["g1", "g2"]))
    expect(r.every((x) => x.nome.endsWith("(ensaio)"))).toBe(true)
    expect(new Set(r.map((x) => x.nome)).size).toBe(40)
  })

  test("sem observador, quem sobra das vagas vira delegado sem base", () => {
    const r = gerarFicticios("s", 20, { unidades: [{ id: "u1", limite: 2 }], papeis: [{ id: "pd", categoria: "delegado" }], grupos: [] }) as Ficticio[]
    expect(r).toHaveLength(20)
    expect(r.filter((x) => x.unidadeId === "u1" && x.situacao === "confirmado")).toHaveLength(2)
    expect(r.filter((x) => x.situacao === "lista_espera")).toHaveLength(2)
    expect(r.filter((x) => x.unidadeId === null && x.situacao === "confirmado")).toHaveLength(16)
  })

  test("sem os papéis opcionais, todos são delegados; sem papel nenhum ou fora dos limites, recusa", () => {
    const so = gerarFicticios("s", 10, { unidades: [], papeis: [{ id: "pd", categoria: "delegado" }], grupos: [] }) as Ficticio[]
    expect(so.every((x) => x.papelId === "pd" && x.situacao === "confirmado" && x.unidadeId === null && x.grupoId === null)).toBe(true)
    expect(gerarFicticios("s", 10, { unidades: [], papeis: [], grupos: [] })).toHaveProperty("erro")
    expect(gerarFicticios("s", 5, estrutura)).toHaveProperty("erro")
    expect(gerarFicticios("s", 301, estrutura)).toHaveProperty("erro")
    expect(gerarFicticios("s", 300, estrutura) as Ficticio[]).toHaveLength(300)
  })

  test("progresso do roteiro, dia do ensaio, nome com o carimbo e recusa do que sai do módulo", () => {
    const p = progressoDoEnsaio({ credenciar: 12, substituir: 0, mocao: 5, fala: 2 })
    expect(p.total).toBe(EXERCICIOS.length)
    expect(p.concluidos).toBe(2)
    expect(p.itens.find((i) => i.chave === "fala")).toMatchObject({ feitos: 2, concluido: false })

    expect(periodoDoEnsaio("2026-12-10")).toEqual({ inicio: "2026-12-10T09:00:00-03:00", termino: "2026-12-10T18:00:00-03:00" })
    expect(periodoDoEnsaio("2026-12-31", 2)).toEqual({ inicio: "2026-12-31T09:00:00-03:00", termino: "2027-01-01T18:00:00-03:00" })
    expect(periodoDoEnsaio("10/12/2026")).toHaveProperty("erro")

    expect(nomeDoEnsaio("Congresso X")).toBe("Ensaio — Congresso X")
    expect(nomeDoEnsaio("Ensaio — Congresso X")).toBe("Ensaio — Congresso X")
    expect(recusaNoEnsaio({ ensaio: false }, "o ofício")).toBeNull()
    expect(recusaNoEnsaio({ ensaio: true }, "o ofício")).toContain("só treino")
  })
})

test.describe("Congressos — Fase 8B: revisão (voto zero, paridade por segmento, delegação)", () => {
  const regras = (x: Partial<RegrasEleicaoB>): RegrasEleicaoB => ({
    candidatura: "individual",
    porSegmento: false,
    vagasSegmento: {},
    vagas: 3,
    suplentes: 0,
    apuracao: "majoritaria",
    barreira: 0,
    paridade: 0,
    ...x,
  })
  const cand = (id: string, votos: number, genero = "M", inscritaEm = "2027-06-10T10:00:00Z", unidadeId: string | null = null): ChapaApuracao => ({
    id,
    votos,
    inscritaEm,
    membros: [{ participanteId: `${id}-1`, condicao: "titular", ordem: 1, genero, unidadeId }],
  })

  test("individual: quem tem 0 voto não se elege; a vaga fica sem preencher", () => {
    const r = apurar(regras({ vagas: 3 }), [cand("a", 5), cand("b", 0, "M", "2027-06-01T10:00:00Z"), cand("c", 2)])
    expect([...r.eleitos.keys()].sort()).toEqual(["a-1", "c-1"])
    expect(r.vagas.get("b")).toEqual({ titulares: 0, suplentes: 0 })
    expect(r.avisos.some((a) => a.includes("1 vaga(s) ficam sem preencher"))).toBe(true)
  })

  test("individual: 0 voto também não vira suplente, nem pela paridade", () => {
    const r = apurar(regras({ vagas: 2, suplentes: 2, paridade: 50 }), [cand("h1", 9, "M"), cand("h2", 7, "M"), cand("m1", 0, "F"), cand("h3", 1, "M")])
    expect(r.eleitos.get("h1-1")).toBe("titular")
    expect(r.eleitos.get("h2-1")).toBe("titular")
    expect(r.eleitos.get("h3-1")).toBe("suplente")
    expect(r.eleitos.has("m1-1")).toBe(false)
  })

  test("por segmento: o mesmo vale em cada segmento", () => {
    const r = apurar(regras({ porSegmento: true, vagasSegmento: { s1: 2 } }), [cand("x", 4, "F", undefined, "s1"), cand("y", 0, "F", undefined, "s1")])
    expect([...r.eleitos.keys()]).toEqual(["x-1"])
    expect(r.avisos.some((a) => a.startsWith("s1: Só 1 candidatura(s)"))).toBe(true)
  })

  test("chapa com 0 voto segue sem vaga (coerente com a individual)", () => {
    const chapa = (id: string, votos: number): ChapaApuracao => ({
      id,
      votos,
      inscritaEm: "2027-06-10T10:00:00Z",
      membros: [1, 2].map((o) => ({ participanteId: `${id}-${o}`, condicao: "titular" as const, ordem: o, genero: "M", unidadeId: null })),
    })
    const r = apurar(regras({ candidatura: "chapa", apuracao: "proporcional", vagas: 2 }), [chapa("A", 10), chapa("B", 0)])
    expect(r.vagas.get("B")?.titulares ?? 0).toBe(0)
  })

  test("texto da paridade: sobre o total ou dentro de cada segmento", () => {
    expect(descreverParidade({ porSegmento: false, vagasSegmento: {}, vagas: 5, paridade: 50 })).toBe("mínimo de 2 de cada gênero (50%)")
    const nome = (id: string) => ({ s1: "Usuários", s2: "Trabalhadores" })[id] ?? id
    expect(descreverParidade({ porSegmento: true, vagasSegmento: { s1: 4, s2: 1 }, vagas: 5, paridade: 50 }, nome)).toBe(
      "paridade de 50% dentro de cada segmento (mínimo de cada gênero: Usuários 2, Trabalhadores 0)"
    )
    expect(descreverParidade({ porSegmento: true, vagasSegmento: { s1: 4 }, vagas: 4, paridade: 0 })).toBeNull()
  })

  test("delegação do modo participa: inscrito ou confirmado", () => {
    expect(naDelegacao("inscrito")).toBe(true)
    expect(naDelegacao("confirmado")).toBe(true)
    for (const s of ["lista_espera", "cancelado", "recusado", null, undefined]) expect(naDelegacao(s)).toBe(false)
  })
})

// ── Revisão de documentação 04/12: papel, pesquisa comparada ───────────────
import { assinaListaEmPapel, faltasDoPapel as faltasDoPapelRev } from "@/lib/congressos/papel"
import { edicoesAnteriores, resultadoPodeAparecer } from "@/lib/congressos/pesquisa"

test.describe("congressos — revisão 04/12 (papel e pesquisa comparada)", () => {
  test("lista em papel da sessão: só quem pode assinar presencialmente", () => {
    const p = (o: Partial<{ credenciadoEm: string | null; situacao: string; modalidade: string | null }>) => ({ credenciadoEm: "2027-01-01T10:00:00Z", situacao: "confirmado", modalidade: "presencial", ...o })
    expect(assinaListaEmPapel(p({}))).toBe(true)
    expect(assinaListaEmPapel(p({ modalidade: "distancia" }))).toBe(false)
    expect(assinaListaEmPapel(p({ credenciadoEm: null }))).toBe(false)
    expect(assinaListaEmPapel(p({ situacao: "lista_espera" }))).toBe(false)
  })

  test("boletim de urna só é cobrado em eleição que vota em urna", () => {
    const urna = (id: string, porUrna?: boolean) => ({ id, nome: id, apurada: true, anexos: 0, porUrna })
    const f = faltasDoPapelRev({ sessoes: [], mocoes: [], urnas: [urna("u1"), urna("u2", true), urna("u3", false)] })
    expect(f.map((x) => x.alvoId)).toEqual(["u1", "u2"])
  })

  test("resultado da pesquisa (atual ou comparada): só fechada e com o mínimo de respostas", () => {
    expect(resultadoPodeAparecer(3, { aberta: false })).toBe(true)
    expect(resultadoPodeAparecer(10, { aberta: true })).toBe(false)
    expect(resultadoPodeAparecer(2, { aberta: false })).toBe(false)
  })

  test("edição comparada: a anterior mais próxima pela data do congresso, não pelo cadastro", () => {
    const ed = (id: string, inicio: string | null, createdAt: string, edicao: number | null = null) => ({ id, inicio, createdAt, edicao })
    const atual = ed("atual", "2027-06-10T09:00:00Z", "2027-01-01T00:00:00Z", 12)
    // "velha" foi cadastrada depois (migração), mas aconteceu antes de "anterior".
    const velha = ed("velha", "2023-06-10T09:00:00Z", "2027-02-01T00:00:00Z", 10)
    const anterior = ed("anterior", "2025-06-10T09:00:00Z", "2025-01-01T00:00:00Z", 11)
    const futura = ed("futura", "2029-06-10T09:00:00Z", "2027-03-01T00:00:00Z", 13)
    expect(edicoesAnteriores(atual, [velha, futura, anterior, atual]).map((x) => x.id)).toEqual(["anterior", "velha"])
    // Sem data do congresso: o cadastro; mesmo dia: o número da edição.
    const semData = ed("semData", null, "2026-01-01T00:00:00Z")
    expect(edicoesAnteriores(atual, [semData]).map((x) => x.id)).toEqual(["semData"])
    const mesmoDia = ed("mesmoDia", "2027-06-10T15:00:00Z", "2026-01-01T00:00:00Z", 11)
    expect(edicoesAnteriores(atual, [mesmoDia]).map((x) => x.id)).toEqual(["mesmoDia"])
  })
})

test.describe("Congressos — poderes: reforma, desfazer e avisos da mesa (revisão Fase 9)", () => {
  const fora = { situacao: "inscrito", credenciado: false, papelId: "delegado" }
  const confirmadaSemCredencial = { situacao: "confirmado", credenciado: false, papelId: "delegado" }
  const credenciada = { situacao: "confirmado", credenciado: true, papelId: "delegado" }

  test("reverter a liberação derruba a credencial que a mesa deu; sem credencial, nada muda nela", () => {
    const cred = efeitoDoDeferimento("credenciar", confirmadaSemCredencial, null)!
    expect(efeitoLibera(cred)).toBe(true)
    expect(reverterEfeito(cred, { credenciado: true })).toEqual({ credenciado: false })
    expect(reverterEfeito(cred, { credenciado: false })).toEqual({})
    expect(reverterEfeito(cred)).toEqual({})
    const conf = efeitoDoDeferimento("confirmar", fora, null)!
    expect(reverterEfeito(conf, { credenciado: true })).toEqual({ situacao: "inscrito", credenciado: false })
    // Trocar o papel e tirar a credencial não derrubam credencial dada depois.
    const papel = efeitoDoDeferimento("trocar_papel", confirmadaSemCredencial, { id: "obs", nome: "Observador" })!
    expect(efeitoLibera(papel)).toBe(false)
    expect(reverterEfeito(papel, { credenciado: true })).toEqual({ papelId: "delegado" })
    const tira = efeitoDoDeferimento("descredenciar", credenciada, null)!
    expect(reverterEfeito(tira, { credenciado: false })).toEqual({ situacao: "confirmado" })
  })

  test("tirou a credencial só quando a pessoa estava credenciada", () => {
    expect(efeitoTirouCredencial(efeitoDoDeferimento("descredenciar", credenciada, null)!)).toBe(true)
    expect(efeitoTirouCredencial(efeitoDoDeferimento("descredenciar", confirmadaSemCredencial, null)!)).toBe(false)
    expect(efeitoTirouCredencial(efeitoDoDeferimento("credenciar", confirmadaSemCredencial, null)!)).toBe(false)
  })

  test("decisão que tirou a credencial e foi desfeita libera de novo, mesmo com o caso reaberto ou indeferido", () => {
    const aberto = [{ numero: 7, pedido: "descredenciar", situacao: "aberto", plenaria: null }] as Parameters<typeof casoQueLibera>[0]
    expect(casoQueLibera(aberto)).toBeNull()
    expect(casoQueLibera(aberto, [7])).toBe(7)
    const indeferido = [{ numero: 7, pedido: "descredenciar", situacao: "indeferido", plenaria: null }] as Parameters<typeof casoQueLibera>[0]
    expect(casoQueLibera(indeferido, [7])).toBe(7)
    // A decisão de um caso tem precedência sobre a marca do desfazer.
    const comLiberacao = [...aberto, { numero: 9, pedido: "credenciar", situacao: "deferido", plenaria: null }] as Parameters<typeof casoQueLibera>[0]
    expect(casoQueLibera(comLiberacao, [7])).toBe(9)
  })

  test("avisos da mesa seguem a regra de casoQueLibera e mostram todos os casos em análise", () => {
    type C = Parameters<typeof avisosDosCasos>[0]
    const a = avisosDosCasos([
      { numero: 1, tipo: "impugnacao", pedido: "descredenciar", situacao: "aberto", plenaria: null },
      { numero: 2, tipo: "recurso", pedido: "confirmar", situacao: "aberto", plenaria: null },
      { numero: 3, tipo: "recurso", pedido: "credenciar", situacao: "indeferido", plenaria: "reformada" },
    ] as C)
    expect(a).toHaveLength(3)
    expect(a[0]).toMatch(/Impugnação.*caso 1/)
    expect(a[1]).toMatch(/Recurso.*caso 2/)
    expect(a[2]).toMatch(/Liberada.*caso 3/)
    expect(avisosDosCasos([{ numero: 4, tipo: "impugnacao", pedido: "descredenciar", situacao: "deferido", plenaria: "reformada" }] as C)[0]).toMatch(/Liberada.*caso 4/)
    expect(avisosDosCasos([{ numero: 5, tipo: "excecao", pedido: "credenciar", situacao: "deferido", plenaria: "reformada" }] as C)).toEqual([])
    expect(avisosDosCasos([{ numero: 6, tipo: "impugnacao", pedido: "descredenciar", situacao: "indeferido", plenaria: null }] as C, [6])[0]).toMatch(/desfeita.*caso 6/)
  })

  test("quem julga nas mensagens", () => {
    expect(quemJulgaTexto("mesa")).toBe("a mesa")
    expect(quemJulgaTexto("comissao")).toBe("a comissão")
  })
})

// ── Revisão da documentação 04/12: ensaio, rateio e taxa ────────────────────
import { existsSync as existeArquivo, readFileSync as lerArquivo } from "node:fs"
import { join as juntarCaminho } from "node:path"
import { linkDoExercicio, progressoDoEnsaio as progressoRev, EXERCICIOS as EXERCICIOS_REV } from "@/lib/congressos/ensaio"
import { pagamentosAnteriores, ROTULO_PAGAMENTO_RATEIO, situacaoPagamentoRateio } from "@/lib/congressos/logistica"
import { contaNaTaxa, criancaJaInscrita } from "@/lib/congressos/entidades"

test.describe("revisão 04/12: ensaio, rateio e taxa", () => {
  const pastaCongresso = juntarCaminho(process.cwd(), "src", "app", "painel", "representacao", "congressos", "[id]")
  // As abas saem do próprio page.tsx (sem cópia que possa ficar para trás).
  const abasDaPagina = (() => {
    const fonte = lerArquivo(juntarCaminho(pastaCongresso, "page.tsx"), "utf8")
    const m = fonte.match(/const ABAS = \[([^\]]*)\]/)
    return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : []
  })()

  test("todo exercício do roteiro abre uma aba válida ou uma sub-rota que existe", () => {
    expect(abasDaPagina.length).toBeGreaterThan(0)
    for (const e of EXERCICIOS_REV) {
      if (e.rota) expect(existeArquivo(juntarCaminho(pastaCongresso, e.aba, "page.tsx")), `${e.chave} → /[id]/${e.aba}`).toBe(true)
      else expect(abasDaPagina, `${e.chave} → ?aba=${e.aba}`).toContain(e.aba)
    }
  })

  test("linkDoExercicio monta aba ou rota", () => {
    expect(linkDoExercicio("/b", { aba: "credenciamento", rota: true })).toBe("/b/credenciamento")
    expect(linkDoExercicio("/b", { aba: "dia", rota: false })).toBe("/b?aba=dia")
  })

  test("meta de credenciar e presença não passa dos confirmados", () => {
    const meta = (p: ReturnType<typeof progressoRev>, k: string) => p.itens.find((i) => i.chave === k)!
    const pequeno = progressoRev({ credenciar: 4, presenca: 4, mocao: 4 }, 4)
    expect(meta(pequeno, "credenciar").alvo).toBe(4)
    expect(meta(pequeno, "credenciar").concluido).toBe(true)
    expect(meta(pequeno, "presenca").alvo).toBe(4)
    // Os outros exercícios não mudam.
    expect(meta(pequeno, "mocao").alvo).toBe(5)
    expect(meta(pequeno, "mocao").concluido).toBe(false)
    // Com gente de sobra, ou sem a contagem, vale a meta cheia.
    expect(meta(progressoRev({}, 40), "credenciar").alvo).toBe(10)
    expect(meta(progressoRev({}), "credenciar").alvo).toBe(10)
    // Zero confirmados: a meta não vira 0 (não se dá por feito o que não foi feito).
    expect(meta(progressoRev({}, 0), "credenciar").alvo).toBe(1)
  })

  test("situação do pagamento do rateio: a mesma regra na tela e no PDF", () => {
    expect(situacaoPagamentoRateio({ valor: 100, pagoEm: null, pagoValor: null })).toBe("pendente")
    expect(situacaoPagamentoRateio({ valor: 100, pagoEm: "2026-12-01", pagoValor: null })).toBe("pago")
    expect(situacaoPagamentoRateio({ valor: 100, pagoEm: "2026-12-01", pagoValor: 100 })).toBe("pago")
    expect(situacaoPagamentoRateio({ valor: 100, pagoEm: "2026-12-01", pagoValor: 99.99 })).toBe("pago_parte")
    expect(ROTULO_PAGAMENTO_RATEIO.pago_parte).toBe("Pago em parte")
  })

  test("taxa da entidade conta delegado, nato e suplente nos dois modos", () => {
    expect(["delegado", "nato", "suplente"].every(contaNaTaxa)).toBe(true)
    expect(contaNaTaxa("observador")).toBe(false)
    expect(contaNaTaxa(null)).toBe(false)
    expect(contaNaTaxa(undefined)).toBe(false)
  })
})

test.describe("envio à etapa seguinte: bases que faltam no destino", () => {
  const la = [
    { id: "1", nome: "Macaé" },
    { id: "2", nome: "Campos dos Goytacazes" },
  ]
  test("só as que não casam, sem repetir e sem vazio", () => {
    expect(basesQueFaltam(["Macaé", "macae", "Niterói", "niteroi ", null, "", "Niterói"], la)).toEqual(["Niterói"])
  })
  test("casa como a conferência (contido também vale)", () => {
    expect(basesQueFaltam(["Campos", "Rio das Ostras"], la)).toEqual(["Rio das Ostras"])
  })
  test("destino sem bases: todas faltam, na ordem", () => {
    expect(basesQueFaltam(["Macaé", "Campos"], [])).toEqual(["Macaé", "Campos"])
  })
})

test.describe("defeitos menores (10/12)", () => {
  test("creche: a mesma criança não entra duas vezes, nem por outro responsável", () => {
    const lista = [
      { nome: "João  Pedro", nascimento: "2022-03-01", situacao: "inscrita", responsavel: "Ana" },
      { nome: "Lia", nascimento: "2021-01-01", situacao: "cancelada", responsavel: "Ana" },
    ]
    expect(criancaJaInscrita(lista, "joão pedro", "2022-03-01")?.responsavel).toBe("Ana")
    expect(criancaJaInscrita(lista, "Joao Pedro", "2022-03-02")).toBeNull()
    expect(criancaJaInscrita(lista, "Lia", "2021-01-01")).toBeNull()
  })
  test("rateio reaberto: o que foi pago continua no novo fechamento", () => {
    const m = pagamentosAnteriores([
      { unidadeId: "u1", valor: 250, pagoEm: "2026-12-01", pagoValor: null, pagoObs: null },
      { unidadeId: "u2", valor: 750, pagoEm: "2026-12-02", pagoValor: 300, pagoObs: "Pix" },
      { unidadeId: "u3", valor: 100, pagoEm: null, pagoValor: null, pagoObs: null },
    ])
    expect(m.get("u1")).toEqual({ pagoEm: "2026-12-01", pagoValor: 250, pagoObs: "pago antes da reabertura do rateio" })
    expect(m.get("u2")?.pagoObs).toBe("Pix · pago antes da reabertura do rateio")
    expect(m.has("u3")).toBe(false)
    // Reabrir de novo não repete a marca.
    const m2 = pagamentosAnteriores([{ unidadeId: "u2", valor: 700, ...m.get("u2")! }])
    expect(m2.get("u2")?.pagoObs).toBe("Pix · pago antes da reabertura do rateio")
  })
  test("\"Pergunta sobre crianças\" saiu: quem a ligou fica com a creche", () => {
    const bruta = { valores: { "inscricao.pede_criancas": true }, origem: { "inscricao.pede_criancas": "comissao" } }
    const n = normalizarConfig(bruta)
    expect(n.valores["programa.creche"]).toBe(true)
    expect(n.valores).not.toHaveProperty("inscricao.pede_criancas")
    expect(bruta.valores).not.toHaveProperty("programa.creche")
    expect(normalizarConfig({ valores: { "inscricao.pede_criancas": true, "programa.creche": false } }).valores["programa.creche"]).toBe(false)
  })
})
