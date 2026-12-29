import "server-only"

import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { hojeSP, texto } from "@/lib/db/comum"
import { controleAtivo, obterRevisao } from "@/lib/db/documentos-controlados"
import { regrasDaRevisao } from "@/lib/db/documentos-regras"
import { urlLogo } from "@/lib/db/organizacao"
import { funcionariosDaArea } from "@/lib/db/pessoal-area"
import { buscarTreinamento, buscarTurma } from "@/lib/db/treinamentos"
import { numeroRevisao } from "@/lib/documentos-constantes"
import { formatarData } from "@/lib/formato"
import { FichaPresencaPDF, type DadosFichaPDF } from "@/lib/pdf/ficha-presenca"
import { logoDataUri } from "@/lib/pdf/logo-pdf"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/** O formulário padrão em vigor (null = a entidade não usa documentos controlados ou ainda não o aprovou). */
async function formularioEmVigor(): Promise<(NonNullable<DadosFichaPDF["formulario"]> & { titulo: string }) | null> {
  if (!(await controleAtivo())) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: d, error } = await admin
    .from("fa_documentos")
    .select("id")
    .eq("emp_proprietaria_id", emp)
    .eq("formulario_padrao", "ficha_presenca")
    .eq("situacao", "ativo")
    .maybeSingle()
  if (error) throw error
  if (!d) return null
  const { data: v, error: erroVersao } = await admin
    .from("fa_documentos_versao")
    .select("id")
    .eq("documento_id", d.id)
    .eq("situacao", "vigente")
    .maybeSingle()
  if (erroVersao) throw erroVersao
  const r = v ? await obterRevisao(String(v.id)) : null
  if (!r) return null
  const parte = (chave: string) => r.partes.find((p) => p.chave === chave && !p.omitida)?.texto ?? null
  return {
    titulo: r.titulo,
    codigo: r.codigo,
    revisao: numeroRevisao(r.numero),
    instrucoes: parte("instrucoes"),
    declaracao: parte("declaracoes"),
    rodape: (await regrasDaRevisao(r.configId))?.rodape || null,
  }
}

export async function pdfDaFichaDePresenca(treinamentoId: string, turmaId: string): Promise<Buffer | null> {
  const [treinamento, dados] = await Promise.all([buscarTreinamento(treinamentoId), buscarTurma(treinamentoId, turmaId)])
  if (!treinamento || !dados || dados.participantes.length === 0) return null
  const { turma, participantes } = dados
  const admin = await createAdminClient()
  const [{ data: org }, formulario, funcionarios] = await Promise.all([
    admin.from("empresa").select("nome_razao, nome_fantasia, logomarca").eq("id", await tenantAtual()).maybeSingle(),
    formularioEmVigor(),
    funcionariosDaArea(),
  ])
  const departamentos = new Map(funcionarios.map((f) => [f.usuarioId, f.departamento]))
  const d: DadosFichaPDF = {
    entidade: texto(org?.nome_razao) ?? texto(org?.nome_fantasia),
    logo: await logoDataUri(urlLogo(texto(org?.logomarca))),
    titulo: formulario?.titulo ?? "Ficha de presença em treinamento",
    formulario,
    dados: [
      { rotulo: "Treinamento", valor: treinamento.treinamento ?? "(sem nome)" },
      {
        rotulo: "Data",
        valor: `${formatarData(turma.inicio)}${turma.termino && turma.termino !== turma.inicio ? ` a ${formatarData(turma.termino)}` : ""}`,
      },
      { rotulo: "Horário", valor: turma.horario ?? "" },
      { rotulo: "Local", valor: turma.local ?? "" },
      {
        rotulo: "Carga horária",
        valor: treinamento.carga_horaria === null ? "" : `${treinamento.carga_horaria.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`,
      },
      { rotulo: "Quem conduz", valor: turma.instrutor ?? "" },
    ],
    participantes: participantes.map((p) => ({ nome: p.nome, departamento: departamentos.get(p.usuarioId ?? "") ?? null })),
    instrutor: turma.instrutor,
    geradoEm: formatarData(hojeSP()),
  }
  return renderToBuffer(createElement(FichaPresencaPDF, { d }) as Parameters<typeof renderToBuffer>[0])
}
