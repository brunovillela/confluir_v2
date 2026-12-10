"use client"

import { useState, type CSSProperties } from "react"
import { Car, FileText, HeartPulse, Landmark, SquareCheck, type LucideIcon } from "lucide-react"

/**
 * Landing pública (confluir.online). O app do tenant vive no subdomínio, então
 * as portas de entrada apontam para lá — mantém a sessão e os links de e-mail no
 * mesmo host. Trocar quando houver mais de um tenant.
 *
 * Variação "fila do dia" (10/12/2026): o topo mostra a fila de pendências de um
 * sindicato, que o visitante pode resolver com um clique — é o que o sistema faz.
 */
const APP = "https://sindipetronf.confluir.online"

type ItemFila = { ic: LucideIcon; titulo: string; modulo: string; detalhe: string; acao: string; urgente?: boolean }

const FILA: ItemFila[] = [
  { ic: Landmark, titulo: "Ordem de R$ 1.240,00 vence hoje", modulo: "Financeiro", detalhe: "Gráfica Ponto Certo · sua alçada", acao: "Autorizar", urgente: true },
  { ic: SquareCheck, titulo: "Assembleia da Refinaria encerrou", modulo: "Votações", detalhe: "912 de 1.350 aptos votaram", acao: "Apurar" },
  { ic: HeartPulse, titulo: "3 CATs lidas pela IA para conferir", modulo: "Saúde", detalhe: "Petro Fictícia · chegaram por e-mail", acao: "Conferir" },
  { ic: Car, titulo: "Fiat Cronos sai às 8h com Carlos", modulo: "Veículos", detalhe: "visita a uma base operacional", acao: "Entregar chave" },
  { ic: FileText, titulo: "Ofício à Petro Fictícia pronto para assinar", modulo: "Ofícios", detalhe: "redigido com a IA · assinatura eletrônica", acao: "Assinar" },
]

const PUBLICOS = [
  {
    quem: "Diretoria e funcionários",
    titulo: "O painel de gestão",
    itens: [
      "Ordens de pagamento com aprovação por alçada, caixa, tributos e conciliação bancária.",
      "Cadastro de filiados, receitas por empresa, ponto, férias e contracheques.",
      "Frota, compras, contratos, jurídico e saúde do trabalhador no mesmo lugar.",
    ],
    img: "/ajuda/financeiro/painel.png",
    alt: "Tela do Financeiro: áreas do módulo e totais de ordens em aberto, pagas no mês e saldo em caixa",
  },
  {
    quem: "Filiados",
    titulo: "O portal do associado",
    itens: [
      "Contribuição em dia, carteirinha digital com QR code e declaração de filiação.",
      "Votação em assembleias com comprovante, sem que ninguém saiba em quem votou.",
      "Hospedagem em hotéis parceiros, convênios, eventos e atendimento.",
    ],
    img: "/ajuda/portal/inicio.png",
    alt: "Início do portal do associado: assembleia aberta para votação, situação da contribuição e serviços",
  },
  {
    quem: "Hotéis parceiros",
    titulo: "A área do hotel",
    itens: [
      "Reservas dos filiados chegam prontas, com o cupom do sindicato.",
      "O hotel lança as diárias e acompanha o faturamento.",
      "A avaliação do filiado chega sem o nome de quem avaliou.",
    ],
    img: "/ajuda/hotel/inicio.png",
    alt: "Área do hotel parceiro: reservas e faturamento",
  },
]

const MODULOS: [string, string][] = [
  ["Filiados", "Fichas, vínculos, desfiliação, receitas por empresa e saúde dos cadastros."],
  ["Financeiro", "Ordens, alçadas, caixa, cartões, tributos, remessas e conciliação."],
  ["Pessoal", "Contracheques, ponto, férias, ASO, plano de saúde e diárias."],
  ["Aquisição", "Solicitação, cotação, compra, recebimento, contratos e RPA."],
  ["Veículos", "Agenda da frota, checklist, abastecimentos, multas e custo por km."],
  ["Hospedagem", "Hotéis parceiros, cupons, diárias e faturamento."],
  ["Jurídico", "Homologações de rescisão e processos acompanhados."],
  ["Saúde", "CATs lidas por IA, CIPA e painel de acidentes por empresa."],
  ["Patrimônio", "Bens, notas fiscais, recintos e cautelas."],
  ["Cessão de espaços", "Reservas de salões e auditórios com condições de uso."],
  ["Eventos", "Inscrições, convidados, congressos e relação de confirmados."],
  ["Comunicação", "Notícias, mensagens aos filiados e slides para a TV da sede."],
  ["Representação Sindical", "Empresas, acordos coletivos, negociações e votações online."],
  ["Ferramentas", "Projetos, tarefas, demandas, agenda e ofícios com assinatura."],
  ["Institucional", "Diretoria, atas, viagens, ajudas e custeios."],
  ["Gestão", "Usuários, permissões, auditoria e uso da IA."],
]

const PORTAS = [
  { t: "Área administrativa", d: "Diretoria e funcionários do sindicato.", cta: "Entrar no painel", href: `${APP}/login` },
  { t: "Portal do associado", d: "Filiados: contribuição, votação e serviços.", cta: "Acessar o portal", href: `${APP}/portal` },
  { t: "Área do hotel", d: "Hotéis parceiros: reservas e faturamento.", cta: "Entrar como parceiro", href: `${APP}/hotel` },
]

export function Landing() {
  return (
    <div className="lp">
      <div className="lp-nav">
        <div className="wrap row">
          <a href="#topo" aria-label="Confluir, início" style={{ display: "inline-flex" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-confluir-completa.png" alt="Confluir" style={{ height: 38, width: "auto" }} />
          </a>
          <nav aria-label="Principal">
            <a href="#quem-usa">Quem usa</a>
            <a href="#modulos">Módulos</a>
            <a href="#seguranca">Segurança</a>
            <a className="btn btn-primary" href="#entrar">Entrar</a>
          </nav>
        </div>
      </div>

      <main>
        <section id="topo" className="lp-hero">
          <div className="wrap grid">
            <div>
              <h1>O dia inteiro do sindicato, numa fila só.</h1>
              <p className="lede">
                Ordem para autorizar, CAT para conferir, assembleia para apurar, carro saindo da garagem. O Confluir
                junta o que cada setor tem para resolver e mostra a quem cabe cada coisa.
              </p>
              <div className="ctas">
                <a className="btn btn-primary" href="#entrar">Entrar no sistema</a>
                <a className="btn btn-quiet" href="#modulos">Ver os 16 módulos</a>
              </div>
              <p className="nota">Experimente: resolva os itens da fila ao lado.</p>
            </div>
            <Fila />
          </div>
        </section>

        <section id="quem-usa" className="lp-sec">
          <div className="wrap">
            <div className="sec-head">
              <h2>Uma plataforma, três públicos.</h2>
              <p>
                Quem trabalha no sindicato, quem é filiado e quem presta serviço entram pelo mesmo sistema, cada um com a
                sua área.
              </p>
            </div>
            {PUBLICOS.map((p, i) => (
              <div className={i % 2 ? "lp-publico inverte" : "lp-publico"} key={p.quem}>
                <div>
                  <p className="quem">{p.quem}</p>
                  <h3>{p.titulo}</h3>
                  <ul>
                    {p.itens.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
                <div className="tela">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.img} alt={p.alt} loading="lazy" />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="modulos" className="lp-sec lp-modulos">
          <div className="wrap">
            <div className="sec-head">
              <h2>Os 16 módulos.</h2>
              <p>
                Cada frente do dia a dia sindical tem o seu. Todos usam o mesmo cadastro de pessoas, empresas e centros
                de custo.
              </p>
            </div>
            <dl className="lp-indice">
              {MODULOS.map(([t, d]) => (
                <div key={t}>
                  <dt>{t}</dt>
                  <dd>{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="seguranca" className="lp-sec">
          <div className="wrap">
            <div className="sec-head">
              <h2>Feito para dado sindical.</h2>
              <p>Filiação, voto e saúde são informações sensíveis. O sistema foi desenhado em volta disso.</p>
            </div>
            <div className="lp-compromissos">
              <div>
                <blockquote>O sistema nunca mostra em quem a pessoa votou, só que ela participou.</blockquote>
                <h3>Voto secreto e auditável</h3>
                <p>
                  Cada voto gera um comprovante com código e resumo criptográfico. A apuração confere a integridade antes
                  de publicar.
                </p>
              </div>
              <div>
                <blockquote>Cada entidade no seu endereço, com os seus dados separados.</blockquote>
                <h3>LGPD desde o cadastro</h3>
                <p>
                  Permissões por cargo, trilha de quem viu e alterou o quê, e sigilo clínico nos atendimentos de saúde.
                </p>
              </div>
              <div>
                <blockquote>A IA lê o PDF; uma pessoa confere antes de gravar.</blockquote>
                <h3>IA onde poupa digitação</h3>
                <p>
                  Leitura de CATs, notas fiscais e relações de desconto, redação de ofícios e resumo de imprensa.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="entrar" className="lp-sec lp-entradas">
          <div className="wrap">
            <h2>Escolha por onde entrar.</h2>
            <div className="lp-portas">
              {PORTAS.map((p) => (
                <a className="lp-porta" href={p.href} key={p.t}>
                  <strong>{p.t}</strong>
                  <span>{p.d}</span>
                  <em>{p.cta}</em>
                </a>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-base">
        <div className="wrap row">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-confluir-completa-dark.png" alt="Confluir" style={{ height: 30, width: "auto" }} />
          <span>© {new Date().getFullYear()} Confluir. Gestão para sindicatos.</span>
        </div>
      </footer>
    </div>
  )
}

/** A fila do topo: clicar na ação "resolve" o item e o contador desce. */
function Fila() {
  const [feitos, setFeitos] = useState<Set<number>>(new Set())
  const [limpa, setLimpa] = useState(false)
  const resta = FILA.length - feitos.size
  const resolver = (i: number) => {
    setFeitos((s) => new Set(s).add(i))
    // Deixa o último item sair antes de mostrar a fila zerada.
    if (resta === 1) setTimeout(() => setLimpa(true), 450)
  }

  return (
    <div className="lp-fila" aria-live="polite">
      <header>
        <strong>Para você resolver hoje</strong>
        <span className="cont">
          <b>{resta}</b> {resta === 1 ? "pendência" : "pendências"}
        </span>
      </header>
      {!limpa ? (
        <ol>
          {FILA.map((it, i) => {
            const Ic = it.ic
            const feito = feitos.has(i)
            return (
              <li
                key={it.titulo}
                className={["item", it.urgente ? "urgente" : "", feito ? "feito" : ""].filter(Boolean).join(" ")}
                style={{ "--i": i } as CSSProperties}
                aria-hidden={feito || undefined}
              >
                <span className="ic" aria-hidden>
                  <Ic size={20} strokeWidth={1.8} />
                </span>
                <div>
                  <div className="t">{it.titulo}</div>
                  <div className="m">
                    <span className="mod">{it.modulo}</span> · {it.detalhe}
                  </div>
                </div>
                {/* eslint-disable-next-line no-restricted-syntax -- landing pública: botão da demonstração, fora do design system do app */}
                <button type="button" disabled={feito} onClick={() => resolver(i)}>
                  {it.acao}
                </button>
              </li>
            )
          })}
        </ol>
      ) : (
        <div className="vazio">
          <strong>Fila zerada.</strong>É assim que o painel fica quando cada setor resolve a sua parte.
        </div>
      )}
      <footer>Cada pessoa vê só o que é dela, conforme o cargo e as permissões.</footer>
    </div>
  )
}
