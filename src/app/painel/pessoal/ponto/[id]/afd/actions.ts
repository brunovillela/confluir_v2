"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { aplicarAfdNaRemessa, criarEspelhoSemBatidas, excluirArquivoAfd, importarAfd, ligarIdentificador } from "@/lib/db/ponto-afd"

/** AFD do relógio de ponto (onda do AFD — 29/11/2026): só a gestão do Pessoal. */
const exigir = () => requirePermissao("pessoal_gestao")
const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim()

function revalidar(remessaId: string) {
  revalidatePath(`/painel/pessoal/ponto/${remessaId}/afd`)
  revalidatePath(`/painel/pessoal/ponto/${remessaId}`)
}

export async function importarAfdAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await exigir()
  const remessaId = t(f, "remessa_id")
  const arquivos = f.getAll("arquivo").filter((a): a is File => a instanceof File && a.size > 0)
  if (!arquivos.length) return { erro: "Escolha o arquivo AFD (.txt) de cada relógio." }
  const oks: string[] = []
  const erros: string[] = []
  for (const a of arquivos) {
    const r = await importarAfd(remessaId, a, String(sessao.usuario.id))
    if (r.erro) erros.push(`${a.name}: ${r.erro}`)
    else oks.push(`${r.ok}${r.avisos?.length ? ` ${r.avisos.join(" ")}` : ""}`)
  }
  revalidar(remessaId)
  if (!oks.length) return { erro: erros.join(" · ") }
  return { ok: [...oks, ...erros.map((e) => `Não importado — ${e}`)].join(" · ") }
}

export async function ligarIdentificadorAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await exigir()
  const r = await ligarIdentificador(t(f, "identificador"), t(f, "tipo"), t(f, "funcionario_id"), String(sessao.usuario.id))
  if (r.erro) return { erro: r.erro }
  revalidar(t(f, "remessa_id"))
  const mantidas = r.mantidas
    ? ` ${r.mantidas} batida(s) de meses com remessa finalizada continuam com quem estavam — para mudá-las, reabra a remessa e ligue de novo.`
    : ""
  return { ok: `Ligado: as batidas deste PIS passam a ser desta pessoa, aqui e nas próximas importações.${mantidas}` }
}

export async function criarEspelhoSemBatidasAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await exigir()
  const remessaId = t(f, "remessa_id")
  const r = await criarEspelhoSemBatidas(remessaId, t(f, "funcionario_id"))
  if (r.erro) return { erro: r.erro }
  revalidar(remessaId)
  return { ok: r.ok }
}

export async function aplicarAfdAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await exigir()
  const remessaId = t(f, "remessa_id")
  const r = await aplicarAfdNaRemessa(remessaId, f.get("recalcular") === "on", String(sessao.usuario.id))
  if (r.erro) return { erro: r.erro }
  revalidar(remessaId)
  revalidatePath("/painel/pessoal/ponto", "layout")
  return { ok: `${r.ok}${r.avisos?.length ? ` Atenção: ${r.avisos.join(" · ")}` : ""}` }
}

/** Exclui o arquivo AFD ainda não aplicado (04/12/2026). */
export async function excluirArquivoAfdAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await exigir()
  const remessaId = t(f, "remessa_id")
  const r = await excluirArquivoAfd(remessaId, t(f, "arquivo_id"))
  if (r.erro) return { erro: r.erro }
  revalidar(remessaId)
  return { ok: r.ok }
}
