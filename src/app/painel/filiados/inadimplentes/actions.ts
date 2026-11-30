"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { cpfConfiavel, grafiasDoCpf } from "@/lib/cpf"
import { hojeSP } from "@/lib/db/comum"
import { concederSuspensao, revogarSuspensao } from "@/lib/db/filiacao-direitos"
import { invalidarCacheInadimplencia } from "@/lib/db/filiacao-inadimplencia"
import { formatarData } from "@/lib/formato"
import { MOTIVOS_SEM_DESCONTO, motivoSemDesconto, PRAZOS_SEM_DESCONTO, PREFIXO_SEM_DESCONTO } from "@/lib/sem-desconto"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

const PAGINA = "/painel/filiados/inadimplentes"
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function voltar(params: Record<string, string>): never {
  revalidatePath(PAGINA)
  redirect(`${PAGINA}?${new URLSearchParams(params)}#sem-desconto`)
}

function somarDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Nota no prontuário de cada cadastro ativo da pessoa. */
async function anotar(cpf: string, descricao: string, usuarioId: string) {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from("filiacoes")
    .select("id")
    .eq("emp_proprietaria_id", emp)
    .in("cpf", grafiasDoCpf(cpf))
    .not("filiacao_excluida", "is", true)
  const agora = new Date().toISOString()
  const linhas = (data ?? []).map((f) => ({
    emp_proprietaria_id: emp,
    filiacao_id: String(f.id),
    data: agora,
    tipo: "Filiação",
    descricao,
    diretor_funcionario_id: usuarioId,
    created_at: agora,
    modified_at: agora,
  }))
  if (linhas.length) await admin.from("filiacao_prontuario").insert(linhas)
}

/**
 * Registra o acompanhamento de quem está na relação sem desconto: o motivo e
 * a data para rever. Vira efeito suspensivo de inadimplência com prazo (o
 * mesmo registro da tela de Configurações de filiação), e o anterior do mesmo
 * tipo, se houver, é substituído. Vencido o prazo, se a pessoa continuar sem
 * desconto, ela volta para "A acompanhar".
 */
export async function registrarAcompanhamentoAction(formData: FormData) {
  const sessao = await requirePermissao("filiacao_gestao")
  const usuarioId = sessao.usuario.id as string
  const cpf = cpfConfiavel(String(formData.get("cpf") ?? ""))
  const motivo = String(formData.get("motivo") ?? "")
  const dias = Number(formData.get("dias"))
  const observacao = String(formData.get("observacao") ?? "").trim().slice(0, 200) || null
  if (!cpf) voltar({ erroSemDesconto: "CPF inválido." })
  if (!(MOTIVOS_SEM_DESCONTO as readonly string[]).includes(motivo)) voltar({ erroSemDesconto: "Escolha o motivo." })
  if (!(PRAZOS_SEM_DESCONTO as readonly number[]).includes(dias)) voltar({ erroSemDesconto: "Escolha quando rever." })

  // Substitui o acompanhamento anterior em vigor (não acumula).
  const admin = await createAdminClient()
  const { data: anteriores } = await admin
    .from("filiacao_suspensoes")
    .select("id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("escopo", "inadimplencia")
    .in("cpf", grafiasDoCpf(cpf))
    .is("revogada_em", null)
    .like("motivo", `${PREFIXO_SEM_DESCONTO}%`)
  for (const a of anteriores ?? []) await revogarSuspensao(String(a.id), usuarioId)

  const ate = somarDias(hojeSP(), dias)
  const { erro } = await concederSuspensao({
    cpf,
    escopo: "inadimplencia",
    alvo: null,
    motivo: motivoSemDesconto(motivo, observacao),
    vigenciaAte: ate,
    usuarioId,
  })
  if (erro) voltar({ erroSemDesconto: `Não foi possível registrar: ${erro}` })
  await anotar(
    cpf,
    `Na relação da empresa sem desconto — acompanhamento registrado: ${motivo}${observacao ? ` (${observacao})` : ""}. Rever em ${formatarData(ate)}.`,
    usuarioId
  )
  invalidarCacheInadimplencia(await tenantAtual())
  voltar({ okSemDesconto: `Acompanhamento registrado. Rever em ${formatarData(ate)}.` })
}

/** Encerra o acompanhamento (a situação se resolveu ou foi registrada por engano). */
export async function encerrarAcompanhamentoAction(formData: FormData) {
  const sessao = await requirePermissao("filiacao_gestao")
  const usuarioId = sessao.usuario.id as string
  const id = String(formData.get("id") ?? "")
  const cpf = cpfConfiavel(String(formData.get("cpf") ?? ""))
  if (!UUID.test(id) || !cpf) voltar({ erroSemDesconto: "Acompanhamento inválido." })
  const { erro } = await revogarSuspensao(id, usuarioId)
  if (erro) voltar({ erroSemDesconto: `Não foi possível encerrar: ${erro}` })
  await anotar(cpf, "Na relação da empresa sem desconto — acompanhamento encerrado.", usuarioId)
  invalidarCacheInadimplencia(await tenantAtual())
  voltar({ okSemDesconto: "Acompanhamento encerrado." })
}
