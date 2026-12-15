import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import {
  instrucoesDaCampanha,
  perguntasGerais,
  textoDaCiencia,
  type CampanhaParaOrientacao,
} from "@/lib/oposicao-orientacoes"

// 15/12/2026 — decisão do dono: na campanha de Oposição SEM vídeo, a instrução
// não manda mais usar "Não quero me opor". O botão só existe na tela do vídeo
// (oposicao-flow.tsx, bloco `etapa === "video"`); sem vídeo, o fluxo começa no
// formulário e o botão não aparece em modo nenhum. Com vídeo, as frases (e o
// hash da ciência dessas campanhas) ficam como estavam.

const BOTAO = "Não quero me opor"
const FRASE_DESISTIR =
  'Se preferir não se opor, use "Não quero me opor". Enquanto o prazo estiver aberto, você pode voltar e registrar a oposição.'
const FRASE_SEM_DESISTIR =
  'Se preferir não se opor, não precisa registrar nada. Enquanto o seu e-mail aguarda a confirmação do sindicato, a opção "Não quero me opor" não aparece por aqui.'
const FRASE_VIDEO_MINIMO =
  "Assista ao vídeo da campanha pelo tempo indicado na tela. O tempo só conta com o vídeo tocando; só então o botão para seguir é liberado."
const FRASE_VIDEO_RECOMENDADO = "Há um vídeo sobre a campanha. Recomendamos assistir antes de decidir."
const RESPOSTA_MUDEI_COM_VIDEO =
  'Enquanto o prazo estiver aberto, fale com Sindicato Teste pelos canais de atendimento. Quem escolheu "Não quero me opor" pode voltar e registrar a oposição até o fim do prazo.'
const RESPOSTA_MUDEI_SEM_VIDEO = "Enquanto o prazo estiver aberto, fale com Sindicato Teste pelos canais de atendimento."
const ENTIDADE = "Sindicato Teste"
const AVISO = "Aviso de privacidade de teste."

const sha256 = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")

/** A mesma campanha, com e sem vídeo — o resto das decisões igual. */
function campanha(video: "nenhum" | "recomendado" | "minimo", resto: Partial<CampanhaParaOrientacao> = {}): CampanhaParaOrientacao {
  return {
    prazo_inicio: "2026-11-23",
    prazo_fim: "2027-01-03",
    modo_formalizacao: "tela",
    regras: { carta_fora_prazo: "recusar", video_minimo: "exigir", assinaturas_aceitas: "confluir_ou_carta", prova_nao_filiado: "matricula" },
    videoMinimo: video === "minimo",
    temVideo: video !== "nenhum",
    temFontes: true,
    temQuestionario: false,
    ...resto,
  }
}

/** Variações de decisões que mexem no meio da lista (carta, fontes, questionário). */
const VARIACOES: Partial<CampanhaParaOrientacao>[] = [
  {},
  { modo_formalizacao: "assinatura", temFontes: false, temQuestionario: true },
  {
    modo_formalizacao: "hibrido",
    regras: { carta_fora_prazo: "aceitar", video_minimo: null, assinaturas_aceitas: "govbr", prova_nao_filiado: null },
    prazo_inicio: null,
    prazo_fim: null,
  },
]

const PERFIS = [
  { rotulo: "filiado", filiado: true, opcoes: undefined },
  { rotulo: "filiado com o e-mail aguardando", filiado: true, opcoes: { emailAguardando: true } },
  { rotulo: "não filiado", filiado: false, opcoes: undefined },
  { rotulo: "não filiado (marca do e-mail ignorada)", filiado: false, opcoes: { emailAguardando: true } },
] as const

test.describe("Oposição sem vídeo: as instruções não citam o \"Não quero me opor\"", () => {
  test("sem vídeo, nenhuma instrução nem pergunta frequente cita o botão, em nenhum perfil", () => {
    for (const [v, resto] of VARIACOES.entries()) {
      const c = campanha("nenhum", resto)
      for (const p of PERFIS) {
        const rotulo = `variação ${v}, ${p.rotulo}`
        const instrucoes = instrucoesDaCampanha(c, p.filiado, p.opcoes)
        expect(instrucoes.join("\n"), rotulo).not.toContain(BOTAO)
        expect(instrucoes, rotulo).not.toContain(FRASE_DESISTIR)
        expect(instrucoes, rotulo).not.toContain(FRASE_SEM_DESISTIR)
        // A última instrução volta a ser a da empresa e do desconto.
        expect(instrucoes.at(-1), rotulo).toMatch(/^As oposições aceitas vão em lista do sindicato para a empresa/)
      }
      const faq = perguntasGerais(c, ENTIDADE)
      expect(JSON.stringify(faq), `variação ${v}`).not.toContain(BOTAO)
      const mudei = faq.find((f) => f.pergunta === "Mudei de ideia. Posso desistir da oposição?")
      expect(mudei?.resposta, `variação ${v}`).toBe(RESPOSTA_MUDEI_SEM_VIDEO)
    }
  })

  test("com vídeo (recomendado ou com tempo mínimo), a última instrução é a de sempre — o hash dessas campanhas não muda", () => {
    for (const video of ["recomendado", "minimo"] as const) {
      for (const [v, resto] of VARIACOES.entries()) {
        const c = campanha(video, resto)
        const rotulo = `${video}, variação ${v}`
        expect(instrucoesDaCampanha(c, true).at(-1), rotulo).toBe(FRASE_DESISTIR)
        expect(instrucoesDaCampanha(c, false).at(-1), rotulo).toBe(FRASE_DESISTIR)
        expect(instrucoesDaCampanha(c, true, { emailAguardando: true }).at(-1), rotulo).toBe(FRASE_SEM_DESISTIR)
        const mudei = perguntasGerais(c, ENTIDADE).find((f) => f.pergunta === "Mudei de ideia. Posso desistir da oposição?")
        expect(mudei?.resposta, rotulo).toBe(RESPOSTA_MUDEI_COM_VIDEO)
      }
    }
  })

  test("sem vídeo, a lista é a de com vídeo menos a frase do vídeo e a do botão; o hash muda só por isso", () => {
    for (const [v, resto] of VARIACOES.entries()) {
      for (const p of PERFIS) {
        const rotulo = `variação ${v}, ${p.rotulo}`
        const com = instrucoesDaCampanha(campanha("recomendado", resto), p.filiado, p.opcoes)
        const sem = instrucoesDaCampanha(campanha("nenhum", resto), p.filiado, p.opcoes)
        const esperado = com.filter((t) => t !== FRASE_VIDEO_RECOMENDADO && t !== FRASE_DESISTIR && t !== FRASE_SEM_DESISTIR)
        expect(sem, rotulo).toEqual(esperado)
        expect(sem.length, rotulo).toBe(com.length - 2)
        expect(sha256(textoDaCiencia(sem, AVISO)), rotulo).not.toBe(sha256(textoDaCiencia(com, AVISO)))
        // O vídeo com tempo mínimo só troca a frase do vídeo.
        const minimo = instrucoesDaCampanha(campanha("minimo", resto), p.filiado, p.opcoes)
        expect(minimo.map((t) => (t === FRASE_VIDEO_MINIMO ? FRASE_VIDEO_RECOMENDADO : t)), rotulo).toEqual(com)
      }
    }
  })

  test("o botão só existe no passo do vídeo — se for para o formulário, a instrução sem vídeo precisa voltar", () => {
    const codigo = readFileSync(join(process.cwd(), "src/app/portal/oposicao/[id]/oposicao-flow.tsx"), "utf8")
    // O fluxo sem vídeo começa no formulário.
    expect(codigo).toContain('useState<"video" | "form">(comVideo ? "video" : "form")')
    const inicioVideo = codigo.indexOf('if (etapa === "video") {')
    const inicioForm = codigo.indexOf("const exigeCarta = exigeDocumentoComRegras(", inicioVideo)
    expect(inicioVideo).toBeGreaterThan(0)
    expect(inicioForm).toBeGreaterThan(inicioVideo)
    const passoVideo = codigo.slice(inicioVideo, inicioForm)
    const passoForm = codigo.slice(inicioForm)
    expect(passoVideo).toContain(BOTAO)
    expect(passoVideo).toContain("action={desistirAction}")
    expect(passoForm, "o formulário ganhou o botão: reveja instrucoesDaCampanha (sem vídeo ela não o cita)").not.toContain(BOTAO)
    expect(passoForm).not.toContain("desistirAction")
  })
})
