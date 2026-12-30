import { expect, test } from "playwright/test"

import {
  decidirAutomatica,
  diferencaVerba,
  motivoDaDesfiliacao,
  prazoRescisao,
  totaisVerbas,
  type Candidato,
} from "../../src/lib/juridico-homologacao"

const datas = { data_demissao: "2026-12-26", data_pagamento: null, data_entrega_documentos: null }

test("prazo: dez dias corridos depois da demissão, passando de ano", () => {
  expect(prazoRescisao(datas)).toEqual({ limite: "2027-01-05", atrasoPagamento: null, atrasoDocumentos: null })
  expect(prazoRescisao({ ...datas, data_demissao: null })).toBeNull()
})

test("prazo: o décimo dia está no prazo, o décimo primeiro não", () => {
  const p = prazoRescisao({ ...datas, data_pagamento: "2027-01-05", data_entrega_documentos: "2027-01-06" })
  expect(p).toMatchObject({ atrasoPagamento: 0, atrasoDocumentos: 1 })
  expect(prazoRescisao({ ...datas, data_pagamento: "2026-12-20" })?.atrasoPagamento).toBe(0)
})

test("verbas: diferença só com o valor devido, nunca negativa", () => {
  expect(diferencaVerba({ valor_termo: 100, valor_devido: null })).toBeNull()
  expect(diferencaVerba({ valor_termo: null, valor_devido: 50 })).toBe(50)
  expect(diferencaVerba({ valor_termo: 200, valor_devido: 150 })).toBe(0)
  expect(diferencaVerba({ valor_termo: 0.1, valor_devido: 0.3 })).toBe(0.2)
})

test("verbas: o que foi pago a mais numa não esconde o que faltou em outra", () => {
  const v = (valor_termo: number, valor_devido: number) => ({ verba: "plr", descricao: null, valor_termo, valor_devido })
  expect(totaisVerbas([v(200, 100), v(100, 180.5)])).toEqual({ termo: 300, devido: 280.5, diferenca: 80.5 })
})

const h = { data_demissao: "2026-12-01", resultado: "homologada", motivo: "Despedida sem justa causa", desfiliacao_desfeita_em: null, legado: false }
const c: Candidato = {
  vinculo_id: "v1",
  vinculo_filiado_id: "f1",
  vinculo_inicio: "2020-01-01",
  candidatos: 1,
  outros_abertos: 0,
  tem_ativo: true,
  paga_direto: false,
}

test("automática: caso sem dúvida encerra e inativa", () => {
  expect(decidirAutomatica(h, [c])).toEqual({ agir: true, vinculoId: "v1", data: "2026-12-01", inativar: true })
})

test("automática: com outro vínculo aberto, ou já fora do Ativo, só encerra", () => {
  expect(decidirAutomatica(h, [{ ...c, outros_abertos: 1, paga_direto: true }])).toMatchObject({ agir: true, inativar: false })
  expect(decidirAutomatica(h, [{ ...c, tem_ativo: false }])).toMatchObject({ agir: true, inativar: false })
})

test("automática: qualquer dúvida vira proposta", () => {
  const casos: [Partial<typeof h> | Record<string, unknown>, Candidato[]][] = [
    [{}, []],
    [{}, [c, { ...c, vinculo_id: "v2" }]],
    [{}, [{ ...c, paga_direto: true }]],
    [{ legado: true }, [c]],
    [{ data_demissao: null }, [c]],
    [{ resultado: "recusada" }, [c]],
    [{ desfiliacao_desfeita_em: "2026-12-02T10:00:00Z" }, [c]],
    [{ motivo: "Falecimento do empregado" }, [c]],
  ]
  for (const [mudanca, cands] of casos) expect(decidirAutomatica({ ...h, ...mudanca } as typeof h, cands).agir).toBe(false)
})

test("motivo da desfiliação", () => {
  expect(motivoDaDesfiliacao("Falecimento do empregado")).toBe("falecimento")
  expect(motivoDaDesfiliacao("A pedido do empregado")).toBe("desligamento")
  expect(motivoDaDesfiliacao(null)).toBe("desligamento")
})
