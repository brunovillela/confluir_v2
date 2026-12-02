"use client"

import { useActionState, useState } from "react"
import { CalendarClock, CheckCircle2, Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { formatarDataHora, formatarMoeda, paraCampoDataHora } from "@/lib/formato"

import {
  agendarVisitaAction,
  assumirAction,
  autorizarAction,
  cancelarAction,
  confirmarAction,
  custeioAction,
  cancelarAssinaturaAction,
  dispensarVisitaAction,
  enviarAssinaturaAction,
  gerarTermoAction,
  pagamentoAction,
  recusarAction,
  registrarVisitaAction,
} from "../actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

const SELECT =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

function Aviso({ estado }: { estado: { erro?: string; ok?: string } }) {
  if (estado.erro) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  }
  if (estado.ok) {
    return (
      <Alert variant="success">
        <AlertDescription>{estado.ok}</AlertDescription>
      </Alert>
    )
  }
  return null
}

export function Assumir({ id }: { id: string }) {
  const [estado, acao, pendente] = useActionState(assumirAction, {})
  const envio1 = useEnvioFormulario(acao, estado)
  return (
    <form action={acao} {...envio1} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      <Aviso estado={estado} />
      <p className="text-muted-foreground text-sm">
        Ninguém assumiu este pedido ainda. Assumir marca seu nome nele e leva
        para análise.
      </p>
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Assumir o pedido
        </Button>
      </div>
    </form>
  )
}

export function Visita({
  id,
  visita,
  responsaveis,
  podeGerir,
}: {
  id: string
  visita: {
    exigida: boolean
    facultativa: boolean
    dispensada: boolean
    agendadaEm: string | null
    responsavelNome: string | null
    responsavelId: string | null
    realizadaEm: string | null
    parecer: string | null
    participante: string | null
  }
  responsaveis: { id: string; nome: string; vinculo: string }[]
  podeGerir: boolean
}) {
  const [agenda, agendar, agendando] = useActionState(agendarVisitaAction, {})
  const envio2 = useEnvioFormulario(agendar, agenda)
  const [registro, registrar, registrando] = useActionState(registrarVisitaAction, {})
  const envio3 = useEnvioFormulario(registrar, registro)
  // Guarda a data que está sendo remarcada: quando ela muda, o formulário fecha.
  const [remarcando, setRemarcando] = useState<string | null>(null)
  const formAgendar = (
    <form action={agendar} {...envio2} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <Aviso estado={agenda} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="quando">Data e hora *</Label>
          <Input
            id="quando"
            name="quando"
            type="datetime-local"
            required
            defaultValue={paraCampoDataHora(visita.agendadaEm)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="responsavel">Responsável</Label>
          <select
            id="responsavel"
            name="responsavel"
            className={SELECT}
            defaultValue={visita.responsavelId ?? ""}
          >
            <option value="">A definir</option>
            {responsaveis.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome} — {r.vinculo}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {visita.agendadaEm && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setRemarcando(null)}>
            Voltar
          </Button>
        )}
        <Button type="submit" size="sm" disabled={agendando}>
          {agendando && <Loader2 className="animate-spin" />}
          {visita.agendadaEm ? "Remarcar e avisar" : "Agendar e avisar"}
        </Button>
      </div>
    </form>
  )

  if (visita.dispensada && !visita.agendadaEm) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Visita técnica</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm">
            Dispensada para este espaço.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Visita técnica</CardTitle>
          <Badge variant="outline" className={visita.exigida ? "border-warning/40 text-warning-fg" : "text-muted-foreground"}>
            {visita.exigida ? "obrigatória" : "facultativa"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        {visita.realizadaEm ? (
          <div className="grid gap-1 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="text-success size-4" />
              Realizada em {formatarDataHora(visita.realizadaEm)}
            </p>
            <p className="text-muted-foreground text-xs">
              {visita.participante
                ? `Compareceu: ${visita.participante}`
                : "Sem registro de quem compareceu"}
              {visita.responsavelNome
                ? ` · acompanhou: ${visita.responsavelNome}`
                : ""}
            </p>
            {visita.parecer && (
              <p className="mt-1 whitespace-pre-line">{visita.parecer}</p>
            )}
          </div>
        ) : visita.agendadaEm ? (
          <>
            <p className="text-sm">
              Agendada para <strong>{formatarDataHora(visita.agendadaEm)}</strong>
              {visita.responsavelNome ? ` · ${visita.responsavelNome}` : ""}
            </p>
            {podeGerir &&
              (remarcando === visita.agendadaEm ? (
                formAgendar
              ) : (
                <>
                  {agenda.ok && <Aviso estado={agenda} />}
                  <div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setRemarcando(visita.agendadaEm)}
                    >
                      <CalendarClock />
                      Remarcar
                    </Button>
                  </div>
                </>
              ))}
            {podeGerir && remarcando !== visita.agendadaEm && (
              <form action={registrar} {...envio3} className="grid gap-2">
                <input type="hidden" name="id" value={id} />
                <Aviso estado={registro} />
                <div className="grid gap-1.5">
                  <Label htmlFor="participante">
                    Quem compareceu pelo solicitante *
                  </Label>
                  <Input
                    id="participante"
                    name="participante"
                    required
                    placeholder="Nome de quem veio ver o espaço"
                  />
                  <p className="text-muted-foreground text-xs">
                    A visita é obrigação de quem recebe o espaço: é nela que se
                    resolve tudo que precisa ser acertado.
                  </p>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="parecer">O que ficou acertado</Label>
                  <Textarea
                    id="parecer"
                    name="parecer"
                    rows={3}
                    placeholder="Acessos, energia, som, limpeza, o que o solicitante providencia…"
                  />
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={registrando}>
                    {registrando && <Loader2 className="animate-spin" />}
                    Registrar visita realizada
                  </Button>
                </div>
              </form>
            )}
          </>
        ) : (
          podeGerir && formAgendar
        )}
        {/* Fora do formulário acima: <form> dentro de <form> é inválido, e o
            navegador descarta o interno — o botão acabaria submetendo o outro. */}
        {podeGerir && visita.facultativa && !visita.agendadaEm && !visita.realizadaEm && (
          <div className="flex justify-end">
            <ButtonDispensar id={id} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ButtonDispensar({ id }: { id: string }) {
  return (
    <form action={dispensarVisitaAction}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="outline" size="sm">
        Dispensar a visita
      </Button>
    </form>
  )
}

export function Autorizacao({
  id,
  autorizacao,
  podeAutorizar,
}: {
  id: string
  autorizacao: {
    situacao: "pendente" | "autorizada" | "negada"
    porNome: string | null
    em: string | null
    parecer: string | null
  }
  podeAutorizar: boolean
}) {
  const [estado, acao, pendente] = useActionState(autorizarAction, {})
  const envio4 = useEnvioFormulario(acao, estado)
  const decidida = autorizacao.situacao !== "pendente"

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Autorização</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {decidida ? (
          <div className="grid gap-1 text-sm">
            <p className="flex items-center gap-2 font-medium">
              <Badge
                variant="outline"
                className={
                  autorizacao.situacao === "autorizada"
                    ? "border-success/40 text-success-fg"
                    : "border-destructive/40 text-destructive"
                }
              >
                {autorizacao.situacao === "autorizada" ? "Autorizada" : "Negada"}
              </Badge>
              {autorizacao.porNome && (
                <span className="text-muted-foreground text-xs">
                  por {autorizacao.porNome} · {formatarDataHora(autorizacao.em)}
                </span>
              )}
            </p>
            {autorizacao.parecer && (
              <p className="whitespace-pre-line">{autorizacao.parecer}</p>
            )}
          </div>
        ) : !podeAutorizar ? (
          <p className="text-muted-foreground text-sm">
            Aguardando a avaliação de quem tem a permissão de autorizar.
          </p>
        ) : (
          <form action={acao} {...envio4} className="grid gap-2">
            <input type="hidden" name="id" value={id} />
            <Aviso estado={estado} />
            <div className="grid gap-1.5">
              <Label htmlFor="parecer_aut">Parecer</Label>
              <Textarea
                id="parecer_aut"
                name="parecer"
                rows={3}
                placeholder="Obrigatório ao negar — o texto vai para o solicitante."
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="submit"
                name="decisao"
                value="negada"
                variant="outline"
                size="sm"
                disabled={pendente}
              >
                Negar
              </Button>
              <Button type="submit" name="decisao" value="autorizada" size="sm" disabled={pendente}>
                {pendente && <Loader2 className="animate-spin" />}
                Autorizar
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  )
}

export function Custeio({
  id,
  custeio,
  podeGerir,
}: {
  id: string
  custeio: {
    valor: number | null
    observacao: string | null
    pagoEm: string | null
    itens: { id: string; descricao: string | null; valor: number }[]
  }
  podeGerir: boolean
}) {
  const [estado, acao, pendente] = useActionState(custeioAction, {})
  const envio5 = useEnvioFormulario(acao, estado)
  const linhas =
    custeio.itens.length > 0
      ? custeio.itens
      : [{ id: "novo-1", descricao: "", valor: 0 }]

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Custeio</CardTitle>
          {custeio.pagoEm && (
            <Badge variant="outline" className="border-success/40 text-success-fg">
              pago em {formatarDataHora(custeio.pagoEm)}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        {!podeGerir ? (
          <p className="text-sm">
            {custeio.valor === null
              ? "Sem custeio lançado."
              : `Total ${formatarMoeda(custeio.valor)}`}
          </p>
        ) : (
          <form action={acao} {...envio5} className="grid gap-3">
            <input type="hidden" name="id" value={id} />
            <Aviso estado={estado} />
            <div className="grid gap-2">
              {linhas.map((i, n) => (
                <div key={i.id} className="flex flex-wrap items-end gap-2">
                  <div className="grid min-w-48 flex-1 gap-1.5">
                    <Label htmlFor={`d${n}`}>Item</Label>
                    <Input
                      id={`d${n}`}
                      name="item_descricao"
                      defaultValue={i.descricao ?? ""}
                      placeholder="Limpeza, som, segurança…"
                    />
                  </div>
                  <div className="grid w-36 gap-1.5">
                    <Label htmlFor={`v${n}`}>Valor (R$)</Label>
                    <Input
                      id={`v${n}`}
                      name="item_valor"
                      type="number"
                      step="0.01"
                      min={0}
                      defaultValue={i.valor || ""}
                    />
                  </div>
                </div>
              ))}
              {/* Uma linha em branco a mais, para acrescentar sem recarregar. */}
              <div className="flex flex-wrap items-end gap-2">
                <div className="grid min-w-48 flex-1 gap-1.5">
                  <Label htmlFor="d-novo">Novo item</Label>
                  <Input id="d-novo" name="item_descricao" placeholder="—" />
                </div>
                <div className="grid w-36 gap-1.5">
                  <Label htmlFor="v-novo">Valor (R$)</Label>
                  <Input id="v-novo" name="item_valor" type="number" step="0.01" min={0} />
                </div>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="observacao">Observação</Label>
              <Input
                id="observacao"
                name="observacao"
                defaultValue={custeio.observacao ?? ""}
                placeholder="Prazo, forma de pagamento…"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">
                {custeio.valor === null
                  ? "Sem custeio"
                  : `Total ${formatarMoeda(custeio.valor)}`}
              </span>
              <Button type="submit" size="sm" disabled={pendente}>
                {pendente && <Loader2 className="animate-spin" />}
                Salvar custeio
              </Button>
            </div>
          </form>
        )}
        {/* Fora do formulário do custeio — form aninhado é descartado pelo
            navegador, e o clique iria parar no formulário de cima. */}
        {podeGerir &&
          custeio.valor !== null &&
          custeio.valor > 0 &&
          !custeio.pagoEm && (
            <div className="flex justify-end">
              <MarcarPago id={id} />
            </div>
          )}
      </CardContent>
    </Card>
  )
}

function MarcarPago({ id }: { id: string }) {
  return (
    <form action={pagamentoAction}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="outline" size="sm">
        Marcar como pago
      </Button>
    </form>
  )
}

export function Fechamento({
  id,
  pendencias,
  encerrado,
  podeGerir,
}: {
  id: string
  pendencias: string[]
  encerrado: boolean
  podeGerir: boolean
}) {
  const [conf, confirmar, confirmando] = useActionState(confirmarAction, {})
  const envio9 = useEnvioFormulario(confirmar, conf)
  const [rec, recusar, recusando] = useActionState(recusarAction, {})
  const envio6 = useEnvioFormulario(recusar, rec)
  const [can, cancelar, cancelando] = useActionState(cancelarAction, {})
  const envio7 = useEnvioFormulario(cancelar, can)
  if (!podeGerir || encerrado) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Fechamento</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Aviso estado={conf} />
        <Aviso estado={rec} />
        <Aviso estado={can} />
        {pendencias.length > 0 ? (
          <Alert variant="warning">
            <AlertDescription>
              Para confirmar a cessão, falta: {pendencias.join("; ")}.
            </AlertDescription>
          </Alert>
        ) : (
          <form action={confirmar} {...envio9}>
            <input type="hidden" name="id" value={id} />
            <Button type="submit" disabled={confirmando}>
              {confirmando && <Loader2 className="animate-spin" />}
              Confirmar a cessão
            </Button>
          </form>
        )}

        <div className="grid gap-2 border-t pt-3 sm:grid-cols-2">
          <form action={recusar} {...envio6} className="grid gap-1.5">
            <input type="hidden" name="id" value={id} />
            <Label htmlFor="motivo_rec">Recusar — motivo</Label>
            <Input id="motivo_rec" name="motivo" placeholder="Vai para o solicitante" />
            <Button type="submit" variant="outline" size="sm" disabled={recusando}>
              Recusar pedido
            </Button>
          </form>
          <form action={cancelar} {...envio7} className="grid gap-1.5">
            <input type="hidden" name="id" value={id} />
            <Label htmlFor="motivo_can">Cancelar — motivo</Label>
            <Input id="motivo_can" name="motivo" placeholder="Opcional" />
            <Button type="submit" variant="ghost" size="sm" disabled={cancelando}>
              Cancelar pedido
            </Button>
          </form>
        </div>
      </CardContent>
    </Card>
  )
}

export function Termo({
  id,
  termo,
  exigido,
  podeGerir,
}: {
  id: string
  termo: {
    texto: string | null
    codigo: string | null
    geradoEm: string | null
    /** Assinado pelas duas partes: não se gera de novo. */
    assinadoEm?: string | null
  }
  exigido: boolean
  podeGerir: boolean
}) {
  const [estado, gerar, gerando] = useActionState(gerarTermoAction, {})
  if (!exigido) return null

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Termo de cessão</CardTitle>
          {termo.codigo && (
            <Badge variant="outline" className="font-mono text-xs">
              versão {termo.codigo}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Aviso estado={estado} />
        {termo.texto ? (
          <>
            <p className="text-muted-foreground text-xs">
              Gerado em {formatarDataHora(termo.geradoEm)} — o texto abaixo está
              congelado nesta cessão.
            </p>
            <pre className="bg-muted/40 max-h-80 overflow-auto rounded-md p-3 text-xs whitespace-pre-wrap">
              {termo.texto}
            </pre>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href={`/painel/espacos/pedidos/${id}/termo`} target="_blank" rel="noreferrer">
                  Baixar PDF
                </a>
              </Button>
              {podeGerir && !termo.assinadoEm && (
                <form action={gerar}>
                  <input type="hidden" name="id" value={id} />
                  <Button type="submit" variant="ghost" size="sm" disabled={gerando}>
                    {gerando && <Loader2 className="animate-spin" />}
                    Gerar de novo
                  </Button>
                </form>
              )}
            </div>
          </>
        ) : podeGerir ? (
          <form action={gerar} className="grid gap-2">
            <input type="hidden" name="id" value={id} />
            <p className="text-muted-foreground text-sm">
              O termo é montado a partir do modelo em vigor, com os dados deste
              pedido: período, montagem, responsáveis, exigências e custeio.
            </p>
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={gerando}>
                {gerando && <Loader2 className="animate-spin" />}
                Gerar o termo
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-muted-foreground text-sm">Termo ainda não gerado.</p>
        )}
      </CardContent>
    </Card>
  )
}

export function Assinatura({
  id,
  assinaturas,
  assinadoEm,
  sugestao,
  podeGerir,
}: {
  id: string
  assinaturas: {
    id: string
    nome: string | null
    email: string | null
    papel: "cedente" | "concessionario"
    situacao: string
    assinadoEm: string | null
    certificado: string | null
    motivoRecusa: string | null
  }[]
  assinadoEm: string | null
  sugestao: { concessionarioNome: string; concessionarioEmail: string }
  podeGerir: boolean
}) {
  const [estado, enviar, enviando] = useActionState(enviarAssinaturaAction, {})
  const envio8 = useEnvioFormulario(enviar, estado)
  const pendentes = assinaturas.filter((a) => a.situacao === "pendente")
  const recusada = assinaturas.find((a) => a.situacao === "recusado")

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Assinatura do termo</CardTitle>
          {assinadoEm && (
            <Badge variant="outline" className="border-success/40 text-success-fg">
              assinado pelas duas partes
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Aviso estado={estado} />

        {assinaturas.length > 0 && (
          <ul className="grid gap-1.5">
            {assinaturas.map((a) => (
              <li key={a.id} className="rounded-md border p-2 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {a.papel === "cedente" ? "Cedente" : "Concessionário"}
                  </span>
                  <span>{a.nome ?? "—"}</span>
                  <Badge
                    variant="outline"
                    className={
                      a.situacao === "assinado"
                        ? "border-success/40 text-success-fg"
                        : a.situacao === "recusado"
                          ? "border-destructive/40 text-destructive"
                          : "text-muted-foreground"
                    }
                  >
                    {a.situacao}
                  </Badge>
                </p>
                <p className="text-muted-foreground text-xs">
                  {a.email}
                  {a.assinadoEm ? ` · assinou em ${formatarDataHora(a.assinadoEm)}` : ""}
                  {a.certificado && a.situacao === "assinado" ? ` · ${a.certificado}` : ""}
                  {a.motivoRecusa ? ` · recusou: ${a.motivoRecusa}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}

        {recusada && (
          <Alert variant="warning">
            <AlertDescription>
              Uma das partes recusou. Ajuste o que for preciso, gere o termo de
              novo e envie outra vez.
            </AlertDescription>
          </Alert>
        )}

        {podeGerir && !assinadoEm && (
          <form action={enviar} {...envio8} className="grid gap-3 rounded-md border p-3">
            <input type="hidden" name="id" value={id} />
            <p className="text-muted-foreground text-sm">
              O <strong>cedente</strong> assina primeiro; só então o link vai
              para o concessionário. Enviar de novo cancela os links anteriores.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="cedente_nome">Quem assina pela entidade *</Label>
                <Input id="cedente_nome" name="cedente_nome" required />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cedente_email">E-mail *</Label>
                <Input id="cedente_email" name="cedente_email" type="email" required />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="concessionario_nome">Quem assina pelo solicitante *</Label>
                <Input
                  id="concessionario_nome"
                  name="concessionario_nome"
                  required
                  defaultValue={sugestao.concessionarioNome}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="concessionario_email">E-mail *</Label>
                <Input
                  id="concessionario_email"
                  name="concessionario_email"
                  type="email"
                  required
                  defaultValue={sugestao.concessionarioEmail}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={enviando}>
                {enviando && <Loader2 className="animate-spin" />}
                {assinaturas.length > 0 ? "Enviar de novo" : "Enviar para assinatura"}
              </Button>
            </div>
          </form>
        )}
        {podeGerir && pendentes.length > 0 && !assinadoEm && (
          <div className="flex justify-end">
            <form action={cancelarAssinaturaAction}>
              <input type="hidden" name="id" value={id} />
              <Button type="submit" variant="ghost" size="sm">
                Cancelar a assinatura pendente
              </Button>
            </form>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
