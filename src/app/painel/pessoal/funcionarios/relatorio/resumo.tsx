import Link from "next/link"

import { COR_OUTROS, CORES_SERIES } from "@/components/graficos/base"
import { TileIndicador } from "@/components/graficos/tile"
import { formatarMoeda } from "@/lib/formato"
import { formatarTempoDeCasa, type FatiaResumo, type ResumoFuncionarios } from "@/lib/pessoal-relatorio"

/**
 * Resumo do recorte (skill dataviz): números-chave em stat tiles e as
 * distribuições em barras horizontais de uma série só — a cor não codifica
 * nada, então não há legenda; o título do quadro nomeia a medida. Nome,
 * quantidade e % sempre visíveis em tokens de texto; o detalhe no tooltip.
 * Fatia com filtro vira link: clicar aplica o recorte. Server-safe.
 */
export function ResumoRelatorio({
  resumo,
  mesPlano,
  hrefDe,
}: {
  resumo: ResumoFuncionarios
  /** "12/2026": o mês da conta do plano. */
  mesPlano: string
  hrefDe: (f: FatiaResumo) => string | null
}) {
  const n = (v: number) => v.toLocaleString("pt-BR")
  const dec = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })
  const comDesligados = resumo.ativos < resumo.total
  // `base`: sobre quantos a % é calculada (o recorte, ou só os ativos).
  const quadros: { titulo: string; nota?: string; fatias: FatiaResumo[]; base?: number }[] = [
    { titulo: "Lotação", fatias: resumo.porLotacao },
    {
      titulo: "Departamento",
      nota: resumo.departamentoRepete ? "Quem está em mais de um departamento conta em cada um." : undefined,
      fatias: resumo.porDepartamento,
    },
    { titulo: "Cargo", fatias: resumo.porCargo },
    { titulo: "Faixa etária", fatias: resumo.porFaixaEtaria },
    { titulo: "Tempo de casa", nota: "Até o desligamento, para quem já saiu.", fatias: resumo.porTempoCasa },
    {
      titulo: "Situação das férias",
      nota: comDesligados ? `Só de quem está ativo (${n(resumo.ativos)} de ${n(resumo.total)}).` : undefined,
      fatias: resumo.porFerias,
      base: resumo.ativos,
    },
    { titulo: "Tipo de contrato", fatias: resumo.porContrato },
    { titulo: "Sexo", fatias: resumo.porSexo },
  ]
  // Quadro em que ninguém tem o dado não informa nada: vira uma linha só no fim.
  const semDado = (q: (typeof quadros)[number]) => q.fatias.every((f) => f.vazio)
  const vazios = quadros.filter((q) => q.fatias.length > 0 && semDado(q)).map((q) => q.titulo.toLocaleLowerCase("pt-BR"))
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3">
        <TileIndicador
          rotulo="Pessoas no recorte"
          valor={n(resumo.total)}
          nota={
            resumo.comDependentes
              ? `${n(resumo.comDependentes)} com dependentes (${n(resumo.totalDependentes)} no total)`
              : "Ninguém com dependentes"
          }
        />
        <TileIndicador
          rotulo="Idade média"
          valor={resumo.idadeMedia === null ? "—" : `${dec(resumo.idadeMedia)} anos`}
          nota={resumo.comIdade < resumo.total ? `${n(resumo.comIdade)} de ${n(resumo.total)} com nascimento` : undefined}
        />
        <TileIndicador
          rotulo="Tempo de casa médio"
          valor={resumo.tempoCasaMedioMeses === null ? "—" : `${dec(resumo.tempoCasaMedioMeses / 12)} anos`}
          nota={[
            resumo.tempoCasaMedioMeses === null ? null : formatarTempoDeCasa(Math.round(resumo.tempoCasaMedioMeses)),
            resumo.comAdmissao < resumo.total ? `${n(resumo.comAdmissao)} de ${n(resumo.total)} com admissão` : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined}
        />
        {resumo.plano && (
          <TileIndicador
            rotulo={`Plano de saúde (${mesPlano})`}
            valor={formatarMoeda(resumo.plano.mensalidade)}
            nota={`${n(resumo.plano.titulares)} titular(es), ${n(resumo.plano.vidas)} vida(s) · entidade ${formatarMoeda(resumo.plano.entidade)} · descontos ${formatarMoeda(resumo.plano.desconto)}`}
          />
        )}
        <TileIndicador
          rotulo="Salário-base do nível (soma)"
          valor={resumo.salario ? formatarMoeda(resumo.salario.soma) : "—"}
          nota={
            resumo.salario
              ? `Média ${formatarMoeda(resumo.salario.media)} · ${n(resumo.salario.com)} de ${n(resumo.ativos)} ${comDesligados ? "ativos " : ""}com nível`
              : comDesligados
                ? "Só de quem está ativo: ninguém ativo com nível lançado"
                : "Ninguém com nível lançado"
          }
        />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-x-6 gap-y-5 print:grid-cols-3 print:gap-y-3">
        {quadros
          .filter((q) => q.fatias.length > 0 && !semDado(q))
          .map((q) => (
            <section key={q.titulo} className="grid min-w-0 content-start gap-2 break-inside-avoid">
              <h3 className="text-sm font-medium">{q.titulo}</h3>
              <Barras fatias={q.fatias} total={q.base ?? resumo.total} titulo={q.titulo} hrefDe={hrefDe} />
              {q.nota && <p className="text-muted-foreground text-xs">{q.nota}</p>}
            </section>
          ))}
      </div>
      {vazios.length > 0 && (
        <p className="text-muted-foreground text-xs">
          Ninguém neste recorte tem {vazios.join(", ").replace(/, ([^,]*)$/, " nem $1")} informado.
        </p>
      )}
    </div>
  )
}

function Barras({
  fatias,
  total,
  titulo,
  hrefDe,
}: {
  fatias: FatiaResumo[]
  total: number
  titulo: string
  hrefDe: (f: FatiaResumo) => string | null
}) {
  const max = Math.max(...fatias.map((f) => f.quantidade), 1)
  return (
    <ol className="grid min-w-0 grid-cols-1 gap-2 print:gap-0.5" aria-label={titulo}>
      {fatias.map((f) => {
        const pct = total ? (f.quantidade / total) * 100 : 0
        const pctTxt = pct.toLocaleString("pt-BR", { maximumFractionDigits: 0 })
        const href = hrefDe(f)
        const detalhe = `${f.nome}: ${f.quantidade.toLocaleString("pt-BR")} pessoa${f.quantidade === 1 ? "" : "s"} · ${pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% de ${total.toLocaleString("pt-BR")}${href ? " · clique para filtrar" : ""}`
        const nome = (
          <span className={`min-w-0 truncate ${f.vazio || f.outros ? "text-muted-foreground" : ""} ${href ? "group-hover/fatia:underline" : ""}`}>{f.nome}</span>
        )
        const corpo = (
          <>
            <div className="flex min-w-0 items-baseline justify-between gap-3 text-sm print:text-[8pt]">
              {nome}
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {f.quantidade.toLocaleString("pt-BR")}
                <span className="ml-1.5 opacity-70">{pctTxt}%</span>
              </span>
            </div>
            <div className="bg-muted/60 h-2 overflow-hidden rounded-full print:h-1">
              <div
                className="h-full rounded-full print:[print-color-adjust:exact]"
                style={{
                  width: `${Math.max(2, (f.quantidade / max) * 100)}%`,
                  background: f.vazio || f.outros ? COR_OUTROS : CORES_SERIES[0],
                }}
              />
            </div>
          </>
        )
        return (
          <li key={f.nome} title={detalhe} className="min-w-0">
            {href ? (
              <Link href={href} className="group/fatia hover:bg-muted/50 -mx-1.5 grid min-w-0 gap-1 rounded-md px-1.5 py-0.5">
                {corpo}
              </Link>
            ) : (
              <div className="grid min-w-0 gap-1 py-0.5">{corpo}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}
