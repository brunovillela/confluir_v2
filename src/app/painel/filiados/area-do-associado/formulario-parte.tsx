"use client"

import { startTransition, useActionState, useEffect, useState } from "react"
import Link from "next/link"
import { CircleDot, Loader2, RotateCcw, Save } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { marcarParteAlterada } from "@/lib/area-do-associado-alteracoes"
import { type EstadoForm } from "@/lib/contas"
import {
  definicaoDaParte,
  estadosPermitidos,
  mensagemDaSituacao,
  parteMudou,
  ROTULO_ESTADO_PARTE,
  type ChaveParte,
  type DefinicaoParte,
  type EstadoParte,
  type OpcaoParte,
} from "@/lib/portal-partes-constantes"
import { cn } from "@/lib/utils"
import { juntarComE, oQuePassaASerPedido, type ConfigDasExigencias } from "@/app/portal/primeiro-acesso/regras"

import { salvarParteAction } from "./actions"

export type ValorOpcao = boolean | string | number | string[]

/** O que está gravado para a parte, já pronto para o formulário. */
export type InicialParte = {
  /** O que vale hoje (com a volta automática já alcançada, "habilitada"). */
  estado: EstadoParte
  mensagem: string | null
  /** Só quando ainda está por vir (data passada não volta ao campo). */
  retornoPrevisto: string | null
  opcoes: Record<string, ValorOpcao>
}

/** Cor da escolha marcada: a mesma do selo de cada estado. */
const COR_ESCOLHA: Record<EstadoParte, string> = {
  habilitada: "has-[:checked]:border-success/50 has-[:checked]:bg-success/10",
  suspensa: "has-[:checked]:border-warning/50 has-[:checked]:bg-warning/10",
  desabilitada: "has-[:checked]:border-destructive/50 has-[:checked]:bg-destructive/5",
}

function efeitoDoEstado(def: DefinicaoParte, estado: EstadoParte): string {
  if (estado === "suspensa") return def.efeitoSuspensa ?? ""
  if (estado === "desabilitada") return def.efeitoDesabilitada ?? ""
  return def.chave === "portal"
    ? "O portal funciona normalmente, com cada parte no estado escolhido abaixo."
    : "Funciona normalmente para o associado."
}

/**
 * O que o primeiro acesso precisa saber de fora do próprio cartão para dizer
 * o que uma mudança passa a pedir: Meu cadastro (o que o associado pode
 * alterar) e se há termo com texto em vigor.
 */
export type RegraDoPortao = {
  cadastro: ConfigDasExigencias["partes"]["cadastro"]
  temTermo: boolean
}

/** As opções do cartão do Primeiro acesso no formato da régua do portão. */
function configDoPortao(opcoes: Record<string, ValorOpcao>, cadastro: RegraDoPortao["cadastro"]): ConfigDasExigencias {
  const campos = opcoes.campos_obrigatorios
  return {
    partes: {
      // A pergunta fala do que vale com o portal aberto (oQuePassaASerPedido força isso).
      portal: { estado: "habilitada" },
      primeiro_acesso: {
        opcoes: {
          exigir: opcoes.exigir === true,
          exigir_termo: opcoes.exigir_termo === true,
          campos_obrigatorios: Array.isArray(campos) ? campos : [],
        },
      },
      cadastro,
    },
  }
}

function Recado({ erro, ok }: { erro?: string; ok?: string }) {
  if (!erro && !ok) return null
  return (
    <Alert variant={erro ? "destructive" : "success"}>
      <AlertDescription className="text-sm">{erro ?? ok}</AlertDescription>
    </Alert>
  )
}

/**
 * Uma parte do portal: o estado (só os que a parte admite), o aviso ao
 * associado e a volta automática quando não está habilitada, e as opções do
 * catálogo. Aviso e volta ficam só ESCONDIDOS quando a parte está habilitada
 * — continuam no formulário, então trocar de estado não perde o que foi
 * escrito (molde da Condicao em direitos/condicoes-hospedagem.tsx).
 */
export function FormularioParte({
  chave,
  inicial,
  amanha,
  ultimaAlteracao,
  versao,
  portalPausado = false,
  regraDoPortao,
  historico = null,
  disponivel,
  lida = true,
}: {
  chave: ChaveParte
  inicial: InicialParte
  /** AAAA-MM-DD de amanhã em São Paulo (vem do servidor: relógio no render é impuro). */
  amanha: string
  /** "Última alteração: … por …", ou null quando nunca foi gravada. */
  ultimaAlteracao: string | null
  /**
   * Todas as alterações desta parte na Auditoria (link já filtrado), só para
   * quem tem acesso a ela e só quando a parte já foi gravada; senão, null.
   */
  historico?: string | null
  /**
   * Só no Primeiro acesso: o que vem de fora do cartão para a confirmação de
   * "Pedir mais no primeiro acesso?" (Meu cadastro e o termo em vigor).
   */
  regraDoPortao?: RegraDoPortao
  /**
   * Quando a parte foi gravada pela última vez ("" = nunca), como a página a
   * leu. Vai num campo oculto: salvar recusa se outra pessoa gravou a parte
   * depois — o formulário inteiro (estado, aviso, opções) iria por cima.
   */
  versao: string
  /** Só no Primeiro acesso: com o portal em consulta ou fora do ar, nada é pedido. */
  portalPausado?: boolean
  /** false: falta rodar o SQL — dá para ver, não para salvar. */
  disponivel: boolean
  /**
   * false: a leitura da configuração falhou e o formulário mostra o padrão —
   * salvar gravaria por cima do que está guardado, então não salva.
   */
  lida?: boolean
}) {
  const def: DefinicaoParte = definicaoDaParte(chave)
  const permitidos = estadosPermitidos(def)
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(salvarParteAction, {})
  const [escolhido, setEscolhido] = useState<EstadoParte>(inicial.estado)
  const [valores, setValores] = useState<Record<string, ValorOpcao>>(inicial.opcoes)
  // Aviso e volta seguem não controlados (defaultValue); o estado só acompanha
  // o que foi digitado, para saber se há alteração por salvar.
  const [mensagem, setMensagem] = useState(inicial.mensagem ?? "")
  const [retorno, setRetorno] = useState(inicial.retornoPrevisto ?? "")

  // Alteração por salvar (são 21 cartões numa página só): marca ao lado do
  // Salvar e pergunta antes de fechar ou recarregar (beforeunload). A
  // navegação dentro do sistema não dispara o beforeunload: o cartão se
  // registra (area-do-associado-alteracoes.ts), e a página pergunta antes de
  // sair por um link (GuardaDeSaida) e segura o "Ver como o associado".
  // Depois de salvar, a página revalidada traz o novo `inicial`, e a marca
  // some. Aviso e volta só contam fora de "Habilitada" — habilitada, a
  // gravação os descarta. É a mesma regra da gravação (parteMudou): sem
  // mudança, o Salvar fica apagado, e o servidor também não regrava (o autor
  // da última alteração não troca).
  const alterado = parteMudou(chave, inicial, {
    estado: escolhido,
    mensagem,
    retornoPrevisto: retorno,
    opcoes: valores,
  })
  useEffect(() => {
    if (!alterado) return
    const aoSair = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", aoSair)
    return () => window.removeEventListener("beforeunload", aoSair)
  }, [alterado])
  // A mesma condição da marca "Alterações não salvas": sem a configuração
  // lida, o cartão não salva, e perguntar não teria o que proteger.
  useEffect(() => {
    marcarParteAlterada(chave, alterado && disponivel && lida)
    return () => marcarParteAlterada(chave, false)
  }, [chave, alterado, disponivel, lida])

  const id = (campo: string) => `parte-${chave}-${campo}`
  const invalido = (campo: string) => estado.erro !== undefined && estado.campo === campo
  const mudar = (opcao: string, valor: ValorOpcao) => setValores((v) => ({ ...v, [opcao]: valor }))
  const padraoDoAviso = mensagemDaSituacao(chave, { estado: escolhido, mensagem: null, retornoPrevisto: null })

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        // Pergunta só na passagem para o estado que tira a parte (ou o portal) do ar.
        if (escolhido !== inicial.estado) {
          if (escolhido === "desabilitada") {
            confirmarEnvio(e, {
              titulo: chave === "portal" ? "Tirar o portal do ar?" : `Desabilitar ${def.titulo}?`,
              descricao: def.efeitoDesabilitada ?? "",
              confirmar: chave === "portal" ? "Tirar do ar" : "Desabilitar",
              destrutivo: true,
            })
          } else if (escolhido === "suspensa" && chave === "portal") {
            confirmarEnvio(e, {
              titulo: "Pôr o portal em modo de consulta?",
              descricao: def.efeitoSuspensa ?? "",
              confirmar: "Pôr em consulta",
            })
          }
        } else if (chave === "primeiro_acesso" && valores.exigir === true && inicial.opcoes.exigir === false) {
          // Ligar o portão alcança a base inteira de uma vez.
          confirmarEnvio(e, {
            titulo: "Exigir o primeiro acesso?",
            descricao: `Todos os associados com pendência — o termo em vigor a aceitar ou um dado obrigatório em falta — passarão pela tela do primeiro acesso ao entrar no portal ou ao abrir outra área dele, inclusive quem já está com ele aberto.${
              portalPausado ? " Com o portal em modo de consulta ou fora do ar, nada é pedido até ele ser habilitado." : ""
            }`,
            confirmar: "Exigir",
          })
        } else if (
          chave === "primeiro_acesso" &&
          regraDoPortao &&
          inicial.opcoes.exigir === true &&
          valores.exigir === true
        ) {
          // Com o portão já ligado, religar o termo ou acrescentar um dado
          // obrigatório também alcança a base inteira. Mudança que só tira
          // exigência não pergunta.
          const novos = oQuePassaASerPedido(
            configDoPortao(inicial.opcoes, regraDoPortao.cadastro),
            configDoPortao(valores, regraDoPortao.cadastro),
            regraDoPortao.temTermo
          )
          if (novos.length > 0) {
            confirmarEnvio(e, {
              titulo: "Pedir mais no primeiro acesso?",
              descricao: `Passa a ser pedido: ${juntarComE(novos)}. Quem ainda não cumpre passará pela tela do primeiro acesso ao entrar no portal ou ao abrir outra área dele, inclusive quem já está com ele aberto.${
                portalPausado ? " Com o portal em modo de consulta ou fora do ar, nada é pedido até ele ser habilitado." : ""
              }`,
              confirmar: "Salvar",
            })
          }
        }
        if (e.defaultPrevented) return
        // Envio pela transição, não por `action={…}`: o React 19 reinicia o
        // formulário depois de uma action de <form>, e os rádios e caixas
        // (controlados pelo estado) voltariam ao valor da primeira renderização
        // — salvar de novo sem perceber desfaria a mudança (visto no demo).
        e.preventDefault()
        const dados = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter)
        startTransition(() => formAction(dados))
      }}
    >
      <input type="hidden" name="parte" value={chave} />
      {/* Da prop, não de estado: acompanha a página revalidada depois de salvar. */}
      <input type="hidden" name="versao" value={versao} />

      {permitidos.length > 1 ? (
        <fieldset className="grid gap-2" aria-invalid={invalido("estado") || undefined}>
          <legend className="mb-2 text-sm font-medium">Como a parte fica</legend>
          <div className="grid gap-2 lg:grid-cols-3">
            {permitidos.map((e) => (
              <label
                key={e}
                className={cn(
                  "hover:bg-muted/50 flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors",
                  COR_ESCOLHA[e],
                  invalido("estado") && "border-destructive"
                )}
              >
                <input
                  type="radio"
                  name="estado"
                  value={e}
                  className="mt-0.5 size-4 shrink-0"
                  checked={escolhido === e}
                  onChange={() => setEscolhido(e)}
                />
                <span className="text-sm">
                  <span className="font-medium">{ROTULO_ESTADO_PARTE[e]}</span>
                  <span className="text-muted-foreground mt-0.5 block text-xs">{efeitoDoEstado(def, e)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <input type="hidden" name="estado" value="habilitada" />
      )}

      {permitidos.length > 1 && (
        <div hidden={escolhido === "habilitada"} className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <div className="grid content-start gap-1.5">
            <Label htmlFor={id("mensagem")}>Mensagem ao associado (opcional)</Label>
            <Textarea
              id={id("mensagem")}
              name="mensagem"
              rows={2}
              maxLength={600}
              defaultValue={inicial.mensagem ?? ""}
              onChange={(e) => setMensagem(e.target.value)}
              placeholder={padraoDoAviso}
            />
            <p className="text-muted-foreground text-xs">
              Em branco, o associado lê o texto de exemplo do campo. A data da volta, quando houver, entra no
              fim sozinha.
            </p>
          </div>
          <div className="grid content-start gap-1.5">
            <Label htmlFor={id("retorno")}>Volta automaticamente em</Label>
            <Input
              id={id("retorno")}
              name="retorno_previsto"
              type="date"
              min={amanha}
              defaultValue={inicial.retornoPrevisto ?? ""}
              onChange={(e) => setRetorno(e.target.value)}
              aria-invalid={invalido("retorno_previsto") || undefined}
            />
            <p className="text-muted-foreground text-xs">
              Opcional: volta à 0h do dia escolhido (horário de Brasília). Sem data, fica assim até alguém mudar.
            </p>
          </div>
        </div>
      )}

      {def.opcoes.length > 0 && (
        <div className="grid gap-4 border-t pt-4">
          <p className="text-sm font-medium">Opções</p>
          {def.opcoes.map((o) => (
            <CampoOpcao
              key={o.chave}
              opcao={o}
              idCampo={id(o.chave)}
              valor={valores[o.chave] ?? o.padrao}
              invalido={invalido(`opcao.${o.chave}`)}
              aoMudar={(v) => mudar(o.chave, v)}
            />
          ))}
        </div>
      )}

      <Recado erro={estado.erro} ok={estado.ok} />

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-muted-foreground text-xs">
          {/* !disponivel: falta a tabela portal_partes nesta instalação
              (esquemaAusente na leitura). A tela não cita banco nem tabela. */}
          {!disponivel
            ? "Salvar fica disponível quando a Área do associado for ativada nesta instalação."
            : !lida
              ? "Não foi possível ler o que está gravado: recarregue a página para salvar."
              : (ultimaAlteracao ??
                (chave === "primeiro_acesso"
                  ? "Nunca alterada: vale o padrão, com o primeiro acesso já exigido."
                  : "Nunca alterada: vale o padrão, como sempre foi."))}
          {historico && disponivel && lida && (
            <>
              {" · "}
              <Link href={historico} className="text-foreground underline underline-offset-2">
                Ver histórico
              </Link>
            </>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {alterado && disponivel && lida && (
            <span role="status" className="text-warning-fg flex items-center gap-1.5 text-xs font-medium">
              <CircleDot aria-hidden className="size-3.5" />
              Alterações não salvas
            </span>
          )}
          <Button type="submit" size="sm" disabled={pendente || !disponivel || !lida || !alterado}>
            {pendente ? <Loader2 className="animate-spin" /> : <Save />}
            Salvar<span className="sr-only"> {def.titulo}</span>
          </Button>
        </div>
      </div>
    </form>
  )
}

/** Um campo de opção, montado pelo tipo do catálogo (`opcao.<chave>`). */
function CampoOpcao({
  opcao: o,
  idCampo,
  valor,
  invalido,
  aoMudar,
}: {
  opcao: OpcaoParte
  idCampo: string
  valor: ValorOpcao | readonly string[]
  invalido: boolean
  aoMudar: (v: ValorOpcao) => void
}) {
  const nome = `opcao.${o.chave}`
  const ajuda = o.ajuda ? <p className="text-muted-foreground text-xs">{o.ajuda}</p> : null

  switch (o.tipo) {
    case "booleano":
      return (
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name={nome}
            className="mt-0.5 size-4 shrink-0"
            checked={valor === true}
            onChange={(e) => aoMudar(e.target.checked)}
          />
          <span className="text-sm">
            <span className="font-medium">{o.rotulo}</span>
            {o.ajuda && <span className="text-muted-foreground block text-xs">{o.ajuda}</span>}
          </span>
        </label>
      )

    case "texto": {
      const texto = typeof valor === "string" ? valor : ""
      const restaurar = o.padrao !== "" && texto !== o.padrao
      return (
        <div className="grid gap-1.5">
          <Label htmlFor={idCampo}>{o.rotulo}</Label>
          {o.linhas ? (
            <Textarea
              id={idCampo}
              name={nome}
              rows={o.linhas}
              maxLength={o.max}
              value={texto}
              placeholder={o.placeholder}
              onChange={(e) => aoMudar(e.target.value)}
              aria-invalid={invalido || undefined}
            />
          ) : (
            <Input
              id={idCampo}
              name={nome}
              maxLength={o.max}
              value={texto}
              placeholder={o.placeholder}
              onChange={(e) => aoMudar(e.target.value)}
              aria-invalid={invalido || undefined}
            />
          )}
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0 flex-1">{ajuda}</div>
            <div className="flex shrink-0 items-center gap-3">
              {restaurar && (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs"
                  onClick={() => aoMudar(o.padrao)}
                >
                  <RotateCcw />
                  Texto padrão
                </Button>
              )}
              {o.linhas && (
                <span className="text-muted-foreground text-xs tabular-nums">
                  {texto.length}/{o.max}
                </span>
              )}
            </div>
          </div>
        </div>
      )
    }

    case "numero":
      return (
        <div className="grid gap-1.5">
          <Label htmlFor={idCampo}>{o.rotulo}</Label>
          <div className="flex items-center gap-2">
            <Input
              id={idCampo}
              name={nome}
              type="number"
              inputMode="numeric"
              min={o.min}
              max={o.max}
              step={1}
              className="w-24"
              value={typeof valor === "number" || typeof valor === "string" ? String(valor) : ""}
              onChange={(e) => aoMudar(e.target.value)}
              aria-invalid={invalido || undefined}
            />
            {o.unidade && <span className="text-muted-foreground text-sm">{o.unidade}</span>}
          </div>
          {ajuda}
        </div>
      )

    case "lista": {
      const marcados = new Set(Array.isArray(valor) ? valor : [])
      const cheio = o.max !== undefined && marcados.size >= o.max
      const limite =
        o.min !== undefined && o.max !== undefined
          ? `De ${o.min} a ${o.max}.`
          : o.min !== undefined
            ? `Pelo menos ${o.min}.`
            : o.max !== undefined
              ? `No máximo ${o.max}.`
              : null
      return (
        <fieldset
          className={cn("grid gap-2 rounded-lg border p-3", invalido && "border-destructive")}
          aria-invalid={invalido || undefined}
        >
          <legend className="px-1 text-sm font-medium">{o.rotulo}</legend>
          <div className={cn("grid gap-1.5 sm:grid-cols-2", o.itens.length > 6 && "lg:grid-cols-3")}>
            {o.itens.map((item) => {
              const marcado = marcados.has(item.valor)
              return (
                <label
                  key={item.valor}
                  className={cn(
                    "flex items-center gap-2 rounded px-1.5 py-1 text-sm",
                    !marcado && cheio ? "text-muted-foreground" : "hover:bg-muted/60"
                  )}
                >
                  <input
                    type="checkbox"
                    name={nome}
                    value={item.valor}
                    className="size-4 shrink-0"
                    checked={marcado}
                    disabled={!marcado && cheio}
                    onChange={(e) => {
                      const proximo = new Set(marcados)
                      if (e.target.checked) proximo.add(item.valor)
                      else proximo.delete(item.valor)
                      // Na ordem do catálogo, a mesma em que o portal mostra.
                      aoMudar(o.itens.map((i) => i.valor).filter((v) => proximo.has(v)))
                    }}
                  />
                  {item.rotulo}
                </label>
              )
            })}
          </div>
          <p className="text-muted-foreground text-xs">
            {o.ajuda ?? limite}{" "}
            <span className="tabular-nums">
              ({marcados.size} {marcados.size === 1 ? "marcado" : "marcados"})
            </span>
          </p>
        </fieldset>
      )
    }
  }
}
