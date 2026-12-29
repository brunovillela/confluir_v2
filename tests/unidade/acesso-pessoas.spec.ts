import { expect, test } from "playwright/test"

import {
  CONFIG_ACESSO_PADRAO,
  desejadosDoEvento,
  esperaDaTentativa,
  eventoNaJanela,
  lerConfigAcesso,
  levaFoto,
  planejar,
  type InscricaoAcesso,
  type LinhaAcesso,
} from "@/lib/acesso-pessoas-regras"

const ev = { id: "e1", inicio: "2027-01-20T12:00:00Z", termino: "2027-01-20T18:00:00Z", situacao: "publicado" }
const cfg = { ...CONFIG_ACESSO_PADRAO, grupoId: 2 }
const h = (s: string) => new Date(s).getTime()
const insc = (o: Partial<InscricaoAcesso> = {}): InscricaoAcesso => ({
  id: "i1", eventoId: "e1", nome: "Ana", situacao: "confirmada", rsvpConfirmado: null, anonimizada: false,
  token: "t1", fotoUrl: "f.jpg", fotoCapturadaEm: "2027-01-01T00:00:00Z", consentiuFacial: true, ...o,
})
const linha = (o: Partial<LinhaAcesso> = {}): LinhaAcesso => ({ id: "l1", inscricaoId: "i1", acao: "cadastrar", situacao: "feito", assinatura: "a", ...o })

test.describe("eventos × catracas", () => {
  test("janela: da antecedência ao fim da folga, só evento publicado", () => {
    expect(eventoNaJanela(ev, cfg, h("2027-01-19T11:59:00Z"))).toBe(false)
    expect(eventoNaJanela(ev, cfg, h("2027-01-19T12:00:00Z"))).toBe(true)
    expect(eventoNaJanela(ev, cfg, h("2027-01-20T20:00:00Z"))).toBe(true)
    expect(eventoNaJanela(ev, cfg, h("2027-01-20T20:01:00Z"))).toBe(false)
    expect(eventoNaJanela({ ...ev, situacao: "cancelado" }, cfg, h("2027-01-20T12:00:00Z"))).toBe(false)
  })

  test("entram só confirmados com nome, não anonimizados e sem 'não vou'", () => {
    const agora = h("2027-01-20T10:00:00Z")
    const lista = [insc(), insc({ id: "i2", situacao: "lista_espera" }), insc({ id: "i3", anonimizada: true }), insc({ id: "i4", rsvpConfirmado: false }), insc({ id: "i5", nome: " " }), insc({ id: "i6", eventoId: "e2" })]
    expect(desejadosDoEvento(ev, lista, cfg, "biometrica", agora).map((d) => d.inscricaoId)).toEqual(["i1"])
  })

  test("foto só com modo biométrico, recepção que envia e termo facial aceito", () => {
    expect(levaFoto(insc(), cfg, "biometrica")).toBe(true)
    expect(levaFoto(insc(), cfg, "visual")).toBe(false)
    expect(levaFoto(insc({ consentiuFacial: false }), cfg, "biometrica")).toBe(false)
    expect(levaFoto(insc(), { ...cfg, enviarFoto: false }, "biometrica")).toBe(false)
  })

  test("mudar nome, data, grupo ou foto muda a assinatura; o resto não", () => {
    const agora = h("2027-01-20T10:00:00Z")
    const a = (i = insc(), e = ev, c = cfg) => desejadosDoEvento(e, [i], c, "biometrica", agora)[0].assinatura
    expect(a(insc({ rsvpConfirmado: true }))).toBe(a())
    expect(a(insc({ nome: "Ana Maria" }))).not.toBe(a())
    expect(a(insc({ fotoCapturadaEm: "2027-01-02T00:00:00Z" }))).not.toBe(a())
    expect(a(insc(), { ...ev, termino: "2027-01-20T19:00:00Z" })).not.toBe(a())
    expect(a(insc(), ev, { ...cfg, grupoId: 3 })).not.toBe(a())
  })

  test("planejar: cadastra quem falta, reenvia quem mudou e remove quem saiu", () => {
    const d = { inscricaoId: "i1", eventoId: "e1", assinatura: "a" }
    expect(planejar([d], [])).toEqual({ inserir: [d], recadastrar: [], remover: [] })
    expect(planejar([d], [linha()])).toEqual({ inserir: [], recadastrar: [], remover: [] })
    expect(planejar([d], [linha({ assinatura: "b" })]).recadastrar).toEqual([{ id: "l1", desejado: d }])
    expect(planejar([d], [linha({ acao: "remover", assinatura: null })]).recadastrar).toHaveLength(1)
    expect(planejar([], [linha()]).remover).toEqual(["l1"])
    // Inscrição apagada do banco: a linha ficou para a remoção acontecer.
    expect(planejar([d], [linha(), linha({ id: "l2", inscricaoId: null })]).remover).toEqual(["l2"])
    expect(planejar([], [linha({ acao: "remover" })]).remover).toEqual([])
  })

  test("configuração inválida cai no padrão; espera cresce até uma hora", () => {
    expect(lerConfigAcesso(null)).toEqual(CONFIG_ACESSO_PADRAO)
    expect(lerConfigAcesso({ grupoId: -1, antesMin: 9999, enviarQr: true })).toEqual({ ...CONFIG_ACESSO_PADRAO, enviarQr: true })
    expect([1, 2, 3, 4, 9].map((n) => esperaDaTentativa(n) / 60_000)).toEqual([1, 5, 15, 60, 60])
  })
})
