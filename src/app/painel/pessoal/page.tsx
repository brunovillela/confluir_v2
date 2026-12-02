import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  BriefcaseBusiness,
  CalendarCheck,
  Clock4,
  FileSpreadsheet,
  FileBadge,
  GraduationCap,
  HandCoins,
  HeartHandshake,
  HeartPulse,
  ReceiptText,
  ShieldAlert,
  Stethoscope,
  TreePalm,
  TrendingUp,
  TriangleAlert,
  Users,
  UserCheck,
} from "lucide-react";

import { CartaoArea, GRADE_AREAS } from "@/components/cartao-area";
import { requirePermissao } from "@/lib/auth";
import { resumoPessoal } from "@/lib/db/pessoal-dashboard";
import { resumoSST } from "@/lib/db/pessoal-sst";
import { hojeSP } from "@/lib/db/comum";
import { avisosPlanoSaude } from "@/lib/db/plano-saude";
import { funcionariosSemJornada } from "@/lib/db/jornada-pendentes";
import { avisosExperiencia, contarRoteirosAbertos } from "@/lib/db/pessoal-roteiro";
import { createAdminClient } from "@/lib/supabase/admin";
import { tenantAtual } from "@/lib/tenant";

export const metadata: Metadata = { title: "Pessoal — Confluir" };

type Icone = React.ComponentType<{ className?: string }>;

function AlertaLink({
  href,
  texto,
  icone: IconeAlerta,
}: {
  href: string;
  texto: string;
  icone: Icone;
}) {
  return (
    <Link href={href} className="group block">
      <div className="border-warning/40 group-hover:border-warning flex items-center gap-3 rounded-lg border px-4 py-3 transition-colors">
        <IconeAlerta className="text-warning-fg size-4 shrink-0" />
        <p className="min-w-0 flex-1 text-sm">{texto}</p>
        <ArrowRight className="text-muted-foreground size-4 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
    </Link>
  );
}

function AreaCard({
  href,
  titulo,
  indicador,
  descricao,
  icone,
}: {
  href: string;
  titulo: string;
  indicador: string;
  descricao: string;
  icone: Icone;
}) {
  return (
    <CartaoArea
      href={href}
      titulo={titulo}
      descricao={descricao}
      indicador={indicador}
      icone={icone}
    />
  );
}

export default async function PessoalPage() {
  const sessao = await requirePermissao("pessoal_gestao", [
    "pessoal_contracheque",
    "pessoal_anuenios",
    "pessoal_niveis_salariais",
    "pessoal_diarias",
    "pessoal_aso",
    "pessoal_informes_rendimentos",
    "pessoal_faltas_justificadas",
    "pessoal_contabilidade",
    "pessoal_contabilidade_envio",
    "pessoal_reembolsos",
  ]);
  const veGestao = sessao.permissoes["pessoal_gestao"] === true;
  const ve = (chave: string) => veGestao || sessao.permissoes[chave] === true;

  const r = await resumoPessoal();
  const sst = veGestao ? await resumoSST() : null;
  const semJornada = veGestao
    ? await funcionariosSemJornada(await createAdminClient(), await tenantAtual())
    : null;
  // Plano de saúde (28/11/2026): os mesmos avisos da caixa de entrada.
  const saude = veGestao ? await avisosPlanoSaude(hojeSP()).catch(() => null) : null;
  // Admissões e desligamentos (30/11/2026): roteiros abertos e experiência terminando.
  const [roteirosAbertos, experiencia] = veGestao
    ? await Promise.all([contarRoteirosAbertos().catch(() => null), avisosExperiencia().catch(() => [])])
    : [null, []];

  const plural = (n: number, um: string, muitos: string) =>
    `${n} ${n === 1 ? um : muitos}`;

  // Alertas acionáveis — só aparecem com pendência E permissão na área.
  const alertas: { href: string; texto: string; icone: Icone }[] = [];
  if (ve("pessoal_diarias") && (r.diariasAguardando ?? 0) > 0) {
    alertas.push({
      href: "/painel/pessoal/diarias/remessas",
      icone: HandCoins,
      texto: `${plural(r.diariasAguardando!, "remessa de diárias aguarda", "remessas de diárias aguardam")} avaliação.`,
    });
  }
  if (ve("pessoal_reembolsos") && (r.reembolsosAguardando ?? 0) > 0) {
    alertas.push({
      href: "/painel/pessoal/reembolsos",
      icone: ReceiptText,
      texto: `${plural(r.reembolsosAguardando!, "reembolso do ACT aguarda", "reembolsos do ACT aguardam")} avaliação.`,
    });
  }
  if (ve("pessoal_reembolsos") && (r.reembolsosAPagar ?? 0) > 0) {
    alertas.push({
      href: "/painel/pessoal/reembolsos",
      icone: ReceiptText,
      texto: `${plural(r.reembolsosAPagar!, "reembolso aprovado", "reembolsos aprovados")} a lançar no contracheque.`,
    });
  }
  if (veGestao && r.gozosAguardando > 0) {
    alertas.push({
      href: "/painel/pessoal/ferias",
      icone: TreePalm,
      texto: `${plural(r.gozosAguardando, "gozo de férias aguarda", "gozos de férias aguardam")} autorização.`,
    });
  }
  if (veGestao && r.feriasVencendo120 > 0) {
    alertas.push({
      href: "/painel/pessoal/ferias?aba=periodos&situacao=terminando",
      icone: TreePalm,
      texto: `${plural(r.feriasVencendo120, "período de férias em aberto", "períodos de férias em aberto")} com 120 dias ou menos para o fim do concessivo.`,
    });
  }
  if (ve("pessoal_anuenios") && r.anuenios30 > 0) {
    alertas.push({
      href: "/painel/pessoal/anuenios",
      icone: Award,
      texto: `${plural(r.anuenios30, "anuênio avança", "anuênios avançam")} nos próximos 30 dias.`,
    });
  }
  if (ve("pessoal_niveis_salariais") && r.niveis30 > 0) {
    alertas.push({
      href: "/painel/pessoal/niveis",
      icone: TrendingUp,
      texto: `${plural(r.niveis30, "nível salarial com avanço previsto", "níveis salariais com avanço previsto")} nos próximos 30 dias.`,
    });
  }
  if (ve("pessoal_aso") && r.asoVencendo90 > 0) {
    alertas.push({
      href: "/painel/pessoal/aso",
      icone: HeartPulse,
      texto: `${plural(r.asoVencendo90, "ASO vigente vencido ou vencendo", "ASOs vigentes vencidos ou vencendo")} nos próximos 90 dias.`,
    });
  }
  if (veGestao && r.certificadosVencidos > 0) {
    alertas.push({
      href: "/painel/pessoal/treinamentos",
      icone: GraduationCap,
      texto: `${plural(r.certificadosVencidos, "certificado de treinamento vencido", "certificados de treinamento vencidos")}.`,
    });
  }
  if (veGestao && r.ausentesHoje > 0) {
    alertas.push({
      href: "/painel/pessoal/atestados?aba=ausencias",
      icone: Stethoscope,
      texto: `${plural(r.ausentesHoje, "funcionário ausente", "funcionários ausentes")} hoje.`,
    });
  }
  if (semJornada && semJornada.total > 0) {
    alertas.push({
      href: "/painel/pessoal/atribuicoes/jornadas",
      icone: Clock4,
      texto: `${plural(semJornada.total, "funcionário ativo", "funcionários ativos")} sem jornada vinculada: sem ela, o uso fora do expediente não é registrado.`,
    });
  }
  if (saude) {
    const mesAtual = hojeSP().slice(0, 7);
    const [ano, mes] = mesAtual.split("-").map(Number);
    const mesSeguinte = mes === 12 ? `${ano + 1}-01` : `${ano}-${String(mes + 1).padStart(2, "0")}`;
    for (const rj of saude.reajustes) {
      alertas.push({
        href: `/painel/pessoal/plano-saude/mes?mes=${mesAtual}`,
        icone: HeartHandshake,
        texto: `Plano de saúde ${rj.contrato}: reajuste anual sem a tabela nova (${rj.produtos.join(", ")}).`,
      });
    }
    if (saude.comAlerta > 0) {
      alertas.push({
        href: `/painel/pessoal/plano-saude/mes?mes=${mesAtual}`,
        icone: HeartHandshake,
        texto: `${plural(saude.comAlerta, "beneficiário do plano de saúde", "beneficiários do plano de saúde")} com alerta neste mês (desligado no plano, dependente desativado, idade-limite, sem tabela ou regra).`,
      });
    }
    if (saude.mudamDeFaixa > 0) {
      alertas.push({
        href: `/painel/pessoal/plano-saude/mes?mes=${mesSeguinte}`,
        icone: HeartHandshake,
        texto: `${plural(saude.mudamDeFaixa, "beneficiário muda", "beneficiários mudam")} de faixa etária do plano de saúde no mês que vem.`,
      });
    }
  }
  if (sst?.ativo && sst.treinamentosPendentes > 0) {
    alertas.push({
      href: "/painel/pessoal/atribuicoes/matriz",
      icone: GraduationCap,
      texto: `${plural(sst.treinamentosPendentes, "treinamento exigido pendente", "treinamentos exigidos pendentes")} na matriz de treinamento.`,
    });
  }
  if (experiencia.length > 0) {
    alertas.push({
      href: "/painel/pessoal/roteiros",
      icone: UserCheck,
      texto: `${plural(experiencia.length, "contrato de experiência termina", "contratos de experiência terminam")} em breve: prorrogar, efetivar ou desligar.`,
    });
  }
  if ((roteirosAbertos ?? 0) > 0) {
    alertas.push({
      href: "/painel/pessoal/roteiros",
      icone: UserCheck,
      texto: `${plural(roteirosAbertos ?? 0, "roteiro de admissão ou desligamento aberto", "roteiros de admissão ou desligamento abertos")}.`,
    });
  }
  if (sst?.ativo && sst.atividadesSemAvaliacao > 0) {
    alertas.push({
      href: "/painel/pessoal/atribuicoes/atividades",
      icone: ShieldAlert,
      texto: `${plural(sst.atividadesSemAvaliacao, "atividade sem avaliação SST", "atividades sem avaliação SST")} ou com avaliação vencida.`,
    });
  }

  // Cards de área — cada um com o indicador mais útil da área.
  const areas: {
    mostrar: boolean;
    href: string;
    titulo: string;
    indicador: string;
    descricao: string;
    icone: Icone;
  }[] = [
    {
      mostrar: veGestao || ve("pessoal_contracheque"),
      href: "/painel/pessoal/funcionarios",
      titulo: "Funcionários",
      indicador: plural(r.funcionariosAtivos, "ativo", "ativos"),
      descricao: "Cadastro, vínculos e perfil completo",
      icone: Users,
    },
    {
      mostrar: veGestao,
      href: "/painel/pessoal/roteiros",
      titulo: "Admissões e desligamentos",
      indicador: roteirosAbertos ? plural(roteirosAbertos, "roteiro aberto", "roteiros abertos") : "Admitir ou desligar",
      descricao: "Roteiro de entrada e saída, experiência",
      icone: UserCheck,
    },
    {
      mostrar: veGestao || ve("pessoal_contracheque"),
      href: "/painel/pessoal/contracheques",
      titulo: "Contracheques",
      indicador: plural(
        r.remessasContrachequesAbertas,
        "remessa aberta",
        "remessas abertas",
      ),
      descricao: "Remessas mensais, 13º, férias e adiantamentos",
      icone: ReceiptText,
    },
    {
      mostrar: veGestao,
      href: "/painel/pessoal/ponto",
      titulo: "Controle de ponto",
      indicador: plural(
        r.remessasPontoAbertas,
        "remessa aberta",
        "remessas abertas",
      ),
      descricao: "Espelhos de ponto e horas extras",
      icone: Clock4,
    },
    {
      mostrar: veGestao,
      href: "/painel/pessoal/ferias",
      titulo: "Férias",
      indicador: plural(
        r.feriasAbertas,
        "período em aberto",
        "períodos em aberto",
      ),
      descricao: "Períodos, gozos e autorizações (regras CLT)",
      icone: TreePalm,
    },
    {
      mostrar: ve("pessoal_anuenios"),
      href: "/painel/pessoal/anuenios",
      titulo: "Anuênios",
      indicador:
        r.anuenios30 > 0
          ? `${r.anuenios30} em 30 dias`
          : plural(r.anueniosTotal, "lançamento", "lançamentos"),
      descricao: "Alíquota por ano de casa sobre o salário básico",
      icone: Award,
    },
    {
      mostrar: ve("pessoal_niveis_salariais"),
      href: "/painel/pessoal/niveis",
      titulo: "Níveis salariais",
      indicador:
        r.niveis30 > 0
          ? `${r.niveis30} em 30 dias`
          : plural(r.niveisTotal, "lançamento", "lançamentos"),
      descricao: "Degraus do acordo coletivo e reajuste",
      icone: TrendingUp,
    },
    {
      mostrar: ve("pessoal_diarias"),
      href: "/painel/pessoal/diarias",
      titulo: "Diárias",
      indicador:
        r.diariasAguardando === null
          ? "Configurar"
          : plural(r.diariasAguardando, "remessa a avaliar", "remessas a avaliar"),
      descricao:
        r.diariasAguardando === null
          ? // Falta aplicar supabase/diarias.sql.
            "Ainda não ativado nesta instalação"
          : (r.diariasNoHistorico ?? 0) > 0
            ? `Solicitações pagas por ordem direta · ${r.diariasNoHistorico!.toLocaleString("pt-BR")} no histórico`
            : "Solicitações pagas por ordem direta",
      icone: HandCoins,
    },
    {
      mostrar: ve("pessoal_reembolsos"),
      href: "/painel/pessoal/reembolsos",
      titulo: "Reembolsos do ACT",
      indicador:
        r.reembolsosAguardando === null
          ? "Configurar"
          : plural(r.reembolsosAguardando, "aguardando", "aguardando"),
      descricao:
        r.reembolsosAguardando === null
          ? // Falta aplicar supabase/reembolsos-act.sql.
            "Ainda não ativado nesta instalação"
          : "Benefícios do acordo pagos no contracheque",
      icone: ReceiptText,
    },
    {
      mostrar: veGestao,
      href: "/painel/pessoal/plano-saude",
      titulo: "Plano de saúde",
      indicador: saude?.total
        ? plural(saude.total, "aviso na conferência do mês", "avisos na conferência do mês")
        : "Contratos e conferência do mês",
      descricao: "Tabelas por faixa etária, custeio e dependentes",
      icone: HeartHandshake,
    },
    {
      mostrar: veGestao,
      href: "/painel/pessoal/atestados",
      titulo: "Atestados e ausências",
      indicador:
        r.ausentesHoje > 0
          ? plural(r.ausentesHoje, "ausente hoje", "ausentes hoje")
          : plural(r.atestadosTotal, "atestado", "atestados"),
      descricao: "Registros de saúde e afastamentos",
      icone: Stethoscope,
    },
    {
      mostrar: ve("pessoal_faltas_justificadas"),
      href: "/painel/pessoal/faltas",
      titulo: "Faltas justificadas",
      indicador:
        r.faltasAguardando === null
          ? // Falta aplicar supabase/faltas-justificadas.sql.
            "Ainda não ativado nesta instalação"
          : r.faltasAguardando > 0
            ? plural(r.faltasAguardando, "pedido aguardando", "pedidos aguardando")
            : "Nenhum pedido aguardando",
      descricao: "Pedidos, autorizações e limites do acordo",
      icone: CalendarCheck,
    },
    {
      mostrar: ve("pessoal_aso"),
      href: "/painel/pessoal/aso",
      titulo: "ASOs",
      indicador:
        r.asoVencendo90 > 0
          ? `${r.asoVencendo90} a vencer`
          : plural(r.asosTotal, "registro", "registros"),
      descricao: "Atestados de saúde ocupacional (NR-7)",
      icone: HeartPulse,
    },
    {
      mostrar: veGestao,
      href: "/painel/pessoal/treinamentos",
      titulo: "Treinamentos",
      indicador:
        r.certificadosVencidos > 0
          ? `${r.certificadosVencidos} vencido${r.certificadosVencidos === 1 ? "" : "s"}`
          : plural(r.treinamentosTotal, "treinamento", "treinamentos"),
      descricao: "Catálogo, alunos e certificados",
      icone: GraduationCap,
    },
    {
      mostrar: veGestao,
      href: "/painel/pessoal/atribuicoes",
      titulo: "Atribuições e SST",
      indicador:
        sst && sst.ativo
          ? sst.treinamentosPendentes + sst.atividadesSemAvaliacao > 0
            ? // Diz o que está pendente: "1 treino exigido" e "1 atividade sem avaliação" não se confundem.
              [
                sst.treinamentosPendentes > 0 &&
                  plural(sst.treinamentosPendentes, "treino exigido pendente", "treinos exigidos pendentes"),
                sst.atividadesSemAvaliacao > 0 &&
                  plural(sst.atividadesSemAvaliacao, "atividade sem avaliação", "atividades sem avaliação"),
              ]
                .filter(Boolean)
                .join(" · ")
            : plural(sst.atividades, "atividade", "atividades")
          : "Configurar",
      descricao:
        sst && sst.ativo
          ? "Atividades, perigos, riscos, matriz de treinamento e revalidação"
          : // Falta aplicar supabase/pessoal-atribuicoes-sst.sql.
            "Ainda não ativado nesta instalação",
      icone: ShieldAlert,
    },
    {
      mostrar: ve("pessoal_informes_rendimentos"),
      href: "/painel/pessoal/informes",
      titulo: "Informes de rendimentos",
      indicador: plural(
        r.informesRemessasAbertas,
        "remessa aberta",
        "remessas abertas",
      ),
      descricao: "Remessas anuais para o imposto de renda",
      icone: FileBadge,
    },
    {
      // Só as permissões próprias (envolve salário): "Gestão de pessoal"
      // sozinha não abre a tela, então não mostra o cartão.
      mostrar:
        sessao.permissoes["pessoal_contabilidade"] === true ||
        sessao.permissoes["pessoal_contabilidade_envio"] === true,
      href: "/painel/pessoal/contabilidade",
      titulo: "Movimento da folha",
      indicador: "Por competência",
      descricao: "O que mudou no mês, para a contabilidade fechar a folha e o eSocial",
      icone: FileSpreadsheet,
    },
  ];

  const visiveis = areas.filter((a) => a.mostrar);

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pessoal</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          {r.funcionariosAtivos.toLocaleString("pt-BR")} funcionário
          {r.funcionariosAtivos === 1 ? "" : "s"} ativo
          {r.funcionariosAtivos === 1 ? "" : "s"} — visão geral das áreas do
          departamento
        </p>
      </div>

      {alertas.length > 0 && (
        <section aria-label="Pendências">
          <div className="mb-2 flex items-center gap-2">
            <TriangleAlert className="text-warning-fg size-4" />
            <h2 className="text-sm font-medium">Precisa de atenção</h2>
          </div>
          <div className="grid gap-2 lg:grid-cols-2">
            {alertas.map((a) => (
              <AlertaLink
                key={`${a.href}-${a.texto}`}
                href={a.href}
                texto={a.texto}
                icone={a.icone}
              />
            ))}
          </div>
        </section>
      )}

      <section aria-label="Áreas do Pessoal">
        <h2 className="mb-2 text-sm font-medium">Áreas</h2>
        <div className={GRADE_AREAS}>
          {visiveis.map((a) => (
            <AreaCard
              key={a.href}
              href={a.href}
              titulo={a.titulo}
              indicador={a.indicador}
              descricao={a.descricao}
              icone={a.icone}
            />
          ))}
        </div>
      </section>

      <p className="text-muted-foreground text-xs">
        <BriefcaseBusiness className="mr-1 inline size-3.5 align-[-2px]" />
        Autosserviço do funcionário: contracheques, ponto, carreira, férias,
        ASOs, treinamentos e informes ficam em{" "}
        <Link
          href="/painel/perfil/contracheques"
          className="text-primary hover:underline"
        >
          Meus contracheques e ponto
        </Link>
        {" · "}
        <Link
          href="/painel/perfil/diarias"
          className="text-primary hover:underline"
        >
          Minhas diárias
        </Link>
        {" · "}
        <Link
          href="/painel/perfil/reembolsos"
          className="text-primary hover:underline"
        >
          Meus reembolsos
        </Link>
        .
      </p>
    </>
  );
}
