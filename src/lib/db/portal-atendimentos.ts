import "server-only"

import { randomUUID } from "node:crypto"

import type { SupabaseClient } from "@supabase/supabase-js"

import {
  ASSUNTOS_ATENDIMENTO,
  ATENDIMENTO_ABERTO,
  ATENDIMENTO_AGUARDANDO_EQUIPE,
  EQUIPE_ATENDIMENTO_GERAL,
  EQUIPE_ATENDIMENTO_SAUDE,
  LEITURA_ATENDIMENTO_GERAL,
  TIPO_DEMANDA_ATENDIMENTO,
  assuntoAtendimento,
  assuntoSigiloso,
  reabrirAte,
  rotuloDias,
  type AssuntoAtendimento,
  type SituacaoAtendimento,
} from "@/lib/atendimento-constantes"
import { ehPedidoDeDesfiliacao, MOTIVO_DESFILIACAO } from "@/app/portal/primeiro-acesso/regras"
import { cpfConfiavel } from "@/lib/cpf"
import { avisar, avisarQuemPode, depoisDaResposta, usuariosComPermissao } from "@/lib/db/avisos"
import { esquemaAusente, hojeSP, lerEmLotes, texto } from "@/lib/db/comum"
import { avisarFiliado } from "@/lib/db/portal-avisos"
import { estadoDaParte, opcoesDaParte } from "@/lib/db/portal-partes"
import { type ContextoEmail } from "@/lib/email"
import { podeAcessar, type Permissoes } from "@/lib/permissoes"
import { opcoesPadrao, type EstadoParte } from "@/lib/portal-partes-constantes"
import { createAdminClient } from "@/lib/supabase/admin"
import type { EventoTelegram } from "@/lib/telegram-eventos"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * ATENDIMENTO AO FILIADO (onda 4, F2). A solicitação nasce no portal e vira,
 * no mesmo ato, uma Demanda em Ferramentas → Demandas com prazo pelo SLA do
 * assunto — a equipe trabalha onde já trabalha. A conversa (filiado ↔
 * entidade) fica em `portal_atendimentos_mensagens`; cada resposta da
 * entidade avisa o filiado (sino + e-mail por preferência) e cada mensagem
 * do filiado avisa quem cuida das demandas. Tabelas em
 * supabase/portal-atendimentos.sql; sem elas o portal diz que o canal ainda
 * não está disponível.
 *
 * Avisos ao filiado (A121, A13, A152): recibo com o prazo ao abrir, sino
 * quando a equipe começa (Demanda em "Fazendo") ou reabre, resposta e
 * conclusão; o e-mail vai sempre para o endereço ATUAL do cadastro — a
 * coluna `email` da solicitação é só o registro da época da abertura.
 * O prazo estourado sem resposta é lembrado por `lembretesPrazoAtendimento`,
 * que o tick diário chama.
 *
 * SAÚDE é a exceção (RIPD de saúde, R2): o pedido não vira Demanda, só a
 * equipe do módulo Saúde o lê no painel e o aviso a ela é genérico, sem
 * nome, CPF nem título — ver equipeDo/avisarEquipe.
 */

/**
 * Quem cuida das solicitações no painel — os mesmos avisados quando uma
 * chega. Saúde (RIPD de saúde, R2) é da equipe de saúde, com aviso genérico
 * e sem Demanda; os demais assuntos, de quem cuida das demandas.
 */
function equipeDo(assunto: string): { chave: string; alternativas: string[]; evento: EventoTelegram; sensivel: boolean } {
  return assuntoSigiloso(assunto)
    ? { chave: EQUIPE_ATENDIMENTO_SAUDE.chave, alternativas: [...EQUIPE_ATENDIMENTO_SAUDE.alternativas], evento: "atendimento_saude", sensivel: true }
    : { chave: EQUIPE_ATENDIMENTO_GERAL.chave, alternativas: [...EQUIPE_ATENDIMENTO_GERAL.alternativas], evento: "atendimento_filiado", sensivel: false }
}

/** O texto que a equipe de saúde recebe: nunca nome, CPF nem título. */
const AVISO_SAUDE = "Novo movimento em pedido de saúde no portal"

/**
 * Avisa a equipe do assunto. No sigiloso, troca texto e assunto pelos
 * genéricos (`generico`) e marca o aviso como sensível (avisos.ts).
 */
function avisarEquipe(
  a: { id: string; assunto: string },
  aviso: { texto: string; assunto: string; generico?: string }
): void {
  const eq = equipeDo(a.assunto)
  depoisDaResposta(() =>
    avisarQuemPode(eq.chave, eq.alternativas, {
      texto: eq.sensivel ? (aviso.generico ?? AVISO_SAUDE) : aviso.texto,
      link: `/painel/filiados/atendimentos/${a.id}`,
      evento: eq.evento,
      assunto: eq.sensivel ? "Pedido de saúde no portal" : aviso.assunto,
      sensivel: eq.sensivel,
    })
  )
}

/** O que a pessoa do painel lê: os assuntos gerais, os de saúde, ambos ou nenhum. */
export function alcanceDosAtendimentos(permissoes: Permissoes | null): { geral: boolean; saude: boolean } {
  return {
    geral: podeAcessar(permissoes, LEITURA_ATENDIMENTO_GERAL[0], [...LEITURA_ATENDIMENTO_GERAL.slice(1)]),
    saude: podeAcessar(permissoes, EQUIPE_ATENDIMENTO_SAUDE.chave, [...EQUIPE_ATENDIMENTO_SAUDE.alternativas]),
  }
}

/** A pessoa do painel pode ler (e responder) uma solicitação deste assunto? */
export function podeVerAtendimento(permissoes: Permissoes | null, assunto: string): boolean {
  const alcance = alcanceDosAtendimentos(permissoes)
  return assuntoSigiloso(assunto) ? alcance.saude : alcance.geral
}

/** DD/MM/AAAA de uma data pura (AAAA-MM-DD). */
function diaDaData(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso
}

const BUCKET = "documentos"
const PASTA = "atendimentos"
// O anexo (do filiado e da equipe) viaja no corpo da server action, que o Next
// corta em 4 MB NO TOTAL (next.config.ts) — e o corpo leva também o texto.
// 3,5 MB é o teto que dá para cumprir; o mesmo valor está no formulário do
// portal (app/portal/atendimento/formularios.tsx), que confere e reduz fotos
// antes de enviar, e no artigo de ajuda (conteudo/portal/atendimento).
const MAX_ANEXO = 3.5 * 1024 * 1024

export type Atendimento = {
  id: string
  cpf: string
  filiacaoId: string | null
  nome: string | null
  email: string | null
  assunto: string
  assuntoRotulo: string
  titulo: string
  situacao: SituacaoAtendimento
  prazo: string | null
  demandaId: string | null
  primeiraRespostaEm: string | null
  concluidaEm: string | null
  criadoEm: string
  atualizadoEm: string
  /** Prazo vencido com a solicitação ainda aberta. */
  atrasada: boolean
}

export type MensagemAtendimento = {
  id: string
  autor: "filiado" | "entidade"
  autorNome: string | null
  texto: string
  anexoCaminho: string | null
  anexoNome: string | null
  criadoEm: string
  /**
   * "marco" = registro de mudança de situação gravado pelo sistema (a equipe
   * começou, a entidade reabriu) — a conversa mostra como linha do tempo, não
   * como balão (A51).
   */
  tipo: "mensagem" | "marco"
}

/**
 * Marcos de situação gravados na própria conversa (A51), sem SQL: o check da
 * tabela só aceita autor 'filiado' ou 'entidade', então o marco é da
 * entidade, sem usuário e com este nome — a resposta de alguém da equipe
 * sempre leva o usuário (`autor_usuario_id`).
 */
const AUTOR_MARCO = "Sistema"
const MARCO_EM_ANDAMENTO = "A entidade começou a cuidar da solicitação"
const MARCO_REABERTA_PELA_ENTIDADE = "A entidade reabriu a solicitação"
/** Textos fixos que o próprio associado grava ao encerrar e ao reabrir (A97). */
const TEXTO_ENCERRADA_PELO_FILIADO = "Resolvido, pode encerrar."
const TEXTO_REABERTA_PELO_FILIADO = "Não resolveu — reabri a solicitação."

function montar(d: Record<string, unknown>): Atendimento {
  const situacao = String(d.situacao) as SituacaoAtendimento
  const prazo = texto(d.prazo)
  return {
    id: String(d.id),
    cpf: String(d.cpf),
    filiacaoId: texto(d.filiacao_id),
    nome: texto(d.nome),
    email: texto(d.email),
    assunto: String(d.assunto),
    assuntoRotulo: assuntoAtendimento(String(d.assunto))?.rotulo ?? String(d.assunto),
    titulo: String(d.titulo),
    situacao,
    prazo,
    demandaId: texto(d.demanda_id),
    primeiraRespostaEm: texto(d.primeira_resposta_em),
    concluidaEm: texto(d.concluida_em),
    criadoEm: String(d.created_at),
    atualizadoEm: String(d.updated_at ?? d.created_at),
    atrasada: Boolean(prazo && prazo < hojeSP() && ATENDIMENTO_ABERTO.includes(situacao) && !d.primeira_resposta_em),
  }
}

function montarMensagem(m: Record<string, unknown>): MensagemAtendimento {
  const autor = m.autor === "entidade" ? "entidade" : "filiado"
  const ehMarco = autor === "entidade" && !m.autor_usuario_id && texto(m.autor_nome) === AUTOR_MARCO
  return {
    id: String(m.id),
    autor,
    autorNome: texto(m.autor_nome),
    texto: String(m.texto),
    anexoCaminho: texto(m.anexo_caminho),
    anexoNome: texto(m.anexo_nome),
    criadoEm: String(m.created_at),
    tipo: ehMarco ? "marco" : "mensagem",
  }
}

/** Grava um marco de situação na conversa; falha só vai para o log (o marco é acessório). */
async function gravarMarco(atendimentoId: string, textoDoMarco: string): Promise<void> {
  const admin = await createAdminClient()
  const { error } = await admin.from("portal_atendimentos_mensagens").insert({
    emp_proprietaria_id: await tenantAtual(),
    atendimento_id: atendimentoId,
    autor: "entidade",
    autor_nome: AUTOR_MARCO,
    texto: textoDoMarco,
  })
  if (error) console.error("atendimento (marco):", error.message)
}

/**
 * A solicitação no portal, para os avisos ao associado. O pedido de
 * desfiliação leva a marca (?motivo=desfiliacao): abre mesmo com o primeiro
 * acesso pendente — direito do associado (src/app/portal/primeiro-acesso/regras.ts).
 * Fica de fora o lembrete de prazo: ele é diário com `umaVez` (texto e link),
 * e trocar o link repetiria o aviso já mandado.
 */
function linkNoPortal(a: { id: string; titulo: string | null }): string {
  const base = `/portal/atendimento/${a.id}`
  return ehPedidoDeDesfiliacao(a.titulo) ? `${base}?motivo=${MOTIVO_DESFILIACAO}` : base
}

const COLS = "id, cpf, filiacao_id, nome, email, assunto, titulo, situacao, prazo, demanda_id, primeira_resposta_em, concluida_em, created_at, updated_at"

/** false = falta rodar supabase/portal-atendimentos.sql. */
export async function atendimentoDisponivel(): Promise<boolean> {
  const admin = await createAdminClient()
  const { error } = await admin.from("portal_atendimentos").select("id", { head: true, count: "exact" }).limit(1)
  return !error || !esquemaAusente(error)
}

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

async function guardarAnexo(atendimentoId: string, arquivo: File | null): Promise<{ caminho: string | null; nome: string | null; erro?: string }> {
  if (!arquivo || arquivo.size === 0) return { caminho: null, nome: null }
  if (arquivo.size > MAX_ANEXO) return { caminho: null, nome: null, erro: "O anexo deve ter no máximo 3,5 MB." }
  const ext = (arquivo.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin"
  const caminho = `${PASTA}/${atendimentoId}/${randomUUID()}.${ext}`
  const admin = await createAdminClient()
  // O storage do createAdminClient confere os bytes (lib/uploads.ts).
  const { error } = await admin.storage.from(BUCKET).upload(caminho, arquivo, { contentType: arquivo.type })
  if (error) return { caminho: null, nome: null, erro: `Não foi possível guardar o anexo: ${mensagemErro(error)}` }
  return { caminho, nome: arquivo.name.slice(0, 120) }
}

/** URL assinada de curta duração para um anexo (quem chama já conferiu o acesso). */
export async function urlAnexoAtendimento(caminho: string): Promise<string | null> {
  if (!caminho.startsWith(`${PASTA}/`)) return null
  const admin = await createAdminClient()
  const { data } = await admin.storage.from(BUCKET).createSignedUrl(caminho, 300)
  return data?.signedUrl ?? null
}

// ── Portal ───────────────────────────────────────────────────────────────────

export type RegrasAtendimento = {
  /** Os assuntos que o associado pode escolher hoje, na ordem do catálogo. */
  assuntos: AssuntoAtendimento[]
  permitirAnexo: boolean
  /** 0 = solicitação concluída não se reabre pelo portal. */
  prazoReabrirDias: number
}

/**
 * O que a entidade escolheu para o Atendimento em Filiados › Área do
 * associado: os assuntos marcados — sem "Saúde" quando a parte Saúde não
 * está habilitada (suspensa ou desabilitada) —, se aceita anexo do associado
 * e o prazo para ele reabrir. Vale para a página e para as gravações do
 * portal (a resposta da equipe no painel não muda). Na dúvida (leitura que
 * falhou), o de sempre. Dentro de requisição (configDoPortal).
 */
export async function regrasDoAtendimento(): Promise<RegrasAtendimento> {
  const [opcoes, saude] = await Promise.all([
    opcoesDaParte("atendimento").catch(() => opcoesPadrao("atendimento")),
    estadoDaParte("saude").catch((): EstadoParte => "habilitada"),
  ])
  const marcados = new Set<string>(opcoes.assuntos)
  return {
    assuntos: ASSUNTOS_ATENDIMENTO.map((a) => a.chave).filter(
      (c) => marcados.has(c) && (c !== "saude" || saude === "habilitada")
    ),
    permitirAnexo: opcoes.permitir_anexo,
    prazoReabrirDias: opcoes.prazo_reabrir_dias,
  }
}

/** A recusa do anexo quando a entidade não recebe arquivo pelo portal (sem `campo`: o campo nem aparece). */
const ERRO_SEM_ANEXO = "A entidade não recebe anexos pelo portal. Envie sem o arquivo."

export async function abrirAtendimento(p: {
  cpf: string
  filiacaoId: string | null
  nome: string | null
  email: string | null
  assunto: string
  titulo: string
  texto: string
  anexo: File | null
  /**
   * O assunto foi fixado pelo SERVIDOR, não escolhido pelo associado: o pedido
   * de desfiliação de Minha filiação chega sempre como Cadastro (equipe geral,
   * prazo do Cadastro, fora do sigilo da saúde), mesmo que a entidade tenha
   * tirado "Cadastro" da lista do que o associado escolhe — a lista vale para
   * o formulário do Atendimento, e a desfiliação é direito dele. Nunca vem do
   * FormData.
   */
  assuntoDoSistema?: boolean
}): Promise<{
  id?: string
  erro?: string
  campo?: string
  /** Para quem leva só códigos na URL (o acompanhamento): a recusa que tentar de novo não resolve. */
  codigo?: "sem_cpf"
}> {
  const cpf = cpfConfiavel(p.cpf)
  if (!cpf) return { erro: "Cadastro sem CPF válido — fale com a entidade.", codigo: "sem_cpf" }
  const assunto = assuntoAtendimento(p.assunto)
  if (!assunto) return { erro: "Escolha o assunto.", campo: "assunto" }
  const regras = await regrasDoAtendimento()
  // O formulário só oferece os assuntos da entidade; aqui vale para o envio antigo ou forjado.
  if (!p.assuntoDoSistema && !regras.assuntos.includes(assunto.chave)) {
    return { erro: "Este assunto não está disponível no momento. Escolha outro.", campo: "assunto" }
  }
  const titulo = p.titulo.trim().replace(/\s+/g, " ")
  if (titulo.length < 5) return { erro: "Resuma o pedido em poucas palavras (pelo menos 5 letras).", campo: "titulo" }
  const corpo = p.texto.trim()
  if (corpo.length < 10) return { erro: "Conte um pouco mais sobre o que você precisa.", campo: "texto" }
  if (p.anexo && p.anexo.size > 0 && !regras.permitirAnexo) return { erro: ERRO_SEM_ANEXO }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const prazo = somarDias(hojeSP(), assunto.slaDias)

  const { data: criado, error } = await admin
    .from("portal_atendimentos")
    .insert({
      emp_proprietaria_id: emp,
      cpf,
      filiacao_id: p.filiacaoId,
      nome: p.nome,
      email: p.email,
      assunto: assunto.chave,
      titulo: titulo.slice(0, 140),
      situacao: "aberta",
      prazo,
    })
    .select("id")
    .single()
  if (error || !criado) {
    if (error && esquemaAusente(error)) return { erro: "O atendimento pelo portal ainda não está disponível — a entidade precisa concluir a atualização do sistema." }
    return { erro: `Não foi possível abrir a solicitação: ${mensagemErro(error)}` }
  }
  const id = String(criado.id)

  const anexo = await guardarAnexo(id, p.anexo)
  if (anexo.erro) {
    await admin.from("portal_atendimentos").delete().eq("id", id)
    return { erro: anexo.erro, campo: "anexo" }
  }
  await admin.from("portal_atendimentos_mensagens").insert({
    emp_proprietaria_id: emp,
    atendimento_id: id,
    autor: "filiado",
    autor_nome: p.nome,
    texto: corpo,
    anexo_caminho: anexo.caminho,
    anexo_nome: anexo.nome,
  })

  // A Demanda no painel: a equipe trabalha onde já trabalha. Saúde (R2) não
  // vira Demanda: Ferramentas → Demandas é da equipe geral, e a Demanda
  // levaria título, nome e CPF a quem não é da saúde. A equipe de saúde
  // trabalha em Filiados → Atendimentos, que só a ela mostra estes pedidos.
  if (!assuntoSigiloso(assunto.chave)) {
    const descricao = [
      corpo,
      "",
      `— Solicitação de ${p.nome ?? "filiado"} (CPF ${cpf}) pelo portal, assunto ${assunto.rotulo}. Prazo de resposta: ${assunto.slaDias} dias.`,
      `Responder ao filiado: /painel/filiados/atendimentos/${id}`,
    ].join("\n")
    const { data: demanda } = await admin
      .from("demandas")
      .insert({
        emp_proprietaria_id: emp,
        nome: `[${assunto.rotulo}] ${titulo.slice(0, 90)} — ${(p.nome ?? "filiado").split(" ")[0]}`,
        descricao,
        situacao: "A fazer",
        prazo,
        tipo: TIPO_DEMANDA_ATENDIMENTO,
      })
      .select("id")
      .single()
    if (demanda?.id) await admin.from("portal_atendimentos").update({ demanda_id: demanda.id }).eq("id", id)
  }

  avisarEquipe(
    { id, assunto: assunto.chave },
    {
      texto: `${p.nome ?? "Um filiado"} abriu uma solicitação de ${assunto.rotulo.toLowerCase()} pelo portal: ${titulo}`,
      assunto: `Nova solicitação de ${assunto.rotulo.toLowerCase()} pelo portal`,
      generico: "Novo pedido de saúde no portal",
    }
  )
  // Recibo para o associado (A121): o protocolo que ele guarda, com o prazo.
  // Sem nome e e-mail: o aviso busca o contato atual do cadastro (A152).
  depoisDaResposta(() =>
    avisarFiliado({
      cpf,
      evento: "atendimento",
      umaVez: true,
      assunto: "Recebemos sua solicitação",
      texto: `Recebemos sua solicitação de ${assunto.rotulo.toLowerCase()} "${titulo.slice(0, 140)}". A entidade responde até ${diaDaData(prazo)}.`,
      link: linkNoPortal({ id, titulo }),
    })
  )
  return { id }
}

/** Peso na lista do associado: a resposta que espera por ele sobe; as concluídas descem (A96). */
const PESO_NA_LISTA: Record<SituacaoAtendimento, number> = { respondida: 0, aberta: 1, em_andamento: 1, concluida: 2 }

/**
 * As solicitações do filiado, na ordem em que pedem atenção: respondidas
 * (a vez é dele), depois as abertas e em andamento, por fim as concluídas —
 * dentro de cada grupo, a mexida mais recente primeiro.
 */
export async function meusAtendimentos(cpf: string): Promise<{ lista: Atendimento[]; disponivel: boolean }> {
  const chave = cpfConfiavel(cpf)
  if (!chave) return { lista: [], disponivel: true }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("portal_atendimentos")
    .select(COLS)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("cpf", chave)
    .order("created_at", { ascending: false })
    .limit(200)
  if (error) return { lista: [], disponivel: !esquemaAusente(error) }
  const lista = (data ?? []).map((d) => montar(d as Record<string, unknown>))
  lista.sort((a, b) => PESO_NA_LISTA[a.situacao] - PESO_NA_LISTA[b.situacao] || b.atualizadoEm.localeCompare(a.atualizadoEm))
  return { lista, disponivel: true }
}

async function mensagensDe(atendimentoId: string): Promise<MensagemAtendimento[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("portal_atendimentos_mensagens")
    .select("id, autor, autor_nome, autor_usuario_id, texto, anexo_caminho, anexo_nome, created_at")
    .eq("atendimento_id", atendimentoId)
    .order("created_at", { ascending: true })
  return (data ?? []).map((m) => montarMensagem(m as Record<string, unknown>))
}

/** O associado concluiu (o "Resolvido, pode encerrar" é gravado junto da conclusão). */
export function concluidaPeloFiliado(a: Atendimento, mensagens: MensagemAtendimento[]): boolean {
  if (a.situacao !== "concluida" || !a.concluidaEm) return false
  const quando = Date.parse(a.concluidaEm)
  return mensagens.some(
    (m) =>
      m.autor === "filiado" &&
      m.texto === TEXTO_ENCERRADA_PELO_FILIADO &&
      Math.abs(Date.parse(m.criadoEm) - quando) < 5 * 60_000
  )
}

function marco(id: string, textoDoMarco: string, quando: string): MensagemAtendimento {
  return { id, autor: "entidade", autorNome: null, texto: textoDoMarco, anexoCaminho: null, anexoNome: null, criadoEm: quando, tipo: "marco" }
}

/** A reabertura que fica na conversa: o marco gravado pela equipe ou o texto fixo do associado. */
function ehReabertura(m: MensagemAtendimento): boolean {
  return (
    (m.tipo === "marco" && m.texto === MARCO_REABERTA_PELA_ENTIDADE) ||
    (m.tipo === "mensagem" && m.autor === "filiado" && m.texto === TEXTO_REABERTA_PELO_FILIADO)
  )
}

/**
 * A conversa com a linha do tempo (A51): aos balões e aos marcos gravados
 * (em andamento, reaberta pela entidade) somam-se os marcos que já se tiram
 * da solicitação, sem SQL — aberta (no topo), a primeira resposta da entidade
 * (antes do primeiro balão dela) e a conclusão (no fim: concluída, nada entra
 * na conversa até reabrir). A posição vem da ordem, não do relógio: a
 * conclusão é carimbada antes de a mensagem final ser gravada. `lado` é quem
 * lê — "você" no portal.
 *
 * A reabertura apaga `concluida_em`; a conclusão anterior não sumir da linha
 * do tempo depende da mensagem que a acompanhou (a palavra final da entidade
 * ou o "Resolvido, pode encerrar"), a última antes da reabertura — enquanto
 * concluída, ninguém escreve na conversa. Sem essa mensagem (conclusão muda,
 * antes de a onda 5 exigir texto), o marco fica de fora em vez de levar uma
 * data inventada.
 */
export function conversaComMarcos(
  a: Atendimento,
  mensagens: MensagemAtendimento[],
  lado: "filiado" | "entidade"
): MensagemAtendimento[] {
  const encerrouRotulo = lado === "filiado" ? "Você encerrou a solicitação" : "O filiado encerrou a solicitação"
  const itens: MensagemAtendimento[] = [
    marco("marco-aberta", lado === "filiado" ? "Você abriu a solicitação" : "O filiado abriu a solicitação pelo portal", a.criadoEm),
  ]
  let respondeu = false
  let anterior: MensagemAtendimento | null = null
  for (const m of mensagens) {
    if (ehReabertura(m) && anterior) {
      const rotulo =
        anterior.autor === "filiado" && anterior.texto === TEXTO_ENCERRADA_PELO_FILIADO
          ? encerrouRotulo
          : anterior.autor === "entidade"
            ? "A entidade concluiu a solicitação"
            : null
      if (rotulo) itens.push(marco(`marco-concluida-${anterior.id}`, rotulo, anterior.criadoEm))
    }
    if (!respondeu && m.tipo === "mensagem" && m.autor === "entidade") {
      respondeu = true
      itens.push(marco("marco-primeira-resposta", "Primeira resposta da entidade", m.criadoEm))
    }
    itens.push(m)
    if (m.tipo === "mensagem") anterior = m
  }
  if (a.situacao === "concluida" && a.concluidaEm) {
    const rotulo = concluidaPeloFiliado(a, mensagens) ? encerrouRotulo : "A entidade concluiu a solicitação"
    itens.push(marco("marco-concluida", rotulo, a.concluidaEm))
  }
  return itens
}

/** A solicitação do próprio filiado (CPF conferido), com a conversa. */
export async function atendimentoDoFiliado(id: string, cpf: string): Promise<{ atendimento: Atendimento; mensagens: MensagemAtendimento[] } | null> {
  const chave = cpfConfiavel(cpf)
  if (!chave || !/^[0-9a-f-]{36}$/i.test(id)) return null
  const admin = await createAdminClient()
  const { data } = await admin
    .from("portal_atendimentos")
    .select(COLS)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .eq("cpf", chave)
    .maybeSingle()
  if (!data) return null
  return { atendimento: montar(data as Record<string, unknown>), mensagens: await mensagensDe(id) }
}

export async function responderComoFiliado(p: {
  id: string
  cpf: string
  nome: string | null
  texto: string
  anexo: File | null
}): Promise<{
  erro?: string
  campo?: string
  /**
   * O motivo da recusa em código fixo, para quem não mostra o `erro` (o
   * acompanhamento leva só códigos na URL): a solicitação concluída enquanto
   * a página estava aberta, ou uma que não é da pessoa.
   */
  codigo?: "concluida" | "nao_encontrada"
}> {
  const [atual, regras] = await Promise.all([atendimentoDoFiliado(p.id, p.cpf), regrasDoAtendimento()])
  if (!atual) return { erro: "Solicitação não encontrada.", codigo: "nao_encontrada" }
  if (atual.atendimento.situacao === "concluida") {
    return {
      erro: reabrirAte(atual.atendimento, regras.prazoReabrirDias)
        ? "Esta solicitação foi concluída. Para continuar a conversa, reabra a solicitação nesta página."
        : "Esta solicitação foi concluída — abra uma nova se o assunto voltou.",
      codigo: "concluida",
    }
  }
  const corpo = p.texto.trim()
  if (corpo.length < 2) return { erro: "Escreva a mensagem.", campo: "texto" }
  if (p.anexo && p.anexo.size > 0 && !regras.permitirAnexo) return { erro: ERRO_SEM_ANEXO }
  const anexo = await guardarAnexo(p.id, p.anexo)
  if (anexo.erro) return { erro: anexo.erro, campo: "anexo" }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { error } = await admin.from("portal_atendimentos_mensagens").insert({
    emp_proprietaria_id: emp,
    atendimento_id: p.id,
    autor: "filiado",
    autor_nome: p.nome,
    texto: corpo,
    anexo_caminho: anexo.caminho,
    anexo_nome: anexo.nome,
  })
  if (error) return { erro: `Não foi possível enviar: ${mensagemErro(error)}` }
  // Uma resposta do filiado reabre a vez da entidade.
  await admin
    .from("portal_atendimentos")
    .update({ situacao: atual.atendimento.situacao === "respondida" ? "em_andamento" : atual.atendimento.situacao, updated_at: new Date().toISOString() })
    .eq("id", p.id)
  // A Demanda só volta a "Fazendo" junto com a solicitação (respondida → em
  // andamento). Numa ainda "aberta", o filiado só acrescentou informação: a
  // equipe não começou, e a Demanda em "Fazendo" deixaria o portal dizendo
  // "Aberta" sem que a mudança de situação no painel avisasse (A13).
  if (atual.atendimento.demandaId && atual.atendimento.situacao === "respondida") {
    await admin.from("demandas").update({ situacao: "Fazendo" }).eq("id", atual.atendimento.demandaId).neq("situacao", "Feito")
  }

  avisarEquipe(atual.atendimento, {
    texto: `${p.nome ?? "O filiado"} respondeu na solicitação "${atual.atendimento.titulo}"`,
    assunto: "Resposta do filiado em uma solicitação",
  })
  return {}
}

/**
 * "Resolvido, pode encerrar" (A97): o próprio associado conclui a solicitação
 * — o problema se resolveu por fora e a Demanda não deve seguir ocupando a
 * equipe. Fica na conversa como mensagem dele; a Demanda vai para "Feito" e
 * a equipe é avisada como quando ele responde. Reversível: dá para reabrir
 * dentro do prazo da entidade (regrasDoAtendimento; 0 = não reabre).
 */
export async function encerrarComoFiliado(p: { id: string; cpf: string; nome: string | null }): Promise<{ erro?: string }> {
  const atual = await atendimentoDoFiliado(p.id, p.cpf)
  if (!atual) return { erro: "Solicitação não encontrada." }
  const a = atual.atendimento
  if (a.situacao === "concluida") return { erro: "Esta solicitação já está concluída." }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const agora = new Date().toISOString()
  // Primeiro a situação, só se ainda aberta: sem ela, nada de mensagem nem de
  // aviso à equipe dizendo que encerrou.
  const { data: mudou, error } = await admin
    .from("portal_atendimentos")
    .update({ situacao: "concluida", concluida_em: agora, updated_at: agora })
    .eq("emp_proprietaria_id", emp)
    .eq("id", a.id)
    .neq("situacao", "concluida")
    .select("id")
  if (error) return { erro: `Não foi possível encerrar: ${mensagemErro(error)}` }
  if (!mudou?.length) return { erro: "Esta solicitação já está concluída." }
  const { error: erroMsg } = await admin.from("portal_atendimentos_mensagens").insert({
    emp_proprietaria_id: emp,
    atendimento_id: a.id,
    autor: "filiado",
    autor_nome: p.nome,
    texto: TEXTO_ENCERRADA_PELO_FILIADO,
  })
  if (erroMsg) console.error("encerrar atendimento (mensagem):", erroMsg.message)
  if (a.demandaId) await admin.from("demandas").update({ situacao: "Feito" }).eq("emp_proprietaria_id", emp).eq("id", a.demandaId)

  avisarEquipe(a, {
    texto: `${p.nome ?? "O filiado"} encerrou a solicitação "${a.titulo}": está resolvida`,
    assunto: "Solicitação encerrada pelo filiado",
  })
  return {}
}

/**
 * Reabertura em comum: a equipe (painel) e o associado (portal, dentro do
 * prazo). Só muda o que ainda está concluído — dois cliques (ou a equipe e o
 * associado ao mesmo tempo) não avisam duas vezes.
 */
async function reabrir(a: Atendimento): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: mudou, error } = await admin
    .from("portal_atendimentos")
    .update({ situacao: "em_andamento", concluida_em: null, updated_at: new Date().toISOString() })
    .eq("emp_proprietaria_id", emp)
    .eq("id", a.id)
    .eq("situacao", "concluida")
    .select("id")
  if (error) return { erro: `Não foi possível reabrir: ${mensagemErro(error)}` }
  if (!mudou?.length) return { erro: "Esta solicitação já está aberta." }
  if (a.demandaId) await admin.from("demandas").update({ situacao: "Fazendo" }).eq("emp_proprietaria_id", emp).eq("id", a.demandaId)
  return {}
}

/**
 * "Não resolveu — reabrir" (A97): o associado retoma a solicitação concluída,
 * com a conversa inteira, em vez de recomeçar do zero — dentro do prazo que
 * a entidade escolheu (Área do associado; padrão PRAZO_REABRIR_DIAS, 0 = não
 * reabre pelo portal) depois da conclusão. A equipe é avisada.
 */
export async function reabrirComoFiliado(p: { id: string; cpf: string; nome: string | null }): Promise<{ erro?: string }> {
  const [atual, { prazoReabrirDias }] = await Promise.all([atendimentoDoFiliado(p.id, p.cpf), regrasDoAtendimento()])
  if (!atual) return { erro: "Solicitação não encontrada." }
  const a = atual.atendimento
  if (a.situacao !== "concluida") return { erro: "Esta solicitação já está aberta." }
  if (!reabrirAte(a, prazoReabrirDias)) {
    return {
      erro:
        prazoReabrirDias > 0
          ? `Passaram-se mais de ${rotuloDias(prazoReabrirDias)} da conclusão. Se o assunto voltou, abra uma nova solicitação.`
          : "Solicitação concluída não se reabre pelo portal. Se o assunto voltou, abra uma nova solicitação.",
    }
  }

  const r = await reabrir(a)
  if (r.erro) return r
  const admin = await createAdminClient()
  const { error } = await admin.from("portal_atendimentos_mensagens").insert({
    emp_proprietaria_id: await tenantAtual(),
    atendimento_id: a.id,
    autor: "filiado",
    autor_nome: p.nome,
    texto: TEXTO_REABERTA_PELO_FILIADO,
  })
  if (error) console.error("reabrir atendimento (mensagem):", error.message)

  avisarEquipe(a, {
    texto: `${p.nome ?? "O filiado"} reabriu a solicitação "${a.titulo}": diz que não resolveu`,
    assunto: "Solicitação reaberta pelo filiado",
  })
  return {}
}

// ── Painel ───────────────────────────────────────────────────────────────────

export type FiltroAtendimentos = { situacao?: string; assunto?: string; busca?: string }

/** A lista do painel, só com os assuntos que `permissoes` lê (saúde só para a equipe de saúde). */
export async function listarAtendimentos(
  permissoes: Permissoes | null,
  filtro: FiltroAtendimentos = {}
): Promise<{ lista: Atendimento[]; disponivel: boolean }> {
  const admin = await createAdminClient()
  const alcance = alcanceDosAtendimentos(permissoes)
  if (!alcance.geral && !alcance.saude) return { lista: [], disponivel: true }
  let q = admin.from("portal_atendimentos").select(COLS).eq("emp_proprietaria_id", await tenantAtual())
  // Só os assuntos que a pessoa lê (R2): quem tem as duas leituras vê tudo.
  if (!alcance.saude) q = q.neq("assunto", "saude")
  else if (!alcance.geral) q = q.eq("assunto", "saude")
  if (filtro.situacao === "abertas") q = q.in("situacao", ATENDIMENTO_ABERTO)
  // Esperando a equipe: novas ou com resposta nova do filiado (= caixa de entrada).
  else if (filtro.situacao === "aguardando") q = q.in("situacao", ATENDIMENTO_AGUARDANDO_EQUIPE)
  else if (filtro.situacao && filtro.situacao !== "todas") q = q.eq("situacao", filtro.situacao)
  if (filtro.assunto) q = q.eq("assunto", filtro.assunto)
  const busca = (filtro.busca ?? "").trim()
  if (busca) q = q.or(`titulo.ilike.%${busca.replace(/[%_,()]/g, "")}%,nome.ilike.%${busca.replace(/[%_,()]/g, "")}%`)
  const { data, error } = await q.order("created_at", { ascending: false }).limit(500)
  if (error) return { lista: [], disponivel: !esquemaAusente(error) }
  return { lista: (data ?? []).map((d) => montar(d as Record<string, unknown>)), disponivel: true }
}

export async function obterAtendimento(id: string): Promise<{ atendimento: Atendimento; mensagens: MensagemAtendimento[] } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const admin = await createAdminClient()
  const { data } = await admin
    .from("portal_atendimentos")
    .select(COLS)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .maybeSingle()
  if (!data) return null
  return { atendimento: montar(data as Record<string, unknown>), mensagens: await mensagensDe(id) }
}

/** A solicitação, só se `permissoes` lê o assunto dela (saúde: só a equipe de saúde — R2). */
export async function obterAtendimentoPara(
  permissoes: Permissoes | null,
  id: string
): Promise<{ atendimento: Atendimento; mensagens: MensagemAtendimento[] } | null> {
  const dados = await obterAtendimento(id)
  return dados && podeVerAtendimento(permissoes, dados.atendimento.assunto) ? dados : null
}

/** O assunto da solicitação (para conferir o acesso ao anexo); null se não existe. */
export async function assuntoDoAtendimento(id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const admin = await createAdminClient()
  const { data } = await admin
    .from("portal_atendimentos")
    .select("assunto")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .maybeSingle()
  return data ? String(data.assunto) : null
}

/** Pedidos de saúde do portal esperando a equipe (cartão do módulo Saúde); null sem a tabela. */
export async function pedidosSaudeAguardando(): Promise<number | null> {
  const admin = await createAdminClient()
  const { count, error } = await admin
    .from("portal_atendimentos")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("assunto", "saude")
    .in("situacao", ATENDIMENTO_AGUARDANDO_EQUIPE)
  return error ? null : (count ?? 0)
}

/** A solicitação ligada a uma Demanda (para o painel responder de lá). */
export async function atendimentoDaDemanda(demandaId: string): Promise<{ atendimento: Atendimento; mensagens: MensagemAtendimento[] } | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("portal_atendimentos")
    .select(COLS)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("demanda_id", demandaId)
    .maybeSingle()
  if (error || !data) return null
  const a = montar(data as Record<string, unknown>)
  return { atendimento: a, mensagens: await mensagensDe(a.id) }
}

export async function responderAtendimento(p: {
  id: string
  usuarioId: string
  usuarioNome: string | null
  texto: string
  anexo: File | null
  /** true = encerra a solicitação junto com a resposta. */
  concluir: boolean
}): Promise<{ erro?: string; campo?: string }> {
  const atual = await obterAtendimento(p.id)
  if (!atual) return { erro: "Solicitação não encontrada." }
  const corpo = p.texto.trim()
  // Concluir também exige texto (A51): o associado recebe "foi concluída",
  // abre a conversa e precisa encontrar a palavra final da entidade — uma
  // conclusão muda, só com o selo trocado, parece descaso.
  if (corpo.length < 2) {
    return {
      erro: p.concluir
        ? "Escreva ao filiado o que foi feito antes de concluir — é a mensagem final que ele lê no portal."
        : "Escreva a resposta.",
      campo: "texto",
    }
  }
  const anexo = await guardarAnexo(p.id, p.anexo)
  if (anexo.erro) return { erro: anexo.erro, campo: "anexo" }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const agora = new Date().toISOString()
  const { error } = await admin.from("portal_atendimentos_mensagens").insert({
    emp_proprietaria_id: emp,
    atendimento_id: p.id,
    autor: "entidade",
    autor_nome: p.usuarioNome,
    autor_usuario_id: p.usuarioId,
    texto: corpo,
    anexo_caminho: anexo.caminho,
    anexo_nome: anexo.nome,
  })
  if (error) return { erro: `Não foi possível responder: ${mensagemErro(error)}` }
  const nova: SituacaoAtendimento = p.concluir ? "concluida" : "respondida"
  await admin
    .from("portal_atendimentos")
    .update({
      situacao: nova,
      primeira_resposta_em: atual.atendimento.primeiraRespostaEm ?? agora,
      concluida_em: p.concluir ? agora : null,
      updated_at: agora,
    })
    .eq("id", p.id)
  if (atual.atendimento.demandaId) {
    await admin.from("demandas").update({ situacao: p.concluir ? "Feito" : "Fazendo" }).eq("id", atual.atendimento.demandaId)
  }

  const a = atual.atendimento
  // Sem nome e e-mail da solicitação: o aviso busca o contato ATUAL do
  // cadastro, não o da época da abertura (A152).
  depoisDaResposta(() =>
    avisarFiliado({
      cpf: a.cpf,
      evento: "atendimento",
      assunto: p.concluir ? "Sua solicitação foi concluída" : "A entidade respondeu à sua solicitação",
      texto: p.concluir
        ? `Sua solicitação "${a.titulo}" foi concluída. Leia no portal a resposta final da entidade.`
        : `A entidade respondeu à sua solicitação "${a.titulo}".`,
      link: linkNoPortal(a),
    })
  )
  return {}
}

/** Reabre uma solicitação concluída (a equipe, quando encerrou cedo demais). */
export async function reabrirAtendimento(id: string): Promise<{ erro?: string }> {
  const atual = await obterAtendimento(id)
  if (!atual) return { erro: "Solicitação não encontrada." }
  const a = atual.atendimento
  if (a.situacao !== "concluida") return { erro: "Esta solicitação já está aberta." }
  const r = await reabrir(a)
  if (r.erro) return r
  // Na conversa, um marco datado (A51): sem ele, o associado via a solicitação
  // voltar a "Em andamento" sem nada escrito sobre isso.
  await gravarMarco(a.id, MARCO_REABERTA_PELA_ENTIDADE)
  // O associado via "Concluída" no portal: sabe que a conversa voltou (A121).
  depoisDaResposta(() =>
    avisarFiliado({
      cpf: a.cpf,
      evento: "atendimento",
      soSino: true,
      texto: `A entidade reabriu sua solicitação "${a.titulo}" e voltou a cuidar dela.`,
      link: linkNoPortal(a),
    })
  )
  return {}
}

// ── Demanda ↔ solicitação (A13) ──────────────────────────────────────────────

/** O essencial da solicitação ligada a uma Demanda (sem a conversa); null se não há ou sem tabela. */
async function solicitacaoDaDemanda(demandaId: string): Promise<Pick<Atendimento, "id" | "cpf" | "nome" | "titulo" | "situacao"> | null> {
  if (!/^[0-9a-f-]{36}$/i.test(demandaId)) return null
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("portal_atendimentos")
    .select("id, cpf, nome, titulo, situacao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("demanda_id", demandaId)
    .maybeSingle()
  if (error || !data) return null
  return {
    id: String(data.id),
    cpf: String(data.cpf),
    nome: texto(data.nome),
    titulo: String(data.titulo),
    situacao: String(data.situacao) as SituacaoAtendimento,
  }
}

/**
 * Antes de a Demanda mudar de situação (actions de Ferramentas → Demandas):
 * "Feito" numa demanda cuja solicitação do portal segue aberta é recusado —
 * senão a equipe dá o trabalho por encerrado e o associado fica com
 * "Aberta, prazo vencido" para sempre. Concluir com um texto automático
 * seria a mesma sensação de descaso; quem conclui responde ao associado.
 * Devolve a mensagem de recusa, ou null.
 */
export async function recusaDaSituacaoDaDemanda(demandaId: string, nova: string): Promise<string | null> {
  if (nova !== "Feito") return null
  const s = await solicitacaoDaDemanda(demandaId)
  if (!s || !ATENDIMENTO_ABERTO.includes(s.situacao)) return null
  const quem = s.nome?.trim().split(/\s+/)[0] || "um filiado"
  return `Esta demanda é a solicitação de ${quem} pelo portal, que segue aberta para o filiado. Para concluir, use "Responder e concluir" no bloco "Conversa com o filiado", na página desta demanda (ou em Filiados → Atendimentos) — a demanda passa a Feito junto.`
}

/**
 * Depois de a Demanda mudar de situação: "Fazendo" numa solicitação ainda
 * "aberta" passa a "em andamento" no portal, com um sino ao associado — a
 * equipe começou e ele sabe. (O caminho inverso, a resposta mexendo na
 * Demanda, está em `responderAtendimento`.)
 */
export async function sincronizarAtendimentoDaDemanda(demandaId: string, nova: string): Promise<void> {
  if (nova !== "Fazendo") return
  const s = await solicitacaoDaDemanda(demandaId)
  if (!s || s.situacao !== "aberta") return
  const admin = await createAdminClient()
  const { data } = await admin
    .from("portal_atendimentos")
    .update({ situacao: "em_andamento", updated_at: new Date().toISOString() })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", s.id)
    .eq("situacao", "aberta")
    .select("id")
  if (!data?.length) return
  // A data em que a equipe começou fica na conversa, como marco (A51).
  await gravarMarco(s.id, MARCO_EM_ANDAMENTO)
  depoisDaResposta(() =>
    avisarFiliado({
      cpf: s.cpf,
      evento: "atendimento",
      soSino: true,
      umaVez: true,
      texto: `A entidade começou a cuidar da sua solicitação "${s.titulo}".`,
      link: linkNoPortal(s),
    })
  )
}

// ── Lembrete de prazo (tick diário) ──────────────────────────────────────────

/** Prazo vencido há até tantos dias entra no lembrete; o tick que falhar um dia alcança no seguinte. */
const JANELA_LEMBRETE_PRAZO_DIAS = 7

export type ResultadoLembretesPrazo = {
  /** Solicitações com prazo vencido na janela, ainda sem primeira resposta. */
  vencidas: number
  /** Para quantas delas a equipe recebeu o lembrete agora (não repetido). */
  equipeAvisada: number
  /** Associados avisados no sino (não repetido). */
  associadosAvisados: number
  falhas: number
  erro?: string
}

/**
 * Prazo de resposta estourado (A121), para o tick diário — roda FORA de
 * requisição: passe o service client, o tenant da volta do laço e o contexto
 * do e-mail, como no tick das cobranças. Para cada solicitação aberta sem
 * primeira resposta cujo prazo venceu nos últimos
 * JANELA_LEMBRETE_PRAZO_DIAS dias:
 *  - a EQUIPE do assunto (quem é avisada quando a solicitação chega:
 *    ferramentas_demandas/ferramentas_tarefas; na saúde, a equipe de saúde,
 *    com texto genérico — R2) recebe "passou do prazo",
 *    pelos canais que cada um escolheu;
 *  - o associado recebe no SINO, sem e-mail, que o prazo passou e que a
 *    entidade ainda vai responder. Admitir o atraso gera mais confiança que
 *    o silêncio; o selo "prazo vencido" já está na tela dele.
 * Idempotente: a equipe por `chaveEntrega` (uma por solicitação), o
 * associado por `umaVez` (texto e link estáveis) — rode quantas vezes for.
 */
export async function lembretesPrazoAtendimento(amb: {
  client: SupabaseClient
  tenantId: string
  contexto: ContextoEmail
}): Promise<ResultadoLembretesPrazo> {
  const r: ResultadoLembretesPrazo = { vencidas: 0, equipeAvisada: 0, associadosAvisados: 0, falhas: 0 }
  const { client, tenantId } = amb
  const hoje = hojeSP()
  const desde = (() => {
    const d = new Date(`${hoje}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() - JANELA_LEMBRETE_PRAZO_DIAS)
    return d.toISOString().slice(0, 10)
  })()

  type Linha = { id: string; cpf: string; nome: string | null; assunto: string; titulo: string; prazo: string }
  let vencidas: Linha[]
  try {
    vencidas = await lerEmLotes<Linha>((de, ate) =>
      client
        .from("portal_atendimentos")
        .select("id, cpf, nome, assunto, titulo, prazo")
        .eq("emp_proprietaria_id", tenantId)
        .in("situacao", ATENDIMENTO_ABERTO)
        .is("primeira_resposta_em", null)
        .lt("prazo", hoje)
        .gte("prazo", desde)
        .order("id")
        .range(de, ate)
    )
  } catch (e) {
    const erro = e as { code?: string; message?: string }
    return { ...r, erro: esquemaAusente(erro) ? "sem tabela de atendimentos" : (mensagemErro(erro)) }
  }
  r.vencidas = vencidas.length
  if (vencidas.length === 0) return r

  // Duas equipes por tenant (R2): a geral e a de saúde — resolve cada uma uma vez.
  const geral = equipeDo("")
  const saude = equipeDo("saude")
  const [equipeGeral, equipeSaude] = await Promise.all([
    usuariosComPermissao(geral.chave, geral.alternativas, amb).catch(() => []),
    vencidas.some((s) => assuntoSigiloso(s.assunto)) ? usuariosComPermissao(saude.chave, saude.alternativas, amb).catch(() => []) : [],
  ])

  for (const s of vencidas) {
    try {
      const prazo = diaDaData(String(s.prazo))
      const sigiloso = assuntoSigiloso(s.assunto)
      const equipe = sigiloso ? equipeSaude : equipeGeral
      if (equipe.length > 0) {
        const n = await avisar(
          equipe,
          {
            // Saúde (R2): sem nome nem título; o prazo não identifica ninguém.
            texto: sigiloso
              ? `Pedido de saúde no portal passou do prazo (${prazo}) sem resposta`
              : `Solicitação de ${s.nome ?? "filiado"} pelo portal passou do prazo (${prazo}) sem resposta: ${s.titulo}`,
            link: `/painel/filiados/atendimentos/${s.id}`,
            evento: sigiloso ? saude.evento : geral.evento,
            assunto: sigiloso ? "Pedido de saúde com prazo vencido" : "Solicitação do portal com prazo vencido",
            chaveEntrega: `atendimento-prazo:${s.id}`,
            sensivel: sigiloso,
          },
          amb
        )
        if (n > 0) r.equipeAvisada++
      }
      // Texto fixo (o `umaVez` compara o texto) e sem prometer "a entidade foi
      // lembrada": o aviso à equipe é opt-in por canal (e-mail, Telegram,
      // celular) e não entra no sino do painel — quem não ligou nada vê o
      // atraso só na caixa de entrada e no selo "prazo vencido".
      const aviso = await avisarFiliado(
        {
          cpf: s.cpf,
          evento: "atendimento",
          soSino: true,
          umaVez: true,
          texto: `Sua solicitação "${s.titulo}" passou do prazo de resposta (${prazo}). A entidade vê o atraso e ainda vai responder.`,
          link: `/portal/atendimento/${s.id}`,
        },
        amb
      )
      if (aviso) r.associadosAvisados++
    } catch (e) {
      console.error("lembretesPrazoAtendimento:", e)
      r.falhas++
    }
  }
  return r
}

// ── Indicadores ──────────────────────────────────────────────────────────────

export type IndicadoresAtendimento = {
  abertas: number
  atrasadas: number
  /** Dias corridos até a primeira resposta (média dos últimos 90 dias). */
  tempoMedioDias: number | null
  /** Respondidas dentro do prazo, entre as que já têm primeira resposta (90 dias). */
  noPrazoPct: number | null
  respondidas90d: number
  porAssunto: { assunto: string; rotulo: string; abertas: number }[]
}

/** Os números da lista, sobre os mesmos assuntos que `permissoes` lê (R2). */
export async function indicadoresAtendimento(permissoes: Permissoes | null): Promise<IndicadoresAtendimento> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const vazio: IndicadoresAtendimento = { abertas: 0, atrasadas: 0, tempoMedioDias: null, noPrazoPct: null, respondidas90d: 0, porAssunto: [] }
  const desde = somarDias(hojeSP(), -90)
  const { data, error } = await admin
    .from("portal_atendimentos")
    .select("assunto, situacao, prazo, primeira_resposta_em, created_at")
    .eq("emp_proprietaria_id", emp)
    .gte("created_at", `${desde}T00:00:00Z`)
    .limit(5000)
  const { data: abertasTodas } = await admin
    .from("portal_atendimentos")
    .select("assunto, prazo, primeira_resposta_em")
    .eq("emp_proprietaria_id", emp)
    .in("situacao", ATENDIMENTO_ABERTO)
    .limit(5000)
  if (error) return vazio

  const ve = (x: { assunto: unknown }) => podeVerAtendimento(permissoes, String(x.assunto))
  const hoje = hojeSP()
  const abertas = (abertasTodas ?? []).filter(ve)
  const porAssunto = ASSUNTOS_ATENDIMENTO.map((a) => ({
    assunto: a.chave,
    rotulo: a.rotulo,
    abertas: abertas.filter((x) => x.assunto === a.chave).length,
  })).filter((x) => x.abertas > 0)

  let soma = 0
  let n = 0
  let noPrazo = 0
  for (const r of data ?? []) {
    if (!r.primeira_resposta_em || !ve(r)) continue
    const dias = (new Date(String(r.primeira_resposta_em)).getTime() - new Date(String(r.created_at)).getTime()) / 86_400_000
    soma += Math.max(0, dias)
    n++
    if (!r.prazo || String(r.primeira_resposta_em).slice(0, 10) <= String(r.prazo)) noPrazo++
  }
  return {
    abertas: abertas.length,
    atrasadas: abertas.filter((x) => x.prazo && String(x.prazo) < hoje && !x.primeira_resposta_em).length,
    tempoMedioDias: n ? Math.round((soma / n) * 10) / 10 : null,
    noPrazoPct: n ? Math.round((noPrazo / n) * 100) : null,
    respondidas90d: n,
    porAssunto,
  }
}
