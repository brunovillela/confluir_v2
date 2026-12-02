import "server-only"

import { revogarAcesso, cadastrarPessoa } from "@/lib/db/acessos"
import { esquemaAusente, hojeSP, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { cadastroFeriados, sedeDoFuncionario } from "@/lib/db/feriados"
import { competenciaDaRemessa } from "@/lib/db/ponto-analise"
import { matrizTreinamento } from "@/lib/db/pessoal-sst"
import { desvincularTelegram } from "@/lib/db/telegram"
import {
  aplicarMarcas,
  avisoExperiencia,
  AVISOS_PREVIOS,
  itensManuais,
  lerMarcas,
  MOTIVOS_DESLIGAMENTO,
  resumoRoteiro,
  type AvisoExperiencia,
  type ItemComMarca,
  type ItemRoteiro,
  type MarcaItem,
  type TipoRoteiro,
} from "@/lib/pessoal-roteiro"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { VINCULOS_INSTITUICAO } from "@/lib/vinculos-instituicao"
import { filtroVinculoAtivo } from "@/lib/vinculo-ativo"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * ROTEIRO DE ADMISSÃO E DE DESLIGAMENTO (30/11/2026): admitir (cria a
 * pessoa, se preciso, e o vínculo), desligar (data, motivo, aviso), conferir
 * os itens nos dados e guardar as marcas feitas à mão. A regra pura está em
 * lib/pessoal-roteiro.
 */

const ISO = /^\d{4}-\d{2}-\d{2}$/
const P = "/painel/pessoal"

export type RoteiroLinha = {
  id: string
  tipo: TipoRoteiro
  funcionarioId: string
  vinculoId: string
  dataReferencia: string
  marcas: Record<string, MarcaItem>
  concluidoEm: string | null
  concluidoPor: string | null
  criadoEm: string
}

const mapa = (r: Record<string, unknown>): RoteiroLinha => ({
  id: String(r.id),
  tipo: r.tipo === "desligamento" ? "desligamento" : "admissao",
  funcionarioId: String(r.funcionario_id),
  vinculoId: String(r.vinculo_id),
  dataReferencia: String(r.data_referencia),
  marcas: lerMarcas(r.marcas),
  concluidoEm: texto(r.concluido_em),
  concluidoPor: texto(r.concluido_por),
  criadoEm: String(r.created_at),
})

const COLS = "id, tipo, funcionario_id, vinculo_id, data_referencia, marcas, concluido_em, concluido_por, created_at"

/** Abre o roteiro do vínculo (ou devolve o que já existe, atualizando a data). */
export async function garantirRoteiro(vinculoId: string, funcionarioId: string, tipo: TipoRoteiro, data: string, usuarioId: string | null): Promise<string | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: existe, error: e1 } = await admin.from("pessoal_roteiros").select("id, data_referencia").eq("vinculo_id", vinculoId).eq("tipo", tipo).eq("emp_proprietaria_id", emp).maybeSingle()
  if (e1) {
    if (esquemaAusente(e1)) return null
    throw new Error(`Falha ao ler o roteiro: ${e1.message}`)
  }
  if (existe) {
    if (String(existe.data_referencia) !== data) await admin.from("pessoal_roteiros").update({ data_referencia: data, updated_at: new Date().toISOString() }).eq("id", existe.id)
    return String(existe.id)
  }
  const { data: novo, error } = await admin
    .from("pessoal_roteiros")
    .insert({ emp_proprietaria_id: emp, funcionario_id: funcionarioId, vinculo_id: vinculoId, tipo, data_referencia: data, criado_por: usuarioId })
    .select("id")
    .single()
  if (error) throw new Error(`Falha ao abrir o roteiro: ${mensagemErro(error)}`)
  return String(novo.id)
}

// ── Admitir ─────────────────────────────────────────────────────────────────

export type DadosAdmissao = {
  cpf: string
  nome: string
  email: string
  vinculo: string
  cargo: string
  lotacao: string
  regime: string
  matricula: string
  admissao: string
  experiencia: boolean
  dias1: number | null
  dias2: number | null
  nomeConfirmado: boolean
}

export type ResultadoAdmissao = { erro?: string; parecidos?: { nome: string | null; email: string | null }[]; roteiroId?: string }

export async function admitirFuncionario(d: DadosAdmissao, usuarioId: string): Promise<ResultadoAdmissao> {
  if (!ISO.test(d.admissao)) return { erro: "Informe a data de admissão." }
  if (!d.cargo.trim()) return { erro: "Informe o cargo." }
  if (!(VINCULOS_INSTITUICAO as readonly string[]).includes(d.vinculo)) return { erro: "Escolha o tipo de vínculo." }
  if (d.experiencia) {
    if (!d.dias1 || d.dias1 < 1 || d.dias1 > 90) return { erro: "O primeiro período da experiência vai de 1 a 90 dias." }
    if (d.dias2 && d.dias1 + d.dias2 > 90) return { erro: "A experiência, com a prorrogação, não passa de 90 dias." }
  }
  const r = await cadastrarPessoa({
    nome: d.nome,
    cpf: d.cpf,
    email: d.email,
    vinculo: d.vinculo,
    emailOpcional: true,
    conferirNome: true,
    nomeConfirmado: d.nomeConfirmado,
  })
  if (r.erro) return { erro: r.erro }
  if (r.parecidos) return { parecidos: r.parecidos.map((p) => ({ nome: p.nome, email: p.email })) }
  const pessoa = r.existente?.usuarioId ?? r.usuarioId
  if (!pessoa) return { erro: "Não foi possível cadastrar a pessoa." }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: ativo } = await admin
    .from("vinculos_trabalhistas")
    .select("id")
    .eq("empregador_id", emp)
    .eq("trabalhador_id", pessoa)
    .or(filtroVinculoAtivo(hojeSP()))
    .limit(1)
    .maybeSingle()
  if (ativo) return { erro: `${r.existente?.nome ?? "Esta pessoa"} já tem um vínculo ativo com a entidade. Para mudar cargo ou lotação, edite o vínculo na ficha do funcionário.` }

  if (r.existente) {
    // Cadastro antigo (filiado, ex-prestador…): passa a ser do quadro com o
    // tipo admitido — menos diretor, que continua diretor.
    const { data: u } = await admin.from("usuarios").select("vinculo_instituicao").eq("id", pessoa).maybeSingle()
    if (texto(u?.vinculo_instituicao) !== "Diretor(a)") await admin.from("usuarios").update({ vinculo_instituicao: d.vinculo }).eq("id", pessoa)
  }
  const { data: v, error } = await admin
    .from("vinculos_trabalhistas")
    .insert({
      emp_proprietaria_id: emp,
      empregador_id: emp,
      trabalhador_id: pessoa,
      cargo: d.cargo.trim(),
      lotacao: d.lotacao.trim() || null,
      regime_trabalho: d.regime.trim() || null,
      matricula: d.matricula.trim() || null,
      contrato_admissao: d.admissao,
      experiencia_dias_1: d.experiencia ? d.dias1 : null,
      experiencia_dias_2: d.experiencia ? d.dias2 || null : null,
    })
    .select("id")
    .single()
  if (error) return { erro: `Não foi possível gravar o vínculo: ${mensagemErro(error)}` }
  const roteiroId = await garantirRoteiro(String(v.id), pessoa, "admissao", d.admissao, usuarioId)
  if (!roteiroId) return { erro: "Vínculo gravado, mas o roteiro ainda não está ligado nesta entidade (falta aplicar a atualização do banco de dados)." }
  return { roteiroId }
}

// ── Desligar ────────────────────────────────────────────────────────────────

export type DadosDesligamento = { data: string; motivo: string; aviso: string }

export async function desligarFuncionario(vinculoId: string, d: DadosDesligamento, usuarioId: string): Promise<{ erro?: string; roteiroId?: string }> {
  if (!ISO.test(d.data)) return { erro: "Informe a data do desligamento (último dia do contrato)." }
  if (!MOTIVOS_DESLIGAMENTO.some((m) => m.chave === d.motivo)) return { erro: "Escolha o motivo do desligamento." }
  if (d.aviso && !AVISOS_PREVIOS.some((a) => a.chave === d.aviso)) return { erro: "Aviso prévio inválido." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: v } = await admin.from("vinculos_trabalhistas").select("id, trabalhador_id, contrato_admissao").eq("id", vinculoId).eq("empregador_id", emp).maybeSingle()
  if (!v?.trabalhador_id) return { erro: "Vínculo não encontrado." }
  if (v.contrato_admissao && d.data < String(v.contrato_admissao)) return { erro: "O desligamento não pode ser antes da admissão." }
  const { error } = await admin
    .from("vinculos_trabalhistas")
    .update({ contrato_demissao: d.data, desligamento_motivo: d.motivo, desligamento_aviso: d.aviso || null, updated_at: new Date().toISOString() })
    .eq("id", vinculoId)
    .eq("empregador_id", emp)
  if (error) return { erro: `Não foi possível gravar o desligamento: ${mensagemErro(error)}` }
  const roteiroId = await garantirRoteiro(vinculoId, String(v.trabalhador_id), "desligamento", d.data, usuarioId)
  if (!roteiroId) return { erro: "Desligamento gravado, mas o roteiro ainda não está ligado nesta entidade." }
  return { roteiroId }
}

/** Motivo e aviso direto no roteiro (quem desligou pela data no vínculo). */
export async function salvarMotivoDesligamento(roteiroId: string, motivo: string, aviso: string): Promise<{ erro?: string }> {
  const r = await lerRoteiro(roteiroId)
  if (!r || r.tipo !== "desligamento") return { erro: "Roteiro não encontrado." }
  if (!MOTIVOS_DESLIGAMENTO.some((m) => m.chave === motivo)) return { erro: "Escolha o motivo do desligamento." }
  if (aviso && !AVISOS_PREVIOS.some((a) => a.chave === aviso)) return { erro: "Aviso prévio inválido." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("vinculos_trabalhistas")
    .update({ desligamento_motivo: motivo, desligamento_aviso: aviso || null })
    .eq("id", r.vinculoId)
    .eq("empregador_id", await tenantAtual())
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Leitura ─────────────────────────────────────────────────────────────────

export async function lerRoteiro(id: string): Promise<RoteiroLinha | null> {
  const admin = await createAdminClient()
  const { data } = await admin.from("pessoal_roteiros").select(COLS).eq("id", id).eq("emp_proprietaria_id", await tenantAtual()).maybeSingle()
  return data ? mapa(data) : null
}

/** Os roteiros de uma pessoa (para a ficha). */
export async function roteirosDoFuncionario(funcionarioId: string): Promise<RoteiroLinha[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_roteiros")
    .select(COLS)
    .eq("funcionario_id", funcionarioId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("data_referencia", { ascending: false })
  if (error) return []
  return (data ?? []).map(mapa)
}

export type VinculoRoteiro = {
  id: string
  cargo: string | null
  lotacao: string | null
  matricula: string | null
  admissao: string | null
  demissao: string | null
  motivo: string | null
  aviso: string | null
  dias1: number | null
  dias2: number | null
}

async function vinculo(id: string): Promise<VinculoRoteiro | null> {
  const admin = await createAdminClient()
  const { data: v } = await admin
    .from("vinculos_trabalhistas")
    .select("id, cargo, lotacao, matricula, contrato_admissao, contrato_demissao, desligamento_motivo, desligamento_aviso, experiencia_dias_1, experiencia_dias_2")
    .eq("id", id)
    .eq("empregador_id", await tenantAtual())
    .maybeSingle()
  if (!v) return null
  return {
    id: String(v.id),
    cargo: texto(v.cargo),
    lotacao: texto(v.lotacao),
    matricula: texto(v.matricula),
    admissao: texto(v.contrato_admissao),
    demissao: texto(v.contrato_demissao),
    motivo: texto(v.desligamento_motivo),
    aviso: texto(v.desligamento_aviso),
    dias1: v.experiencia_dias_1 === null ? null : Number(v.experiencia_dias_1),
    dias2: v.experiencia_dias_2 === null ? null : Number(v.experiencia_dias_2),
  }
}

export async function itensDaEntidade(): Promise<Record<TipoRoteiro, string[]>> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_folha_config")
    .select("roteiro_itens_admissao, roteiro_itens_desligamento")
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error || !data) return { admissao: [], desligamento: [] }
  const lista = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean) : [])
  return { admissao: lista(data.roteiro_itens_admissao), desligamento: lista(data.roteiro_itens_desligamento) }
}

export async function salvarItensDaEntidade(tipo: TipoRoteiro, itens: string[]): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const limpos = [...new Set(itens.map((i) => i.trim().slice(0, 200)).filter(Boolean))].slice(0, 30)
  const coluna = tipo === "admissao" ? "roteiro_itens_admissao" : "roteiro_itens_desligamento"
  const { error } = await admin.from("pessoal_folha_config").upsert({ emp_proprietaria_id: emp, [coluna]: limpos }, { onConflict: "emp_proprietaria_id" })
  return error ? { erro: `Não foi possível gravar: ${mensagemErro(error)}` } : {}
}

const conta = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
  const { count, error } = await q
  return error ? null : (count ?? 0)
}
const plural = (n: number, um: string, muitos: string) => `${n} ${n === 1 ? um : muitos}`
const br = (iso: string) => iso.split("-").reverse().join("/")

/** Conferência da admissão: o que o sistema vê nos dados. */
async function conferirAdmissao(f: string, v: VinculoRoteiro): Promise<ItemRoteiro[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const head = { count: "exact" as const, head: true }
  const [u, ends, banco, deps, dependentes, func, jorn, jornDia, usaCarreira, nivel, asos, usaAfd, pis, contratos, plano, perm, matriz, feriados] = await Promise.all([
    admin.from("usuarios").select("cpf, data_nascimento, email, whatsapp, auth_user_id, telegram_chat_id").eq("id", f).maybeSingle(),
    conta(admin.from("enderecos").select("id", head).eq("usuario_id", f)),
    conta(admin.from("dados_bancarios").select("id", head).eq("usuario_id", f)),
    admin.from("empresa_departamentos_integrantes").select("departamento_id").eq("usuario_id", f),
    conta(admin.from("pessoal_dependentes").select("id", head).eq("funcionario_id", f).eq("emp_proprietaria_id", emp)),
    conta(admin.from("pessoal_funcionario_funcao").select("id", head).eq("funcionario_id", f).eq("emp_proprietaria_id", emp)),
    conta(admin.from("pessoal_jornada_funcionarios").select("id", head).eq("funcionario_id", f).eq("emp_proprietaria_id", emp)),
    conta(admin.from("pessoal_funcionario_jornada").select("id", head).eq("funcionario_id", f).eq("emp_proprietaria_id", emp)),
    conta(admin.from("pessoal_nivel_salarial").select("id", head).eq("emp_proprietaria_id", emp)),
    conta(admin.from("pessoal_nivel_salarial").select("id", head).eq("funcionario_id", f).eq("emp_proprietaria_id", emp)),
    admin.from("aso").select("tipo, data").eq("funcionario_id", f),
    conta(admin.from("pessoal_ponto_identificadores").select("id", head).eq("emp_proprietaria_id", emp)),
    conta(admin.from("pessoal_ponto_identificadores").select("id", head).eq("funcionario_id", f).eq("emp_proprietaria_id", emp)),
    conta(admin.from("pessoal_saude_contratos").select("id", head).eq("emp_proprietaria_id", emp)),
    admin.from("pessoal_saude_beneficiarios").select("id, exclusao").eq("titular_id", f).eq("tipo", "titular").eq("emp_proprietaria_id", emp),
    admin.from("permissoes").select("id").eq("usuario_id", f).eq("emp_proprietaria_id", emp).maybeSingle(),
    matrizTreinamento().catch(() => null),
    cadastroFeriados().catch(() => null),
  ])
  const pessoa = (u.data ?? {}) as Record<string, unknown>
  const itens: ItemRoteiro[] = []
  const faltamDados = [
    !texto(pessoa.cpf) && "CPF",
    !texto(pessoa.data_nascimento) && "nascimento",
    !texto(pessoa.email) && !texto(pessoa.whatsapp) && "e-mail ou WhatsApp",
    ends === 0 && "endereço",
  ].filter(Boolean) as string[]
  itens.push({
    chave: "cadastro",
    grupo: "Cadastro",
    titulo: "Dados pessoais e endereço",
    detalhe: faltamDados.length ? `Falta: ${faltamDados.join(", ")}.` : "CPF, nascimento, contato e endereço preenchidos.",
    modo: "auto",
    conferido: faltamDados.length ? "falta" : "ok",
    href: `${P}/${f}`,
  })
  itens.push({
    chave: "dados_bancarios",
    grupo: "Cadastro",
    titulo: "Conta para o salário",
    detalhe: banco ? "Conta bancária cadastrada." : "Nenhuma conta cadastrada — peça pela ficha (o funcionário informa no Meu perfil).",
    modo: "auto",
    conferido: banco ? "ok" : "falta",
    href: `${P}/${f}`,
  })
  itens.push({
    chave: "dependentes",
    grupo: "Cadastro",
    titulo: "Dependentes conferidos",
    detalhe: `${plural(dependentes ?? 0, "dependente cadastrado", "dependentes cadastrados")}. Marque como feito depois de conferir (ou se não houver).`,
    modo: "manual",
    conferido: "falta",
    href: `${P}/${f}`,
  })
  itens.push({
    chave: "departamento",
    grupo: "Trabalho",
    titulo: "Departamento",
    detalhe: deps.data?.length ? "Integrante de um departamento." : "Ainda não está em nenhum departamento (decide o coordenador das justificativas e das horas extras).",
    modo: "auto",
    conferido: deps.data?.length ? "ok" : "falta",
    href: "/painel/institucional/organizacao/departamentos",
  })
  if (feriados && feriados.sedes.length > 1) {
    const s = sedeDoFuncionario(feriados, f)
    const nome = feriados.sedes.find((x) => x.id === s.sedeId)?.nome
    itens.push({
      chave: "sede",
      grupo: "Trabalho",
      titulo: "Sede (feriados municipais)",
      detalhe: nome ? `${nome}${s.pelaLotacao ? " (pela lotação)" : ""}.` : "Sem sede: a lotação não é o nome de uma sede. Defina na tela de feriados.",
      modo: "auto",
      conferido: nome ? "ok" : "falta",
      href: `${P}/ponto/feriados`,
    })
  }
  itens.push({
    chave: "funcao",
    grupo: "Trabalho",
    titulo: "Função (SST)",
    detalhe: func ? "Função definida." : "Sem função: define os riscos, os treinamentos exigidos e a ordem de serviço.",
    modo: "auto",
    conferido: func ? "ok" : "falta",
    href: `${P}/atribuicoes/funcionario/${f}`,
  })
  itens.push({
    chave: "jornada",
    grupo: "Trabalho",
    titulo: "Jornada de trabalho",
    detalhe: jorn || jornDia ? "Jornada vinculada." : "Sem jornada: o ponto não apura hora extra nem falta.",
    modo: "auto",
    conferido: jorn || jornDia ? "ok" : "falta",
    href: `${P}/atribuicoes/funcionario/${f}`,
  })
  if (usaCarreira) {
    itens.push({
      chave: "nivel",
      grupo: "Trabalho",
      titulo: "Nível salarial",
      detalhe: nivel ? "Nível lançado." : "Sem nível salarial lançado.",
      modo: "auto",
      conferido: nivel ? "ok" : "falta",
      href: `${P}/carreira/funcionario/${f}`,
    })
  }
  // O contrato de experiência tem cartão próprio na página do roteiro.
  const desde = v.admissao ? new Date(Date.parse(`${v.admissao}T12:00:00Z`) - 120 * 86_400_000).toISOString().slice(0, 10) : "0000"
  const admissional = (asos.data ?? []).find((a) => String(a.tipo) === "Admissional" && String(a.data ?? "") >= desde)
  itens.push({
    chave: "aso_admissional",
    grupo: "Saúde e segurança",
    titulo: "ASO admissional",
    detalhe: admissional ? `Exame de ${br(String(admissional.data))}.` : "Sem ASO admissional lançado (o exame é antes de começar).",
    modo: "auto",
    conferido: admissional ? "ok" : "falta",
    href: `${P}/aso/funcionario/${f}`,
  })
  const linhaMatriz = matriz?.find((l) => l.funcionarioId === f)
  if (matriz && matriz.length) {
    itens.push({
      chave: "treinamentos",
      grupo: "Saúde e segurança",
      titulo: "Treinamentos exigidos pela função",
      detalhe: !linhaMatriz ? "A função não exige treinamento (ou ainda não foi definida)." : linhaMatriz.pendentes ? `${plural(linhaMatriz.pendentes, "treinamento pendente", "treinamentos pendentes")}.` : "Em dia.",
      modo: "auto",
      conferido: linhaMatriz?.pendentes ? "falta" : "ok",
      href: `${P}/treinamentos/funcionario/${f}`,
    })
  }
  if (usaAfd) {
    itens.push({
      chave: "pis_relogio",
      grupo: "Ponto",
      titulo: "Ligado no relógio de ponto",
      detalhe: pis ? "PIS (ou CPF) ligado ao funcionário." : "O PIS dele ainda não está ligado: as batidas do AFD não chegam ao espelho. Liga-se na remessa, ao aplicar o AFD.",
      modo: "auto",
      conferido: pis ? "ok" : "falta",
      href: `${P}/ponto`,
    })
  }
  if (contratos) {
    const noPlano = (plano.data ?? []).some((b) => !b.exclusao)
    itens.push({
      chave: "plano_saude",
      grupo: "Benefícios",
      titulo: "Plano de saúde",
      detalhe: noPlano ? "Incluído no plano." : "Fora do plano. Inclua — ou dispense o item se ele não aderiu.",
      modo: "auto",
      conferido: noPlano ? "ok" : "falta",
      href: `${P}/plano-saude`,
    })
  }
  const temAcesso = Boolean(perm.data)
  itens.push({
    chave: "acesso",
    grupo: "Acesso ao sistema",
    titulo: "Acesso ao painel (Meu perfil)",
    detalhe: temAcesso
      ? pessoa.auth_user_id
        ? "Tem acesso e login."
        : "Tem acesso, mas ainda não criou o login."
      : "Sem acesso: sem ele não vê contracheque, ponto, férias nem justifica o ponto. Conceda em Gestão → Usuários.",
    modo: "auto",
    conferido: temAcesso && pessoa.auth_user_id ? "ok" : "falta",
    href: temAcesso ? `/painel/gestao/usuarios/${perm.data!.id}` : "/painel/gestao/usuarios",
  })
  itens.push({
    chave: "telegram",
    grupo: "Acesso ao sistema",
    titulo: "Telegram ligado (avisos)",
    detalhe: pessoa.telegram_chat_id ? "Recebe os avisos pelo Telegram." : "Opcional: o funcionário liga no Meu perfil → Avisos.",
    modo: "auto",
    conferido: pessoa.telegram_chat_id ? "ok" : "na",
    href: null,
  })
  return itens
}

/** Conferência do desligamento: o que ainda prende a pessoa à entidade. */
async function conferirDesligamento(f: string, v: VinculoRoteiro): Promise<ItemRoteiro[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const data = v.demissao ?? hojeSP()
  const head = { count: "exact" as const, head: true }
  const [u, asos, regs, acertos, ferias, plano, reservas, condutor, cautelas, recintos, remessasDiaria, solDiaria, reembolsos, caixa, ocupacoes, coordena, integra, emails, perm] =
    await Promise.all([
      admin.from("usuarios").select("telegram_chat_id").eq("id", f).maybeSingle(),
      admin.from("aso").select("tipo, data").eq("funcionario_id", f),
      admin.from("pessoal_registro_ponto").select("remessa_id, saldo_remanescente_70, saldo_remanescente_100").eq("funcionario_id", f).range(0, 499),
      admin.from("pessoal_ponto_acerto_itens").select("competencia").eq("funcionario_id", f).eq("emp_proprietaria_id", emp),
      admin.from("pessoal_ferias").select("id, dias_disponiveis").eq("trabalhador_id", f).eq("emp_proprietaria_id", emp).not("finalizado", "is", true),
      admin.from("pessoal_saude_beneficiarios").select("id, exclusao, condicao").eq("titular_id", f).eq("tipo", "titular").eq("emp_proprietaria_id", emp),
      conta(admin.from("veiculos_agendamentos").select("id", head).eq("condutor_id", f).eq("emp_proprietaria_id", emp).in("situacao", ["solicitada", "atendida", "retirada"]).gte("data_retorno", data)),
      admin.from("veiculos_condutores").select("id, autorizado").eq("usuario_id", f).eq("emp_proprietaria_id", emp).maybeSingle(),
      conta(admin.from("patrimonio_item_responsavel").select("id", head).eq("responsavel_id", f).eq("emp_proprietaria_id", emp).is("termino", null)),
      conta(admin.from("patrimonio_recinto_responsavel").select("id", head).eq("funcionario_id", f).eq("emp_proprietaria_id", emp).is("termino", null)),
      conta(admin.from("pessoal_diarias_remessas").select("id", head).eq("beneficiario_id", f).eq("emp_proprietaria_id", emp).in("situacao", ["preparacao", "aberta", "devolvida", "reenviada"])),
      conta(admin.from("pessoal_diarias_solicitacoes").select("id", head).eq("funcionario_id", f).eq("emp_proprietaria_id", emp).eq("situacao", "aguardando")),
      conta(admin.from("pessoal_reembolsos_act").select("id", head).eq("funcionario_id", f).eq("emp_proprietaria_id", emp).in("situacao", ["aguardando", "aprovado"])),
      conta(admin.from("caixa_contas").select("id", head).eq("responsavel_usuario_id", f).eq("emp_proprietaria_id", emp).eq("ativa", true)),
      conta(admin.from("usuarios_ocupacoes").select("id", head).eq("pessoa_id", f).is("fim", null)),
      admin.from("empresa_departamentos").select("departamento").eq("coordenador_id", f).eq("emp_proprietaria_id", emp),
      conta(admin.from("empresa_departamentos_integrantes").select("departamento_id", head).eq("usuario_id", f)),
      conta(admin.from("emails_institucionais").select("id", head).eq("usuario_id", f).eq("emp_proprietaria_id", emp)),
      admin.from("permissoes").select("id").eq("usuario_id", f).eq("emp_proprietaria_id", emp).maybeSingle(),
    ])
  const itens: ItemRoteiro[] = []
  itens.push({
    chave: "motivo",
    grupo: "Desligamento",
    titulo: "Motivo e aviso prévio",
    detalhe: v.motivo ? null : "Informe o motivo no alto desta página.",
    modo: "auto",
    conferido: v.motivo ? "ok" : "falta",
    href: null,
  })
  const desde = new Date(Date.parse(`${data}T12:00:00Z`) - 120 * 86_400_000).toISOString().slice(0, 10)
  const demissional = (asos.data ?? []).find((a) => String(a.tipo) === "Demissional" && String(a.data ?? "") >= desde)
  itens.push({
    chave: "aso_demissional",
    grupo: "Saúde e segurança",
    titulo: "ASO demissional",
    detalhe: demissional ? `Exame de ${br(String(demissional.data))}.` : "Sem ASO demissional lançado. Se o último exame é recente e dispensa o demissional, dispense o item com a observação.",
    modo: "auto",
    conferido: demissional ? "ok" : "falta",
    href: `${P}/aso/funcionario/${f}`,
  })

  // Banco de horas: o saldo do último espelho, ou um acerto depois dele.
  const remessaIds = [...new Set((regs.data ?? []).map((r) => String(r.remessa_id)).filter(Boolean))]
  if (remessaIds.length) {
    const { data: rems } = await admin.from("pessoal_registro_ponto_remessas").select("id, mes_referencia_os, ano_referencia_os").in("id", remessaIds)
    const comp = new Map((rems ?? []).map((r) => [String(r.id), competenciaDaRemessa(r)]))
    const ultimo = (regs.data ?? [])
      .map((r) => ({ c: comp.get(String(r.remessa_id)) ?? "", s70: Number(r.saldo_remanescente_70 ?? 0), s100: Number(r.saldo_remanescente_100 ?? 0) }))
      .filter((r) => r.c)
      .sort((a, b) => b.c.localeCompare(a.c))[0]
    if (ultimo) {
      const acertado = (acertos.data ?? []).some((a) => String(a.competencia) >= ultimo.c)
      const zerado = Math.abs(ultimo.s70) < 0.01 && Math.abs(ultimo.s100) < 0.01
      const mes = `${ultimo.c.slice(5, 7)}/${ultimo.c.slice(0, 4)}`
      itens.push({
        chave: "banco_horas",
        grupo: "Ponto",
        titulo: "Banco de horas acertado",
        detalhe: acertado
          ? "Acerto lançado depois do último espelho."
          : zerado
            ? `Saldo zerado no espelho de ${mes}.`
            : `Saldo no espelho de ${mes}: ${ultimo.s70.toFixed(2)} h na 1ª faixa e ${ultimo.s100.toFixed(2)} h na 2ª. Lance o acerto (motivo rescisão) depois do último mês trabalhado.`,
        modo: "auto",
        conferido: acertado || zerado ? "ok" : "falta",
        href: `${P}/ponto/acertos/novo?competencia=${data.slice(0, 7)}`,
      })
    }
  }
  const periodos = ferias.data ?? []
  itens.push({
    chave: "ferias",
    grupo: "Folha e contabilidade",
    titulo: "Férias em aberto informadas na rescisão",
    detalhe: periodos.length
      ? `${plural(periodos.length, "período aquisitivo em aberto", "períodos aquisitivos em aberto")} (vencidas ou proporcionais entram na rescisão). Marque como feito ao passar ao escritório.`
      : "Nenhum período em aberto.",
    modo: "auto",
    conferido: periodos.length ? "falta" : "ok",
    href: `${P}/ferias/funcionario/${f}`,
  })
  const titular = (plano.data ?? []).filter((b) => !b.exclusao)
  if ((plano.data ?? []).length) {
    const ativoNoPlano = titular.some((b) => String(b.condicao ?? "ativo") === "ativo")
    itens.push({
      chave: "plano_saude",
      grupo: "Benefícios",
      titulo: "Plano de saúde",
      detalhe: ativoNoPlano
        ? "Ainda está no plano como funcionário ativo: registre a exclusão ou a permanência como demitido (com ele pagando)."
        : titular.length
          ? "Mantido no plano como ex-funcionário."
          : "Fora do plano.",
      modo: "auto",
      conferido: ativoNoPlano ? "falta" : "ok",
      href: `${P}/plano-saude`,
    })
  }
  if (reservas !== null && (reservas > 0 || condutor.data?.autorizado)) {
    const partes = [reservas ? plural(reservas, "reserva de veículo em aberto", "reservas de veículo em aberto") : "", condutor.data?.autorizado ? "ainda autorizado a dirigir os carros da entidade" : ""].filter(Boolean)
    itens.push({
      chave: "veiculos",
      grupo: "Devoluções",
      titulo: "Veículos",
      detalhe: `${partes.join("; ")}.`,
      modo: "auto",
      conferido: "falta",
      href: `/painel/veiculos/condutores/${f}`,
    })
  }
  if ((cautelas ?? 0) + (recintos ?? 0) > 0) {
    itens.push({
      chave: "patrimonio",
      grupo: "Devoluções",
      titulo: "Patrimônio sob a responsabilidade dele",
      detalhe: [cautelas ? plural(cautelas, "bem em cautela", "bens em cautela") : "", recintos ? plural(recintos, "sala sob responsabilidade", "salas sob responsabilidade") : ""].filter(Boolean).join(" e ") + ": passe a outra pessoa.",
      modo: "auto",
      conferido: "falta",
      href: "/painel/patrimonio/itens",
    })
  }
  const financeiro = [
    remessasDiaria ? plural(remessasDiaria, "remessa de diárias em aberto", "remessas de diárias em aberto") : "",
    solDiaria ? plural(solDiaria, "diária aguardando decisão", "diárias aguardando decisão") : "",
    reembolsos ? plural(reembolsos, "reembolso não pago", "reembolsos não pagos") : "",
    caixa ? "conta de caixa ativa (prestar contas e encerrar)" : "",
  ].filter(Boolean)
  itens.push({
    chave: "financeiro",
    grupo: "Folha e contabilidade",
    titulo: "Diárias, reembolsos e caixa",
    detalhe: financeiro.length ? `${financeiro.join("; ")}.` : "Nada em aberto.",
    modo: "auto",
    conferido: financeiro.length ? "falta" : "ok",
    href: `${P}/${f}`,
  })
  const coordenados = (coordena.data ?? []).map((d) => texto(d.departamento)).filter(Boolean)
  if (coordenados.length || integra) {
    itens.push({
      chave: "departamento",
      grupo: "Acesso ao sistema",
      titulo: "Departamentos",
      detalhe: coordenados.length
        ? `Ainda coordena: ${coordenados.join(", ")}. Indique o novo coordenador.`
        : "Ainda é integrante de departamento.",
      modo: "auto",
      conferido: "falta",
      href: "/painel/institucional/organizacao/departamentos",
    })
  }
  if (ocupacoes) {
    itens.push({
      chave: "contas_funcao",
      grupo: "Acesso ao sistema",
      titulo: "Contas de função",
      detalhe: `Ainda ocupa ${plural(ocupacoes, "conta de função", "contas de função")} (ex.: recepção). Encerre a ocupação.`,
      modo: "auto",
      conferido: "falta",
      href: "/painel/gestao/usuarios",
    })
  }
  if (emails) {
    itens.push({
      chave: "email_institucional",
      grupo: "Acesso ao sistema",
      titulo: "E-mail institucional",
      detalhe: `${plural(emails, "e-mail institucional", "e-mails institucionais")} em nome dele: desative ou redirecione no provedor e marque como feito.`,
      modo: "manual",
      conferido: "falta",
      href: null,
    })
  }
  const temAcesso = Boolean(perm.data) || Boolean(u.data?.telegram_chat_id)
  itens.push({
    chave: "acesso",
    grupo: "Acesso ao sistema",
    titulo: "Acesso ao sistema cortado",
    detalhe: temAcesso
      ? [perm.data ? "Ainda entra no painel" : "", u.data?.telegram_chat_id ? (perm.data ? "tem o Telegram ligado" : "Tem o Telegram ligado") : ""].filter(Boolean).join(" e ") + ". Cortar o acesso não apaga o cadastro nem o histórico."
      : "Sem acesso ao painel nem Telegram.",
    modo: "auto",
    conferido: temAcesso ? "falta" : "ok",
    href: perm.data ? `/painel/gestao/usuarios/${perm.data.id}` : null,
    acao: temAcesso ? "cortar_acesso" : undefined,
  })
  return itens
}

export type RoteiroCompleto = {
  roteiro: RoteiroLinha
  nome: string
  vinculo: VinculoRoteiro
  itens: ItemComMarca[]
  resumo: ReturnType<typeof resumoRoteiro>
  nomes: Map<string, string>
}

export async function roteiroCompleto(id: string): Promise<RoteiroCompleto | null> {
  const r = await lerRoteiro(id)
  if (!r) return null
  const v = await vinculo(r.vinculoId)
  if (!v) return null
  const [auto, proprios] = await Promise.all([r.tipo === "admissao" ? conferirAdmissao(r.funcionarioId, v) : conferirDesligamento(r.funcionarioId, v), itensDaEntidade()])
  const itens = aplicarMarcas([...auto, ...itensManuais(r.tipo, proprios[r.tipo])], r.marcas)
  const ids = [r.funcionarioId, r.concluidoPor, ...Object.values(r.marcas).map((m) => m.por)].filter((x): x is string => Boolean(x))
  const nomes = await nomesDosUsuarios([...new Set(ids)])
  return { roteiro: r, nome: nomes.get(r.funcionarioId) ?? "(sem nome)", vinculo: v, itens, resumo: resumoRoteiro(itens), nomes }
}

export async function marcarItem(id: string, chave: string, situacao: "feito" | "dispensado" | null, obs: string | null, usuarioId: string): Promise<{ erro?: string }> {
  const r = await lerRoteiro(id)
  if (!r) return { erro: "Roteiro não encontrado." }
  if (r.concluidoEm) return { erro: "O roteiro já foi concluído. Reabra para mudar." }
  if (situacao === "dispensado" && !obs?.trim()) return { erro: "Diga por que o item foi dispensado." }
  const marcas = { ...r.marcas }
  if (situacao) marcas[chave] = { situacao, por: usuarioId, em: new Date().toISOString(), obs: obs?.trim() || null }
  else delete marcas[chave]
  const admin = await createAdminClient()
  const { error } = await admin.from("pessoal_roteiros").update({ marcas, updated_at: new Date().toISOString() }).eq("id", id).eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: mensagemErro(error) } : {}
}

export async function concluirRoteiro(id: string, usuarioId: string, reabrir = false): Promise<{ erro?: string }> {
  const c = await roteiroCompleto(id)
  if (!c) return { erro: "Roteiro não encontrado." }
  if (!reabrir && !c.resumo.podeConcluir) return { erro: `Ainda ${c.resumo.faltam === 1 ? "falta 1 item" : `faltam ${c.resumo.faltam} itens`}: resolva, marque como feito ou dispense.` }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("pessoal_roteiros")
    .update(reabrir ? { concluido_em: null, concluido_por: null } : { concluido_em: new Date().toISOString(), concluido_por: usuarioId })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: mensagemErro(error) } : {}
}

/** Corta o acesso de quem foi desligado: permissões, perfis, sessões e Telegram. */
export async function cortarAcesso(id: string): Promise<{ erro?: string; ok?: string }> {
  const r = await lerRoteiro(id)
  if (!r || r.tipo !== "desligamento") return { erro: "Roteiro não encontrado." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: perm } = await admin.from("permissoes").select("id").eq("usuario_id", r.funcionarioId).eq("emp_proprietaria_id", emp).maybeSingle()
  const partes: string[] = []
  if (perm) {
    const x = await revogarAcesso(String(perm.id))
    if (x.erro) return { erro: x.erro }
    partes.push(`acesso ao painel retirado${x.sessoes ? ` (${plural(x.sessoes, "sessão encerrada", "sessões encerradas")})` : ""}`)
  }
  const { data: u } = await admin.from("usuarios").select("telegram_chat_id").eq("id", r.funcionarioId).maybeSingle()
  if (u?.telegram_chat_id) {
    const t = await desvincularTelegram(r.funcionarioId)
    if (t.erro) return { erro: t.erro }
    partes.push("Telegram desligado")
  }
  return { ok: partes.length ? `Feito: ${partes.join(" e ")}.` : "A pessoa já estava sem acesso." }
}

// ── Listas e avisos ─────────────────────────────────────────────────────────

export type RoteiroResumo = RoteiroLinha & { nome: string; cargo: string | null; faltam: number; total: number }

export async function listarRoteiros(): Promise<{ disponivel: boolean; abertos: RoteiroResumo[]; concluidos: RoteiroResumo[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [ab, co] = await Promise.all([
    admin.from("pessoal_roteiros").select(COLS).eq("emp_proprietaria_id", emp).is("concluido_em", null).order("data_referencia", { ascending: false }).range(0, 199),
    admin.from("pessoal_roteiros").select(COLS).eq("emp_proprietaria_id", emp).not("concluido_em", "is", null).order("concluido_em", { ascending: false }).range(0, 29),
  ])
  if (ab.error) {
    if (esquemaAusente(ab.error)) return { disponivel: false, abertos: [], concluidos: [] }
    throw new Error(`Falha ao ler os roteiros: ${mensagemErro(ab.error)}`)
  }
  const linhas = [...(ab.data ?? []), ...(co.data ?? [])].map(mapa)
  const nomes = await nomesDosUsuarios([...new Set(linhas.map((l) => l.funcionarioId))])
  const { data: vs } = linhas.length
    ? await admin.from("vinculos_trabalhistas").select("id, cargo").in("id", [...new Set(linhas.map((l) => l.vinculoId))])
    : { data: [] }
  const cargo = new Map((vs ?? []).map((v) => [String(v.id), texto(v.cargo)]))
  // A conta do que falta sai só na página de cada roteiro (cerca de 20 consultas
  // por roteiro: na lista, viraria uma varredura pesada).
  const abertos = (ab.data ?? []).map(mapa).map((l) => ({ ...l, nome: nomes.get(l.funcionarioId) ?? "(sem nome)", cargo: cargo.get(l.vinculoId) ?? null, faltam: 0, total: 0 }))
  const concluidos = (co.data ?? []).map(mapa).map((l) => ({ ...l, nome: nomes.get(l.funcionarioId) ?? "(sem nome)", cargo: cargo.get(l.vinculoId) ?? null, faltam: 0, total: 0 }))
  return { disponivel: true, abertos, concluidos }
}

export async function contarRoteirosAbertos(): Promise<number | null> {
  const admin = await createAdminClient()
  const { count, error } = await admin.from("pessoal_roteiros").select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", await tenantAtual()).is("concluido_em", null)
  return error ? null : (count ?? 0)
}

export type AvisoExperienciaPessoa = AvisoExperiencia & { funcionarioId: string; nome: string; vinculoId: string; dias1: number }

/** Quem está perto do fim de um período de experiência (ou passou há pouco). */
export async function avisosExperiencia(hoje = hojeSP()): Promise<AvisoExperienciaPessoa[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("vinculos_trabalhistas")
    .select("id, trabalhador_id, contrato_admissao, experiencia_dias_1, experiencia_dias_2")
    .eq("empregador_id", await tenantAtual())
    .or(filtroVinculoAtivo(hojeSP()))
    .not("experiencia_dias_1", "is", null)
    .range(0, 999)
  if (error || !data?.length) return []
  const { data: rots } = await admin
    .from("pessoal_roteiros")
    .select("vinculo_id, marcas")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("tipo", "admissao")
    .in("vinculo_id", data.map((v) => String(v.id)))
  const decididas = new Map((rots ?? []).map((r) => [String(r.vinculo_id), lerMarcas(r.marcas)]))
  const avisos = data
    .map((v) => ({
      v,
      a: avisoExperiencia(
        texto(v.contrato_admissao),
        Number(v.experiencia_dias_1),
        v.experiencia_dias_2 === null ? null : Number(v.experiencia_dias_2),
        hoje,
        10,
        new Set((["primeiro", "prorrogacao"] as const).filter((e) => decididas.get(String(v.id))?.[`experiencia:${e}`]))
      ),
    }))
    .filter((x) => x.a && x.v.trabalhador_id)
  const nomes = await nomesDosUsuarios(avisos.map((x) => String(x.v.trabalhador_id)))
  return avisos
    .map((x) => ({ ...x.a!, funcionarioId: String(x.v.trabalhador_id), nome: nomes.get(String(x.v.trabalhador_id)) ?? "(sem nome)", vinculoId: String(x.v.id), dias1: Number(x.v.experiencia_dias_1) }))
    .sort((a, b) => a.fim.localeCompare(b.fim))
}

/**
 * Decisão no fim de um período de experiência: prorrogar (grava os dias da
 * prorrogação), efetivar (a experiência acaba ali) ou desligar (o desligamento
 * é feito à parte). Fica marcada no roteiro de admissão e o aviso some.
 */
export async function decidirExperiencia(
  vinculoId: string,
  etapa: "primeiro" | "prorrogacao",
  decisao: "prorrogar" | "efetivar" | "desligar",
  dias2: number | null,
  usuarioId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: v } = await admin
    .from("vinculos_trabalhistas")
    .select("trabalhador_id, contrato_admissao, experiencia_dias_1")
    .eq("id", vinculoId)
    .eq("empregador_id", emp)
    .maybeSingle()
  if (!v?.experiencia_dias_1 || !v.trabalhador_id) return { erro: "Este vínculo não tem contrato de experiência." }
  if (decisao === "prorrogar") {
    if (etapa !== "primeiro") return { erro: "A experiência só se prorroga uma vez." }
    if (!dias2 || dias2 < 1 || Number(v.experiencia_dias_1) + dias2 > 90) return { erro: "A prorrogação não pode passar dos 90 dias de experiência." }
  }
  if (decisao !== "desligar") {
    const { error } = await admin
      .from("vinculos_trabalhistas")
      .update(decisao === "prorrogar" ? { experiencia_dias_2: dias2 } : etapa === "primeiro" ? { experiencia_dias_2: null } : {})
      .eq("id", vinculoId)
      .eq("empregador_id", emp)
    if (error) return { erro: mensagemErro(error) }
  }
  const roteiroId = await garantirRoteiro(vinculoId, String(v.trabalhador_id), "admissao", String(v.contrato_admissao ?? hojeSP()), usuarioId)
  if (!roteiroId) return {}
  const r = await lerRoteiro(roteiroId)
  const obs = decisao === "prorrogar" ? `Prorrogada por ${dias2} dias.` : decisao === "efetivar" ? "Efetivado." : "Desligamento ao fim da experiência."
  const marcas = { ...(r?.marcas ?? {}), [`experiencia:${etapa}`]: { situacao: "feito" as const, por: usuarioId, em: new Date().toISOString(), obs } }
  const { error } = await admin.from("pessoal_roteiros").update({ marcas, updated_at: new Date().toISOString() }).eq("id", roteiroId)
  return error ? { erro: mensagemErro(error) } : {}
}
