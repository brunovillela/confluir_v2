import {
  Archive,
  BadgeCheck,
  Banknote,
  BedDouble,
  CalendarDays,
  Car,
  ClipboardCheck,
  Cog,
  FileText,
  Flag,
  Footprints,
  HeartHandshake,
  House,
  Headset,
  Landmark,
  Megaphone,
  MessagesSquare,
  Plane,
  Puzzle,
  Route,
  ShoppingCart,
  UserPen,
  Users,
  Vote,
  type LucideIcon,
} from "lucide-react"

import type { MetricaId, Modulo, NumeroEntidadeId, PerfilId } from "@/lib/retrospectiva/config"

/** Ícones dos stories: os mesmos símbolos que a pessoa vê nos módulos do sistema. */
export const ICONE_METRICA: Record<MetricaId, LucideIcon> = {
  trabalhadores_atendidos: Users,
  conversas_portal: MessagesSquare,
  fichas_avaliadas: ClipboardCheck,
  cadastros_cuidados: UserPen,
  oficios: FileText,
  saidas: Car,
  diarias: BedDouble,
  viagens: Plane,
  compras: ShoppingCart,
  pagamentos: Banknote,
  autorizacoes: BadgeCheck,
}

/** Card 2: os números da entidade (os de pessoas e os totais à parte). */
export const ICONE_ENTIDADE: Record<NumeroEntidadeId, LucideIcon> = { ...ICONE_METRICA, votos: Vote }

export const ICONE_MODULO: Record<Modulo, LucideIcon> = {
  filiacao: Users,
  portal: MessagesSquare,
  oficios: FileText,
  veiculos: Car,
  viagens: Plane,
  compras: ShoppingCart,
  financeiro: Landmark,
}

/** O Curinga é a peça de quebra-cabeça — o símbolo do próprio Confluir. */
export const ICONE_PERFIL: Record<PerfilId, LucideIcon> = {
  linha_de_frente: Headset,
  guardiao_da_memoria: Archive,
  voz_da_base: Megaphone,
  pe_na_estrada: Route,
  engrenagem: Cog,
  curinga: Puzzle,
}

export const ICONE_CURIOSIDADE = { mes: CalendarDays, primeira: Footprints } as const
export const ICONE_MARCO = Flag
export const ICONE_CASA = { anos: House, primeiro: HeartHandshake } as const
