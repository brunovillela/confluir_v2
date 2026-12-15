"use server"

import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { redirect, RedirectType } from "next/navigation"

import { ROTA_PRIMEIRO_ACESSO, voltarDoFormulario } from "@/app/portal/primeiro-acesso/regras"
import { requireSessaoPortal } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { cpfConfiavel } from "@/lib/cpf"
import { definirComunicados } from "@/lib/db/comunicacao-descadastro"
import { atualizarRegistrosDoCpf } from "@/lib/db/filiado-portal"
import { registrarAceiteTermo, termoEmVigor } from "@/lib/db/lgpd"
import { bloqueioDaParte } from "@/lib/db/portal-partes"
import { tenantAtual } from "@/lib/tenant"
import { getVisualizacaoPortal } from "@/lib/visualizacao-filiado"

/**
 * Registra o aceite do termo LGPD (data de hoje e versão aceita em todos os
 * registros do CPF). A versão gravada é a em vigor no servidor — a verdade
 * não vem do cliente —, mas ela tem de ser a mesma que a página mostrou
 * (`termo_id`): se o termo mudou com a página aberta, a pessoa lê a versão
 * nova antes de aceitar (A71).
 *
 * Recusa na visualização pela gestão (a sessão é a de quem visualiza: o
 * aceite iria para a conta DELE) e com o portal em modo de consulta ou fora
 * do ar — a parte em si não se suspende (bloqueioDaParte("lgpd") só confere
 * o portal inteiro). Os comunicados (abaixo) e a exportação dos dados nunca
 * são bloqueados: são direitos do titular.
 *
 * Primeiro acesso: o mesmo formulário serve à página dele, com o campo
 * `voltar` (validado em voltarAoPrimeiroAcesso) — aceito o termo, volta para
 * lá, que segue para o próximo passo ou para o destino. Em qualquer caso a
 * casca é revalidada, para o portão do primeiro acesso sumir na hora.
 */
export async function registrarAceiteLgpd(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  if ((await getVisualizacaoPortal())?.preview) {
    return { erro: "Na visualização pela gestão, só o próprio associado registra o aceite." }
  }
  const bloqueio = await bloqueioDaParte("lgpd")
  if (bloqueio) return { erro: bloqueio }
  const { filiado } = await requireSessaoPortal()
  const voltar = voltarDoFormulario(formData.get("voltar"))

  if (formData.get("li_e_aceito") !== "on") {
    return { erro: "Marque a caixa confirmando a leitura do termo." }
  }

  const termoId = await termoEmVigor("lgpd")
  if (!termoId) {
    return {
      erro: "A entidade ainda não cadastrou o termo de tratamento de dados. Fale com a secretaria.",
    }
  }
  if (String(formData.get("termo_id") ?? "") !== termoId) {
    revalidatePath("/portal/lgpd")
    if (voltar) revalidatePath(ROTA_PRIMEIRO_ACESSO)
    return {
      erro: "O termo foi atualizado enquanto a página estava aberta. Leia a versão em vigor, que já está na tela, e confirme de novo.",
    }
  }

  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date())

  // Consentimento versionado: qual termo, quando, de onde (LGPD art. 8º, §1º).
  // O livro de aceites vem ANTES do cadastro: sem a prova, o aceite não vale —
  // o cadastro fica sem a marca e o portão do primeiro acesso continua. Se o
  // cadastro falhar depois, a nova tentativa só soma uma linha ao livro, que é
  // cumulativo (a página lê a versão aceita primeiro do cadastro).
  const h = await headers()
  const livro = await registrarAceiteTermo({
    cpf: filiado.cpf,
    filiacaoId: filiado.filiacaoId,
    tipo: "lgpd",
    termoId,
    origem: "portal",
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent"),
  })
  if (livro.erro) {
    return { erro: "Não foi possível registrar o aceite agora. Tente de novo daqui a pouco." }
  }

  const erro = await atualizarRegistrosDoCpf(filiado.cpf, {
    tl_lgpd_data: hoje,
    tl_lgpd_id: termoId,
  })
  if (erro) return { erro }

  revalidatePath("/portal/lgpd")
  // O portão do primeiro acesso mora na casca (layout), que não re-renderiza sozinha.
  revalidatePath("/portal", "layout")
  if (voltar) redirect(voltar, RedirectType.replace)
  redirect("/portal/lgpd?salvo=1")
}

/**
 * Liga ou desliga os comunicados da mala direta (todos os registros do CPF).
 * Vem da LGPD ou de Preferências de avisos (A176, `voltar=preferencias`):
 * de lá, a resposta fica na própria página.
 */
export async function alterarComunicadosPortal(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  // Na visualização pela gestão a sessão é a de quem visualiza: gravaria na
  // conta DELE, se ele também tiver acesso ao portal.
  if ((await getVisualizacaoPortal())?.preview) {
    return { erro: "Na visualização pela gestão, só o próprio associado escolhe." }
  }
  const { filiado } = await requireSessaoPortal()
  const cpf = cpfConfiavel(filiado.cpf)
  if (!cpf) return { erro: "Cadastro sem CPF: fale com a secretaria." }
  const receber = formData.get("receber") === "1"
  const r = await definirComunicados({ emp: await tenantAtual(), cpf }, receber, "portal")
  if (r.erro) return { erro: r.erro }
  revalidatePath("/portal/lgpd")
  revalidatePath("/portal/avisos/preferencias")
  if (formData.get("voltar") === "preferencias") {
    return {
      ok: receber
        ? "Pronto: você volta a receber os comunicados por e-mail."
        : "Pronto: você não recebe mais os comunicados por e-mail.",
    }
  }
  redirect("/portal/lgpd?salvo=comunicados")
}
