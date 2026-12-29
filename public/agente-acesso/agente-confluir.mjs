#!/usr/bin/env node
/**
 * Agente do controle de acesso — Confluir
 *
 * Roda no computador da recepção de uma sede e liga o Confluir (na nuvem) ao
 * sistema de catracas da sede. Só faz conexões de SAÍDA: a cada poucos
 * segundos procura o Confluir, recebe comandos e devolve os resultados.
 * Não precisa de porta aberta no firewall.
 *
 * Uso (Node.js 18 ou mais novo, sem dependências):
 *   node agente-confluir.mjs parear      assistente: endereço do Confluir + código de 6 dígitos
 *   node agente-confluir.mjs verificar   roda a lista de verificação uma vez e mostra na tela
 *   node agente-confluir.mjs             fica rodando (é o que o instalador agenda com o Windows)
 *
 * Configuração em %ProgramData%\Confluir\agente.json (ou no caminho de
 * CONFLUIR_AGENTE_CONFIG). Registro em agente.log na mesma pasta.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs"
import { hostname, homedir, release, type as tipoSistema } from "node:os"
import { dirname, join } from "node:path"
import { createInterface } from "node:readline"
import { request as pedirHttp } from "node:http"
import { request as pedirHttps } from "node:https"

const VERSAO = "0.2.0"
const INTERVALO_CONTATO_MS = 5_000
const INTERVALO_VERIFICACAO_MS = 10 * 60_000
const INTERVALO_PESSOAS_MS = 60_000
const ESPERA_MAXIMA_MS = 60_000

const PASTA = process.env.CONFLUIR_AGENTE_CONFIG
  ? dirname(process.env.CONFLUIR_AGENTE_CONFIG)
  : process.platform === "win32"
    ? join(process.env.ProgramData ?? "C:\\ProgramData", "Confluir")
    : join(homedir(), ".confluir-agente")
const ARQ_CONFIG = process.env.CONFLUIR_AGENTE_CONFIG ?? join(PASTA, "agente.json")
const ARQ_LOG = join(PASTA, "agente.log")
const MAQUINA = `${hostname()} · ${tipoSistema()} ${release()}`

// ── Registro ─────────────────────────────────────────────────────────────────

function registrar(msg) {
  const linha = `${new Date().toISOString()} ${msg}`
  console.log(linha)
  try {
    mkdirSync(PASTA, { recursive: true })
    if (existsSync(ARQ_LOG) && statSync(ARQ_LOG).size > 1_000_000) renameSync(ARQ_LOG, `${ARQ_LOG}.1`)
    appendFileSync(ARQ_LOG, `${linha}\n`)
  } catch {
    // sem disco para o log: segue só no console
  }
}

// ── Configuração ─────────────────────────────────────────────────────────────

function lerConfig() {
  if (!existsSync(ARQ_CONFIG)) return null
  return JSON.parse(readFileSync(ARQ_CONFIG, "utf8"))
}

function gravarConfig(c) {
  mkdirSync(dirname(ARQ_CONFIG), { recursive: true })
  writeFileSync(ARQ_CONFIG, JSON.stringify(c, null, 2), { mode: 0o600 })
}

// ── Conversa com o Confluir ──────────────────────────────────────────────────

async function chamar(cfg, caminho, corpo, token = cfg.token) {
  const r = await fetch(new URL(caminho, cfg.endereco), {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(corpo ?? {}),
    signal: AbortSignal.timeout(15_000),
  })
  let json = {}
  try {
    json = await r.json()
  } catch {
    // resposta sem JSON (proxy, página de erro)
  }
  return { status: r.status, json }
}

// ── Conectores (sistemas de catracas) ────────────────────────────────────────
//
// Cada conector responde às quatro verificações que o Confluir mostra:
// servidor, login, permissão e teste. Devolve [{ id, ok, detalhe }].

async function esperar(ms) {
  await new Promise((r) => setTimeout(r, ms))
}

const CONECTORES = {
  /** Sem catraca: responde como se tudo existisse. `simular_falha` força uma etapa a falhar. */
  async simulado(cfg) {
    const falha = cfg.simulado?.simular_falha ?? null
    const etapas = [
      ["servidor", "servidor simulado na rede"],
      ["login", "usuário de integração simulado"],
      ["permissao", "permissão de visitantes simulada"],
      ["teste", "visitante fictício cadastrado e apagado (simulado)"],
    ]
    const r = []
    for (const [id, detalhe] of etapas) {
      await esperar(300)
      if (falha === id) {
        r.push({ id, ok: false, detalhe: "falha simulada" })
        break
      }
      r.push({ id, ok: true, detalhe })
    }
    return r
  },

  /**
   * Control iD com servidor local (iDSecure). Só confere se o servidor
   * responde na rede: a Control iD não publica uma API do iDSecure para
   * cadastrar pessoas. Quem cadastra é o conector controlid_equipamento.
   */
  async controlid_local(cfg) {
    const base = cfg.controlid?.endereco
    if (!base) return [{ id: "servidor", ok: false, detalhe: "endereço do servidor não configurado; rode o assistente de novo" }]
    try {
      const r = await pedirLocal(base, { metodo: "GET" })
      const servidor = { id: "servidor", ok: true, detalhe: `${base} respondeu (HTTP ${r.status})` }
      return [servidor, { id: "login", ok: false, detalhe: "o iDSecure não tem API publicada; para cadastrar pessoas, use Control iD — direto nas catracas e leitores" }]
    } catch (e) {
      return [{ id: "servidor", ok: false, detalhe: `${base} não respondeu: ${motivo(e)}` }]
    }
  },

  /** Control iD direto nos equipamentos (API de acesso). Confere todos. */
  async controlid_equipamento(cfg) {
    const enderecos = cfg.equipamentos?.enderecos ?? []
    if (!enderecos.length) return [{ id: "servidor", ok: false, detalhe: "nenhum equipamento configurado; rode o assistente de novo" }]
    const etapas = { servidor: [], login: [], permissao: [], teste: [] }
    const parar = (id, detalhe) => {
      const antes = Object.keys(etapas).slice(0, Object.keys(etapas).indexOf(id))
      return [...antes.map((x) => ({ id: x, ok: true, detalhe: etapas[x].join("; ") })), { id, ok: false, detalhe }]
    }
    const abertos = []
    for (const base of enderecos) {
      try {
        await pedirLocal(base, { metodo: "GET" })
        etapas.servidor.push(`${base} respondeu`)
      } catch (e) {
        return parar("servidor", `${base} não respondeu: ${motivo(e)}`)
      }
    }
    for (const base of enderecos) {
      try {
        const eq = await abrirEquipamento(cfg, base)
        abertos.push(eq)
        etapas.login.push(`${base}: ${eq.descricao}`)
      } catch (e) {
        return parar("login", `${base}: ${motivo(e)}`)
      }
    }
    for (const eq of abertos) {
      try {
        const { groups = [] } = await eq.chamar("load_objects", { object: "groups", fields: ["id", "name"], limit: 100 })
        const lista = groups.map((g) => `${g.id} = ${g.name}`).join(", ") || "nenhum"
        const grupo = cfg.regras?.grupoId ?? null
        if (grupo === null) return parar("permissao", `escolha em Regras desta recepção o número do grupo que dá passagem. Grupos em ${eq.base}: ${lista}`)
        if (!groups.some((g) => Number(g.id) === grupo)) return parar("permissao", `o grupo ${grupo} não existe em ${eq.base}. Grupos: ${lista}`)
        etapas.permissao.push(`${eq.base}: grupo ${groups.find((g) => Number(g.id) === grupo).name}`)
      } catch (e) {
        return parar("permissao", `${eq.base}: ${motivo(e)}`)
      }
    }
    for (const eq of abertos) {
      try {
        const agora = Math.floor(Date.now() / 1000)
        await removerPessoa(eq, "CFTESTE")
        await cadastrarPessoa(eq, { matricula: "CFTESTE", nome: "Teste do Confluir", de: agora, ate: agora + 60 }, cfg.regras?.grupoId, null)
        await removerPessoa(eq, "CFTESTE")
        if (await acharPessoa(eq, "CFTESTE")) return parar("teste", `${eq.base}: o visitante de teste não foi apagado`)
        etapas.teste.push(`${eq.base}: cadastrado e apagado`)
      } catch (e) {
        await removerPessoa(eq, "CFTESTE").catch(() => {})
        return parar("teste", `${eq.base}: ${motivo(e)}`)
      }
    }
    return Object.entries(etapas).map(([id, d]) => ({ id, ok: true, detalhe: d.join("; ") }))
  },
}

// ── Equipamentos Control iD ──────────────────────────────────────────────────
//
// API de acesso: https://www.controlid.com.br/docs/access-api-pt/
// Cada pessoa é achada pela matrícula ("CF" + número da fila do Confluir),
// nunca pelo nome: o agente só mexe em quem ele mesmo cadastrou.

function motivo(e) {
  return e?.cause?.code ?? e?.code ?? e?.message ?? String(e)
}

/**
 * Pedido a um aparelho da rede da sede. Eles costumam usar certificado próprio,
 * que o Node recusa: a conferência do certificado é dispensada SÓ aqui, nunca
 * na conversa com o Confluir (função `chamar`).
 */
function pedirLocal(endereco, { metodo = "POST", corpo = null, tipo = "application/json" } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(endereco)
    const pedir = url.protocol === "https:" ? pedirHttps : pedirHttp
    const dados = corpo === null ? null : Buffer.isBuffer(corpo) ? corpo : Buffer.from(JSON.stringify(corpo))
    const req = pedir(
      url,
      { method: metodo, timeout: 15_000, ...(url.protocol === "https:" ? { rejectUnauthorized: false } : {}), headers: dados ? { "Content-Type": tipo, "Content-Length": dados.length } : { "Content-Length": 0 } },
      (res) => {
        const partes = []
        res.on("data", (p) => partes.push(p))
        res.on("error", reject)
        res.on("end", () => resolve({ status: res.statusCode, texto: Buffer.concat(partes).toString("utf8") }))
      }
    )
    req.on("timeout", () => req.destroy(Object.assign(new Error("tempo esgotado"), { code: "tempo esgotado" })))
    req.on("error", reject)
    req.end(dados ?? undefined)
  })
}

/** Entra no equipamento e lê modelo, versão e relógio. */
async function abrirEquipamento(cfg, base) {
  const { usuario, senha } = cfg.equipamentos
  const r = await pedirLocal(`${base}/login.fcgi`, { corpo: { login: usuario, password: senha } })
  let sessao = null
  try {
    sessao = JSON.parse(r.texto).session
  } catch {
    // resposta que não é do equipamento
  }
  if (r.status !== 200 || !sessao) throw new Error(r.status === 200 ? "não parece um equipamento Control iD" : `usuário ou senha recusados (HTTP ${r.status})`)

  const eq = {
    base,
    async chamar(caminho, corpo, { parametros = {}, tipo } = {}) {
      const url = new URL(`${base}/${caminho}.fcgi`)
      url.searchParams.set("session", sessao)
      for (const [k, v] of Object.entries(parametros)) url.searchParams.set(k, String(v))
      const resp = await pedirLocal(url, { corpo, tipo })
      let json = {}
      try {
        json = resp.texto ? JSON.parse(resp.texto) : {}
      } catch {
        // alguns comandos respondem vazio
      }
      if (resp.status !== 200) throw new Error(`${caminho}: ${json.error ?? `HTTP ${resp.status}`}`)
      return json
    },
  }
  const info = await eq.chamar("system_information", {})
  // A documentação não diz se o horário gravado é o de Brasília ou o UTC. O
  // próprio equipamento responde: a diferença entre o relógio dele e o deste
  // computador, em meias horas inteiras, é o ajuste de begin_time e end_time.
  const diferenca = typeof info.time === "number" ? info.time - Math.floor(Date.now() / 1000) : 0
  eq.ajuste = Math.round(diferenca / 1800) * 1800
  if (Math.abs(eq.ajuste) > 14 * 3600) throw new Error("o relógio do equipamento está errado (data diferente da deste computador)")
  const sobra = Math.round((diferenca - eq.ajuste) / 60)
  eq.descricao = [
    info.device_name || info.serial || "equipamento",
    info.version && `versão ${info.version}`,
    Math.abs(sobra) >= 5 && `ATENÇÃO: relógio ${Math.abs(sobra)} min ${sobra > 0 ? "adiantado" : "atrasado"}`,
    info.online === true && "ATENÇÃO: em modo on-line (quem decide a passagem é um servidor; confirme com o técnico se o cadastro direto vale)",
  ]
    .filter(Boolean)
    .join(", ")
  return eq
}

async function acharPessoa(eq, matricula) {
  const { users = [] } = await eq.chamar("load_objects", { object: "users", fields: ["id", "registration"], where: { users: { registration: matricula } } })
  // Confere de novo aqui: um filtro ignorado pelo equipamento não pode virar
  // alteração ou remoção de outra pessoa.
  return users.find((u) => u.registration === matricula) ?? null
}

/**
 * Apaga QR ou grupo de UMA pessoa. Lê antes e confere: se o equipamento
 * ignorar o filtro, não apaga nada em vez de apagar o de todo mundo.
 */
async function apagarDaPessoa(eq, objeto, id) {
  const onde = { [objeto]: { user_id: id } }
  const linhas = (await eq.chamar("load_objects", { object: objeto, where: onde }))[objeto] ?? []
  if (!linhas.length) return
  if (linhas.some((l) => l.user_id !== id)) throw new Error(`o equipamento não filtrou ${objeto}; nada foi apagado`)
  await eq.chamar("destroy_objects", { object: objeto, where: onde })
}

const ERROS_FOTO = {
  2: "nenhum rosto encontrado na foto",
  3: "este rosto já tem outro cadastro no equipamento, e é com ele que a pessoa passa",
  4: "rosto fora do centro da foto",
  5: "rosto muito longe",
  6: "rosto muito perto",
  7: "rosto virado; precisa olhar para a câmera",
  8: "foto sem nitidez",
  9: "rosto encostado na borda da foto",
}

/** Cadastra ou atualiza. Devolve um aviso (texto) se entrou, mas sem o rosto. */
async function cadastrarPessoa(eq, p, grupoId, foto) {
  if (!grupoId) throw new Error("escolha o grupo do equipamento em Regras desta recepção")
  const valores = { name: p.nome, begin_time: p.de + eq.ajuste, end_time: p.ate + eq.ajuste }
  let id = (await acharPessoa(eq, p.matricula))?.id
  if (id === undefined) {
    const r = await eq.chamar("create_objects", { object: "users", values: [{ registration: p.matricula, password: "", salt: "", user_type_id: 1, ...valores }] })
    id = r.ids?.[0] ?? (await acharPessoa(eq, p.matricula))?.id
    if (id === undefined) throw new Error("o equipamento não confirmou o cadastro")
  } else await eq.chamar("modify_objects", { object: "users", values: valores, where: { users: { id } } })

  const { user_groups: grupos = [] } = await eq.chamar("load_objects", { object: "user_groups", where: { user_groups: { user_id: id } } })
  const meus = grupos.filter((g) => g.user_id === id)
  if (!meus.some((g) => g.group_id === grupoId)) await eq.chamar("create_objects", { object: "user_groups", values: [{ user_id: id, group_id: grupoId }] })

  await apagarDaPessoa(eq, "qrcodes", id).catch((e) => {
    if (p.qr) throw e // equipamento sem leitor de QR: só importa se há QR a gravar
  })
  if (p.qr) await eq.chamar("create_objects", { object: "qrcodes", values: [{ value: p.qr, user_id: id }] })

  // O rosto antigo sai sempre: foto retirada não pode ficar e, na troca, ele
  // seria acusado como repetido (match = 1 recusa rosto de outro cadastro, para
  // não duplicar quem já passa como funcionário ou diretor).
  await eq.chamar("user_destroy_image", { user_id: id }).catch(() => {})
  if (!foto) return null
  const r = await eq.chamar("user_set_image", foto, { parametros: { user_id: id, timestamp: Math.floor(Date.now() / 1000), match: 1 }, tipo: "application/octet-stream" })
  if (r.success === false) {
    const e = r.errors?.[0]
    return `cadastrada sem o rosto: ${ERROS_FOTO[e?.code] ?? e?.message ?? "foto recusada pelo equipamento"}`
  }
  return null
}

async function removerPessoa(eq, matricula) {
  const p = await acharPessoa(eq, matricula)
  if (!p) return
  // Rosto, QR e grupo primeiro: se o equipamento não apagar em cascata, nada
  // fica solto. Um tipo que o modelo não tem não impede a remoção da pessoa.
  await eq.chamar("user_destroy_image", { user_id: p.id }).catch(() => {})
  await apagarDaPessoa(eq, "qrcodes", p.id).catch(() => {})
  await apagarDaPessoa(eq, "user_groups", p.id).catch(() => {})
  await eq.chamar("destroy_objects", { object: "users", where: { users: { id: p.id } } })
  if (await acharPessoa(eq, matricula)) throw new Error("o equipamento não apagou a pessoa")
}

async function buscarFoto(cfg, id) {
  const r = await fetch(new URL("/api/acesso/agente/foto", cfg.endereco), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.token}` },
    body: JSON.stringify({ id }),
    signal: AbortSignal.timeout(30_000),
  })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`a foto não veio do Confluir (HTTP ${r.status})`)
  return Buffer.from(await r.arrayBuffer())
}

/** Quem cadastra e remove pessoas, por conector. Devolve um resultado por pessoa. */
const PESSOAS = {
  async simulado(cfg, lote) {
    await esperar(300)
    return lote.map((p) => ({ id: p.id, acao: p.acao, versao: p.versao, ok: true }))
  },

  /** Só dá certo quando deu certo em TODOS os equipamentos da sede. */
  async controlid_equipamento(cfg, lote) {
    const abertos = []
    const falhas = []
    for (const base of cfg.equipamentos?.enderecos ?? []) {
      try {
        abertos.push(await abrirEquipamento(cfg, base))
      } catch (e) {
        falhas.push(`${base}: ${motivo(e)}`)
      }
    }
    if (!abertos.length && !falhas.length) falhas.push("nenhum equipamento configurado")
    const r = []
    for (const p of lote) {
      const erros = [...falhas]
      const avisos = []
      try {
        const foto = p.acao === "cadastrar" && p.foto ? await buscarFoto(cfg, p.id) : null
        for (const eq of abertos) {
          try {
            if (p.acao === "remover") await removerPessoa(eq, p.matricula)
            else {
              const aviso = await cadastrarPessoa(eq, p, cfg.regras?.grupoId, foto)
              if (aviso) avisos.push(`${eq.base}: ${aviso}`)
            }
          } catch (e) {
            erros.push(`${eq.base}: ${motivo(e)}`)
          }
        }
      } catch (e) {
        erros.push(motivo(e))
      }
      r.push({ id: p.id, acao: p.acao, versao: p.versao, ok: !erros.length, mensagem: [...erros, ...avisos].join("; ") || null })
    }
    return r
  },
}

async function verificar(cfg) {
  const conector = CONECTORES[cfg.conector]
  if (!conector) return [{ id: "servidor", ok: false, detalhe: `conector desconhecido: ${cfg.conector}` }]
  try {
    return await conector(cfg)
  } catch (e) {
    return [{ id: "servidor", ok: false, detalhe: `erro no conector: ${e?.message ?? e}` }]
  }
}

async function enviarDiagnostico(cfg, comandoId = null) {
  const verificacoes = await verificar(cfg)
  const { status, json } = await chamar(cfg, "/api/acesso/agente/diagnostico", { comandoId, verificacoes })
  const resumo = verificacoes.map((v) => `${v.id}=${v.ok ? "ok" : "falha"}`).join(" ")
  registrar(status === 200 ? `verificação enviada: ${resumo}` : `verificação não aceita (HTTP ${status}): ${json.erro ?? ""}`)
}

// ── Assistente de pareamento ─────────────────────────────────────────────────

/**
 * Leitor de respostas que não perde linhas: o `question` do readline descarta
 * o que chegou antes da pergunta (acontece com entrada colada ou redirecionada).
 */
function leitorDeLinhas() {
  const rl = createInterface({ input: process.stdin, terminal: false })
  const fila = []
  const esperando = []
  let fechado = false
  rl.on("line", (l) => (esperando.length ? esperando.shift()(l) : fila.push(l)))
  rl.on("close", () => {
    fechado = true
    while (esperando.length) esperando.shift()("")
  })
  return {
    proxima: () => (fila.length ? Promise.resolve(fila.shift()) : fechado ? Promise.resolve("") : new Promise((r) => esperando.push(r))),
    close: () => rl.close(),
  }
}

async function perguntar(rl, texto, padrao = "") {
  process.stdout.write(padrao ? `${texto} [${padrao}]: ` : `${texto}: `)
  const r = (await rl.proxima()).trim()
  return r || padrao
}

async function parear() {
  const anterior = lerConfig()
  const rl = leitorDeLinhas()
  try {
    console.log("\nAgente do controle de acesso — Confluir")
    console.log("No Confluir: Gestão › Controle de acesso › Cadastrar o computador.\n")
    let endereco = await perguntar(rl, "Endereço do Confluir da entidade (ex.: https://sindipetronf.confluir.online)", anterior?.endereco ?? "")
    if (!/^https?:\/\//.test(endereco)) endereco = `https://${endereco}`
    endereco = new URL(endereco).origin
    const codigo = (await perguntar(rl, "Código de 6 dígitos")).replace(/\D/g, "")

    let resposta
    try {
      resposta = await chamar({ endereco }, "/api/acesso/agente/parear", { codigo, versao: VERSAO, maquina: MAQUINA }, null)
    } catch (e) {
      console.error(`\nNão consegui falar com ${endereco}: ${e?.cause?.code ?? e?.name ?? e}. Confira o endereço e a internet deste computador.`)
      process.exitCode = 1
      return
    }
    const { status, json } = resposta
    if (status !== 200) {
      console.error(`\nNão pareou (HTTP ${status}): ${json.erro ?? "resposta inesperada do Confluir"}`)
      process.exitCode = 1
      return
    }
    const cfg = { endereco, token: json.token, agente: json.agente, conector: json.agente.conector }
    console.log(`\nPareado: ${json.agente.nome}${json.agente.sede ? ` (${json.agente.sede})` : ""}.`)

    if (cfg.conector === "controlid_equipamento") {
      console.log("\nCatracas e leitores faciais Control iD desta sede (o técnico informa os endereços na rede):")
      const lista = await perguntar(rl, "Endereços, separados por vírgula (ex.: 192.168.0.21, 192.168.0.22)", (anterior?.equipamentos?.enderecos ?? []).join(", "))
      const temSenha = !!anterior?.equipamentos?.senha
      cfg.equipamentos = {
        enderecos: lista
          .split(/[,;\s]+/)
          .filter(Boolean)
          .map((e) => new URL(/^https?:\/\//.test(e) ? e : `http://${e}`).origin),
        usuario: await perguntar(rl, "Usuário de integração (o mesmo em todos)", anterior?.equipamentos?.usuario ?? ""),
        senha: await perguntar(rl, "Senha do usuário de integração", temSenha ? "(manter a atual)" : ""),
      }
      if (cfg.equipamentos.senha === "(manter a atual)" && temSenha) cfg.equipamentos.senha = anterior.equipamentos.senha
    } else if (cfg.conector === "controlid_local") {
      console.log("\nDados do servidor Control iD (o técnico da Control iD informa):")
      cfg.controlid = {
        endereco: await perguntar(rl, "Endereço do servidor (ex.: http://192.168.0.10:30443)", anterior?.controlid?.endereco ?? ""),
        usuario: await perguntar(rl, "Usuário de integração", anterior?.controlid?.usuario ?? ""),
        senha: await perguntar(rl, "Senha do usuário de integração", anterior?.controlid?.senha ? "(manter a atual)" : ""),
      }
      if (cfg.controlid.senha === "(manter a atual)") cfg.controlid.senha = anterior.controlid.senha
    } else {
      cfg.simulado = { simular_falha: null }
    }
    gravarConfig(cfg)
    console.log(`Configuração gravada em ${ARQ_CONFIG}.`)

    console.log("\nRodando a lista de verificação…")
    await enviarDiagnostico(cfg)
    console.log("Pronto. Confira o resultado na tela de Controle de acesso do Confluir.")
  } finally {
    rl.close()
  }
}

// ── Ciclo principal ──────────────────────────────────────────────────────────

async function rodar() {
  const cfg = lerConfig()
  if (!cfg?.token) {
    registrar(`sem configuração em ${ARQ_CONFIG}: rode "node agente-confluir.mjs parear" primeiro`)
    process.exitCode = 1
    return
  }
  registrar(`agente ${VERSAO} iniciado: ${cfg.agente?.nome ?? "?"} → ${cfg.endereco} (conector ${cfg.conector})`)
  let espera = INTERVALO_CONTATO_MS
  let ultimaVerificacao = 0
  let ultimaBusca = 0
  let resultados = []
  let avisouOffline = false

  for (;;) {
    try {
      const { status, json } = await chamar(cfg, "/api/acesso/agente/contato", { versao: VERSAO, maquina: MAQUINA })
      if (status === 401) {
        registrar(`o Confluir recusou o token (${json.erro ?? "desligado"}); pareie de novo com um código novo`)
        espera = ESPERA_MAXIMA_MS
      } else if (status !== 200) {
        registrar(`contato recusado (HTTP ${status}): ${json.erro ?? ""}`)
        espera = Math.min(espera * 2, ESPERA_MAXIMA_MS)
      } else {
        if (avisouOffline) registrar("conexão com o Confluir restabelecida")
        avisouOffline = false
        espera = INTERVALO_CONTATO_MS
        // Guardadas também no arquivo: o comando "verificar" usa as mesmas.
        if (JSON.stringify(json.config ?? {}) !== JSON.stringify(cfg.regras ?? {})) {
          cfg.regras = json.config ?? {}
          gravarConfig(cfg)
        }
        for (const c of json.comandos ?? []) {
          if (c.tipo === "verificar") {
            registrar("verificação pedida pelo Confluir")
            await enviarDiagnostico(cfg, c.id)
            ultimaVerificacao = Date.now()
          } else registrar(`comando desconhecido ignorado: ${c.tipo}`)
        }
        if (Date.now() - ultimaVerificacao > INTERVALO_VERIFICACAO_MS) {
          await enviarDiagnostico(cfg)
          ultimaVerificacao = Date.now()
        }
        // Pessoas dos eventos: um lote por volta, para o contato não parar no
        // meio de uma lista grande. Com lote em andamento, a volta é curta.
        if (PESSOAS[cfg.conector] && (resultados.length || Date.now() - ultimaBusca > INTERVALO_PESSOAS_MS)) {
          resultados = await trocarPessoas(cfg, resultados)
          ultimaBusca = Date.now()
          if (resultados.length) espera = 200
        }
      }
    } catch (e) {
      if (!avisouOffline) registrar(`sem conexão com o Confluir: ${e?.cause?.code ?? e?.name ?? e}`)
      avisouOffline = true
      espera = Math.min(espera * 2, ESPERA_MAXIMA_MS)
    }
    await esperar(espera)
  }
}

/** Devolve os resultados do lote anterior, busca o próximo e o executa. */
async function trocarPessoas(cfg, resultados) {
  const { status, json } = await chamar(cfg, "/api/acesso/agente/pessoas", { resultados })
  if (status !== 200) {
    registrar(`lista de pessoas não veio (HTTP ${status}): ${json.erro ?? ""}`)
    return [] // o que não foi confirmado continua na fila do Confluir e volta
  }
  const lote = json.pessoas ?? []
  if (!lote.length) return []
  const feitos = await PESSOAS[cfg.conector](cfg, lote)
  // Sem nomes no registro: só contagem e matrícula de quem falhou.
  const falhas = feitos.filter((f) => !f.ok)
  registrar(`pessoas: ${feitos.length - falhas.length} feita(s), ${falhas.length} com erro`)
  return feitos
}

const comando = process.argv[2] ?? "rodar"
if (comando === "parear") await parear()
else if (comando === "verificar") {
  const cfg = lerConfig()
  if (!cfg) console.error(`Sem configuração em ${ARQ_CONFIG}.`)
  else for (const v of await verificar(cfg)) console.log(`${v.ok ? "OK   " : "FALHA"} ${v.id}: ${v.detalhe ?? ""}`)
} else if (comando === "rodar") await rodar()
else console.error(`Comando desconhecido: ${comando}. Use: parear | verificar | (nada, para rodar)`)
