"use client";

import { useActionState, useState } from "react";
import { Loader2, Send } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  ContaFornecedor,
  PixFornecedor,
} from "@/lib/db/compras-pagamento";

import { DetalhePagamento } from "../../compras/nova/detalhe-pagamento";
import { corrigirEstornoAction } from "./actions";
import { useEnvioFormulario } from "@/hooks/use-envio-formulario";
import { SelectNativo } from "@/components/ui/select-nativo";
import { Textarea } from "@/components/ui/textarea";


/**
 * Conferir e reencaminhar: a forma de pagamento e o "para onde" (chave ou
 * conta do fornecedor, código Pix, novo boleto), com o que foi conferido.
 */
export function CorrecaoEstornoForm({
  estornoId,
  formas,
  formaAtual,
  fornecedorId,
  buscarMeios,
  hoje,
  vencimentoAtual,
}: {
  estornoId: string;
  hoje: string;
  /** Já formatado para exibição. */
  vencimentoAtual: string | null;
  formas: readonly string[];
  formaAtual: string | null;
  fornecedorId: string | null;
  buscarMeios: (
    fornecedorId: string,
  ) => Promise<{ pix: PixFornecedor[]; contas: ContaFornecedor[] }>;
}) {
  const [forma, setForma] = useState(
    formaAtual && formas.includes(formaAtual) ? formaAtual : "",
  );
  const [estado, acao, pendente] = useActionState(corrigirEstornoAction, {});
  const envio = useEnvioFormulario(acao, estado);

  return (
    <form action={acao} {...envio} className="grid gap-4">
      <input type="hidden" name="id" value={estornoId} />
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="forma_pagamento">Forma de pagamento *</Label>
          <SelectNativo
            id="forma_pagamento"
            name="forma_pagamento"
            required
            value={forma}
            onChange={(e) => setForma(e.target.value)}
            className="truncate"
          >
            <option value="" disabled>
              Escolha…
            </option>
            {formas.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="vencimento">
            {forma === "Boleto"
              ? "Vencimento do novo boleto"
              : "Novo vencimento"}
          </Label>
          <Input id="vencimento" name="vencimento" type="date" min={hoje} />
          <p className="text-muted-foreground text-xs">
            Vencimento atual: {vencimentoAtual ?? "não informado"}. Em branco,
            mantém.
          </p>
        </div>
      </div>

      {/* Bloco próprio: o DetalhePagamento ocupa várias colunas no grid da compra. */}
      {forma && (
        <div>
          <DetalhePagamento
            key={forma}
            forma={forma}
            fornecedorId={fornecedorId ?? ""}
            cartoes={[]}
            caixas={[]}
            buscarMeios={buscarMeios}
          />
        </div>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor="observacao">O que foi conferido ou corrigido? *</Label>
        <Textarea
          id="observacao"
          name="observacao"
          rows={3}
          required
          minLength={10}
          placeholder="Ex.: confirmei por telefone com o fornecedor a nova chave Pix (CNPJ); a conta antiga foi encerrada."
        />
      </div>

      <p className="text-muted-foreground text-xs">
        A ordem volta para autorização — mesmo a que tinha autorização
        dispensada — e depois para a fila de pagamento do Financeiro.
      </p>
      <Button type="submit" disabled={pendente} className="justify-self-start">
        {pendente ? <Loader2 className="animate-spin" /> : <Send />}
        Reencaminhar para autorização
      </Button>
    </form>
  );
}
