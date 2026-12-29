import "server-only"

import { listarFuncionarios } from "@/lib/db/pessoal"
import { formatarAliquota, rotuloNivelSalarial } from "@/lib/db/carreira"
import { hojeSP } from "@/lib/db/comum"
import { listarPeriodosFerias, type PeriodoFerias } from "@/lib/db/ferias"
import { contatosEmergenciaPorFuncionario, type ContatoEmergenciaFuncionario } from "@/lib/db/pessoal-contatos-emergencia"
import { conferenciaDoMes } from "@/lib/db/plano-saude"
import { situacaoDoFuncionario, type SituacaoFuncionario } from "@/lib/ferias-painel"
import { formatarData } from "@/lib/formato"
import { mensagemErro } from "@/lib/erro-amigavel"
import {
  planosPorTitular,
  type AsoRelatorio,
  type DependenteRelatorio,
  type EnderecoRelatorio,
  type FeriasRelatorio,
  type LinhaRelatorioFuncionario,
  type PlanoRelatorio,
  type TreinamentoRelatorio,
} from "@/lib/pessoal-relatorio"
import { vinculoAtivo } from "@/lib/vinculo-ativo"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Base do relatório de funcionários (09/12/2026): uma linha por pessoa, com o
 * vínculo escolhido por `listarFuncionarios` (o ativo mais recente, senão o
 * último encerrado). ~40 pessoas por entidade: tudo em memória, sem cache.
 * Históricos (nível, anuênio) valem pelo lançamento mais recente, como no perfil.
 */

type Linha = Record<string, unknown>

function txt(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : String(v)
  return s ? s : null
}

/** O mesmo complemento da tela de Férias (DetalheSituacao), em texto. */
function detalheFerias(s: SituacaoFuncionario): string | null {
  const d = s.detalhe
  if (!d) return null
  switch (d.tipo) {
    case "ate":
      return `até ${formatarData(String(d.valor))}`
    case "desde":
      return `a partir de ${formatarData(String(d.valor))}`
    case "em_dias":
      return `vence em ${d.valor} dia${d.valor === 1 ? "" : "s"}`
    case "venceu_em":
      return `venceu em ${formatarData(String(d.valor))}`
  }
}

/**
 * Como ficou a conta do plano: "ok" (há contrato e a conta saiu), "sem_contrato"
 * (nada cadastrado no mês — colunas vazias é o certo) ou "falha" (a conta não
 * saiu — a tela avisa, para "fora do plano" não parecer verdade).
 */
export type EstadoPlanoRelatorio = { competencia: string; situacao: "ok" | "sem_contrato" | "falha" }

/**
 * Plano de saúde no mês, por titular: a mesma conta da conferência do mês
 * (Pessoal → Plano de saúde). Falha na conta não derruba o relatório.
 */
async function planosDoMes(competencia: string): Promise<{ porTitular: Map<string, PlanoRelatorio>; estado: EstadoPlanoRelatorio }> {
  const vazio = new Map<string, PlanoRelatorio>()
  try {
    const { disponivel, contratos } = await conferenciaDoMes(competencia)
    if (!disponivel) return { porTitular: vazio, estado: { competencia, situacao: "falha" } }
    if (!contratos.length) return { porTitular: vazio, estado: { competencia, situacao: "sem_contrato" } }
    const produtoIds = [
      ...new Set(contratos.flatMap((c) => c.grupos.flatMap((g) => g.linhas.map((l) => l.beneficiario.produtoId)))),
    ]
    const admin = await createAdminClient()
    const { data: produtos, error } = produtoIds.length
      ? await admin.from("pessoal_saude_produtos").select("id, nome").eq("emp_proprietaria_id", await tenantAtual()).in("id", produtoIds)
      : { data: [], error: null }
    if (error) throw error
    const nomeProduto = new Map((produtos ?? []).map((x) => [String(x.id), String(x.nome ?? "")]))
    return { porTitular: planosPorTitular(contratos, nomeProduto), estado: { competencia, situacao: "ok" } }
  } catch (e) {
    console.error("Relatório de funcionários: plano de saúde indisponível:", e instanceof Error ? e.message : e)
    return { porTitular: vazio, estado: { competencia, situacao: "falha" } }
  }
}

function umaLinha<T>(v: unknown): T | null {
  return (Array.isArray(v) ? (v[0] ?? null) : (v ?? null)) as T | null
}

export type BaseRelatorioFuncionarios = { linhas: LinhaRelatorioFuncionario[]; plano: EstadoPlanoRelatorio }

export async function baseRelatorioFuncionarios(): Promise<BaseRelatorioFuncionarios> {
  const competencia = hojeSP().slice(0, 7)
  const lista = await listarFuncionarios({ situacao: "todos" })
  if (lista.linhas.length === 0) return { linhas: [], plano: { competencia, situacao: "sem_contrato" } }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const pessoas = lista.linhas.map((f) => f.usuarioId)
  const vinculos = lista.linhas.map((f) => f.id)

  const [usuarios, vinc, jornadas, funcoes, deptos, niveis, anuenios, dependentes, asos, enderecos, treinamentos, contas, emergencia, periodosFerias, planos] = await Promise.all([
    admin
      .from("usuarios")
      .select("id, nome_completo, nome_guerra, cpf, data_nascimento, sexo, estado_civil, escolaridade, whatsapp, email")
      .eq("emp_proprietaria_id", emp)
      .in("id", pessoas),
    admin
      .from("vinculos_trabalhistas")
      .select("id, cbo_numero, email_corporativo, contrato_trabalho, desligamento_motivo")
      .eq("empregador_id", emp)
      .in("id", vinculos),
    admin
      .from("pessoal_jornada_funcionarios")
      .select("funcionario_id, jornada:pessoal_jornadas(nome)")
      .eq("emp_proprietaria_id", emp)
      .in("funcionario_id", pessoas),
    admin
      .from("pessoal_funcionario_funcao")
      .select("funcionario_id, funcao:pessoal_funcoes(nome)")
      .eq("emp_proprietaria_id", emp)
      .in("funcionario_id", pessoas),
    admin
      .from("empresa_departamentos_integrantes")
      .select("usuario_id, principal, departamento:empresa_departamentos!inner(departamento, emp_proprietaria_id)")
      .eq("departamento.emp_proprietaria_id", emp)
      .in("usuario_id", pessoas),
    admin
      .from("pessoal_nivel_salarial")
      .select(
        "funcionario_id, nivel_atual_data, nivelAtual:pessoal_nivel_salarial_base!nivel_atual_id(nivel_vertical, nivel_horizontal, nivel_carreira, salario_base)"
      )
      .eq("emp_proprietaria_id", emp)
      .in("funcionario_id", pessoas)
      .order("nivel_atual_data", { ascending: false, nullsFirst: false })
      .order("id"),
    admin
      .from("pessoal_anuenio")
      .select("funcionario_id, nivel_atual_data, nivelAtual:pessoal_anuenio_base!nivel_atual_id(aliquota)")
      .eq("emp_proprietaria_id", emp)
      .in("funcionario_id", pessoas)
      .order("nivel_atual_data", { ascending: false, nullsFirst: false })
      .order("id"),
    admin
      .from("pessoal_dependentes")
      .select("funcionario_id, ativo, nome_completo, grau_parentesco, nascimento")
      .eq("emp_proprietaria_id", emp)
      .in("funcionario_id", pessoas)
      .order("nascimento", { ascending: true, nullsFirst: false }),
    // ASO não tem tenant: o recorte vem das pessoas (usuários desta entidade). Só data, tipo e vencimento.
    admin
      .from("aso")
      .select("funcionario_id, data, tipo, vencimento, created_at")
      .in("funcionario_id", pessoas)
      .order("data", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    admin
      .from("enderecos")
      .select("usuario_id, logradouro, numero, complemento, bairro, cidade, estado, cep, favorito, created_at")
      .in("usuario_id", pessoas)
      .order("favorito", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    admin
      .from("pessoal_treinamentos_alunos")
      .select("aluno_id, data_inicio, data_termino, treinamento:pessoal_treinamentos(treinamento)")
      .eq("emp_proprietaria_id", emp)
      .in("aluno_id", pessoas)
      .eq("concluido", true)
      .order("data_termino", { ascending: false, nullsFirst: false }),
    // Só se há conta e o banco: agência, conta e Pix não saem daqui.
    admin
      .from("dados_bancarios")
      .select("usuario_id, banco, favorito, prefere_pix, created_at")
      .in("usuario_id", pessoas)
      .is("arquivada_em", null)
      .order("favorito", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    // Tabela ausente não derruba o relatório (a coluna fica vazia).
    contatosEmergenciaPorFuncionario(pessoas).catch((e) => {
      console.error("Relatório de funcionários: contatos de emergência indisponíveis:", e instanceof Error ? e.message : e)
      return { disponivel: false, porFuncionario: new Map<string, ContatoEmergenciaFuncionario[]>() }
    }),
    // Os mesmos períodos e gozos da tela de Férias (lidos em lotes).
    listarPeriodosFerias(),
    planosDoMes(competencia),
  ])
  for (const r of [usuarios, vinc, jornadas, funcoes, deptos, niveis, anuenios, dependentes, asos, enderecos, treinamentos, contas]) {
    if (r.error) throw new Error(`Falha ao montar o relatório de funcionários: ${mensagemErro(r.error)}`)
  }

  const porUsuario = new Map(((usuarios.data ?? []) as Linha[]).map((u) => [String(u.id), u]))
  const porVinculo = new Map(((vinc.data ?? []) as Linha[]).map((v) => [String(v.id), v]))

  const jornadaDe = new Map<string, string>()
  for (const j of (jornadas.data ?? []) as Linha[]) {
    const nome = txt(umaLinha<Linha>(j.jornada)?.nome)
    if (nome) jornadaDe.set(String(j.funcionario_id), nome)
  }

  const funcoesDe = new Map<string, string[]>()
  for (const f of (funcoes.data ?? []) as Linha[]) {
    const nome = txt(umaLinha<Linha>(f.funcao)?.nome)
    if (!nome) continue
    const k = String(f.funcionario_id)
    funcoesDe.set(k, [...(funcoesDe.get(k) ?? []), nome].sort((a, b) => a.localeCompare(b, "pt-BR")))
  }

  const deptosDe = new Map<string, { nome: string; principal: boolean }[]>()
  for (const d of (deptos.data ?? []) as Linha[]) {
    const nome = txt(umaLinha<Linha>(d.departamento)?.departamento)
    if (!nome) continue
    const k = String(d.usuario_id)
    deptosDe.set(k, [...(deptosDe.get(k) ?? []), { nome, principal: d.principal === true }])
  }

  // Lista ordenada pela data mais recente: o primeiro de cada pessoa é o atual.
  const nivelDe = new Map<string, Linha | null>()
  for (const n of (niveis.data ?? []) as Linha[]) {
    const k = String(n.funcionario_id)
    if (!nivelDe.has(k)) nivelDe.set(k, umaLinha<Linha>(n.nivelAtual))
  }
  const anuenioDe = new Map<string, Linha | null>()
  for (const a of (anuenios.data ?? []) as Linha[]) {
    const k = String(a.funcionario_id)
    if (!anuenioDe.has(k)) anuenioDe.set(k, umaLinha<Linha>(a.nivelAtual))
  }

  const dependentesDe = new Map<string, DependenteRelatorio[]>()
  for (const d of (dependentes.data ?? []) as Linha[]) {
    if (d.ativo === false) continue
    const k = String(d.funcionario_id)
    dependentesDe.set(k, [
      ...(dependentesDe.get(k) ?? []),
      { nome: txt(d.nome_completo), parentesco: txt(d.grau_parentesco), nascimento: txt(d.nascimento)?.slice(0, 10) ?? null },
    ])
  }

  // Listas já ordenadas: o primeiro de cada pessoa é o que vale.
  const asoDe = new Map<string, AsoRelatorio>()
  for (const a of (asos.data ?? []) as Linha[]) {
    const k = String(a.funcionario_id)
    if (!asoDe.has(k)) {
      asoDe.set(k, { data: txt(a.data)?.slice(0, 10) ?? null, tipo: txt(a.tipo), vencimento: txt(a.vencimento)?.slice(0, 10) ?? null })
    }
  }
  const enderecoDe = new Map<string, EnderecoRelatorio>()
  for (const e of (enderecos.data ?? []) as Linha[]) {
    const k = String(e.usuario_id)
    if (enderecoDe.has(k)) continue
    const end: EnderecoRelatorio = {
      logradouro: txt(e.logradouro),
      numero: txt(e.numero),
      complemento: txt(e.complemento),
      bairro: txt(e.bairro),
      cidade: txt(e.cidade),
      estado: txt(e.estado),
      cep: txt(e.cep),
    }
    if (Object.values(end).some(Boolean)) enderecoDe.set(k, end)
  }
  const treinamentosDe = new Map<string, TreinamentoRelatorio[]>()
  for (const t of (treinamentos.data ?? []) as Linha[]) {
    const nome = txt(umaLinha<Linha>(t.treinamento)?.treinamento)
    if (!nome) continue
    const k = String(t.aluno_id)
    const lista = treinamentosDe.get(k) ?? []
    // Mesmo curso feito mais de uma vez: fica o mais recente.
    if (!lista.some((x) => x.nome === nome)) lista.push({ nome, termino: txt(t.data_termino)?.slice(0, 10) ?? txt(t.data_inicio)?.slice(0, 10) ?? null })
    treinamentosDe.set(k, lista)
  }
  const contaDe = new Map<string, { banco: string | null }>()
  for (const c of (contas.data ?? []) as Linha[]) {
    const k = String(c.usuario_id)
    if (!contaDe.has(k)) contaDe.set(k, { banco: txt(c.banco) })
  }

  const hoje = hojeSP()
  const periodosDe = new Map<string, PeriodoFerias[]>()
  for (const p of periodosFerias) {
    if (!p.trabalhador_id) continue
    periodosDe.set(p.trabalhador_id, [...(periodosDe.get(p.trabalhador_id) ?? []), p])
  }
  /** Férias só de quem está ativo: para quem saiu, "vencido" não faz sentido. */
  const feriasDe = (usuarioId: string, admissao: string | null, demissao: string | null): FeriasRelatorio | null => {
    if (!vinculoAtivo(demissao, hoje)) return null
    const s = situacaoDoFuncionario(periodosDe.get(usuarioId) ?? [], hoje, admissao)
    return {
      chave: s.chave,
      detalhe: detalheFerias(s),
      saldo: s.saldo,
      prazo: s.prazo,
      proximoInicio: s.proximoGozo?.inicio ?? null,
      proximoAutorizado: s.proximoGozo?.autorizado ?? false,
    }
  }

  const linhas = lista.linhas.map((f): LinhaRelatorioFuncionario => {
    const u = porUsuario.get(f.usuarioId) ?? {}
    const v = porVinculo.get(f.id) ?? {}
    const nivel = nivelDe.get(f.usuarioId) ?? null
    const anuenio = anuenioDe.get(f.usuarioId) ?? null
    const salario = nivel?.salario_base
    return {
      usuarioId: f.usuarioId,
      nome: f.nome,
      nomeGuerra: txt(u.nome_guerra),
      cpf: txt(u.cpf),
      nascimento: txt(u.data_nascimento)?.slice(0, 10) ?? null,
      sexo: txt(u.sexo),
      estadoCivil: txt(u.estado_civil),
      escolaridade: txt(u.escolaridade),
      whatsapp: txt(u.whatsapp),
      email: txt(u.email),
      emailCorporativo: txt(v.email_corporativo),
      matricula: txt(f.matricula),
      cargo: txt(f.cargo),
      cbo: txt(v.cbo_numero),
      lotacao: txt(f.lotacao),
      regime: txt(f.regime_trabalho),
      contrato: txt(v.contrato_trabalho),
      admissao: txt(f.contrato_admissao)?.slice(0, 10) ?? null,
      demissao: txt(f.contrato_demissao)?.slice(0, 10) ?? null,
      motivoDesligamento: txt(v.desligamento_motivo),
      jornada: jornadaDe.get(f.usuarioId) ?? null,
      funcoes: funcoesDe.get(f.usuarioId) ?? [],
      departamentos: (deptosDe.get(f.usuarioId) ?? [])
        .sort((a, b) => Number(b.principal) - Number(a.principal) || a.nome.localeCompare(b.nome, "pt-BR"))
        .map((d) => d.nome),
      nivel: nivel
        ? rotuloNivelSalarial({
            nivel_vertical: txt(nivel.nivel_vertical),
            nivel_horizontal: txt(nivel.nivel_horizontal),
            nivel_carreira: txt(nivel.nivel_carreira),
          })
        : null,
      salarioBase: salario === null || salario === undefined || salario === "" ? null : Number(salario),
      anuenio: anuenio && anuenio.aliquota !== null && anuenio.aliquota !== undefined ? formatarAliquota(Number(anuenio.aliquota)) : null,
      dependentes: (dependentesDe.get(f.usuarioId) ?? []).length,
      dependentesLista: dependentesDe.get(f.usuarioId) ?? [],
      plano: planos.porTitular.get(f.usuarioId) ?? null,
      aso: asoDe.get(f.usuarioId) ?? null,
      endereco: enderecoDe.get(f.usuarioId) ?? null,
      treinamentos: treinamentosDe.get(f.usuarioId) ?? [],
      contaBancaria: contaDe.get(f.usuarioId) ?? null,
      contatosEmergencia: (emergencia.porFuncionario.get(f.usuarioId) ?? []).map((c) => ({ nome: c.nome, vinculo: c.vinculo, telefone: c.telefone })),
      ferias: feriasDe(f.usuarioId, txt(f.contrato_admissao)?.slice(0, 10) ?? null, txt(f.contrato_demissao)?.slice(0, 10) ?? null),
    }
  })
  return { linhas, plano: planos.estado }
}
