"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { ligarRecepcoes, tentarDeNovo } from "@/lib/acesso-pessoas"
import { requirePermissao } from "@/lib/auth"
import { deCampoDataHora, formatarDataHora } from "@/lib/formato"
import {
  avisarAvaliacao,
  avisarMudancaDoEvento,
  descreverAvisos,
  enviarRsvp,
} from "@/lib/db/eventos-emails"
import { type EstadoForm } from "@/lib/contas"
import {
  capacidadeDoEvento,
  estadoDoRsvp,
  marcarInscricoesEncerradas,
  obterEvento,
  podeFecharInscricoes,
  podeReabrirInscricoes,
  type SituacaoEvento,
} from "@/lib/db/eventos"
import {
  conciliarFiliados,
  sincronizarAgenda,
} from "@/lib/db/eventos-filiados"
import { eventoJaAconteceu } from "@/lib/db/eventos-portal"
import { lerProjetoDoForm, projetoDoEvento } from "@/lib/db/projetos"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Eventos — escrita da gestão.
 *
 * Criar e editar exige `eventos_gestao`. A recepção (`eventos_recepcao`) não
 * passa por aqui: ela só confirma presença, em ações próprias.
 */

const BASE = "/painel/eventos"
const MAX_CARD = 5 * 1024 * 1024
const TIPOS_CARD: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

function txt(fd: FormData, campo: string): string {
  return String(fd.get(campo) ?? "").trim()
}

function num(fd: FormData, campo: string): number | null {
  const v = txt(fd, campo)
  if (!v) return null
  const n = Number(v.replace(",", "."))
  return Number.isFinite(n) ? n : null
}

function marcado(fd: FormData, campo: string): boolean {
  return fd.get(campo) === "on"
}

/** Texto → slug de URL: minúsculo, sem acento, hífens. */
function gerarSlug(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
}

/** Datas do período, uma por dia — a presença é registrada por dia. */
/**
 * Data de calendário BRASILEIRA (AAAA-MM-DD) de um instante.
 *
 * Não dá para usar UTC aqui: o servidor roda em UTC e uma reunião das 20h às
 * 22h atravessa a meia-noite lá, virando dois dias de evento — dois turnos de
 * recepção e um comparecimento diluído por dois. O dia do evento é o dia de
 * quem vai a ele.
 */
function dataLocal(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso))
}

function diasEntre(inicioIso: string, terminoIso: string): string[] {
  const dias: string[] = []
  const [ai, mi, di] = dataLocal(inicioIso).split("-").map(Number)
  const limite = dataLocal(terminoIso)

  // O cursor anda em UTC apenas como aritmética de calendário — os extremos já
  // vieram convertidos para o fuso de São Paulo acima.
  const cursor = new Date(Date.UTC(ai, mi - 1, di))
  // Teto de 60 dias: evento maior que isso é erro de digitação, não congresso.
  while (dias.length < 60) {
    const dia = cursor.toISOString().slice(0, 10)
    dias.push(dia)
    if (dia >= limite) break
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return dias
}

// ── Criar e editar ───────────────────────────────────────────────────────────

export async function salvarEvento(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("eventos_gestao")
  const id = txt(fd, "id")

  const titulo = txt(fd, "titulo")
  if (titulo.length < 3) return { erro: "Informe o título do evento." }

  const inicio = txt(fd, "inicio")
  const termino = txt(fd, "termino")
  if (!inicio || !termino) {
    return { erro: "Informe o início e o término do evento." }
  }
  if (deCampoDataHora(termino)! < deCampoDataHora(inicio)!) {
    return { erro: "O término não pode ser anterior ao início." }
  }

  const lotacao = num(fd, "lotacao_maxima")
  if (lotacao !== null && lotacao < 1) {
    return { erro: "A lotação máxima deve ser maior que zero." }
  }
  const overbooking = num(fd, "overbooking_percentual") ?? 0
  if (overbooking < 0 || overbooking > 100) {
    return { erro: "O overbooking deve ficar entre 0 e 100%." }
  }
  if (overbooking > 0 && lotacao === null) {
    return {
      erro: "Overbooking só faz sentido com lotação máxima definida — é sobre ela que o percentual incide.",
    }
  }

  const cota = num(fd, "cota_convidados")
  if (cota !== null && cota < 0) {
    return { erro: "A cota de convidados não pode ser negativa." }
  }
  if (cota !== null && cota > 0 && lotacao === null) {
    return {
      erro: "Guardar vagas para convidados exige lotação máxima definida — é dela que a reserva sai.",
    }
  }

  const rsvpAbre = txt(fd, "rsvp_abre_em")
  if (marcado(fd, "exige_rsvp") && !rsvpAbre) {
    return {
      erro: "Informe quando a confirmação de presença abre — sem data, a pergunta chegaria junto com a inscrição e não diria nada.",
    }
  }
  if (rsvpAbre && deCampoDataHora(rsvpAbre)! > deCampoDataHora(termino)!) {
    return {
      erro: "A confirmação de presença abriria depois do fim do evento.",
    }
  }

  const abrem = txt(fd, "inscricoes_abrem_em")
  const fecham = txt(fd, "inscricoes_fecham_em")
  if (abrem && fecham && deCampoDataHora(fecham)! < deCampoDataHora(abrem)!) {
    return { erro: "O fim das inscrições não pode ser antes da abertura." }
  }

  // Projeto do evento (opcional): as viagens pedidas para ele herdam o
  // projeto. Mantido como estava, vale mesmo se o projeto já foi finalizado.
  const projetoEscolhido = txt(fd, "projeto_id") || null
  const projetoAtual = id ? ((await projetoDoEvento(id))?.id ?? null) : null
  if (projetoEscolhido && projetoEscolhido !== projetoAtual) {
    const lido = await lerProjetoDoForm(fd)
    if ("erro" in lido) return { erro: lido.erro }
  }

  const admin = await createAdminClient()
  const emp = await tenantAtual()

  // Card do evento (opcional) no bucket privado.
  let cardUrl: string | undefined
  const arquivo = fd.get("card")
  if (arquivo instanceof File && arquivo.size > 0) {
    if (arquivo.size > MAX_CARD) {
      return { erro: "A imagem do card deve ter no máximo 5 MB." }
    }
    const extensao = TIPOS_CARD[arquivo.type]
    if (!extensao) return { erro: "O card deve ser JPG, PNG ou WebP." }
    const caminho = `cards/${Date.now()}.${extensao}`
    const { error: erroUpload } = await admin.storage
      .from("eventos")
      .upload(caminho, arquivo, { contentType: arquivo.type })
    if (erroUpload) {
      return { erro: `Falha ao subir o card: ${mensagemErro(erroUpload)}` }
    }
    cardUrl = caminho
  }

  const dados: Record<string, unknown> = {
    titulo,
    descricao: txt(fd, "descricao") || null,
    local: txt(fd, "local") || null,
    endereco: txt(fd, "endereco") || null,
    inicio: deCampoDataHora(inicio),
    termino: deCampoDataHora(termino),
    lotacao_maxima: lotacao,
    overbooking_percentual: overbooking,
    inscricoes_abrem_em: deCampoDataHora(abrem),
    inscricoes_fecham_em: deCampoDataHora(fecham),
    limite_inscricoes: num(fd, "limite_inscricoes"),
    cota_convidados: cota,
    exige_aprovacao: marcado(fd, "exige_aprovacao"),
    confirma_filiado_automatico: marcado(fd, "confirma_filiado_automatico"),
    exige_foto: marcado(fd, "exige_foto"),
    exige_rsvp: marcado(fd, "exige_rsvp"),
    lembrete_vespera: marcado(fd, "lembrete_vespera"),
    certificado: marcado(fd, "certificado"),
    rsvp_abre_em: deCampoDataHora(rsvpAbre),
    projeto_id: projetoEscolhido,
    updated_at: new Date().toISOString(),
  }
  if (cardUrl) dados.card_url = cardUrl

  let eventoId = id
  if (id) {
    const { error } = await admin
      .from("eventos")
      .update(dados)
      .eq("id", id)
      .eq("emp_proprietaria_id", emp)
    if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  } else {
    // Slug único por tenant: se colidir, sufixa com um número.
    const base = gerarSlug(titulo) || "evento"
    let slug = base
    for (let i = 2; i <= 20; i++) {
      const { data: existe } = await admin
        .from("eventos")
        .select("id")
        .eq("emp_proprietaria_id", emp)
        .eq("slug", slug)
        .maybeSingle()
      if (!existe) break
      slug = `${base}-${i}`
    }

    const { data: criado, error } = await admin
      .from("eventos")
      .insert({
        ...dados,
        slug,
        emp_proprietaria_id: emp,
        situacao: "rascunho",
        criado_por: sessao.usuario.id,
      })
      .select("id")
      .single()
    if (error || !criado) {
      return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
    }
    eventoId = criado.id as string
  }

  await sincronizarDias(
    eventoId,
    emp,
    deCampoDataHora(inicio)!,
    deCampoDataHora(termino)!
  )

  // Espelha na Agenda da entidade — é assim que o evento aparece para quem
  // não recebeu o link, inclusive no portal do filiado.
  const salvo = await obterEvento(eventoId)
  if (salvo) await sincronizarAgenda(salvo)

  revalidatePath(BASE)
  revalidatePath(`${BASE}/${eventoId}`)
  revalidatePath("/painel/ferramentas/agenda")
  redirect(`${BASE}/${eventoId}?salvo=1`)
}

/**
 * Mantém `eventos_dias` alinhado ao período. Acrescenta os dias que faltam e
 * remove os que saíram do intervalo — mas NUNCA um dia que já tem presença
 * registrada, porque isso apagaria o comparecimento de quem esteve lá.
 */
async function sincronizarDias(
  eventoId: string,
  emp: string,
  inicio: string,
  termino: string
): Promise<void> {
  const admin = await createAdminClient()
  const desejados = diasEntre(inicio, termino)

  const { data: atuais } = await admin
    .from("eventos_dias")
    .select("id, data")
    .eq("emp_proprietaria_id", emp)
    .eq("evento_id", eventoId)
  const existentes = new Map(
    (atuais ?? []).map((d) => [d.data as string, d.id as string])
  )

  const novos = desejados
    .filter((d) => !existentes.has(d))
    .map((d) => ({
      emp_proprietaria_id: emp,
      evento_id: eventoId,
      data: d,
      ordem: desejados.indexOf(d) + 1,
    }))
  if (novos.length > 0) {
    await admin.from("eventos_dias").insert(novos)
  }

  const sobrando = [...existentes.entries()].filter(
    ([data]) => !desejados.includes(data)
  )
  for (const [, diaId] of sobrando) {
    const { count } = await admin
      .from("eventos_presencas")
      .select("id", { count: "exact", head: true })
      .eq("dia_id", diaId)
    if ((count ?? 0) === 0) {
      await admin.from("eventos_dias").delete().eq("id", diaId)
    }
  }
}

// ── Ciclo de vida ────────────────────────────────────────────────────────────

/**
 * Publicar, encerrar, adiar ou cancelar.
 *
 * Adiar e cancelar guardam o MOTIVO porque ele vai no e-mail aos inscritos —
 * "o evento foi adiado" sem explicação gera mais dúvida do que informação.
 */
export async function mudarSituacaoEvento(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  await requirePermissao("eventos_gestao")
  const id = txt(fd, "id")
  const nova = txt(fd, "situacao") as SituacaoEvento
  if (!id) return { erro: "Evento inválido." }

  const validas: SituacaoEvento[] = [
    "rascunho",
    "publicado",
    "encerrado",
    "adiado",
    "cancelado",
  ]
  if (!validas.includes(nova)) return { erro: "Situação inválida." }

  const evento = await obterEvento(id)
  if (!evento) return { erro: "Evento não encontrado." }

  const motivo = txt(fd, "motivo")
  if ((nova === "cancelado" || nova === "adiado") && !motivo) {
    return {
      erro: "Descreva o motivo — ele vai no aviso enviado a quem se inscreveu.",
    }
  }

  if (nova === "publicado") {
    if (!evento.titulo || !evento.inicio) {
      return { erro: "Complete título e período antes de publicar." }
    }
  }

  const adiadoPara = txt(fd, "adiado_para")

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { error } = await admin
    .from("eventos")
    .update({
      situacao: nova,
      motivo_situacao: motivo || null,
      // Adiar SEM data é caso previsto: fica nulo e a tela diz "sem nova data".
      adiado_para:
        nova === "adiado" ? deCampoDataHora(adiadoPara) : null,
      situacao_em: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
  if (error) return { erro: `Não foi possível atualizar: ${mensagemErro(error)}` }

  const atual = await obterEvento(id)
  if (atual) await sincronizarAgenda(atual)

  revalidatePath(BASE)
  revalidatePath(`${BASE}/${id}`)
  revalidatePath("/painel/ferramentas/agenda")

  // Cancelar e adiar avisam quem se inscreveu. O envio não pode desfazer a
  // mudança — mas o resultado vai na resposta: um aviso que não saiu em
  // silêncio é pior que um erro na tela.
  if (nova === "cancelado" || nova === "adiado") {
    const atualizado = await obterEvento(id)
    const avisos = atualizado
      ? await avisarMudancaDoEvento(atualizado, nova, motivo || null)
      : { enviados: 0, semEmail: 0, falharam: 0 }
    return {
      ok: `${nova === "cancelado" ? "Evento cancelado" : "Evento adiado"}. ${descreverAvisos(avisos)}`,
    }
  }

  return {
    ok:
      nova === "publicado"
        ? "Evento publicado — o link já está no ar."
        : "Situação atualizada.",
  }
}

// ── Avaliação de inscrições ──────────────────────────────────────────────────

export async function avaliarInscricao(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("eventos_gestao")
  const id = txt(fd, "inscricao_id")
  const decisao = txt(fd, "decisao")
  if (!id) return { erro: "Inscrição inválida." }
  if (!["confirmada", "recusada", "lista_espera", "cancelada"].includes(decisao)) {
    return { erro: "Decisão inválida." }
  }
  const motivo = decisao === "cancelada" ? "Cancelada a pedido" : txt(fd, "motivo")
  if (decisao === "recusada" && !motivo) {
    return { erro: "Descreva o motivo da recusa — ele vai no e-mail à pessoa." }
  }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: insc } = await admin
    .from("eventos_inscricoes")
    .select("evento_id, situacao")
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!insc) return { erro: "Inscrição não encontrada." }
  const jaEstava = insc.situacao === decisao

  // Cancelar a pedido: as mesmas travas do cancelamento pelo portal.
  if (decisao === "cancelada") {
    if (jaEstava) return { ok: "A inscrição já estava cancelada." }
    if (insc.situacao === "recusada") {
      return { erro: "Esta inscrição foi recusada — não há o que cancelar." }
    }
    const ev = await obterEvento(insc.evento_id as string)
    if (ev && eventoJaAconteceu(ev)) return { erro: "O evento já aconteceu — a inscrição fica como registro." }
    const { count, error: erroPresenca } = await admin
      .from("eventos_presencas")
      .select("id", { count: "exact", head: true })
      .eq("inscricao_id", id)
    if (erroPresenca) return { erro: `Não foi possível conferir a presença: ${mensagemErro(erroPresenca)}` }
    if ((count ?? 0) > 0) return { erro: "Esta pessoa já tem presença registrada neste evento." }
  }

  // Confirmar à mão também esbarra nas vagas (lotação + overbooking, ou o
  // limite de inscrições): antes confirmava sempre, e só depois a página
  // acusava que os confirmados passaram da lotação do local.
  if (decisao === "confirmada" && !jaEstava) {
    const ev = await obterEvento(insc.evento_id as string)
    if (ev) {
      const cap = await capacidadeDoEvento(ev)
      if (cap.vagas !== null && cap.confirmadas >= cap.vagas) {
        return {
          erro: `As vagas acabaram: ${cap.confirmadas.toLocaleString("pt-BR")} confirmada(s) de ${cap.vagas.toLocaleString("pt-BR")}. Para confirmar mais alguém, libere uma vaga ou aumente a lotação ou o limite de inscrições em Editar.`,
        }
      }
    }
  }

  const { error } = await admin
    .from("eventos_inscricoes")
    .update({
      situacao: decisao,
      motivo: motivo || null,
      avaliada_por: sessao.usuario.id,
      avaliada_em: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }

  revalidatePath(`${BASE}/${insc.evento_id as string}`)

  // Reavaliar para a MESMA situação não reenvia: apertar o botão duas vezes
  // não deve mandar dois e-mails iguais para a pessoa.
  if (jaEstava) return { ok: "Inscrição atualizada." }

  // A pessoa é quem pediu: sem e-mail de recusa e sem chamar a lista de espera.
  if (decisao === "cancelada") return { ok: "Inscrição cancelada a pedido. Nenhum e-mail foi enviado." }

  const evento = await obterEvento(insc.evento_id as string)
  if (!evento) return { ok: "Inscrição atualizada." }
  const avisos = await avisarAvaliacao(
    evento,
    id,
    decisao as "confirmada" | "recusada" | "lista_espera",
    motivo || null
  )
  return { ok: `Inscrição atualizada. ${descreverAvisos(avisos)}` }
}

/** Dispara o RSVP para os confirmados. */
export async function enviarRsvpAction(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  await requirePermissao("eventos_gestao")
  const id = txt(fd, "id")
  const evento = await obterEvento(id)
  if (!evento) return { erro: "Evento não encontrado." }
  if (!evento.exige_rsvp) {
    return { erro: "Este evento não pede RSVP — ligue a opção em Editar." }
  }

  const estado = estadoDoRsvp(evento)
  if (estado.situacao === "sem_data") {
    return { erro: "Defina em Editar quando a confirmação de presença abre." }
  }
  if (estado.situacao === "aguardando") {
    return {
      erro: `A confirmação de presença só abre em ${formatarDataHora(estado.abreEm)}. Antecipe a data em Editar se quiser perguntar agora.`,
    }
  }

  const avisos = await enviarRsvp(evento, marcado(fd, "reenviar"))
  if (avisos.enviados === 0 && avisos.semEmail === 0 && avisos.falharam === 0) {
    return {
      ok: "Ninguém para perguntar: ou todos já responderam, ou ainda não há confirmados.",
    }
  }

  revalidatePath(`${BASE}/${id}`)
  return { ok: descreverAvisos(avisos) }
}

/**
 * Casa por CPF os inscritos que ainda não estão ligados a uma filiação.
 *
 * Roda sob demanda porque o vínculo pode nascer depois: inscrições feitas
 * antes desta ligação existir, e gente que se filia DEPOIS de se inscrever
 * num evento.
 */
export async function conciliarFiliadosAction(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  await requirePermissao("eventos_gestao")
  const id = txt(fd, "id")
  if (!id) return { erro: "Evento inválido." }

  const { conferidas, casadas } = await conciliarFiliados(id)
  revalidatePath(`${BASE}/${id}`)

  if (conferidas === 0) {
    return { ok: "Todos os inscritos com CPF já estão ligados à filiação." }
  }
  return {
    ok: `${conferidas} inscrito(s) sem vínculo conferido(s); ${casadas} casado(s) com uma filiação.`,
  }
}

/**
 * Fechar as inscrições à mão (26/11/2026). O link público e o portal deixam de
 * aceitar inscrição; a reserva interna de convidados continua. Ninguém é
 * avisado: quem já se inscreveu não muda de situação.
 */
export async function fecharInscricoesAction(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("eventos_gestao")
  const id = txt(fd, "id")
  if (!id) return { erro: "Evento inválido." }
  const evento = await obterEvento(id)
  if (!evento) return { erro: "Evento não encontrado." }
  if (evento.inscricoes_encerradas_em) return { ok: "As inscrições já estavam fechadas." }
  if (!podeFecharInscricoes(evento)) {
    return { erro: "Só dá para fechar as inscrições de evento publicado e com o prazo de inscrição em aberto." }
  }
  const mensagem = txt(fd, "mensagem")
  if (mensagem.length > 300) return { erro: "A mensagem passa de 300 caracteres — encurte para caber no aviso." }
  const r = await marcarInscricoesEncerradas(id, true, sessao.usuario.id, mensagem || null)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`${BASE}/${id}`)
  return { ok: "Inscrições fechadas." }
}

/** Reabrir: só enquanto o prazo configurado não terminou. */
export async function reabrirInscricoesAction(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  await requirePermissao("eventos_gestao")
  const id = txt(fd, "id")
  if (!id) return { erro: "Evento inválido." }
  const evento = await obterEvento(id)
  if (!evento) return { erro: "Evento não encontrado." }
  if (!evento.inscricoes_encerradas_em) return { ok: "As inscrições já estavam abertas." }
  if (!podeReabrirInscricoes(evento)) {
    return {
      erro:
        evento.situacao !== "publicado"
          ? "Só dá para reabrir as inscrições de evento publicado."
          : "O prazo de inscrição configurado já terminou. Para reabrir, mude o prazo em Editar.",
    }
  }
  const r = await marcarInscricoesEncerradas(id, false, null)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`${BASE}/${id}`)
  return { ok: "Inscrições reabertas." }
}

/** Em quais recepções o evento cadastra os confirmados nas catracas (29/12/2026). */
export async function ligarRecepcoesAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("eventos_gestao")
  const id = txt(fd, "id")
  if (!id) return { erro: "Evento inválido." }
  const r = await ligarRecepcoes(id, fd.getAll("agente_id").map(String), sessao.usuario.id as string)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`${BASE}/${id}`)
  return { ok: "Salvo. O agente de cada recepção atualiza as catracas em cerca de um minuto." }
}

export async function reenviarCatracasAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await requirePermissao("eventos_gestao")
  const id = txt(fd, "id")
  if (!id) return { erro: "Evento inválido." }
  const r = await tentarDeNovo(id)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`${BASE}/${id}`)
  return { ok: "O agente tenta de novo em cerca de um minuto." }
}
