import "server-only"

import { grafiasDoCpf } from "@/lib/cpf"
import { hojeSP, texto } from "@/lib/db/comum"
import {
  CONDICAO_COLETIVA,
  CONDICOES_EM_PROCESSO,
  ORDEM_DESFILIACAO,
  ORDEM_FILIACAO,
  ORDEM_FILIACAO_COLETIVA,
} from "@/lib/filiacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Acompanhamento no portal para quem está EM PROCESSO (revisão da Filiação,
 * item 24): filiação, filiação coletiva ou desfiliação em andamento, sem
 * cadastro Ativo. O portal completo continua só para Ativo; aqui a pessoa vê
 * a etapa em que está, o que falta e quem age, desiste da coletiva no prazo
 * e fala com a entidade pelo atendimento.
 */

export type Trilha = "filiacao" | "filiacao_coletiva" | "desfiliacao"

export type ProcessoDaPessoa = {
  filiacaoId: string
  trilha: Trilha
  condicao: string
  /** Desde quando está nesta etapa (null = cadastro antigo, sem a data). */
  desde: string | null
  etapas: { nome: string; rotulo: string }[]
  /** Índice da etapa atual em `etapas`. */
  indice: number
  /** O que acontece nesta etapa e quem age. */
  explicacao: string
  /** Filiação coletiva: último dia para desistir (AAAA-MM-DD). */
  prazoDesistencia: string | null
  podeDesistir: boolean
}

/** O rótulo da etapa para quem não conhece o jargão das condições. */
const ROTULO: Record<string, string> = {
  "Aguarda ficha assinada": "Ficha assinada",
  "Filiação não informada à fonte": "Entidade informa a empresa",
  "Filiação aguarda fonte": "Empresa começa o desconto",
  "Em processo de filiação coletiva": "Prazo de desistência",
  Ativo: "Filiação ativa",
  "Desfiliação não informada à fonte": "Entidade avisa a empresa",
  "Desfiliação aguarda fonte": "Empresa encerra o desconto",
  Inativo: "Desfiliação concluída",
}

const EXPLICACAO: Record<string, string> = {
  "Aguarda ficha assinada":
    "Falta a ficha de filiação assinada. Se você começou a ficha online, conclua a assinatura pelo link que recebeu por e-mail; se preferir, fale com a entidade abaixo.",
  "Filiação não informada à fonte":
    "Sua ficha foi recebida e aprovada. Agora a entidade informa a sua empresa para que o desconto da mensalidade comece. Você não precisa fazer nada.",
  "Filiação aguarda fonte":
    "A entidade já informou a sua empresa. Falta a empresa começar o desconto: quando ele aparecer na relação enviada pela empresa, a sua filiação fica ativa e o portal completo abre para você.",
  "Em processo de filiação coletiva":
    "A assembleia aprovou a filiação coletiva e você foi incluído(a). Se não quiser ser filiado(a), desista até o fim do prazo, sem precisar justificar. Depois do prazo, a entidade informa a empresa para começar o desconto.",
  "Desfiliação não informada à fonte":
    "Seu pedido de desfiliação foi registrado. Agora a entidade avisa a sua empresa para encerrar o desconto da mensalidade. Você não precisa fazer nada.",
  "Desfiliação aguarda fonte":
    "A entidade já avisou a sua empresa. Falta a empresa encerrar o desconto, o que depende do fechamento da folha dela. Se o desconto continuar depois do próximo contracheque, fale com a entidade abaixo.",
}

function trilhaDe(condicao: string, coletiva: boolean): Trilha {
  if ((ORDEM_DESFILIACAO as string[]).includes(condicao)) return "desfiliacao"
  if (condicao === CONDICAO_COLETIVA || (coletiva && (ORDEM_FILIACAO_COLETIVA as string[]).includes(condicao))) {
    return "filiacao_coletiva"
  }
  return "filiacao"
}

const ETAPAS: Record<Trilha, readonly string[]> = {
  filiacao: ORDEM_FILIACAO,
  filiacao_coletiva: ORDEM_FILIACAO_COLETIVA,
  desfiliacao: ORDEM_DESFILIACAO,
}

export async function processosDaPessoa(cpf: string): Promise<ProcessoDaPessoa[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacoes")
    .select("id, filiacao_condicao, condicao_desde, filiacao_coletiva_prazo, filiacao_coletiva_id")
    .in("cpf", grafiasDoCpf(cpf))
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("filiacao_excluida", "is", true)
    .order("condicao_desde", { ascending: false, nullsFirst: false })
  const hoje = hojeSP()
  return (data ?? [])
    .filter((f) => CONDICOES_EM_PROCESSO.has(String(f.filiacao_condicao ?? "")))
    .map((f) => {
      const condicao = String(f.filiacao_condicao)
      const trilha = trilhaDe(condicao, Boolean(texto(f.filiacao_coletiva_id)))
      const etapas = ETAPAS[trilha].map((nome) => ({ nome, rotulo: ROTULO[nome] ?? nome }))
      const prazo = texto(f.filiacao_coletiva_prazo)?.slice(0, 10) ?? null
      return {
        filiacaoId: String(f.id),
        trilha,
        condicao,
        desde: texto(f.condicao_desde),
        etapas,
        indice: Math.max(0, etapas.findIndex((e) => e.nome === condicao)),
        explicacao: EXPLICACAO[condicao] ?? "",
        prazoDesistencia: condicao === CONDICAO_COLETIVA ? prazo : null,
        podeDesistir: condicao === CONDICAO_COLETIVA && (!prazo || prazo >= hoje),
      }
    })
}
