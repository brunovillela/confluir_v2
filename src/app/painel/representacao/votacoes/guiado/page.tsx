import type { Metadata } from "next"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { MODALIDADES, type Modalidade } from "@/lib/assembleias-constantes"
import { requirePermissao } from "@/lib/auth"
import {
  dadosApuracao,
  listarRodadasDaCampanha,
  obterCampanha,
  validarEdicaoPerguntas,
} from "@/lib/db/assembleias"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { resumoAvisoAptos } from "@/lib/db/votacao-aviso"
import { rodadaParaGuiado } from "@/lib/db/votacao-guiado"
import { etapaParaRetomar, etapaValida, type EtapaGuiado } from "@/lib/votacao-guiado"

import { TrilhaVotacoes } from "../trilha"
import { Assistente } from "./assistente"

export const metadata: Metadata = { title: "Cadastro guiado de votação — Confluir" }

type Params = {
  campanha?: string
  rodada?: string
  etapa?: string
  tipos?: string
  assembleia?: string
}

/**
 * Cadastro guiado de campanha, rodada, perguntas, aptos e assembleias, uma
 * pergunta por tela (Onda 1 de docs/plano-votacoes-cadastro-guiado.md). O
 * estado vive no endereço (?campanha, ?rodada, ?etapa, ?tipos): cada etapa
 * grava na hora, e quem sai no meio retoma de onde parou.
 */
export default async function CadastroGuiadoPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePermissao("assembleias")
  const sp = await searchParams
  const tipos = (sp.tipos ?? "")
    .split(",")
    .filter((t): t is Modalidade => (MODALIDADES as readonly string[]).includes(t))

  const rodada = sp.rodada ? await rodadaParaGuiado(sp.rodada, tipos) : null
  const campanhaId = rodada?.rodada.campanha_id ?? sp.campanha ?? null
  const [campanha, rodadasDaCampanha, fontes] = await Promise.all([
    campanhaId ? obterCampanha(campanhaId) : Promise.resolve(null),
    campanhaId ? listarRodadasDaCampanha(campanhaId) : Promise.resolve([]),
    listarFontesPagadoras(),
  ])

  let etapa: EtapaGuiado =
    etapaValida(sp.etapa) ?? (rodada ? etapaParaRetomar(rodada.pendencias) : campanha ? "rodada-nome" : "tema")
  // Etapa que depende de algo que ainda não existe volta para o começo certo.
  if (!campanha && !["tema", "fontes"].includes(etapa)) etapa = "tema"
  else if (campanha && !rodada && !["tema", "fontes", "seguir", "rodada-nome", "rodada-periodo"].includes(etapa)) {
    etapa = "rodada-nome"
  }

  const [motivoPerguntas, aptos, resultado] = await Promise.all([
    rodada ? validarEdicaoPerguntas(rodada.rodada.id) : Promise.resolve(null),
    rodada && etapa === "aptos-conferencia" ? resumoAvisoAptos(rodada.rodada.id) : Promise.resolve(null),
    rodada && etapa === "resultado" && sp.assembleia ? dadosApuracao(sp.assembleia) : Promise.resolve(null),
  ])

  return (
    <>
      <TrilhaVotacoes folha={{ titulo: "Cadastro guiado", href: "/painel/representacao/votacoes/guiado" }} />
      <CabecalhoPagina titulo="Cadastro guiado">
        Campanha, rodada, perguntas e assembleias, uma pergunta por vez. Cada etapa fica gravada: dá para sair e
        continuar de onde parou.
      </CabecalhoPagina>
      <Assistente
        etapa={etapa}
        tipos={tipos}
        fontes={fontes.map((f) => ({
          id: f.id,
          nome: f.nome_fantasia?.trim() || f.nome_razao?.trim() || "(sem nome)",
          inativa: f.inativa === true,
        }))}
        campanha={
          campanha ? { id: campanha.id, tema: campanha.tema, fonteIds: campanha.fonteIds, rodadas: rodadasDaCampanha.length } : null
        }
        rodada={
          rodada
            ? {
                id: rodada.rodada.id,
                nome: rodada.rodada.nome,
                inicio: rodada.rodada.inicio,
                termino: rodada.rodada.termino,
                temEdital: !!rodada.rodada.edital_url,
                aptos: rodada.rodada.aptos,
              }
            : null
        }
        perguntas={(rodada?.perguntas ?? []).map((p) => ({
          id: p.id,
          pergunta: p.pergunta,
          opcoes: p.opcoes.map((o) => o.opcao_resposta ?? ""),
        }))}
        motivoPerguntas={motivoPerguntas}
        assembleias={(rodada?.assembleias ?? []).map((a) => ({
          id: a.id,
          nome: a.nome,
          descricao: a.descricao,
          modalidade: a.modalidade,
          data_inicio: a.data_inicio,
          data_termino: a.data_termino,
          hora_inicio: a.hora_inicio,
          hora_termino: a.hora_termino,
          somente_filiados: a.somente_filiados,
          voto_em_separado: a.voto_em_separado,
          iniciada: a.iniciada,
          temAta: !!a.ata,
          resultadoLancado: a.resultadoLancado,
        }))}
        pendencias={rodada?.pendencias ?? []}
        aptosResumo={aptos ? { total: aptos.total, semEmail: aptos.semEmail, duplicados: aptos.duplicados } : null}
        resultado={
          resultado && resultado.reuniao
            ? {
                assembleiaId: resultado.id,
                nome: resultado.nome,
                perguntas: resultado.perguntas,
                presentes: resultado.reuniao.presentes,
                temAta: resultado.reuniao.temAta,
                disponivel: resultado.apuracaoDisponivel,
                encerrada: resultado.apuracaoEncerrada,
              }
            : null
        }
      />
    </>
  )
}
