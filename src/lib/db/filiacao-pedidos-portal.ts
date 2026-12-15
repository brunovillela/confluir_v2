import "server-only"

import { rotuloMotivoDesfiliacao } from "@/lib/churn-constantes"
import { avisarQuemPode } from "@/lib/db/avisos"
import { lerEmLotesPorIds, texto } from "@/lib/db/comum"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { cpfTemEmailQueRecebe, MARCA_SO_PELO_NOME } from "@/lib/db/oposicao-acesso-cpf"
import { anotarNoProntuario } from "@/lib/db/prontuario"
import { formatarData } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * PEDIDOS DO PORTAL (revisão da Filiação, itens 32 e 34): o que o filiado pede
 * pelo portal e só a equipe pode fazer — a desfiliação (com o motivo, que
 * alimenta o churn) e a mudança de emprego (empresa, matrícula, lotação).
 * Antes eram texto livre num atendimento, sem estrutura nem fila. A equipe
 * trata pela ficha do filiado ou pela lista em Filiados › Pedidos do portal.
 */

export type TipoPedidoPortal = "desfiliacao" | "emprego" | "email"

export type DadosDesfiliacao = { motivo: string; detalhe: string | null }
/**
 * E-mail informado na Oposição pelo filiado sem e-mail no cadastro, quando a
 * entidade escolheu que ele aguarde a equipe (análise de 10/12/2026, item 1).
 * A ficha só muda na confirmação; até lá, a conta que provou a posse do
 * e-mail (o código) entra só na Oposição (lib/auth.ts, getSessaoTrabalhador).
 */
export type DadosEmail = {
  email: string
  /** A conta de acesso que conferiu o código desse e-mail. */
  contaId: string
  /** Conferida só pelo nome (a ficha não tinha nascimento confiável)? */
  soPeloNome: boolean
  /** O nascimento informado, quando a ficha não tem nenhum (entra na confirmação). */
  nascimentoInformado: string | null
  /** A campanha pela qual a pessoa entrou, se veio de uma. */
  campanhaId: string | null
}
export type DadosEmprego = {
  empresaId: string | null
  /** Empresa digitada quando não está na lista. */
  empresaNome: string | null
  matricula: string | null
  cargo: string | null
  lotacao: string | null
  admissao: string | null
  /** Saiu da empresa anterior em (AAAA-MM-DD), se saiu. */
  saidaAnterior: string | null
  observacao: string | null
}

export type PedidoPortal = {
  id: string
  filiacaoId: string
  nome: string | null
  tipo: TipoPedidoPortal
  dados: Record<string, unknown>
  atendimentoId: string | null
  situacao: "pendente" | "aplicado" | "arquivado"
  resolucao: string | null
  resolvidoEm: string | null
  criadoEm: string
}

const TABELA = "filiacao_solicitacoes_portal"

function paraPedido(r: Record<string, unknown>): PedidoPortal {
  const f = r.filiacao as { nome_completo?: string | null } | { nome_completo?: string | null }[] | null
  const filiacao = Array.isArray(f) ? f[0] : f
  return {
    id: String(r.id),
    filiacaoId: String(r.filiacao_id),
    nome: filiacao?.nome_completo ?? null,
    tipo: r.tipo as TipoPedidoPortal,
    dados: (r.dados as Record<string, unknown>) ?? {},
    atendimentoId: texto(r.atendimento_id),
    situacao: r.situacao as PedidoPortal["situacao"],
    resolucao: texto(r.resolucao),
    resolvidoEm: texto(r.resolvido_em),
    criadoEm: String(r.created_at),
  }
}

const SELECT = "id, filiacao_id, tipo, dados, atendimento_id, situacao, resolucao, resolvido_em, created_at, filiacao:filiacao_id(nome_completo)"

/** O nome do tipo, nas telas da equipe. */
export function rotuloTipoPedido(tipo: TipoPedidoPortal): string {
  return tipo === "desfiliacao" ? "Pedido de desfiliação" : tipo === "email" ? "E-mail a confirmar (Oposição)" : "Mudança de emprego"
}

/** O tipo em minúsculas, no meio de uma frase ("— desfiliação, tratado em…"). */
export function rotuloTipoPedidoCurto(tipo: TipoPedidoPortal): string {
  return tipo === "desfiliacao" ? "desfiliação" : tipo === "email" ? "e-mail a confirmar" : "mudança de emprego"
}

/** O tipo do registro no prontuário. */
function tipoNoProntuario(tipo: TipoPedidoPortal): string {
  return tipo === "desfiliacao" ? "Desfiliação" : "Atualização cadastral"
}

/** Resumo legível do pedido (prontuário, aviso e telas). */
export function resumoDoPedido(tipo: TipoPedidoPortal, dados: Record<string, unknown>, nomeEmpresa?: string | null): string {
  if (tipo === "desfiliacao") {
    const d = dados as Partial<DadosDesfiliacao>
    return `Desfiliação — motivo: ${rotuloMotivoDesfiliacao(d.motivo ?? null)}${d.detalhe ? ` (${d.detalhe})` : ""}`
  }
  if (tipo === "email") {
    const d = dados as Partial<DadosEmail>
    const nascimento = d.nascimentoInformado ? `; nascimento informado: ${formatarData(d.nascimentoInformado)}` : ""
    return `E-mail informado na Oposição à contribuição: ${d.email ?? "—"} (${
      d.soPeloNome
        ? `cadastro ${MARCA_SO_PELO_NOME}, sem nascimento confiável na ficha`
        : "identidade conferida por nome e data de nascimento"
    }${nascimento})`
  }
  const d = dados as Partial<DadosEmprego>
  const partes = [
    `empresa: ${nomeEmpresa ?? d.empresaNome ?? "não informada"}`,
    d.matricula ? `matrícula ${d.matricula}` : null,
    d.cargo ? `cargo ${d.cargo}` : null,
    d.lotacao ? `lotação ${d.lotacao}` : null,
    d.admissao ? `admissão em ${formatarData(d.admissao)}` : null,
    d.saidaAnterior ? `saiu da anterior em ${formatarData(d.saidaAnterior)}` : null,
    d.observacao ? `obs.: ${d.observacao}` : null,
  ].filter(Boolean)
  return `Mudança de emprego — ${partes.join("; ")}`
}

/** O pedido pendente do mesmo tipo, se houver (o portal não abre outro igual). */
export async function pedidoPendente(filiacaoId: string, tipo: TipoPedidoPortal): Promise<PedidoPortal | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from(TABELA)
    .select(SELECT)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("filiacao_id", filiacaoId)
    .eq("tipo", tipo)
    .eq("situacao", "pendente")
    .order("created_at", { ascending: false })
    .limit(1)
  return data?.[0] ? paraPedido(data[0] as Record<string, unknown>) : null
}

/** O aviso à equipe, por tipo. */
function avisoDoPedido(tipo: TipoPedidoPortal): { texto: string; assunto: string } {
  if (tipo === "desfiliacao") {
    return {
      texto: "Pedido de desfiliação pelo portal: confira e inicie a desfiliação na ficha do filiado.",
      assunto: "Pedido de desfiliação pelo portal",
    }
  }
  if (tipo === "email") {
    return {
      texto:
        "E-mail informado na Oposição por filiado sem e-mail no cadastro: confira a identidade e confirme (ou arquive) na ficha do filiado. Até lá, ele vale só para a Oposição.",
      assunto: "E-mail a confirmar (Oposição)",
    }
  }
  return {
    texto: "Mudança de emprego informada pelo portal: confira e atualize o vínculo na ficha do filiado.",
    assunto: "Mudança de emprego pelo portal",
  }
}

/** Grava o pedido, anota no prontuário e avisa quem cuida da filiação. */
export async function registrarPedidoPortal(p: {
  filiacaoId: string
  tipo: TipoPedidoPortal
  dados: DadosDesfiliacao | DadosEmprego | DadosEmail
  atendimentoId?: string | null
  nomeEmpresa?: string | null
}): Promise<{ erro?: string; id?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from(TABELA)
    .insert({
      emp_proprietaria_id: emp,
      filiacao_id: p.filiacaoId,
      tipo: p.tipo,
      dados: p.dados,
      atendimento_id: p.atendimentoId ?? null,
    })
    .select("id")
    .single()
  if (error || !data) return { erro: `Não foi possível registrar o pedido: ${mensagemErro(error)}` }
  const resumo = resumoDoPedido(p.tipo, p.dados as Record<string, unknown>, p.nomeEmpresa)
  await anotarNoProntuario({
    filiacaoId: p.filiacaoId,
    tipo: tipoNoProntuario(p.tipo),
    descricao:
      p.tipo === "email"
        ? `${resumo}. O código enviado a esse e-mail foi conferido; ele aguarda a equipe confirmar (Pedidos do portal) e, até lá, vale só para a Oposição.`
        : `Pedido pelo portal: ${resumo}.`,
    usuarioId: null,
  })
  const aviso = avisoDoPedido(p.tipo)
  await avisarQuemPode("filiacao_gestao", [], {
    texto: aviso.texto,
    link: `/painel/filiados/${p.filiacaoId}#pedidos-portal`,
    evento: "pendencia_filiacao",
    fila: "filiacao_pedidos_portal",
    assunto: aviso.assunto,
  }).catch(() => 0)
  return { id: String(data.id) }
}

// ── E-mail informado na Oposição, aguardando a equipe (15/12/2026) ─────────

/**
 * Depois do código conferido: o pedido do e-mail que aguarda. O mesmo e-mail
 * já pendente para a mesma ficha não abre outro (atualiza a conta e o resto,
 * sem novo aviso); e-mail diferente abre outro pedido — dois e-mails para a
 * mesma ficha são sinal para a equipe conferir com cuidado.
 */
export async function registrarEmailAguardando(p: {
  filiacaoId: string
  dados: DadosEmail
}): Promise<{ erro?: string; recusa?: string; id?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const email = p.dados.email.trim().toLowerCase()
  const dados: DadosEmail = { ...p.dados, email }
  const recusa = await recusaDoEmailAguardando({ filiacaoId: p.filiacaoId, email, contaId: dados.contaId })
  if (recusa) return { recusa }
  const { data: iguais, error } = await admin
    .from(TABELA)
    .select("id")
    .eq("emp_proprietaria_id", emp)
    .eq("filiacao_id", p.filiacaoId)
    .eq("tipo", "email")
    .eq("situacao", "pendente")
    .contains("dados", { email })
    .limit(1)
  if (error) return { erro: `Não foi possível registrar o seu e-mail: ${mensagemErro(error)}` }
  if (iguais?.[0]) {
    const { error: erroAtualizar } = await admin
      .from(TABELA)
      .update({ dados })
      .eq("id", iguais[0].id)
      .eq("emp_proprietaria_id", emp)
      .eq("situacao", "pendente")
    if (erroAtualizar) return { erro: `Não foi possível registrar o seu e-mail: ${mensagemErro(erroAtualizar)}` }
    return { id: String(iguais[0].id) }
  }
  return registrarPedidoPortal({ filiacaoId: p.filiacaoId, tipo: "email", dados })
}

/** Quantos e-mails diferentes podem aguardar ao mesmo tempo para uma ficha. */
const MAX_EMAILS_AGUARDANDO = 3

/**
 * Este e-mail (e esta conta, depois do código) pode aguardar a equipe para
 * esta ficha? Devolve a frase para o trabalhador, ou null. Recusa: o e-mail ou
 * a conta que a equipe já arquivou para esta ficha (o Arquivar segura — sem
 * isso, a mesma pessoa reabria o pedido em minutos); o e-mail ou a conta que
 * já aguarda para OUTRA ficha (uma conta, uma pessoa: a sessão da Oposição
 * não troca de CPF); e a ficha que já tem e-mails demais aguardando.
 *
 * `antesDoCodigo`: no envio, quem pede ainda não provou a posse do e-mail.
 * Ali só vale o que é desta ficha (arquivado para ela, o teto): dizer que um
 * e-mail qualquer "aguarda para outro cadastro" contaria a um estranho que o
 * dono é filiado (dado sensível). Essa recusa fica para depois do código
 * (registrarEmailAguardando), quando quem lê a resposta é o dono do e-mail.
 */
export async function recusaDoEmailAguardando(p: {
  filiacaoId: string
  email: string
  contaId?: string | null
  antesDoCodigo?: boolean
}): Promise<string | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const email = p.email.trim().toLowerCase()
  const base = () =>
    admin.from(TABELA).select("filiacao_id, situacao, dados").eq("emp_proprietaria_id", emp).eq("tipo", "email")
  const [porEmail, porConta, daFicha] = await Promise.all([
    base().contains("dados", { email }).limit(50),
    p.contaId ? base().contains("dados", { contaId: p.contaId }).limit(50) : Promise.resolve({ data: [], error: null }),
    base().eq("filiacao_id", p.filiacaoId).eq("situacao", "pendente").limit(50),
  ])
  if (porEmail.error || porConta.error || daFicha.error) {
    return "Não foi possível conferir o seu cadastro agora. Tente de novo daqui a pouco."
  }
  const meus = [...(porEmail.data ?? []), ...(porConta.data ?? [])] as Record<string, unknown>[]
  if (meus.some((r) => String(r.filiacao_id) === p.filiacaoId && r.situacao === "arquivado")) {
    return "Este e-mail não foi confirmado pelo sindicato para o seu cadastro. Procure o sindicato."
  }
  if (!p.antesDoCodigo && meus.some((r) => String(r.filiacao_id) !== p.filiacaoId && r.situacao === "pendente")) {
    return "Este e-mail já aguarda a confirmação do sindicato para outro cadastro. Use outro e-mail seu ou procure o sindicato."
  }
  const outros = new Set(
    ((daFicha.data ?? []) as Record<string, unknown>[])
      .map((r) => String((r.dados as Partial<DadosEmail> | null)?.email ?? "").toLowerCase())
      .filter((e) => e && e !== email)
  )
  if (outros.size >= MAX_EMAILS_AGUARDANDO) {
    return "O seu cadastro já tem e-mails aguardando a confirmação do sindicato. Procure o sindicato."
  }
  return null
}

/**
 * A conta (já com o código conferido) tem e-mail aguardando a equipe? Vale só
 * o pedido pendente desta conta com o MESMO e-mail da conta, de ficha ativa e
 * ainda sem e-mail que receba (ganhou um por outra via: a porta é a comum) —
 * é o que getSessaoTrabalhador usa para a Oposição. Mais de uma ficha para a
 * mesma conta é ambíguo: sem sessão, em vez de escolher uma. Uma leitura.
 */
export async function emailAguardandoDaConta(
  contaId: string,
  emailDaConta: string | null | undefined
): Promise<{ pedidoId: string; filiacaoId: string; cpf: string; nome: string | null; email: string } | null> {
  const email = (emailDaConta ?? "").trim().toLowerCase()
  if (!email) return null
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from(TABELA)
    .select(
      "id, filiacao_id, created_at, filiacao:filiacao_id(cpf, nome_completo, filiacao_condicao, filiacao_excluida, email_pessoal, email_corporativo)"
    )
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("tipo", "email")
    .eq("situacao", "pendente")
    .contains("dados", { contaId, email })
    .order("created_at", { ascending: false })
    .limit(10)
  if (error || !data?.length) return null
  const { emailsDeEnvio } = await import("@/lib/email-cadastro")
  const validos = (data as Record<string, unknown>[]).flatMap((r) => {
    const f = r.filiacao as Record<string, unknown> | Record<string, unknown>[] | null
    const ficha = Array.isArray(f) ? f[0] : f
    if (!ficha || ficha.filiacao_condicao !== "Ativo" || ficha.filiacao_excluida === true) return []
    if (emailsDeEnvio([ficha.email_pessoal as string | null, ficha.email_corporativo as string | null]).length > 0) return []
    const cpf = String(ficha.cpf ?? "").replace(/\D/g, "")
    if (cpf.length !== 11) return []
    return [{ pedidoId: String(r.id), filiacaoId: String(r.filiacao_id), cpf, nome: texto(ficha.nome_completo), email }]
  })
  if (new Set(validos.map((v) => v.filiacaoId)).size !== 1) return null
  // Ficha repetida: e-mail que recebe em OUTRA ficha do mesmo CPF também
  // encerra a espera (a porta passa a ser a comum). Sem conseguir ler, sem sessão.
  if ((await cpfTemEmailQueRecebe(validos[0].cpf)) !== false) return null
  return validos[0]
}

/**
 * Onde está o e-mail que a pessoa informou na entrada (o do registro da
 * oposição): pendente, confirmado pela equipe (com a data) ou arquivado. A
 * avaliação mostra o estado de agora, não o do momento do registro.
 */
export async function situacaoDosEmailsInformados(
  pares: { filiacaoId: string; email: string }[]
): Promise<Map<string, { situacao: PedidoPortal["situacao"]; resolvidoEm: string | null }>> {
  const mapa = new Map<string, { situacao: PedidoPortal["situacao"]; resolvidoEm: string | null }>()
  const validos = pares.filter((x) => x.filiacaoId && x.email)
  if (!validos.length) return mapa
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // Fatias de 200 fichas, todas as páginas (lerEmLotesPorIds).
  const linhas = await lerEmLotesPorIds<Record<string, unknown>>(
    validos.map((x) => x.filiacaoId),
    (fatia, de, ate) =>
      admin
        .from(TABELA)
        .select("id, filiacao_id, situacao, resolvido_em, dados, created_at")
        .eq("emp_proprietaria_id", emp)
        .eq("tipo", "email")
        .in("filiacao_id", fatia)
        .order("created_at", { ascending: true })
        .order("id")
        .range(de, ate)
  ).catch((e: unknown) => {
    throw new Error(`Falha ao ler os e-mails informados na Oposição: ${mensagemErro(e)}`)
  })
  // O mais recente de cada par vale (ascendente: o último sobrescreve; cada
  // ficha cai numa fatia só, então a ordem por ficha se mantém).
  for (const r of linhas) {
    const e = String((r.dados as Partial<DadosEmail> | null)?.email ?? "").toLowerCase()
    mapa.set(chaveEmailInformado(String(r.filiacao_id), e), {
      situacao: r.situacao as PedidoPortal["situacao"],
      resolvidoEm: texto(r.resolvido_em),
    })
  }
  return mapa
}

export function chaveEmailInformado(filiacaoId: string, email: string): string {
  return `${filiacaoId}|${email.trim().toLowerCase()}`
}

/**
 * A equipe confirma o e-mail que aguardava: ele vai para a ficha como e-mail
 * pessoal (e o nascimento informado, se a ficha não tem nenhum), o pedido
 * fecha, os outros e-mails pendentes da mesma ficha são arquivados e a conta
 * que provou a posse do e-mail passa a ser a do filiado (como num acesso
 * normal pelo código). Ficha que já tem e-mail que recebe não é sobrescrita.
 *
 * A ordem segura (revisão de 15/12): o pedido fecha PRIMEIRO, só se ainda
 * pendente — um Arquivar no mesmo instante ganha e nada é gravado; se a ficha
 * não puder ser gravada, o pedido volta a pendente. A conta que já entra como
 * outro CPF é recusada antes de mexer na ficha. `aviso` = o e-mail foi para a
 * ficha, mas a conta não pôde ser ligada (a equipe vê o motivo).
 */
export async function confirmarEmailDoPedido(id: string, usuarioId: string): Promise<{ erro?: string; aviso?: string }> {
  const pedido = await lerPedido(id)
  if (!pedido || pedido.tipo !== "email") return { erro: "Pedido não encontrado." }
  if (pedido.situacao !== "pendente") return { erro: "Este pedido já foi tratado." }
  const d = pedido.dados as Partial<DadosEmail>
  const email = String(d.email ?? "").trim().toLowerCase()
  if (!email) return { erro: "O pedido não tem e-mail. Arquive-o." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: f } = await admin
    .from("filiacoes")
    .select("cpf, email_pessoal, email_corporativo, nascimento_data")
    .eq("id", pedido.filiacaoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!f) return { erro: "Ficha não encontrada." }
  const { emailsDeEnvio } = await import("@/lib/email-cadastro")
  const atuais = emailsDeEnvio([f.email_pessoal as string | null, f.email_corporativo as string | null])
  if (atuais.length > 0) {
    return {
      erro: `A ficha já tem e-mail (${atuais.join(", ")}). Para trocar, edite a ficha; depois arquive este pedido.`,
    }
  }
  const cpfFicha = String(f.cpf ?? "").replace(/\D/g, "")
  if (cpfFicha.length === 11) {
    // Ficha repetida: outra ficha do mesmo CPF já tem e-mail que recebe (a
    // pessoa já entra por ele). Gravar este aqui daria ao CPF uma segunda porta.
    const outroEmail = await cpfTemEmailQueRecebe(cpfFicha)
    if (outroEmail === null) return { erro: "Não foi possível conferir os outros cadastros deste CPF. Tente de novo." }
    if (outroEmail) {
      return { erro: "Outro cadastro deste CPF já tem e-mail. Confira os cadastros repetidos e arquive este pedido." }
    }
  }
  // A conta que conferiu o código já entra como outra pessoa: gravar o e-mail
  // aqui deixaria esta ficha com um e-mail que não a abre.
  if (d.contaId) {
    const { identidadeDaConta } = await import("@/lib/auth-identidade")
    const atual = await identidadeDaConta(d.contaId)
    if (atual && !(atual.tipo === "filiado" && atual.cpf === cpfFicha)) {
      return {
        erro: `O e-mail ${email} já dá acesso a outro cadastro. Arquive este pedido; se o e-mail for mesmo desta pessoa, resolva antes o acesso do outro cadastro.`,
      }
    }
  }
  if (!(await fechar(id, "aplicado", `E-mail ${email} confirmado e gravado na ficha.`, usuarioId))) {
    return { erro: "Este pedido já foi tratado." }
  }
  const campos: Record<string, string> = { email_pessoal: email }
  const nascimento = d.nascimentoInformado && !f.nascimento_data ? d.nascimentoInformado : null
  if (nascimento) campos.nascimento_data = nascimento
  // Só se a ficha ainda está como foi lida (sem e-mail pessoal que receba):
  // outra mudança no meio não é sobrescrita.
  const antes = (f.email_pessoal as string | null) ?? null
  let q = admin.from("filiacoes").update(campos).eq("id", pedido.filiacaoId).eq("emp_proprietaria_id", emp)
  q = antes === null ? q.is("email_pessoal", null) : q.eq("email_pessoal", antes)
  const { data: mudou, error } = await q.select("id")
  if (error || !mudou?.length) {
    await reabrir(id)
    return { erro: error ? mensagemErro(error) : "A ficha mudou enquanto isso. Recarregue a página." }
  }

  // Os outros e-mails que aguardavam para esta ficha não valem mais.
  const { data: outros } = await admin
    .from(TABELA)
    .select("id")
    .eq("emp_proprietaria_id", emp)
    .eq("filiacao_id", pedido.filiacaoId)
    .eq("tipo", "email")
    .eq("situacao", "pendente")
  for (const o of outros ?? []) {
    await fechar(String(o.id), "arquivado", `Outro e-mail (${email}) foi confirmado para esta ficha.`, usuarioId)
  }
  // A conta que conferiu o código desse e-mail vira a do filiado — o mesmo
  // vínculo de um acesso normal pelo código, agora que o e-mail é da ficha.
  let aviso: string | undefined
  if (d.contaId && cpfFicha) {
    const { vincularIdentidade } = await import("@/lib/auth-identidade")
    const r = await vincularIdentidade({
      userId: d.contaId,
      emailVerificado: email,
      tipo: "filiado",
      cpf: cpfFicha,
      por: "codigo",
    }).catch((e: unknown) => ({ ok: false as const, erro: mensagemErro(e) }))
    if (!r.ok) {
      console.error("[pedidos-portal] vínculo da conta do e-mail confirmado:", r.erro)
      aviso = `A conta que conferiu o código não pôde ser ligada à ficha (${r.erro}). A pessoa entra de novo pela Área do associado ou pela Oposição, com o código que vai para esse e-mail.`
    }
  }
  await anotarNoProntuario({
    filiacaoId: pedido.filiacaoId,
    tipo: "Atualização cadastral",
    descricao: `E-mail ${email}, informado na Oposição à contribuição em ${formatarData(pedido.criadoEm)}, confirmado pela equipe e gravado na ficha como e-mail pessoal${
      // O valor substituído (fora do formato de e-mail) fica registrado, como na entrada direta.
      antes?.trim() ? ` (substitui "${antes.trim()}", fora do formato de e-mail)` : ""
    }${
      nascimento ? `; nascimento informado (${formatarData(nascimento)}) gravado junto` : ""
    }${(outros ?? []).length ? `; ${(outros ?? []).length} outro(s) e-mail(s) que aguardava(m) para esta ficha arquivado(s)` : ""}. A partir de agora ele recebe os códigos de acesso à Área do associado e às votações.${aviso ? ` ${aviso}` : ""}`,
    usuarioId,
  })
  invalidarCachesDaFiliacao()
  return aviso ? { aviso } : {}
}

/** Pedidos de um filiado (a ficha mostra os pendentes e os últimos tratados). */
export async function pedidosDoFiliado(filiacaoIds: string[]): Promise<PedidoPortal[]> {
  if (!filiacaoIds.length) return []
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from(TABELA)
    .select(SELECT)
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("filiacao_id", filiacaoIds)
    .order("created_at", { ascending: false })
    .limit(20)
  if (error) throw new Error(`Falha ao ler os pedidos do portal: ${mensagemErro(error)}`)
  return (data ?? []).map((r) => paraPedido(r as Record<string, unknown>))
}

/** A lista da equipe: pendentes primeiro (os mais antigos no alto). */
export async function listarPedidosPortal(situacao: "pendente" | "tratados"): Promise<PedidoPortal[]> {
  const admin = await createAdminClient()
  let q = admin.from(TABELA).select(SELECT).eq("emp_proprietaria_id", await tenantAtual())
  q = situacao === "pendente" ? q.eq("situacao", "pendente") : q.neq("situacao", "pendente")
  const { data, error } = await q.order("created_at", { ascending: situacao === "pendente" }).limit(300)
  if (error) throw new Error(`Falha ao ler os pedidos do portal: ${mensagemErro(error)}`)
  return (data ?? []).map((r) => paraPedido(r as Record<string, unknown>))
}

async function lerPedido(id: string): Promise<PedidoPortal | null> {
  const admin = await createAdminClient()
  const { data } = await admin.from(TABELA).select(SELECT).eq("id", id).eq("emp_proprietaria_id", await tenantAtual()).maybeSingle()
  return data ? paraPedido(data as Record<string, unknown>) : null
}

async function fechar(id: string, situacao: "aplicado" | "arquivado", resolucao: string, usuarioId: string): Promise<boolean> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from(TABELA)
    .update({ situacao, resolucao, resolvido_em: new Date().toISOString(), resolvido_por: usuarioId })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "pendente")
    .select("id")
  return Boolean(data?.length)
}

/** Volta a pendente o pedido que acabou de fechar (a gravação depois dele falhou). */
async function reabrir(id: string): Promise<void> {
  const admin = await createAdminClient()
  await admin
    .from(TABELA)
    .update({ situacao: "pendente", resolucao: null, resolvido_em: null, resolvido_por: null })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
}

/**
 * Inicia a desfiliação pedida: Ativo → "Desfiliação não informada à fonte"
 * (carimbada), e o motivo do pedido vai para os vínculos abertos que ainda
 * não têm motivo — quando a saída for registrada, o churn já sabe por quê.
 */
export async function iniciarDesfiliacaoDoPedido(id: string, usuarioId: string): Promise<{ erro?: string }> {
  const pedido = await lerPedido(id)
  if (!pedido || pedido.tipo !== "desfiliacao") return { erro: "Pedido não encontrado." }
  if (pedido.situacao !== "pendente") return { erro: "Este pedido já foi tratado." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: f } = await admin
    .from("filiacoes")
    .select("filiacao_condicao")
    .eq("id", pedido.filiacaoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (f?.filiacao_condicao !== "Ativo") {
    return { erro: `A condição atual é ${f?.filiacao_condicao ?? "—"}: só se inicia a desfiliação de quem está Ativo. Arquive o pedido ou ajuste a condição na ficha.` }
  }
  const agora = new Date().toISOString()
  const { data: mudou, error } = await admin
    .from("filiacoes")
    .update({ filiacao_condicao: "Desfiliação não informada à fonte", condicao_desde: agora })
    .eq("id", pedido.filiacaoId)
    .eq("emp_proprietaria_id", emp)
    .eq("filiacao_condicao", "Ativo")
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  if (!mudou?.length) return { erro: "A condição mudou enquanto isso. Recarregue a página." }
  const d = pedido.dados as Partial<DadosDesfiliacao>
  if (d.motivo) {
    await admin
      .from("filiacao_vinculos")
      .update({ desfiliacao_motivo: d.motivo, ...(d.detalhe ? { desfiliacao_motivo_detalhe: d.detalhe } : {}) })
      .eq("filiado_id", pedido.filiacaoId)
      .eq("emp_proprietaria_id", emp)
      .is("data_desfiliacao", null)
      .is("filiacao_data_saida", null)
      .is("desfiliacao_motivo", null)
  }
  await fechar(id, "aplicado", "Desfiliação iniciada (Desfiliação não informada à fonte).", usuarioId)
  await anotarNoProntuario({
    filiacaoId: pedido.filiacaoId,
    tipo: "Desfiliação",
    descricao: `Desfiliação iniciada pelo pedido do portal de ${formatarData(pedido.criadoEm)} (motivo: ${rotuloMotivoDesfiliacao(d.motivo ?? null)}): Ativo → Desfiliação não informada à fonte.`,
    usuarioId,
  })
  invalidarCachesDaFiliacao()
  return {}
}

/** Marca o pedido como tratado (aplicado à mão) ou arquivado, com a anotação. */
export async function concluirPedido(
  id: string,
  situacao: "aplicado" | "arquivado",
  resolucao: string,
  usuarioId: string
): Promise<{ erro?: string; filiacaoId?: string }> {
  const pedido = await lerPedido(id)
  if (!pedido) return { erro: "Pedido não encontrado." }
  if (!(await fechar(id, situacao, resolucao, usuarioId))) return { erro: "Este pedido já foi tratado." }
  await anotarNoProntuario({
    filiacaoId: pedido.filiacaoId,
    tipo: tipoNoProntuario(pedido.tipo),
    descricao:
      pedido.tipo === "email"
        ? `E-mail informado na Oposição em ${formatarData(pedido.criadoEm)} (${String((pedido.dados as Partial<DadosEmail>).email ?? "—")}) ${
            situacao === "aplicado"
              ? "marcado como tratado"
              : "arquivado: não vai para a ficha, deixa de valer na Oposição e não pode ser usado de novo para esta ficha pela entrada da Oposição"
          }. ${resolucao}`
        : `Pedido do portal de ${formatarData(pedido.criadoEm)} ${situacao === "aplicado" ? "tratado" : "arquivado"}: ${resolucao}`,
    usuarioId,
  })
  return { filiacaoId: pedido.filiacaoId }
}
