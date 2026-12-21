import "server-only"

import { custeiosDaPessoa, type CusteioDaPessoa } from "@/lib/db/custeio"
import { esquemaAusente, texto } from "@/lib/db/comum"
import { obterFichaDiretor, type FichaDiretor } from "@/lib/db/diretoria"
import { origemDaFicha } from "@/lib/db/diretoria-ficha"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Meu perfil — a parte de DIRETOR. Diretor não tem contracheque, ponto, nível
 * salarial nem férias; o que é dele é o mandato, a liberação sindical pela
 * empresa de origem, as instâncias em que representa a entidade, os custeios
 * pagos em seu nome e a ficha de diretor (contato, dados bancários).
 *
 * O usuário é diretor quando é integrante de um mandato VIGENTE — ligado pela
 * conta (`usuario_id`) ou pelo CPF. Pode ser funcionário e diretor ao mesmo
 * tempo; o perfil mostra as duas partes.
 */

const hojeISO = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())

export type DiretoriaDoUsuario = {
  integranteId: string
  cargo: string | null
  grupoNome: string | null
  mandatoNome: string | null
  mandatoInicio: string | null
  mandatoTermino: string | null
}

/** Integrante do mandato vigente (pela conta ou pelo CPF), ou null. */
export async function diretoriaDoUsuario(
  usuarioId: string,
  cpf: string | null
): Promise<DiretoriaDoUsuario | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const hoje = hojeISO()
  const { data: mandatos, error } = await admin
    .from("diretoria_mandatos")
    .select("id, mandato, data_inicio, data_termino")
    .eq("emp_proprietaria_id", emp)
  if (error || !mandatos?.length) return null
  const vigentes = mandatos.filter((m) => {
    const inicio = texto(m.data_inicio)
    const termino = texto(m.data_termino)
    if (!inicio && !termino) return false
    return (!inicio || inicio <= hoje) && (!termino || termino >= hoje)
  })
  if (vigentes.length === 0) return null

  const digitos = (cpf ?? "").replace(/\D/g, "")
  const filtro = digitos.length === 11 ? `usuario_id.eq.${usuarioId},cpf.eq.${digitos}` : `usuario_id.eq.${usuarioId}`
  // "*": grupo_id e cpf só existem depois de supabase/diretoria-grupos.sql.
  let { data: integrantes, error: erroInt } = await admin
    .from("diretoria_integrantes")
    .select("*")
    .in("mandato_id", vigentes.map((m) => m.id))
    .or(filtro)
  if (erroInt && digitos) {
    ;({ data: integrantes, error: erroInt } = await admin
      .from("diretoria_integrantes")
      .select("*")
      .in("mandato_id", vigentes.map((m) => m.id))
      .eq("usuario_id", usuarioId))
  }
  const integrante = (integrantes ?? []).sort((a, b) => Number(a.ordem ?? 99) - Number(b.ordem ?? 99))[0]
  if (erroInt || !integrante) return null

  const mandato = vigentes.find((m) => m.id === integrante.mandato_id)
  let grupoNome: string | null = null
  if (integrante.grupo_id) {
    const { data: g } = await admin.from("diretoria_grupos").select("nome").eq("id", integrante.grupo_id).maybeSingle()
    grupoNome = texto(g?.nome)
  }
  return {
    integranteId: String(integrante.id),
    cargo: texto(integrante.cargo),
    grupoNome,
    mandatoNome: texto(mandato?.mandato),
    mandatoInicio: texto(mandato?.data_inicio),
    mandatoTermino: texto(mandato?.data_termino),
  }
}

export type MinhaLiberacao = {
  id: string
  empresaNome: string | null
  tipo: string | null
  inicio: string | null
  fim: string | null
  observacao: string | null
  vigente: boolean
}

export type MeuAssento = {
  id: string
  instanciaNome: string | null
  cargo: string | null
  inicio: string | null
  fim: string | null
}

export type AreaDoDiretor = {
  liberacoes: MinhaLiberacao[]
  assentos: MeuAssento[]
  /** Meus custeios: os de todos os integrantes da pessoa (qualquer mandato). */
  custeios: CusteioDaPessoa[]
  ficha: FichaDiretor | null
  /**
   * Lotações dos vínculos em aberto da filiação ("Refinaria · Petro Fictícia").
   * null = diretor sem filiação: vale a base operacional da ficha.
   */
  lotacoes: string[] | null
}

/**
 * Os integrantes da mesma pessoa em qualquer mandato (pelo usuário ou CPF),
 * para os custeios de mandatos anteriores continuarem em Meus custeios.
 */
async function integrantesDaPessoa(
  integranteId: string,
  pessoa?: { usuarioId: string; cpf: string | null }
): Promise<string[]> {
  const ids = new Set([integranteId])
  if (!pessoa) return [...ids]
  const digitos = (pessoa.cpf ?? "").replace(/\D/g, "")
  const admin = await createAdminClient()
  const filtro = digitos.length === 11 ? `usuario_id.eq.${pessoa.usuarioId},cpf.eq.${digitos}` : `usuario_id.eq.${pessoa.usuarioId}`
  const { data, error } = await admin
    .from("diretoria_integrantes")
    .select("id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .or(filtro)
  if (error) {
    if (!esquemaAusente(error)) console.error("Meu perfil do diretor (integrantes):", error.message)
    return [...ids]
  }
  for (const i of data ?? []) ids.add(String(i.id))
  return [...ids]
}

/** Tudo o que o Meu perfil mostra ao diretor. Cada bloco degrada para vazio. */
export async function areaDoDiretor(
  integranteId: string,
  pessoa?: { usuarioId: string; cpf: string | null }
): Promise<AreaDoDiretor> {
  const admin = await createAdminClient()
  const hoje = hojeISO()

  const [liberacoesRes, assentosRes, custeios, ficha, origem] = await Promise.all([
    admin
      .from("diretoria_liberacoes")
      .select("id, empresa_id, tipo, inicio, fim, observacao")
      .eq("integrante_id", integranteId)
      .order("inicio", { ascending: false, nullsFirst: false }),
    admin
      .from("diretoria_instancia_assentos")
      .select("id, instancia_id, cargo, mandato_inicio, mandato_fim")
      .eq("integrante_id", integranteId),
    integrantesDaPessoa(integranteId, pessoa).then((ids) => custeiosDaPessoa({ integranteIds: ids })),
    obterFichaDiretor(integranteId).catch(() => null),
    origemDaFicha(integranteId).catch(() => null),
  ])

  const empresaIds = [...new Set((liberacoesRes.data ?? []).map((l) => texto(l.empresa_id)).filter(Boolean))] as string[]
  const instanciaIds = [...new Set((assentosRes.data ?? []).map((a) => texto(a.instancia_id)).filter(Boolean))] as string[]
  const [empresas, instancias] = await Promise.all([
    empresaIds.length
      ? admin.from("empresa").select("id, nome_fantasia, nome_razao").in("id", empresaIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    instanciaIds.length
      ? admin.from("diretoria_instancias").select("id, nome").in("id", instanciaIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ])
  const nomeEmpresa = new Map(
    (empresas.data ?? []).map((e) => [String(e.id), texto(e.nome_fantasia) ?? texto(e.nome_razao)])
  )
  const nomeInstancia = new Map((instancias.data ?? []).map((i) => [String(i.id), texto(i.nome)]))

  const logar = (bloco: string, erro: { message: string } | null) => {
    if (erro && !esquemaAusente(erro as { code?: string })) console.error(`Meu perfil do diretor (${bloco}):`, erro.message)
  }
  logar("liberações", liberacoesRes.error)
  logar("instâncias", assentosRes.error)

  return {
    liberacoes: (liberacoesRes.data ?? []).map((l) => {
      const inicio = texto(l.inicio)
      const fim = texto(l.fim)
      return {
        id: String(l.id),
        empresaNome: l.empresa_id ? (nomeEmpresa.get(String(l.empresa_id)) ?? null) : null,
        tipo: texto(l.tipo),
        inicio,
        fim,
        observacao: texto(l.observacao),
        vigente: (!inicio || inicio <= hoje) && (!fim || fim >= hoje),
      }
    }),
    assentos: (assentosRes.data ?? []).map((a) => ({
      id: String(a.id),
      instanciaNome: a.instancia_id ? (nomeInstancia.get(String(a.instancia_id)) ?? null) : null,
      cargo: texto(a.cargo),
      inicio: texto(a.mandato_inicio),
      fim: texto(a.mandato_fim),
    })),
    custeios,
    ficha,
    lotacoes: origem?.filiacao
      ? origem.vinculos.map((v) => [v.lotacao, v.empresa].filter(Boolean).join(" · ")).filter(Boolean)
      : null,
  }
}
