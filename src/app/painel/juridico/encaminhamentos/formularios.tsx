"use client"

import { useActionState, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { Ban, Gavel, Loader2, Mail, RotateCcw, Save, Send, Trash2, Upload } from "lucide-react"

import { CopiarLinkBotao } from "@/components/copiar-link"
import { EmpresaCombobox, type EmpresaOpcao } from "@/components/empresa-combobox"
import { FiliadoPicker, type SugestaoFiliado } from "@/components/filiado-picker"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { EstadoForm } from "@/lib/contas"
import { TIPOS_PROCESSO } from "@/lib/juridico-constantes"
import { DESFECHOS, TIPOS_PESSOA, type TipoPessoa } from "@/lib/juridico-encaminhamento"

import {
  atualizarEncaminhamentoAction,
  cancelarAction,
  concluirAction,
  criarEncaminhamentoAction,
  encaminharAction,
  enviarLinkAction,
  excluirAction,
  ligarProcessoAction,
  linkAutorizacaoAction,
  reabrirAction,
  registrarHistoricoAction,
  registrarTermoAction,
} from "./actions"

const BUSCA = "/painel/juridico/processos/busca-filiado"

/** Para ação que faz o próprio formulário sumir da tela: o retorno vai num aviso flutuante. */
function comAviso(acao: (prev: EstadoForm, fd: FormData) => Promise<EstadoForm>) {
  return async (prev: EstadoForm, fd: FormData): Promise<EstadoForm> => {
    const r = await acao(prev, fd)
    if (r?.ok) toast.success(r.ok)
    return r?.ok ? {} : r
  }
}
const registrarTermo = comAviso(registrarTermoAction)
const encaminharCaso = comAviso(encaminharAction)
const concluirCaso = comAviso(concluirAction)
const cancelarCaso = comAviso(cancelarAction)
const reabrirCaso = comAviso(reabrirAction)
const registrarHistorico = comAviso(registrarHistoricoAction)

/** O envio inteiro cabe em 4 MB: avisa antes de tentar. */
const LIMITE_ARQUIVO = 3.5 * 1024 * 1024

function Resposta({ estado }: { estado: EstadoForm }) {
  if (!estado.erro && !estado.ok) return null
  return (
    <Alert variant={estado.erro ? "destructive" : "success"}>
      <AlertDescription>{estado.erro ?? estado.ok}</AlertDescription>
    </Alert>
  )
}

function Campo({ id, rotulo, dica, children }: { id: string; rotulo: string; dica?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      {children}
      {dica && <p className="text-muted-foreground text-xs">{dica}</p>}
    </div>
  )
}

export type OpcoesEncaminhamento = {
  escritorios: EmpresaOpcao[]
  empregadores: { id: string; rotulo: string }[]
  responsaveis: { id: string; nome: string }[]
}

export type InicialEncaminhamento = {
  id?: string
  atendimentoId?: string
  tipo?: TipoPessoa
  filiado?: SugestaoFiliado | null
  nome?: string | null
  cpf?: string | null
  email?: string | null
  telefone?: string | null
  parentesco?: string | null
  escritorioId?: string | null
  empregadorId?: string | null
  area?: string | null
  assunto?: string
  relato?: string | null
  responsavelId?: string | null
}

export function EncaminhamentoForm({ opcoes, inicial: i = {} }: { opcoes: OpcoesEncaminhamento; inicial?: InicialEncaminhamento }) {
  const [estado, acao, pendente] = useActionState(i.id ? atualizarEncaminhamentoAction : criarEncaminhamentoAction, {})
  const envio = useEnvioFormulario(acao, estado, { manter: true })
  const [tipo, setTipo] = useState<TipoPessoa>(i.tipo ?? "filiado")
  return (
    <form action={acao} {...envio} className="grid max-w-3xl gap-5">
      {i.id && <input type="hidden" name="id" value={i.id} />}
      {i.atendimentoId && <input type="hidden" name="atendimento_id" value={i.atendimentoId} />}
      <input type="hidden" name="pessoa_tipo" value={tipo} />
      <fieldset className="grid gap-4 rounded-lg border p-4">
        <legend className="px-1 text-sm font-medium">Quem será encaminhado</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          {TIPOS_PESSOA.map((t) => (
            <label key={t.valor} className="flex items-center gap-2">
              <input type="radio" name="tipo_ui" checked={tipo === t.valor} onChange={() => setTipo(t.valor)} />
              {t.rotulo}
            </label>
          ))}
        </div>
        {tipo !== "nao_filiado" && (
          <div className="grid gap-1.5">
            <Label>{tipo === "filiado" ? "Filiado *" : "Filiado de quem é dependente *"}</Label>
            <FiliadoPicker endpoint={BUSCA} inicial={i.filiado ?? null} />
          </div>
        )}
        {tipo !== "filiado" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="pessoa_nome" rotulo="Nome completo *">
              <Input id="pessoa_nome" name="pessoa_nome" defaultValue={i.nome ?? ""} maxLength={200} />
            </Campo>
            <Campo id="pessoa_cpf" rotulo="CPF" dica="Sem CPF, a autorização só pode ser em papel.">
              <Input id="pessoa_cpf" name="pessoa_cpf" inputMode="numeric" defaultValue={i.cpf ?? ""} />
            </Campo>
            {tipo === "dependente" && (
              <Campo id="parentesco" rotulo="Parentesco *">
                <Input id="parentesco" name="parentesco" defaultValue={i.parentesco ?? ""} maxLength={60} placeholder="Ex.: filha, cônjuge" />
              </Campo>
            )}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id="pessoa_telefone" rotulo="Telefone" dica={tipo === "filiado" ? "Em branco, vai o do cadastro." : undefined}>
            <Input id="pessoa_telefone" name="pessoa_telefone" type="tel" defaultValue={i.telefone ?? ""} maxLength={30} />
          </Campo>
          <Campo id="pessoa_email" rotulo="E-mail" dica={tipo === "filiado" ? "Em branco, vai o e-mail pessoal do cadastro." : undefined}>
            <Input id="pessoa_email" name="pessoa_email" type="email" defaultValue={i.email ?? ""} />
          </Campo>
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo id="assunto" rotulo="Assunto *" dica="Vai na carta ao escritório.">
          <Input id="assunto" name="assunto" required maxLength={200} defaultValue={i.assunto ?? ""} placeholder="Ex.: Horas extras não pagas" />
        </Campo>
        <Campo id="area" rotulo="Área do direito">
          <SelectNativo id="area" name="area" defaultValue={i.area ?? ""}>
            <option value="">Não informada</option>
            {TIPOS_PROCESSO.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </SelectNativo>
        </Campo>
      </div>
      <Campo id="relato" rotulo="Relato" dica="Também vai na carta. A pessoa lê este texto antes de autorizar; evite o que o escritório não precisa saber.">
        <Textarea id="relato" name="relato" rows={5} maxLength={8000} defaultValue={i.relato ?? ""} />
      </Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <Label>Escritório de advocacia</Label>
          <EmpresaCombobox empresas={opcoes.escritorios} name="escritorio_id" defaultId={i.escritorioId ?? undefined} />
          <p className="text-muted-foreground text-xs">Os escritórios vêm do cadastro de fornecedores. É preciso escolher um para pedir a autorização.</p>
        </div>
        <Campo id="empregador_id" rotulo="Empregador envolvido">
          <SelectNativo id="empregador_id" name="empregador_id" defaultValue={i.empregadorId ?? ""}>
            <option value="">Não informado</option>
            {opcoes.empregadores.map((e) => (
              <option key={e.id} value={e.id}>
                {e.rotulo}
              </option>
            ))}
          </SelectNativo>
        </Campo>
        <Campo id="responsavel_id" rotulo="Quem acompanha na entidade" dica="Recebe os avisos deste encaminhamento.">
          <SelectNativo id="responsavel_id" name="responsavel_id" defaultValue={i.responsavelId ?? ""}>
            <option value="">Ninguém definido</option>
            {opcoes.responsaveis.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
              </option>
            ))}
          </SelectNativo>
        </Campo>
      </div>
      <Resposta estado={estado} />
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          {i.id ? "Salvar alterações" : "Abrir encaminhamento"}
        </Button>
      </div>
    </form>
  )
}

export function PedirAutorizacao({ id, email, temCpf, textoLido }: { id: string; email: string | null; temCpf: boolean; textoLido: string }) {
  const [estadoLink, acaoLink, enviando] = useActionState(enviarLinkAction, {})
  const envioLink = useEnvioFormulario(acaoLink, estadoLink)
  const [estadoTermo, acaoTermo, guardando] = useActionState(registrarTermo, {})
  const envioTermo = useEnvioFormulario(acaoTermo, estadoTermo)
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="grid content-start gap-3">
        <p className="text-sm font-medium">Pelo link</p>
        {temCpf ? (
          <>
            <p className="text-muted-foreground text-xs">
              A pessoa abre a página, confirma o CPF, lê o texto e responde. O link vale por 7 dias, e um novo cancela o anterior.
            </p>
            <form action={acaoLink} {...envioLink} className="grid gap-2">
              <input type="hidden" name="id" value={id} />
              <Label htmlFor="email-autorizacao">E-mail da pessoa</Label>
              <div className="flex flex-wrap gap-2">
                <Input id="email-autorizacao" name="email" type="email" required defaultValue={email ?? ""} className="w-64 max-w-full" />
                <Button type="submit" size="sm" disabled={enviando}>
                  {enviando ? <Loader2 className="animate-spin" /> : <Mail />}
                  Enviar link
                </Button>
              </div>
              <Resposta estado={estadoLink} />
            </form>
            <div>
              <CopiarLinkBotao obterLink={() => linkAutorizacaoAction(id)} rotulo="Gerar e copiar link" />
            </div>
          </>
        ) : (
          <p className="text-muted-foreground text-sm">Falta um CPF válido, que é como a pessoa confirma quem é. Informe o CPF ou use o termo em papel.</p>
        )}
      </div>
      <div className="grid content-start gap-3">
        <p className="text-sm font-medium">Em papel</p>
        <p className="text-muted-foreground text-xs">
          Imprima o termo, colha a assinatura e envie a digitalização. Para menor de 18 anos, use este caminho: quem assina é o responsável legal.
        </p>
        <div>
          <Button variant="outline" size="sm" asChild>
            <a href={`/painel/juridico/encaminhamentos/${id}/termo`} target="_blank" rel="noopener noreferrer">
              Abrir termo para imprimir
            </a>
          </Button>
        </div>
        <form action={acaoTermo} {...envioTermo} className="grid gap-2">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="texto_lido" value={textoLido} />
          <Label htmlFor="arquivo-termo">Termo assinado (PDF ou imagem, até 3,5 MB)</Label>
          <div className="flex flex-wrap gap-2">
            <Input id="arquivo-termo" name="arquivo" type="file" required onChange={(e) => e.currentTarget.setCustomValidity((e.currentTarget.files?.[0]?.size ?? 0) > LIMITE_ARQUIVO ? "O arquivo passa de 3,5 MB. Envie uma versão menor." : "")} accept="application/pdf,image/jpeg,image/png,image/webp" className="w-64 max-w-full" />
            <Button type="submit" size="sm" variant="outline" disabled={guardando}>
              {guardando ? <Loader2 className="animate-spin" /> : <Upload />}
              Registrar
            </Button>
          </div>
          <Resposta estado={estadoTermo} />
        </form>
      </div>
    </div>
  )
}

export function EncaminharForm({ id, escritorio, email, pessoaEmail, cobrarEm, hoje }: { id: string; escritorio: string; email: string | null; pessoaEmail: string | null; cobrarEm: string; hoje: string }) {
  const [estado, acao, pendente] = useActionState(encaminharCaso, {})
  const [modo, setModo] = useState<"email" | "entregue">("email")
  const [avisar, setAvisar] = useState(false)
  const envio = useEnvioFormulario(acao, estado, {
    antes: (e) =>
      confirmarEnvio(
        e,
        modo === "email"
          ? `Enviar a carta por e-mail a ${escritorio}? Ela leva os dados pessoais e o relato.${avisar ? " A pessoa também recebe um e-mail." : ""}`
          : `Registrar que a carta foi entregue a ${escritorio}?${avisar ? " A pessoa recebe um e-mail avisando." : ""}`
      ),
  })
  return (
    <form
      action={acao}
      {...envio}
      className="grid max-w-2xl gap-4"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="modo" value={modo} />
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" name="modo_ui" checked={modo === "email"} onChange={() => setModo("email")} />
          Enviar a carta por e-mail
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="modo_ui" checked={modo === "entregue"} onChange={() => setModo("entregue")} />
          Já entreguei por outro meio
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {modo === "email" && (
          <Campo id="email-escritorio" rotulo="E-mail do escritório *" dica={email ? undefined : "O cadastro do escritório está sem e-mail."}>
            <Input id="email-escritorio" name="email" type="email" required defaultValue={email ?? ""} />
          </Campo>
        )}
        <Campo id="cobrar-em" rotulo="Cobrar retorno em *" dica="Neste dia, o caso entra no resumo diário de vencimentos.">
          <Input id="cobrar-em" name="cobrar_em" type="date" required min={hoje} defaultValue={cobrarEm} />
        </Campo>
      </div>
      {pessoaEmail && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="avisar_pessoa" value="sim" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} />
          Avisar a pessoa por e-mail ({pessoaEmail})
        </label>
      )}
      <Resposta estado={estado} />
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          {modo === "email" ? "Enviar ao escritório" : "Registrar entrega"}
        </Button>
      </div>
    </form>
  )
}

export function HistoricoForm({ id, emCurso, hoje, cobrarEm }: { id: string; emCurso: boolean; hoje: string; cobrarEm: string }) {
  const [estado, acao, pendente] = useActionState(registrarHistorico, {})
  const envio = useEnvioFormulario(acao, estado)
  const [tipo, setTipo] = useState(emCurso ? "retorno" : "anotacao")
  return (
    <form action={acao} {...envio} className="grid max-w-2xl gap-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="tipo" value={tipo} />
      {emCurso && (
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="tipo_ui" checked={tipo === "retorno"} onChange={() => setTipo("retorno")} />
            Retorno do escritório
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="tipo_ui" checked={tipo === "anotacao"} onChange={() => setTipo("anotacao")} />
            Anotação da equipe
          </label>
        </div>
      )}
      <Campo id="texto-historico" rotulo="O que aconteceu *">
        <Textarea id="texto-historico" name="texto" rows={2} required maxLength={4000} />
      </Campo>
      {tipo === "retorno" && (
        <Campo id="proxima" rotulo="Próxima cobrança" dica="Em branco, o sistema não lembra mais de cobrar este caso.">
          <Input id="proxima" name="cobrar_em" type="date" min={hoje} defaultValue={cobrarEm} className="w-48" />
        </Campo>
      )}
      <Resposta estado={estado} />
      <div>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Registrar
        </Button>
      </div>
    </form>
  )
}

export function ProcessoForm({ id }: { id: string }) {
  const [estado, acao, pendente] = useActionState(ligarProcessoAction, {})
  const envio = useEnvioFormulario(acao, estado)
  return (
    <form action={acao} {...envio} className="grid max-w-2xl gap-3">
      <input type="hidden" name="id" value={id} />
      <Campo id="numero-processo" rotulo="Número do processo" dica="Se o processo ainda não estiver cadastrado, ele é criado com a pessoa, o escritório, o empregador e o assunto deste encaminhamento.">
        <div className="flex flex-wrap gap-2">
          <Input id="numero-processo" name="numero" required placeholder="0000000-00.0000.0.00.0000" className="w-72 max-w-full" />
          <Button type="submit" size="sm" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <Gavel />}
            Ligar processo
          </Button>
        </div>
      </Campo>
      <Resposta estado={estado} />
    </form>
  )
}

export function ConcluirForm({ id }: { id: string }) {
  const [estado, acao, pendente] = useActionState(concluirCaso, {})
  const envio = useEnvioFormulario(acao, estado)
  return (
    <form action={acao} {...envio} className="grid max-w-2xl gap-3">
      <input type="hidden" name="id" value={id} />
      <Campo id="desfecho" rotulo="No que deu *">
        <SelectNativo id="desfecho" name="desfecho" required defaultValue="" className="w-72 max-w-full">
          <option value="">Escolha</option>
          {DESFECHOS.map((d) => (
            <option key={d.valor} value={d.valor}>
              {d.rotulo}
            </option>
          ))}
        </SelectNativo>
      </Campo>
      <Campo id="obs-desfecho" rotulo="Detalhes">
        <Textarea id="obs-desfecho" name="obs" rows={2} maxLength={2000} />
      </Campo>
      <Resposta estado={estado} />
      <div>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Concluir
        </Button>
      </div>
    </form>
  )
}

export function CancelarForm({ id, podeExcluir }: { id: string; podeExcluir: boolean }) {
  const [estado, acao, pendente] = useActionState(cancelarCaso, {})
  const envio = useEnvioFormulario(acao, estado)
  return (
    <div className="grid gap-4">
      <form action={acao} {...envio} className="grid max-w-2xl gap-3">
        <input type="hidden" name="id" value={id} />
        <Campo id="motivo" rotulo="Motivo *" dica="Use também quando a pessoa retirar a autorização.">
          <Input id="motivo" name="motivo" required maxLength={500} />
        </Campo>
        <Resposta estado={estado} />
        <div>
          <Button type="submit" size="sm" variant="outline" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <Ban />}
            Cancelar encaminhamento
          </Button>
        </div>
      </form>
      {podeExcluir && <ExcluirBotao id={id} />}
    </div>
  )
}

export function ExcluirBotao({ id }: { id: string }) {
  const [estado, acao, pendente] = useActionState(excluirAction, {})
  return (
    <form action={acao} onSubmit={(e) => confirmarEnvio(e, "Excluir este encaminhamento? Ele e o histórico são apagados.")} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      <div>
        <Button type="submit" size="sm" variant="ghost" disabled={pendente}>
          <Trash2 />
          Excluir (aberto por engano)
        </Button>
      </div>
      <Resposta estado={estado} />
    </form>
  )
}

export function ReabrirBotao({ id }: { id: string }) {
  const [estado, acao, pendente] = useActionState(reabrirCaso, {})
  return (
    <form action={acao} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      <div>
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          Reabrir
        </Button>
      </div>
      <Resposta estado={estado} />
    </form>
  )
}
