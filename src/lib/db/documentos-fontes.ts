import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { hojeSP, lerEmLotes, lerEmLotesPorIds, texto } from "@/lib/db/comum"
import { quePossoElaborar } from "@/lib/db/documentos-acesso"
import { marcaDoTexto } from "@/lib/db/documentos-base"
import { estadoDoTermino, SITUACOES_ABERTAS } from "@/lib/documentos-constantes"
import { mensagemErro } from "@/lib/erro-amigavel"
import { corpoEmTexto } from "@/lib/oficio-formatacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * FONTE ALTERADA: o trecho que sustenta uma parte do documento mudou ou saiu
 * de vigor depois de citado. Nada é gravado quando a fonte muda: compara-se, na
 * hora, a marca guardada na citação com o texto de hoje. O aviso some quando a
 * parte é refeita com a fonte nova ou quando alguém confere que o texto
 * continua valendo. Citação antiga, sem a marca, não entra.
 */

type Linha = Record<string, unknown>
const um = (v: unknown): Linha | null => (Array.isArray(v) ? ((v[0] as Linha) ?? null) : ((v as Linha) ?? null))

export type FonteAlterada = {
  documentoId: string
  versaoId: string
  restrito: boolean
  trecho: string
  rotulo: string
  /** Como a fonte está agora. Se mudar de novo depois da conferência, o aviso volta. */
  estado: string
  motivo: string
}

export async function fontesAlteradas(client: SupabaseClient, emp: string, documentoId?: string): Promise<FonteAlterada[]> {
  const citacoes = await lerEmLotes<Linha>((de, ate) => {
    let q = client
      .from("fa_documentos_citacoes")
      .select(
        "id, versao_id, rotulo, trecho, marca, versao:fa_documentos_versao!fa_documentos_citacoes_versao_fkey!inner(documento_id, situacao, documento:fa_documentos!fa_documentos_versao_documento_fkey!inner(situacao, restrito))"
      )
      .eq("emp_proprietaria_id", emp)
      .not("trecho", "is", null)
      .in("versao.situacao", ["vigente", ...SITUACOES_ABERTAS])
      .eq("versao.documento.situacao", "ativo")
    if (documentoId) q = q.eq("versao.documento_id", documentoId)
    return q.order("id").range(de, ate)
  })
  if (citacoes.length === 0) return []
  // Com revisão aberta, é nela que se resolve; a vigente já está sendo trocada.
  const docIds = [...new Set(citacoes.map((c) => String(um(c.versao)!.documento_id)))]
  const abertas = await lerEmLotesPorIds<Linha>(docIds, (f, de, ate) =>
    client.from("fa_documentos_versao").select("id, documento_id").in("documento_id", f).in("situacao", SITUACOES_ABERTAS).order("id").range(de, ate)
  )
  const comAberta = new Set(abertas.map((v) => String(v.documento_id)))
  const usadas = citacoes.filter((c) => um(c.versao)!.situacao !== "vigente" || !comAberta.has(String(um(c.versao)!.documento_id)))

  const partes = usadas.map((c) => String(c.trecho).split(":"))
  const ids = (tipo: string) => [...new Set(partes.filter((p) => p[0] === tipo).map((p) => p[1]))]
  const versaoIds = [...new Set([...ids("pagina"), ...ids("parte")])]
  const [versoes, acordos, clausulas, deliberacoes, conferidas] = await Promise.all([
    lerEmLotesPorIds<Linha>(versaoIds, (f, de, ate) =>
      client
        .from("fa_documentos_versao")
        .select("id, documento_id, documento:fa_documentos!fa_documentos_versao_documento_fkey(situacao)")
        .eq("emp_proprietaria_id", emp)
        .in("id", f)
        .order("id")
        .range(de, ate)
    ),
    lerEmLotesPorIds<Linha>(ids("clausula"), (f, de, ate) =>
      client.from("acordo_coletivo").select("id, situacao, vigencia_fim").eq("emp_proprietaria_id", emp).in("id", f).order("id").range(de, ate)
    ),
    lerEmLotesPorIds<Linha>(ids("clausula"), (f, de, ate) =>
      client.from("acordo_clausulas").select("id, acordo_id, ordem, titulo, texto").eq("emp_proprietaria_id", emp).in("acordo_id", f).order("id").range(de, ate)
    ),
    lerEmLotesPorIds<Linha>(ids("deliberacao"), (f, de, ate) =>
      client.from("reuniao_deliberacao").select("id, assunto, texto, sigilo, situacao").eq("emp_proprietaria_id", emp).in("id", f).order("id").range(de, ate)
    ),
    lerEmLotesPorIds<Linha>(docIds, (f, de, ate) =>
      client.from("fa_documentos_fontes_conferidas").select("id, documento_id, trecho, estado").eq("emp_proprietaria_id", emp).in("documento_id", f).order("id").range(de, ate)
    ),
  ])
  const fonteDocs = [...new Set(versoes.map((v) => String(v.documento_id)))]
  const vigentes = await lerEmLotesPorIds<Linha>(fonteDocs, (f, de, ate) =>
    client
      .from("fa_documentos_versao")
      .select("id, documento_id, vigencia_termino, sem_vigencia")
      .eq("situacao", "vigente")
      .in("documento_id", f)
      .order("id")
      .range(de, ate)
  )
  const partesVigentes = await lerEmLotesPorIds<Linha>(
    ids("parte").length ? vigentes.map((v) => String(v.id)) : [],
    (f, de, ate) => client.from("fa_documentos_partes").select("id, versao_id, chave, texto, omitida").in("versao_id", f).order("id").range(de, ate)
  )

  const hoje = hojeSP()
  const fora = (chave: string, motivo: string) => ({ estado: `fora:${chave}`, motivo })
  const mudou = (marca: string, motivo: string) => ({ estado: `texto:${marca}`, motivo })
  const conferir = (c: Linha): { estado: string; motivo: string } | null => {
    const [tipo, id, resto] = String(c.trecho).split(":")
    if (tipo === "pagina" || tipo === "parte") {
      const v = versoes.find((x) => x.id === id)
      if (!v) return fora("removida", "A fonte não existe mais.")
      const vigente = vigentes.find((x) => x.documento_id === v.documento_id)
      if (um(v.documento)?.situacao !== "ativo" || !vigente) return fora("documento", "O documento usado como fonte saiu de uso.")
      if (tipo === "pagina") {
        if (vigente.id !== id) return { estado: `versao:${vigente.id}`, motivo: "O documento usado como fonte tem uma versão nova." }
        return estadoDoTermino(texto(vigente.vigencia_termino), vigente.sem_vigencia === true, hoje) === "vencida"
          ? fora("vencida", "A vigência do documento usado como fonte terminou.")
          : null
      }
      const p = partesVigentes.find((x) => x.versao_id === vigente.id && x.chave === resto)
      if (!p || p.omitida === true) return fora("parte", "O documento usado como fonte não tem mais esta parte.")
      const marca = marcaDoTexto(corpoEmTexto(texto(p.texto)))
      return marca === c.marca ? null : mudou(marca, "O texto da fonte mudou.")
    }
    if (tipo === "clausula") {
      const a = acordos.find((x) => x.id === id)
      if (!a) return fora("removida", "A fonte não existe mais.")
      const fim = texto(a.vigencia_fim)?.slice(0, 10)
      if (a.situacao !== "vigente" || (fim && fim < hoje)) return fora("acordo", "O acordo não está mais em vigor.")
      const doAcordo = clausulas
        .filter((x) => x.acordo_id === id)
        .map((x) => ({ ordem: String(x.ordem), marca: marcaDoTexto([texto(x.titulo), texto(x.texto)].filter(Boolean).join("\n")) }))
      // A cláusula pode ter mudado de lugar sem mudar o texto.
      if (doAcordo.some((x) => x.marca === c.marca)) return null
      const agora = doAcordo.find((x) => x.ordem === resto)
      return agora ? mudou(agora.marca, "O texto da cláusula mudou.") : fora("clausula", "A cláusula não existe mais.")
    }
    if (tipo === "deliberacao") {
      const d = deliberacoes.find((x) => x.id === id)
      if (!d) return fora("removida", "A fonte não existe mais.")
      if (d.situacao === "cancelada") return fora("cancelada", "A deliberação foi cancelada.")
      if (d.sigilo !== "livre") return fora("sigilo", "A deliberação não pode mais ser usada como fonte.")
      const marca = marcaDoTexto([texto(d.assunto), texto(d.texto)].filter(Boolean).join("\n"))
      return marca === c.marca ? null : mudou(marca, "O texto da deliberação mudou.")
    }
    return null
  }

  const jaConferidas = new Set(conferidas.map((x) => [x.documento_id, x.trecho, x.estado].join("|")))
  const saida = new Map<string, FonteAlterada>()
  for (const c of usadas) {
    const r = conferir(c)
    if (!r) continue
    const v = um(c.versao)!
    const docId = String(v.documento_id)
    const chave = [docId, c.trecho, r.estado].join("|")
    if (jaConferidas.has(chave) || saida.has(chave)) continue
    saida.set(chave, { documentoId: docId, versaoId: String(c.versao_id), restrito: um(v.documento)?.restrito === true, trecho: String(c.trecho), rotulo: String(c.rotulo), ...r })
  }
  return [...saida.values()]
}

/** Documentos com fonte alterada que a pessoa pode rever. A Caixa de entrada conta daqui e a aba "Fonte alterada" lista daqui. */
export async function documentosComFonteAlterada(client: SupabaseClient, emp: string, usuarioId: string): Promise<Set<string>> {
  return quePossoElaborar(client, emp, usuarioId, await fontesAlteradas(client, emp))
}

/** A pessoa leu a fonte nova e o texto do documento continua valendo. */
export async function conferirFonte(documentoId: string, trecho: string, estado: string, usuarioId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const f = (await fontesAlteradas(admin, emp, documentoId)).find((x) => x.trecho === trecho)
  if (!f) return {}
  // A tela mostrava outra mudança: quem clicou não viu a de agora.
  if (f.estado !== estado) return { erro: "A fonte mudou de novo. Recarregue a página e confira." }
  const { error } = await admin.rpc("fa_documento_conferir_fonte", {
    p_emp: emp,
    p_documento: documentoId,
    p_usuario: usuarioId,
    p_trecho: f.trecho,
    p_estado: f.estado,
    p_rotulo: f.rotulo,
  })
  return error ? { erro: mensagemErro(error) } : {}
}
