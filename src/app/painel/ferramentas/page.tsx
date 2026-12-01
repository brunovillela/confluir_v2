import type { Metadata } from "next"
import {
  CalendarDays,
  FileText,
  FolderKanban,
  ListChecks,
  Mail,
  ScrollText,
  TriangleAlert,
  Wrench,
  type LucideIcon,
  LayoutTemplate,
  Zap,
  ChartColumn,
} from "lucide-react"

import { CartaoArea, GRADE_AREAS } from "@/components/cartao-area"
import { requirePermissao } from "@/lib/auth"
import { podeAcessar } from "@/lib/permissoes"

export const metadata: Metadata = { title: "Ferramentas — Confluir" }

type Area = {
  titulo: string
  descricao: string
  href: string | null
  icone: LucideIcon
  chave: string
  chavesAlternativas?: string[]
}

/**
 * Hub das ferramentas administrativas do sindicato. As áreas sem rota própria
 * ainda (`href: null`) aparecem como "Em breve" — serão implementadas nas
 * próximas entregas (ver memória do projeto).
 */
const AREAS: Area[] = [
  {
    titulo: "Projetos",
    descricao: "Projetos do sindicato, orçamento e gasto vinculado em Aquisição",
    href: "/painel/ferramentas/projetos",
    icone: FolderKanban,
    chave: "ferramentas_projetos",
    chavesAlternativas: ["ferramentas_projetos_edicao"],
  },
  {
    titulo: "Demandas e tarefas",
    descricao: "Frentes de atuação e tarefas com responsável",
    href: "/painel/ferramentas/demandas",
    icone: ListChecks,
    chave: "ferramentas_demandas",
    chavesAlternativas: ["ferramentas_tarefas"],
  },
  {
    // Cartão próprio: não conformidades só aparecem para quem tem a permissão.
    titulo: "Anomalias",
    descricao: "Não conformidades, causa raiz e providências",
    href: "/painel/ferramentas/anomalias",
    icone: TriangleAlert,
    chave: "ferramentas_anomalias",
  },
  {
    titulo: "Documentos",
    descricao: "Documentos institucionais com versionamento",
    href: "/painel/ferramentas/documentos",
    icone: FileText,
    chave: "ferramentas_documentos",
  },
  {
    titulo: "Agenda",
    descricao: "Eventos, reuniões e atividades do sindicato",
    href: "/painel/ferramentas/agenda",
    icone: CalendarDays,
    chave: "ferramentas_agendas",
    chavesAlternativas: ["ferramentas_agendas_edicao"],
  },
  {
    titulo: "Ofícios",
    descricao: "Emissão e histórico de ofícios com numeração por ano",
    href: "/painel/ferramentas/oficios",
    icone: ScrollText,
    chave: "ferramentas_oficios",
  },
  {
    // A tela mora em Institucional, mas o menu traz a Ferramentas quem tem
    // só esta permissão: o cartão leva até lá.
    titulo: "E-mails institucionais",
    descricao: "Endereços institucionais da entidade e o responsável por cada um",
    href: "/painel/institucional/emails",
    icone: Mail,
    chave: "ferramentas_emails_internos",
  },
  {
    titulo: "Automações",
    descricao: "Regras \"quando… então…\" para as tarefas: atribuir, etiquetar, avisar, mudar a prioridade e fechar a demanda",
    href: "/painel/ferramentas/automacoes",
    icone: Zap,
    chave: "ferramentas_demandas",
  },
  {
    titulo: "Modelos e pedidos",
    descricao: "Modelos de demanda e de projeto com as tarefas prontas, e formulários de pedido que viram demanda",
    href: "/painel/ferramentas/modelos",
    icone: LayoutTemplate,
    chave: "ferramentas_demandas",
  },
  {
    titulo: "Painéis",
    descricao: "O trabalho de cada departamento: vazão da semana, tempo até concluir, atrasadas por pessoa e projetos",
    href: "/painel/ferramentas/paineis",
    icone: ChartColumn,
    chave: "ferramentas_tarefas",
    chavesAlternativas: ["ferramentas_demandas"],
  },
]

export default async function FerramentasPage() {
  const sessao = await requirePermissao("ferramentas_projetos", [
    "ferramentas_projetos_edicao",
    "ferramentas_demandas",
    "ferramentas_tarefas",
    "ferramentas_anomalias",
    "ferramentas_documentos",
    "ferramentas_agendas",
    // As mesmas do menu (lib/permissoes.ts › Ferramentas): quem o menu traz
    // até aqui entra e vê só os cartões que pode abrir.
    "ferramentas_agendas_edicao",
    "ferramentas_oficios",
    "ferramentas_emails_internos",
  ])

  const visiveis = AREAS.filter((a) =>
    podeAcessar(sessao.permissoes, a.chave, a.chavesAlternativas)
  )

  return (
    <>
      <div>
        <div className="flex items-center gap-2">
          <Wrench className="text-muted-foreground size-5" />
          <h1 className="text-2xl font-semibold tracking-tight">
            Ferramentas
          </h1>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          Áreas de apoio à gestão do sindicato
        </p>
      </div>

      <div className={GRADE_AREAS}>
        {visiveis.map((area) => (
          <CartaoArea
            key={area.titulo}
            titulo={area.titulo}
            descricao={area.descricao}
            href={area.href}
            icone={area.icone}
            emBreve={!area.href}
          />
        ))}
      </div>
    </>
  )
}
