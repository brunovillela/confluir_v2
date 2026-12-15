import { createHash } from "node:crypto"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"

import { expect, test } from "playwright/test"

import { DECISOES_JURIDICAS } from "@/lib/oposicao-constantes"
import { instrucoesDaCampanha, textoDaCiencia, type CampanhaParaOrientacao } from "@/lib/oposicao-orientacoes"
import { definicaoDaParte, normalizarOpcoes, opcoesPadrao } from "@/lib/portal-partes-constantes"

// 15/12/2026 — análise da Área do associado, item 1 (decisão do dono): cada
// entidade escolhe o que acontece com o e-mail que o filiado ATIVO SEM e-mail
// no cadastro informa ao entrar na Oposição (/portal/oposicao). Ligada (padrão),
// o e-mail entra direto na ficha, como antes; desligada, ele aguarda a equipe
// confirmar em Pedidos do portal e, até lá, vale só para a Oposição — a conta
// não ganha identidade. Os módulos de banco e de sessão têm "server-only" (e as
// actions, "use server"): as checagens deles são estáticas, sobre o texto.
//
// Revisão adversarial de 15/12 (rodada 2): o código vem ANTES da conferência de
// nome e nascimento (sem oráculo do nascimento), só a pendência marcada do envio
// deste fluxo abre a porta, o Arquivar segura, uma conta é de uma ficha só, a
// sessão que aguarda só alcança o que o próprio e-mail registrou, a confirmação
// da equipe fecha o pedido antes de gravar a ficha, e o avaliador (checklist e
// lote) vê o estado ATUAL do e-mail. As instruções da campanha são client-safe:
// o teste delas é funcional.

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
const plano = (s: string) => s.replace(/\s+/g, " ")
const contar = (texto: string, agulha: string) => texto.split(agulha).length - 1

/**
 * O trecho do código entre `inicio` e o próximo `fim`. Aqui o fim é exigido:
 * sem ele o trecho iria até o fim do arquivo e um `not.toContain` passaria a
 * olhar código de outras funções.
 */
function trecho(codigo: string, inicio: string, fim: string): string {
  const i = codigo.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = codigo.indexOf(fim, i + inicio.length)
  expect(j, `não achou o fim depois de: ${inicio}`).toBeGreaterThanOrEqual(0)
  return codigo.slice(i, j)
}

/** Posição de `agulha` em `texto`, exigindo que exista (para comparar a ordem). */
function posicao(texto: string, agulha: string): number {
  const i = texto.indexOf(agulha)
  expect(i, `não achou: ${agulha}`).toBeGreaterThanOrEqual(0)
  return i
}

/**
 * Os .ts/.tsx de src (caminho relativo em barras normais → texto), lidos uma
 * vez só por worker: os testes que varrem src dividem a mesma leitura.
 */
let fontesDeSrc: Map<string, string> | null = null
function arquivosDeSrc(): Map<string, string> {
  if (fontesDeSrc) return fontesDeSrc
  const saida = new Map<string, string>()
  const andar = (dir: string) => {
    for (const nome of readdirSync(dir)) {
      const caminho = join(dir, nome)
      if (statSync(caminho).isDirectory()) andar(caminho)
      else if (/\.tsx?$/.test(nome)) saida.set(relative(raiz, caminho).split(sep).join("/"), readFileSync(caminho, "utf8"))
    }
  }
  andar(join(raiz, "src"))
  fontesDeSrc = saida
  return saida
}

const ACOES = "src/app/portal/oposicao/actions.ts"
const ACESSO_CPF = "src/lib/db/oposicao-acesso-cpf.ts"
const PEDIDOS = "src/lib/db/filiacao-pedidos-portal.ts"
const AUTH = "src/lib/auth.ts"
const IDENTIDADE = "src/lib/auth-identidade.ts"
const OPOSICAO = "src/lib/db/oposicao.ts"
const ASSINATURA = "src/lib/db/oposicao-assinatura.ts"
const GESTAO = "src/lib/db/oposicao-gestao.ts"
const CIENCIA = "src/lib/db/oposicao-ciencia.ts"
const HUB = "src/app/portal/oposicao/page.tsx"
const CAMPANHA = "src/app/portal/oposicao/[id]/page.tsx"
const COMPROVANTE = "src/app/portal/oposicao/comprovante/[id]/page.tsx"
const CARTA = "src/app/portal/oposicao/comprovante/[id]/carta/route.ts"
const PDF = "src/app/portal/oposicao/comprovante/[id]/pdf/route.ts"
const FICHA = "src/app/painel/filiados/[id]/page.tsx"
const LISTA_PEDIDOS = "src/app/painel/filiados/pedidos-portal/page.tsx"
const CARTAO_PEDIDOS = "src/app/painel/filiados/[id]/pedidos-portal.tsx"
const BOTOES_PEDIDO = "src/app/painel/filiados/[id]/botao-confirmar-email-pedido.tsx"
const ACOES_PEDIDO = "src/app/painel/filiados/[id]/pedidos-portal-actions.ts"
const OPOSITOR = "src/app/painel/representacao/oposicao/[id]/opositor/[opositorId]/page.tsx"
const MIGRACAO = "supabase/migrations/20261215194747_pedido_email_aguardando_oposicao.sql"

// ── O catálogo ──────────────────────────────────────────────────────────────

test.describe("item 1: a opção da entidade no catálogo da Área do associado", () => {
  test("Contribuição assistencial tem a opção booleana, que nasce ligada (o comportamento de antes)", () => {
    const opcao = definicaoDaParte("oposicao").opcoes.find((o) => o.chave === "email_sem_cadastro_direto")
    expect(opcao).toBeDefined()
    expect(opcao?.tipo).toBe("booleano")
    expect(opcao?.padrao).toBe(true)
    expect(opcao?.rotulo).toBe("E-mail do filiado sem e-mail entra direto no cadastro")
    const padrao = opcoesPadrao("oposicao")
    expect(padrao.email_sem_cadastro_direto).toBe(true)
    // A opção que já existia não mudou.
    expect(padrao.mostrar_sempre).toBe(false)
  })

  test("só o false gravado faz o e-mail aguardar; valor ausente ou de outro tipo vale o padrão", () => {
    expect(normalizarOpcoes("oposicao", { email_sem_cadastro_direto: false }).email_sem_cadastro_direto).toBe(false)
    expect(normalizarOpcoes("oposicao", { email_sem_cadastro_direto: true }).email_sem_cadastro_direto).toBe(true)
    expect(normalizarOpcoes("oposicao", {}).email_sem_cadastro_direto).toBe(true)
    expect(normalizarOpcoes("oposicao", null).email_sem_cadastro_direto).toBe(true)
    expect(normalizarOpcoes("oposicao", { email_sem_cadastro_direto: "false" }).email_sem_cadastro_direto).toBe(true)
    expect(normalizarOpcoes("oposicao", { email_sem_cadastro_direto: 0 }).email_sem_cadastro_direto).toBe(true)
  })

  test("a ajuda conta os dois lados como são: ligada, o e-mail vai para a ficha ANTES do código", () => {
    const ajuda = definicaoDaParte("oposicao").opcoes.find((o) => o.chave === "email_sem_cadastro_direto")?.ajuda ?? ""
    expect(ajuda).toContain(
      "Ligada: assim que nome e nascimento conferem, o e-mail vai para a ficha, antes de o código ser conferido; com ele a pessoa entra na Área do associado e nas votações, e os próximos códigos vão para esse e-mail."
    )
    expect(ajuda).toContain(
      "Desligada: a ficha não muda; depois do código, o e-mail vale só para a Oposição e aparece em Pedidos do portal até a equipe confirmar (ou arquivar)."
    )
    expect(ajuda).toContain("Até lá, esse e-mail não abre a Área do associado nem as votações")
    expect(ajuda).toContain("a Oposição não mostra nem altera o cadastro (nem a fonte pagadora e a matrícula)")
    expect(ajuda).toContain("Mudar a opção não mexe nos e-mails já gravados.")
    // Os textos de antes prometiam o que não acontece: a posse provada antes de
    // a ficha mudar e as votações "fechadas para essa pessoa" (o link único do
    // /votar não passa por esta opção).
    expect(ajuda).not.toContain("Ligada: depois do código")
    expect(ajuda).not.toContain("seguem fechadas para essa pessoa")
  })

  test("a decisão jurídica Filiado sem e-mail no cadastro aponta para a opção", () => {
    const decisao = DECISOES_JURIDICAS.find((d) => d.chave === "filiado_sem_email")
    expect(decisao?.ajuda).toContain("Filiados › Área do associado › Contribuição assistencial")
    expect(decisao?.ajuda).toContain("aguarda a equipe confirmar em Pedidos do portal")
    const nomeBasta = decisao?.opcoes.find((o) => o.chave === "nome_basta")
    expect(nomeBasta?.efeito).toContain("(se o e-mail aguarda a equipe, só quando ela o confirmar)")
  })
})

// ── A leitura da opção ──────────────────────────────────────────────────────

test.describe("item 1: emailSemCadastroAguarda não recai no padrão quando a leitura falha", () => {
  test("configuração não lida devolve null; sem a configuração instalada vale o padrão; lida, aguarda só desligada", () => {
    const fn = plano(trecho(ler(ACESSO_CPF), "export async function emailSemCadastroAguarda", "\n}\n"))
    expect(fn).toContain("Promise<boolean | null>")
    expect(fn).toContain("const cfg = await lerConfigPortal().catch(() => null)")
    expect(fn).toContain("if (!cfg) return null")
    // Sem a tabela (disponivel false) a opção não pode ter sido desligada: padrão.
    expect(fn).toContain("if (!cfg.disponivel) return false")
    expect(fn).toContain("if (!cfg.lida) return null")
    expect(fn).toContain("return cfg.partes.oposicao.opcoes.email_sem_cadastro_direto === false")
    // A ordem: falha → null; sem tabela → padrão; tabela com leitura falha → null; só então a opção.
    expect(posicao(fn, "if (!cfg) return null")).toBeLessThan(posicao(fn, "if (!cfg.disponivel) return false"))
    expect(posicao(fn, "if (!cfg.disponivel) return false")).toBeLessThan(posicao(fn, "if (!cfg.lida) return null"))
    expect(posicao(fn, "if (!cfg.lida) return null")).toBeLessThan(posicao(fn, "email_sem_cadastro_direto === false"))
    // configPadrao(disponivel, lida): a tabela ausente devolve (false, false).
    const partes = plano(ler("src/lib/db/portal-partes.ts"))
    expect(partes).toContain("if (esquemaAusente(error)) return configPadrao(false, false)")
  })

  test("o envio do código recusa sem a leitura, antes de conferir ou gravar qualquer coisa", () => {
    const fn = plano(trecho(ler(ACOES), "export async function enviarCodigoFiliadoSemEmail(", "\n}\n"))
    const recusa =
      'if (aguarda === null) return { erro: "Não foi possível conferir o seu cadastro agora. Tente de novo daqui a pouco." }'
    expect(fn).toContain("const aguarda = await emailSemCadastroAguarda()")
    expect(fn).toContain(recusa)
    expect(posicao(fn, "const aguarda = await emailSemCadastroAguarda()")).toBeLessThan(posicao(fn, recusa))
    expect(posicao(fn, recusa)).toBeLessThan(posicao(fn, "if (aguarda) {"))
    expect(posicao(fn, recusa)).toBeLessThan(posicao(fn, "const liberado = await liberarFiliadoSemEmail("))
    // A opção é lida ANTES do "sou humano" (uma falha não gasta a verificação
    // da pessoa); o "sou humano" segue antes de tudo o que confere ou grava.
    expect(posicao(fn, recusa)).toBeLessThan(posicao(fn, "const erroHumano = await exigirHumano(fd)"))
    expect(posicao(fn, "const erroHumano = await exigirHumano(fd)")).toBeLessThan(posicao(fn, "if (aguarda) {"))
    expect(posicao(fn, "const erroHumano = await exigirHumano(fd)")).toBeLessThan(
      posicao(fn, "const regra = await regraFiliadoSemEmail(")
    )
    expect(posicao(fn, "const erroHumano = await exigirHumano(fd)")).toBeLessThan(
      posicao(fn, "const liberado = await liberarFiliadoSemEmail(")
    )
    // A decisão é lida de novo no servidor: nada do formulário diz se aguarda.
    expect(fn).not.toContain('texto(fd, "aguarda")')
  })

  test("a identificação do CPF só usa a opção para o texto do formulário", () => {
    const fn = plano(trecho(ler(ACOES), "export async function identificarCpf(", "\n}\n"))
    expect(fn).toContain(
      'if (r.rota === "filiado_sem_email") return { rota: r.rota, cpf, aguarda: (await emailSemCadastroAguarda()) === true }'
    )
    const forms = plano(ler("src/app/portal/oposicao/oposicao-portal-forms.tsx"))
    expect(forms).toContain("aguarda: r.aguarda, serie: (a?.serie ?? 0) + 1")
    expect(forms).toContain("{rota.aguarda ?")
    expect(forms).toContain("Ele vale só para a Oposição até o sindicato confirmar que é seu")
  })
})

// ── O envio do código ───────────────────────────────────────────────────────

test.describe("item 1: o envio do código no caminho que aguarda a equipe", () => {
  const funcao = () => plano(trecho(ler(ACOES), "export async function enviarCodigoFiliadoSemEmail(", "\n}\n"))
  const ramo = () => trecho(funcao(), "if (aguarda) {", "const liberado = await liberarFiliadoSemEmail(")
  const pendenciaMarcada =
    'await registrarVinculoPendente({ email, tipo: "nao_filiado", cpf, nome: `${MARCA_PENDENCIA_EMAIL_AGUARDA}${conferido.ficha.id}`, })'

  test("confere nome e nascimento sem gravar (conferirFiliadoSemEmail, não liberarFiliadoSemEmail)", () => {
    const r = ramo()
    expect(r).toContain("const conferido = await conferirFiliadoSemEmail({ cpf, nome, nascimento, regra })")
    expect(r).toContain('if ("erro" in conferido) return { erro: conferido.erro }')
    expect(r).not.toContain("liberarFiliadoSemEmail")
  })

  test('registra a pendência "não filiado" marcada com a ficha conferida e manda o código com metadata não filiado', () => {
    const r = ramo()
    expect(r).toContain(pendenciaMarcada)
    expect(r).not.toContain('tipo: "filiado"')
    expect(r).toContain('metadata: { tipo: "nao_filiado" }')
    expect(r).toContain('next: "/portal/oposicao"')
    expect(r).toContain("semLink: true")
    expect(r).toContain("if (envio.erro) return { erro: envio.erro }")
    expect(r).toContain("return { ok: `Código enviado para ${mascararEmail(email)}.`, email, aguarda: true }")
    // Ordem: conferência → recusa do e-mail → pendência marcada → envio.
    expect(posicao(r, "await conferirFiliadoSemEmail({")).toBeLessThan(posicao(r, "await recusaDoEmailAguardando({"))
    expect(posicao(r, "await recusaDoEmailAguardando({")).toBeLessThan(posicao(r, pendenciaMarcada))
    expect(posicao(r, pendenciaMarcada)).toBeLessThan(posicao(r, "await enviarCodigoAcesso({"))
    // A marca só é montada depois do "sou humano" e da conferência.
    const fn = funcao()
    expect(posicao(fn, "const erroHumano = await exigirHumano(fd)")).toBeLessThan(posicao(fn, pendenciaMarcada))
  })

  test("e-mail arquivado para a ficha (ou ficha no teto) não recebe código: a recusa vem antes da pendência", () => {
    const r = ramo()
    // Antes do código ainda não há conta: só o e-mail e a ficha conferida. E só
    // o que é desta ficha (antesDoCodigo): "aguarda para outro cadastro" diria
    // a quem não é dono do e-mail que o dono é filiado.
    expect(r).toContain('const { recusaDoEmailAguardando } = await import("@/lib/db/filiacao-pedidos-portal")')
    expect(r).toContain(
      "const recusa = await recusaDoEmailAguardando({ filiacaoId: conferido.ficha.id, email, antesDoCodigo: true })"
    )
    expect(r).not.toContain("contaId")
    expect(r).toContain("if (recusa) return { erro: recusa }")
    expect(posicao(r, "if (recusa) return { erro: recusa }")).toBeLessThan(posicao(r, "await registrarVinculoPendente({"))
    expect(posicao(r, "if (recusa) return { erro: recusa }")).toBeLessThan(posicao(r, "await enviarCodigoAcesso({"))
  })

  test("ligada (padrão), o caminho de antes continua: grava na ficha e pendência de filiado", () => {
    const fn = funcao()
    const depois = fn.slice(posicao(fn, "const liberado = await liberarFiliadoSemEmail("))
    expect(depois).toContain("const liberado = await liberarFiliadoSemEmail({ cpf, nome, nascimento, email, regra })")
    expect(depois).toContain('await registrarVinculoPendente({ email, tipo: "filiado", cpf })')
    expect(depois).toContain("return { ok: `E-mail cadastrado. Código enviado para ${mascararEmail(email)}.`, email }")
    // Nada do modo que aguarda no caminho de sempre.
    expect(depois).not.toContain("MARCA_PENDENCIA_EMAIL_AGUARDA")
    expect(depois).not.toContain("recusaDoEmailAguardando")
  })

  test("conferirFiliadoSemEmail só confere; liberarFiliadoSemEmail confere por ela e grava", () => {
    const codigo = ler(ACESSO_CPF)
    const conferir = plano(trecho(codigo, "export async function conferirFiliadoSemEmail(", "\n}\n"))
    expect(conferir).toContain("Promise<{ erro: string } | { ficha: FichaConferida; soPeloNome: boolean }>")
    expect(conferir).toContain(
      "return { ficha: { id: ficha.id, semNascimento: !nascFicha, emailPessoal: ficha.email_pessoal }, soPeloNome }"
    )
    expect(conferir).not.toContain("createAdminClient")
    expect(conferir).not.toContain(".update(")
    expect(conferir).not.toContain(".insert(")
    const liberar = plano(trecho(codigo, "export async function liberarFiliadoSemEmail(", "\n}\n"))
    expect(liberar).toContain("const conferido = await conferirFiliadoSemEmail(d)")
    expect(liberar).toContain("if (soPeloNome && ficha.semNascimento) campos.nascimento_data = d.nascimento")
    // A gravação substitui o valor lido pela conferência (vazio ou fora do
    // formato, correção de 15/12/2026 vinda da main) e confere que gravou.
    expect(liberar).toContain('const emailAnterior = (ficha.emailPessoal ?? "").trim()')
    expect(liberar).toContain(
      'atualizacao = ficha.emailPessoal ? atualizacao.eq("email_pessoal", ficha.emailPessoal) : atualizacao.or("email_pessoal.is.null,email_pessoal.eq.")'
    )
    expect(liberar).toContain("if (error || !gravadas?.length) {")
    expect(liberar).toContain("const como = comoFoiConferido(soPeloNome, campos.nascimento_data ?? null)")
  })

  test("o Confirmar da equipe também substitui só o valor lido e registra o substituído no prontuário", () => {
    const fn = plano(trecho(ler(PEDIDOS), "export async function confirmarEmailDoPedido(", "\n}\n"))
    expect(fn).toContain('q = antes === null ? q.is("email_pessoal", null) : q.eq("email_pessoal", antes)')
    expect(fn).toContain('antes?.trim() ? ` (substitui "${antes.trim()}", fora do formato de e-mail)` : ""')
  })

  test('a pendência "não filiado" de CPF ativo, se consumida por outro fluxo, não vira acesso', () => {
    // O que o comentário do ramo promete (lib/auth-identidade.ts): CPF ativo com
    // e-mail que não é do cadastro é recusado, mesmo pedido como "não filiado".
    const fn = plano(trecho(ler(IDENTIDADE), "export async function vincularIdentidade(", "\n}\n"))
    expect(fn).toContain('if (tipo === "filiado") { if (!cadastro.emails.has(email)) return { ok: false, erro: ERRO_EMAIL_NAO_E_DO_CADASTRO } }')
    expect(fn).toContain("} else if (cadastro.ativo) {")
    expect(posicao(fn, "} else if (cadastro.ativo) {")).toBeLessThan(posicao(fn, 'tipo = "filiado"'))
    expect(fn.slice(posicao(fn, "} else if (cadastro.ativo) {"))).toContain("if (!cadastro.emails.has(email)) { return {")
  })
})

// ── A marca da pendência ────────────────────────────────────────────────────

test.describe("item 1: a pendência marcada do envio que aguarda", () => {
  test("a marca é uma constante de auth-identidade, seguida do id da ficha conferida", () => {
    const codigo = ler(IDENTIDADE)
    expect(codigo).toContain('export const MARCA_PENDENCIA_EMAIL_AGUARDA = "oposicao_email_aguarda:"')
    const acoes = ler(ACOES)
    expect(acoes).toContain('import { consumirVinculoPendente, MARCA_PENDENCIA_EMAIL_AGUARDA, registrarVinculoPendente } from "@/lib/auth-identidade"')
    // Montada num lugar só (o envio que aguarda) e lida só pela confirmação dele.
    expect(contar(plano(acoes), "`${MARCA_PENDENCIA_EMAIL_AGUARDA}${conferido.ficha.id}`")).toBe(1)
  })

  test("consumirVinculoPendente ignora a pendência marcada: some, mas não vira identidade", () => {
    const fn = plano(trecho(ler(IDENTIDADE), "export async function consumirVinculoPendente(", "\n}\n"))
    const ignora =
      'if (String(valida.nome ?? "").startsWith(MARCA_PENDENCIA_EMAIL_AGUARDA)) { return { identidade: await identidadeDaConta(dados.userId) } }'
    expect(fn).toContain('.select("id, tipo, cpf, nome, expira_em")')
    expect(fn).toContain(ignora)
    // A pendência é apagada antes (serve uma vez, valendo ou não)…
    expect(posicao(fn, ".delete()")).toBeLessThan(posicao(fn, ignora))
    expect(posicao(fn, "if (!valida) return")).toBeLessThan(posicao(fn, ignora))
    // …e a marca barra antes de qualquer vínculo.
    expect(posicao(fn, ignora)).toBeLessThan(posicao(fn, "await vincularIdentidade({"))
    expect(contar(fn, "vincularIdentidade(")).toBe(1)
  })

  test("só auth-identidade e as actions da Oposição conhecem a marca", () => {
    test.slow()
    const conhecem = [...arquivosDeSrc()]
      .filter(([, codigo]) => codigo.includes("MARCA_PENDENCIA_EMAIL_AGUARDA"))
      .map(([f]) => f)
      .sort()
    expect(conhecem).toEqual([ACOES, IDENTIDADE].sort())
  })

  test("vinculoPendenteDoEmail lê sem consumir, da entidade atual, só a pendência válida — com o nome (a marca)", () => {
    const fn = plano(trecho(ler(IDENTIDADE), "export async function vinculoPendenteDoEmail(", "\n}\n"))
    expect(fn).toContain('.eq("emp_proprietaria_id", await tenantAtual())')
    expect(fn).toContain("const email = emailInformado.trim().toLowerCase()")
    expect(fn).toContain('.select("tipo, cpf, nome, expira_em")')
    expect(fn).toContain("new Date(String(p.expira_em)).getTime() > agora")
    expect(fn).toContain("nome: (valida.nome as string | null) ?? null")
    expect(fn).not.toContain(".delete()")
    expect(fn).not.toContain("vincularIdentidade")
  })
})

// ── A confirmação do código ─────────────────────────────────────────────────

test.describe("item 1: confirmarCodigoFiliadoSemEmail não cria identidade nem responde sobre o nascimento sem código", () => {
  const funcao = () => plano(trecho(ler(ACOES), "export async function confirmarCodigoFiliadoSemEmail(", "\n}\n"))
  /** Tudo o que roda antes de o código ser conferido. */
  const antesDoCodigo = () => {
    const fn = funcao()
    return fn.slice(0, posicao(fn, "supabase.auth.verifyOtp("))
  }
  const RECUSAR =
    "const recusar = async (erro: string): Promise<EstadoForm> => { await supabase.auth.signOut() await descartarVinculoPendente(email) return { erro } }"
  /** Tudo o que roda depois de recusar() existir (o código já foi conferido). */
  const depoisDoRecusar = () => {
    const fn = funcao()
    return fn.slice(posicao(fn, RECUSAR) + RECUSAR.length)
  }

  test("a porta só existe com a opção desligada: lida de novo no servidor, antes da pendência e do código", () => {
    const fn = funcao()
    const porta = "if ((await emailSemCadastroAguarda()) !== true) return { erro: expirou }"
    expect(fn).toContain(porta)
    // `!== true`: a leitura que falha (null) também fecha a porta.
    expect(fn).toContain("const expirou = `O pedido do código expirou. Os códigos valem ${textoValidade()}; peça um novo.`")
    expect(posicao(fn, porta)).toBeLessThan(posicao(fn, "await vinculoPendenteDoEmail(email)"))
    expect(posicao(fn, porta)).toBeLessThan(posicao(fn, "supabase.auth.verifyOtp("))
    expect(fn).not.toContain('texto(fd, "aguarda")')
  })

  test("aceita só a pendência do envio deste fluxo (marca + ficha), conferida antes do verifyOtp", () => {
    const fn = funcao()
    expect(fn).toContain("const pendente = await vinculoPendenteDoEmail(email)")
    expect(fn).toContain(
      "const fichaDoEnvio = pendente?.nome?.startsWith(MARCA_PENDENCIA_EMAIL_AGUARDA) ? pendente.nome.slice(MARCA_PENDENCIA_EMAIL_AGUARDA.length) : null"
    )
    const guarda =
      'if (!pendente || pendente.cpf !== cpf || pendente.tipo !== "nao_filiado" || !fichaDoEnvio) return { erro: expirou }'
    expect(fn).toContain(guarda)
    expect(posicao(fn, guarda)).toBeLessThan(posicao(fn, "supabase.auth.verifyOtp("))
  })

  test("antes do código, nada confere nome nem nascimento e nada é gravado ou descartado", () => {
    const antes = antesDoCodigo()
    // O nome e o nascimento do formulário só são conferidos depois do código:
    // sem um código válido (que só sai pelo envio com o "sou humano"), nenhuma
    // resposta daqui diz se o nascimento confere.
    expect(antes).not.toContain("await conferirFiliadoSemEmail(")
    expect(antes).not.toContain("await regraFiliadoSemEmail(")
    expect(antes).not.toContain("signOut")
    expect(antes).not.toContain("await descartarVinculoPendente(")
    expect(antes).not.toContain("registrarEmailAguardando")
    // As respostas de antes do código: formato do código, dados incompletos e "expirou".
    expect(antes).toContain('if (!/^\\d{6,10}$/.test(token)) return { erro: "Código inválido." }')
    expect(antes).toContain('return { erro: "Dados incompletos. Volte e peça o código de novo." }')
    expect(contar(antes, "return { erro: expirou }")).toBe(2)
  })

  test("o código vem ANTES da conferência de nome e nascimento, que tem de achar a ficha da pendência", () => {
    const fn = funcao()
    const conferencia =
      "const conferido = await conferirFiliadoSemEmail({ cpf, nome, nascimento, regra: await regraFiliadoSemEmail(campanhaId) })"
    expect(fn).toContain(conferencia)
    expect(posicao(fn, "supabase.auth.verifyOtp(")).toBeLessThan(posicao(fn, "await conferirFiliadoSemEmail({"))
    expect(posicao(fn, "const usuario = verificado.user")).toBeLessThan(posicao(fn, "await conferirFiliadoSemEmail({"))
    expect(fn).toContain('if ("erro" in conferido) return recusar(conferido.erro)')
    expect(fn).toContain(
      'if (conferido.ficha.id !== fichaDoEnvio) return recusar("Não foi possível concluir o seu acesso. Peça o código de novo.")'
    )
    expect(posicao(fn, 'if ("erro" in conferido) return recusar(')).toBeLessThan(
      posicao(fn, "if (conferido.ficha.id !== fichaDoEnvio)")
    )
    expect(fn).not.toContain("liberarFiliadoSemEmail")
    // Código recusado: a resposta de sempre, sem sessão nova a encerrar.
    expect(fn).toContain(
      'if (error || !verificado.user) { return { erro: await diagnosticarCodigoRecusado({ erro: error, email, token, fluxo: "oposicao_filiado" }) } }'
    )
  })

  test("toda recusa depois do código passa por recusar(): sai da conta e descarta a pendência", () => {
    const fn = funcao()
    expect(fn).toContain(RECUSAR)
    expect(posicao(fn, "const usuario = verificado.user")).toBeLessThan(posicao(fn, RECUSAR))
    expect(posicao(fn, RECUSAR)).toBeLessThan(posicao(fn, "await conferirFiliadoSemEmail({"))
    // O signOut só existe dentro de recusar(); depois dela, nenhuma recusa "crua".
    expect(contar(fn, "supabase.auth.signOut()")).toBe(1)
    const depois = depoisDoRecusar()
    expect(depois).not.toContain("return { erro")
    for (const recusa of [
      "return recusar(conferido.erro)",
      'return recusar("Não foi possível concluir o seu acesso. Peça o código de novo.")',
      'return recusar("Este e-mail já é usado por outro cadastro. Use outro e-mail seu ou procure o sindicato.")',
      "return recusar(registro.recusa)",
      'return recusar("Não foi possível concluir o seu acesso. Tente de novo.")',
    ]) {
      expect(depois, recusa).toContain(recusa)
    }
  })

  test("o código conferido é o do e-mail INFORMADO, em minúsculas", () => {
    const fn = funcao()
    expect(fn).toContain('const email = texto(fd, "email").toLowerCase()')
    expect(fn).toContain('const { data: verificado, error } = await supabase.auth.verifyOtp({ email, token, type: "email" })')
    expect(fn).toContain('fluxo: "oposicao_filiado"')
  })

  test("registra o pedido do e-mail que aguarda, com a conta que provou o código, depois de tudo conferido", () => {
    const fn = funcao()
    expect(fn).toContain("const registro = await registrarEmailAguardando({")
    expect(fn).toContain("filiacaoId: conferido.ficha.id")
    expect(fn).toContain("contaId: usuario.id")
    expect(fn).toContain("soPeloNome: conferido.soPeloNome")
    expect(fn).toContain("nascimentoInformado: conferido.soPeloNome && conferido.ficha.semNascimento ? nascimento : null")
    expect(posicao(fn, "supabase.auth.verifyOtp(")).toBeLessThan(posicao(fn, "await registrarEmailAguardando({"))
    expect(posicao(fn, "if (conferido.ficha.id !== fichaDoEnvio)")).toBeLessThan(posicao(fn, "await registrarEmailAguardando({"))
    expect(posicao(fn, "const atual = await identidadeDaConta(usuario.id)")).toBeLessThan(
      posicao(fn, "await registrarEmailAguardando({")
    )
    // Recusado (Arquivar, outra ficha, e-mails demais) ou falhou: sai da conta e
    // descarta a pendência, sem sessão pela metade.
    expect(fn).toContain("if (registro.recusa) return recusar(registro.recusa)")
    expect(fn).toContain('if (registro.erro) return recusar("Não foi possível concluir o seu acesso. Tente de novo.")')
    // A pendência só é descartada (no fim) depois do pedido registrado. O outro
    // descarte "solto", antes, é o da conta que já é deste CPF como filiado.
    const ultimoDescarte = fn.lastIndexOf("await descartarVinculoPendente(email) redirect(destinoDaOposicao(voltar))")
    expect(posicao(fn, "await registrarEmailAguardando({")).toBeLessThan(ultimoDescarte)
    expect(posicao(fn, "if (registro.erro)")).toBeLessThan(ultimoDescarte)
  })

  test("NÃO consome a pendência nem vincula identidade", () => {
    const fn = funcao()
    expect(fn).not.toContain("consumirVinculoPendente")
    expect(fn).not.toContain("vincularIdentidade")
    expect(fn).not.toContain('from("auth_identidades")')
  })

  test("conta de outro CPF é recusada (saindo da conta); a autodeclaração não filiado do mesmo CPF cede", () => {
    const fn = funcao()
    expect(fn).toContain('if (atual?.tipo === "filiado" && atual.cpf === cpf) {')
    expect(fn).toContain(
      'if (atual && !(atual.tipo === "nao_filiado" && atual.cpf === cpf)) { return recusar("Este e-mail já é usado por outro cadastro. Use outro e-mail seu ou procure o sindicato.") }'
    )
    expect(fn).toContain("if (atual) await removerIdentidadeNaoFiliado(usuario.id, cpf)")
    const remover = plano(trecho(ler(IDENTIDADE), "export async function removerIdentidadeNaoFiliado(", "\n}\n"))
    expect(remover).toContain('.eq("auth_user_id", userId)')
    expect(remover).toContain('.eq("emp_proprietaria_id", await tenantAtual())')
    expect(remover).toContain('.eq("tipo", "nao_filiado")')
    expect(remover).toContain('.eq("cpf", cpf.replace(/\\D/g, ""))')
  })

  test("o formulário usa a confirmação certa e manda nome, nascimento e e-mail", () => {
    const forms = plano(ler("src/app/portal/oposicao/oposicao-portal-forms.tsx"))
    expect(forms).toContain("confirmar={pedido.aguarda ? confirmarCodigoFiliadoSemEmail : confirmarCodigoFiliado}")
    expect(forms).toContain(
      'pedido.aguarda ? { cpf, voltar: voltar ?? "", nome: pedido.nome, nascimento: pedido.nascimento, email: pedido.email } : { cpf, voltar: voltar ?? "" }'
    )
    expect(forms).toContain("aguarda: r.aguarda === true,")
  })
})

// ── As sessões ──────────────────────────────────────────────────────────────

test.describe("item 1: só a Oposição reconhece a conta sem identidade", () => {
  test("getSessaoTrabalhador, sem identidade, usa o pedido pendente e marca emailAguardando", () => {
    const fn = plano(trecho(ler(AUTH), "export const getSessaoTrabalhador = cache(", "\n)\n"))
    expect(fn).toContain("if (!identidade) {")
    expect(fn).toContain('const { emailAguardandoDaConta } = await import("@/lib/db/filiacao-pedidos-portal")')
    expect(fn).toContain("const aguardando = await emailAguardandoDaConta(user.id, user.email).catch(() => null)")
    // Falha na leitura = sem sessão, nunca "não filiado".
    expect(fn).toContain("if (!aguardando) return null")
    expect(fn).toContain('perfil: "filiado", refId: aguardando.filiacaoId, emailAguardando: true,')
    expect(fn).toContain("cpf: aguardando.cpf")
    expect(posicao(fn, "if (!identidade) {")).toBeLessThan(posicao(fn, "emailAguardandoDaConta(user.id"))
    expect(posicao(fn, "emailAguardandoDaConta(user.id")).toBeLessThan(posicao(fn, "const cpf = identidade.cpf"))
  })

  test("getSessaoPortal e getSessaoAcompanhamento continuam exigindo a identidade de filiado", () => {
    const codigo = ler(AUTH)
    const guarda = 'if (!identidade || identidade.tipo !== "filiado") return null'
    for (const inicio of ["export const getSessaoPortal = cache(", "export const getSessaoAcompanhamento = cache("]) {
      const fn = plano(trecho(codigo, inicio, "\n)\n"))
      expect(fn, inicio).toContain(guarda)
      expect(fn, inicio).not.toContain("emailAguardando")
    }
    // Em auth.ts, o pedido pendente só é lido em getSessaoTrabalhador.
    expect(codigo.split("emailAguardandoDaConta(").length - 1).toBe(1)
  })

  test("getSessaoTrabalhador e requireSessaoTrabalhador só são chamados na Oposição", () => {
    // Varre src inteiro: folga no tempo com a suíte em paralelo.
    test.slow()
    const fora = [...arquivosDeSrc()]
      .filter(
        ([f, codigo]) =>
          f !== AUTH && !f.startsWith("src/app/portal/oposicao/") && /\b(?:get|require)SessaoTrabalhador\(/.test(codigo)
      )
      .map(([f]) => f)
    expect(fora, "sessão do trabalhador fora da Oposição: ela reconhece o e-mail que aguarda a equipe").toEqual([])
  })

  test("emailAguardandoDaConta só é chamado pela sessão da Oposição e pelo aviso da entrada", () => {
    test.slow()
    const fontes = [...arquivosDeSrc()]
    const chamam = fontes
      .filter(([, codigo]) => /\bemailAguardandoDaConta\(/.test(codigo))
      .map(([f]) => f)
      .sort()
    expect(chamam).toEqual([PEDIDOS, "src/app/portal/situacao-entrada.ts", AUTH].sort())
    // Votação e portal não olham o pedido: a identidade é que abre.
    const votar = fontes.filter(([f]) => f.startsWith("src/app/votar/"))
    expect(votar.length).toBeGreaterThan(0)
    for (const [f, codigo] of votar) expect(codigo, f).not.toContain("emailAguardando")
  })

  test("o aviso da entrada do portal só explica: devolve um texto, nunca uma sessão", () => {
    const fn = plano(trecho(ler("src/app/portal/situacao-entrada.ts"), "export async function avisoDaSessaoSemPortal", "\n}\n"))
    expect(fn).toContain("Promise<string | null>")
    expect(fn).toContain("const aguardando = await emailAguardandoDaConta(user.id, user.email).catch(() => null)")
    expect(fn).toContain("O e-mail desta conta aguarda a confirmação do sindicato.")
    expect(fn).toContain('if (identidade.tipo !== "filiado") return null')
  })
})

// ── O pedido pendente da conta ──────────────────────────────────────────────

test.describe("item 1: emailAguardandoDaConta e registrarEmailAguardando", () => {
  const sessaoDaConta = () => plano(trecho(ler(PEDIDOS), "export async function emailAguardandoDaConta(", "\n}\n"))

  test("exige pedido pendente do tipo email, desta conta E deste e-mail", () => {
    const fn = sessaoDaConta()
    expect(fn).toContain('const email = (emailDaConta ?? "").trim().toLowerCase()')
    expect(fn).toContain("if (!email) return null")
    expect(fn).toContain('.eq("emp_proprietaria_id", await tenantAtual())')
    expect(fn).toContain('.eq("tipo", "email")')
    expect(fn).toContain('.eq("situacao", "pendente")')
    expect(fn).toContain('.contains("dados", { contaId, email })')
    // Lê vários (não só o mais novo): a escolha é feita depois dos filtros.
    expect(fn).toContain(".limit(10)")
    expect(fn).not.toContain(".limit(1)")
    expect(fn).toContain("if (error || !data?.length) return null")
  })

  test("só vale ficha ativa, não excluída, de CPF válido e ainda SEM e-mail que recebe", () => {
    const fn = sessaoDaConta()
    expect(fn).toContain(
      "filiacao:filiacao_id(cpf, nome_completo, filiacao_condicao, filiacao_excluida, email_pessoal, email_corporativo)"
    )
    expect(fn).toContain('if (!ficha || ficha.filiacao_condicao !== "Ativo" || ficha.filiacao_excluida === true) return []')
    // A ficha ganhou e-mail por outra via (a mesma régua do envio): a porta é a comum.
    expect(fn).toContain('const { emailsDeEnvio } = await import("@/lib/email-cadastro")')
    expect(fn).toContain(
      "if (emailsDeEnvio([ficha.email_pessoal as string | null, ficha.email_corporativo as string | null]).length > 0) return []"
    )
    expect(fn).toContain("if (cpf.length !== 11) return []")
  })

  test("mais de uma ficha para a mesma conta é ambíguo: sem sessão, em vez de escolher uma", () => {
    const fn = sessaoDaConta()
    const ambiguo = "if (new Set(validos.map((v) => v.filiacaoId)).size !== 1) return null"
    expect(fn).toContain(ambiguo)
    // O filtro vem antes da escolha: uma ficha inativa não tira a sessão da outra.
    expect(posicao(fn, "const validos = (data as Record<string, unknown>[]).flatMap(")).toBeLessThan(posicao(fn, ambiguo))
    expect(posicao(fn, ambiguo)).toBeLessThan(posicao(fn, "return validos[0]"))
  })

  test("o mesmo e-mail pendente na mesma ficha não abre outro pedido; e-mail novo abre", () => {
    const fn = plano(trecho(ler(PEDIDOS), "export async function registrarEmailAguardando(", "\n}\n"))
    // Gravado em minúsculas, como a conta o devolve (o contains acima compara o JSON).
    expect(fn).toContain("const email = p.dados.email.trim().toLowerCase()")
    expect(fn).toContain("const dados: DadosEmail = { ...p.dados, email }")
    expect(fn).toContain('.eq("filiacao_id", p.filiacaoId) .eq("tipo", "email") .eq("situacao", "pendente") .contains("dados", { email })')
    expect(fn).toContain(".update({ dados })")
    expect(fn).toContain('return registrarPedidoPortal({ filiacaoId: p.filiacaoId, tipo: "email", dados })')
  })

  test("o resumo leva a marca do só pelo nome ao prontuário (a avaliação a acha), com a concordância certa", () => {
    const resumo = plano(trecho(ler(PEDIDOS), "export function resumoDoPedido(", "\n}\n"))
    expect(resumo).toContain('if (tipo === "email") {')
    expect(resumo).toContain(
      'd.soPeloNome ? `cadastro ${MARCA_SO_PELO_NOME}, sem nascimento confiável na ficha` : "identidade conferida por nome e data de nascimento"'
    )
    expect(resumo).toContain("const nascimento = d.nascimentoInformado ? `; nascimento informado: ${formatarData(d.nascimentoInformado)}` : \"\"")
    expect(resumo).not.toContain("identidade conferido")
    // A marca literal continua a mesma ("cadastro conferido só pelo nome")…
    expect(ler(ACESSO_CPF)).toContain('export const MARCA_SO_PELO_NOME = "conferido só pelo nome"')
    // …e vai ao prontuário no registro do pedido, onde entrouSoPeloNome a procura.
    const registrar = plano(trecho(ler(PEDIDOS), "export async function registrarPedidoPortal(", "\n}\n"))
    expect(registrar).toContain("const resumo = resumoDoPedido(p.tipo, p.dados as Record<string, unknown>, p.nomeEmpresa)")
    expect(registrar).toContain('p.tipo === "email" ? `${resumo}. O código enviado a esse e-mail foi conferido;')
    const acesso = plano(trecho(ler(ACESSO_CPF), "export async function entrouSoPeloNome(", "\n}\n"))
    expect(acesso).toContain('.ilike("descricao", `%${MARCA_SO_PELO_NOME}%`)')
  })

  test("os rótulos do tipo novo nas telas da equipe", () => {
    const codigo = plano(ler(PEDIDOS))
    expect(codigo).toContain('export type TipoPedidoPortal = "desfiliacao" | "emprego" | "email"')
    expect(codigo).toContain(
      'return tipo === "desfiliacao" ? "Pedido de desfiliação" : tipo === "email" ? "E-mail a confirmar (Oposição)" : "Mudança de emprego"'
    )
    expect(codigo).toContain(
      'return tipo === "desfiliacao" ? "desfiliação" : tipo === "email" ? "e-mail a confirmar" : "mudança de emprego"'
    )
    expect(codigo).toContain('assunto: "E-mail a confirmar (Oposição)"')
  })
})

// ── Uma conta, uma ficha; o Arquivar segura ─────────────────────────────────

test.describe("item 1: recusaDoEmailAguardando", () => {
  const funcao = () => plano(trecho(ler(PEDIDOS), "export async function recusaDoEmailAguardando(", "\n}\n"))

  test("lê os pedidos de e-mail pelo e-mail, pela conta (se houver) e os pendentes da ficha; leitura falha = recusa", () => {
    const fn = funcao()
    expect(fn).toContain("Promise<string | null>")
    expect(fn).toContain("const email = p.email.trim().toLowerCase()")
    expect(fn).toContain(
      'admin.from(TABELA).select("filiacao_id, situacao, dados").eq("emp_proprietaria_id", emp).eq("tipo", "email")'
    )
    expect(fn).toContain('base().contains("dados", { email }).limit(50)')
    expect(fn).toContain(
      'p.contaId ? base().contains("dados", { contaId: p.contaId }).limit(50) : Promise.resolve({ data: [], error: null })'
    )
    expect(fn).toContain('base().eq("filiacao_id", p.filiacaoId).eq("situacao", "pendente").limit(50)')
    const falha =
      'if (porEmail.error || porConta.error || daFicha.error) { return "Não foi possível conferir o seu cadastro agora. Tente de novo daqui a pouco." }'
    expect(fn).toContain(falha)
    expect(posicao(fn, falha)).toBeLessThan(posicao(fn, "const meus = "))
    expect(fn).toContain("const meus = [...(porEmail.data ?? []), ...(porConta.data ?? [])]")
  })

  test("recusa o e-mail ou a conta que a equipe já arquivou PARA ESTA FICHA", () => {
    expect(funcao()).toContain(
      'if (meus.some((r) => String(r.filiacao_id) === p.filiacaoId && r.situacao === "arquivado")) { return "Este e-mail não foi confirmado pelo sindicato para o seu cadastro. Procure o sindicato." }'
    )
  })

  test("recusa o e-mail ou a conta que já aguarda para OUTRA ficha (uma conta, uma pessoa), mas só depois do código", () => {
    const fn = funcao()
    expect(fn).toContain("antesDoCodigo?: boolean")
    expect(fn).toContain(
      'if (!p.antesDoCodigo && meus.some((r) => String(r.filiacao_id) !== p.filiacaoId && r.situacao === "pendente")) { return "Este e-mail já aguarda a confirmação do sindicato para outro cadastro. Use outro e-mail seu ou procure o sindicato." }'
    )
    // O arquivado para esta ficha e o teto valem também antes do código: a
    // marca só desliga a recusa de outra ficha.
    expect(fn.split("p.antesDoCodigo").length - 1).toBe(1)
    // Depois do código (registrarEmailAguardando), a regra inteira, com a conta.
    const registrar = plano(trecho(ler(PEDIDOS), "export async function registrarEmailAguardando(", "\n}\n"))
    expect(registrar).toContain("recusaDoEmailAguardando({")
    expect(registrar).not.toContain("antesDoCodigo")
  })

  test("recusa a ficha que já tem 3 ou mais OUTROS e-mails aguardando", () => {
    const fn = funcao()
    expect(plano(ler(PEDIDOS))).toContain("const MAX_EMAILS_AGUARDANDO = 3")
    // O próprio e-mail não conta (reentrar com ele atualiza o pedido que já existe).
    expect(fn).toContain(".filter((e) => e && e !== email)")
    expect(fn).toContain(
      'if (outros.size >= MAX_EMAILS_AGUARDANDO) { return "O seu cadastro já tem e-mails aguardando a confirmação do sindicato. Procure o sindicato." }'
    )
    expect(fn.trim().endsWith("return null")).toBe(true)
  })

  test("registrarEmailAguardando recusa antes de gravar, já com a conta que provou o código", () => {
    const fn = plano(trecho(ler(PEDIDOS), "export async function registrarEmailAguardando(", "\n}\n"))
    expect(fn).toContain("Promise<{ erro?: string; recusa?: string; id?: string }>")
    const chamada = "const recusa = await recusaDoEmailAguardando({ filiacaoId: p.filiacaoId, email, contaId: dados.contaId })"
    expect(fn).toContain(chamada)
    expect(fn).toContain("if (recusa) return { recusa }")
    expect(posicao(fn, chamada)).toBeLessThan(posicao(fn, '.select("id")'))
    expect(posicao(fn, "if (recusa) return { recusa }")).toBeLessThan(posicao(fn, ".update({ dados })"))
    expect(posicao(fn, "if (recusa) return { recusa }")).toBeLessThan(posicao(fn, "return registrarPedidoPortal("))
  })

  test("só o envio que aguarda e o registro do pedido chamam a recusa", () => {
    test.slow()
    const chamam = [...arquivosDeSrc()]
      .filter(([, codigo]) => /\brecusaDoEmailAguardando\(/.test(codigo))
      .map(([f]) => f)
      .sort()
    expect(chamam).toEqual([ACOES, PEDIDOS].sort())
    expect(contar(ler(ACOES), "recusaDoEmailAguardando(")).toBe(1)
    // A de actions é a do envio (antes da pendência e do código: o teste do envio).
    const envio = plano(trecho(ler(ACOES), "export async function enviarCodigoFiliadoSemEmail(", "\n}\n"))
    expect(envio).toContain("await recusaDoEmailAguardando({")
  })
})

// ── A confirmação pela equipe ───────────────────────────────────────────────

test.describe("item 1: confirmarEmailDoPedido", () => {
  const funcao = () => plano(trecho(ler(PEDIDOS), "export async function confirmarEmailDoPedido(", "\n}\n"))
  const FECHA_PRIMEIRO =
    'if (!(await fechar(id, "aplicado", `E-mail ${email} confirmado e gravado na ficha.`, usuarioId))) { return { erro: "Este pedido já foi tratado." } }'

  test("só pedido de e-mail pendente, com e-mail", () => {
    const fn = funcao()
    expect(fn).toContain("Promise<{ erro?: string; aviso?: string }>")
    expect(fn).toContain('if (!pedido || pedido.tipo !== "email") return { erro: "Pedido não encontrado." }')
    expect(fn).toContain('if (pedido.situacao !== "pendente") return { erro: "Este pedido já foi tratado." }')
    expect(fn).toContain('if (!email) return { erro: "O pedido não tem e-mail. Arquive-o." }')
  })

  test("recusa ficha que já tem e-mail que recebe, antes de fechar o pedido", () => {
    const fn = funcao()
    expect(fn).toContain('.select("cpf, email_pessoal, email_corporativo, nascimento_data")')
    expect(fn).toContain("const atuais = emailsDeEnvio([f.email_pessoal as string | null, f.email_corporativo as string | null])")
    expect(fn).toContain("if (atuais.length > 0) {")
    expect(fn).toContain("Para trocar, edite a ficha; depois arquive este pedido.")
    expect(posicao(fn, "if (atuais.length > 0) {")).toBeLessThan(posicao(fn, FECHA_PRIMEIRO))
    expect(posicao(fn, "if (atuais.length > 0) {")).toBeLessThan(posicao(fn, 'admin.from("filiacoes").update(campos)'))
  })

  test("recusa a conta que já é identidade de OUTRO CPF, antes de fechar o pedido e de mexer na ficha", () => {
    const fn = funcao()
    expect(fn).toContain('const cpfFicha = String(f.cpf ?? "").replace(/\\D/g, "")')
    const guarda =
      'if (d.contaId) { const { identidadeDaConta } = await import("@/lib/auth-identidade") const atual = await identidadeDaConta(d.contaId) if (atual && !(atual.tipo === "filiado" && atual.cpf === cpfFicha)) { return {'
    expect(fn).toContain(guarda)
    expect(fn).toContain(
      "erro: `O e-mail ${email} já dá acesso a outro cadastro. Arquive este pedido; se o e-mail for mesmo desta pessoa, resolva antes o acesso do outro cadastro.`,"
    )
    expect(posicao(fn, "await identidadeDaConta(d.contaId)")).toBeLessThan(posicao(fn, FECHA_PRIMEIRO))
    expect(posicao(fn, "await identidadeDaConta(d.contaId)")).toBeLessThan(posicao(fn, 'admin.from("filiacoes").update(campos)'))
  })

  test("fecha o pedido PRIMEIRO, só se ainda pendente: um Arquivar no mesmo instante ganha e nada é gravado", () => {
    const fn = funcao()
    expect(fn).toContain(FECHA_PRIMEIRO)
    // fechar() é condicionado a pendente e diz se mudou.
    const fechar = plano(trecho(ler(PEDIDOS), "async function fechar(", "\n}\n"))
    expect(fechar).toContain("Promise<boolean>")
    expect(fechar).toContain('.eq("situacao", "pendente")')
    expect(fechar).toContain('.select("id")')
    expect(fechar).toContain("return Boolean(data?.length)")
    // Ordem: fechar → gravar a ficha → arquivar os outros → vincular a conta.
    expect(posicao(fn, FECHA_PRIMEIRO)).toBeLessThan(posicao(fn, 'admin.from("filiacoes").update(campos)'))
    expect(posicao(fn, 'await q.select("id")')).toBeLessThan(posicao(fn, 'await fechar(String(o.id), "arquivado"'))
    expect(posicao(fn, 'await fechar(String(o.id), "arquivado"')).toBeLessThan(posicao(fn, "await vincularIdentidade({"))
  })

  test("grava o e-mail pessoal (e o nascimento só se a ficha não tem) com guarda; se falhar, reabre o pedido", () => {
    const fn = funcao()
    expect(fn).toContain("const campos: Record<string, string> = { email_pessoal: email }")
    expect(fn).toContain("const nascimento = d.nascimentoInformado && !f.nascimento_data ? d.nascimentoInformado : null")
    expect(fn).toContain("if (nascimento) campos.nascimento_data = nascimento")
    expect(fn).toContain('q = antes === null ? q.is("email_pessoal", null) : q.eq("email_pessoal", antes)')
    expect(fn).toContain('const { data: mudou, error } = await q.select("id")')
    const desfaz =
      'if (error || !mudou?.length) { await reabrir(id) return { erro: error ? mensagemErro(error) : "A ficha mudou enquanto isso. Recarregue a página." } }'
    expect(fn).toContain(desfaz)
    expect(posicao(fn, desfaz)).toBeLessThan(posicao(fn, 'await fechar(String(o.id), "arquivado"'))
    expect(posicao(fn, desfaz)).toBeLessThan(posicao(fn, "await vincularIdentidade({"))
    // reabrir() volta o pedido a pendente, na entidade atual.
    const reabrir = plano(trecho(ler(PEDIDOS), "async function reabrir(", "\n}\n"))
    expect(reabrir).toContain('.update({ situacao: "pendente", resolucao: null, resolvido_em: null, resolvido_por: null })')
    expect(reabrir).toContain('.eq("id", id)')
    expect(reabrir).toContain('.eq("emp_proprietaria_id", await tenantAtual())')
  })

  test("arquiva os outros e-mails pendentes da ficha", () => {
    const fn = funcao()
    expect(fn).toContain('.eq("filiacao_id", pedido.filiacaoId) .eq("tipo", "email") .eq("situacao", "pendente")')
    expect(fn).toContain(
      'await fechar(String(o.id), "arquivado", `Outro e-mail (${email}) foi confirmado para esta ficha.`, usuarioId)'
    )
    expect(posicao(fn, 'await fechar(id, "aplicado"')).toBeLessThan(posicao(fn, 'await fechar(String(o.id), "arquivado"'))
  })

  test("vincula a conta que provou o código, confere o retorno e devolve aviso quando o vínculo falha", () => {
    const fn = funcao()
    expect(fn).toContain("if (d.contaId && cpfFicha) {")
    expect(fn).toContain(
      'const r = await vincularIdentidade({ userId: d.contaId, emailVerificado: email, tipo: "filiado", cpf: cpfFicha, por: "codigo", }).catch((e: unknown) => ({ ok: false as const, erro: mensagemErro(e) }))'
    )
    expect(fn).toContain("if (!r.ok) {")
    expect(fn).toContain(
      "aviso = `A conta que conferiu o código não pôde ser ligada à ficha (${r.erro}). A pessoa entra de novo pela Área do associado ou pela Oposição, com o código que vai para esse e-mail.`"
    )
    // O aviso vai ao prontuário e volta para a tela.
    expect(fn).toContain('A partir de agora ele recebe os códigos de acesso à Área do associado e às votações.${aviso ? ` ${aviso}` : ""}`')
    expect(fn.trim().endsWith("return aviso ? { aviso } : {}")).toBe(true)
    expect(fn).toContain("invalidarCachesDaFiliacao()")
    expect(fn).toContain('tipo: "Atualização cadastral"')
  })

  test("a action exige Gestão da filiação e volta com erro, aviso ou email", () => {
    const fn = plano(trecho(ler(ACOES_PEDIDO), "export async function confirmarEmailPedidoAction(", "\n}\n"))
    expect(fn).toContain('const sessao = await requirePermissao("filiacao_gestao")')
    expect(fn).toContain("if (!UUID.test(id) || !UUID.test(filiadoId))")
    expect(fn).toContain("const { erro, aviso } = await confirmarEmailDoPedido(id, sessao.usuario.id as string)")
    expect(fn).toContain('erro ? `erro:${encodeURIComponent(erro)}` : aviso ? `aviso:${encodeURIComponent(aviso)}` : "email"')
  })

  test("arquivar o pedido de e-mail fica no prontuário dizendo o que acontece (e que segura)", () => {
    const fn = plano(trecho(ler(PEDIDOS), "export async function concluirPedido(", "\n}\n"))
    expect(fn).toContain('pedido.tipo === "email"')
    expect(fn).toContain(
      '"arquivado: não vai para a ficha, deixa de valer na Oposição e não pode ser usado de novo para esta ficha pela entrada da Oposição"'
    )
    const fecha = 'if (!(await fechar(id, situacao, resolucao, usuarioId))) return { erro: "Este pedido já foi tratado." }'
    expect(fn).toContain(fecha)
    expect(posicao(fn, fecha)).toBeLessThan(posicao(fn, "await anotarNoProntuario({"))
  })
})

// ── O painel ────────────────────────────────────────────────────────────────

test.describe("item 1: Pedidos do portal mostram e confirmam o e-mail", () => {
  test("o cartão usa o rótulo do tipo, o Confirmar com nascimento e outros e-mails, e o Arquivar com caixa própria", () => {
    const cartao = plano(ler(CARTAO_PEDIDOS))
    expect(cartao).toContain("<strong>{rotuloTipoPedido(p.tipo)}</strong>")
    expect(cartao).not.toContain('"Pedido de desfiliação" : "Mudança de emprego"')
    expect(cartao).toContain('import { BotaoArquivarEmailPedido, BotaoConfirmarEmailPedido } from "./botao-confirmar-email-pedido"')
    expect(cartao).toContain('p.tipo === "email" ? ( <form action={confirmarEmailPedidoAction}>')
    expect(cartao).toContain(
      '<BotaoConfirmarEmailPedido email={String((p.dados as Partial<DadosEmail>).email ?? "")} nascimento={ (p.dados as Partial<DadosEmail>).nascimentoInformado ? formatarData((p.dados as Partial<DadosEmail>).nascimentoInformado ?? null) : null } outros={outrosEmails} size="sm" >'
    )
    // Os outros e-mails pendentes da MESMA ficha (a confirmação os arquiva).
    expect(cartao).toContain(
      'p.tipo === "email" ? pendentes.filter((o) => o.id !== p.id && o.tipo === "email" && o.filiacaoId === p.filiacaoId).length : 0'
    )
    // O Arquivar do e-mail vai no formulário de concluir, com a caixa de advertência.
    const arquivar =
      '<BotaoArquivarEmailPedido email={String((p.dados as Partial<DadosEmail>).email ?? "")} name="situacao" value="arquivado" size="sm" variant="ghost" > Arquivar (não confirmar) </BotaoArquivarEmailPedido>'
    expect(cartao).toContain(arquivar)
    expect(posicao(cartao, "<form action={concluirPedidoAction}")).toBeLessThan(posicao(cartao, arquivar))
    expect(cartao).toContain("Confira com a pessoa (telefone, atendimento presencial) antes de confirmar.")
  })

  test('o cartão diz "pelo nome" quando a pessoa entrou só pelo nome', () => {
    const cartao = plano(ler(CARTAO_PEDIDOS))
    expect(cartao).toContain(
      '{(p.dados as Partial<DadosEmail>).soPeloNome ? "pelo nome (a ficha não tinha nascimento confiável)" : "por nome e data de nascimento"}'
    )
    expect(cartao).not.toContain("a identidade só foi conferida por nome e data de nascimento")
  })

  test("a caixa do Confirmar diz o que muda: o e-mail, o nascimento informado e os outros e-mails arquivados", () => {
    const codigo = ler(BOTOES_PEDIDO)
    expect(codigo.startsWith('"use client"')).toBe(true)
    const botao = plano(trecho(codigo, "export function BotaoConfirmarEmailPedido(", "\n}\n"))
    expect(plano(codigo)).toContain('import { confirmarEnvio } from "@/components/ui/confirmacao"')
    expect(botao).toContain("nascimento?: string | null")
    expect(botao).toContain("outros?: number")
    expect(botao).toContain(
      '`${email || "O e-mail"} vai para a ficha como e-mail pessoal. A partir daí, ele recebe os códigos de acesso à Área do associado e às votações, e a conta que conferiu o código passa a entrar como este filiado.`'
    )
    expect(botao).toContain(
      "nascimento ? `O nascimento informado pela pessoa (${nascimento}) também vai para a ficha, se ela continuar sem nascimento: confira esse dado também.` : null"
    )
    expect(botao).toContain('`${outros === 1 ? "O outro e-mail que aguarda" : `Os ${outros} outros e-mails que aguardam`} para esta ficha')
    expect(botao).toContain('"Confirme só depois de conferir com a pessoa que o e-mail é dela."')
    expect(botao).toContain('].filter(Boolean)')
    expect(botao).toContain('type="submit"')
    expect(botao).toContain("onClick={(e) => confirmarEnvio(e, {")
    expect(botao).toContain('titulo: "Confirmar o e-mail na ficha?"')
    expect(botao).toContain('descricao: partes.join(" ")')
    expect(botao).toContain('confirmar: "Confirmar o e-mail"')
  })

  test("a caixa do Arquivar diz que a pessoa perde o acesso e que o e-mail não volta para esta ficha", () => {
    const botao = plano(trecho(ler(BOTOES_PEDIDO), "export function BotaoArquivarEmailPedido(", "\n}\n"))
    expect(botao).toContain('type="submit"')
    expect(botao).toContain("onClick={(e) => confirmarEnvio(e, {")
    expect(botao).toContain('titulo: "Arquivar sem confirmar o e-mail?"')
    expect(botao).toContain(
      '`${email || "O e-mail"} não vai para a ficha. Quem entrou na Oposição por ele perde o acesso na hora (a oposição já registrada continua), e esse e-mail não pode ser usado de novo para esta ficha pela entrada da Oposição.'
    )
    expect(botao).toContain('confirmar: "Arquivar"')
  })

  test("as mensagens de resultado (email e aviso:) existem na ficha e na lista", () => {
    // Os prefixos que as páginas cortam: "erro:" (5) e "aviso:" (6).
    expect("erro:".length).toBe(5)
    expect("aviso:".length).toBe(6)
    const casos: [string, string][] = [
      [FICHA, "pedidoPortal"],
      [LISTA_PEDIDOS, "pedido"],
    ]
    for (const [arquivo, v] of casos) {
      const pagina = plano(ler(arquivo))
      // O aviso (e-mail gravado, conta não ligada) aparece como advertência.
      expect(pagina, arquivo).toContain(
        `${v}.startsWith("erro:") ? "destructive" : ${v}.startsWith("aviso:") ? "warning" : undefined`
      )
      const erro = `{${v}.startsWith("erro:") ? decodeURIComponent(${v}.slice(5))`
      const aviso = `: ${v}.startsWith("aviso:") ? \`E-mail confirmado e gravado na ficha. \${decodeURIComponent(${v}.slice(6))}\``
      expect(pagina, arquivo).toContain(erro)
      expect(pagina, arquivo).toContain(aviso)
      expect(posicao(pagina, erro)).toBeLessThan(posicao(pagina, aviso))
      expect(pagina, arquivo).toContain(
        `${v} === "email" ? "E-mail confirmado e gravado na ficha. O nascimento informado e os outros e-mails arquivados, quando houve, ficaram no prontuário."`
      )
    }
    const lista = plano(ler(LISTA_PEDIDOS))
    expect(lista).toContain("— {rotuloTipoPedidoCurto(p.tipo)},")
    expect(lista).not.toContain('p.tipo === "desfiliacao" ? "desfiliação" : "mudança de emprego"')
  })

  test("os textos de Pedidos do portal incluem o e-mail informado na Oposição (lista, caixa de entrada e cartão)", () => {
    const lista = plano(ler(LISTA_PEDIDOS))
    expect(lista).toContain(
      "Desfiliações e mudanças de emprego que os filiados pediram pelo portal, e e-mails informados na Oposição por filiados sem e-mail no cadastro."
    )
    expect(lista).toContain("confirme o e-mail depois de conferir com a pessoa")
    const pendencias = plano(ler("src/lib/db/pendencias.ts"))
    expect(pendencias).toContain(
      'descricao: "Desfiliações e mudanças de emprego pedidas pelos filiados no portal, e e-mails informados na Oposição"'
    )
    const cartao = plano(ler(CARTAO_PEDIDOS))
    expect(cartao).toContain("O que o filiado pediu pelo portal e só a equipe faz, e o e-mail informado na Oposição que aguarda a confirmação.")
  })
})

// ── O passo Seus dados ──────────────────────────────────────────────────────

test.describe("item 1: com o e-mail aguardando, o cadastro não aparece nem é exigido", () => {
  test("confirmarDados e confirmarOposicao pulam erroDosDados, mas seguem exigindo os passos", () => {
    const codigo = ler(ACOES)
    const dados = plano(trecho(codigo, "export async function confirmarDados(", "\n}\n"))
    expect(dados).toContain("const erro = sessao.emailAguardando ? null : await erroDosDados(sessao.cpf)")
    expect(dados).toContain("await gravarDadosConferidos(campanhaId, sessao.cpf)")
    const oposicao = plano(trecho(codigo, "export async function confirmarOposicao(", "\n}\n"))
    expect(oposicao).toContain("const erroDados = sessao.emailAguardando ? null : await erroDosDados(sessao.cpf)")
    // A ciência e o passo dos dados continuam conferidos no servidor.
    expect(oposicao).toContain("if (!(await dadosConferidos(campanhaId, sessao.cpf))) {")
    expect(oposicao).toContain("if (!cienciaEm) {")
  })

  test("a página da campanha usa PassoDadosAguardando, sem ler as pendências do cadastro nem prometer conferência", () => {
    const pagina = plano(ler(CAMPANHA))
    // O ramo do e-mail aguardando vem antes do filiado comum e não lê as pendências.
    const ramo = trecho(pagina, "else if (ehFiliado && sessao.emailAguardando) {", "} else if (ehFiliado) {")
    expect(ramo).toContain('if (!(await dadosConferidos(id, sessao.cpf))) passo = "dados"')
    expect(ramo).not.toContain("pendenciasDaOposicao")
    expect(pagina).toContain(
      '{passo === "dados" && sessao.emailAguardando && ( <PassoDadosAguardando campanhaId={id} entidade={entidade}'
    )
    expect(pagina).toContain('{passo === "dados" && !sessao.emailAguardando && ( <PassoDados')
    const passo = plano(trecho(ler(CAMPANHA), "function PassoDadosAguardando(", "\n}\n"))
    expect(passo).toContain('<ConfirmarDadosForm campanhaId={campanhaId} liberado rotulo="Continuar" />')
    expect(passo).not.toContain("CadastroForm")
    expect(passo).not.toMatch(/\bpend\b/)
    expect(passo).not.toContain("pendenciasDaOposicao")
    expect(passo).toContain("o seu cadastro não aparece nem é alterado por aqui")
    expect(passo).toContain("Para mudar os seus dados no cadastro, procure {entidade}.")
    // A confirmação da equipe só grava o e-mail: o passo não promete que ela confere os dados.
    expect(passo).not.toContain("confere")
  })

  test("sem fonte e matrícula da ficha: vinculosAtivos só para o filiado comum; a sessão que aguarda escolhe como o não filiado", () => {
    const pagina = plano(ler(CAMPANHA))
    expect(contar(pagina, "vinculosAtivos(")).toBe(1)
    const guarda = 'if (ehFiliado && !sessao.emailAguardando && prazo === "aberto" && passo === "fluxo") {'
    expect(pagina).toContain(guarda)
    expect(posicao(pagina, guarda)).toBeLessThan(posicao(pagina, "vinculos = await vinculosAtivos(sessao.cpf)"))
    expect(pagina).toContain(
      'const fontesGerais = passo === "fluxo" && (!ehFiliado || sessao.emailAguardando) && prazo === "aberto" && campanha.fontes.length === 0 ? await opcoesFontes()'
    )
    // Na confirmação, as fontes aceitas seguem a mesma regra (a lista da tela).
    const oposicao = plano(trecho(ler(ACOES), "export async function confirmarOposicao(", "\n}\n"))
    expect(oposicao).toContain(
      'const permitidas = sessao.perfil === "filiado" && !sessao.emailAguardando ? (await vinculosAtivos(sessao.cpf)).map((v) => v.fonteId) : (await opcoesFontes()).map((f) => f.id)'
    )
    expect(contar(oposicao, "vinculosAtivos(")).toBe(1)
  })

  test("registro de outro acesso ao mesmo CPF: a campanha mostra um aviso neutro e não abre os passos", () => {
    const pagina = plano(ler(CAMPANHA))
    // Só a sessão que aguarda, sem registro próprio, olha o CPF inteiro — e só
    // para saber SE há registro (um booleano), nada do registro em si. Conta
    // qualquer situação, inclusive "não quero me opor" de outro acesso (que o
    // registro por aqui sobrescreveria — revisão 2 de 15/12).
    expect(pagina).toContain(
      "const deOutroAcesso = sessao.emailAguardando && !minha ? await minhaOposicao(id, sessao.cpf).then((o) => Boolean(o)) : false"
    )
    expect(pagina).not.toContain('Boolean(o && o.situacao !== "desistente")')
    expect(pagina).toContain('if (prazo === "aberto" && !deOutroAcesso) {')
    const aviso = trecho(pagina, ") : deOutroAcesso ? (", ") : (")
    expect(aviso).toContain('<Alert variant="info" role="note">')
    expect(aviso).toContain(
      "Este CPF já tem um registro nesta campanha, feito por outro acesso. Enquanto o seu e-mail aguarda a confirmação de {entidade}, ele não aparece por aqui. Procure {entidade}: com o seu e-mail confirmado, o registro deste CPF aparece por aqui."
    )
    expect(aviso).not.toContain("minha")
    expect(aviso).not.toContain("protocolo")
    expect(aviso).not.toContain("situacao")
  })

  test("o botão de dados ganhou o rótulo, sem mudar o de sempre", () => {
    const orientacoes = plano(ler("src/app/portal/oposicao/orientacoes.tsx"))
    expect(orientacoes).toContain('rotulo = "Meus dados estão corretos — continuar",')
    expect(orientacoes).toContain("{rotulo}")
  })

  test("a lista de campanhas avisa que o e-mail vale só para a Oposição", () => {
    const lista = plano(ler(HUB))
    expect(lista).toContain("{sessao.emailAguardando && (")
    expect(lista).toContain("O e-mail que você informou aguarda a confirmação do sindicato.")
  })
})

// ── O recorte da sessão que aguarda ─────────────────────────────────────────

test.describe("item 1: a sessão que aguarda só alcança o que o próprio e-mail registrou", () => {
  test("emailDoRecorte: o e-mail (em minúsculas) só da sessão que aguarda; as outras, null (o CPF inteiro)", () => {
    const fn = plano(trecho(ler(AUTH), "export function emailDoRecorte(", "\n}\n"))
    expect(fn).toContain('sessao: Pick<SessaoTrabalhador, "email" | "emailAguardando">): string | null')
    expect(fn).toContain("return sessao.emailAguardando && sessao.email ? sessao.email.trim().toLowerCase() : null")
  })

  test("campanhasDoTrabalhador, minhaOposicao e obterComprovante filtram pelo e-mail do registro quando recebem soDoEmail", () => {
    const codigo = ler(OPOSICAO)
    const filtro = (q: string) => `if (soDoEmail) ${q} = ${q}.eq("email", soDoEmail.trim().toLowerCase())`

    const campanhas = plano(trecho(codigo, "export async function campanhasDoTrabalhador(", "\n}\n"))
    expect(campanhas).toContain("soDoEmail?: string | null ): Promise<CampanhaAberta[]>")
    expect(campanhas).toContain(filtro("consulta"))
    expect(posicao(campanhas, filtro("consulta"))).toBeLessThan(posicao(campanhas, "const { data: registros } = await consulta"))

    const minha = plano(trecho(codigo, "export async function minhaOposicao(", "\n}\n"))
    expect(minha).toContain("soDoEmail?: string | null ): Promise<MinhaOposicao | null>")
    expect(minha).toContain(filtro("q"))
    expect(posicao(minha, filtro("q"))).toBeLessThan(posicao(minha, "await q.order("))

    const comprovante = plano(trecho(codigo, "export async function obterComprovante(", "\n}\n"))
    expect(comprovante).toContain("soDoEmail?: string | null ): Promise<Comprovante | null>")
    expect(comprovante).toContain(filtro("q"))
    expect(posicao(comprovante, filtro("q"))).toBeLessThan(posicao(comprovante, "return q.maybeSingle()"))
    // A oposição só é lida por ler() — as duas leituras (com e sem a coluna da validação) levam o filtro.
    expect(contar(comprovante, 'from("oposicao_opositor")')).toBe(1)
    expect(contar(comprovante, "await ler(")).toBe(2)
  })

  test("todos os chamadores do portal passam o recorte", () => {
    // Hub: a lista e a situação de cada campanha.
    const hub = plano(ler(HUB))
    expect(hub).toContain(
      "<ListaCampanhas cpf={sessao.cpf} nome={sessao.nome} perfil={sessao.perfil} soDoEmail={emailDoRecorte(sessao)} />"
    )
    expect(hub).toContain("soDoEmail = null,")
    expect(hub).toContain("const campanhas = await campanhasDoTrabalhador(cpf, soDoEmail)")
    expect(hub).toContain("minha: await minhaOposicao(c.id, cpf, soDoEmail),")
    // A outra lista é a da visualização da gestão (sem sessão de trabalhador).
    expect(contar(hub, "<ListaCampanhas")).toBe(2)
    expect(hub).toContain('<ListaCampanhas cpf={preview.filiado.cpf} nome={preview.filiado.nome_completo} perfil="filiado" preview />')

    // Campanha.
    expect(plano(ler(CAMPANHA))).toContain("const minha = await minhaOposicao(id, sessao.cpf, emailDoRecorte(sessao))")

    // Comprovante, carta e PDF.
    const comprovante = plano(ler(COMPROVANTE))
    expect(comprovante).toContain("const c = await obterComprovante(id, sessao.cpf, emailDoRecorte(sessao))")
    expect(comprovante).toContain("const vigente = await minhaOposicao(c.campanhaId, sessao.cpf, emailDoRecorte(sessao))")
    for (const rota of [CARTA, PDF]) {
      expect(plano(ler(rota)), rota).toContain("const c = await obterComprovante(id, sessao.cpf, emailDoRecorte(sessao))")
    }

    // Envio do documento: a oposição tem de ser a do recorte antes de subir o PDF.
    const enviar = plano(trecho(ler(ACOES), "export async function enviarDocumento(", "\n}\n"))
    expect(enviar).toContain('const oposicao = await minhaOposicao(texto(fd, "campanha_id"), sessao.cpf, emailDoRecorte(sessao))')
    expect(enviar).toContain("if (!oposicao || oposicao.id !== opositorId) {")
    expect(posicao(enviar, "if (!oposicao || oposicao.id !== opositorId) {")).toBeLessThan(
      posicao(enviar, "await subirDocumentoAssinado(")
    )
  })

  test("a assinatura da carta pelo Confluir confere a oposição no recorte (pedir o código e assinar)", () => {
    const codigo = plano(ler(ASSINATURA))
    const conferir = plano(trecho(ler(ASSINATURA), "async function conferirOposicao(", "\n}\n"))
    expect(conferir).toContain(
      "const c = await obterComprovante(opositorId, sessao.cpf, sessao.emailAguardando ? sessao.email : null)"
    )
    expect(conferir).toContain('if (!c) return { erro: "Oposição não encontrada." }')
    expect(contar(codigo, "await conferirOposicao(opositorId, sessao)")).toBe(2)
    for (const inicio of ["export async function solicitarCodigoCarta(", "export async function assinarCartaPeloConfluir("]) {
      expect(plano(trecho(ler(ASSINATURA), inicio, "\n}\n")), inicio).toContain("await conferirOposicao(opositorId, sessao)")
    }
  })

  test("na Oposição do portal, nenhuma leitura de oposição por CPF fica sem o recorte (fora a sonda booleana da campanha)", () => {
    test.slow()
    const chamada = /\b(?:minhaOposicao|obterComprovante|campanhasDoTrabalhador)\(/
    const achadas: string[] = []
    const semRecorte: string[] = []
    for (const [f, codigo] of arquivosDeSrc()) {
      if (!f.startsWith("src/app/portal/oposicao/")) continue
      for (const linha of codigo.split("\n")) {
        if (!chamada.test(linha)) continue
        achadas.push(f)
        if (!/emailDoRecorte\(sessao\)|\bsoDoEmail\b/.test(linha)) semRecorte.push(`${f}: ${linha.trim()}`)
      }
    }
    expect(achadas.length).toBeGreaterThanOrEqual(8)
    expect(semRecorte).toEqual([
      `${CAMPANHA}: sessao.emailAguardando && !minha ? await minhaOposicao(id, sessao.cpf).then((o) => Boolean(o)) : false`,
    ])
  })

  test("registrar: com o recorte, a linha de outro acesso ao CPF não é reaproveitada nem refeita", () => {
    const db = ler(OPOSICAO)
    expect(plano(db)).toContain(
      'export const ERRO_REGISTRO_DE_OUTRO_ACESSO = "Este CPF já tem um registro nesta campanha, feito por outro acesso. Procure o sindicato."'
    )
    const fn = plano(trecho(db, "export async function registrarOposicao(", "\n}\n"))
    expect(fn).toContain("soDoEmail?: string | null")
    expect(fn).toContain("const existente = await minhaOposicao(dados.campanhaId, dados.cpf)")
    const guarda =
      "if (existente && soDoEmail) { const doEmail = await minhaOposicao(dados.campanhaId, dados.cpf, soDoEmail) if (doEmail?.id !== existente.id) return { erro: ERRO_REGISTRO_DE_OUTRO_ACESSO } }"
    expect(fn).toContain(guarda)
    // Antes de qualquer gravação e antes da recusa pela situação: a resposta
    // não conta se o titular se opôs ou disse "não quero me opor" (rodada 3).
    expect(posicao(fn, guarda)).toBeLessThan(posicao(fn, '.from("oposicao_opositor") .update('))
    expect(posicao(fn, guarda)).toBeLessThan(posicao(fn, '"Você já registrou uma oposição nesta campanha."'))
    const confirmar = plano(trecho(ler(ACOES), "export async function confirmarOposicao(", "\n}\n"))
    expect(confirmar).toContain("exigeDoc, emailDoRecorte(sessao) )")
  })

  test("na corrida, com o recorte, 'já registrou' só quando a linha que ganhou é deste e-mail", () => {
    const registrar = plano(trecho(ler(OPOSICAO), "export async function registrarOposicao(", "\n}\n"))
    expect(registrar).toContain(
      'const jaRegistrada = async (): Promise<{ erro: string }> => { if (!soDoEmail) return { erro: "Você já registrou uma oposição nesta campanha." } const doEmail = await minhaOposicao(dados.campanhaId, dados.cpf, soDoEmail) return doEmail && doEmail.situacao !== "desistente" ? { erro: "Você já registrou uma oposição nesta campanha." } : { erro: ERRO_REGISTRO_DE_OUTRO_ACESSO } }'
    )
    // Os três ramos de corrida (unique no update, update vazio, unique no insert).
    expect(registrar.split("return await jaRegistrada()").length - 1).toBe(3)
    expect(registrar).not.toContain('if (duplicado(error)) return { erro: "Você já registrou')
  })

  test("sem 'não quero me opor' para quem tem o e-mail aguardando: a tela, a action e o banco recusam", () => {
    const db = ler(OPOSICAO)
    expect(plano(db)).toContain(
      "export const ERRO_DESISTENCIA_AGUARDANDO = 'Enquanto o seu e-mail aguarda a confirmação do sindicato, não dá para registrar \"Não quero me opor\". Se não quiser se opor, não precisa registrar nada.'"
    )
    // O banco: recusa logo de saída, antes de ler a campanha ou gravar.
    const desistencia = plano(trecho(db, "export async function registrarDesistencia(", "\n}\n"))
    const recusa = "if (soDoEmail) return { erro: ERRO_DESISTENCIA_AGUARDANDO }"
    expect(desistencia).toContain(recusa)
    expect(posicao(desistencia, recusa)).toBeLessThan(posicao(desistencia, "const empId = await tenantAtual()"))
    expect(posicao(desistencia, recusa)).toBeLessThan(posicao(desistencia, '.from("oposicao_opositor") .insert('))
    // Fora isso, a desistência é a de sempre (nenhum recorte nem marca na trilha).
    expect(desistencia.split("soDoEmail").length - 1).toBe(2) // o parâmetro e a recusa
    expect(desistencia).toContain('await registrarEvento(String(data.id), "desistiu", null, ip, userAgent)')
    // A action: recusa antes de tudo, e ainda passa o recorte ao banco.
    const desistir = plano(trecho(ler(ACOES), "export async function desistir(", "\n}\n"))
    const recusaAction = "if (sessao.emailAguardando) return { erro: ERRO_DESISTENCIA_AGUARDANDO }"
    expect(desistir).toContain(recusaAction)
    expect(posicao(desistir, recusaAction)).toBeLessThan(posicao(desistir, "const r = await campanhaNoPrazo(campanhaId)"))
    expect(desistir).toContain("ip, ua, emailDoRecorte(sessao) )")
    // A tela: o botão some na sessão que aguarda.
    const fluxo = plano(ler("src/app/portal/oposicao/[id]/oposicao-flow.tsx"))
    expect(fluxo).toContain("podeDesistir = true,")
    expect(fluxo).toContain("{podeDesistir && ( <form action={desistirAction} {...envio}>")
    expect(plano(ler(CAMPANHA))).toContain("podeDesistir={!sessao.emailAguardando}")
  })

  test("o primeiro play do vídeo é do acesso quando o e-mail aguarda; a marca de sempre não muda", () => {
    const ciencia = plano(trecho(ler(CIENCIA), "export function marcaDaPessoa(", "\n}\n"))
    expect(ciencia).toContain("soDoEmail?: string | null")
    expect(ciencia).toContain('const base = `${campanhaId}|${cpf.replace(/\\D/g, "")}`')
    expect(ciencia).toContain("return sha256(soDoEmail ? `${base}|${soDoEmail.trim().toLowerCase()}` : base).slice(0, 24)")
    const video = plano(ler("src/lib/db/oposicao-video.ts"))
    expect(video).toContain("if (await inicioDoVideo(campanhaId, cpf, soDoEmail)) return")
    expect(video).toContain("`pessoa:${marcaDaPessoa(campanhaId, cpf, soDoEmail)} perfil:${perfil}`")
    expect(video).toContain('.like("detalhe", `pessoa:${marcaDaPessoa(campanhaId, cpf, soDoEmail)} %`)')
    expect(video).toContain("const inicio = await inicioDoVideo(campanhaId, cpf, soDoEmail)")
    const acoes = plano(ler(ACOES))
    expect(acoes).toContain("await registrarInicioDoVideo(campanhaId, sessao.cpf, sessao.perfil, ip, ua, emailDoRecorte(sessao))")
    expect(acoes).toContain(
      "const desdeOPlay = temVideo ? await segundosDesdeOInicioDoVideo(campanhaId, sessao.cpf, emailDoRecorte(sessao)) : null"
    )
    // A ciência e os dados (cookies do navegador) e o funil seguem com a marca de sempre.
    for (const t of [
      "await gravarCiencia(campanhaId, sessao.cpf, orientacoes.hash)",
      "await gravarDadosConferidos(campanhaId, sessao.cpf)",
      "`pessoa:${marcaDaPessoa(campanhaId, sessao.cpf)} perfil:filiado`",
    ]) {
      expect(acoes).toContain(t)
    }
  })
})

// ── As instruções da campanha ───────────────────────────────────────────────

test.describe("item 1: as instruções da campanha (texto e hash da ciência)", () => {
  const FRASE_DADOS =
    "Antes de se opor, confira os seus dados no cadastro do sindicato. E-mail, telefone e endereço são obrigatórios; no endereço, comece pelo CEP, que preenche o resto."
  const FRASE_AGUARDANDO =
    "O e-mail que você informou aguarda a confirmação do sindicato. Até lá, o seu cadastro não aparece nem é alterado por aqui; para mudar os seus dados, procure o sindicato."
  const sha256 = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")
  const AVISO = "Aviso de privacidade de teste."

  const campanhas: CampanhaParaOrientacao[] = [
    {
      prazo_inicio: "2026-12-01",
      prazo_fim: "2026-12-31",
      modo_formalizacao: "tela",
      regras: { carta_fora_prazo: "recusar", video_minimo: null, assinaturas_aceitas: null, prova_nao_filiado: "matricula" },
      videoMinimo: false,
      temVideo: false,
      temFontes: false,
      temQuestionario: false,
    },
    {
      prazo_inicio: "2027-01-10",
      prazo_fim: "2027-02-10",
      modo_formalizacao: "assinatura",
      regras: {
        carta_fora_prazo: "aceitar",
        video_minimo: "exigir",
        assinaturas_aceitas: "confluir_ou_carta",
        prova_nao_filiado: "carta_govbr",
      },
      videoMinimo: true,
      temVideo: true,
      temFontes: true,
      temQuestionario: true,
    },
    {
      prazo_inicio: null,
      prazo_fim: null,
      modo_formalizacao: "hibrido",
      regras: { carta_fora_prazo: "recusar", video_minimo: null, assinaturas_aceitas: "govbr", prova_nao_filiado: null },
      videoMinimo: false,
      temVideo: true,
      temFontes: false,
      temQuestionario: false,
    },
  ]

  test("filiado comum e não filiado: o texto (e o hash) é o de antes, com ou sem opcoes", () => {
    for (const [i, c] of campanhas.entries()) {
      for (const filiado of [true, false]) {
        const rotulo = `campanha ${i}, ${filiado ? "filiado" : "não filiado"}`
        const antes = instrucoesDaCampanha(c, filiado)
        expect(antes.length, rotulo).toBeGreaterThan(3)
        for (const opcoes of [{}, { emailAguardando: false }, { emailAguardando: undefined }]) {
          const agora = instrucoesDaCampanha(c, filiado, opcoes)
          expect(agora, `${rotulo} ${JSON.stringify(opcoes)}`).toEqual(antes)
          expect(sha256(textoDaCiencia(agora, AVISO))).toBe(sha256(textoDaCiencia(antes, AVISO)))
        }
        if (filiado) expect(antes, rotulo).toContain(FRASE_DADOS)
        else expect(antes, rotulo).not.toContain(FRASE_DADOS)
        expect(antes, rotulo).not.toContain(FRASE_AGUARDANDO)
      }
    }
  })

  test("a marca do e-mail que aguarda não muda nada para quem não é filiado", () => {
    for (const c of campanhas) {
      expect(instrucoesDaCampanha(c, false, { emailAguardando: true })).toEqual(instrucoesDaCampanha(c, false))
    }
  })

  test("filiado com o e-mail aguardando: troca só a frase dos dados e a do 'Não quero me opor' (e o hash, por isso)", () => {
    const FRASE_DESISTIR =
      'Se preferir não se opor, use "Não quero me opor". Enquanto o prazo estiver aberto, você pode voltar e registrar a oposição.'
    const FRASE_SEM_DESISTIR =
      'Se preferir não se opor, não precisa registrar nada. Enquanto o seu e-mail aguarda a confirmação do sindicato, a opção "Não quero me opor" não aparece por aqui.'
    for (const [i, c] of campanhas.entries()) {
      const comum = instrucoesDaCampanha(c, true)
      const aguardando = instrucoesDaCampanha(c, true, { emailAguardando: true })
      expect(aguardando.length, `campanha ${i}`).toBe(comum.length)
      const diferentes = comum.map((t, j) => (t === aguardando[j] ? -1 : j)).filter((j) => j >= 0)
      const indice = comum.indexOf(FRASE_DADOS)
      expect(indice, `campanha ${i}`).toBeGreaterThanOrEqual(0)
      expect(aguardando[indice]).toBe(FRASE_AGUARDANDO)
      if (!c.temVideo) {
        // Sem vídeo não há "Não quero me opor" (15/12/2026): nenhuma das duas
        // frases entra, e só a dos dados muda.
        expect(comum, `campanha ${i}`).not.toContain(FRASE_DESISTIR)
        expect(aguardando, `campanha ${i}`).not.toContain(FRASE_SEM_DESISTIR)
        expect(diferentes, `campanha ${i}`).toEqual([indice])
      } else {
        const indiceDesistir = comum.indexOf(FRASE_DESISTIR)
        expect(indiceDesistir, `campanha ${i}`).toBe(comum.length - 1)
        expect(diferentes, `campanha ${i}`).toEqual([indice, indiceDesistir])
        expect(aguardando[indiceDesistir]).toBe(FRASE_SEM_DESISTIR)
      }
      expect(aguardando.join(" ")).not.toContain("E-mail, telefone e endereço são obrigatórios")
      expect(sha256(textoDaCiencia(aguardando, AVISO))).not.toBe(sha256(textoDaCiencia(comum, AVISO)))
    }
  })

  test("os três pontos que calculam o hash passam a mesma marca da sessão; orientacoesDaCampanha a repassa", () => {
    const ciencia = plano(trecho(ler(CIENCIA), "export function orientacoesDaCampanha(", "\n}\n"))
    expect(ciencia).toContain("opcoes?: { emailAguardando?: boolean } ): OrientacoesDaCampanha")
    expect(ciencia).toContain("const instrucoes = instrucoesDaCampanha(base, filiado, opcoes)")
    expect(ciencia).toContain("const texto = textoDaCiencia(instrucoes, aviso)")
    expect(ciencia).toContain("hash: sha256(texto)")
    // A tela que mostra o texto…
    expect(plano(ler(CAMPANHA))).toContain(
      "const orientacoes = orientacoesDaCampanha(campanha, ehFiliado, entidade, { emailAguardando: sessao.emailAguardando })"
    )
    // …e as duas actions que conferem o hash.
    const acoes = ler(ACOES)
    expect(contar(acoes, "orientacoesDaCampanha(")).toBe(2)
    const ciente = plano(trecho(acoes, "export async function registrarCiencia(", "\n}\n"))
    expect(ciente).toContain(
      'const orientacoes = orientacoesDaCampanha(r.campanha, sessao.perfil === "filiado", await nomeEntidade(), { emailAguardando: sessao.emailAguardando, })'
    )
    const confirmar = plano(trecho(acoes, "export async function confirmarOposicao(", "\n}\n"))
    expect(confirmar).toContain(
      'const orientacoes = orientacoesDaCampanha(campanha, sessao.perfil === "filiado", await nomeEntidade(), { emailAguardando: sessao.emailAguardando, })'
    )
  })
})

// ── A trilha e a avaliação ──────────────────────────────────────────────────

test.describe("item 1: o evento email_aguardando_confirmacao, o checklist do avaliador e o lote", () => {
  test("a oposição registrada com e-mail aguardando grava o evento, depois do registro", () => {
    const fn = plano(trecho(ler(ACOES), "export async function confirmarOposicao(", "\n}\n"))
    expect(fn).toContain('if (sessao.emailAguardando) { await registrarEvento( id, "email_aguardando_confirmacao",')
    expect(posicao(fn, "await registrarOposicao(")).toBeLessThan(posicao(fn, '"email_aguardando_confirmacao"'))
    expect(posicao(fn, 'if (erro || !id) return { erro: erro ?? "Falha ao registrar." }')).toBeLessThan(
      posicao(fn, '"email_aguardando_confirmacao"')
    )
  })

  test("situacaoDosEmailsInformados: o pedido mais recente de cada ficha+e-mail vale; falha de leitura lança", () => {
    const fn = plano(trecho(ler(PEDIDOS), "export async function situacaoDosEmailsInformados(", "\n}\n"))
    expect(fn).toContain('.eq("tipo", "email")')
    expect(fn).toContain('.order("created_at", { ascending: true })')
    // Em fatias de 200 fichas, todas as páginas — sem cortar em 200 (revisão 2).
    expect(fn).toContain("const linhas = await lerEmLotesPorIds<Record<string, unknown>>(")
    expect(fn).toContain('.in("filiacao_id", fatia)')
    expect(fn).toContain('.order("id") .range(de, ate)')
    expect(fn).not.toContain(".slice(0, 200)")
    expect(fn).toContain("throw new Error(`Falha ao ler os e-mails informados na Oposição: ${mensagemErro(e)}`)")
    expect(fn).toContain("mapa.set(chaveEmailInformado(String(r.filiacao_id), e), {")
    const chave = plano(trecho(ler(PEDIDOS), "export function chaveEmailInformado(", "\n}\n"))
    expect(chave).toContain("return `${filiacaoId}|${email.trim().toLowerCase()}`")
  })

  test("o checklist mostra o estado ATUAL do e-mail e só conta como problema enquanto não confirmado", () => {
    const pagina = plano(ler(OPOSITOR))
    expect(pagina).toContain('import { chaveEmailInformado, situacaoDosEmailsInformados } from "@/lib/db/filiacao-pedidos-portal"')
    expect(pagina).toContain('const emailAguardando = o.eventos.some((e) => e.evento === "email_aguardando_confirmacao")')
    expect(pagina).toContain(
      "const estadoEmail = emailAguardando && o.filiacaoId && o.email ? (( await situacaoDosEmailsInformados([{ filiacaoId: o.filiacaoId, email: o.email }]).catch((e) => {"
    )
    expect(pagina).toContain(")?.get(chaveEmailInformado(o.filiacaoId, o.email)) ?? null) : null")
    expect(pagina).toContain('const emailConfirmado = estadoEmail?.situacao === "aplicado"')
    expect(pagina).toContain("const algumProblema = soPeloNome || (emailAguardando && !emailConfirmado) ||")
    expect(pagina).toContain("{emailAguardando && ( <Requisito ok={emailConfirmado}")
    // Um rótulo por estado: confirmado, arquivado, pendente e não encontrado.
    const requisito = trecho(pagina, "{emailAguardando && ( <Requisito ok={emailConfirmado}", "/> )}")
    const estados = [
      'estadoEmail?.situacao === "aplicado" ? `E-mail informado na entrada confirmado pela equipe',
      'estadoEmail?.situacao === "arquivado" ? `E-mail informado na entrada arquivado pela equipe',
      'estadoEmail?.situacao === "pendente" ? "E-mail ainda não confirmado: filiado sem e-mail no cadastro, que entrou com um e-mail que aguarda a confirmação da equipe (Pedidos do portal, na ficha).',
      '"E-mail aguardava a confirmação da equipe ao registrar (filiado sem e-mail no cadastro); a situação de agora não foi encontrada em Pedidos do portal.',
    ]
    for (const [i, e] of estados.entries()) {
      expect(requisito).toContain(e)
      if (i > 0) expect(posicao(requisito, estados[i - 1])).toBeLessThan(posicao(requisito, e))
    }
    expect(requisito).toContain("sem confirmar: a identidade de quem registrou não foi confirmada. Confira antes de aprovar.")
  })

  test("o rótulo do só pelo nome não diz que a pessoa cadastrou o e-mail ao entrar", () => {
    const pagina = plano(ler(OPOSITOR))
    expect(pagina).toContain(
      'label="Identidade conferida só pelo nome: filiado sem e-mail e sem nascimento confiável na ficha. Confira antes de aprovar."'
    )
    expect(pagina).not.toContain("que cadastrou o e-mail ao entrar")
  })

  test("o lote não aprova oposição com o e-mail informado na entrada ainda não confirmado", () => {
    const codigo = ler(GESTAO)
    expect(plano(codigo)).toContain("emailNaoConfirmado?: Set<string>")
    // Fora do contexto da campanha: a gestão e o "Encerrar sem carta" não leem
    // isto e não caem se a leitura falhar (revisão 2).
    const contexto = plano(trecho(codigo, "async function contextoDaCampanha(", "\n}\n"))
    expect(contexto).not.toContain("emailsNaoConfirmadosDaCampanha")
    expect(contexto).not.toContain("emailNaoConfirmado")
    // Só a aprovação em lote calcula; falha = o lote não aprova, sem lançar.
    const lote = plano(trecho(codigo, "export async function avaliarEmLote(", "\n}\n"))
    const calculo =
      "if (dados.aprovar) { // Sem saber quais e-mails estão confirmados, não se aprova em lote. try { ctx.emailNaoConfirmado = await emailsNaoConfirmadosDaCampanha(dados.campanhaId) } catch (e) { return { ...vazio, erro: `Falha ao conferir os e-mails informados na entrada: ${mensagemErro(e)}` } } }"
    expect(lote).toContain(calculo)
    expect(posicao(lote, calculo)).toBeLessThan(posicao(lote, "pendenciasParaAprovar(l, ctx)"))
    expect(codigo.split("emailsNaoConfirmadosDaCampanha(").length - 1).toBe(2) // a definição e a chamada
    const leitura = plano(trecho(codigo, "async function emailsNaoConfirmadosDaCampanha(", "\n}\n"))
    expect(leitura).toContain('.eq("campanha_id", campanhaId)')
    expect(leitura).toContain('.eq("evento", "email_aguardando_confirmacao")')
    // Trilha paginada e oposições em fatias de 200 ids (sem .limit nem .slice).
    expect(leitura).toContain("const eventos = await lerEmLotes<")
    expect(leitura).toContain("const linhas = await lerEmLotesPorIds<")
    expect(leitura).toContain('.in("id", fatia)')
    expect(leitura).not.toContain(".limit(")
    expect(leitura).not.toContain(".slice(0,")
    expect(leitura).toContain('.select("id, filiacao_id, email")')
    // Pendente, arquivado ou não encontrado: tudo o que não é "aplicado" barra.
    expect(leitura).toContain('.filter((x) => estado.get(chaveEmailInformado(x.filiacaoId, x.email))?.situacao !== "aplicado")')
    const pendencias = plano(trecho(codigo, "export function pendenciasParaAprovar(", "\n}\n"))
    expect(pendencias).toContain(
      'if (ctx.emailNaoConfirmado?.has(String(o.id))) p.push("e-mail informado na entrada ainda não confirmado pela equipe")'
    )
    expect(plano(codigo)).toContain("const pendencias = dados.aprovar ? pendenciasParaAprovar(l, ctx) : []")
    // Decisão de propósito: a marca do só pelo nome continua fora do lote (fica
    // no checklist da página da oposição). Mudar isso é decisão nova.
    expect(codigo).not.toContain("identidade_so_pelo_nome")
  })
})

// ── Revisão 2 (15/12): ficha repetida, marca digitada, dica das fontes ──────

test.describe("item 1: ficha repetida do mesmo CPF, marca digitada e a dica das fontes", () => {
  test("cpfTemEmailQueRecebe olha TODAS as fichas não excluídas do CPF e devolve null na falha", () => {
    const fn = plano(trecho(ler(ACESSO_CPF), "export async function cpfTemEmailQueRecebe(", "\n}\n"))
    expect(fn).toContain("Promise<boolean | null>")
    expect(fn).toContain('.in("cpf", grafiasDoCpf(cpf))')
    expect(fn).toContain('.eq("emp_proprietaria_id", await tenantAtual())')
    expect(fn).toContain('.not("filiacao_excluida", "is", true)')
    expect(fn).toContain("if (error) return null")
    // A mesma régua do caminho do CPF (e-mail que recebe).
    expect(fn).toContain("return emailsDeEnvio(")
  })

  test("a sessão que aguarda acaba quando OUTRA ficha do CPF tem e-mail que recebe (ou sem conseguir ler)", () => {
    const fn = plano(trecho(ler(PEDIDOS), "export async function emailAguardandoDaConta(", "\n}\n"))
    const guarda = "if ((await cpfTemEmailQueRecebe(validos[0].cpf)) !== false) return null"
    expect(fn).toContain(guarda)
    expect(posicao(fn, "if (new Set(validos.map((v) => v.filiacaoId)).size !== 1) return null")).toBeLessThan(
      posicao(fn, guarda)
    )
    expect(posicao(fn, guarda)).toBeLessThan(posicao(fn, "return validos[0]"))
  })

  test("o Confirmar da equipe recusa quando outra ficha do CPF já tem e-mail, antes de fechar o pedido", () => {
    const fn = plano(trecho(ler(PEDIDOS), "export async function confirmarEmailDoPedido(", "\n}\n"))
    expect(fn).toContain("const outroEmail = await cpfTemEmailQueRecebe(cpfFicha)")
    expect(fn).toContain(
      'if (outroEmail === null) return { erro: "Não foi possível conferir os outros cadastros deste CPF. Tente de novo." }'
    )
    expect(fn).toContain(
      'return { erro: "Outro cadastro deste CPF já tem e-mail. Confira os cadastros repetidos e arquive este pedido." }'
    )
    expect(posicao(fn, "const outroEmail = await cpfTemEmailQueRecebe(cpfFicha)")).toBeLessThan(
      posicao(fn, 'await fechar(id, "aplicado"')
    )
  })

  test("o nome digitado pelo trabalhador nunca carrega a marca da pendência que aguarda", () => {
    const fn = plano(trecho(ler(ACOES), "export async function enviarCodigoTrabalhador(", "\n}\n"))
    const guarda = 'if (!nome || nome.startsWith(MARCA_PENDENCIA_EMAIL_AGUARDA)) return { erro: "Informe seu nome completo." }'
    expect(fn).toContain(guarda)
    expect(posicao(fn, guarda)).toBeLessThan(posicao(fn, "await registrarVinculoPendente({ email, tipo: \"nao_filiado\", cpf, nome })"))
    // A marca só é montada no envio do filiado sem e-mail, com o id da ficha conferida.
    const acoes = ler(ACOES)
    expect(acoes.split("`${MARCA_PENDENCIA_EMAIL_AGUARDA}${").length - 1).toBe(1)
  })

  test("a dica das fontes só diz 'do seu cadastro' quando a lista veio dos vínculos", () => {
    const fluxo = plano(ler("src/app/portal/oposicao/[id]/oposicao-flow.tsx"))
    expect(fluxo).toContain('{filiado && vinculos.length > 0 ? "São as fontes pagadoras do seu cadastro.')
    expect(fluxo).not.toContain('{filiado ? "São as fontes pagadoras do seu cadastro.')
  })
})

// ── A migração ──────────────────────────────────────────────────────────────

test.describe("item 1: a migração só alarga o tipo do pedido", () => {
  const sql = () => ler(MIGRACAO)

  test("troca a restrição do tipo para desfiliacao, emprego e email", () => {
    const s = plano(sql())
    expect(s).toContain("alter table public.filiacao_solicitacoes_portal drop constraint if exists filiacao_solicitacoes_portal_tipo_check;")
    expect(s).toContain(
      "alter table public.filiacao_solicitacoes_portal add constraint filiacao_solicitacoes_portal_tipo_check check (tipo in ('desfiliacao', 'emprego', 'email'));"
    )
    // O nome é o que o Postgres deu à restrição em linha da migração que criou a
    // tabela (<tabela>_<coluna>_check): o drop acha a de verdade.
    const criacao = plano(ler("supabase/migrations/20261201232510_pedidos_portal_codigo_email.sql"))
    expect(criacao).toContain("create table if not exists public.filiacao_solicitacoes_portal (")
    expect(criacao).toContain("tipo text not null check (tipo in ('desfiliacao', 'emprego')),")
  })

  test("só alter table e comment on: nada apaga ou muda dados", () => {
    const semComentarios = sql()
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
    const comandos = semComentarios
      .split(/;\s*(?:\n|$)/)
      .map((c) => c.trim())
      .filter(Boolean)
    expect(comandos.length).toBe(5)
    for (const c of comandos) expect(c, c.slice(0, 80)).toMatch(/^(alter table|comment on) /)
    expect(semComentarios.toLowerCase()).not.toMatch(/\b(delete|update|drop table|truncate|insert)\b/)
  })

  test("as etiquetas [lgpd:…] seguem o formato do dicionário, com categorias separadas por vírgula", () => {
    // A mesma expressão de scripts/gerar-dicionario.mjs (ETQ).
    const ETQ = /\s*\[lgpd:([^\]|]*)(?:\|titulares:([^\]]*))?\]\s*$/
    const CATEGORIAS = new Set([
      "identificacao",
      "sensivel_sindical",
      "sensivel_saude",
      "sensivel_outro",
      "financeiro",
      "trabalhista",
      "credencial",
      "nenhum",
    ])
    const dicionario = ler("scripts/gerar-dicionario.mjs")
    expect(dicionario).toContain(String.raw`const ETQ = /\s*\[lgpd:([^\]|]*)(?:\|titulares:([^\]]*))?\]\s*$/`)

    const comentarios = [...sql().matchAll(/comment on (table|column) ([\w.]+) is '((?:[^']|'')*)';/g)].map((m) => ({
      alvo: `${m[1]} ${m[2]}`,
      texto: m[3],
    }))
    expect(comentarios.map((c) => c.alvo)).toEqual([
      "table public.filiacao_solicitacoes_portal",
      "column public.filiacao_solicitacoes_portal.tipo",
      "column public.filiacao_solicitacoes_portal.dados",
    ])
    const etiquetas = comentarios.map((c) => {
      const m = c.texto.match(ETQ)
      expect(m, `sem etiqueta: ${c.alvo}`).not.toBeNull()
      const lgpd = m![1].split(",").map((s) => s.trim())
      for (const cat of lgpd) expect(CATEGORIAS.has(cat), `${c.alvo}: categoria ${cat}`).toBe(true)
      // Separadas só por vírgula, sem espaço nem ponto e vírgula.
      expect(m![1]).toMatch(/^[a-z_]+(,[a-z_]+)*$/)
      return { alvo: c.alvo, lgpd, titulares: m![2]?.trim() ?? "" }
    })
    expect(etiquetas[0]).toEqual({
      alvo: "table public.filiacao_solicitacoes_portal",
      lgpd: ["sensivel_sindical", "trabalhista", "identificacao"],
      titulares: "filiados",
    })
    expect(etiquetas[1].lgpd).toEqual(["sensivel_sindical"])
    expect(etiquetas[2].lgpd).toEqual(["sensivel_sindical", "trabalhista", "identificacao"])
    // O texto conta o tipo novo.
    expect(comentarios[1].texto).toContain("desfiliacao, emprego ou email")
  })
})
