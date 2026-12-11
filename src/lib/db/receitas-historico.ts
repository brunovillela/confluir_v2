import "server-only"

import { esquemaAusente } from "@/lib/db/comum"
import { cadastroDosCpfs } from "@/lib/db/cadastro-dos-cpfs"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Histórico das receitas (30/11/2026, revisão da Filiação item 9): quem
 * lançou, alterou, apagou ou moveu lançamentos e depósitos, e quem criou,
 * fechou ou excluiu remessas. Gravado pelos gatilhos da migração
 * 20261130232852 em `filiacao_recebe_historico`; aqui só se lê e se traduz.
 */

export type LinhaDetalhe = { nome: string | null; cpf: string | null; filiadoId: string | null; valor: number | null; antes?: number | null }

export type EventoReceitas = {
  id: number
  momento: string
  usuario: string | null
  remessaId: string | null
  remessa: string
  fonte: string | null
  acao: string
  texto: string
  linhas: LinhaDetalhe[]
}

type Linha = {
  id: number
  remessa_id: string | null
  fonte_pg_id: string | null
  grupo_empresarial_id: string | null
  acao: string
  qtd: number
  valor_antes: number | null
  valor_depois: number | null
  detalhe: Record<string, unknown> | null
  usuario_id: string | null
  momento: string
}

const qtdTexto = (n: number) => (n === 1 ? "1 lançamento" : `${n.toLocaleString("pt-BR")} lançamentos`)

/** A data do depósito é o dia: o carimbo chega à meia-noite UTC e no fuso viraria o dia anterior. */
const dia = (v: unknown) => (typeof v === "string" && v ? formatarData(v.slice(0, 10)) : "—")

function rotuloDe(tipo: unknown, ano: unknown, mes: unknown): string {
  return ["Remessa", tipo, mes && ano ? `${mes}/${ano}` : ano].filter(Boolean).join(" ")
}

export async function historicoDasReceitas(p: {
  remessaId?: string | null
  pagina: number
  porPagina: number
}): Promise<{ eventos: EventoReceitas[]; total: number; disponivel: boolean }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let q = admin
    .from("filiacao_recebe_historico")
    .select("id, remessa_id, fonte_pg_id, grupo_empresarial_id, acao, qtd, valor_antes, valor_depois, detalhe, usuario_id, momento", {
      count: "exact",
    })
    .eq("emp_proprietaria_id", emp)
    .order("id", { ascending: false })
  if (p.remessaId) q = q.eq("remessa_id", p.remessaId)
  const de = (p.pagina - 1) * p.porPagina
  const { data, count, error } = await q.range(de, de + p.porPagina - 1)
  if (error) {
    if (esquemaAusente(error)) return { eventos: [], total: 0, disponivel: false }
    throw new Error(mensagemErro(error))
  }
  const linhas = (data ?? []) as Linha[]

  // Nomes: remessas (as citadas em de/para também), fontes, grupos e usuários.
  const idsRemessa = new Set<string>()
  for (const l of linhas) {
    if (l.remessa_id) idsRemessa.add(l.remessa_id)
    for (const k of ["de", "para"]) {
      const v = l.detalhe?.[k]
      if (typeof v === "string") idsRemessa.add(v)
    }
  }
  const idsFonte = [...new Set(linhas.map((l) => l.fonte_pg_id).filter((v): v is string => Boolean(v)))]
  const idsGrupo = [...new Set(linhas.map((l) => l.grupo_empresarial_id).filter((v): v is string => Boolean(v)))]
  const idsUsuario = [...new Set(linhas.map((l) => l.usuario_id).filter((v): v is string => Boolean(v)))]

  const [remessas, excluidas, fontes, grupos, usuarios] = await Promise.all([
    idsRemessa.size
      ? admin.from("filiacao_recebe_remessa").select("id, tipo, ano, mes").in("id", [...idsRemessa])
      : Promise.resolve({ data: [] }),
    // Remessa excluída: o rótulo vem da própria linha de exclusão.
    idsRemessa.size
      ? admin
          .from("filiacao_recebe_historico")
          .select("remessa_id, detalhe")
          .eq("emp_proprietaria_id", emp)
          .eq("acao", "excluiu_remessa")
          .in("remessa_id", [...idsRemessa])
      : Promise.resolve({ data: [] }),
    idsFonte.length
      ? admin.from("empresa").select("id, empresa, nome_fantasia, nome_razao").in("id", idsFonte)
      : Promise.resolve({ data: [] }),
    idsGrupo.length ? admin.from("grupos_empresariais").select("id, nome").in("id", idsGrupo) : Promise.resolve({ data: [] }),
    idsUsuario.length
      ? admin.from("usuarios").select("id, nome_completo, nome_guerra, email").in("id", idsUsuario)
      : Promise.resolve({ data: [] }),
  ])

  const nomeRemessa = new Map<string, string>()
  for (const e of (excluidas.data ?? []) as { remessa_id: string; detalhe: Record<string, unknown> | null }[]) {
    nomeRemessa.set(String(e.remessa_id), `${rotuloDe(e.detalhe?.tipo, e.detalhe?.ano, e.detalhe?.mes)} (excluída)`)
  }
  for (const r of (remessas.data ?? []) as { id: string; tipo: string | null; ano: string | null; mes: string | null }[]) {
    nomeRemessa.set(String(r.id), rotuloDe(r.tipo, r.ano, r.mes))
  }
  const nomeFonte = new Map<string, string>()
  for (const e of (fontes.data ?? []) as Record<string, string | null>[]) {
    nomeFonte.set(String(e.id), e.empresa || e.nome_fantasia || e.nome_razao || "(empresa sem nome)")
  }
  const nomeGrupo = new Map<string, string>()
  for (const g of (grupos.data ?? []) as { id: string; nome: string | null }[]) nomeGrupo.set(String(g.id), g.nome ?? "(grupo)")
  const nomeUsuario = new Map<string, string>()
  for (const u of (usuarios.data ?? []) as Record<string, string | null>[]) {
    nomeUsuario.set(String(u.id), u.nome_completo || u.nome_guerra || u.email || "(usuário)")
  }
  // Lançamento gravado só com CPF (inclusão individual): o nome vem do cadastro.
  const cpfsSemNome = new Set<string>()
  for (const l of linhas) {
    const lin = l.detalhe?.linhas
    if (!Array.isArray(lin)) continue
    for (const b of lin as Record<string, unknown>[]) if (!b.nome && typeof b.cpf === "string") cpfsSemNome.add(b.cpf)
  }
  const nomePorCpf = new Map<string, string>()
  if (cpfsSemNome.size) {
    const { data: cads } = await admin
      .from("filiacoes")
      .select("cpf, nome_completo")
      .eq("emp_proprietaria_id", emp)
      .in("cpf", [...cpfsSemNome])
    for (const c of cads ?? []) if (c.cpf && c.nome_completo) nomePorCpf.set(String(c.cpf), String(c.nome_completo))
  }

  // Cadastro de cada CPF das linhas, para o nome abrir o cadastro.
  const cpfsDasLinhas = new Set<string>()
  for (const l of linhas) {
    const lin = l.detalhe?.linhas
    if (Array.isArray(lin)) for (const b of lin as Record<string, unknown>[]) if (typeof b.cpf === "string") cpfsDasLinhas.add(b.cpf)
  }
  const cadastroPorCpf = await cadastroDosCpfs(cpfsDasLinhas)

  const remessaTexto = (id: unknown) =>
    typeof id === "string" ? (nomeRemessa.get(id) ?? "uma remessa que não existe mais") : "outra remessa"

  const eventos = linhas.map((l): EventoReceitas => {
    const d = l.detalhe ?? {}
    const antes = formatarMoeda(l.valor_antes)
    const depois = formatarMoeda(l.valor_depois)
    let texto: string
    switch (l.acao) {
      case "lancou":
        texto = `Lançou ${qtdTexto(l.qtd)} (${depois})`
        break
      case "apagou":
        texto = `Apagou ${qtdTexto(l.qtd)} (${antes})`
        break
      case "alterou_valor":
        texto =
          l.qtd === 1
            ? `Alterou o valor de um lançamento: ${antes} → ${depois}`
            : `Alterou o valor de ${qtdTexto(l.qtd)}: ${antes} → ${depois}`
        break
      case "moveu":
        texto = d.para
          ? `Moveu ${qtdTexto(l.qtd)} (${antes}) para ${remessaTexto(d.para)}`
          : `Recebeu ${qtdTexto(l.qtd)} (${antes}) vindos de ${remessaTexto(d.de)}`
        break
      case "registrou_deposito":
        texto = `${d.conciliado ? "Conciliou o extrato e registrou" : "Registrou"} um depósito de ${depois}${
          d.data ? ` (data ${dia(d.data)})` : ""
        }`
        break
      case "alterou_deposito":
        texto = `Corrigiu um depósito: ${antes} → ${depois}${
          d.data_antes !== d.data ? ` · data ${dia(d.data_antes)} → ${dia(d.data)}` : ""
        }`
        break
      case "moveu_deposito":
        texto = d.para
          ? `Moveu um depósito de ${antes} para ${remessaTexto(d.para)}`
          : `Recebeu um depósito de ${antes} vindo de ${remessaTexto(d.de)}`
        break
      case "excluiu_deposito":
        texto = `Excluiu um depósito de ${antes}${d.conciliado ? " (desfez a conciliação)" : ""}`
        break
      case "criou_remessa":
        texto = d.automatica ? "Remessa criada automaticamente no início do mês" : "Criou a remessa"
        break
      case "alterou_remessa": {
        const a = (d.antes ?? {}) as Record<string, unknown>
        texto = `Alterou a remessa: ${rotuloDe(a.tipo, a.ano, a.mes)} → ${rotuloDe(d.tipo, d.ano, d.mes)}`
        break
      }
      case "fechou_remessa":
        texto = "Fechou a remessa"
        break
      case "reabriu_remessa":
        texto = "Reabriu a remessa"
        break
      case "excluiu_remessa":
        texto = "Excluiu a remessa"
        break
      default:
        texto = l.acao
    }
    const brutas = Array.isArray(d.linhas) ? (d.linhas as Record<string, unknown>[]) : []
    return {
      id: Number(l.id),
      momento: l.momento,
      usuario: l.usuario_id ? (nomeUsuario.get(l.usuario_id) ?? "(usuário)") : null,
      remessaId: l.remessa_id,
      remessa: l.remessa_id ? (nomeRemessa.get(l.remessa_id) ?? "Remessa que não existe mais") : "—",
      fonte: l.grupo_empresarial_id
        ? `Grupo ${nomeGrupo.get(l.grupo_empresarial_id) ?? ""}`.trim()
        : l.fonte_pg_id
          ? (nomeFonte.get(l.fonte_pg_id) ?? "(fonte)")
          : l.acao.endsWith("remessa")
            ? null
            : "Sem fonte",
      acao: l.acao,
      texto,
      linhas: brutas.map((b) => ({
        nome: typeof b.nome === "string" && b.nome ? b.nome : typeof b.cpf === "string" ? (nomePorCpf.get(b.cpf) ?? null) : null,
        cpf: typeof b.cpf === "string" ? b.cpf : null,
        filiadoId: typeof b.cpf === "string" ? (cadastroPorCpf.get(b.cpf) ?? null) : null,
        valor: b.valor === null || b.valor === undefined ? null : Number(b.valor),
        ...(b.antes !== undefined ? { antes: b.antes === null ? null : Number(b.antes) } : {}),
      })),
    }
  })

  return { eventos, total: count ?? 0, disponivel: true }
}
