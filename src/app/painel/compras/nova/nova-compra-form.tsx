"use client"

import { startTransition, useActionState, useEffect, useRef, useState } from "react"
import {
  Building2,
  CheckCircle2,
  FileSearch,
  Loader2,
  PencilLine,
  Send,
  Sparkles,
  ShoppingCart,
  TriangleAlert,
} from "lucide-react"

import { ConfirmacaoAuditoria } from "@/components/confirmacao-auditoria"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  FORMA_PAGA_NO_ATO,
  FORMAS_PAGAMENTO_COMPRAS,
  hojeLocalISO,
} from "@/lib/compras-constantes"
import { calcularRpaPadrao, FORMAS_PAGAMENTO_RPA, type ConfigRpa } from "@/lib/rpa-calculo"
import { parseValorBR } from "@/lib/valores"
import { formatarCnpjCpf } from "@/lib/mascaras"
import { cn } from "@/lib/utils"

import {
  EmpresaCombobox as FornecedorCombobox,
  type EmpresaOpcao as FornecedorOpcao,
} from "@/components/empresa-combobox"
import { criarCompra } from "./actions"
import { situacaoDoPrestadorRpa } from "../rpa/actions"
import { MemoriaIrrfMes } from "../rpa/memoria-mes"
import { ACEITA_NOTA, LIMITE_ENVIO, prepararArquivo } from "@/lib/arquivo-envio"
import {
  DetalhePagamento,
  type CaixaOpcao,
  type CartaoOpcao,
} from "./detalhe-pagamento"
import {
  cadastrarFornecedorDaNota,
  conferirDescricaoAction,
  gerarRedacaoCompra,
  type ConferenciaDescricao,
  lerNotaCompra,
  type FornecedorDaNota,
  type LeituraNota,
} from "./ia-actions"
import { ErroNoCampo } from "@/components/ui/erro-no-campo"
import { UNIDADES_COMPRA } from "@/lib/compras-quantidade"
import type { InicialCompra } from "@/lib/db/compras-repetir"
import { CotacaoDireta } from "./cotacao-direta"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"

type Opcao = { id: string; nome: string }
type CentroOpcao = { id: string; nome: string; departamentoId: string | null }
type ProjetoOpcao = { id: string; nome: string; centroCustoId: string | null }
type Modo = "manual" | "semi"
export type RpaAvulsoOpcao = {
  id: string
  numero: number | null
  fornecedorId: string
  descricao: string | null
  valorBruto: number
  valorLiquido: number
  assinado: boolean
}

const moedaBR = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export function NovaCompraForm({
  departamentos,
  centrosCusto,
  projetos,
  contratos = [],
  fornecedores: fornecedoresIniciais,
  cartoes,
  caixas,
  compradores = [],
  compradorPadrao = null,
  rpaConfig = null,
  rpaPatronal = null,
  rpasAvulsos = [],
  permiteViaCompras = true,
  permiteDireta = true,
  creditos = {},
  inicial = null,
  limiteDireta = null,
}: {
  /** Limite da aquisição direta (regra da auditoria ativa); acima dele, a seção Cotação. */
  limiteDireta?: number | null
  /** Repetir compra: o formulário abre com o que se repete da compra de origem. */
  inicial?: InicialCompra | null
  /** Saldo de crédito (compra cancelada pelo vendedor) por fornecedor. */
  creditos?: Record<string, number>
  /** "Aquisição — editar": solicitação para o setor de compras. */
  permiteViaCompras?: boolean
  /** "Aquisição — registrar aquisição direta". */
  permiteDireta?: boolean
  departamentos: Opcao[]
  centrosCusto: CentroOpcao[]
  projetos: ProjetoOpcao[]
  /** Contratos ativos: a compra pode ser feita no âmbito de um (17/11/2026). */
  contratos?: { id: string; nome: string; fornecedorNome: string | null }[]
  fornecedores: FornecedorOpcao[]
  /** Cartões ativos da entidade (pagamento em cartão). */
  cartoes: CartaoOpcao[]
  /** Contas de caixa abertas (pagamento em dinheiro). */
  caixas: CaixaOpcao[]
  /** Funcionários e diretores ativos: quem comprou (aquisição direta). */
  compradores?: { id: string; nome: string; origem: string }[]
  /** Quem lança — vem selecionado, mas pode ser trocado. */
  compradorPadrao?: string | null
  /** Tabelas do RPA (prévia do RPA com as alíquotas padrão). */
  rpaConfig?: ConfigRpa | null
  /** INSS patronal (%) — a prévia do RPA mostra o custo total para a entidade. */
  rpaPatronal?: number | null
  /** RPAs avulsos (sem ordem) — escolhidos pelo fornecedor da compra. */
  rpasAvulsos?: RpaAvulsoOpcao[]
}) {
  const [estado, formAction, pendente] = useActionState(criarCompra, {})
  const formRef = useRef<HTMLFormElement>(null)
  // Com uma só modalidade permitida, ela vem fixa.
  const [direta, setDireta] = useState(
    inicial ? (inicial.direta ? permiteDireta : !permiteViaCompras) : !permiteViaCompras && permiteDireta
  )
  const [comProjeto, setComProjeto] = useState(!!inicial?.projetoId)
  // Entregue no ato da compra? Na compra direta o normal é sim (já veio);
  // na solicitação, não (o comprador ainda vai comprar). Sem entrega no ato,
  // limite e local para receber passam a ser obrigatórios.
  const [noAtoDireta, setNoAtoDireta] = useState(true)
  const [noAtoVia, setNoAtoVia] = useState(false)
  const noAto = direta ? noAtoDireta : noAtoVia
  const setNoAto = direta ? setNoAtoDireta : setNoAtoVia

  // Aquisição direta: preencher à mão ou a partir da nota (semiautomático).
  const [modo, setModo] = useState<Modo | null>(inicial?.direta ? "manual" : null)

  // Departamento solicitante → filtra os centros de custo (A3).
  const [depto, setDepto] = useState(
    inicial?.departamentoId && departamentos.some((d) => d.id === inicial.departamentoId) ? inicial.departamentoId : ""
  )
  const [centroManual, setCentroManual] = useState(inicial?.centroCustoId ?? "")
  const [projetoId, setProjetoId] = useState(inicial?.projetoId ?? "")
  const [comContrato, setComContrato] = useState(false)
  const [contratoId, setContratoId] = useState("")

  const centrosVisiveis = depto
    ? centrosCusto.filter((c) => c.departamentoId === depto)
    : centrosCusto

  // Vinculada a projeto: o centro do projeto é atribuído à despesa (A1) e o
  // campo fica travado nesse valor. Sem projeto (ou projeto sem centro), o
  // usuário escolhe entre os centros do departamento.
  const projetoSel = comProjeto
    ? projetos.find((p) => p.id === projetoId)
    : undefined
  const centroDoProjeto = projetoSel?.centroCustoId ?? ""
  const centroTravado = Boolean(centroDoProjeto)
  const centroSelecionado = centroTravado
    ? centroDoProjeto
    : centrosVisiveis.some((c) => c.id === centroManual)
      ? centroManual
      : ""
  const nomeCentroProjeto =
    centrosCusto.find((c) => c.id === centroDoProjeto)?.nome ?? ""

  const produtoRef = useRef<HTMLTextAreaElement>(null)
  const observacaoRef = useRef<HTMLTextAreaElement>(null)
  const quantidadeRef = useRef<HTMLInputElement>(null)
  const unidadeRef = useRef<HTMLInputElement>(null)
  const finalidadeRef = useRef<HTMLInputElement>(null)
  const [iaPendente, setIaPendente] = useState(false)
  const [iaErro, setIaErro] = useState<string | null>(null)
  // Conferência da descrição com a régua da auditoria, antes de gravar.
  const [conferencia, setConferencia] = useState<ConferenciaDescricao | null>(null)
  const [conferindo, setConferindo] = useState(false)
  const conferidoRef = useRef("")

  // Fornecedores: a lista cresce quando um fornecedor é cadastrado pela nota;
  // `comboVersao` remonta o combobox para ele assumir a nova escolha.
  const [fornecedores, setFornecedores] = useState(fornecedoresIniciais)
  const [fornecedorId, setFornecedorId] = useState(inicial?.fornecedorId ?? "")
  const [comboVersao, setComboVersao] = useState(0)

  // Leitura da nota.
  const notaRef = useRef<HTMLInputElement>(null)
  const [notaNome, setNotaNome] = useState("")
  const [lendo, setLendo] = useState(false)
  const [leituraErro, setLeituraErro] = useState<string | null>(null)
  const [leitura, setLeitura] = useState<LeituraNota | null>(null)
  // Remonta os campos pré-preenchidos a cada leitura.
  const [leituraVersao, setLeituraVersao] = useState(0)
  const [novoFornecedor, setNovoFornecedor] = useState<FornecedorDaNota | null>(null)
  const [cadastrando, setCadastrando] = useState(false)
  const [cadastroErro, setCadastroErro] = useState<string | null>(null)
  const [cadastrado, setCadastrado] = useState<string | null>(null)

  const [arquivoErro, setArquivoErro] = useState<string | null>(null)
  const [forma, setForma] = useState(inicial?.formaPagamento ?? "")
  // Tipo da compra e, no serviço de autônomo, o pagamento por RPA.
  const [tipo, setTipo] = useState<string>(inicial?.tipo ?? "")
  const [rpaMarcado, setRpaMarcado] = useState(false)
  const [envioErro, setEnvioErro] = useState<string | null>(null)

  const semi = direta && modo === "semi"
  // Na compra direta, os campos só aparecem depois da escolha do modo — e, no
  // semiautomático, depois da leitura da nota.
  const mostrarCampos = !direta || modo === "manual" || (semi && leitura !== null)
  // RPA só para serviço prestado por pessoa física (CPF no cadastro — a mesma
  // regra do servidor) e sem nota em mãos (no semiautomático a nota já veio).
  const fornecedorPf = fornecedores.some(
    (f) => f.id === fornecedorId && (f.cnpj_cpf ?? "").replace(/\D/g, "").length === 11
  )
  const rpaDisponivel = direta && !semi && tipo === "servico" && fornecedorPf
  const porRpa = rpaDisponivel && rpaMarcado
  // Documento fiscal do RPA: um novo (alíquotas padrão, a partir do bruto ou
  // do líquido) ou um RPA avulso já emitido para este fornecedor.
  const [rpaOrigem, setRpaOrigem] = useState<"novo" | "avulso">("novo")
  const [rpaBase, setRpaBase] = useState<"liquido" | "bruto">("liquido")
  const [rpaId, setRpaId] = useState("")
  const [valorTxt, setValorTxt] = useState("")
  const avulsosDoFornecedor = rpasAvulsos.filter((r) => r.fornecedorId === fornecedorId)
  const rpaEscolhido = porRpa && rpaOrigem === "avulso" ? avulsosDoFornecedor.find((r) => r.id === rpaId) : undefined
  const valorDigitado = parseValorBR(valorTxt)
  // Lida da nota (semi), o valor vem no campo sem passar pelo onChange.
  const valorParaLimite = valorDigitado ?? (semi && leitura?.valor ? parseValorBR(String(leitura.valor)) : null)
  // Antes de cadastrar: o limite de RPAs do prestador (mês de emissão do RPA
  // novo e mês do "Pagar em") e o NIT/PIS que falta. O servidor confere de novo.
  const [vencimentoTxt, setVencimentoTxt] = useState("")
  const [situacaoRpa, setSituacaoRpa] = useState<Awaited<ReturnType<typeof situacaoDoPrestadorRpa>> | null>(null)
  const soPagamentoRpa = rpaOrigem === "avulso"
  useEffect(() => {
    if (!porRpa || !fornecedorId) return
    let vivo = true
    const t = setTimeout(() => {
      situacaoDoPrestadorRpa({ fornecedorId, pagarEm: vencimentoTxt || null, soPagamento: soPagamentoRpa })
        .then((r) => vivo && setSituacaoRpa(r))
        .catch(() => undefined)
    }, 300)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [porRpa, fornecedorId, vencimentoTxt, soPagamentoRpa])
  const situacaoRpaAtual = porRpa && fornecedorId ? situacaoRpa : null
  // A prévia apura o IRRF com os outros RPAs do prestador no mês do "Pagar em".
  const previaRpa =
    porRpa && rpaOrigem === "novo" && rpaConfig && valorDigitado && valorDigitado > 0
      ? calcularRpaPadrao(valorDigitado, rpaBase, rpaConfig, situacaoRpaAtual?.noMes ?? null)
      : null
  const patronalPrevia =
    previaRpa && rpaPatronal !== null ? Math.round(previaRpa.valorBruto * rpaPatronal) / 100 : null

  // Marketplace: a nota costuma chegar depois, emitida pelo vendedor.
  const [notaDepois, setNotaDepois] = useState(true)
  const ehMarketplace =
    direta && !semi && !porRpa && fornecedores.some((f) => f.id === fornecedorId && f.marketplace)
  const semNotaAgora = ehMarketplace && notaDepois

  function escolherFornecedor(opcao: FornecedorOpcao) {
    setFornecedores((lista) =>
      lista.some((f) => f.id === opcao.id) ? lista : [opcao, ...lista]
    )
    setFornecedorId(opcao.id)
    setComboVersao((v) => v + 1)
  }

  async function melhorarTexto() {
    setIaErro(null)
    const produto = produtoRef.current?.value.trim() ?? ""
    if (produto.length < 3) {
      setIaErro("Escreva um rascunho do produto ou serviço primeiro.")
      return
    }
    setIaPendente(true)
    const tipo = (
      produtoRef.current?.form?.elements.namedItem(
        "e_produto"
      ) as HTMLSelectElement | null
    )?.value
    const qtd = [quantidadeRef.current?.value.trim(), unidadeRef.current?.value.trim()].filter(Boolean).join(" ")
    const r = await gerarRedacaoCompra({
      produto,
      quantidade: qtd || undefined,
      observacao: observacaoRef.current?.value ?? "",
      tipo: tipo || undefined,
      direta,
    })
    setIaPendente(false)
    if (r.erro) {
      setIaErro(r.erro)
      return
    }
    if (r.produto && produtoRef.current) produtoRef.current.value = r.produto
    if (r.observacao && observacaoRef.current) {
      observacaoRef.current.value = r.observacao
    }
    void conferirDescricao()
  }

  /** Ao sair do campo (ou depois da IA): a auditoria apontaria algo? */
  async function conferirDescricao() {
    const produto = produtoRef.current?.value.trim() ?? ""
    if (produto.length < 10) {
      conferidoRef.current = ""
      setConferencia(null)
      return
    }
    const quantidade = quantidadeRef.current?.value.trim() ?? ""
    const unidade = unidadeRef.current?.value.trim() ?? ""
    const finalidade = finalidadeRef.current?.value.trim() ?? ""
    const projeto = projetoSel?.nome ?? ""
    const chave = [produto, quantidade, unidade, finalidade, projeto].join("|")
    if (chave === conferidoRef.current) return
    conferidoRef.current = chave
    const valor = (produtoRef.current?.form?.elements.namedItem("valor") as HTMLInputElement | null)?.value
    setConferindo(true)
    const r = await conferirDescricaoAction({
      produto,
      valor: valor || undefined,
      quantidade,
      unidade,
      finalidade,
      projeto: projeto || undefined,
    }).catch(() => null)
    // Mudou enquanto a IA lia: vale a próxima conferência.
    if (conferidoRef.current !== chave) return
    setConferindo(false)
    setConferencia(r && r.status !== "na" ? r : null)
  }

  async function aoEscolherNota() {
    setLeituraErro(null)
    const input = notaRef.current
    if (!input) return
    const { arquivo, erro } = await prepararArquivo(input)
    if (erro) setLeituraErro(erro)
    setNotaNome(arquivo?.name ?? "")
  }

  async function lerNota() {
    const arquivo = notaRef.current?.files?.[0]
    if (!arquivo) {
      setLeituraErro("Selecione o arquivo da nota ou do cupom.")
      return
    }
    setLeituraErro(null)
    setCadastroErro(null)
    setCadastrado(null)
    setLendo(true)
    const fd = new FormData()
    fd.set("nota_fiscal", arquivo)
    const r = await lerNotaCompra(fd)
    setLendo(false)
    if (r.erro) {
      setLeituraErro(r.erro)
      return
    }
    setLeitura(r)
    setForma(r.forma_pagamento ?? "")
    setTipo(r.e_produto ?? "")
    setLeituraVersao((v) => v + 1)
    if (r.fornecedorExistente) {
      const { id, nome, cnpj_cpf, bloqueado } = r.fornecedorExistente
      escolherFornecedor({ id, nome, cnpj_cpf, bloqueado })
      setNovoFornecedor(null)
    } else {
      setFornecedorId("")
      setComboVersao((v) => v + 1)
      setNovoFornecedor(r.fornecedorLido ?? null)
    }
  }

  async function confirmarFornecedor() {
    if (!novoFornecedor) return
    setCadastroErro(null)
    setCadastrando(true)
    const r = await cadastrarFornecedorDaNota(novoFornecedor)
    setCadastrando(false)
    if (r.erro || !r.fornecedor) {
      setCadastroErro(r.erro ?? "Não foi possível cadastrar.")
      return
    }
    escolherFornecedor(r.fornecedor)
    setCadastrado(r.fornecedor.nome)
    setNovoFornecedor(null)
  }

  const campoFornecedor = (
    campo: "razao_social" | "nome_fantasia" | "cnpj_cpf",
    valor: string
  ) => setNovoFornecedor((f) => (f ? { ...f, [campo]: valor } : f))

  return (
    <form
      ref={formRef}
      // Envio pelo onSubmit (sem `action=`): a análise da auditoria pode
      // devolver a compra para ajuste, e o React limparia o formulário.
      onSubmit={(e) => {
        // O combobox do fornecedor não tem "required" nativo.
        setEnvioErro(null)
        if (direta && !fornecedorId) {
          e.preventDefault()
          setEnvioErro("Busque e selecione o fornecedor.")
          return
        }
        // Nota + boleto vão no mesmo envio, que tem teto de ~4 MB.
        const total = [
          ...e.currentTarget.querySelectorAll<HTMLInputElement>("input[type=file]"),
        ].reduce((soma, i) => soma + (i.files?.[0]?.size ?? 0), 0)
        if (total > LIMITE_ENVIO) {
          e.preventDefault()
          setEnvioErro(
            "Os arquivos juntos (nota, boleto e orçamentos) passam de 4 MB. Envie arquivos menores (ex.: PDF em vez de digitalização em alta resolução)."
          )
          return
        }
        e.preventDefault()
        const dados = new FormData(e.currentTarget)
        startTransition(() => formAction(dados))
      }}
      className="grid gap-6"
    >
      <ConfirmacaoAuditoria estado={estado} formRef={formRef} pendente={pendente} complementoDescricao />
      <ErroNoCampo estado={estado} />
      {(envioErro || estado.erro) && (
        <Alert variant="destructive">
          <AlertDescription>{envioErro ?? estado.erro}</AlertDescription>
        </Alert>
      )}
      {inicial && (
        <Alert variant="info">
          <AlertDescription>
            Repetindo a compra <strong>{inicial.origemCodigo ?? ""}</strong>: descrição, quantidade, departamento,
            centro de custo{inicial.direta ? ", fornecedor e forma de pagamento" : ""} vieram dela. Confira tudo e
            informe o que é novo{inicial.direta ? " — valor, data, nota e o complemento do pagamento" : ""}.
          </AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="com_projeto" value={comProjeto ? "on" : ""} />
      <input type="hidden" name="com_contrato" value={comContrato ? "on" : ""} />
      <input
        type="hidden"
        name="modalidade"
        value={direta ? "direta" : "via_compras"}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Solicitação</CardTitle>
          <CardDescription>
            Via Aquisição registra a solicitação para o setor de compras cotar e
            adquirir; aquisição direta registra uma compra já feita pelo
            departamento.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            <label className="flex items-center gap-2 text-sm">
              <span
                className={
                  direta ? "text-muted-foreground" : "font-medium"
                }
              >
                Via Aquisição
              </span>
              <Switch
                checked={direta}
                onCheckedChange={setDireta}
                disabled={!permiteViaCompras || !permiteDireta}
                aria-label="Alternar entre via Aquisição e aquisição direta"
              />
              <span
                className={
                  direta ? "font-medium" : "text-muted-foreground"
                }
              >
                Aquisição direta
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Sem vínculo</span>
              <Switch
                checked={comProjeto}
                onCheckedChange={setComProjeto}
                aria-label="Vincular a um projeto"
              />
              <span className={comProjeto ? "font-medium" : "text-muted-foreground"}>
                Vinculada a um projeto
              </span>
            </label>
            {contratos.length > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Sem contrato</span>
                <Switch checked={comContrato} onCheckedChange={setComContrato} aria-label="Vincular a um contrato" />
                <span className={comContrato ? "font-medium" : "text-muted-foreground"}>No âmbito de um contrato</span>
              </label>
            )}
          </div>

          {direta && (
            <div className="grid gap-2">
              <Label>Como preencher?</Label>
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    {
                      id: "manual",
                      icone: PencilLine,
                      titulo: "Manual",
                      texto: "Você digita todos os campos da compra.",
                    },
                    {
                      id: "semi",
                      icone: FileSearch,
                      titulo: "Semiautomático",
                      texto:
                        "Envie a nota ou o cupom fiscal: a IA lê o documento e preenche fornecedor, descrição, valor, data e pagamento para você conferir.",
                    },
                  ] as const
                ).map((op) => (
                  // eslint-disable-next-line no-restricted-syntax -- cartão de escolha do modo (opção de lista com aria-pressed): não parece botão
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => setModo(op.id)}
                    aria-pressed={modo === op.id}
                    className={cn(
                      "flex items-start gap-3 rounded-md border p-3 text-left text-sm transition-colors",
                      modo === op.id
                        ? "border-primary bg-primary/5"
                        : "hover:bg-muted/50"
                    )}
                  >
                    <op.icone
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        modo === op.id ? "text-primary" : "text-muted-foreground"
                      )}
                    />
                    <span className="grid gap-0.5">
                      <span className="font-medium">{op.titulo}</span>
                      <span className="text-muted-foreground text-xs">
                        {op.texto}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {semi && (
            <div className="grid gap-3 rounded-lg border border-dashed p-4">
              <div className="grid gap-1.5">
                <Label htmlFor="nota_fiscal_semi">
                  Nota fiscal, cupom ou documento equivalente *
                </Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="nota_fiscal_semi"
                    name="nota_fiscal"
                    ref={notaRef}
                    type="file"
                    required
                    accept={ACEITA_NOTA}
                    onChange={aoEscolherNota}
                    className="max-w-md"
                  />
                  <Button
                    type="button"
                    onClick={lerNota}
                    disabled={lendo || !notaNome}
                  >
                    {lendo ? <Loader2 className="animate-spin" /> : <Sparkles />}
                    {lendo ? "Lendo a nota…" : leitura ? "Ler de novo" : "Ler com IA"}
                  </Button>
                </div>
                <p className="text-muted-foreground text-xs">
                  PDF ou foto (JPG, PNG, WEBP). Fotos grandes são reduzidas
                  antes do envio. O arquivo fica anexado à compra.
                </p>
                {leituraErro && (
                  <p className="text-destructive text-xs">{leituraErro}</p>
                )}
                {!leitura && !lendo && (
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={() => setModo("manual")}
                    className="text-muted-foreground hover:text-foreground h-auto justify-self-start p-0 underline"
                  >
                    Preferir preencher à mão
                  </Button>
                )}
              </div>

              {leitura && (
                <div className="grid gap-3">
                  <p className="flex items-center gap-2 text-sm">
                    <CheckCircle2 className="size-4 text-success-fg" />
                    <span>
                      {leitura.documento} lido. Confira os campos abaixo
                      antes de cadastrar.
                    </span>
                  </p>
                  {(leitura.avisos?.length ?? 0) > 0 && (
                    <Alert variant="warning">
                      <AlertDescription>
                        <ul className="list-disc pl-4">
                          {leitura.avisos!.map((a) => (
                            <li key={a}>{a}</li>
                          ))}
                        </ul>
                      </AlertDescription>
                    </Alert>
                  )}

                  {leitura.fornecedorExistente && (
                    <p className="flex items-start gap-2 text-sm">
                      <Building2 className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                      <span>
                        Fornecedor{" "}
                        <strong>{leitura.fornecedorExistente.nome}</strong>{" "}
                        {leitura.fornecedorExistente.por === "documento"
                          ? "encontrado no cadastro pelo CNPJ/CPF e selecionado."
                          : "encontrado no cadastro pelo NOME e selecionado — confira se é a mesma empresa."}
                        {leitura.fornecedorExistente.bloqueado && (
                          <span className="text-destructive block">
                            Atenção: este fornecedor está bloqueado.
                          </span>
                        )}
                      </span>
                    </p>
                  )}
                  {cadastrado && (
                    <p className="flex items-center gap-2 text-sm">
                      <CheckCircle2 className="size-4 text-success-fg" />
                      Fornecedor <strong>{cadastrado}</strong> cadastrado e
                      selecionado.
                    </p>
                  )}

                  {novoFornecedor && (
                    <div className="grid gap-3 rounded-lg border p-3">
                      <p className="flex items-start gap-2 text-sm">
                        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-fg" />
                        <span>
                          O emitente da nota <strong>não está cadastrado</strong>{" "}
                          como fornecedor. Confira os dados lidos e confirme o
                          cadastro — ou busque outro fornecedor no campo
                          Fornecedor, mais abaixo.
                        </span>
                      </p>
                      <div className="grid gap-3 md:grid-cols-3">
                        <div className="grid gap-1.5">
                          <Label htmlFor="nf_razao">Razão social</Label>
                          <Input
                            id="nf_razao"
                            value={novoFornecedor.razao_social}
                            onChange={(e) =>
                              campoFornecedor("razao_social", e.target.value)
                            }
                          />
                        </div>
                        <div className="grid gap-1.5">
                          <Label htmlFor="nf_fantasia">Nome fantasia</Label>
                          <Input
                            id="nf_fantasia"
                            value={novoFornecedor.nome_fantasia}
                            onChange={(e) =>
                              campoFornecedor("nome_fantasia", e.target.value)
                            }
                          />
                        </div>
                        <div className="grid gap-1.5">
                          <Label htmlFor="nf_doc">CNPJ/CPF</Label>
                          <Input
                            id="nf_doc"
                            inputMode="numeric"
                            value={formatarCnpjCpf(novoFornecedor.cnpj_cpf)}
                            onChange={(e) =>
                              campoFornecedor(
                                "cnpj_cpf",
                                e.target.value.replace(/\D/g, "").slice(0, 14)
                              )
                            }
                          />
                        </div>
                      </div>
                      {novoFornecedor.endereco && (
                        <p className="text-muted-foreground text-xs">
                          Endereço lido (será gravado no cadastro):{" "}
                          {[
                            novoFornecedor.endereco.logradouro,
                            novoFornecedor.endereco.numero,
                            novoFornecedor.endereco.bairro,
                            [novoFornecedor.endereco.cidade, novoFornecedor.endereco.uf]
                              .filter(Boolean)
                              .join("/"),
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </p>
                      )}
                      {cadastroErro && (
                        <p className="text-destructive text-xs">{cadastroErro}</p>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={confirmarFornecedor}
                        disabled={cadastrando}
                        className="justify-self-start"
                      >
                        {cadastrando ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <Building2 />
                        )}
                        Confirmar e cadastrar fornecedor
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {mostrarCampos && (
            <div key={leituraVersao} className="grid gap-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="produto">Produto ou serviço *</Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={melhorarTexto}
                      disabled={iaPendente}
                      className="px-2 text-xs"
                    >
                      {iaPendente ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <Sparkles />
                      )}
                      {iaPendente ? "Gerando…" : "Melhorar com IA"}
                    </Button>
                  </div>
                  <Textarea
                    id="produto"
                    name="produto"
                    ref={produtoRef}
                    rows={4}
                    required
                    onBlur={() => void conferirDescricao()}
                    defaultValue={semi ? leitura?.produto : (inicial?.produto ?? undefined)}
                    placeholder="O que precisa ser adquirido e para quê"

                  />
                  {/* Quantidade (17/11/2026): a maior causa de devolução era a falta dela. */}
                  <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-2">
                    <div className="grid gap-1">
                      <Label htmlFor="quantidade" className="text-xs">
                        Quantidade *
                      </Label>
                      <Input
                        id="quantidade"
                        name="quantidade"
                        ref={quantidadeRef}
                        required
                        inputMode="decimal"
                        pattern="[0-9.]*(,[0-9]+)?"
                        title="Um número, como 2 ou 2,5"
                        placeholder="Ex.: 2"
                        defaultValue={semi ? leitura?.quantidade : (inicial?.quantidade ?? undefined)}
                        onBlur={() => void conferirDescricao()}
                      />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor="unidade" className="text-xs">
                        Unidade *
                      </Label>
                      <Input
                        id="unidade"
                        name="unidade"
                        ref={unidadeRef}
                        required
                        maxLength={40}
                        list="unidades-compra"
                        placeholder="unidades, caixas, serviço…"
                        defaultValue={semi ? leitura?.unidade : (inicial?.unidade ?? undefined)}
                        onBlur={() => void conferirDescricao()}
                      />
                      <datalist id="unidades-compra">
                        {UNIDADES_COMPRA.map((u) => (
                          <option key={u} value={u} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                  {/* Finalidade (26/11/2026): a falta dela era o alerta mais comum da
                      auditoria. Compra de projeto dispensa — o projeto diz para quê. */}
                  <div className="grid gap-1">
                    <Label htmlFor="finalidade" className="text-xs">
                      Finalidade (para quê){comProjeto ? " — opcional: a compra é do projeto" : " *"}
                    </Label>
                    <Input
                      id="finalidade"
                      name="finalidade"
                      ref={finalidadeRef}
                      required={!comProjeto}
                      minLength={comProjeto ? undefined : 5}
                      maxLength={300}
                      placeholder={
                        comProjeto
                          ? `A do projeto${projetoSel ? ` “${projetoSel.nome}”` : ""} — complete só se precisar`
                          : "Ex.: lanche da assembleia de 20/11; material da oficina de formação"
                      }
                      defaultValue={inicial?.finalidade ?? undefined}
                      onBlur={() => void conferirDescricao()}
                    />
                  </div>
                  {iaErro && <p className="text-destructive text-xs">{iaErro}</p>}
                  {conferindo ? (
                    <p className="text-muted-foreground inline-flex items-center gap-1 text-xs">
                      <Loader2 className="size-3 animate-spin" />
                      Conferindo com os critérios da auditoria…
                    </p>
                  ) : conferencia?.status === "ok" ? (
                    <p className="text-success-fg inline-flex items-center gap-1 text-xs">
                      <CheckCircle2 className="size-3.5" />
                      A descrição atende aos critérios da auditoria.
                    </p>
                  ) : conferencia?.status === "falha" ? (
                    <p className="text-warning-fg text-xs" role="status">
                      <TriangleAlert className="mr-1 inline size-3.5 align-[-2px]" />
                      A auditoria apontaria: {conferencia.detalhe} Complete a descrição ou use{" "}
                      <strong>Melhorar com IA</strong>.
                    </p>
                  ) : (
                    <p className="text-muted-foreground text-xs">
                      A descrição, a finalidade e a quantidade vão para a ordem de pagamento, e é o que a auditoria
                      lê: diga o quê e para quê.
                    </p>
                  )}
                </div>
                <div className="grid gap-1.5 content-start">
                  <Label htmlFor="observacao">Observações</Label>
                  <Textarea
                    id="observacao"
                    name="observacao"
                    ref={observacaoRef}
                    rows={4}
                    defaultValue={semi ? leitura?.observacao : (inicial?.observacao ?? undefined)}
                    placeholder="Justificativa, links de referência, detalhes…"

                  />
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="e_produto">Tipo *</Label>
                  <SelectNativo
                    id="e_produto"
                    name="e_produto"
                    required
                    className="truncate"
                    defaultValue={semi ? (leitura?.e_produto ?? "") : (inicial?.tipo ?? "")}
                    onChange={(e) => setTipo(e.target.value)}
                  >
                    <option value="" disabled>
                      Escolha o tipo
                    </option>
                    <option value="servico">Prestação de serviço</option>
                    <option value="bem">Bem / produto</option>
                  </SelectNativo>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="departamento_id">Departamento solicitante *</Label>
                  <SelectNativo
                    id="departamento_id"
                    name="departamento_id"
                    required
                    className="truncate"
                    value={depto}
                    onChange={(e) => {
                      setDepto(e.target.value)
                      setCentroManual("")
                    }}
                  >
                    <option value="" disabled>
                      Escolha o departamento
                    </option>
                    {departamentos.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nome}
                      </option>
                    ))}
                  </SelectNativo>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="centro_custo_id">
                    Centro de custo da despesa *
                  </Label>
                  {centroTravado ? (
                    <>
                      {/* Travado no centro do projeto (A1). */}
                      <SelectNativo
                        className="truncate"
                        value={centroDoProjeto}
                        disabled
                        aria-label="Centro de custo (definido pelo projeto)"
                      >
                        <option value={centroDoProjeto}>{nomeCentroProjeto}</option>
                      </SelectNativo>
                      <input
                        type="hidden"
                        name="centro_custo_id"
                        value={centroDoProjeto}
                      />
                      <p className="text-muted-foreground text-xs">
                        Definido pelo projeto selecionado.
                      </p>
                    </>
                  ) : (
                    <SelectNativo
                      id="centro_custo_id"
                      name="centro_custo_id"
                      required
                      className="truncate"
                      value={centroSelecionado}
                      onChange={(e) => setCentroManual(e.target.value)}
                    >
                      <option value="" disabled>
                        {depto
                          ? "Escolha o centro do departamento"
                          : "Escolha o departamento primeiro"}
                      </option>
                      {centrosVisiveis.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </SelectNativo>
                  )}
                </div>
              </div>

              {comProjeto && (
                <div className="grid gap-1.5 md:max-w-96">
                  <Label htmlFor="projeto_id">Projeto *</Label>
                  <SelectNativo
                    id="projeto_id"
                    name="projeto_id"
                    required
                    className="truncate"
                    value={projetoId}
                    onChange={(e) => setProjetoId(e.target.value)}
                  >
                    <option value="" disabled>
                      Escolha o projeto
                    </option>
                    {projetos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </SelectNativo>
                </div>
              )}
              {comContrato && (
                <div className="grid gap-1.5 md:max-w-xl">
                  <Label htmlFor="contrato_id">Contrato *</Label>
                  <SelectNativo
                    id="contrato_id"
                    name="contrato_id"
                    required
                    className="truncate"
                    value={contratoId}
                    onChange={(e) => setContratoId(e.target.value)}
                  >
                    <option value="" disabled>
                      Escolha o contrato
                    </option>
                    {contratos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                        {c.fornecedorNome ? ` (${c.fornecedorNome})` : ""}
                      </option>
                    ))}
                  </SelectNativo>
                  <p className="text-muted-foreground text-xs">Aparece na ordem de pagamento da compra e nos extratos.</p>
                </div>
              )}

              <div className="grid gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={noAto}
                    onCheckedChange={setNoAto}
                    aria-label="Entregue no ato da compra"
                  />
                  {direta
                    ? "Produto ou serviço entregue no ato da compra"
                    : "Entrega no ato da compra (ex.: retirada no balcão)"}
                </label>
                <input type="hidden" name="entrega_no_ato" value={noAto ? "on" : ""} />
                {!noAto && (
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="grid gap-1.5">
                      <Label htmlFor="data_limite">Limite para receber *</Label>
                      <Input id="data_limite" name="data_limite" type="date" required />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor="local_entrega">Local para receber *</Label>
                      <Input
                        id="local_entrega"
                        name="local_entrega"
                        required
                        placeholder="Ex.: sede principal"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {direta && mostrarCampos && (
        <Card key={leituraVersao}>
          <CardHeader>
            <CardTitle className="text-base">Aquisição direta</CardTitle>
            <CardDescription>
              {porRpa
                ? "O serviço já foi contratado: o processo nasce comprado com a forma de pagamento desta tela, e a ordem nasce aguardando o documento fiscal. Em seguida abre o RPA, que substitui a nota; assinado pelo prestador, a ordem segue para autorização."
                : "A compra já foi feita: o processo nasce comprado e a ordem de pagamento é gerada em autorização (aprovação por alçada antes do pagamento)."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Fornecedor *</Label>
                <FornecedorCombobox
                  key={comboVersao}
                  empresas={fornecedores}
                  name="fornecedor_id"
                  defaultId={fornecedorId || undefined}
                  onChange={(id) => setFornecedorId(id ?? "")}
                />
                {ehMarketplace && (
                  <div className="grid gap-2 rounded-lg border border-dashed p-3">
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={notaDepois}
                        onChange={(e) => setNotaDepois(e.target.checked)}
                        className="mt-0.5 size-4"
                      />
                      <span>
                        <strong>Compra em marketplace — a nota fiscal virá depois</strong>
                        <span className="text-muted-foreground block text-xs">
                          A ordem de pagamento sai em nome do marketplace e segue normalmente; a compra
                          fica em Notas a receber até a nota do vendedor ser anexada.
                        </span>
                      </span>
                    </label>
                    {notaDepois && (
                      <div className="grid gap-1.5">
                        <Label>Vendedor (se já souber)</Label>
                        <FornecedorCombobox
                          empresas={fornecedores.filter((f) => !f.marketplace)}
                          name="vendedor_id"
                        />
                        <p className="text-muted-foreground text-xs">
                          Quem vendeu pela plataforma. Pode ficar para depois: ao anexar a nota, a IA
                          identifica o emitente.
                        </p>
                      </div>
                    )}
                  </div>
                )}
                <input type="hidden" name="nota_depois" value={semNotaAgora ? "on" : ""} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="data_compra">Data da compra *</Label>
                  <Input
                    id="data_compra"
                    name="data_compra"
                    type="date"
                    required
                    defaultValue={
                      (semi && leitura?.data_compra) || hojeLocalISO()
                    }
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="valor">
                    {!porRpa
                      ? "Valor da compra *"
                      : rpaOrigem === "avulso"
                        ? "Valor (líquido do RPA)"
                        : rpaBase === "bruto"
                          ? "Valor bruto do RPA *"
                          : "Valor líquido do RPA *"}
                  </Label>
                  {porRpa && rpaOrigem === "avulso" ? (
                    <>
                      <input
                        type="hidden"
                        name="valor"
                        value={rpaEscolhido ? String(rpaEscolhido.valorLiquido).replace(".", ",") : ""}
                      />
                      <p className="text-muted-foreground pt-2 text-sm tabular-nums">
                        {rpaEscolhido ? moedaBR(rpaEscolhido.valorLiquido) : "Escolha o RPA"}
                      </p>
                    </>
                  ) : (
                    <Input
                      id="valor"
                      name="valor"
                      inputMode="decimal"
                      required
                      placeholder="0,00"
                      defaultValue={semi ? leitura?.valor : undefined}
                      onChange={(e) => setValorTxt(e.target.value)}
                    />
                  )}
                </div>
              </div>
            </div>
            {/* Crédito com o fornecedor (compra cancelada pelo vendedor): abatido nesta compra. */}
            {direta && !porRpa && (creditos[fornecedorId] ?? 0) > 0.005 && (
              <label className="border-info/40 bg-info/5 flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm">
                <input type="checkbox" name="abater_credito" value="1" defaultChecked className="mt-0.5 size-4" />
                <span>
                  <strong>Abater crédito de {moedaBR(creditos[fornecedorId])}</strong> com este fornecedor (compra
                  cancelada).{" "}
                  {valorDigitado && valorDigitado > 0
                    ? valorDigitado <= creditos[fornecedorId] + 0.005
                      ? "O crédito cobre a compra toda: a ordem já fica paga."
                      : `A ordem sai com ${moedaBR(Math.round((valorDigitado - creditos[fornecedorId]) * 100) / 100)} a pagar.`
                    : "A ordem sai com o valor já descontado; se o crédito cobrir tudo, ela já fica paga."}
                </span>
              </label>
            )}
            {/* Acima do limite da aquisição direta: orçamentos ou dispensa (25/11/2026). */}
            {limiteDireta !== null && valorParaLimite !== null && valorParaLimite > limiteDireta && (
              <CotacaoDireta
                fornecedores={fornecedores}
                limite={limiteDireta}
                valor={valorParaLimite}
                fornecedorCompraId={fornecedorId}
              />
            )}
            {/* Abaixo do fornecedor: a opção só aparece com serviço de pessoa física. */}
            {rpaDisponivel && (
              <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
                <input
                  type="checkbox"
                  name="por_rpa"
                  checked={rpaMarcado}
                  onChange={(e) => {
                    setRpaMarcado(e.target.checked)
                    if (e.target.checked && forma === "Cartão") setForma("")
                  }}
                  className="mt-0.5 size-4"
                />
                <span>
                  <strong>Prestador autônomo — pagar por RPA</strong>
                  <span className="text-muted-foreground block text-xs">
                    O fornecedor é pessoa física (CPF) e não emite nota fiscal. O RPA substitui só a
                    nota: forma e data de pagamento ficam nesta compra. O recibo calcula as retenções e
                    o valor da compra passa a ser o líquido do RPA.
                  </span>
                </span>
              </label>
            )}
            {porRpa && (
              <fieldset className="grid gap-3 rounded-md border p-3 text-sm">
                <legend className="px-1 font-medium">Documento fiscal: o RPA</legend>
                <input type="hidden" name="rpa_origem" value={rpaOrigem} />
                <label className="flex items-start gap-2">
                  <input
                    type="radio"
                    checked={rpaOrigem === "novo"}
                    onChange={() => setRpaOrigem("novo")}
                    className="mt-0.5 size-4"
                  />
                  <span>
                    <strong>Criar o RPA agora, com as alíquotas padrão</strong>
                    <span className="text-muted-foreground block text-xs">
                      INSS{rpaConfig ? ` ${rpaConfig.inss_aliquota}%` : ""}, IRRF pela tabela e ISS
                      {rpaConfig ? ` ${rpaConfig.iss_aliquota_padrao}%` : ""} retidos, sem dependentes. Para outro
                      ajuste, emita pela área de RPA (aba Sem compra) e use a opção abaixo.
                    </span>
                  </span>
                </label>
                {rpaOrigem === "novo" && (
                  <div className="ml-6 grid gap-2">
                    <input type="hidden" name="rpa_base" value={rpaBase} />
                    <div className="flex flex-wrap gap-4">
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          checked={rpaBase === "liquido"}
                          onChange={() => setRpaBase("liquido")}
                          className="size-4"
                        />
                        <span>
                          O valor informado é o <strong>líquido</strong> (o que o prestador recebe)
                        </span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="radio"
                          checked={rpaBase === "bruto"}
                          onChange={() => setRpaBase("bruto")}
                          className="size-4"
                        />
                        <span>
                          É o <strong>bruto</strong> (antes das retenções)
                        </span>
                      </label>
                    </div>
                    {previaRpa && (
                      <p className="text-muted-foreground text-xs tabular-nums">
                        Bruto {moedaBR(previaRpa.valorBruto)} - INSS {moedaBR(previaRpa.inss)} - IRRF{" "}
                        {moedaBR(previaRpa.irrf)} - ISS {moedaBR(previaRpa.iss)} ={" "}
                        <strong className="text-foreground">líquido {moedaBR(previaRpa.valorLiquido)}</strong>, o
                        valor da compra e da ordem.
                        {patronalPrevia !== null && (
                          <>
                            {" "}
                            Com o INSS patronal de {String(rpaPatronal).replace(".", ",")}% ({moedaBR(patronalPrevia)}), o
                            serviço custa à entidade{" "}
                            <strong className="text-foreground">
                              {moedaBR(previaRpa.valorBruto + patronalPrevia)}
                            </strong>
                            .
                          </>
                        )}
                      </p>
                    )}
                    {previaRpa?.memoria && <MemoriaIrrfMes memoria={previaRpa.memoria} irrf={previaRpa.irrf} />}
                  </div>
                )}
                <label className="flex items-start gap-2">
                  <input
                    type="radio"
                    checked={rpaOrigem === "avulso"}
                    onChange={() => setRpaOrigem("avulso")}
                    className="mt-0.5 size-4"
                  />
                  <span>
                    <strong>Usar um RPA já emitido</strong>
                    <span className="text-muted-foreground block text-xs">
                      Um RPA deste fornecedor emitido sem compra (área de RPA › Sem compra) e ainda sem ordem de
                      pagamento.
                    </span>
                  </span>
                </label>
                {rpaOrigem === "avulso" && (
                  <div className="ml-6 grid gap-1.5">
                    {avulsosDoFornecedor.length === 0 ? (
                      <p className="text-muted-foreground text-xs">
                        Nenhum RPA avulso deste fornecedor.{" "}
                        <a
                          href="/painel/compras/rpa/novo?modo=avulso"
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary hover:underline"
                        >
                          Emitir um RPA sem compra
                        </a>{" "}
                        (abre em outra aba) e recarregar esta página.
                      </p>
                    ) : (
                      <SelectNativo
                        name="rpa_id"
                        required
                        value={rpaId}
                        onChange={(e) => setRpaId(e.target.value)}
                        className="truncate"
                      >
                        <option value="" disabled>
                          Escolha o RPA
                        </option>
                        {avulsosDoFornecedor.map((r) => (
                          <option key={r.id} value={r.id}>
                            {`RPA nº ${r.numero ?? "—"} — líquido ${moedaBR(r.valorLiquido)} (bruto ${moedaBR(r.valorBruto)})${r.assinado ? " · assinado" : ""}${r.descricao ? ` — ${r.descricao}` : ""}`}
                          </option>
                        ))}
                      </SelectNativo>
                    )}
                    {rpaEscolhido?.assinado && (
                      <p className="text-muted-foreground text-xs">
                        Já assinado pelo prestador: a ordem segue direto para autorização.
                      </p>
                    )}
                  </div>
                )}
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="enviar_link" defaultChecked className="mt-0.5 size-4" />
                  <span>
                    Enviar o <strong>link de assinatura</strong> ao prestador por e-mail
                    <span className="text-muted-foreground block text-xs">
                      Vai para o e-mail do cadastro dele. Sem assinatura em 3 dias, ele recebe um lembrete (até 2); depois, quem
                      emitiu é avisado.
                    </span>
                  </span>
                </label>
                {situacaoRpaAtual?.semNit && (
                  <div className="grid gap-1.5">
                    <Label htmlFor="nit_pis">NIT/PIS do prestador</Label>
                    <Input id="nit_pis" name="nit_pis" inputMode="numeric" placeholder="000.00000.00-0" className="max-w-xs" />
                    <p className="text-muted-foreground text-xs">
                      O cadastro do prestador está sem o NIT/PIS, que sai no recibo e na planilha da contabilidade.
                      Informe aqui: ele vai para o cadastro do fornecedor.
                    </p>
                  </div>
                )}
                {situacaoRpaAtual && situacaoRpaAtual.avisos.length > 0 && (
                  <Alert variant="warning">
                    <AlertDescription>
                      <div className="grid gap-2">
                        {situacaoRpaAtual.avisos.map((a) => (
                          <p key={a}>{a}</p>
                        ))}
                      </div>
                    </AlertDescription>
                  </Alert>
                )}
              </fieldset>
            )}
            {compradores.length > 0 && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="comprador_id">Comprador *</Label>
                  <SelectNativo
                    id="comprador_id"
                    name="comprador_id"
                    required
                    defaultValue={compradorPadrao ?? ""}
                    className="truncate"
                  >
                    <option value="" disabled>
                      Quem fez a compra
                    </option>
                    {compradores.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                        {c.origem ? ` — ${c.origem}` : ""}
                      </option>
                    ))}
                  </SelectNativo>
                  <p className="text-muted-foreground text-xs">
                    Quem comprou pode ser outra pessoa — quem lança fica registrado como solicitante.
                  </p>
                </div>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-3">
              <div className="grid gap-1.5">
                <Label htmlFor="forma_pagamento">Forma de pagamento *</Label>
                <SelectNativo
                  id="forma_pagamento"
                  name="forma_pagamento"
                  className="truncate"
                  value={forma}
                  onChange={(e) => setForma(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Escolha a forma
                  </option>
                  {/* Por RPA o pagamento ainda vai acontecer: cartão não se aplica. */}
                  {(porRpa ? FORMAS_PAGAMENTO_RPA : FORMAS_PAGAMENTO_COMPRAS).map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </SelectNativo>
              </div>
              {forma === FORMA_PAGA_NO_ATO && !porRpa ? (
                // Dinheiro é pago no ato: o vencimento é a data da compra
                // (o servidor grava assim), mesmo lançando depois.
                <div className="grid gap-1.5">
                  <Label>Pagar em</Label>
                  <p className="text-muted-foreground pt-2 text-sm">
                    No ato da compra — vale a data da compra.
                  </p>
                </div>
              ) : (
                <div className="grid gap-1.5">
                  <Label htmlFor="vencimento">Pagar em *</Label>
                  <Input
                    id="vencimento"
                    name="vencimento"
                    type="date"
                    required
                    defaultValue={semi ? leitura?.vencimento : undefined}
                    onChange={(e) => setVencimentoTxt(e.target.value)}
                  />
                </div>
              )}
              {porRpa ? (
                <div className="grid gap-1.5">
                  <Label>Documento fiscal</Label>
                  <p className="text-muted-foreground pt-2 text-sm">
                    O RPA assinado pelo prestador — emitido logo depois de cadastrar.
                  </p>
                </div>
              ) : semi ? (
                <div className="grid gap-1.5">
                  <Label>Nota fiscal</Label>
                  <p className="text-muted-foreground truncate pt-2 text-sm">
                    {notaNome} (anexada)
                  </p>
                </div>
              ) : semNotaAgora ? (
                <div className="grid gap-1.5">
                  <Label>Nota fiscal</Label>
                  <p className="text-muted-foreground pt-2 text-sm">
                    Virá depois — a compra entra em Notas a receber.
                  </p>
                </div>
              ) : (
                <div className="grid gap-1.5">
                  <Label htmlFor="nota_fiscal">
                    Nota fiscal ou cupom (PDF ou imagem, até 4 MB) *
                  </Label>
                  <Input
                    id="nota_fiscal"
                    name="nota_fiscal"
                    type="file"
                    required
                    accept={ACEITA_NOTA}
                    onChange={async (e) => {
                      const { erro } = await prepararArquivo(e.currentTarget)
                      setArquivoErro(erro ?? null)
                    }}
                  />
                  {arquivoErro && (
                    <p className="text-destructive text-xs">{arquivoErro}</p>
                  )}
                </div>
              )}
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <DetalhePagamento
                key={`${forma}-${porRpa}`}
                forma={forma}
                fornecedorId={fornecedorId}
                cartoes={cartoes}
                caixas={caixas}
                futuro={porRpa}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {mostrarCampos && (
        <div className="flex justify-end">
          <Button type="submit" disabled={pendente}>
            {pendente ? (
              <Loader2 className="animate-spin" />
            ) : direta ? (
              <ShoppingCart />
            ) : (
              <Send />
            )}
            {porRpa ? "Cadastrar compra e abrir o RPA" : direta ? "Cadastrar compra" : "Solicitar compra"}
          </Button>
        </div>
      )}
    </form>
  )
}
