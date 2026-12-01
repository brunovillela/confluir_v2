import { hojeSP } from "@/lib/db/comum";
import { franquiasAtuais } from "@/lib/db/veiculos-franquia";
import { consumoAltoRecente } from "@/lib/db/veiculos-consumo";
import type { Metadata } from "next";
import Link from "next/link";
import {
  Car,
  CalendarClock,
  CalendarDays,
  Calculator,
  ClipboardCheck,
  FileWarning,
  Fuel,
  IdCard,
  Plus,
  ScrollText,
  TriangleAlert,
  Wrench,
} from "lucide-react";

import { CartaoArea, GRADE_AREAS } from "@/components/cartao-area";
import { PessoaNome } from "@/components/pessoa-nome";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmUsoBadge } from "@/components/veiculos";
import { requirePermissao } from "@/lib/auth";
import {
  alertasLocacao,
  indicacoesPendentes,
  listarVeiculos,
  resumoVeiculos,
  type VeiculoLinha,
} from "@/lib/db/veiculos";
import { fotosDosUsuarios } from "@/lib/db/fotos-usuarios";
import { alertasApontamentos } from "@/lib/db/veiculos-apontamentos";
import { totalVencidos } from "@/lib/db/veiculos-checklist";
import { leiturasAtuaisDaFrota, preventivasEmAlerta, vencimentoDoPlano } from "@/lib/db/veiculos-manutencoes";
import { ROTULO_FONTE_KM, type LeituraKm } from "@/lib/veiculos-hodometro";
import { formatarData } from "@/lib/formato";
import { podeAcessar } from "@/lib/permissoes";
import { momentoBR } from "@/lib/veiculos-constantes";

export const metadata: Metadata = { title: "Veículos — Confluir" };

const SELECT_FILTRO =
  "border-input bg-background text-foreground h-9 max-w-52 truncate rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]";

type Params = { busca?: string; situacao?: string };

export default async function VeiculosPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const sessao = await requirePermissao("veiculos", [
    "veiculos_gestao",
    "veiculos_recepcao",
  ]);
  const gestor = podeAcessar(sessao.permissoes, "veiculos_gestao");
  const recepcao = podeAcessar(sessao.permissoes, "veiculos_recepcao", [
    "veiculos_gestao",
  ]);
  const podeCondutores = podeAcessar(sessao.permissoes, "veiculos_condutores", [
    "veiculos_gestao",
  ]);
  const podeContratos = podeAcessar(sessao.permissoes, "veiculos_contratos", [
    "veiculos_gestao",
  ]);

  const brutos = await searchParams;
  const situacao =
    brutos.situacao === "inativos" || brutos.situacao === "todos"
      ? brutos.situacao
      : "ativos";
  const busca = (brutos.busca ?? "").trim();

  const [resumo, veiculos, checklistsVencidos, preventivas, locacao, apontamentos, indicacoes, consumoAlto, franquias, kms] =
    await Promise.all([
      resumoVeiculos(),
      listarVeiculos({ busca, situacao }),
      totalVencidos(),
      preventivasEmAlerta(),
      // Contratos de aluguel são da gestão: quem não vê os alertas não paga a consulta.
      gestor ? alertasLocacao() : Promise.resolve([]),
      gestor ? alertasApontamentos() : Promise.resolve([]),
      gestor ? indicacoesPendentes(7) : Promise.resolve([]),
      gestor ? consumoAltoRecente(30) : Promise.resolve([]),
      gestor ? franquiasAtuais() : Promise.resolve([]),
      leiturasAtuaisDaFrota().catch(() => new Map<string, LeituraKm>()),
    ]);
  const fotos = await fotosDosUsuarios(veiculos.map((v) => v.condutorEmUsoId));
  const frotaPropria = veiculos.filter((v) => !v.usoLocacao);
  const coletivos = veiculos.filter((v) => v.usoLocacao === "coletivo");
  const dedicados = veiculos.filter((v) => v.usoLocacao === "dedicado");
  const preventivasVencidas = preventivas.filter((p) => p.vencido).length;
  const preventivasProximas = preventivas.length - preventivasVencidas;

  const hoje = hojeSP();
  const alertas: { chave: string; texto: string; href: string; grave?: boolean }[] = [
    // Locação já atrasada (contrato vencido, fatura que não chegou) vem primeiro.
    ...locacao.filter((a) => a.grave),
    // Checklist apontou problema: corretiva pendente vem junto dos graves.
    ...apontamentos.filter((a) => a.grave),
    // Indicação do condutor da multa: perdido o prazo, a multa fica com a entidade.
    ...indicacoes.map((i) => ({
      chave: `indicacao-${i.id}`,
      texto: `Indicar o condutor da multa ${i.placa ? `do ${i.placa} ` : ""}(${i.condutorNome ?? "condutor"}) ${
        i.diasRestantes < 0
          ? `— o prazo venceu em ${formatarData(i.prazo)}`
          : i.diasRestantes === 0
            ? "— o prazo vence hoje"
            : `até ${formatarData(i.prazo)}`
      }`,
      href: `/painel/veiculos/infracoes/${i.id}`,
      grave: i.diasRestantes <= 2,
    })),
    ...resumo.cnhsVencendo.map((c) => ({
      chave: `cnh-${c.id}`,
      texto: `CNH de ${c.usuarioNome ?? "condutor"} ${c.cnh_validade && c.cnh_validade < hoje ? "vencida" : "vence"} em ${formatarData(c.cnh_validade)}`,
      href: "/painel/veiculos/condutores",
    })),
    ...resumo.obrigacoesVencendo.map((o) => ({
      chave: `${o.tipo}-${o.id}`,
      texto: `${o.tipo === "ipva" ? "IPVA" : "Licenciamento"} do veículo ${o.placa ?? ""} ${o.vencimento < hoje ? "venceu" : "vence"} em ${formatarData(o.vencimento)}`,
      href: `/painel/veiculos/${o.id}`,
      grave: o.vencimento < hoje,
    })),
    ...resumo.segurosVencendo.map((s) => ({
      chave: `seguro-${s.id}`,
      texto: `Seguro do veículo ${s.placa ?? ""} ${s.vencimento < hoje ? "venceu" : "vence"} em ${formatarData(s.vencimento)}`,
      href: `/painel/veiculos/${s.id}`,
    })),
    ...preventivas.map((p) => ({
      chave: `preventiva-${p.plano.id}`,
      texto: `Preventiva ${p.vencido ? "vencida" : "se aproximando"}: ${p.plano.descricao} — ${p.veiculoRotulo}${vencimentoDoPlano(p) ? ` (${vencimentoDoPlano(p)})` : ""}`,
      href: `/painel/veiculos/${p.plano.veiculo_id}`,
    })),
    ...resumo.contratosVencendo.map((c) => ({
      chave: `contrato-${c.id}`,
      texto: `Contrato de aluguel ${c.numero ?? ""} (${c.fornecedorNome ?? ""}) termina em ${formatarData(c.vigencia_termino)} — prorrogar?`,
      href: `/painel/veiculos/contratos/${c.id}?prorrogar=1`,
    })),
    ...locacao.filter((a) => !a.grave),
    ...apontamentos.filter((a) => !a.grave),
    // Franquia de km da locação: passou ou vai passar este mês (km extra é cobrado).
    ...franquias
      .filter((f) => f.uso.situacao)
      .map((f) => ({
        chave: `franquia-${f.veiculoId}`,
        texto:
          f.uso.situacao === "passou"
            ? `${f.placa ?? "Carro de locação"} passou da franquia de km do mês: ${f.uso.kmMes.toLocaleString("pt-BR")} km de ${f.uso.franquia.toLocaleString("pt-BR")} — o excedente é cobrado pela locadora`
            : `${f.placa ?? "Carro de locação"} deve passar da franquia de km este mês: projeção de ${(f.uso.projecao ?? 0).toLocaleString("pt-BR")} km para ${f.uso.franquia.toLocaleString("pt-BR")}`,
        href: `/painel/veiculos/contratos/${f.contratoId}`,
        grave: f.uso.situacao === "passou",
      })),
    // Consumo alto num abastecimento (últimos 30 dias): erro de lançamento,
    // tanque de outro carro, uso do cartão fora do carro ou problema mecânico.
    ...consumoAlto.slice(0, 5).map((c) => ({
      chave: `consumo-${c.id}`,
      texto: `Consumo alto no abastecimento de ${formatarData(c.quando.slice(0, 10))} do ${c.placa ?? "veículo"}: ${c.consumo.kmL.toLocaleString("pt-BR")} km/l${c.consumo.padrao !== null ? ` (o normal é ${c.consumo.padrao.toLocaleString("pt-BR")})` : ""} — confira`,
      href: `/painel/veiculos/${c.veiculoId}/abastecimentos`,
    })),
    ...(consumoAlto.length > 5
      ? [{ chave: "consumo-mais", texto: `… e mais ${consumoAlto.length - 5} abastecimentos com consumo alto no último mês`, href: "/painel/veiculos/abastecimentos" }]
      : []),
  ];

  const areasVeiculos = [
    {
      titulo: "Checklist da frota",
      descricao: "Verificação periódica dos veículos",
      href: "/painel/veiculos/checklists",
      icone: ClipboardCheck,
      indicador:
        checklistsVencidos > 0
          ? `${checklistsVencidos} vencido${checklistsVencidos === 1 ? "" : "s"}`
          : undefined,
    },
    {
      titulo: "Manutenções",
      descricao: "Prontuário da frota e preventivas programadas",
      href: "/painel/veiculos/manutencoes",
      icone: Wrench,
      indicador:
        [
          preventivasVencidas > 0 ? `${preventivasVencidas} vencida${preventivasVencidas === 1 ? "" : "s"}` : null,
          preventivasProximas > 0 ? `${preventivasProximas} próxima${preventivasProximas === 1 ? "" : "s"}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || undefined,
    },
    recepcao && {
      titulo: "Agendamentos",
      descricao: "Recepção: solicitações, veículos na rua e transferências",
      href: "/painel/veiculos/agendamentos",
      icone: CalendarClock,
      indicador:
        (resumo.solicitacoesPendentes ?? 0) > 0
          ? `${resumo.solicitacoesPendentes} pendente${resumo.solicitacoesPendentes === 1 ? "" : "s"}`
          : undefined,
    },
    recepcao && {
      titulo: "Agenda da frota",
      descricao: "A semana de cada carro: quem está com ele e quem reservou",
      href: "/painel/veiculos/agenda",
      icone: CalendarDays,
    },
    gestor && {
      titulo: "Custos da frota",
      descricao: "Combustível, manutenção e locação: o custo por km de cada carro",
      href: "/painel/veiculos/custos",
      icone: Calculator,
    },
    gestor && {
      titulo: "Abastecimentos",
      descricao: "Registros e importação de abastecimentos",
      href: "/painel/veiculos/abastecimentos",
      icone: Fuel,
    },
    {
      titulo: "Infrações",
      descricao: "Multas e cobrança dos infratores",
      href: "/painel/veiculos/infracoes",
      icone: FileWarning,
      indicador:
        (resumo.cobrancasPendentes ?? 0) > 0
          ? `${resumo.cobrancasPendentes} a cobrar`
          : undefined,
    },
    podeCondutores && {
      titulo: "Condutores",
      descricao: "CNH e habilitação dos motoristas",
      href: "/painel/veiculos/condutores",
      icone: IdCard,
    },
    podeContratos && {
      titulo: "Contratos de aluguel",
      descricao: "Locações e mensalidades da frota",
      href: "/painel/veiculos/contratos",
      icone: ScrollText,
    },
  ].filter(Boolean) as {
    titulo: string;
    descricao: string;
    href: string;
    icone: typeof CalendarClock;
    indicador?: string;
  }[];

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Veículos</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            Frota, agendamentos, abastecimentos, infrações e contratos
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/painel#meus-veiculos">
              <CalendarClock />
              Solicitar veículo
            </Link>
          </Button>
          {gestor && (
            <Button asChild>
              <Link href="/painel/veiculos/novo">
                <Plus />
                Novo veículo
              </Link>
            </Button>
          )}
        </div>
      </div>

      {gestor && alertas.length > 0 && (
        <Card>
          <CardContent>
            <p className="mb-2 flex items-center gap-2 text-sm font-medium">
              <TriangleAlert className="text-warning-fg size-4" />
              Alertas
            </p>
            <ul className="grid gap-1.5">
              {alertas.map((a) => (
                <li key={a.chave} className={`text-sm ${a.grave ? "text-warning-fg" : ""}`}>
                  <Link href={a.href} className="hover:underline">
                    {a.texto}
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className={GRADE_AREAS}>
        {areasVeiculos.map((a) => (
          <CartaoArea
            key={a.href}
            titulo={a.titulo}
            descricao={a.descricao}
            href={a.href}
            icone={a.icone}
            indicador={a.indicador}
          />
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <CardResumo rotulo="Frota ativa" valor={resumo.frotaAtiva} />
        <CardResumo rotulo="Em uso agora" valor={resumo.emUso ?? "—"} />
        <CardResumo
          rotulo="Solicitações pendentes"
          valor={resumo.solicitacoesPendentes ?? "—"}
          href={recepcao ? "/painel/veiculos/agendamentos" : undefined}
        />
        <CardResumo rotulo="Em manutenção" valor={resumo.emManutencao} />
      </div>

      {!resumo.disponivel && (
        <Alert variant="warning">
          <AlertDescription>
            Veículos ainda não configurados por completo — rode{" "}
            <code>supabase/veiculos.sql</code> no SQL Editor do Supabase para
            habilitar condutores, agendamentos e cobranças.
          </AlertDescription>
        </Alert>
      )}

      <form
        className="flex flex-wrap items-center gap-2"
        action="/painel/veiculos"
      >
        <input
          type="search"
          name="busca"
          defaultValue={busca}
          placeholder="Placa, modelo ou código"
          className={`${SELECT_FILTRO} w-64 max-w-full`}
        />
        <select
          name="situacao"
          defaultValue={situacao}
          className={SELECT_FILTRO}
        >
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
          <option value="todos">Todos</option>
        </select>
        <Button type="submit" variant="outline" size="sm">
          Filtrar
        </Button>
      </form>

      <Card>
        <CardContent>
          {frotaPropria.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-sm">
              <Car className="mx-auto mb-2 size-5" />
              Nenhum veículo encontrado com estes filtros.
            </p>
          ) : (
            <TabelaFrota veiculos={frotaPropria} fotos={fotos} kms={kms} />
          )}
        </CardContent>
      </Card>

      {/* Locados ficam em listas próprias: o coletivo entra na escala como a
          frota; o dedicado é de um condutor e não vai para a recepção. */}
      {coletivos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Locados — uso coletivo</CardTitle>
            <CardDescription>
              Carros de contrato de locação sem condutor fixo. Entram na escala da recepção como os da frota.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TabelaFrota veiculos={coletivos} fotos={fotos} kms={kms} />
          </CardContent>
        </Card>
      )}
      {dedicados.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Locados — uso dedicado</CardTitle>
            <CardDescription>
              Carros de contrato de locação vinculados a um condutor. Não são oferecidos a quem pede carro na recepção.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TabelaFrota veiculos={dedicados} fotos={fotos} kms={kms} />
          </CardContent>
        </Card>
      )}
    </>
  );
}

function TabelaFrota({
  veiculos,
  fotos,
  kms,
}: {
  veiculos: VeiculoLinha[];
  fotos: Map<string, string | null>;
  /** Último hodômetro registrado de cada carro. */
  kms: Map<string, LeituraKm>;
}) {
  return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Placa</TableHead>
            <TableHead>Modelo</TableHead>
            <TableHead>Lotação</TableHead>
            <TableHead>Vínculo</TableHead>
            <TableHead>Situação</TableHead>
            <TableHead>Onde está</TableHead>
            <TableHead>Condutor atual</TableHead>
            <TableHead className="text-right">Último hodômetro</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {veiculos.map((v) => (
            <TableRow key={v.id}>
              <TableCell>
                <Link
                  href={`/painel/veiculos/${v.id}`}
                  className="text-primary font-medium whitespace-nowrap tabular-nums hover:underline"
                >
                  {v.placa ?? "(sem placa)"}
                </Link>
              </TableCell>
              <TableCell className="max-w-64">
                <span className="line-clamp-1">
                  {v.marca_modelo ?? "—"}
                </span>
                {v.cor && (
                  <span className="text-muted-foreground block text-xs">
                    {v.cor}
                  </span>
                )}
              </TableCell>
              <TableCell>{v.lotacao ?? "—"}</TableCell>
              <TableCell>
                <Badge variant="outline" className="whitespace-nowrap">
                  {v.usoLocacao === "dedicado"
                    ? "Alugado · dedicado"
                    : v.usoLocacao === "coletivo"
                      ? "Alugado · coletivo"
                      : v.eh_alugado
                        ? "Alugado"
                        : "Próprio"}
                </Badge>
                {v.condutorDedicadoNome && (
                  <span className="text-muted-foreground mt-1 block text-xs whitespace-nowrap">
                    com {v.condutorDedicadoNome}
                  </span>
                )}
              </TableCell>
              <TableCell>
                {v.inativo ? (
                  <Badge
                    variant="outline"
                    className="text-muted-foreground"
                  >
                    Inativo
                  </Badge>
                ) : v.manutencao ? (
                  <Badge
                    variant="outline"
                    className="border-warning/40 text-warning-fg"
                  >
                    Manutenção
                  </Badge>
                ) : (
                  <EmUsoBadge emUso={v.emUso} />
                )}
                {v.desde && (v.desde.data || v.desde.em) && (
                  <span className="text-muted-foreground mt-1 block text-xs whitespace-nowrap">
                    desde {momentoBR(v.desde.data, v.desde.em)}
                  </span>
                )}
              </TableCell>
              <TableCell className="max-w-56">
                <OndeEsta veiculo={v} />
              </TableCell>
              <TableCell>
                {v.condutorEmUsoNome ? (
                  <PessoaNome
                    nome={v.condutorEmUsoNome}
                    fotoUrl={v.condutorEmUsoId ? fotos.get(v.condutorEmUsoId) : null}
                  />
                ) : (
                  "—"
                )}
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                <UltimoKm leitura={kms.get(v.id)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
  );
}

/** Último hodômetro registrado, com o dia e de onde veio. */
function UltimoKm({ leitura }: { leitura?: LeituraKm }) {
  if (!leitura) return <span className="text-muted-foreground">—</span>;
  return (
    <>
      <span className="tabular-nums">{leitura.km.toLocaleString("pt-BR")} km</span>
      <span className="text-muted-foreground block text-xs">
        {ROTULO_FONTE_KM[leitura.fonte]} · {formatarData(leitura.dia)}
      </span>
    </>
  );
}

/**
 * Onde o veículo está AGORA — não é a lotação: um carro lotado em Campos pode
 * estar disponível em Macaé, onde foi devolvido.
 */
function OndeEsta({ veiculo: v }: { veiculo: VeiculoLinha }) {
  if (v.inativo) return <span className="text-muted-foreground">—</span>;
  if (!v.manutencao && v.emUso) {
    return (
      <>
        <span className="line-clamp-1">
          Fora{v.destino ? ` · ${v.destino}` : ""}
        </span>
        {v.saiuDe && (
          <span className="text-muted-foreground block text-xs">
            saiu de {v.saiuDe}
          </span>
        )}
      </>
    );
  }
  if (v.manutencao) {
    return v.onde ? (
      <span className="text-muted-foreground text-xs">
        último local: {v.onde}
      </span>
    ) : (
      <span className="text-muted-foreground">—</span>
    );
  }
  return v.onde ? (
    <span>{v.onde}</span>
  ) : (
    <span className="text-muted-foreground text-xs">
      sem devolução registrada
    </span>
  );
}

function CardResumo({
  rotulo,
  valor,
  href,
}: {
  rotulo: string;
  valor: number | string;
  href?: string;
}) {
  const conteudo = (
    <CardContent>
      <p className="text-muted-foreground text-xs">{rotulo}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">
        {typeof valor === "number" ? valor.toLocaleString("pt-BR") : valor}
      </p>
    </CardContent>
  );
  if (!href) return <Card>{conteudo}</Card>;
  return (
    <Link href={href} className="group">
      <Card className="group-hover:border-primary/40 transition-colors">
        {conteudo}
      </Card>
    </Link>
  );
}
