"use client"

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react"
import { ArrowRight, KeyRound, Loader2, Mail, RotateCw } from "lucide-react"

import { DicaDaCaixa } from "@/components/auth/dica-da-caixa"
import { Turnstile } from "@/components/auth/turnstile"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { textoValidade } from "@/lib/auth-email-constantes"
import { validarCpf } from "@/lib/cpf"
import { mascaraCpf } from "@/lib/mascaras"

import { descritoPor, renovarTurnstile } from "../campos-entrada"
import {
  confirmarCodigoFiliado,
  confirmarCodigoFiliadoSemEmail,
  confirmarCodigoTrabalhador,
  enviarCodigoFiliadoSemEmail,
  enviarCodigoTrabalhador,
  identificarCpf,
  type EstadoAcessoOposicao,
  type EstadoEntradaCpf,
} from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario";

type Estado = EstadoAcessoOposicao

/** Espera para reenviar: a cadência de lib/codigo-acesso.ts (1 código por minuto). */
const ESPERA_REENVIO_S = 60

/**
 * Entrada da Oposição para quem não está logado — PELO CPF (22/11/2026). Antes
 * a pessoa escolhia "Sou filiado" ou "Não sou filiado" e quem se enganava caía
 * no caminho errado; o filiado sem e-mail não tinha saída. Agora digita o CPF
 * e o servidor decide (identificarCpf):
 *  - filiado ativo com e-mail: o código já vai para os e-mails do cadastro;
 *  - filiado ativo sem e-mail: nome, nascimento e um e-mail novo;
 *  - os demais: como trabalhador (nome e e-mail), com o CPF já informado.
 * O formulário do CPF fica montado no caso do filiado (é ele que reenvia o
 * código, com o Turnstile renovado a cada envio).
 */
export function AcessoPorCpf({ voltar }: { voltar?: string } = {}) {
  const [cpf, setCpf] = useState("")
  const [cpfTocado, setCpfTocado] = useState(false)
  const [rota, setRota] = useState<{
    rota: NonNullable<EstadoEntradaCpf["rota"]>
    cpf: string
    aviso?: string
    /** Filiado sem e-mail: a entidade faz o e-mail aguardar a equipe (15/12/2026). */
    aguarda?: boolean
    serie: number
  } | null>(null)
  const [espera, setEspera] = useState(0)
  const formCpf = useRef<HTMLFormElement>(null)
  const [estado, acao, pendente] = useActionState(async (prev: EstadoEntradaCpf, fd: FormData) => {
    const r = await identificarCpf(prev, fd)
    renovarTurnstile(formCpf.current)
    if (r.rota && r.cpf) {
      setRota((a) => ({ rota: r.rota!, cpf: r.cpf!, aviso: r.ok, aguarda: r.aguarda, serie: (a?.serie ?? 0) + 1 }))
      if (r.rota === "filiado") setEspera(ESPERA_REENVIO_S)
    }
    return r
  }, {})
  useEffect(() => {
    if (espera <= 0) return
    const t = window.setTimeout(() => setEspera((s) => s - 1), 1000)
    return () => window.clearTimeout(t)
  }, [espera])
  const erroCpf = erroDoCpf(cpf, cpfTocado)
  const trocar = () => {
    setRota(null)
    setEspera(0)
  }
  // Depois de decidido o caminho, o formulário do CPF só segue visível para o
  // filiado (reenviar o código); nos outros, sai da frente.
  const escondeCpf = rota !== null && rota.rota !== "filiado"

  return (
    <div className="grid gap-4">
      <form
        ref={formCpf}
        action={acao}
        onSubmit={(e) => {
          setCpfTocado(true)
          if (erroDoCpf(cpf, true)) {
            e.preventDefault()
            e.currentTarget.querySelector<HTMLInputElement>('input[name="cpf"]')?.focus()
          }
        }}
        className={escondeCpf ? "hidden" : "grid gap-3"}
      >
        {rota ? (
          <>
            <input type="hidden" name="cpf" value={rota.cpf} />
            <p className="text-sm">
              CPF <strong>{mascaraCpf(rota.cpf)}</strong>{" "}
              <Button type="button" variant="link" size="xs" onClick={trocar} className="h-auto px-0 underline underline-offset-2">
                Trocar CPF
              </Button>
            </p>
          </>
        ) : (
          <CampoCpf
            id="e-cpf"
            rotulo="Seu CPF"
            valor={cpf}
            aoMudar={(v) => {
              setCpf(v)
              if (v.replace(/\D/g, "").length === 11) setCpfTocado(true)
            }}
            aoSair={() => setCpfTocado(true)}
            erro={erroCpf}
            dica="Conferimos no cadastro do sindicato e mostramos o caminho certo para você: filiado ou não, não precisa saber antes."
          />
        )}
        <Mensagens estado={estado} />
        <Turnstile acao="codigo_oposicao" />
        {rota?.rota === "filiado" ? (
          <BotaoPedido enviado pendente={pendente} espera={espera} />
        ) : (
          <Button type="submit" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <ArrowRight />}
            Continuar
          </Button>
        )}
      </form>

      {rota?.rota === "filiado" && (
        <PassoCodigo
          key={rota.serie}
          idPrefixo="f"
          aviso={rota.aviso}
          confirmar={confirmarCodigoFiliado}
          ocultos={{ cpf: rota.cpf, voltar: voltar ?? "" }}
          ajuda={
            <>
              <li>Olhe o e-mail pessoal e também o da empresa, se ele estiver no seu cadastro.</li>
              <li>Não reconhece esses e-mails ou não usa mais? Procure o sindicato para atualizar o cadastro.</li>
            </>
          }
        />
      )}

      {rota && rota.rota !== "filiado" && (
        <div className="grid gap-3">
          <p className="text-sm">
            CPF <strong>{mascaraCpf(rota.cpf)}</strong>{" "}
            <Button type="button" variant="link" size="xs" onClick={trocar} className="h-auto px-0 underline underline-offset-2">
              Trocar CPF
            </Button>
          </p>
          {rota.rota === "filiado_sem_email" ? (
            <>
              <Alert variant="info">
                <AlertDescription>
                  {rota.aguarda
                    ? "Você é filiado, mas o seu cadastro está sem e-mail. Confirme o seu nome completo e a data de nascimento, como estão no cadastro, e informe um e-mail seu para receber o código de acesso. Ele vale só para a Oposição até o sindicato confirmar que é seu; depois disso, passa a ser o e-mail do seu cadastro."
                    : "Você é filiado, mas o seu cadastro está sem e-mail. Confirme o seu nome completo e a data de nascimento, como estão no cadastro, e informe um e-mail seu: ele passa a ser o e-mail do seu cadastro e recebe o código de acesso."}
                </AlertDescription>
              </Alert>
              <FormFiliadoSemEmail key={rota.serie} cpf={rota.cpf} voltar={voltar} />
            </>
          ) : (
            <>
              <Alert variant="info">
                <AlertDescription>
                  Não há filiação ativa com este CPF: siga como trabalhador. Informe o seu nome e um e-mail seu para
                  receber o código.
                </AlertDescription>
              </Alert>
              <FormTrabalhador key={rota.serie} voltar={voltar} cpfFixo={rota.cpf} />
            </>
          )}
        </div>
      )}
    </div>
  )
}

function Mensagens({ estado, id }: { estado: Estado; id?: string }) {
  if (estado.erro) {
    return (
      <Alert id={id} variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  }
  return null
}

/**
 * CPF com máscara e conferência na própria tela (A168): o CPF que não fecha
 * aparece ao completar os 11 números ou ao sair do campo, sem esperar o
 * Turnstile e a volta ao servidor. O valor vai mascarado; as actions limpam.
 */
function CampoCpf({
  id,
  rotulo,
  valor,
  aoMudar,
  aoSair,
  erro,
  dica,
}: {
  id: string
  rotulo: string
  valor: string
  aoMudar: (v: string) => void
  aoSair: () => void
  erro: string | null
  dica?: string
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Input
        id={id}
        name="cpf"
        inputMode="numeric"
        autoComplete="off"
        placeholder="000.000.000-00"
        required
        value={valor}
        onChange={(e) => aoMudar(mascaraCpf(e.target.value))}
        // Campo vazio não vira erro só de passar por ele: o `required` cuida.
        onBlur={() => {
          if (valor) aoSair()
        }}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descritoPor(erro && `${id}-erro`, dica && `${id}-dica`)}
      />
      {erro && (
        <p id={`${id}-erro`} className="text-destructive text-xs">
          {erro}
        </p>
      )}
      {dica && (
        <p id={`${id}-dica`} className="text-muted-foreground text-xs">
          {dica}
        </p>
      )}
    </div>
  )
}

/** Mensagem da conferência local do CPF (null = sem problema ou incompleto). */
function erroDoCpf(cpf: string, completo: boolean): string | null {
  const digitos = cpf.replace(/\D/g, "")
  if (!completo && digitos.length < 11) return null
  if (digitos.length < 11) return "O CPF tem 11 números."
  return validarCpf(digitos) ? null : "Confira o CPF: estes números não formam um CPF válido."
}

/**
 * Passo 2: o código. Abre com o foco no campo (no celular, o teclado sobe e
 * a tela rola até ele), diz para onde o código foi, quanto tempo vale e o
 * que fazer se não chegar (A168). O tamanho do código não é prometido: hoje
 * o Supabase manda 8 dígitos, e as actions aceitam de 6 a 10.
 */
function PassoCodigo({
  idPrefixo,
  aviso,
  confirmar,
  ocultos,
  email,
  ajuda,
}: {
  idPrefixo: string
  aviso: string | undefined
  confirmar: (prev: Estado, fd: FormData) => Promise<Estado>
  ocultos: Record<string, string>
  /** Para onde o código foi, quando a tela pode saber (a dica da caixa). */
  email?: string
  /** Itens a mais do "Não chegou?", próprios de cada aba. */
  ajuda?: ReactNode
}) {
  // Cada pedido aceito monta um passo novo (key): o erro do código anterior
  // não vale para o que acabou de ser pedido.
  const [estado, acao, pendente] = useActionState(confirmar, {})
  const envio2 = useEnvioFormulario(acao, estado);
  const [codigo, setCodigo] = useState("")
  const campo = useRef<HTMLInputElement>(null)

  // Código recusado: o foco volta ao campo, com os dígitos selecionados.
  useEffect(() => {
    if (!estado.erro) return
    campo.current?.focus()
    campo.current?.select()
  }, [estado])

  const idCampo = `${idPrefixo}-token`
  return (
    <form action={acao} {...envio2} className="grid gap-3 border-t pt-4">
      {Object.entries(ocultos).map(([nome, valor]) => (
        <input key={nome} type="hidden" name={nome} value={valor} />
      ))}
      {aviso && (
        <Alert variant="info">
          <Mail />
          <AlertDescription>{aviso}</AlertDescription>
        </Alert>
      )}
      {email && <DicaDaCaixa email={email} />}
      <Mensagens id={`${idCampo}-erro`} estado={estado} />
      <div className="grid gap-1.5">
        <Label htmlFor={idCampo}>Código recebido por e-mail</Label>
        <Input
          ref={campo}
          id={idCampo}
          name="token"
          inputMode="numeric"
          autoComplete="one-time-code"
          minLength={6}
          maxLength={10}
          required
          autoFocus
          value={codigo}
          onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 10))}
          aria-invalid={estado.erro ? true : undefined}
          aria-describedby={descritoPor(estado.erro && `${idCampo}-erro`, `${idCampo}-dica`)}
          className="text-center text-lg tracking-[0.4em]"
        />
        <p id={`${idCampo}-dica`} className="text-muted-foreground text-xs">
          O código vale por {textoValidade()} e serve uma vez só.
        </p>
      </div>
      <Button type="submit" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <KeyRound />}
        Entrar
      </Button>
      <div className="bg-muted/50 grid gap-1 rounded-md p-3 text-xs">
        <p className="font-medium">Não chegou em 1 ou 2 minutos?</p>
        <ul className="text-muted-foreground list-disc pl-4">
          <li>
            Procure no <strong>Spam</strong> ou no <strong>Lixo eletrônico</strong>;
            no Gmail, também em <strong>Promoções</strong> e <strong>Atualizações</strong>.
          </li>
          <li>O assunto é “Confluir | Seu código de acesso”. O e-mail traz só o código, sem link.</li>
          <li>
            Dá para pedir outro no botão <strong>Reenviar código</strong>, uma vez
            por minuto. Vale sempre o do e-mail mais recente.
          </li>
          {ajuda}
        </ul>
      </div>
    </form>
  )
}

/** O pedido do código: Turnstile renovado a cada envio e espera do reenvio. */
function usePedidoCodigo(
  form: React.RefObject<HTMLFormElement | null>,
  enviar: (prev: Estado, fd: FormData) => Promise<Estado>,
  aoEnviar: (fd: FormData, r: Estado) => void
) {
  const [espera, setEspera] = useState(0)
  const [estado, acao, pendente] = useActionState(async (prev: Estado, fd: FormData) => {
    const r = await enviar(prev, fd)
    // O token do Turnstile vale um envio só: sem renovar, o "Reenviar
    // código" esbarrava em "não foi possível confirmar que você não é um robô".
    renovarTurnstile(form.current)
    if (r.ok) {
      aoEnviar(fd, r)
      setEspera(ESPERA_REENVIO_S)
    }
    return r
  }, {})

  useEffect(() => {
    if (espera <= 0) return
    const t = window.setTimeout(() => setEspera((s) => s - 1), 1000)
    return () => window.clearTimeout(t)
  }, [espera])

  return { estado, acao, pendente, espera }
}

function BotaoPedido({ enviado, pendente, espera }: { enviado: boolean; pendente: boolean; espera: number }) {
  if (!enviado) {
    return (
      <Button type="submit" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Mail />}
        Enviar código
      </Button>
    )
  }
  return (
    <Button type="submit" variant="outline" disabled={pendente || espera > 0}>
      {pendente ? <Loader2 className="animate-spin" /> : <RotateCw />}
      {espera > 0 ? `Reenviar código (${espera} s)` : "Reenviar código"}
    </Button>
  )
}

/**
 * Conferência do e-mail antes do código (A9): "você quis dizer…?" e o aviso
 * do domínio de empresa que costuma barrar as nossas mensagens. Os botões
 * enviam o formulário de novo: o da sugestão leva o e-mail corrigido (vem
 * antes do campo, então é o valor que o servidor lê); o "seguir" leva forcar=1.
 */
function ConferenciaEmail({
  estado,
  pendente,
  aoAceitar,
}: {
  estado: Estado
  pendente: boolean
  aoAceitar: (email: string) => void
}) {
  const { sugestao, alerta } = estado
  if (!sugestao && !alerta) return null
  return (
    <Alert variant="warning">
      <AlertDescription className="grid gap-2">
        {sugestao ? (
          <span>
            Você quis dizer <strong>{sugestao.email}</strong>?
          </span>
        ) : (
          <span>{alerta?.texto}</span>
        )}
        {/* sm dá 40 px no toque: min-h-11 completa os 44 (DESIGN.md, Botões). */}
        <span className="flex flex-wrap gap-2">
          {sugestao && (
            <Button
              type="submit"
              size="sm"
              className="pointer-coarse:min-h-11"
              name="email"
              value={sugestao.email}
              disabled={pendente}
              onClick={() => aoAceitar(sugestao.email)}
            >
              Sim, usar {sugestao.email.split("@")[1]}
            </Button>
          )}
          {!estado.erro && (
            <Button
              type="submit"
              size="sm"
              variant="outline"
              className="pointer-coarse:min-h-11"
              name="forcar"
              value="1"
              disabled={pendente}
            >
              {sugestao ? "Não, está certo" : "Seguir com este e-mail"}
            </Button>
          )}
        </span>
      </AlertDescription>
    </Alert>
  )
}

function FormTrabalhador({ voltar, cpfFixo }: { voltar?: string; cpfFixo?: string }) {
  const [nome, setNome] = useState("")
  const [cpf, setCpf] = useState(cpfFixo ? mascaraCpf(cpfFixo) : "")
  const [email, setEmail] = useState("")
  const [cpfTocado, setCpfTocado] = useState(false)
  // O que foi pedido fica guardado: mexer nos campos depois do envio não
  // troca o e-mail para o qual o código foi.
  const [pedido, setPedido] = useState<{ nome: string; cpf: string; email: string; aviso?: string; serie: number } | null>(null)
  const formPedido = useRef<HTMLFormElement>(null)
  const pedidoCodigo = usePedidoCodigo(formPedido, enviarCodigoTrabalhador, (fd, r) =>
    setPedido((p) => ({
      nome: String(fd.get("nome") ?? ""),
      cpf: String(fd.get("cpf") ?? ""),
      email: r.email ?? String(fd.get("email") ?? ""),
      aviso: r.ok,
      serie: (p?.serie ?? 0) + 1,
    }))
  )
  const erroCpf = erroDoCpf(cpf, cpfTocado)

  return (
    <div className="grid gap-4">
      <form
        ref={formPedido}
        action={pedidoCodigo.acao}
        onSubmit={(e) => {
          setCpfTocado(true)
          if (erroDoCpf(cpf, true)) {
            // Barrado aqui: o foco vai ao CPF, que já mostra o porquê.
            e.preventDefault()
            e.currentTarget.querySelector<HTMLInputElement>('input[name="cpf"]')?.focus()
          }
        }}
        className="grid gap-3"
      >
        <ConferenciaEmail
          estado={pedidoCodigo.estado}
          pendente={pedidoCodigo.pendente}
          aoAceitar={(v) => setEmail(v)}
        />
        <div className="grid gap-1.5">
          <Label htmlFor="t-nome">Nome completo</Label>
          <Input
            id="t-nome"
            name="nome"
            autoComplete="name"
            required
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </div>
        <div className={cpfFixo ? "grid gap-3" : "grid gap-3 sm:grid-cols-2"}>
          {/* Na entrada pelo CPF (22/11/2026) o CPF já veio do passo anterior. */}
          {cpfFixo ? (
            <input type="hidden" name="cpf" value={cpfFixo} />
          ) : (
            <CampoCpf
              id="t-cpf"
              rotulo="CPF"
              valor={cpf}
              aoMudar={(v) => {
                setCpf(v)
                if (v.replace(/\D/g, "").length === 11) setCpfTocado(true)
              }}
              aoSair={() => setCpfTocado(true)}
              erro={erroCpf}
            />
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="t-email">E-mail</Label>
            <Input
              id="t-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby="t-email-dica"
            />
            <p id="t-email-dica" className="text-muted-foreground text-xs">
              O código de acesso chega neste e-mail. Prefira o pessoal (Gmail, por exemplo): e-mails de
              empresa costumam barrar as nossas mensagens.
            </p>
          </div>
        </div>
        <Mensagens estado={pedidoCodigo.estado} />
        <Turnstile acao="codigo_oposicao" />
        <BotaoPedido enviado={Boolean(pedido)} pendente={pedidoCodigo.pendente} espera={pedidoCodigo.espera} />
      </form>

      {pedido && (
        <PassoCodigo
          key={pedido.serie}
          idPrefixo="t"
          aviso={pedido.aviso}
          confirmar={confirmarCodigoTrabalhador}
          ocultos={{ nome: pedido.nome, cpf: pedido.cpf, email: pedido.email, voltar: voltar ?? "" }}
          email={pedido.email}
        />
      )}
    </div>
  )
}

/**
 * Filiado ativo sem e-mail no cadastro (22/11/2026): nome e nascimento
 * conferidos com a ficha e um e-mail novo, que vai para o cadastro e recebe o
 * código — ou, se a entidade escolheu (15/12/2026), recebe o código e aguarda
 * a equipe confirmar, valendo só para a Oposição até lá. Sem nascimento na ficha, vale a decisão "Filiado sem e-mail no
 * cadastro" da campanha (ou o padrão da entidade).
 */
function FormFiliadoSemEmail({ cpf, voltar }: { cpf: string; voltar?: string }) {
  const [nome, setNome] = useState("")
  const [nascimento, setNascimento] = useState("")
  const [email, setEmail] = useState("")
  // O que foi pedido: o e-mail, e nome e nascimento como enviados — com o
  // e-mail aguardando a equipe, o servidor confere tudo de novo depois do código.
  const [pedido, setPedido] = useState<{
    email: string
    nome: string
    nascimento: string
    aguarda: boolean
    aviso?: string
    serie: number
  } | null>(null)
  const formPedido = useRef<HTMLFormElement>(null)
  const pedidoCodigo = usePedidoCodigo(formPedido, enviarCodigoFiliadoSemEmail, (fd, r) =>
    setPedido((p) => ({
      email: r.email ?? String(fd.get("email") ?? ""),
      nome: String(fd.get("nome") ?? ""),
      nascimento: String(fd.get("nascimento") ?? ""),
      aguarda: r.aguarda === true,
      aviso: r.ok,
      serie: (p?.serie ?? 0) + 1,
    }))
  )

  return (
    <div className="grid gap-4">
      <form ref={formPedido} action={pedidoCodigo.acao} className="grid gap-3">
        <input type="hidden" name="cpf" value={cpf} />
        <input type="hidden" name="voltar" value={voltar ?? ""} />
        <ConferenciaEmail
          estado={pedidoCodigo.estado}
          pendente={pedidoCodigo.pendente}
          aoAceitar={(v) => setEmail(v)}
        />
        <div className="grid gap-1.5">
          <Label htmlFor="s-nome">Nome completo</Label>
          <Input
            id="s-nome"
            name="nome"
            autoComplete="name"
            required
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="s-nascimento">Data de nascimento</Label>
            <Input
              id="s-nascimento"
              name="nascimento"
              type="date"
              required
              value={nascimento}
              onChange={(e) => setNascimento(e.target.value)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="s-email">E-mail</Label>
            <Input
              id="s-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby="s-email-dica"
            />
            <p id="s-email-dica" className="text-muted-foreground text-xs">
              Prefira o pessoal (Gmail, por exemplo): e-mails de empresa costumam barrar as nossas mensagens.
            </p>
          </div>
        </div>
        <Mensagens estado={pedidoCodigo.estado} />
        <Turnstile acao="codigo_oposicao" />
        <BotaoPedido enviado={Boolean(pedido)} pendente={pedidoCodigo.pendente} espera={pedidoCodigo.espera} />
      </form>

      {pedido && (
        <PassoCodigo
          key={pedido.serie}
          idPrefixo="s"
          aviso={pedido.aviso}
          confirmar={pedido.aguarda ? confirmarCodigoFiliadoSemEmail : confirmarCodigoFiliado}
          ocultos={
            pedido.aguarda
              ? { cpf, voltar: voltar ?? "", nome: pedido.nome, nascimento: pedido.nascimento, email: pedido.email }
              : { cpf, voltar: voltar ?? "" }
          }
          email={pedido.email}
        />
      )}
    </div>
  )
}
