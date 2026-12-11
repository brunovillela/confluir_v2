import type { Metadata } from "next"
import Link from "next/link"
import { CheckCheck, ExternalLink, FileSignature, HandCoins, Receipt } from "lucide-react"

import { PessoaNome } from "@/components/pessoa-nome"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requireSessaoPainel } from "@/lib/auth"
import { DecisaoRemessaCompacta } from "@/components/remessa-avaliacao-form"
import { agruparPorRemessa } from "@/lib/db/diarias"
import { fotosDosUsuarios } from "@/lib/db/fotos-usuarios"
import { paraAprovar } from "@/lib/db/diretor-home"
import { aprovadoresEAvisos } from "@/lib/db/aprovadores-avisos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { ApontamentosAuditoria } from "@/app/painel/compras/avaliacoes/apontamentos-auditoria"

import { DecisaoForm } from "./decisao-form"

export const metadata: Metadata = { title: "Aprovar — Confluir" }

/**
 * APROVAR PELO CELULAR (onda 4, D2): uma lista só do que espera a decisão
 * da pessoa — ordens na alçada, documentos para assinar, diárias — em cards
 * de uma coluna, com botões grandes. O 2FA vale como em toda tela sensível.
 */
export default async function AprovarPage() {
  const sessao = await requireSessaoPainel()
  const [a, aprovadores] = await Promise.all([paraAprovar(sessao), aprovadoresEAvisos().catch(() => [])])
  // Aprovador sem o aviso ligado (30/11/2026): só sabe da ordem abrindo esta tela.
  const eu = aprovadores.find((x) => x.id === sessao.usuario.id)
  // 08/10: diária em remessa é decidida com a remessa inteira.
  const diarias = agruparPorRemessa(a.diarias)
  // Avatar de quem recebe: diretores entram também (têm usuário no sistema).
  const fotos = await fotosDosUsuarios(a.diarias.map((d) => d.funcionario_id))
  const total = a.ordens.length + a.assinaturas.length + diarias.remessas.length + diarias.avulsas.length

  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="mb-4">
        <h1 className="text-2xl font-semibold tracking-tight">Aprovar</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          {total === 0 ? "Nada espera a sua decisão agora." : `${total} ${total === 1 ? "item" : "itens"} esperando você.`}
          {a.ordensAcima > 0 ? ` Há ${a.ordensAcima} ${a.ordensAcima === 1 ? "ordem" : "ordens"} acima da sua alçada.` : ""}
        </p>
      </div>

      {eu && eu.canais.length === 0 && (
        <Alert variant="warning" className="mb-4">
          <AlertDescription>
            Você não recebe aviso quando uma ordem entra na sua alçada ou vence sem autorização.{" "}
            <Link href="/painel/perfil/avisos" className="font-medium underline">
              Ligar em Meu perfil → Avisos
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}

      {total === 0 && (
        <Card>
          <CardContent className="text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-sm">
            <CheckCheck className="size-6" />
            Tudo em dia.
          </CardContent>
        </Card>
      )}

      {a.ordens.length > 0 && (
        <section className="mb-6 grid gap-3">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <Receipt className="text-muted-foreground size-4" />
            Ordens de pagamento na sua alçada ({a.ordens.length})
          </h2>
          {a.ordens.map((o) => (
            <Card key={o.id}>
              <CardHeader>
                <CardTitle className="text-base">{formatarMoeda(o.valor_inicial_cobranca ?? 0)}</CardTitle>
                <CardDescription className="text-xs">
                  {[o.tipo, o.favorecidoNome, o.departamentoNome].filter(Boolean).join(" · ")}
                  {o.vencimento ? ` · vence ${formatarData(o.vencimento)}` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                {(o.produto ?? o.descricao) && <p className="text-sm">{o.produto ?? o.descricao}</p>}
                <ApontamentosAuditoria apontamentos={o.apontamentos} />
                {o.aposEstorno && (
                  <p className="text-muted-foreground text-xs">
                    Reenviada após estorno: {o.aposEstorno.motivo}
                    {o.aposEstorno.correcao ? ` — ${o.aposEstorno.correcao}` : ""}
                  </p>
                )}
                {/* Extrato pela rota de quem autoriza (11/12/2026): a do Financeiro
                    barra quem não tem o módulo. A compra é recortada pelo
                    departamento — por isso o extrato vem sempre, ao lado. */}
                <div className="flex flex-wrap gap-x-4">
                  <a
                    href={`/painel/aprovar/ordens/${o.id}/extrato`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground inline-flex min-h-9 items-center gap-1 text-xs underline underline-offset-4"
                  >
                    <ExternalLink className="size-3.5" />
                    Extrato (PDF)
                  </a>
                  {o.processo_compra_id && (
                    <Link
                      href={`/painel/compras/${o.processo_compra_id}`}
                      className="text-muted-foreground inline-flex min-h-9 items-center gap-1 text-xs underline underline-offset-4"
                    >
                      Ver a compra
                    </Link>
                  )}
                </div>
                <DecisaoForm tipo="ordem" id={o.id} resumo={`a ordem de ${formatarMoeda(o.valor_inicial_cobranca ?? 0)}`} rotuloVoltar="Devolver" />
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      {a.assinaturas.length > 0 && (
        <section className="mb-6 grid gap-3">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <FileSignature className="text-muted-foreground size-4" />
            Documentos para assinar ({a.assinaturas.length})
          </h2>
          {a.assinaturas.map((s) => (
            <Card key={s.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-sm font-medium">
                    {s.documentoTipo === "minuta" ? "Contrato" : s.documentoTipo === "termo" ? "Termo" : "Ofício"}
                    {s.papel ? ` · ${s.papel}` : ""}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    {s.enviadoEm ? `enviado em ${formatarDataHora(s.enviadoEm)}` : ""}
                  </span>
                </span>
                <Link href={`/assinar/${encodeURIComponent(s.token)}`} className="bg-primary text-primary-foreground inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-medium">
                  <FileSignature className="size-4" />
                  Assinar
                </Link>
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      {diarias.remessas.length > 0 && (
        <section className="mb-6 grid gap-3">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <HandCoins className="text-muted-foreground size-4" />
            Remessas de diárias ({diarias.remessas.length})
          </h2>
          {diarias.remessas.map((r) => (
            <Card key={r.id}>
              <CardHeader>
                <CardTitle className="text-base">
                  <PessoaNome nome={r.beneficiarioNome} fotoUrl={r.diarias[0]?.funcionario_id ? fotos.get(r.diarias[0].funcionario_id) : null} size="default">
                    {r.beneficiarioNome ?? "—"} · {formatarMoeda(r.total)}
                  </PessoaNome>
                </CardTitle>
                <CardDescription className="text-xs">
                  Remessa {r.codigo ?? ""} · {r.diarias.length} diária(s)
                  {r.situacao === "reenviada" ? " · reenviada depois de corrigida" : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                <ul className="grid gap-1 text-sm">
                  {r.diarias.map((d) => (
                    <li key={d.id} className="flex justify-between gap-2">
                      <span className="min-w-0">
                        {d.tipoNome ?? "Diária"}
                        {d.quantidade ? ` × ${d.quantidade}` : ""}
                        {d.data_inicio ? ` · ${formatarData(d.data_inicio)}` : ""}
                      </span>
                      <span className="tabular-nums">{formatarMoeda((d.valor_total ?? 0) + d.valorDespesas)}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  href={
                    r.beneficiarioTipo === "diretor"
                      ? `/painel/institucional/diretoria/diarias/remessas/${r.id}`
                      : `/painel/pessoal/diarias/remessas/${r.id}`
                  }
                  className="text-muted-foreground inline-flex min-h-9 items-center gap-1 text-xs underline underline-offset-4"
                >
                  <ExternalLink className="size-3.5" />
                  Ver a remessa, despesas e comprovantes
                </Link>
                <DecisaoRemessaCompacta
                  remessaId={r.id}
                  resumo={`a remessa de diárias de ${r.beneficiarioNome ?? "—"} (${formatarMoeda(r.total)})`}
                />
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      {diarias.avulsas.length > 0 && (
        <section className="mb-6 grid gap-3">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <HandCoins className="text-muted-foreground size-4" />
            Diárias aguardando ({diarias.avulsas.length})
          </h2>
          {diarias.avulsas.map((d) => (
            <Card key={d.id}>
              <CardHeader>
                <CardTitle className="text-base">
                  <PessoaNome nome={d.funcionarioNome} fotoUrl={d.funcionario_id ? fotos.get(d.funcionario_id) : null} size="default">
                    {d.funcionarioNome ?? "—"}
                    {d.valor_total !== null ? ` · ${formatarMoeda(d.valor_total + d.valorDespesas)}` : ""}
                  </PessoaNome>
                </CardTitle>
                <CardDescription className="text-xs">
                  {[d.tipoNome, d.quantidade ? `${d.quantidade} diária${d.quantidade === 1 ? "" : "s"}` : null, d.departamentoNome].filter(Boolean).join(" · ")}
                  {d.data_inicio ? ` · ${formatarData(d.data_inicio)}${d.data_termino && d.data_termino !== d.data_inicio ? ` a ${formatarData(d.data_termino)}` : ""}` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3">
                {d.motivo && <p className="text-sm">{d.motivo}</p>}
                <Link
                  href={d.beneficiarioTipo === "diretor" ? `/painel/institucional/diretoria/diarias/${d.id}` : `/painel/pessoal/diarias/${d.id}`}
                  className="text-muted-foreground inline-flex min-h-9 items-center gap-1 text-xs underline underline-offset-4"
                >
                  <ExternalLink className="size-3.5" />
                  Ver detalhes e despesas
                </Link>
                <DecisaoForm tipo="diaria" id={d.id} resumo={`a diária de ${d.funcionarioNome ?? "—"}`} rotuloVoltar="Reprovar" />
              </CardContent>
            </Card>
          ))}
        </section>
      )}
    </div>
  )
}
