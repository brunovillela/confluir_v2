"use client"

import { useActionState, useState } from "react"
import { FileWarning, Loader2, Receipt, Scale, Send, UserCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  ROTULOS_FORMA_COBRANCA,
  FORMAS_COBRANCA,
  TIPOS_INFRACAO,
} from "@/lib/veiculos-constantes"

import {
  avaliarInfracaoAction,
  criarInfracaoAction,
  gerarOrdemMultaAction,
  indicacaoCondutorAction,
  justificarInfracaoAction,
  salvarEmailsCopiaAction,
} from "./actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

const SELECT =
  "border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

export type Opcao = { id: string; rotulo: string }

export function NovaInfracaoForm({
  veiculos,
  usuarios,
  emailsCopia,
}: {
  veiculos: Opcao[]
  usuarios: Opcao[]
  /** Lista padrão do tenant; null = SQL da cópia ainda não rodado. */
  emailsCopia: string[] | null
}) {
  const [estado, formAction, pendente] = useActionState(criarInfracaoAction, {})
  const envio1 = useEnvioFormulario(formAction, estado)
  const [semIndicacao, setSemIndicacao] = useState(false)
  return (
    <form action={formAction} {...envio1} className="grid max-w-2xl gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="veiculo_id">Veículo *</Label>
          <select
            id="veiculo_id"
            name="veiculo_id"
            required
            defaultValue=""
            className={SELECT}
          >
            <option value="" disabled>
              Escolha o veículo
            </option>
            {veiculos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.rotulo}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="condutor_usuario_id">Condutor infrator *</Label>
          <select
            id="condutor_usuario_id"
            name="condutor_usuario_id"
            required
            defaultValue=""
            className={SELECT}
          >
            <option value="" disabled>
              Quem dirigia
            </option>
            {usuarios.map((u) => (
              <option key={u.id} value={u.id}>
                {u.rotulo}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="infracao_data">Data da infração *</Label>
          <Input
            id="infracao_data"
            name="infracao_data"
            type="date"
            required
            className="[color-scheme:light] dark:[color-scheme:dark]"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="infracao_tipo">Gravidade *</Label>
          <select
            id="infracao_tipo"
            name="infracao_tipo"
            required
            defaultValue=""
            className={SELECT}
          >
            <option value="" disabled>
              Escolha
            </option>
            {TIPOS_INFRACAO.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="orgao_autuador">Órgão autuador *</Label>
          <Input
            id="orgao_autuador"
            name="orgao_autuador"
            required
            placeholder="DER-RJ, DETRAN, PRF…"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="auto_de">Nº do auto</Label>
          <Input id="auto_de" name="auto_de" placeholder="X37192593" />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="descricao">Descrição da infração *</Label>
          <Input
            id="descricao"
            name="descricao"
            required
            placeholder="Transitar em velocidade superior à máxima permitida…"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="local">Local</Label>
          <Input id="local" name="local" placeholder="Rodovia, km, cidade/UF" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="custo">Valor da multa (R$)</Label>
          <Input
            id="custo"
            name="custo"
            inputMode="decimal"
            placeholder="130,00"
            className="tabular-nums"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="indicacao_prazo">Indicar o condutor ao órgão até *</Label>
          <Input
            id="indicacao_prazo"
            name="indicacao_prazo"
            type="date"
            required={!semIndicacao}
            disabled={semIndicacao}
            className="[color-scheme:light] dark:[color-scheme:dark]"
          />
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              name="indicacao_nao_se_aplica"
              className="mt-0.5 size-4"
              checked={semIndicacao}
              onChange={(e) => setSemIndicacao(e.target.checked)}
            />
            <span>Não se aplica (condutor identificado na abordagem, ou infração do proprietário)</span>
          </label>
        </div>
        <p className="text-muted-foreground self-end text-xs">
          A data limite para identificar o condutor está na notificação de autuação. Perdida, a multa
          fica com a entidade — e, sendo pessoa jurídica, vem a multa por não indicação. O sistema
          avisa a gestão nos 7 dias antes.
        </p>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="arquivo_notificacao">
            Notificação da autuação (PDF/JPG/PNG)
          </Label>
          <Input
            id="arquivo_notificacao"
            name="arquivo_notificacao"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
          />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="emails_copia">Enviar cópia do aviso para</Label>
          <Input
            id="emails_copia"
            name="emails_copia"
            defaultValue={(emailsCopia ?? []).join(", ")}
            placeholder="financeiro@entidade.org.br, frota@entidade.org.br"
            disabled={emailsCopia === null}
          />
          <p className="text-muted-foreground text-xs">
            {emailsCopia === null
              ? // Falta rodar supabase/veiculos-infracoes-aviso.sql.
                "A cópia do aviso ainda não está ativada nesta instalação."
              : "Vem com a lista padrão (Configurar a cópia do aviso, abaixo). Separe por vírgula; vale só para esta infração. Vazio: só o infrator recebe."}
          </p>
        </div>
      </div>
      <p className="text-muted-foreground text-sm">
        Ao registrar, o condutor recebe o aviso no sino e por e-mail, com os
        dados da autuação, para apresentar a justificativa. Quem recebeu fica no
        histórico da infração.
      </p>
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <FileWarning />}
          Registrar infração
        </Button>
      </div>
    </form>
  )
}

/** Lista padrão de endereços que recebem cópia de todo aviso de infração. */
export function CopiaAvisoForm({ emails }: { emails: string[] }) {
  const [estado, formAction, pendente] = useActionState(salvarEmailsCopiaAction, {})
  const envio2 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio2} className="grid max-w-2xl gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="config_emails_copia">E-mails que recebem cópia</Label>
        <Textarea
          id="config_emails_copia"
          name="emails_copia"
          rows={3}
          defaultValue={emails.join("\n")}
          placeholder={"financeiro@entidade.org.br\nfrota@entidade.org.br"}
        />
        <p className="text-muted-foreground text-xs">
          Um por linha ou separados por vírgula, até 10. A cópia leva os dados
          da autuação e o nome do condutor. Deixe vazio para só o infrator
          receber.
        </p>
      </div>
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      {estado.ok && <p className="text-success-fg text-sm">{estado.ok}</p>}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Salvar
        </Button>
      </div>
    </form>
  )
}

export function JustificativaForm({ infracaoId }: { infracaoId: string }) {
  const [estado, formAction, pendente] = useActionState(
    justificarInfracaoAction,
    {}
  )
  const envio3 = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio3} className="grid max-w-2xl gap-3">
      <input type="hidden" name="infracao_id" value={infracaoId} />
      <div className="grid gap-1.5">
        <Label htmlFor="descricao">Justificativa</Label>
        <Textarea
          id="descricao"
          name="descricao"
          required
          rows={3}
          placeholder="Descreva as circunstâncias — se estava em atividade sindical, detalhe qual."
        />
      </div>
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Enviar justificativa
        </Button>
      </div>
    </form>
  )
}

/** Gestor: sindical (sindicato assume) × cobrar do condutor. */
export function AvaliacaoInfracaoForm({
  infracaoId,
  valorPadrao,
}: {
  infracaoId: string
  valorPadrao: string
}) {
  const [estado, formAction, pendente] = useActionState(
    avaliarInfracaoAction,
    {}
  )
  const envio4 = useEnvioFormulario(formAction, estado)
  // Nasce sem marcação: quem avalia escolhe (a avaliação não se refaz).
  const [decisao, setDecisao] = useState<"" | "sindical" | "cobrar">("")

  return (
    <form action={formAction} {...envio4} className="grid max-w-2xl gap-3">
      <input type="hidden" name="infracao_id" value={infracaoId} />
      <input type="hidden" name="decisao" value={decisao} />
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="decisao_visual"
            required
            checked={decisao === "sindical"}
            onChange={() => setDecisao("sindical")}
          />
          Atividade sindical — o sindicato assume a multa
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="decisao_visual"
            required
            checked={decisao === "cobrar"}
            onChange={() => setDecisao("cobrar")}
          />
          Não sindical — cobrar do condutor
        </label>
      </div>
      {decisao === "cobrar" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="cobranca_forma">Forma de cobrança *</Label>
            <select
              id="cobranca_forma"
              name="cobranca_forma"
              required
              defaultValue=""
              className={SELECT}
            >
              <option value="" disabled>
                Escolha
              </option>
              {FORMAS_COBRANCA.map((f) => (
                <option key={f} value={f}>
                  {ROTULOS_FORMA_COBRANCA[f]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="cobranca_valor">Valor da cobrança (R$) *</Label>
            <Input
              id="cobranca_valor"
              name="cobranca_valor"
              inputMode="decimal"
              defaultValue={valorPadrao}
              className="tabular-nums"
            />
          </div>
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="observacao">Observação</Label>
        <Input id="observacao" name="observacao" placeholder="Opcional" />
      </div>
      <p className="text-muted-foreground text-sm">
        A cobrança fica registrada e pendente. Desconto em diárias: é abatido
        automaticamente na próxima diária aprovada do condutor. Desconto em
        contracheque: o Financeiro dá a baixa.
      </p>
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      <div>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Scale />}
          Salvar avaliação
        </Button>
      </div>
    </form>
  )
}

export function GerarOrdemMultaForm({
  infracaoId,
  valorTexto,
}: {
  infracaoId: string
  valorTexto: string
}) {
  const [estado, formAction, pendente] = useActionState(
    gerarOrdemMultaAction,
    {}
  )
  const envio5 = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
        confirmarEnvio(e, `Gerar a ordem de pagamento da multa (${valorTexto}, 'Em autorização')?`)
      },
  })
  return (
    <form
      action={formAction} {...envio5}
      className="grid max-w-2xl gap-3"
    >
      <input type="hidden" name="infracao_id" value={infracaoId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="vencimento">Vencimento do boleto</Label>
          <Input
            id="vencimento"
            name="vencimento"
            type="date"
            className="[color-scheme:light] dark:[color-scheme:dark]"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="boleto">Boleto (PDF/JPG/PNG)</Label>
          <Input
            id="boleto"
            name="boleto"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
          />
        </div>
      </div>
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      <div>
        <Button type="submit" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Receipt />}
          Gerar ordem de pagamento
        </Button>
      </div>
    </form>
  )
}

/**
 * Indicação do condutor ao órgão autuador (gestão da frota): registrar que foi
 * feita (data e documento protocolado), que não se aplica, ou um novo prazo.
 */
export function IndicacaoCondutorForm({
  infracaoId,
  prazoAtual,
  hoje,
}: {
  infracaoId: string
  prazoAtual: string | null
  hoje: string
}) {
  const [estado, formAction, pendente] = useActionState(indicacaoCondutorAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  const [situacao, setSituacao] = useState<"indicado" | "nao_se_aplica" | "pendente">("indicado")
  return (
    <form action={formAction} {...envio} className="grid max-w-xl gap-3">
      <input type="hidden" name="infracao_id" value={infracaoId} />
      <div className="grid gap-1.5 text-sm">
        {(
          [
            ["indicado", "Condutor indicado ao órgão"],
            ["nao_se_aplica", "Não se aplica (identificado na abordagem, infração do proprietário)"],
            ["pendente", prazoAtual ? "Corrigir o prazo" : "Informar o prazo"],
          ] as const
        ).map(([valor, rotulo]) => (
          <label key={valor} className="flex items-start gap-2">
            <input
              type="radio"
              name="situacao"
              value={valor}
              checked={situacao === valor}
              onChange={() => setSituacao(valor)}
              className="mt-0.5 size-4"
            />
            <span>{rotulo}</span>
          </label>
        ))}
      </div>
      {situacao === "indicado" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`indicacao-em-${infracaoId}`}>Indicado em</Label>
            <Input
              id={`indicacao-em-${infracaoId}`}
              name="indicacao_em"
              type="date"
              defaultValue={hoje}
              max={hoje}
              className="[color-scheme:light] dark:[color-scheme:dark]"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`indicacao-doc-${infracaoId}`}>Formulário ou protocolo (opcional)</Label>
            <Input
              id={`indicacao-doc-${infracaoId}`}
              name="documento"
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
            />
          </div>
        </div>
      )}
      {situacao === "pendente" && (
        <div className="grid gap-1.5 sm:max-w-56">
          <Label htmlFor={`indicacao-prazo-${infracaoId}`}>Indicar até</Label>
          <Input
            id={`indicacao-prazo-${infracaoId}`}
            name="indicacao_prazo"
            type="date"
            required
            defaultValue={prazoAtual ?? ""}
            className="[color-scheme:light] dark:[color-scheme:dark]"
          />
        </div>
      )}
      {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
      <div>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <UserCheck />}
          Salvar
        </Button>
      </div>
    </form>
  )
}
