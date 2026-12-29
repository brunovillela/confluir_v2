import "server-only"

import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { obterRevisao } from "@/lib/db/documentos-controlados"
import { texto } from "@/lib/db/comum"
import { regrasDaRevisao } from "@/lib/db/documentos-regras"
import { urlLogo } from "@/lib/db/organizacao"
import { numeroRevisao, rotuloTipo, SELO_VERSAO } from "@/lib/documentos-constantes"
import { nomeDoCargo } from "@/lib/documentos-regras"
import { formatarData } from "@/lib/formato"
import { DocumentoControladoPDF, type DadosDocumentoPDF } from "@/lib/pdf/documento-controlado"
import { logoDataUri } from "@/lib/pdf/logo-pdf"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

const dataSP = (iso: string) => formatarData(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso)))

/** PDF de uma revisão controlada. Quem chama confere antes o acesso da pessoa. */
export async function pdfDaRevisao(versaoId: string): Promise<{ pdf: Buffer; nome: string } | null> {
  const r = await obterRevisao(versaoId)
  if (!r) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [{ data: org }, { data: doc }, { data: revisoes }, regras] = await Promise.all([
    admin.from("empresa").select("nome_razao, nome_fantasia, logomarca").eq("id", emp).maybeSingle(),
    admin.from("fa_documentos").select("situacao").eq("id", r.documentoId).eq("emp_proprietaria_id", emp).maybeSingle(),
    admin
      .from("fa_documentos_versao")
      .select("revisao, motivo, vigente_desde")
      .eq("documento_id", r.documentoId)
      .in("situacao", ["vigente", "substituida"])
      .lte("revisao", r.numero)
      .order("revisao", { ascending: false })
      .limit(200),
    regrasDaRevisao(r.configId),
  ])
  const cargo = nomeDoCargo(regras?.aprova.cargoMaximo ?? "")
  const aprovacao = r.decisoes.find((x) => x.decisao === "aprovada")
  const marcas: Partial<Record<typeof r.situacao, string>> = {
    rascunho: "RASCUNHO",
    em_aprovacao: "EM APROVAÇÃO",
    aguardando_assinatura: "NÃO ASSINADO",
    substituida: doc?.situacao === "obsoleto" ? "OBSOLETO" : "SUBSTITUÍDA",
    descartada: "DESCARTADA",
  }
  const dados: DadosDocumentoPDF = {
    entidade: texto(org?.nome_razao) ?? texto(org?.nome_fantasia),
    logo: await logoDataUri(urlLogo(texto(org?.logomarca))),
    tipo: rotuloTipo(r.tipo),
    titulo: r.titulo,
    codigo: r.codigo,
    revisao: numeroRevisao(r.numero),
    situacao: r.situacao === "substituida" ? "Substituída" : SELO_VERSAO[r.situacao].rotulo,
    vigenteDesde: r.vigenteDesde ? dataSP(r.vigenteDesde) : null,
    departamentos: r.norteador ? null : r.departamentos.map((x) => x.nome),
    rodape: regras?.rodape || null,
    marca: marcas[r.situacao] ?? null,
    partes: r.partes.filter((p) => !(r.norteador && p.omitida)),
    elaborado: r.elaboradoPor ?? r.enviadoPor,
    aprovado: aprovacao
      ? [
          aprovacao.quem && aprovacao.papel === "maximo" && cargo ? `${aprovacao.quem} (${cargo})` : aprovacao.quem,
          aprovacao.emNomeDe ? `em substituição a ${aprovacao.emNomeDe}` : null,
          `em ${dataSP(aprovacao.em)}`,
        ]
          .filter(Boolean)
          .join(", ")
      : null,
    assinado: r.assinatura
      ? [
          r.assinatura.quem && `${r.assinatura.quem} (${r.assinatura.cargo})`,
          r.assinatura.emNomeDe ? `em substituição a ${r.assinatura.emNomeDe}` : null,
          `em ${dataSP(r.assinatura.em)}, eletronicamente`,
        ]
          .filter(Boolean)
          .join(", ")
      : null,
    historico: (revisoes ?? []).map((x) => ({
      revisao: numeroRevisao(Number(x.revisao)),
      data: x.vigente_desde ? dataSP(String(x.vigente_desde)) : "",
      motivo: texto(x.motivo) ?? "Emissão inicial",
    })),
    geradoEm: dataSP(new Date().toISOString()),
  }
  const pdf = await renderToBuffer(createElement(DocumentoControladoPDF, { d: dados }) as Parameters<typeof renderToBuffer>[0])
  const nome = `${(r.codigo ?? "documento").replace(/[^A-Za-z0-9._-]+/g, "-")}-rev${numeroRevisao(r.numero)}.pdf`
  return { pdf, nome }
}
