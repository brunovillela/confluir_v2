import "server-only"

import { esquemaAusente } from "@/lib/db/comum"
import { listarAcessos } from "@/lib/db/acessos"
import { segundoFatorAtivo } from "@/lib/db/acessos-mfa"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * DUAS ETAPAS OBRIGATÓRIAS PARA OS ADMINISTRADORES (Gestão › Usuários,
 * 03/12/2026). A entidade liga e o proxy passa a mandar o administrador sem
 * aplicativo autenticador para Segurança da conta antes de qualquer tela do
 * painel (src/proxy.ts; critério em lib/mfa.ts → ehAdministrador).
 */

export type ConfigSeguranca = { disponivel: boolean; exigir2faAdmins: boolean }

export async function configSeguranca(): Promise<ConfigSeguranca> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("acessos_seguranca_config")
    .select("exigir_2fa_admins")
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) return { disponivel: !esquemaAusente(error), exigir2faAdmins: false }
  return { disponivel: true, exigir2faAdmins: data?.exigir_2fa_admins === true }
}

export async function salvarConfigSeguranca(exigir: boolean, usuarioId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const antes = await configSeguranca()
  const { error } = await admin
    .from("acessos_seguranca_config")
    .upsert(
      { emp_proprietaria_id: emp, exigir_2fa_admins: exigir, atualizado_por: usuarioId, updated_at: new Date().toISOString() },
      { onConflict: "emp_proprietaria_id" }
    )
  if (error) return { erro: esquemaAusente(error) ? "A opção ainda está sendo instalada. Tente de novo em alguns minutos." : `Falha ao salvar: ${mensagemErro(error)}` }
  if (antes.exigir2faAdmins !== exigir) {
    await admin.from("gestao_eventos").insert({
      emp_proprietaria_id: emp,
      usuario_id: usuarioId,
      area: "acessos",
      acao: "exigir_2fa_admins",
      detalhe: exigir ? "passou a exigir" : "deixou de exigir",
    })
  }
  return {}
}

export type AdministradorFator = { usuarioId: string; nome: string; ativo: boolean | null }

/** Administradores com login e a situação do aplicativo autenticador de cada um. */
export async function administradoresEFatores(): Promise<AdministradorFator[]> {
  const acessos = await listarAcessos()
  const admins = acessos.filter((a) => a.ehAdmin && a.usuarioId && a.temLogin && !a.contaFuncao).slice(0, 50)
  const fatores = await Promise.all(admins.map((a) => segundoFatorAtivo(a.usuarioId!).catch(() => null)))
  return admins
    .map((a, i) => ({ usuarioId: a.usuarioId!, nome: a.nome ?? "sem nome", ativo: fatores[i] }))
    .sort((x, y) => Number(x.ativo === true) - Number(y.ativo === true) || x.nome.localeCompare(y.nome, "pt-BR"))
}
