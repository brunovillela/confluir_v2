/**
 * Cadastro guiado de votações (Onda 1 de docs/plano-votacoes-cadastro-guiado.md).
 *
 * Regras puras, usadas no servidor e na tela: a ordem das etapas, o que falta
 * para o cadastro da rodada ficar completo (sem coluna nova no banco: tudo se
 * deriva do que já está cadastrado) e de onde retomar. Na Onda 2,
 * `pendenciasBasicasDaRodada` virou a fonte única das pendências: a revisão
 * do guiado, o aviso no alto da rodada e da assembleia, o selo da campanha e o
 * painel de Votações leem daqui. Os campos opcionais do resumo só entram nas
 * regras quando quem chama os carregou (as listas usam só o básico).
 */
import { ROTULOS_MODALIDADE, temUrna, temVotoOnline, type Modalidade } from "@/lib/assembleias-constantes"

/** Etapas do assistente, na ordem do roteiro do plano. */
export const ETAPAS_GUIADO = [
  "tema",
  "fontes",
  "seguir",
  "rodada-nome",
  "rodada-periodo",
  "rodada-tipos",
  "edital",
  "pergunta",
  "opcoes",
  "pergunta-mais",
  "aptos",
  "aptos-conferencia",
  "assembleia-tipo",
  "assembleia-local",
  "assembleia-datas",
  "assembleia-detalhes",
  "resultado",
  "assembleia-mais",
  "revisao",
] as const
export type EtapaGuiado = (typeof ETAPAS_GUIADO)[number]

export function etapaValida(v: string | null | undefined): EtapaGuiado | null {
  return (ETAPAS_GUIADO as readonly string[]).includes(v ?? "") ? (v as EtapaGuiado) : null
}

/** Grupo da etapa, para a barra de progresso. */
export const GRUPOS_GUIADO = ["Campanha", "Rodada", "Perguntas", "Aptos", "Assembleias", "Revisão"] as const
export type GrupoGuiado = (typeof GRUPOS_GUIADO)[number]

export function grupoDaEtapa(e: EtapaGuiado): GrupoGuiado {
  if (e === "tema" || e === "fontes" || e === "seguir") return "Campanha"
  if (e.startsWith("rodada-") || e === "edital") return "Rodada"
  if (e === "pergunta" || e === "opcoes" || e === "pergunta-mais") return "Perguntas"
  if (e === "aptos" || e === "aptos-conferencia") return "Aptos"
  if (e === "revisao") return "Revisão"
  return "Assembleias"
}

/** A rodada precisa de lista de aptos? Só quando há voto online (online ou híbrida). */
export function precisaDeAptos(tipos: readonly Modalidade[]): boolean {
  return tipos.some(temVotoOnline)
}

/** Modelos de opções de resposta. */
export const MODELOS_OPCOES: { rotulo: string; opcoes: string[] }[] = [
  { rotulo: "Aprovo / Rejeito / Abstenção", opcoes: ["Aprovo", "Rejeito", "Abstenção"] },
  { rotulo: "Sim / Não", opcoes: ["Sim", "Não"] },
  { rotulo: "Sim / Não / Abstenção", opcoes: ["Sim", "Não", "Abstenção"] },
  { rotulo: "A favor / Contra / Abstenção", opcoes: ["A favor", "Contra", "Abstenção"] },
]

/** Opções digitadas, uma por linha: sem vazias nem repetidas (sem diferenciar maiúsculas). */
export function limparOpcoes(texto: string): string[] {
  const vistas = new Set<string>()
  const saida: string[] = []
  for (const bruta of texto.split("\n")) {
    const o = bruta.trim().replace(/\s+/g, " ")
    if (!o) continue
    const k = o.toLocaleLowerCase("pt-BR")
    if (vistas.has(k)) continue
    vistas.add(k)
    saida.push(o)
  }
  return saida
}

/** "1ª rodada", "2ª rodada"… a partir de quantas a campanha já tem. */
export function sugerirNomeRodada(rodadasExistentes: number): string {
  return `${Math.max(0, rodadasExistentes) + 1}ª rodada`
}

export type GravidadePendencia = "bloqueia" | "atencao"

export type PendenciaGuiado = {
  chave: string
  gravidade: GravidadePendencia
  texto: string
  /** Etapa do assistente que resolve. */
  etapa: EtapaGuiado
  /** Assembleia a abrir na etapa (resultado da reunião) ou na página dela. */
  assembleiaId?: string
  /** Todas as assembleias a que a pendência se refere (filtro na página da assembleia). */
  assembleiaIds?: string[]
  /**
   * Onde se resolve, quando não é uma etapa do guiado: a página da rodada
   * (numa aba) ou a da assembleia. Sem isto, o link é o próprio guiado.
   */
  onde?: "rodada" | "aptos" | "divulgacao" | "urnas" | "apuracao"
}

export type ResumoRodadaGuiado = {
  temFonte: boolean
  inicio: string | null
  termino: string | null
  /** Número de opções de cada pergunta. */
  perguntas: { opcoes: number }[]
  aptos: number
  assembleias: {
    /** Para o botão Resolver abrir a reunião certa. */
    id?: string
    modalidade: Modalidade
    /** A reunião já começou (situação diferente de "antes"). */
    iniciada: boolean
    temAta: boolean
    resultadoLancado: boolean
    apuracaoEncerrada: boolean
    nome?: string | null
    /** 'YYYY-MM-DD'; `undefined` = não carregado (a regra não roda). */
    data_inicio?: string | null
    data_termino?: string | null
    /** A janela já fechou (situação "encerrada"). */
    encerrada?: boolean
    /** Urnas ativas cadastradas (só nas modalidades com urna). */
    urnas?: number
    /** Link da sala virtual sem data ou hora. */
    salaIncompleta?: boolean
  }[]
  /** Tipos declarados no assistente (ainda sem assembleia); vale junto com os das assembleias. */
  tiposDeclarados?: readonly Modalidade[]
  temEdital?: boolean
  /** Pessoas repetidas na lista de aptos. */
  aptosRepetidos?: number
  /** Mesários ativos da rodada (as urnas usam os da rodada). */
  mesariosAtivos?: number
}

/** "Uma assembleia … / 3 assembleias …" com o nome quando é uma só. */
function contagem(n: number, nome: string | null | undefined, um: string, varios: string): string {
  if (n !== 1) return varios.replace("{n}", String(n))
  return um.replace("{nome}", nome ? `"${nome}"` : "").replace(/\s+/g, " ")
}

/**
 * O que falta no cadastro da rodada. "bloqueia" = o cadastro está incompleto
 * (a votação não acontece direito sem isso); "atencao" = convém resolver.
 */
export function pendenciasBasicasDaRodada(r: ResumoRodadaGuiado): PendenciaGuiado[] {
  const p: PendenciaGuiado[] = []
  if (!r.temFonte) {
    p.push({ chave: "fonte", gravidade: "bloqueia", texto: "A campanha está sem fonte pagadora.", etapa: "fontes" })
  }
  // Sem assembleia ainda, o período pode vir da primeira (o guiado oferece
  // "Definir pela primeira assembleia"): a pendência é a da assembleia.
  if ((!r.inicio || !r.termino) && r.assembleias.length > 0) {
    p.push({ chave: "periodo", gravidade: "bloqueia", texto: "Falta o período da rodada (início e término).", etapa: "rodada-periodo" })
  }
  if (r.perguntas.length === 0) {
    p.push({ chave: "perguntas", gravidade: "bloqueia", texto: "Nenhuma pergunta cadastrada.", etapa: "pergunta" })
  } else {
    const poucas = r.perguntas.filter((q) => q.opcoes < 2).length
    if (poucas > 0) {
      p.push({
        chave: "opcoes",
        gravidade: "bloqueia",
        texto:
          poucas === 1
            ? "Uma pergunta tem menos de duas opções de resposta."
            : `${poucas} perguntas têm menos de duas opções de resposta.`,
        // A lista das perguntas (com o atalho para a aba Perguntas): a etapa
        // "opcoes" só cria pergunta nova, não completa uma existente.
        etapa: "pergunta-mais",
      })
    }
  }
  const tipos = new Set<Modalidade>([...(r.tiposDeclarados ?? []), ...r.assembleias.map((a) => a.modalidade)])
  if (precisaDeAptos([...tipos]) && r.aptos === 0) {
    p.push({
      chave: "aptos",
      gravidade: "bloqueia",
      texto: "Há votação online, mas a lista de aptos a votar está vazia.",
      etapa: "aptos",
    })
  }
  if (r.assembleias.length === 0) {
    p.push({ chave: "assembleias", gravidade: "bloqueia", texto: "Nenhuma assembleia cadastrada.", etapa: "assembleia-tipo" })
  }
  const declaradasSemAssembleia = (r.tiposDeclarados ?? []).filter((t) => !r.assembleias.some((a) => a.modalidade === t))
  if (r.assembleias.length > 0 && declaradasSemAssembleia.length > 0) {
    p.push({
      chave: "tipos-sem-assembleia",
      gravidade: "atencao",
      texto: `Você marcou ${declaradasSemAssembleia.map((t) => ROTULOS_MODALIDADE[t]).join(", ")}, mas ainda não cadastrou assembleia desse tipo.`,
      etapa: "assembleia-tipo",
    })
  }
  // Datas das assembleias (só quando carregadas).
  const comData = r.assembleias.filter((a) => a.data_inicio !== undefined)
  const semData = comData.filter((a) => !a.data_inicio)
  if (semData.length > 0) {
    p.push({
      chave: "assembleia-sem-data",
      gravidade: "bloqueia",
      texto: contagem(semData.length, semData[0].nome, "A assembleia {nome} está sem data.", "{n} assembleias estão sem data."),
      etapa: "revisao",
      onde: "rodada",
      assembleiaIds: semData.flatMap((a) => (a.id ? [a.id] : [])),
    })
  }
  const dia = (v: string | null | undefined) => (v ?? "").slice(0, 10) || null
  const ini = dia(r.inicio)
  const fim = dia(r.termino)
  const fora = comData.filter((a) => {
    const ai = dia(a.data_inicio)
    const at = dia(a.data_termino) ?? ai
    return (!!ini && !!ai && ai < ini) || (!!fim && !!at && at > fim)
  })
  if (fora.length > 0) {
    p.push({
      chave: "assembleia-fora-periodo",
      gravidade: "bloqueia",
      texto: contagem(
        fora.length,
        fora[0].nome,
        "A assembleia {nome} fica fora do período da rodada.",
        "{n} assembleias ficam fora do período da rodada."
      ),
      etapa: "revisao",
      onde: "rodada",
      assembleiaIds: fora.flatMap((a) => (a.id ? [a.id] : [])),
    })
  }
  // Urnas e mesários (só quando carregados).
  const semUrna = r.assembleias.filter((a) => temUrna(a.modalidade) && a.urnas === 0 && !a.apuracaoEncerrada)
  if (semUrna.length > 0) {
    p.push({
      chave: "sem-urna",
      gravidade: "bloqueia",
      texto: contagem(
        semUrna.length,
        semUrna[0].nome,
        "A assembleia {nome} é presencial com urnas e não tem urna cadastrada.",
        "{n} assembleias presenciais com urnas não têm urna cadastrada."
      ),
      etapa: "revisao",
      onde: "urnas",
      assembleiaId: semUrna[0].id,
      assembleiaIds: semUrna.flatMap((a) => (a.id ? [a.id] : [])),
    })
  }
  const comUrnaAberta = r.assembleias.filter((a) => temUrna(a.modalidade) && !a.apuracaoEncerrada)
  if (comUrnaAberta.length > 0 && r.mesariosAtivos === 0) {
    p.push({
      chave: "sem-mesario",
      gravidade: "bloqueia",
      texto: "Há votação com urnas e nenhum mesário ativo na rodada.",
      etapa: "revisao",
      onde: "urnas",
      assembleiaId: comUrnaAberta[0].id,
      assembleiaIds: comUrnaAberta.flatMap((a) => (a.id ? [a.id] : [])),
    })
  }
  // Atenção.
  if (precisaDeAptos([...tipos]) && r.temEdital === false) {
    p.push({ chave: "edital", gravidade: "atencao", texto: "Há votação online e o edital não foi enviado.", etapa: "edital", onde: "divulgacao" })
  }
  if ((r.aptosRepetidos ?? 0) > 0) {
    p.push({
      chave: "aptos-repetidos",
      gravidade: "atencao",
      texto: `${r.aptosRepetidos} pessoa(s) repetida(s) na lista de aptos.`,
      etapa: "aptos-conferencia",
      onde: "aptos",
    })
  }
  const salaIncompleta = r.assembleias.filter((a) => a.salaIncompleta)
  if (salaIncompleta.length > 0) {
    p.push({
      chave: "sala-incompleta",
      gravidade: "atencao",
      texto: contagem(
        salaIncompleta.length,
        salaIncompleta[0].nome,
        "A sala virtual da assembleia {nome} tem link, mas falta a data ou a hora.",
        "{n} salas virtuais têm link, mas falta a data ou a hora."
      ),
      etapa: "revisao",
      onde: "rodada",
      assembleiaIds: salaIncompleta.flatMap((a) => (a.id ? [a.id] : [])),
    })
  }
  // Fechada e não apurada (a reunião tem a regra própria, abaixo).
  const naoApuradas = r.assembleias.filter((a) => a.encerrada && !a.apuracaoEncerrada && a.modalidade !== "reuniao")
  if (naoApuradas.length > 0) {
    p.push({
      chave: "nao-apurada",
      gravidade: "atencao",
      texto: contagem(
        naoApuradas.length,
        naoApuradas[0].nome,
        "A assembleia {nome} já fechou e a apuração não foi encerrada.",
        "{n} assembleias já fecharam e a apuração não foi encerrada."
      ),
      etapa: "revisao",
      onde: "apuracao",
      assembleiaId: naoApuradas[0].id,
      assembleiaIds: naoApuradas.flatMap((a) => (a.id ? [a.id] : [])),
    })
  }
  const reunioes = r.assembleias.filter((a) => a.modalidade === "reuniao" && a.iniciada && !a.apuracaoEncerrada)
  const listaSemResultado = reunioes.filter((a) => !a.resultadoLancado)
  const semResultado = listaSemResultado.length
  if (semResultado > 0) {
    p.push({
      chave: "reuniao-resultado",
      gravidade: "atencao",
      texto:
        semResultado === 1
          ? "Uma reunião já realizada está sem o resultado lançado."
          : `${semResultado} reuniões já realizadas estão sem o resultado lançado.`,
      etapa: listaSemResultado[0].id ? "resultado" : "revisao",
      assembleiaId: listaSemResultado[0].id,
      assembleiaIds: listaSemResultado.flatMap((a) => (a.id ? [a.id] : [])),
    })
  }
  const listaSemAta = reunioes.filter((a) => !a.temAta)
  const semAta = listaSemAta.length
  if (semAta > 0) {
    p.push({
      chave: "reuniao-ata",
      gravidade: "atencao",
      texto: semAta === 1 ? "Uma reunião já realizada está sem a ata." : `${semAta} reuniões já realizadas estão sem a ata.`,
      etapa: listaSemAta[0].id ? "resultado" : "revisao",
      assembleiaId: listaSemAta[0].id,
      assembleiaIds: listaSemAta.flatMap((a) => (a.id ? [a.id] : [])),
    })
  }
  return p
}

/**
 * O que mostrar na página de uma assembleia: as pendências dela e as que
 * bloqueiam a rodada inteira (perguntas, aptos, período…).
 */
export function pendenciasDaAssembleia(p: readonly PendenciaGuiado[], assembleiaId: string): PendenciaGuiado[] {
  return p.filter((x) => (x.assembleiaIds ? x.assembleiaIds.includes(assembleiaId) : x.gravidade === "bloqueia"))
}

/** Link que resolve a pendência: o guiado na etapa certa, ou a aba/página onde se corrige. */
export function hrefPendencia(p: PendenciaGuiado, rodadaId: string): string {
  const raiz = "/painel/representacao/votacoes"
  switch (p.onde) {
    case "rodada":
      return `${raiz}/rodadas/${rodadaId}`
    case "aptos":
    case "divulgacao":
      return `${raiz}/rodadas/${rodadaId}?aba=${p.onde}`
    case "urnas":
    case "apuracao":
      return p.assembleiaId ? `${raiz}/assembleias/${p.assembleiaId}?aba=${p.onde}` : `${raiz}/rodadas/${rodadaId}`
    default: {
      const q = new URLSearchParams({ rodada: rodadaId, etapa: p.etapa })
      if (p.assembleiaId) q.set("assembleia", p.assembleiaId)
      return `${raiz}/guiado?${q.toString()}`
    }
  }
}

/** O cadastro da rodada está incompleto? (alguma pendência que bloqueia) */
export function cadastroIncompleto(p: readonly PendenciaGuiado[]): boolean {
  return p.some((x) => x.gravidade === "bloqueia")
}

/** De onde retomar: a etapa da primeira pendência que bloqueia; sem nenhuma, a revisão. */
export function etapaParaRetomar(p: readonly PendenciaGuiado[]): EtapaGuiado {
  return p.find((x) => x.gravidade === "bloqueia")?.etapa ?? "revisao"
}

/**
 * A janela da assembleia cabe no período da rodada? Se não, devolve o período
 * ajustado que a cobre (para a tela oferecer "ajustar o período"). Datas em
 * 'YYYY-MM-DD'; ponta nula = aberta.
 */
export function periodoQueCobre(
  rodada: { inicio: string | null; termino: string | null },
  assembleia: { inicio: string | null; termino: string | null }
): { inicio: string | null; termino: string | null } | null {
  const ai = assembleia.inicio?.slice(0, 10) ?? null
  const at = (assembleia.termino ?? assembleia.inicio)?.slice(0, 10) ?? null
  let inicio = rodada.inicio?.slice(0, 10) ?? null
  let termino = rodada.termino?.slice(0, 10) ?? null
  let mudou = false
  if (ai && inicio && ai < inicio) {
    inicio = ai
    mudou = true
  }
  if (at && termino && at > termino) {
    termino = at
    mudou = true
  }
  return mudou ? { inicio, termino } : null
}

/**
 * Versão curta para listas (panorama da campanha), sem as opções de cada
 * pergunta nem o resultado das reuniões: só o que bloqueia e se sabe pelo resumo.
 */
export function incompletoPeloResumo(r: {
  legado?: boolean
  inicio: string | null
  termino: string | null
  perguntas: number
  aptos: number
  modalidades: readonly Modalidade[]
}): boolean {
  if (r.legado) return false
  return cadastroIncompleto(
    pendenciasBasicasDaRodada({
      temFonte: true,
      inicio: r.inicio,
      termino: r.termino,
      perguntas: Array.from({ length: r.perguntas }, () => ({ opcoes: 2 })),
      aptos: r.aptos,
      assembleias: r.modalidades.map((modalidade) => ({
        modalidade,
        iniciada: false,
        temAta: true,
        resultadoLancado: true,
        apuracaoEncerrada: false,
      })),
    })
  )
}
