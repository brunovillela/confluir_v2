import Link from "next/link"
import { CircleDollarSign } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { SemDesconto } from "@/lib/db/filiacao-inadimplencia"
import { formatarCnpjCpf, formatarData } from "@/lib/formato"
import { MOTIVOS_SEM_DESCONTO, PRAZOS_SEM_DESCONTO } from "@/lib/sem-desconto"

import { encerrarAcompanhamentoAction, registrarAcompanhamentoAction } from "./actions"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Input } from "@/components/ui/input"

const LIMITE = 60
/**
 * "Na relação sem desconto": a empresa lista o filiado com valor zero. Não é
 * falta, mas pede acompanhamento — A acompanhar (sem registro) e Em
 * acompanhamento (motivo e data para rever, como efeito suspensivo).
 */
export function SecaoSemDesconto({
  lista,
  ok,
  erro,
}: {
  lista: SemDesconto[]
  ok?: string
  erro?: string
}) {
  if (lista.length === 0 && !ok && !erro) return null
  const aAcompanhar = lista.filter((s) => !s.acompanhamento)
  const emAcompanhamento = lista.filter((s) => s.acompanhamento)

  return (
    <Card id="sem-desconto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CircleDollarSign className="size-4" />
          Na relação sem desconto
          <Badge variant="outline" className="tabular-nums">
            {lista.length.toLocaleString("pt-BR")}
          </Badge>
        </CardTitle>
        <CardDescription>
          A empresa lista estes filiados na relação com valor zero nos meses mais recentes. Não conta
          como falta: costuma ser afastamento ou licença, mas pode ser desconto suspenso por engano.
          Registre o motivo e quando rever; vencido o prazo, quem continuar sem desconto volta para
          &quot;A acompanhar&quot;.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {ok && (
          <Alert variant="success">
            <AlertDescription>{ok}</AlertDescription>
          </Alert>
        )}
        {erro && (
          <Alert variant="destructive">
            <AlertDescription>{erro}</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-2">
          <p className="text-sm font-medium">
            A acompanhar{" "}
            <span className="text-muted-foreground font-normal tabular-nums">
              ({aAcompanhar.length.toLocaleString("pt-BR")})
            </span>
          </p>
          {aAcompanhar.length === 0 ? (
            <p className="text-muted-foreground text-sm">Todos os casos têm acompanhamento registrado.</p>
          ) : (
            <ul className="divide-y rounded-md border text-sm">
              {aAcompanhar.slice(0, LIMITE).map((s) => (
                <li key={`${s.cpf}-${s.tipo}`} className="grid gap-2 px-3 py-2">
                  <Linha s={s} />
                  <details>
                    <summary className="text-primary w-fit cursor-pointer text-xs font-medium">
                      Registrar acompanhamento
                    </summary>
                    <form action={registrarAcompanhamentoAction} className="mt-2 flex flex-wrap items-center gap-2">
                      <input type="hidden" name="cpf" value={s.cpf} />
                      <SelectNativo name="motivo" required defaultValue="" className="w-auto text-xs md:text-xs" aria-label="Motivo">
                        <option value="" disabled>
                          Motivo…
                        </option>
                        {MOTIVOS_SEM_DESCONTO.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </SelectNativo>
                      <SelectNativo name="dias" defaultValue="90" className="w-auto text-xs md:text-xs" aria-label="Rever em">
                        {PRAZOS_SEM_DESCONTO.map((d) => (
                          <option key={d} value={d}>
                            Rever em {d} dias
                          </option>
                        ))}
                      </SelectNativo>
                      <Input
                        name="observacao"
                        maxLength={200}
                        placeholder="Observação (benefício, previsão de retorno…)"
                        className="text-xs min-w-56 flex-1 md:text-xs"
                      />
                      <Button type="submit" size="sm" variant="outline">
                        Registrar
                      </Button>
                    </form>
                  </details>
                </li>
              ))}
            </ul>
          )}
          {aAcompanhar.length > LIMITE && (
            <p className="text-muted-foreground text-xs">
              Mostrando os {LIMITE} com mais meses sem desconto. Registre estes e a lista mostra os
              seguintes.
            </p>
          )}
        </div>

        {emAcompanhamento.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              Em acompanhamento{" "}
              <span className="text-muted-foreground font-normal tabular-nums">
                ({emAcompanhamento.length.toLocaleString("pt-BR")})
              </span>
            </summary>
            <ul className="mt-2 divide-y rounded-md border text-sm">
              {emAcompanhamento.map((s) => (
                <li key={`${s.cpf}-${s.tipo}`} className="grid gap-1 px-3 py-2">
                  <Linha s={s} />
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant="secondary">{s.acompanhamento!.motivo}</Badge>
                    {s.acompanhamento!.ate && (
                      <span className="text-muted-foreground">rever em {formatarData(s.acompanhamento!.ate)}</span>
                    )}
                    <form action={encerrarAcompanhamentoAction} className="ml-auto">
                      <input type="hidden" name="id" value={s.acompanhamento!.id} />
                      <input type="hidden" name="cpf" value={s.cpf} />
                      <Button type="submit" size="sm" variant="ghost" className="text-xs">
                        Encerrar
                      </Button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  )
}

function Linha({ s }: { s: SemDesconto }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <Link
        href={s.cadastroId ? `/painel/filiados/${s.cadastroId}` : `/painel/filiados/lista?busca=${s.cpf}`}
        className="font-medium underline-offset-2 hover:underline"
      >
        {s.nome ?? "(sem nome)"}
      </Link>
      <span className="text-muted-foreground text-xs tabular-nums">{formatarCnpjCpf(s.cpf)}</span>
      {s.empresas.length > 0 && (
        <span className="text-muted-foreground text-xs">{s.empresas.map((e) => e.nome).join(", ")}</span>
      )}
      <span className="ml-auto text-xs">
        <strong className="tabular-nums">{s.meses.length}</strong> {s.meses.length === 1 ? "mês" : "meses"} sem desconto
        {s.ultimoComValor ? ` · último com desconto: ${s.ultimoComValor}` : " · nenhum com desconto na janela"}
      </span>
    </div>
  )
}
