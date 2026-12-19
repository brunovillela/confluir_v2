import type { LeituraCartao } from "@/lib/ponto-apuracao"
import type { MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"

/**
 * AUSÊNCIAS CADASTRADAS NOS DIAS DO PONTO (01/12/2026). Pura.
 *
 * O Pessoal cadastra o que justifica a falta em vários lugares: atestado
 * (gera a ausência "Afastamento médico"), falta justificada autorizada (gera
 * "Falta justificada"), férias autorizadas, licença, trabalho externo,
 * compensação do banco. Até aqui, o ponto só as via ao aplicar o AFD, e com
 * o texto da ausência — que a apuração não reconhecia como abono: dia de
 * atestado ou de falta justificada contava como horas a menos, e a ausência
 * cadastrada depois do AFD não chegava ao dia (o funcionário tinha de
 * justificar o que já estava lançado).
 */

const sem = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()

/**
 * O texto que vai na ocorrência do dia, nos termos que a apuração entende
 * (as "ocorrências que abonam" da entidade incluem Atestado e Abono):
 * afastamento médico → "Atestado — …"; falta justificada, trabalho externo,
 * declaração → "Abono — …". Férias e licença ficam como estão; compensação
 * vira "Banco de horas" (desconta do banco de propósito).
 */
export function ocorrenciaDoAfastamento(motivo: string): string {
  const m = motivo.trim() || "Ausência"
  const s = sem(m)
  // Compensação do banco DESCONTA (19/12/2026): "Compensação…" casava com a
  // abreviação "COMPE" do Secullum nas ocorrências que abonam e o dia saía
  // abonado. "Banco de horas" é o que o espelho do Secullum usa ("BANCO H") e
  // não casa com nenhuma ocorrência que abona.
  if (/compensac/.test(s)) return "Banco de horas"
  if (/atestad|abon/.test(s)) return m
  if (/afastamento medico|licenca medica|acompanhamento/.test(s)) return `Atestado — ${m}`
  if (/falta justificada|trabalho externo|declarac/.test(s)) return `Abono — ${m}`
  return m
}

/** Ausência que vale também em dia com batidas (meio período: consulta, saída justificada). */
const valeComBatidas = (oc: string) => /^(atestado|abono) — /i.test(oc) || /atestad|abon|declarac/.test(sem(oc))

/**
 * As marcações com as ausências cadastradas nos dias: dia sem ocorrência e
 * sem ajuste à mão ganha a ausência — sempre, se não tem batida; com batidas,
 * só atestado e abono (meio período). Ajuste à mão e ocorrência que já está
 * no dia valem sobre o cadastro. Não grava: quem chama decide.
 */
export function comAfastamentos(m: MarcacoesEspelho, afastamentos: Map<string, string> | undefined): MarcacoesEspelho {
  if (!afastamentos?.size || !Array.isArray(m.dias)) return m
  let mudou = false
  const dias = m.dias.map((d) => {
    if (d.ajustado) return d
    const motivo = afastamentos.get(d.data)
    if (!motivo) return d
    const oc = ocorrenciaDoAfastamento(motivo)
    // Ocorrência que já está no dia vale; só a do próprio cadastro, gravada crua, ganha o texto que a apuração entende.
    if (d.ocorrencia) {
      if (d.ocorrencia.trim() !== motivo.trim() || d.ocorrencia === oc) return d
      mudou = true
      return { ...d, ocorrencia: oc }
    }
    if (d.marcacoes.length && !valeComBatidas(oc)) return d
    mudou = true
    return { ...d, ocorrencia: oc }
  })
  return mudou ? { ...m, dias } : m
}

/**
 * A leitura de um espelho em PDF com as ausências cadastradas nos dias
 * (04/12/2026, item 11 da varredura): a importação apura com o mesmo que o
 * recálculo pelas marcações usa, e o mesmo mês dá o mesmo número pelos dois
 * caminhos.
 */
export function leituraComAfastamentos(leitura: LeituraCartao, afastamentos: Map<string, string> | undefined): LeituraCartao {
  const m = comAfastamentos({ departamento: null, carga_diaria: null, dias: leitura.dias }, afastamentos)
  if (m.dias === leitura.dias) return leitura
  return { ...leitura, dias: m.dias.map((d) => ({ data: d.data, ocorrencia: d.ocorrencia, marcacoes: d.marcacoes })) }
}
