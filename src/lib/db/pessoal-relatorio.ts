import "server-only"

import { listarFuncionarios } from "@/lib/db/pessoal"
import { formatarAliquota, rotuloNivelSalarial } from "@/lib/db/carreira"
import { hojeSP } from "@/lib/db/comum"
import { listarPeriodosFerias, type PeriodoFerias } from "@/lib/db/ferias"
import { conferenciaDoMes } from "@/lib/db/plano-saude"
import { situacaoDoFuncionario, type SituacaoFuncionario } from "@/lib/ferias-painel"
import { formatarData } from "@/lib/formato"
import { mensagemErro } from "@/lib/erro-amigavel"
import type { DependenteRelatorio, FeriasRelatorio, LinhaRelatorioFuncionario, PlanoRelatorio } from "@/lib/pessoal-relatorio"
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
 * Plano de saúde no mês corrente, por titular: a mesma conta da conferência
 * do mês (Pessoal → Plano de saúde). Sem contrato cadastrado — ou se a conta
 * falhar — o relatório segue sem as colunas preenchidas.
 */
async function planosDoMes(competencia: string): Promise<Map<string, PlanoRelatorio>> {
  const porTitular = new Map<string, PlanoRelatorio>()
  try {
    const { disponivel, contratos } = await conferenciaDoMes(competencia)
    if (!disponivel || !contratos.length) return porTitular
    const produtoIds = [
      ...new Set(contratos.flatMap((c) => c.grupos.flatMap((g) => g.linhas.map((l) => l.beneficiario.produtoId)))),
    ]
    const admin = await createAdminClient()
    const { data: produtos } = produtoIds.length
      ? await admin.from("pessoal_saude_produtos").select("id, nome").eq("emp_proprietaria_id", await tenantAtual()).in("id", produtoIds)
      : { data: [] }
    const nomeProduto = new Map((produtos ?? []).map((x) => [String(x.id), String(x.nome ?? "")]))
    for (const c of contratos) {
      for (const g of c.grupos) {
        const titular = g.linhas.find((l) => l.beneficiario.tipo === "titular") ?? g.linhas[0]
        const produto = titular ? nomeProduto.get(titular.beneficiario.produtoId) : null
        const atual = porTitular.get(g.titular.id) ?? { planos: [], vidas: 0, mensalidade: 0, entidade: 0, desconto: 0, alertas: [] }
        const centavos = (v: number) => Math.round(v * 100) / 100
        porTitular.set(g.titular.id, {
          planos: [...atual.planos, [c.contrato.nome, produto].filter(Boolean).join(" — ")],
          vidas: atual.vidas + g.linhas.length,
          mensalidade: centavos(atual.mensalidade + g.mensalidade),
          entidade: centavos(atual.entidade + g.entidade),
          desconto: centavos(atual.desconto + g.desconto),
          // Os da linha (com o nome de quem não é o titular) e os só do grupo
          // (g.alertas já repete os das linhas).
          alertas: [
            ...atual.alertas,
            ...g.linhas.flatMap((l) => l.alertas.map((a) => (l.beneficiario.tipo === "titular" ? a : `${l.beneficiario.nome}: ${a}`))),
            ...g.alertas.filter((a) => !g.linhas.some((l) => l.alertas.includes(a))),
          ],
        })
      }
    }
  } catch (e) {
    console.error("Relatório de funcionários: plano de saúde indisponível:", e instanceof Error ? e.message : e)
  }
  return porTitular
}

function umaLinha<T>(v: unknown): T | null {
  return (Array.isArray(v) ? (v[0] ?? null) : (v ?? null)) as T | null
}

export async function baseRelatorioFuncionarios(): Promise<LinhaRelatorioFuncionario[]> {
  const lista = await listarFuncionarios({ situacao: "todos" })
  if (lista.linhas.length === 0) return []
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const pessoas = lista.linhas.map((f) => f.usuarioId)
  const vinculos = lista.linhas.map((f) => f.id)

  const [usuarios, vinc, jornadas, funcoes, deptos, niveis, anuenios, dependentes, periodosFerias, planos] = await Promise.all([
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
    // Os mesmos períodos e gozos da tela de Férias (lidos em lotes).
    listarPeriodosFerias(),
    planosDoMes(hojeSP().slice(0, 7)),
  ])
  for (const r of [usuarios, vinc, jornadas, funcoes, deptos, niveis, anuenios, dependentes]) {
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

  return lista.linhas.map((f) => {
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
      plano: planos.get(f.usuarioId) ?? null,
      ferias: feriasDe(f.usuarioId, txt(f.contrato_admissao)?.slice(0, 10) ?? null, txt(f.contrato_demissao)?.slice(0, 10) ?? null),
    }
  })
}
