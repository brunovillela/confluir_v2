"use client"

import { useActionState } from "react"
import Link from "next/link"
import { Download, FileUp, Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { importarFiliadosCsv } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario";

const SELECT =
  "border-input bg-background text-foreground h-9 w-full max-w-md truncate rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

export type OpcaoFonte = { id: string; nome: string }

/** Importação de filiados em massa (CSV), escolhendo a fonte pagadora. */
export function ImportarFiliados({ fontes }: { fontes: OpcaoFonte[] }) {
  const [estado, formAction, pendente] = useActionState(importarFiliadosCsv, {})
  const envio = useEnvioFormulario(formAction, estado);
  const r = estado.resultado

  return (
    <div className="grid gap-4">
      <form action={formAction} {...envio} className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="fonte_id">Fonte pagadora</Label>
          <select id="fonte_id" name="fonte_id" required className={SELECT} defaultValue="">
            <option value="" disabled>
              Selecione a fonte…
            </option>
            {fontes.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="arquivo">Planilha CSV</Label>
          <Input
            id="arquivo"
            name="arquivo"
            type="file"
            accept=".csv,text/csv"
            required
            className="max-w-md"
          />
          <p className="text-muted-foreground text-xs">
            Colunas obrigatórias: nome_completo e cpf. CPF já cadastrado (em qualquer
            grafia) ganha um vínculo com a fonte escolhida (nada do cadastro é
            sobrescrito; cadastro unido a outro leva o vínculo ao que ficou); CPF novo
            cria o filiado com condição “Ativo” (ou a da coluna “condicao”). CPF novo
            com o nome e o nascimento de outro cadastro fica de fora para conferir.
            Limite de 10.000 linhas.
          </p>
        </div>
        <label className="flex max-w-md items-start gap-2 text-sm">
          <Checkbox name="criar_duplicados" className="mt-0.5" />
          <span>
            Criar mesmo assim os possíveis duplicados{" "}
            <span className="text-muted-foreground">
              (use depois de conferir que são pessoas diferentes)
            </span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <FileUp />}
            {pendente ? "Importando…" : "Importar filiados"}
          </Button>
          <Button variant="outline" asChild>
            <a href="/painel/filiados/importar/modelo" download>
              <Download />
              Baixar modelo da planilha
            </a>
          </Button>
        </div>
      </form>

      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}

      {r && (
        <div className="grid gap-3 rounded-lg border p-4">
          <p className="text-sm font-medium">
            Importação concluída — {r.totalLinhas.toLocaleString("pt-BR")}{" "}
            linha{r.totalLinhas === 1 ? "" : "s"} processada
            {r.totalLinhas === 1 ? "" : "s"}
          </p>
          <ul className="grid gap-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <li>
              <span className="text-2xl font-semibold tabular-nums">
                {r.criados.toLocaleString("pt-BR")}
              </span>
              <span className="text-muted-foreground block text-xs">
                filiados novos criados
              </span>
            </li>
            <li>
              <span className="text-2xl font-semibold tabular-nums">
                {r.vinculados.toLocaleString("pt-BR")}
              </span>
              <span className="text-muted-foreground block text-xs">
                já cadastrados — vínculo adicionado
              </span>
            </li>
            <li>
              <span className="text-2xl font-semibold tabular-nums">
                {r.ignorados.toLocaleString("pt-BR")}
              </span>
              <span className="text-muted-foreground block text-xs">
                ignorados (vínculo aberto já existia)
              </span>
            </li>
            <li>
              <span
                className={`text-2xl font-semibold tabular-nums ${r.erros.length > 0 ? "text-destructive" : ""}`}
              >
                {r.erros.length.toLocaleString("pt-BR")}
              </span>
              <span className="text-muted-foreground block text-xs">
                linhas com erro
              </span>
            </li>
          </ul>
          {r.pelaMesclagem > 0 && (
            <p className="text-muted-foreground text-xs">
              {r.pelaMesclagem.toLocaleString("pt-BR")} CPF(s) estavam num cadastro unido a outro: o
              vínculo foi para o cadastro que ficou.
            </p>
          )}
          {r.possiveisDuplicados.length > 0 && (
            <div className="grid gap-1 border-t pt-3">
              <p className="text-sm font-medium">
                {r.possiveisDuplicados.length.toLocaleString("pt-BR")} possível(is) duplicado(s) — não
                criados
              </p>
              <p className="text-muted-foreground text-xs">
                O CPF é novo, mas o nome bate com outro cadastro (com o mesmo nascimento, ou um
                cadastro sem CPF). Se for a mesma pessoa, corrija o CPF do cadastro existente e
                importe de novo; se forem pessoas diferentes, importe marcando “Criar mesmo assim”.
              </p>
              <ul className="grid max-h-64 gap-1 overflow-y-auto text-xs">
                {r.possiveisDuplicados.slice(0, 100).map((d) => (
                  <li key={d.linha}>
                    <span className="tabular-nums">linha {d.linha}</span> · {d.nome} ({d.cpf}) →{" "}
                    {d.cadastros.map((c, i) => (
                      <span key={c.id}>
                        {i > 0 && ", "}
                        <Link href={`/painel/filiados/${c.id}`} className="text-primary hover:underline" target="_blank">
                          {c.nome ?? "(sem nome)"}
                        </Link>
                        <span className="text-muted-foreground">
                          {" "}
                          (CPF {c.cpf || "—"}, matrícula {c.matricula || "—"}, {c.condicao ?? "sem condição"})
                        </span>
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {r.erros.length > 0 && (
            <div className="grid gap-1 border-t pt-3">
              <p className="text-muted-foreground text-xs font-medium">
                Erros (linha da planilha · motivo):
              </p>
              <ul className="text-muted-foreground grid max-h-48 gap-0.5 overflow-y-auto text-xs">
                {r.erros.slice(0, 50).map((e, i) => (
                  <li key={i}>
                    <span className="tabular-nums">linha {e.linha}</span> ·{" "}
                    {e.motivo}
                  </li>
                ))}
                {r.erros.length > 50 && (
                  <li>… e mais {r.erros.length - 50} erros</li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
