import type { Metadata } from "next"
import Link from "next/link"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { EstadoVazio } from "@/components/estado-vazio"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { listarModelos } from "@/lib/db/modelos"
import { listarPessoasAtribuiveis } from "@/lib/db/nucleo"
import { listarFormularios } from "@/lib/db/pedidos"
import { podeAcessar } from "@/lib/permissoes"

import { AbasDemandas } from "../abas-area"
import { LinhaFormulario, NovoFormulario, NovoModelo } from "./modelos-forms"

export const metadata: Metadata = { title: "Modelos e pedidos — Confluir" }

/** Modelos de demanda e de projeto, e os formulários de pedido (Onda 3). */
export default async function ModelosPage() {
  const sessao = await requirePermissao("ferramentas_demandas")
  const [modelos, formularios, pessoas] = await Promise.all([listarModelos(), listarFormularios(), listarPessoasAtribuiveis()])
  const modelosDemanda = modelos.filter((m) => m.tipo === "demanda").map((m) => ({ id: m.id, nome: m.nome }))

  return (
    <>
      <CabecalhoPagina titulo="Modelos e pedidos">
        Modelos montam as tarefas (e os marcos do projeto) de uma vez, com os prazos contados a partir de uma data. Os formulários de
        pedido transformam o pedido de qualquer pessoa do painel numa demanda do setor.
      </CabecalhoPagina>
      <AbasDemandas atual="modelos" editor veAnomalias={podeAcessar(sessao.permissoes, "ferramentas_anomalias")} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardContent className="grid gap-3">
            <NovoModelo
              cabecalho={
                <>
                  <p className="text-sm font-medium">Modelos</p>
                  <p className="text-muted-foreground text-xs">
                    Use em Nova demanda ou em &quot;Aplicar modelo&quot;, na página da demanda ou do projeto. Uma demanda pronta também vira
                    modelo, em &quot;Salvar como modelo&quot;.
                  </p>
                </>
              }
            />
            {modelos.length === 0 ? (
              <EstadoVazio className="py-4">Nenhum modelo ainda.</EstadoVazio>
            ) : (
              <ul className="grid divide-y">
                {modelos.map((m) => {
                  const tarefas = m.itens.filter((i) => i.tipo === "tarefa").length
                  const marcos = m.itens.filter((i) => i.tipo === "marco").length
                  return (
                    <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <Link href={`/painel/ferramentas/demandas/modelos/${m.id}`} className="text-primary font-medium hover:underline">
                        {m.nome}
                      </Link>
                      <span className="text-muted-foreground flex items-center gap-2 text-xs">
                        <Badge variant="outline">{m.tipo === "projeto" ? "Projeto" : "Demanda"}</Badge>
                        {tarefas} tarefa{tarefas === 1 ? "" : "s"}
                        {m.tipo === "projeto" ? ` · ${marcos} marco${marcos === 1 ? "" : "s"}` : ""}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card id="formularios">
          <CardContent className="grid gap-3">
            <NovoFormulario
              pessoas={pessoas}
              modelos={modelosDemanda}
              cabecalho={
                <>
                  <p className="text-sm font-medium">Formulários de pedido</p>
                  <p className="text-muted-foreground text-xs">
                    Aparecem em <Link href="/painel/pedidos" className="underline">Pedidos</Link>, para qualquer pessoa do painel. Cada
                    pedido vira uma demanda de quem recebe; quem pediu é avisado quando ela vai para Feito.
                  </p>
                </>
              }
            />
            {formularios.length === 0 ? (
              <EstadoVazio className="py-4">Nenhum formulário ainda.</EstadoVazio>
            ) : (
              <ul className="grid divide-y">
                {formularios.map((f) => (
                  <LinhaFormulario key={f.id} formulario={f} pessoas={pessoas} modelos={modelosDemanda} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
