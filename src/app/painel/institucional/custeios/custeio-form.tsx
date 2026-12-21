"use client"

import { useEffect, useMemo, useState } from "react"
import { useActionState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  CADENCIAS,
  PERIODICIDADES,
  TIPOS_BENEFICIARIO,
  type Cadencia,
  type TipoBeneficiario,
} from "@/lib/custeio-constantes"

import { FORMAS_ORDEM_CONTRATO } from "@/lib/compras-constantes"

import { EmpresaCombobox, type EmpresaOpcao } from "@/components/empresa-combobox"
import { ACEITA_NOTA, prepararArquivo } from "@/lib/arquivo-envio"
import { DetalhePagamento, type CaixaOpcao } from "../../compras/nova/detalhe-pagamento"
import { atualizarCusteioAction, criarCusteioAction, meiosDoBeneficiarioAction } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { SelectNativo } from "@/components/ui/select-nativo"

/** Rótulos da forma no custeio: quem recebe é o beneficiário. */
const ROTULO_FORMA: Record<(typeof FORMAS_ORDEM_CONTRATO)[number], string> = {
  Boleto: "Boleto",
  Pix: "Pix (chave do beneficiário)",
  "Pix (QR Code)": "Pix — código copia e cola / QR Code",
  "Depósito bancário (TED)": "TED (conta do beneficiário)",
  Dinheiro: "Dinheiro (caixa)",
}

type Opcao = { id: string; nome: string; detalhe?: string | null }

type FinalidadeOpcao = {
  id: string
  nome: string
  tipo_beneficiario_sugerido: string
}

export type CusteioInicial = {
  id: string
  finalidade_id: string | null
  tipo_beneficiario: string
  diretoria_integrante_id: string | null
  filiacao_id: string | null
  convidado_id: string | null
  fornecedor_id?: string | null
  beneficiario_nome: string | null
  descricao: string | null
  evento: string | null
  centro_custo_despesa_id: string | null
  projeto_id?: string | null
  cadencia: string
  valor_parcela: number | null
  num_parcelas: number | null
  periodicidade: string | null
  primeiro_vencimento: string | null
  forma_pagamento: string | null
  /** Já tem boleto anexado (editar sem trocar o arquivo mantém). */
  temBoleto?: boolean
  temFormalizacao?: boolean
}

export function CusteioForm({
  custeio,
  finalidades,
  centrosCusto,
  diretores,
  fornecedores = [],
  caixas = [],
  projetos = [],
  escolhaInicial,
  aoCancelarHref,
}: {
  custeio?: CusteioInicial
  finalidades: FinalidadeOpcao[]
  centrosCusto: Opcao[]
  diretores: Opcao[]
  /** Cadastro de fornecedores — de onde saem a "Assessoria" e o "Convidado externo". */
  fornecedores?: EmpresaOpcao[]
  /** Contas de caixa abertas (forma Dinheiro). */
  caixas?: CaixaOpcao[]
  /** Projetos em andamento: o custeio entra no gasto do escolhido. */
  projetos?: Opcao[]
  /** Beneficiário já escolhido ao abrir (o convidado recém-cadastrado). */
  escolhaInicial?: { tipo: TipoBeneficiario; id: string; nome: string }
  aoCancelarHref: string
}) {
  const [estado, formAction, pendente] = useActionState(
    custeio ? atualizarCusteioAction : criarCusteioAction,
    {}
  )
  const envio2 = useEnvioFormulario(formAction, estado)

  const idBeneficiarioInicial =
    custeio?.diretoria_integrante_id ??
    custeio?.filiacao_id ??
    custeio?.convidado_id ??
    custeio?.fornecedor_id ??
    escolhaInicial?.id ??
    ""

  const [finalidadeId, setFinalidadeId] = useState(custeio?.finalidade_id ?? "")
  const [tipo, setTipo] = useState<TipoBeneficiario>(
    (custeio?.tipo_beneficiario as TipoBeneficiario) ?? escolhaInicial?.tipo ?? "diretor"
  )
  const [beneficiarioId, setBeneficiarioId] = useState(idBeneficiarioInicial)
  const [beneficiarioNome, setBeneficiarioNome] = useState(
    custeio?.beneficiario_nome ?? escolhaInicial?.nome ?? ""
  )
  const [cadencia, setCadencia] = useState<Cadencia>(
    (custeio?.cadencia as Cadencia) ?? "pontual"
  )
  const formaInicial = (FORMAS_ORDEM_CONTRATO as readonly string[]).includes(custeio?.forma_pagamento ?? "")
    ? (custeio?.forma_pagamento as string)
    : ""
  const [forma, setForma] = useState(formaInicial)
  const [erroArquivo, setErroArquivo] = useState<string | null>(null)

  // Ao escolher a finalidade, sugere o tipo de beneficiário (se não for livre).
  const finalidadeSel = useMemo(
    () => finalidades.find((f) => f.id === finalidadeId),
    [finalidades, finalidadeId]
  )
  function aoTrocarFinalidade(id: string) {
    setFinalidadeId(id)
    const f = finalidades.find((x) => x.id === id)
    const sug = f?.tipo_beneficiario_sugerido
    if (sug && sug !== "livre" && sug !== tipo) {
      setTipo(sug as TipoBeneficiario)
      setBeneficiarioId("")
      setBeneficiarioNome("")
    }
  }

  return (
    <form action={formAction} {...envio2} className="grid gap-5">
      {custeio && <input type="hidden" name="custeio_id" value={custeio.id} />}
      <input type="hidden" name="tipo_beneficiario" value={tipo} />
      <input type="hidden" name="beneficiario_id" value={beneficiarioId} />

      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="finalidade_id">Finalidade</Label>
          <SelectNativo
            id="finalidade_id"
            name="finalidade_id"
            className="truncate"
            value={finalidadeId}
            onChange={(e) => aoTrocarFinalidade(e.target.value)}
          >
            <option value="">Escolha a finalidade…</option>
            {finalidades.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </SelectNativo>
          {finalidadeSel && (
            <p className="text-muted-foreground text-xs">
              Centro de custo padrão desta finalidade é aplicado
              automaticamente, salvo se você escolher outro abaixo.
            </p>
          )}
        </div>

        <div className="grid gap-1.5">
          <Label>Tipo de beneficiário</Label>
          <div className="flex flex-wrap gap-3 pt-1.5">
            {TIPOS_BENEFICIARIO.map((t) => (
              <label key={t.chave} className="flex items-center gap-1.5 text-sm">
                <input
                  type="radio"
                  name="tipo_radio"
                  checked={tipo === t.chave}
                  onChange={() => {
                    setTipo(t.chave)
                    setBeneficiarioId("")
                    setBeneficiarioNome("")
                  }}
                />
                {t.rotulo}
              </label>
            ))}
          </div>
        </div>
      </div>

      <SeletorBeneficiario
        tipo={tipo}
        diretores={diretores}
        fornecedores={fornecedores}
        beneficiarioId={beneficiarioId}
        beneficiarioNome={beneficiarioNome}
        onSelecionar={(id, nome) => {
          setBeneficiarioId(id)
          setBeneficiarioNome(nome)
        }}
      />

      <div className="grid gap-1.5">
        <Label htmlFor="descricao">Descrição / motivo</Label>
        <Textarea
          id="descricao"
          name="descricao"
          rows={2}
          placeholder="Ex.: diárias e passagens para o congresso da categoria."
          defaultValue={custeio?.descricao ?? ""}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="evento">Evento (opcional)</Label>
          <Input
            id="evento"
            name="evento"
            defaultValue={custeio?.evento ?? ""}
            placeholder="Nome do evento, quando aplicável"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="centro_custo_despesa_id">
            Centro de custo (opcional — padrão da finalidade)
          </Label>
          <SelectNativo
            id="centro_custo_despesa_id"
            name="centro_custo_despesa_id"
            className="truncate"
            defaultValue={custeio?.centro_custo_despesa_id ?? ""}
          >
            <option value="">Usar o padrão da finalidade</option>
            {centrosCusto.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="projeto_id">Projeto (opcional)</Label>
        <SelectNativo id="projeto_id" name="projeto_id" className="truncate" defaultValue={custeio?.projeto_id ?? ""}>
          <option value="">Sem projeto</option>
          {projetos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </SelectNativo>
        <p className="text-muted-foreground text-xs">
          As ordens do custeio entram no gasto do projeto escolhido (Ferramentas → Projetos).
        </p>
      </div>

      <fieldset className="border-border grid gap-4 rounded-md border p-4">
        <legend className="text-muted-foreground px-1 text-xs">
          Valor e cadência
        </legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <Label htmlFor="valor_parcela">Valor da parcela (R$)</Label>
            <Input
              id="valor_parcela"
              name="valor_parcela"
              inputMode="decimal"
              placeholder="0,00"
              defaultValue={
                custeio?.valor_parcela != null
                  ? String(custeio.valor_parcela).replace(".", ",")
                  : ""
              }
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Cadência</Label>
            <div className="flex flex-wrap gap-3 pt-1.5">
              {CADENCIAS.map((c) => (
                <label
                  key={c.chave}
                  className="flex items-center gap-1.5 text-sm"
                >
                  <input
                    type="radio"
                    name="cadencia"
                    value={c.chave}
                    checked={cadencia === c.chave}
                    onChange={() => setCadencia(c.chave)}
                  />
                  {c.rotulo}
                </label>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="primeiro_vencimento">
              {cadencia === "recorrente"
                ? "1º vencimento"
                : "Vencimento (opcional)"}
            </Label>
            <Input
              id="primeiro_vencimento"
              name="primeiro_vencimento"
              type="date"

              defaultValue={custeio?.primeiro_vencimento?.slice(0, 10) ?? ""}
            />
          </div>
        </div>

        {cadencia === "recorrente" && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="periodicidade">Periodicidade</Label>
              <SelectNativo
                id="periodicidade"
                name="periodicidade"
                className="truncate"
                defaultValue={custeio?.periodicidade ?? "mensal"}
              >
                {PERIODICIDADES.filter((p) => p.chave !== "unica").map((p) => (
                  <option key={p.chave} value={p.chave}>
                    {p.rotulo}
                  </option>
                ))}
              </SelectNativo>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="num_parcelas">Nº de parcelas</Label>
              <Input
                id="num_parcelas"
                name="num_parcelas"
                type="number"
                min={1}
                defaultValue={custeio?.num_parcelas ?? 1}
              />
            </div>
          </div>
        )}

      </fieldset>

      <fieldset className="border-border grid gap-4 rounded-md border p-4">
        <legend className="text-muted-foreground px-1 text-xs">Forma de pagamento</legend>
        {custeio?.forma_pagamento && !formaInicial && (
          <p className="text-muted-foreground text-xs">
            Registrada antes como &quot;{custeio.forma_pagamento}&quot; — escolha a forma abaixo.
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-3">
          <div className="grid gap-1.5">
            <Label htmlFor="forma_pagamento">Forma *</Label>
            <SelectNativo
              id="forma_pagamento"
              name="forma_pagamento"
              required
              value={forma}
              onChange={(e) => setForma(e.target.value)}
              className="truncate"
            >
              <option value="" disabled>
                Escolha a forma
              </option>
              {FORMAS_ORDEM_CONTRATO.map((f) => (
                <option key={f} value={f}>
                  {ROTULO_FORMA[f]}
                </option>
              ))}
            </SelectNativo>
          </div>
          {forma === "Boleto" && cadencia === "recorrente" ? (
            <p className="text-muted-foreground self-end text-xs md:col-span-2">
              Custeio recorrente por boleto: o boleto de cada parcela se anexa na tela da ordem, no
              Financeiro (quem tem Ordens de pagamento). Na tela do custeio vai só o documento fiscal.
            </p>
          ) : (
            forma && (
              <DetalhePagamento
                key={`${forma}-${tipo}-${beneficiarioId}`}
                forma={forma}
                fornecedorId={beneficiarioId ? `${tipo}:${beneficiarioId}` : ""}
                cartoes={[]}
                caixas={caixas}
                buscarMeios={meiosDoBeneficiarioAction}
                futuro
                favorecido="beneficiário"
              />
            )
          )}
        </div>
        {forma === "Boleto" && custeio?.temBoleto && (
          <>
            <input type="hidden" name="boleto_atual" value="1" />
            <p className="text-muted-foreground text-xs">Já há um boleto anexado — envie outro só para trocar.</p>
          </>
        )}
      </fieldset>

      <div className="grid gap-1.5 sm:max-w-xl">
        <Label htmlFor="formalizacao">
          Formalização do custeio (PDF ou foto{custeio?.temFormalizacao ? " — substitui a atual" : ""})
        </Label>
        <Input
          id="formalizacao"
          name="formalizacao"
          type="file"
          accept={ACEITA_NOTA}
          onChange={async (e) => {
            const { erro } = await prepararArquivo(e.currentTarget)
            setErroArquivo(erro ?? null)
          }}
        />
        <p className="text-muted-foreground text-xs">
          Convite, ofício, ata ou termo que justifica o custeio — aparece na ordem de pagamento e no extrato.
        </p>
        {erroArquivo && <p className="text-destructive text-xs">{erroArquivo}</p>}
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          {custeio ? "Salvar custeio" : "Criar custeio (rascunho)"}
        </Button>
        <Button type="button" variant="ghost" asChild>
          <a href={aoCancelarHref}>Cancelar</a>
        </Button>
      </div>
    </form>
  )
}

function SeletorBeneficiario({
  tipo,
  diretores,
  fornecedores,
  beneficiarioId,
  beneficiarioNome,
  onSelecionar,
}: {
  tipo: TipoBeneficiario
  diretores: Opcao[]
  fornecedores: EmpresaOpcao[]
  beneficiarioId: string
  beneficiarioNome: string
  onSelecionar: (id: string, nome: string) => void
}) {
  if (tipo === "convidado") {
    // Convidado (21/12/2026): sai do cadastro de fornecedores, sem cadastro à parte.
    return (
      <div className="grid gap-1.5">
        <Label>Convidado</Label>
        <EmpresaCombobox
          key="convidado"
          empresas={fornecedores}
          name="convidado_fornecedor_id"
          defaultId={beneficiarioId || undefined}
          onChange={(id) => {
            const f = fornecedores.find((x) => x.id === id)
            onSelecionar(id ?? "", f?.nome ?? "")
          }}
        />
        <p className="text-muted-foreground text-xs">
          Busque pelo nome ou CPF no cadastro de fornecedores — Pix e contas são os de lá. Não está?{" "}
          <Link href="/painel/institucional/custeios/convidados/novo" className="underline">
            Cadastrar convidado
          </Link>
          .
        </p>
      </div>
    )
  }

  if (tipo === "assessoria") {
    return (
      <div className="grid gap-1.5">
        <Label>Assessoria</Label>
        <EmpresaCombobox
          key="assessoria"
          empresas={fornecedores}
          name="assessoria_fornecedor_id"
          defaultId={beneficiarioId || undefined}
          onChange={(id) => {
            const f = fornecedores.find((x) => x.id === id)
            onSelecionar(id ?? "", f?.nome ?? "")
          }}
        />
        <p className="text-muted-foreground text-xs">
          Vem do cadastro de fornecedores — Pix e contas são os do fornecedor.{" "}
          <Link href="/painel/compras/fornecedores/novo" className="underline">
            Cadastrar fornecedor
          </Link>
          .
        </p>
      </div>
    )
  }

  if (tipo === "diretor") {
    const opcoes = diretores
    return (
      <div className="grid gap-1.5">
        <Label htmlFor="beneficiario_sel">Diretor</Label>
        <SelectNativo
          id="beneficiario_sel"
          className="truncate"
          value={beneficiarioId}
          onChange={(e) => {
            const op = opcoes.find((o) => o.id === e.target.value)
            onSelecionar(e.target.value, op?.nome ?? "")
          }}
        >
          <option value="">Escolha…</option>
          {opcoes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nome}
              {o.detalhe ? ` — ${o.detalhe}` : ""}
            </option>
          ))}
        </SelectNativo>
      </div>
    )
  }

  return (
    <AutocompleteFiliado
      beneficiarioId={beneficiarioId}
      beneficiarioNome={beneficiarioNome}
      onSelecionar={onSelecionar}
    />
  )
}

function AutocompleteFiliado({
  beneficiarioId,
  beneficiarioNome,
  onSelecionar,
}: {
  beneficiarioId: string
  beneficiarioNome: string
  onSelecionar: (id: string, nome: string) => void
}) {
  const [termo, setTermo] = useState(beneficiarioNome)
  const [resultados, setResultados] = useState<Opcao[]>([])
  const [aberto, setAberto] = useState(false)
  const [buscando, setBuscando] = useState(false)

  useEffect(() => {
    if (beneficiarioId) return // já selecionado
    const t = termo.trim()
    let ativo = true
    const timer = setTimeout(async () => {
      if (t.length < 2) {
        if (ativo) setResultados([])
        return
      }
      setBuscando(true)
      try {
        const resp = await fetch(
          `/painel/institucional/custeios/busca-beneficiario?q=${encodeURIComponent(t)}`
        )
        const dados = (await resp.json()) as { resultados?: Opcao[] }
        if (ativo) {
          setResultados(dados.resultados ?? [])
          setAberto(true)
        }
      } finally {
        if (ativo) setBuscando(false)
      }
    }, 300)
    return () => {
      ativo = false
      clearTimeout(timer)
    }
  }, [termo, beneficiarioId])

  return (
    <div className="grid gap-1.5">
      <Label htmlFor="filiado_busca">Filiado</Label>
      <div className="relative">
        <Input
          id="filiado_busca"
          autoComplete="off"
          value={termo}
          placeholder="Nome ou CPF do filiado"
          onChange={(e) => {
            setTermo(e.target.value)
            if (beneficiarioId) onSelecionar("", "")
          }}
          onFocus={() => resultados.length > 0 && setAberto(true)}
        />
        {buscando && (
          <Loader2 className="text-muted-foreground absolute top-2.5 right-2.5 size-4 animate-spin" />
        )}
        {aberto && resultados.length > 0 && !beneficiarioId && (
          <ul className="border-border bg-background absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-md border shadow-md">
            {resultados.map((r) => (
              <li key={r.id}>
                {/* eslint-disable-next-line no-restricted-syntax -- opção da lista de resultados da busca: não parece botão */}
                <button
                  type="button"
                  className="hover:bg-muted w-full px-3 py-1.5 text-left text-sm"
                  onClick={() => {
                    onSelecionar(r.id, r.nome)
                    setTermo(r.nome)
                    setAberto(false)
                  }}
                >
                  {r.nome}
                  {r.detalhe && (
                    <span className="text-muted-foreground">
                      {" "}
                      — {r.detalhe}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {beneficiarioId && (
        <p className="text-success-fg text-xs">Selecionado: {beneficiarioNome}</p>
      )}
    </div>
  )
}
