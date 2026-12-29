"use client"

import { useActionState, useState } from "react"
import { ArrowRight, Loader2, Save } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { EstadoForm } from "@/lib/contas"
import { finalidadeTipo, partesDoTipo, rotuloTipo } from "@/lib/documentos-constantes"
import {
  comNumero,
  nomeDoCargo,
  prefixoCodigo,
  ROTULO_FORMATO,
  ROTULO_NUMERACAO,
  TIPOS_COM_SIGLA,
  type Departamento,
  type Etapa,
  type RegrasDocumentos,
} from "@/lib/documentos-regras"

import { gerarProcedimentoAction, incluirSubstitutoAction, salvarEtapaAction, salvarPessoasAction } from "./actions"

export type Pessoa = { id: string; nome: string }
type Pessoas = { maximoId: string | null; alternativoId: string | null }

function Retorno({ estado }: { estado: EstadoForm }) {
  if (!estado.erro && !estado.ok) return null
  return (
    <Alert variant={estado.erro ? "destructive" : "success"}>
      <AlertDescription>{estado.erro ?? estado.ok}</AlertDescription>
    </Alert>
  )
}

function Opcao({
  nome,
  valor,
  marcado,
  titulo,
  ajuda,
  aoMudar,
}: {
  nome: string
  valor: string
  marcado: boolean
  titulo: string
  ajuda?: string
  aoMudar?: () => void
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="radio" name={nome} value={valor} defaultChecked={marcado} onChange={aoMudar} className="accent-primary mt-0.5 size-4" />
      <span>
        {titulo}
        {ajuda && <span className="text-muted-foreground block text-xs">{ajuda}</span>}
      </span>
    </label>
  )
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">{titulo}</legend>
      {children}
    </fieldset>
  )
}

function CampoSigla({ nome, rotulo, ajuda, valor, exemplo }: { nome: string; rotulo: string; ajuda?: string; valor?: string; exemplo?: string }) {
  return (
    <div className="grid grid-cols-[1fr_7rem] items-center gap-3 py-2">
      <Label htmlFor={nome} className="grid gap-0.5">
        <span>{rotulo}</span>
        {ajuda && <span className="text-muted-foreground text-xs font-normal">{ajuda}</span>}
      </Label>
      <Input id={nome} name={nome} maxLength={8} defaultValue={valor ?? ""} placeholder={exemplo} className="uppercase" autoComplete="off" />
    </div>
  )
}

function EscolhaPessoa({
  nome,
  rotulo,
  ajuda,
  pessoas,
  valor,
}: {
  nome: string
  rotulo: string
  ajuda?: string
  pessoas: Pessoa[]
  valor?: string | null
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={nome}>{rotulo}</Label>
      <SelectNativo id={nome} name={nome} required defaultValue={valor ?? ""}>
        <option value="">Escolha a pessoa</option>
        {pessoas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nome}
          </option>
        ))}
      </SelectNativo>
      {ajuda && <p className="text-muted-foreground text-xs">{ajuda}</p>}
    </div>
  )
}

/** Uma etapa da configuração. Salva e segue para a próxima, ou volta à conferência. */
export function EtapaForm(props: {
  etapa: Exclude<Etapa, "conferencia">
  regras: RegrasDocumentos
  carimbo: string
  departamentos: Departamento[]
  pessoas: Pessoa[]
  indicadas: Pessoas
  /** O procedimento já tem revisão aprovada: título e identidade seguem dele. */
  mudanca: boolean
}) {
  const { etapa, regras: r, carimbo, departamentos, pessoas, indicadas, mudanca } = props
  const [estado, formAction, pendente] = useActionState(salvarEtapaAction, {} as EstadoForm)
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  return (
    <form action={formAction} {...envio} className="grid gap-5">
      <Retorno estado={estado} />
      <input type="hidden" name="etapa" value={etapa} />
      <input type="hidden" name="carimbo" value={carimbo} />

      {etapa === "procedimento" && <EtapaProcedimento r={r} mudanca={mudanca} />}

      {etapa === "tipos" && (
        <div className="divide-y">
          {TIPOS_COM_SIGLA.map((t) => (
            <CampoSigla key={t} nome={`sigla_${t}`} rotulo={rotuloTipo(t)} ajuda={finalidadeTipo(t)} valor={r.siglasTipo[t]} />
          ))}
        </div>
      )}

      {etapa === "departamentos" && (
        <div className="divide-y">
          {departamentos.map((d) => (
            <CampoSigla key={d.id} nome={`sigla_${d.id}`} rotulo={d.nome} valor={r.siglasDepartamento[d.id]} />
          ))}
          <CampoSigla nome="sigla_varios" rotulo="Mais de um departamento" ajuda="Usada também neste procedimento" valor={r.siglaVarios} />
        </div>
      )}

      {etapa === "codigo" && <EtapaCodigo r={r} departamentos={departamentos} />}

      {etapa === "partes" && (
        <div className="grid gap-5">
          <p className="text-muted-foreground text-sm">
            Desmarque a parte que a entidade não usa. Código, revisão, situação, aprovador e histórico são preenchidos pelo sistema e sempre aparecem.
          </p>
          {TIPOS_COM_SIGLA.map((t) => (
            <Grupo key={t} titulo={rotuloTipo(t)}>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {partesDoTipo(t).map((p) => (
                  <label key={p.chave} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name={`partes_${t}`}
                      value={p.chave}
                      defaultChecked={!r.partesOmitidas[t]?.includes(p.chave)}
                      className="accent-primary size-4"
                    />
                    {p.titulo}
                  </label>
                ))}
              </div>
            </Grupo>
          ))}
        </div>
      )}

      {etapa === "elabora" && (
        <Grupo titulo="Quem escreve e revisa os documentos">
          <Opcao
            nome="elabora"
            valor="edicao"
            marcado={r.elabora === "edicao"}
            titulo="Quem tem a permissão de criar documentos"
            ajuda="Vale para documentos de qualquer departamento."
          />
          <Opcao
            nome="elabora"
            valor="departamento"
            marcado={r.elabora === "departamento"}
            titulo="Só quem faz parte de um dos departamentos do documento"
            ajuda="Além da permissão, a pessoa precisa trabalhar no departamento ou coordená-lo."
          />
        </Grupo>
      )}

      {etapa === "aprova" && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="cargo_maximo">Cargo máximo da entidade *</Label>
            <Input id="cargo_maximo" name="cargo_maximo" required maxLength={120} defaultValue={r.aprova.cargoMaximo} />
            <p className="text-muted-foreground text-xs">
              Como deve aparecer no procedimento, com o artigo: &quot;a Presidência&quot;, &quot;a Direção Executiva&quot;. Aprova este procedimento e
              os documentos de mais de um departamento.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <EscolhaPessoa
              nome="maximo_id"
              rotulo="Quem ocupa hoje *"
              pessoas={pessoas}
              valor={indicadas.maximoId}
              ajuda="Trocar a pessoa depois não exige revisão do procedimento."
            />
            <EscolhaPessoa
              nome="alternativo_id"
              rotulo="Aprovador alternativo *"
              pessoas={pessoas}
              valor={indicadas.alternativoId}
              ajuda="Decide quando o cargo máximo é o autor ou não pode decidir."
            />
          </div>
          <Grupo titulo="Documento de um departamento">
            <Opcao
              nome="um_departamento"
              valor="coordenador"
              marcado={r.aprova.umDepartamento === "coordenador"}
              titulo="Aprova a coordenação do departamento"
              ajuda="Departamento sem coordenação: aprova o cargo máximo."
            />
            <Opcao nome="um_departamento" valor="maximo" marcado={r.aprova.umDepartamento === "maximo"} titulo="Aprova o cargo máximo" />
          </Grupo>
          <Grupo titulo="O autor pode aprovar o próprio documento?">
            <Opcao nome="autor" valor="0" marcado={!r.aprova.autor} titulo="Não" ajuda="A decisão sobe para o nível seguinte." />
            <Opcao nome="autor" valor="1" marcado={r.aprova.autor} titulo="Sim, se for quem aprova" />
          </Grupo>
        </>
      )}

      {etapa === "prazos" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="apos_mudanca">Revisar após mudança das regras (dias) *</Label>
            <Input id="apos_mudanca" name="apos_mudanca" type="number" min={1} max={730} required defaultValue={r.prazos.aposMudancaDias} />
            <p className="text-muted-foreground text-xs">Só para os documentos que a mudança atinge.</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="periodica">Revisão periódica (meses) *</Label>
            <Input id="periodica" name="periodica" type="number" min={1} max={120} required defaultValue={r.prazos.periodicaMeses} />
            <p className="text-muted-foreground text-xs">Contada da entrada em vigor de cada documento.</p>
          </div>
        </div>
      )}

      {etapa === "assinatura" && (
        <>
          <Grupo titulo="Tipos que exigem assinatura eletrônica">
            <p className="text-muted-foreground text-sm">
              Opcional. A aprovação já fica registrada com nome, data e hora. Nos tipos marcados, o cargo máximo também assina em nome da entidade, e
              o documento só entra em vigor depois disso.
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {TIPOS_COM_SIGLA.map((t) => (
                <label key={t} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="assinatura" value={t} defaultChecked={r.assinatura.includes(t)} className="accent-primary size-4" />
                  {rotuloTipo(t)}
                </label>
              ))}
            </div>
          </Grupo>
          <Grupo titulo="Tipos que pedem a confirmação de leitura">
            <p className="text-muted-foreground text-sm">
              Opcional. Nos tipos marcados, os funcionários confirmam que leram o documento em Meu perfil → Documentos. A gestão também pode pedir a
              confirmação só em alguns documentos.
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {TIPOS_COM_SIGLA.map((t) => (
                <label key={t} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="ciencia" value={t} defaultChecked={r.ciencia.tipos.includes(t)} className="accent-primary size-4" />
                  {rotuloTipo(t)}
                </label>
              ))}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ciencia_quem">Quem confirma a leitura</Label>
              <SelectNativo id="ciencia_quem" name="ciencia_quem" defaultValue={r.ciencia.quem}>
                <option value="departamentos">Quem trabalha nos departamentos do documento</option>
                <option value="todos">Todos que podem consultar o documento</option>
              </SelectNativo>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ciencia_prazo">Prazo para ler, em dias (opcional)</Label>
              <Input id="ciencia_prazo" name="ciencia_prazo" type="number" min={1} max={365} defaultValue={r.ciencia.prazoDias ?? ""} className="max-w-32" />
              <p className="text-muted-foreground text-xs">
                Conta do dia em que cada pessoa é avisada. Quem passa do prazo recebe um lembrete por semana até confirmar.
              </p>
            </div>
          </Grupo>
          <div className="grid gap-1.5">
            <Label htmlFor="departamento_formularios">Departamento responsável pelos formulários padrão *</Label>
            <SelectNativo id="departamento_formularios" name="departamento_formularios" required defaultValue={r.departamentoFormularios ?? ""}>
              <option value="">Escolha o departamento</option>
              {departamentos.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.nome}
                </option>
              ))}
            </SelectNativo>
            <p className="text-muted-foreground text-xs">
              Com o procedimento em vigor, o sistema cria a Ficha de presença em treinamento como rascunho deste departamento. Ela também passa por
              aprovação.
            </p>
          </div>
        </>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="submit" name="destino" value="conferencia" variant="outline" disabled={pendente}>
          <Save />
          Salvar e conferir
        </Button>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <ArrowRight />}
          Salvar e continuar
        </Button>
      </div>
    </form>
  )
}

function EtapaProcedimento({ r, mudanca }: { r: RegrasDocumentos; mudanca: boolean }) {
  const [externo, setExterno] = useState(r.externo !== null)
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor="titulo">Título do procedimento *</Label>
        <Input id="titulo" name="titulo" required maxLength={200} defaultValue={r.titulo} />
      </div>
      {mudanca ? (
        <>
          <input type="hidden" name="tem_externo" value={r.externo ? "1" : "0"} />
          <input type="hidden" name="externo_codigo" value={r.externo?.codigo ?? ""} />
          <input type="hidden" name="externo_revisao" value={r.externo?.revisao ?? ""} />
        </>
      ) : (
        <Grupo titulo="A entidade já tem um procedimento como este, feito fora do sistema?">
          <Opcao nome="tem_externo" valor="0" marcado={!externo} titulo="Não" aoMudar={() => setExterno(false)} />
          <Opcao
            nome="tem_externo"
            valor="1"
            marcado={externo}
            titulo="Sim"
            ajuda="O novo continua o código e a numeração das revisões."
            aoMudar={() => setExterno(true)}
          />
          {externo && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="externo_codigo">Código *</Label>
                <Input id="externo_codigo" name="externo_codigo" required maxLength={60} defaultValue={r.externo?.codigo ?? ""} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="externo_revisao">Última revisão *</Label>
                <Input id="externo_revisao" name="externo_revisao" type="number" min={0} max={999} required defaultValue={r.externo?.revisao ?? ""} />
              </div>
            </div>
          )}
        </Grupo>
      )}
      <Grupo titulo="Número da primeira revisão dos documentos">
        <Opcao nome="primeira_revisao" valor="0" marcado={r.primeiraRevisao === 0} titulo="00" />
        <Opcao nome="primeira_revisao" valor="1" marcado={r.primeiraRevisao === 1} titulo="01" />
      </Grupo>
    </>
  )
}

function EtapaCodigo({ r, departamentos }: { r: RegrasDocumentos; departamentos: Departamento[] }) {
  const [c, setC] = useState(r.codigo)
  const [rodape, setRodape] = useState(r.rodape)
  const muda = (x: Partial<RegrasDocumentos["codigo"]>) => setC((antes) => ({ ...antes, ...x }))
  // Sem siglas ainda, o exemplo usa as posições.
  const comSigla = departamentos.find((d) => r.siglasDepartamento[d.id])
  const ex: RegrasDocumentos = {
    ...r,
    codigo: c,
    siglasTipo: { ...r.siglasTipo, procedimento: r.siglasTipo.procedimento ?? "TIPO" },
    siglasDepartamento: comSigla ? r.siglasDepartamento : { exemplo: "DEPTO" },
  }
  const p = prefixoCodigo(ex, "procedimento", [comSigla?.id ?? "exemplo"])
  return (
    <>
      <div className="bg-muted/50 rounded-md border p-3 text-sm" aria-live="polite">
        Exemplo: <strong className="tabular-nums">{p.erro !== undefined ? "" : comNumero(ex, p.prefixo, 4)}</strong>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="formato">Formato</Label>
          <SelectNativo id="formato" name="formato" value={c.formato} onChange={(e) => muda({ formato: e.target.value as typeof c.formato })}>
            {Object.entries(ROTULO_FORMATO).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="separador">Separador</Label>
          <SelectNativo id="separador" name="separador" value={c.separador} onChange={(e) => muda({ separador: e.target.value })}>
            <option value="-">Hífen (-)</option>
            <option value=".">Ponto (.)</option>
            <option value="/">Barra (/)</option>
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="digitos">Algarismos do número</Label>
          <SelectNativo id="digitos" name="digitos" value={c.digitos} onChange={(e) => muda({ digitos: Number(e.target.value) })}>
            {[2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </SelectNativo>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="numeracao">Numeração</Label>
          <SelectNativo
            id="numeracao"
            name="numeracao"
            value={c.numeracao}
            onChange={(e) => muda({ numeracao: e.target.value as typeof c.numeracao })}
          >
            {Object.entries(ROTULO_NUMERACAO).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="confirma">Quem confirma o número sugerido</Label>
          <SelectNativo id="confirma" name="confirma" value={c.confirma} onChange={(e) => muda({ confirma: e.target.value as typeof c.confirma })}>
            <option value="autor">Quem elabora</option>
            <option value="gestao">A gestão de Documentos</option>
          </SelectNativo>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="rodape">Texto do rodapé</Label>
        <Input id="rodape" name="rodape" maxLength={160} value={rodape} onChange={(e) => setRodape(e.target.value)} />
        <p className="text-muted-foreground text-xs">Opcional. Sai em todas as páginas do PDF, ao lado do código e da revisão.</p>
      </div>
    </>
  )
}

export function GerarForm({ carimbo, falta, jaGerado }: { carimbo: string; falta: boolean; jaGerado: boolean }) {
  const [estado, formAction, pendente] = useActionState(gerarProcedimentoAction, {} as EstadoForm)
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <Retorno estado={estado} />
      <input type="hidden" name="carimbo" value={carimbo} />
      <div>
        <Button type="submit" disabled={pendente || falta}>
          {pendente ? <Loader2 className="animate-spin" /> : <ArrowRight />}
          {jaGerado ? "Ir para o procedimento" : "Gerar o procedimento"}
        </Button>
      </div>
    </form>
  )
}

export function PessoasForm({ pessoas, indicadas, cargo }: { pessoas: Pessoa[]; indicadas: Pessoas; cargo: string }) {
  const [estado, formAction, pendente] = useActionState(salvarPessoasAction, {} as EstadoForm)
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <Retorno estado={estado} />
      <div className="grid gap-4 sm:grid-cols-2">
        <EscolhaPessoa nome="maximo_id" rotulo={`${nomeDoCargo(cargo) || "Cargo máximo"} *`} pessoas={pessoas} valor={indicadas.maximoId} />
        <EscolhaPessoa nome="alternativo_id" rotulo="Aprovador alternativo *" pessoas={pessoas} valor={indicadas.alternativoId} />
      </div>
      <div>
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar pessoas
        </Button>
      </div>
    </form>
  )
}

export function SubstitutoForm({ pessoas, hoje }: { pessoas: Pessoa[]; hoje: string }) {
  const [estado, formAction, pendente] = useActionState(incluirSubstitutoAction, {} as EstadoForm)
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <Retorno estado={estado} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <EscolhaPessoa nome="titular_id" rotulo="Quem aprova *" pessoas={pessoas} />
        <EscolhaPessoa nome="substituto_id" rotulo="Quem substitui *" pessoas={pessoas} />
        <div className="grid gap-1.5">
          <Label htmlFor="inicio">De *</Label>
          <Input id="inicio" name="inicio" type="date" required defaultValue={hoje} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="fim">Até *</Label>
          <Input id="fim" name="fim" type="date" required min={hoje} />
        </div>
      </div>
      <div>
        <Button type="submit" size="sm" variant="outline" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Incluir substituição
        </Button>
      </div>
    </form>
  )
}
