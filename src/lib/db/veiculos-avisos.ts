import "server-only"

import { avisar, soResponsaveis, usuariosComPermissao } from "@/lib/db/avisos"
import { texto } from "@/lib/db/comum"
import { contextoDoTenant } from "@/lib/db/comunicacao-mensagens"
import {
  situacaoDosPlanos,
  vencimentoDoPlano,
  type SituacaoPlano,
} from "@/lib/db/veiculos-manutencoes"
import { createServiceClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Aviso ATIVO das preventivas da frota (cron diário, /api/veiculos/preventivas/tick).
 *
 * As telas já mostravam a revisão próxima ou vencida — mas só para quem abria
 * Manutenções ou a página do veículo. Aqui a gestão da frota (permissão
 * `veiculos_gestao`, direta ou por perfil) recebe por e-mail, Telegram e
 * celular — fora do sino: é pendência, e fica na caixa de entrada:
 *
 * - uma vez quando a preventiva entra na janela de alerta (se aproximando);
 * - uma vez quando vence.
 *
 * O texto do aviso é estável enquanto a base do plano não muda (nomeia o
 * vencimento, "20/10/2026 ou aos 60.000 km", e não "faltam N dias"): ele é a
 * chave em avisos_entregas, e repetir o mesmo texto para a mesma pessoa é o
 * que se evita.
 * Registrada a manutenção, o vencimento seguinte muda o texto e o ciclo recomeça.
 */

export async function tenantsComPreventivas(): Promise<string[]> {
  const svc = createServiceClient()
  const { data, error } = await svc
    .from("veiculos_manutencao_planos")
    .select("emp_proprietaria_id")
    .not("ativo", "is", false)
  if (error) return []
  return [...new Set((data ?? []).map((p) => texto(p.emp_proprietaria_id)).filter((v): v is string => Boolean(v)))]
}

export function textoAvisoPreventiva(s: SituacaoPlano): string {
  const quando = vencimentoDoPlano(s)
  return (
    `${s.vencido ? "Revisão preventiva vencida" : "Revisão preventiva se aproximando"} — ` +
    `${s.veiculoRotulo}: ${s.plano.descricao}` +
    (quando ? ` (prevista para ${quando})` : "") +
    "."
  )
}

export async function avisarPreventivas(tenantId: string): Promise<{ alertas: number; enviados: number }> {
  const svc = createServiceClient()
  const { ativo, linhas } = await situacaoDosPlanos(undefined, { admin: svc, emp: tenantId })
  const alertas = ativo ? linhas.filter((l) => l.vencido || l.proximo) : []
  if (alertas.length === 0) return { alertas: 0, enviados: 0 }

  const amb = { client: svc, tenantId, contexto: await contextoDoTenant(tenantId, svc) }
  const gestores = await soResponsaveis(await usuariosComPermissao("veiculos_gestao", [], amb), "preventivas", amb)
  if (gestores.length === 0) return { alertas: alertas.length, enviados: 0 }

  let enviados = 0
  for (const s of alertas) {
    const aviso = textoAvisoPreventiva(s)
    // Pendência (caixa de entrada → "Revisões preventivas da frota"): sai por
    // e-mail, Telegram e celular, nunca no sino. A chave é o texto estável —
    // uma vez por vencimento, por pessoa.
    enviados += await avisar(
      gestores,
      {
        texto: aviso,
        link: `/painel/veiculos/${s.plano.veiculo_id}`,
        evento: "veiculos_manutencao",
        assunto: s.vencido ? "Revisão preventiva vencida" : "Revisão preventiva se aproximando",
        chaveEntrega: aviso,
      },
      amb
    )
  }
  return { alertas: alertas.length, enviados }
}

/**
 * Solicitações de veículo que passaram da data sem retirada viram "expirada"
 * (29/11/2026). Antes ficavam para sempre na fila da recepção, no contador de
 * pendentes e no seletor da saída. Vale a data de retorno (ou a de retirada,
 * sem retorno) já ter passado inteira — no fuso de Brasília. Roda no tick
 * diário, para todas as entidades de uma vez.
 */
export async function expirarSolicitacoesVencidas(): Promise<number> {
  const svc = createServiceClient()
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
  const { data, error } = await svc
    .from("veiculos_agendamentos")
    .update({ situacao: "expirada", updated_at: new Date().toISOString() })
    .in("situacao", ["solicitada", "atendida"])
    .or(`data_retorno.lt.${hoje},and(data_retorno.is.null,data_retirada.lt.${hoje})`)
    .select("id")
  if (error) throw new Error(`Falha ao expirar solicitações: ${mensagemErro(error)}`)
  return (data ?? []).length
}

// ── Carro que não voltou na previsão (29/11/2026) ──────────────────────────

/** Atraso em dias em que o aviso sai: 1, 3, 7 e depois toda semana. */
export function diaDeAvisarAtraso(dias: number): boolean {
  return dias === 1 || dias === 3 || dias === 7 || (dias > 7 && dias % 7 === 0)
}

const hojeBrasilia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
const br = (iso: string) => iso.split("-").reverse().join("/")

/** Entidades com algum carro na rua e a previsão de retorno já passada. */
export async function tenantsComRetornoAtrasado(): Promise<string[]> {
  const svc = createServiceClient()
  const { data, error } = await svc
    .from("veiculos_ultima_movimentacao")
    .select("emp_proprietaria_id")
    .is("data_devolucao", null)
    .lt("previsao_retorno", hojeBrasilia())
  if (error) return []
  return [...new Set((data ?? []).map((m) => texto(m.emp_proprietaria_id)).filter((v): v is string => Boolean(v)))]
}

/**
 * O carro saiu com previsão de retorno e não voltou: avisa o condutor (sino,
 * e Telegram/e-mail se ele quiser) e a recepção/gestão da frota (pendência).
 * Sai no 1º, 3º e 7º dia de atraso e depois uma vez por semana, até a
 * devolução ser registrada. Só a saída que é a situação atual de um carro
 * ativo conta (saída antiga que o legado nunca fechou, não).
 */
export async function avisarRetornosAtrasados(tenantId: string): Promise<{ atrasados: number; enviados: number }> {
  const svc = createServiceClient()
  const hoje = hojeBrasilia()
  const { data } = await svc
    .from("veiculos_ultima_movimentacao")
    .select("id, veiculo_id, condutor_id, previsao_retorno, destino")
    .eq("emp_proprietaria_id", tenantId)
    .is("data_devolucao", null)
    .lt("previsao_retorno", hoje)
  const abertas = (data ?? []) as Record<string, unknown>[]
  if (abertas.length === 0) return { atrasados: 0, enviados: 0 }

  const veiculoIds = abertas.map((m) => String(m.veiculo_id))
  const condutorIds = [...new Set(abertas.map((m) => texto(m.condutor_id)).filter((v): v is string => Boolean(v)))]
  const [{ data: carros }, { data: pessoas }] = await Promise.all([
    svc.from("veiculos").select("id, placa, marca_modelo, inativo").in("id", veiculoIds),
    condutorIds.length
      ? svc.from("usuarios").select("id, nome_completo, nome_guerra, email").in("id", condutorIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ])
  const carro = new Map((carros ?? []).map((c) => [String(c.id), c as Record<string, unknown>]))
  const pessoa = new Map((pessoas ?? []).map((p) => [String(p.id), p as Record<string, unknown>]))

  const amb = { client: svc, tenantId, contexto: await contextoDoTenant(tenantId, svc) }
  const equipe = await usuariosComPermissao("veiculos_recepcao", ["veiculos_gestao"], amb)

  let atrasados = 0
  let enviados = 0
  for (const m of abertas) {
    const c = carro.get(String(m.veiculo_id))
    if (!c || c.inativo === true) continue
    const previsao = String(m.previsao_retorno).slice(0, 10)
    const dias = Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${previsao}T12:00:00Z`)) / 86_400_000)
    atrasados++
    if (!diaDeAvisarAtraso(dias)) continue
    const rotulo = [texto(c.placa), texto(c.marca_modelo)].filter(Boolean).join(" · ") || "o veículo"
    const atraso = `${dias} dia${dias === 1 ? "" : "s"}`
    const p = m.condutor_id ? pessoa.get(String(m.condutor_id)) : undefined
    const nome = p ? (texto(p.nome_guerra) ?? texto(p.nome_completo)) : null

    if (p) {
      enviados += await avisar(
        [{ id: String(p.id), nome: texto(p.nome_completo) ?? texto(p.nome_guerra), email: texto(p.email), permissoes: {} }],
        {
          texto: `O ${rotulo} devia ter voltado em ${br(previsao)} (há ${atraso}). Se já devolveu, avise a recepção para registrar; se precisa de mais tempo, combine uma nova data com ela.`,
          link: "/painel",
          evento: "veiculo_retorno_atrasado",
          assunto: `Previsão de retorno do ${texto(c.placa) ?? "veículo"} vencida`,
          umaVezPorDia: true,
        },
        amb
      )
    }
    if (equipe.length) {
      enviados += await avisar(
        equipe,
        {
          texto: `${rotulo} não voltou: a previsão de retorno era ${br(previsao)} (há ${atraso})${nome ? `, com ${nome}` : ""}${texto(m.destino) ? ` — destino: ${texto(m.destino)}` : ""}. Registre a devolução ou combine uma nova data.`,
          link: `/painel/veiculos/${String(m.veiculo_id)}/movimentacao`,
          evento: "veiculos_retorno_recepcao",
          assunto: `Veículo ${texto(c.placa) ?? ""} não voltou na previsão`.replace("  ", " "),
          chaveEntrega: `retorno:${String(m.id)}:${hoje}`,
        },
        amb
      )
    }
  }
  return { atrasados, enviados }
}
