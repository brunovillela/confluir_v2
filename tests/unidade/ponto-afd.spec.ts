import { expect, test } from "playwright/test"

import { batidasARelegar, diasEntre, juntarBatidas, lerAfd, montarDias, juntarViradas } from "../../src/lib/ponto-afd"

// AFD sintético (dados fictícios) no layout da Portaria 1510.
const razao = "Entidade Teste".padEnd(150, " ")
const cab1510 = `000000000` + `1` + `1` + `12345678000190` + `000000000000` + razao + `00014003750111111` + `01102026` + `30102026` + `29112026` + `1232`
const b = (nsr: number, dma: string, hhmm: string, pis: string) => `${String(nsr).padStart(9, "0")}3${dma}${hhmm}${pis}`
const trailer = (n: number) => `999999999000000000${String(n).padStart(9, "0")}0000000000000000009`

test.describe("ponto: AFD do relógio", () => {
  test("lê o cabeçalho e as batidas do layout 1510; separa a sem PIS", () => {
    const texto = [
      cab1510,
      b(101, "01102026", "0800", "012345678901"),
      b(102, "01102026", "1200", "012345678901"),
      b(0, "01102026", "1730", "000000000000"),
      trailer(3),
    ].join("\r\n")
    const r = lerAfd(texto)
    expect(r).toMatchObject({
      layout: "1510",
      cnpj: "12345678000190",
      razaoSocial: "Entidade Teste",
      rep: "14003750111111",
      periodoInicio: "2026-10-01",
      periodoFim: "2026-10-30",
      geradoEm: "2026-11-29T12:32",
      totalDeclarado: 3,
      erros: [],
    })
    expect(r.batidas).toEqual([
      { nsr: 101, data: "2026-10-01", hora: "08:00", identificador: "12345678901", tipoIdentificador: "pis" },
      { nsr: 102, data: "2026-10-01", hora: "12:00", identificador: "12345678901", tipoIdentificador: "pis" },
    ])
    expect(r.semIdentificador).toEqual([{ data: "2026-10-01", hora: "17:30" }])
  })

  test("layout 671 (CPF e data ISO) e aviso de arquivo incompleto", () => {
    const l671 = `000000201` + `3` + `2026-10-02T07:58:00-0300` + `098765432100` + `ABCD`
    const r = lerAfd([cab1510, l671, trailer(2)].join("\n"))
    expect(r.layout).toBe("671")
    expect(r.batidas[0]).toMatchObject({ data: "2026-10-02", hora: "07:58", identificador: "98765432100", tipoIdentificador: "cpf" })
    expect(r.erros[0]).toMatch(/declara 2 batidas e traz 1/)
    expect(lerAfd("qualquer coisa").erros.length).toBeGreaterThan(0)
  })

  test("REP-P (aplicativo): registro tipo 7 vira batida e conta no trailer do 671", () => {
    const hash = "f".repeat(64)
    const t7 = (nsr: number, iso: string, cpf: string) => `${String(nsr).padStart(9, "0")}7${iso}${cpf}2026-11-03T08:01:12-0300011${hash}`
    const trailer671 = `999999999${"0".repeat(9)}${"0".repeat(9)}${"0".repeat(9)}${"0".repeat(9)}${"0".repeat(9)}${"2".padStart(9, "0")}9`
    const r = lerAfd([cab1510, t7(1, "2026-11-03T08:00:00-0300", "098765432100"), t7(2, "2026-11-03T12:00:00-0300", "098765432100"), trailer671].join("\n"))
    expect(r.layout).toBe("671")
    expect(r.batidas.map((x) => [x.data, x.hora, x.identificador, x.tipoIdentificador])).toEqual([
      ["2026-11-03", "08:00", "98765432100", "cpf"],
      ["2026-11-03", "12:00", "98765432100", "cpf"],
    ])
    expect(r.totalDeclarado).toBe(2)
    expect(r.erros).toEqual([])
  })

  test("junta arquivos sem repetir e monta o mês com férias, feriado e falta", () => {
    const a = [{ identificador: "1", data: "2026-10-01", hora: "08:00" }]
    const c = [
      { identificador: "1", data: "2026-10-01", hora: "08:00" },
      { identificador: "1", data: "2026-10-01", hora: "17:00" },
    ]
    expect(juntarBatidas([a, c])).toHaveLength(2)
    expect(diasEntre("2026-10-30", "2026-11-02")).toEqual(["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"])
    const dias = montarDias(
      new Map([["2026-10-01", ["17:00", "08:00", "08:00"]]]),
      { de: "2026-10-01", ate: "2026-10-12" },
      new Map([["2026-10-05", "Férias"]]),
      new Set(["2026-10-12"])
    )
    expect(dias[0]).toEqual({ data: "2026-10-01", ocorrencia: null, marcacoes: ["08:00", "17:00"] })
    expect(dias.find((d) => d.data === "2026-10-05")?.ocorrencia).toBe("Férias")
    expect(dias.find((d) => d.data === "2026-10-12")?.ocorrencia).toBe("Feriado")
    expect(dias.find((d) => d.data === "2026-10-02")).toEqual({ data: "2026-10-02", ocorrencia: null, marcacoes: [] })
  })
})

test.describe("turno que vira o dia (30/11/2026)", () => {
  test("22:00 → 06:00 fica no dia em que começou", () => {
    const m = juntarViradas(new Map([["2026-11-10", ["22:00"]], ["2026-11-11", ["06:00", "22:00"]], ["2026-11-12", ["06:00"]]]))
    expect(m.get("2026-11-10")).toEqual(["22:00", "06:00"])
    expect(m.get("2026-11-11")).toEqual(["22:00", "06:00"])
    expect(m.get("2026-11-12")).toEqual([])
  })
  test("dia diurno normal não mexe; batida esquecida não é puxada de longe", () => {
    const m = juntarViradas(new Map([["2026-11-10", ["08:00", "12:00", "13:00"]], ["2026-11-11", ["08:00", "12:00", "13:00", "17:00"]]]))
    expect(m.get("2026-11-10")).toEqual(["08:00", "12:00", "13:00"])
    expect(m.get("2026-11-11")).toEqual(["08:00", "12:00", "13:00", "17:00"])
    const longe = juntarViradas(new Map([["2026-11-10", ["08:00"]], ["2026-11-11", ["07:00", "12:00", "13:00"]]]))
    expect(longe.get("2026-11-10")).toEqual(["08:00"])
  })
})

test.describe("período do AFD (04/12/2026)", () => {
  const cab671 =
    `000000000` + `1` + `1` + `12345678000190` + `0`.repeat(14) + razao + `00014003750111111` +
    `2026-12-01` + `2026-12-31` + `2027-01-02T09:15:00-0300` + `003` + `1` + `0`.repeat(14) + `Modelo X`.padEnd(30, " ") + `ABCD`
  const l671 = (nsr: number, iso: string) => `${String(nsr).padStart(9, "0")}3${iso}098765432100ABCD`

  test("layout 671: lê o período e a geração do cabeçalho", () => {
    const r = lerAfd([cab671, l671(1, "2026-12-02T08:00:00-0300")].join("\n"))
    expect(r).toMatchObject({ layout: "671", rep: "14003750111111", periodoInicio: "2026-12-01", periodoFim: "2026-12-31", geradoEm: "2027-01-02T09:15" })
  })

  test("layout 671 com os campos deslocados: o REP e as datas saem pelo padrão", () => {
    const secullum =
      `000000000` + `1` + `1` + `12345678000190` + `0`.repeat(14) + razao.slice(0, 149) + `00005120260067260` +
      `2026-11-01` + `2026-11-30` + `2026-12-01T16:11:00-0300` + `003` + `1` + `0`.repeat(14) + `Modelo X`.padEnd(30, " ") + `ABCD`
    const r = lerAfd([secullum, l671(1, "2026-11-03T08:00:00-0300")].join("\n"))
    expect(r).toMatchObject({ rep: "5120260067260", periodoInicio: "2026-11-01", periodoFim: "2026-11-30", geradoEm: "2026-12-01T16:11", razaoSocial: "Entidade Teste" })
  })

  test("cabeçalho sem as datas: o período vem da primeira e da última batida", () => {
    const r = lerAfd([l671(1, "2026-12-03T08:00:00-0300"), l671(2, "2026-12-01T08:00:00-0300"), l671(3, "2026-12-20T17:00:00-0300")].join("\n"))
    expect(r.periodoInicio).toBe("2026-12-01")
    expect(r.periodoFim).toBe("2026-12-20")
  })
})

test.describe("hora fantasma na virada (04/12/2026)", () => {
  test("batida esquecida no fim do dia não puxa a entrada do dia seguinte", () => {
    const m = juntarViradas(
      new Map([
        ["2026-11-10", ["08:00", "12:00", "19:30"]],
        ["2026-11-11", ["07:00", "12:00", "13:00", "17:00"]],
        ["2026-11-12", ["08:00", "12:00", "13:00", "17:00"]],
      ])
    )
    expect(m.get("2026-11-10")).toEqual(["08:00", "12:00", "19:30"])
    expect(m.get("2026-11-11")).toEqual(["07:00", "12:00", "13:00", "17:00"])
  })

  test("turno da noite com intervalo depois da meia-noite continua juntando", () => {
    const m = juntarViradas(
      new Map([
        ["2026-11-10", ["22:00"]],
        ["2026-11-11", ["02:00", "03:00", "06:00", "22:00"]],
        ["2026-11-12", ["02:00", "03:00", "06:00"]],
      ])
    )
    expect(m.get("2026-11-10")).toEqual(["22:00", "02:00"])
    expect(m.get("2026-11-11")).toEqual(["03:00", "06:00", "22:00", "02:00"])
    expect(m.get("2026-11-12")).toEqual(["03:00", "06:00"])
  })
})

test.describe("religar um PIS (04/12/2026, item 22)", () => {
  const b = (id: string, data: string, funcionario_id: string | null) => ({ id, data, funcionario_id })
  test("mês com remessa finalizada fica com quem estava; sem dono passa sempre", () => {
    const r = batidasARelegar(
      [b("1", "2026-10-05", "ana"), b("2", "2026-11-05", "ana"), b("3", "2026-10-06", null), b("4", "2026-11-06", "bia")],
      "bia",
      new Set(["2026-10"])
    )
    expect(r).toEqual({ mudar: ["2", "3"], mantidas: 1 })
  })
})
