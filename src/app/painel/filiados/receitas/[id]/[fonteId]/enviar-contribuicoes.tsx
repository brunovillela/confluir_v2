"use client"

import { useActionState, useState } from "react"
import { Download, FileUp, Loader2, UserRoundPlus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { RelatorioFonte } from "@/lib/db/receitas"
import {
  EXPLICACAO_FORMA_RECEBIMENTO,
  FORMAS_RECEBIMENTO,
  ROTULOS_FORMA_RECEBIMENTO,
  type FormaRecebimento,
} from "@/lib/filiacao"
import { mascaraCpf } from "@/lib/mascaras"
import { cn } from "@/lib/utils"

import { importarContribuicoes, incluirContribuicao } from "./actions"
import { ImportarRelatorioIa } from "./importar-relatorio-ia"
import { SelectNativo } from "@/components/ui/select-nativo"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario";

/**
 * Envio da relação de pagamentos: primeiro a FORMA de recebimento da lista
 * (vai para cada lançamento e para o cadastro de quem pagou); depois em massa
 * (CSV), relatório (IA) ou um filiado por vez. No individual com fonte, o
 * filiado vem da lista de ativos da fonte fora da relação OU do CPF /
 * matrícula na fonte; sem fonte ("sem-fonte"), só pelo CPF.
 */
export function EnviarContribuicoes({
  remessaId,
  fonteId,
  ativosNaoPagantes,
  grupoId,
}: {
  remessaId: string
  /** uuid da fonte ou "sem-fonte". */
  fonteId: string
  /** Ativos com vínculo em aberto na fonte fora da relação, já em ordem alfabética. */
  ativosNaoPagantes: RelatorioFonte["ativosNaoPagantes"]
  /**
   * Relação do grupo empresarial (contribuição centralizada): cada linha vai
   * para a fonte do trabalhador. Sem o modo Individual.
   */
  grupoId?: string
}) {
  const semFonte = fonteId === "sem-fonte"
  const [forma, setForma] = useState<FormaRecebimento | "">("")
  const [modo, setModo] = useState<"massa" | "individual" | "ia">("massa")
  const [filiadoId, setFiliadoId] = useState("")
  const [massa, massaAction, massaPendente] = useActionState(
    importarContribuicoes,
    {}
  )
  const envio1 = useEnvioFormulario(massaAction, massa);
  const [individual, individualAction, individualPendente] = useActionState(
    incluirContribuicao,
    {}
  )
  const envio2 = useEnvioFormulario(individualAction, individual);

  const botaoModo = (valor: "massa" | "individual" | "ia", rotulo: string) => (
    // eslint-disable-next-line no-restricted-syntax -- segmento de alternador próprio (aria-pressed): não parece botão
    <button
      type="button"
      onClick={() => setModo(valor)}
      aria-pressed={modo === valor}
      className={cn(
        "rounded-full px-3 py-1 text-sm transition-colors",
        modo === valor
          ? "bg-primary text-primary-foreground"
          : "text-muted-foreground hover:text-foreground"
      )}
    >
      {rotulo}
    </button>
  )

  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">
          1. Forma de recebimento desta lista *
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {FORMAS_RECEBIMENTO.map((f) => (
            <label
              key={f}
              className="border-input has-[:checked]:border-primary has-[:checked]:bg-primary/5 hover:bg-muted/50 flex cursor-pointer gap-2.5 rounded-lg border p-2.5 transition-colors"
            >
              <input
                type="radio"
                name="forma_escolhida"
                value={f}
                checked={forma === f}
                onChange={() => setForma(f)}
                className="accent-primary mt-0.5 size-4 shrink-0"
              />
              <span className="grid gap-0.5">
                <span className="text-sm font-medium">{ROTULOS_FORMA_RECEBIMENTO[f]}</span>
                <span className="text-muted-foreground text-xs leading-relaxed">
                  {EXPLICACAO_FORMA_RECEBIMENTO[f]}
                </span>
              </span>
            </label>
          ))}
        </div>
        <p className="text-muted-foreground text-xs">
          Cada recebimento da lista é gravado com esta forma, e o cadastro de quem pagou
          passa a mostrá-la — a não ser que ele já tenha uma forma vinda de remessa mais nova.
        </p>
      </fieldset>

      {!forma ? (
        <p className="text-muted-foreground text-sm">
          Escolha a forma de recebimento para enviar a lista.
        </p>
      ) : (
      <>
      <p className="text-sm font-medium">2. Envie a lista</p>
      <div className="bg-muted/60 inline-flex w-fit items-center gap-1 rounded-full p-1">
        {botaoModo("massa", "Em massa (CSV)")}
        {botaoModo("ia", "Relatório (IA)")}
        {!grupoId && botaoModo("individual", "Individual")}
      </div>

      {modo === "massa" && (
        <form action={massaAction} {...envio1} className="grid gap-3">
          <input type="hidden" name="remessa_id" value={remessaId} />
          <input type="hidden" name="fonte_id" value={fonteId} />
          {grupoId && <input type="hidden" name="grupo_id" value={grupoId} />}
          <input type="hidden" name="forma_recebimento" value={forma} />
          <div className="grid gap-1.5">
            <Label htmlFor="arquivo">Relação de pagamentos (CSV ou TXT)</Label>
            <Input
              id="arquivo"
              name="arquivo"
              type="file"
              accept=".csv,text/csv,.txt,text/plain"
              required
            />
            <p className="text-muted-foreground text-xs">
              {semFonte
                ? "Colunas: cpf + valor (sem fonte não há matrícula); nome é opcional."
                : "Colunas: cpf e/ou matricula (na fonte) + valor; nome é opcional e ajuda a cadastrar quem não for encontrado."}{" "}
              TXT com o mesmo cabeçalho e separador (; , ou tabulação) também vale; TXT
              em outro layout, PDF ou foto da relação vão pela aba Relatório (IA).
              Quem não for encontrado entra como “não encontrado no cadastro”.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={massaPendente}>
              {massaPendente ? <Loader2 className="animate-spin" /> : <FileUp />}
              {massaPendente ? "Importando…" : "Importar relação"}
            </Button>
            <Button variant="outline" asChild>
              <a href="/painel/filiados/receitas/modelo" download>
                <Download />
                Baixar planilha modelo
              </a>
            </Button>
          </div>
          {massa.jaLancado ? (
            <EscolhaJaLancado texto={massa.erro ?? ""} pendente={massaPendente} />
          ) : (
            massa.erro && (
              <Alert variant="destructive">
                <AlertDescription>{massa.erro}</AlertDescription>
              </Alert>
            )
          )}
          {massa.resultado && (
            <div className="grid gap-2 rounded-lg border p-3 text-sm">
              <p className="font-medium">
                Importação concluída:{" "}
                {massa.resultado.identificados.toLocaleString("pt-BR")}{" "}
                identificado{massa.resultado.identificados === 1 ? "" : "s"} ·{" "}
                {massa.resultado.naoEncontrados.toLocaleString("pt-BR")} não
                encontrado{massa.resultado.naoEncontrados === 1 ? "" : "s"} ·{" "}
                {massa.resultado.erros.length} linha
                {massa.resultado.erros.length === 1 ? "" : "s"} com erro
                {massa.resultado.substituidos
                  ? ` · ${massa.resultado.substituidos.toLocaleString("pt-BR")} lançamento(s) da relação anterior substituído(s)`
                  : ""}
              </p>
              {massa.resultado.erros.length > 0 && (
                <ul className="text-muted-foreground grid max-h-40 gap-0.5 overflow-y-auto text-xs">
                  {massa.resultado.erros.slice(0, 40).map((e, i) => (
                    <li key={i}>
                      linha {e.linha} · {e.motivo}
                    </li>
                  ))}
                  {massa.resultado.erros.length > 40 && (
                    <li>… e mais {massa.resultado.erros.length - 40}</li>
                  )}
                </ul>
              )}
              <p className="text-muted-foreground text-xs">
                Recarregue a página para ver a relação atualizada.
              </p>
            </div>
          )}
        </form>
      )}

      {modo === "individual" && (
        <form action={individualAction} {...envio2} className="grid gap-3">
          <input type="hidden" name="remessa_id" value={remessaId} />
          <input type="hidden" name="fonte_id" value={fonteId} />
          <input type="hidden" name="forma_recebimento" value={forma} />
          {individual.erro && (
            <Alert variant="destructive">
              <AlertDescription>{individual.erro}</AlertDescription>
            </Alert>
          )}
          {!semFonte && (
          <div className="grid gap-1.5">
            <Label htmlFor="filiado_id">Filiado ativo desta fonte</Label>
            <SelectNativo
              id="filiado_id"
              name="filiado_id"
              className="truncate"
              value={filiadoId}
              onChange={(e) => setFiliadoId(e.target.value)}
              disabled={ativosNaoPagantes.length === 0}
            >
              <option value="">
                {ativosNaoPagantes.length === 0
                  ? "Todos os ativos desta fonte já estão na relação"
                  : `Selecione — ${ativosNaoPagantes.length.toLocaleString("pt-BR")} fora da relação`}
              </option>
              {ativosNaoPagantes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome ?? "(sem nome)"}
                  {a.matriculaFonte
                    ? ` — na fonte ${a.matriculaFonte}`
                    : a.matriculaSindical
                      ? ` — matrícula sindical ${a.matriculaSindical}`
                      : ""}
                </option>
              ))}
            </SelectNativo>
            <p className="text-muted-foreground text-xs">
              {filiadoId
                ? "Filiado escolhido na lista: CPF e matrícula não são necessários."
                : "Ativos com vínculo em aberto na fonte que ainda não estão na relação. Se a pessoa não estiver aqui, informe o CPF ou a matrícula na fonte."}
            </p>
          </div>
          )}
          <div className={cn("grid gap-3", semFonte ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
            <div className="grid gap-1.5">
              <Label htmlFor="cpf">CPF{semFonte ? " *" : ""}</Label>
              <Input
                id="cpf"
                name="cpf"
                required={semFonte}
                inputMode="numeric"
                placeholder="000.000.000-00"
                disabled={Boolean(filiadoId)}
                onChange={(e) => {
                  e.target.value = mascaraCpf(e.target.value)
                }}
              />
            </div>
            {!semFonte && (
              <div className="grid gap-1.5">
                <Label htmlFor="matricula">Matrícula na fonte</Label>
                <Input
                  id="matricula"
                  name="matricula"
                  inputMode="numeric"
                  disabled={Boolean(filiadoId)}
                />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="contrib-valor">Valor *</Label>
              <Input
                id="contrib-valor"
                name="valor"
                inputMode="decimal"
                placeholder="0,00"
                required
              />
            </div>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={individualPendente} size="sm">
              {individualPendente ? (
                <Loader2 className="animate-spin" />
              ) : (
                <UserRoundPlus />
              )}
              Incluir contribuição
            </Button>
          </div>
        </form>
      )}

      {modo === "ia" && (
        <ImportarRelatorioIa remessaId={remessaId} fonteId={fonteId} forma={forma} grupoId={grupoId} />
      )}
      </>
      )}
    </div>
  )
}

/**
 * A fonte (ou o grupo) já tem lançamentos na remessa: o envio volta com a
 * pergunta, e o arquivo continua escolhido — cada botão reenvia o formulário
 * com a escolha (modo_existente).
 */
export function EscolhaJaLancado({ texto, pendente }: { texto: string; pendente: boolean }) {
  return (
    <Alert variant="warning">
      <AlertDescription className="grid gap-2">
        <p>{texto}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="modo_existente" value="substituir" size="sm" disabled={pendente}>
            Substituir a relação anterior
          </Button>
          <Button type="submit" name="modo_existente" value="somar" size="sm" variant="outline" disabled={pendente}>
            Somar aos lançamentos
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}
