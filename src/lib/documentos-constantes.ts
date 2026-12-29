/**
 * Gestão documental (Ferramentas › Documentos): tipos, partes e regras puras.
 * O que vale para todas as entidades mora aqui; sigla, código e prazos são
 * configuração de cada uma (nunca neste arquivo). Sem banco: usado nas telas,
 * no servidor e nos testes de unidade.
 */

export type TipoControlado =
  | "politica"
  | "manual"
  | "procedimento"
  | "instrucao"
  | "formulario"
  | "especificacao_treinamento"

export type ParteModelo = { chave: string; titulo: string }

const COMUNS_INICIO: ParteModelo[] = [
  { chave: "objetivo", titulo: "Objetivo" },
  { chave: "abrangencia", titulo: "Abrangência" },
  { chave: "responsabilidades", titulo: "Responsabilidades" },
  { chave: "siglas", titulo: "Siglas e definições" },
]
const COMUNS_FIM: ParteModelo[] = [
  { chave: "referencias", titulo: "Referências" },
  { chave: "registros", titulo: "Registros associados" },
  { chave: "vigencia", titulo: "Vigência e revisão" },
]

const TIPOS: Record<TipoControlado, { rotulo: string; finalidade: string; partes: ParteModelo[] }> = {
  politica: {
    rotulo: "Política",
    finalidade: "Definir princípios e regras gerais",
    partes: [
      { chave: "principios", titulo: "Princípios" },
      { chave: "diretrizes", titulo: "Diretrizes" },
      { chave: "excecoes", titulo: "Exceções e descumprimento" },
    ],
  },
  manual: {
    rotulo: "Manual",
    finalidade: "Reunir as orientações de um tema ou área, para consulta",
    partes: [
      { chave: "apresentacao", titulo: "Apresentação" },
      { chave: "orientacoes", titulo: "Orientações por tema" },
      { chave: "relacionados", titulo: "Documentos relacionados" },
    ],
  },
  procedimento: {
    rotulo: "Procedimento",
    finalidade: "Dizer quem faz o quê, quando e em que ordem",
    partes: [
      { chave: "descricao", titulo: "Descrição do procedimento" },
      { chave: "controles", titulo: "Controles" },
    ],
  },
  instrucao: {
    rotulo: "Instrução de trabalho",
    finalidade: "Ensinar uma atividade passo a passo",
    partes: [
      { chave: "recursos", titulo: "Recursos necessários" },
      { chave: "seguranca", titulo: "Cuidados de segurança" },
      { chave: "etapas", titulo: "Etapas da atividade" },
      { chave: "problemas", titulo: "O que fazer em caso de problema" },
    ],
  },
  formulario: {
    rotulo: "Formulário",
    finalidade: "Coletar dados e comprovar uma atividade",
    partes: [
      { chave: "instrucoes", titulo: "Instruções de preenchimento" },
      { chave: "campos", titulo: "Campos" },
      { chave: "declaracoes", titulo: "Declarações e assinaturas" },
    ],
  },
  especificacao_treinamento: {
    rotulo: "Especificação de treinamento",
    finalidade: "Descrever um treinamento cadastrado em Pessoal",
    partes: [
      { chave: "identificacao", titulo: "Identificação do treinamento" },
      { chave: "publico", titulo: "Público-alvo" },
      { chave: "objetivos_aprendizagem", titulo: "Objetivos de aprendizagem" },
      { chave: "conteudo", titulo: "Conteúdo programático" },
      { chave: "metodologia", titulo: "Metodologia" },
      { chave: "avaliacao", titulo: "Avaliação e certificação" },
    ],
  },
}

/** Tipos que a pessoa redige aqui. A especificação de treinamento é derivada de Pessoal. */
export const TIPOS_REDIGIDOS: TipoControlado[] = ["politica", "manual", "procedimento", "instrucao", "formulario"]

export function ehTipoRedigido(v: unknown): v is TipoControlado {
  return typeof v === "string" && (TIPOS_REDIGIDOS as string[]).includes(v)
}

export function rotuloTipo(tipo: string | null | undefined): string {
  return TIPOS[tipo as TipoControlado]?.rotulo ?? "Documento"
}

export function finalidadeTipo(tipo: TipoControlado): string {
  return TIPOS[tipo].finalidade
}

/** As partes de um documento do tipo, na ordem em que aparecem. */
export function partesDoTipo(tipo: TipoControlado): ParteModelo[] {
  return [...COMUNS_INICIO, ...TIPOS[tipo].partes, ...COMUNS_FIM]
}

export type SituacaoVersao =
  | "rascunho"
  | "em_aprovacao"
  | "aguardando_assinatura"
  | "programada"
  | "vigente"
  | "substituida"
  | "retirada"
  | "descartada"

export const SITUACOES_ABERTAS: SituacaoVersao[] = ["rascunho", "em_aprovacao", "aguardando_assinatura"]

type Tom = "success" | "warning" | "info" | "secondary" | "outline"
export const SELO_VERSAO: Record<SituacaoVersao, { rotulo: string; tom: Tom }> = {
  rascunho: { rotulo: "Rascunho", tom: "secondary" },
  em_aprovacao: { rotulo: "Em aprovação", tom: "info" },
  aguardando_assinatura: { rotulo: "Aguardando assinatura", tom: "info" },
  programada: { rotulo: "Programada", tom: "info" },
  vigente: { rotulo: "Vigente", tom: "success" },
  substituida: { rotulo: "Anterior", tom: "outline" },
  retirada: { rotulo: "Fora de uso", tom: "outline" },
  descartada: { rotulo: "Descartada", tom: "outline" },
}

export type SituacaoDocumento = "ativo" | "arquivado" | "cancelado" | "obsoleto"
export const ROTULO_SITUACAO_DOCUMENTO: Record<SituacaoDocumento, string> = {
  ativo: "Em uso",
  arquivado: "Arquivado",
  cancelado: "Cancelado",
  obsoleto: "Obsoleto",
}

export const ROTULO_EVENTO: Record<string, string> = {
  criado: "Documento criado",
  versao_incluida: "Versão incluída",
  versao_vigente: "Versão passou a valer",
  versao_retirada: "Versão retirada de uso",
  revisao_aberta: "Revisão aberta",
  enviado: "Enviado para aprovação",
  retirado_da_aprovacao: "Retirado da aprovação",
  devolvido: "Devolvido para ajuste",
  aprovado: "Aprovado",
  assinado: "Assinado em nome da entidade",
  numero_confirmado: "Número do documento confirmado",
  regras_atualizadas: "Rascunho atualizado pelas regras vigentes",
  treinamento_atualizado: "Rascunho atualizado pelo cadastro do treinamento",
  fonte_conferida: "Fonte alterada conferida: o documento está de acordo",
  ciencia_exigida: "Confirmação de leitura ligada",
  ciencia_dispensada: "Confirmação de leitura desligada",
  descartado: "Rascunho descartado",
  incluido_em_lote: "Arquivo incluído pelo envio de vários documentos",
  arquivo_eliminado: "Arquivo descartado depois do prazo de guarda",
  cancelado: "Documento cancelado",
  obsoleto: "Tornado obsoleto",
  arquivado: "Arquivado",
  restaurado: "Voltou a ser usado",
  acesso_restrito: "Acesso restrito ligado",
  acesso_aberto: "Acesso restrito desligado",
  acesso_incluido: "Acesso liberado",
  acesso_retirado: "Acesso retirado",
  perfil_exibido: "Exibido em Meu perfil",
  perfil_oculto: "Ocultado de Meu perfil",
}

/** "00", "01"… */
export function numeroRevisao(n: number | null | undefined): string {
  return String(n ?? 0).padStart(2, "0")
}

// ── O que impede o envio ─────────────────────────────────────────────────────

export type ParteTexto = { chave: string; titulo: string; texto: string | null; omitida: boolean }

/** O que falta para enviar à aprovação (vazio = pode enviar). */
export function impedimentosDoEnvio(r: { codigo: string | null; departamentos: string[]; partes: ParteTexto[] }): string[] {
  const faltas: string[] = []
  if (!r.codigo?.trim()) faltas.push("Informe o código do documento.")
  if (r.departamentos.length === 0) faltas.push("Escolha pelo menos um departamento.")
  for (const p of r.partes) {
    if (p.omitida) continue
    const semMarca = (p.texto ?? "").replace(/\[\/?[a-z*]+(=[^\]]*)?\]/gi, "")
    if (!semMarca.trim()) faltas.push(`${p.titulo}: escreva o texto ou marque como não aplicável.`)
    else {
      const n = (p.texto ?? "").match(/\[PREENCHER/gi)?.length ?? 0
      if (n > 0) faltas.push(`${p.titulo}: ${n === 1 ? "há um dado" : `há ${n} dados`} a preencher.`)
      const c = (p.texto ?? "").match(/\[CONFERIR/gi)?.length ?? 0
      if (c > 0) faltas.push(`${p.titulo}: ${c === 1 ? "há uma referência legal" : `há ${c} referências legais`} a conferir.`)
    }
  }
  if (r.partes.every((p) => p.omitida)) faltas.push("O documento precisa de pelo menos uma parte.")
  return faltas
}

// ── Quem aprova ──────────────────────────────────────────────────────────────

export type PapelAprovador = "coordenador" | "maximo" | "alternativo"
export const ROTULO_PAPEL: Record<PapelAprovador, string> = {
  coordenador: "Coordenação do departamento",
  maximo: "Cargo máximo da entidade",
  alternativo: "Aprovador alternativo",
}

export type RegrasAprovacao = {
  /** Coordenador de cada departamento (null = sem coordenador). */
  coordenadores: ReadonlyMap<string, string | null>
  maximoId: string | null
  alternativoId: string | null
  substitutos: { titularId: string; substitutoId: string; inicio: string; fim: string }[]
  /** Pessoas ativas que podem decidir (sem contas de função). */
  podeDecidir: ReadonlySet<string>
  /** Regras da entidade: o autor pode aprovar; quem decide documento de um departamento. */
  autorAprova?: boolean
  umDepartamento?: "coordenador" | "maximo"
}

export type Aprovador =
  | { papel: PapelAprovador; titularId: string; decisores: string[]; motivo: string; bloqueio?: undefined }
  | { bloqueio: string; decisores: string[] }

/**
 * Quem decide uma revisão. Um departamento: o coordenador. Mais de um (somando
 * os da revisão vigente e os da nova): o cargo máximo. Autor não decide: sobe
 * para o nível seguinte, e acima do cargo máximo fica o alternativo. O
 * substituto do período decide junto com o titular.
 */
export function resolverAprovador(
  r: { departamentos: string[]; departamentosVigentes?: string[]; autores: string[]; /** Procedimento norteador: sempre o cargo máximo. */ norteador?: boolean },
  regras: RegrasAprovacao,
  hoje: string
): Aprovador {
  const autores = new Set(regras.autorAprova ? [] : r.autores)
  const abrangidos = [...new Set([...r.departamentos, ...(r.departamentosVigentes ?? [])])]
  if (abrangidos.length === 0) return { bloqueio: "Escolha pelo menos um departamento.", decisores: [] }

  const serve = (id: string | null | undefined): id is string => Boolean(id && regras.podeDecidir.has(id) && !autores.has(id))
  const com = (papel: PapelAprovador, titularId: string, motivo: string): Aprovador => ({
    papel,
    titularId,
    motivo,
    decisores: [
      titularId,
      ...new Set(
        regras.substitutos
          .filter((s) => s.titularId === titularId && s.substitutoId !== titularId && s.inicio <= hoje && hoje <= s.fim && serve(s.substitutoId))
          .map((s) => s.substitutoId)
      ),
    ],
  })

  let motivo = "Documento de mais de um departamento"
  if (r.norteador) motivo = "Procedimento com as regras de toda a entidade"
  else if (abrangidos.length === 1 && regras.umDepartamento === "maximo") motivo = "Documento de um departamento"
  else if (abrangidos.length === 1) {
    const coord = regras.coordenadores.get(abrangidos[0]) ?? null
    if (serve(coord)) return com("coordenador", coord, "Documento de um departamento")
    motivo = !coord
      ? "O departamento está sem coordenador"
      : autores.has(coord)
        ? "O coordenador é autor do documento"
        : "O coordenador não pode decidir pelo sistema"
  }
  if (serve(regras.maximoId)) return com("maximo", regras.maximoId, motivo)
  if (!regras.maximoId) return { bloqueio: `${motivo}, e a entidade ainda não indicou quem ocupa o cargo máximo.`, decisores: [] }
  const porQue = autores.has(regras.maximoId)
    ? "Quem ocupa o cargo máximo é autor do documento"
    : "Quem ocupa o cargo máximo não pode decidir pelo sistema"
  if (serve(regras.alternativoId)) return com("alternativo", regras.alternativoId, porQue)
  return { bloqueio: `${porQue}, e não há aprovador alternativo disponível.`, decisores: [] }
}

/** Quem assina em nome da entidade: o cargo máximo ou o substituto do período. Assinar não é aprovar: o autor pode. */
export function resolverAssinante(regras: RegrasAprovacao, hoje: string): { titularId: string; assinantes: string[] } | null {
  const id = regras.maximoId
  if (!id) return null
  const ids = [id, ...regras.substitutos.filter((s) => s.titularId === id && s.inicio <= hoje && hoje <= s.fim).map((s) => s.substitutoId)]
  return { titularId: id, assinantes: [...new Set(ids)].filter((x) => regras.podeDecidir.has(x)) }
}

// ── Quem abre ────────────────────────────────────────────────────────────────

/**
 * O documento restrito só abre para quem foi autorizado (lista de acesso,
 * autor ou aprovador): nem a permissão da área nem a administração bastam.
 */
export function podeAbrirVersao(
  d: { restrito: boolean; situacao: string; visivelPerfil: boolean; situacaoVersao: string },
  p: { temArea: boolean; autorizado: boolean; envolvido: boolean }
): boolean {
  if (p.envolvido) return true
  if (d.restrito && !p.autorizado) return false
  if (p.temArea) return true
  // Fora da área: só o que está valendo e foi liberado.
  return d.situacao === "ativo" && d.situacaoVersao === "vigente" && (d.visivelPerfil || p.autorizado)
}

/** Desde quando a versão vale: a data informada, ou a de quando passou a valer, se foi antecipada. */
export function valeDesde(inicio: string | null, vigenteDesde: string | null, hoje: string): string | null {
  return inicio && inicio.slice(0, 10) <= hoje ? inicio : (vigenteDesde ?? null)
}

/** Situação da vigência de um arquivo com data de término. */
export function estadoDoTermino(termino: string | null, semVigencia: boolean, hoje: string): "vencida" | "a_vencer" | null {
  if (semVigencia || !termino) return null
  const t = termino.slice(0, 10)
  if (t < hoje) return "vencida"
  const limite = new Date(`${hoje}T12:00:00Z`)
  limite.setUTCDate(limite.getUTCDate() + 60)
  return t <= limite.toISOString().slice(0, 10) ? "a_vencer" : null
}
