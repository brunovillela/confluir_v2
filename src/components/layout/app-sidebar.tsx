"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BookOpen,
  ChevronsUpDown,
  CreditCard,
  LogOut,
  UserRound,
  Wallet,
} from "lucide-react";

import { ICONES_MODULOS } from "@/components/layout/icones-modulos";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
// Os dois formulários do Sair levam data-sair-da-conta: é por ela que a
// guarda de alterações não salvas (GuardaDeSaida, na Área do associado)
// pergunta antes de encerrar a sessão.
import { sairDoPainel } from "@/lib/actions/sessao";
import type { Modulo } from "@/lib/permissoes";
import { iniciais } from "@/lib/texto";
import { Marca } from "@/components/marca";

type UsuarioSidebar = {
  nome: string;
  email: string;
  /** Foto de perfil; sem ela, as iniciais. */
  fotoUrl: string | null;
};

export function AppSidebar({
  usuario,
  modulos,
  outrasAreas = [],
  temCaixa = false,
  temCartao = false,
  tenantNome = null,
}: {
  usuario: UsuarioSidebar;
  modulos: Modulo[];
  /** Outras interfaces da conta (área do hotel, portal) — alternador. */
  outrasAreas?: { titulo: string; href: string }[];
  /** O usuário é responsável por uma conta de caixa (acesso destacado). */
  temCaixa?: boolean;
  /** O usuário está com um cartão da entidade (uso "responsavel"). */
  temCartao?: boolean;
  /** Nome do tenant (organização) exibido no topo da sidebar. */
  tenantNome?: string | null;
}) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();

  // No celular a sidebar é uma gaveta: tocar num link precisa fechá-la —
  // sem isto o usuário tinha de tocar fora do menu para ver a página.
  const fecharNoMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  const [painel, ...restantes] = modulos;

  const estaAtivo = (href: string) =>
    href === "/painel"
      ? pathname === "/painel"
      : pathname === href || pathname.startsWith(`${href}/`);

  const renderItem = (modulo: Modulo) => {
    const Icone = ICONES_MODULOS[modulo.icone];
    return (
      <SidebarMenuItem key={modulo.href}>
        <SidebarMenuButton
          asChild
          isActive={estaAtivo(modulo.href)}
          tooltip={modulo.titulo}
        >
          <Link href={modulo.href} onClick={fecharNoMobile}>
            {Icone && <Icone />}
            <span className="text-[0.8125rem]">{modulo.titulo}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

  return (
    <Sidebar collapsible="icon" className="print:hidden">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              size="lg"
              className="h-auto py-2 group-data-[collapsible=icon]:p-0!"
            >
              <Link href="/painel" onClick={fecharNoMobile}>
                <Marca variante="sidebar" tenant={tenantNome} />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {painel && renderItem(painel)}
              {/* Autosserviço (contracheque, férias, diárias…): o único acesso
                  ao perfil — antes havia "Minha área" aqui e "Meu perfil" no
                  avatar, para a mesma página (06/10/2026). */}
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={estaAtivo("/painel/perfil")}
                  tooltip="Meu perfil"
                >
                  <Link href="/painel/perfil" onClick={fecharNoMobile}>
                    <UserRound />
                    <span className="text-[0.8125rem]">Meu perfil</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Módulos</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>{restantes.map(renderItem)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          {/* Acessos utilitários, destacados dos módulos e levemente esmaecidos. */}
          {temCaixa && (
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={estaAtivo("/painel/perfil/caixa")}
                tooltip="Meu caixa"
                className="opacity-70"
              >
                <Link href="/painel/perfil/caixa" onClick={fecharNoMobile}>
                  <Wallet />
                  <span>Meu caixa</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          {temCartao && (
            <SidebarMenuItem>
              <SidebarMenuButton
                asChild
                isActive={estaAtivo("/painel/perfil/cartao")}
                tooltip="Meu cartão"
                className="opacity-70"
              >
                <Link href="/painel/perfil/cartao" onClick={fecharNoMobile}>
                  <CreditCard />
                  <span>Meu cartão</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              isActive={estaAtivo("/painel/ajuda")}
              tooltip="Manual"
              className="opacity-70"
            >
              <Link href="/painel/ajuda" onClick={fecharNoMobile}>
                <BookOpen />
                <span>Manual</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {/* No celular o menu suspenso da conta não aparecia (abre dentro da
              gaveta, sem espaço embaixo). Os acessos ficam em linha. */}
          {isMobile ? (
            <>
              {outrasAreas.map((area) => (
                <SidebarMenuItem key={area.href}>
                  <SidebarMenuButton asChild className="opacity-70">
                    <Link href={area.href} onClick={fecharNoMobile}>
                      <ArrowLeftRight />
                      <span>{area.titulo}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
              <SidebarMenuItem>
                <form action={sairDoPainel} data-sair-da-conta>
                  <SidebarMenuButton
                    type="submit"
                    className="text-destructive w-full opacity-90"
                  >
                    <LogOut />
                    <span>Sair</span>
                  </SidebarMenuButton>
                </form>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <div className="flex items-center gap-2 px-2 py-1.5">
                  <Avatar className="size-8 rounded-lg">
                    {usuario.fotoUrl && (
                      <AvatarImage src={usuario.fotoUrl} alt="" className="object-cover" />
                    )}
                    <AvatarFallback className="rounded-lg text-xs">
                      {iniciais(usuario.nome)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{usuario.nome}</span>
                    <span className="text-muted-foreground truncate text-xs">
                      {usuario.email}
                    </span>
                  </div>
                </div>
              </SidebarMenuItem>
            </>
          ) : (
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton
                    size="lg"
                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                  >
                    <Avatar className="size-8 rounded-lg">
                      {usuario.fotoUrl && (
                        <AvatarImage src={usuario.fotoUrl} alt="" className="object-cover" />
                      )}
                      <AvatarFallback className="rounded-lg text-xs">
                        {iniciais(usuario.nome)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-medium">
                        {usuario.nome}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        {usuario.email}
                      </span>
                    </div>
                    <ChevronsUpDown className="ml-auto size-4" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
                  side={isMobile ? "bottom" : "right"}
                  align="end"
                  sideOffset={4}
                >
                  <DropdownMenuLabel className="font-normal">
                    <div className="grid text-sm leading-tight">
                      <span className="truncate font-medium">
                        {usuario.nome}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        {usuario.email}
                      </span>
                    </div>
                  </DropdownMenuLabel>
                  {outrasAreas.length > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      {outrasAreas.map((area) => (
                        <DropdownMenuItem key={area.href} asChild>
                          <Link href={area.href}>
                            <ArrowLeftRight />
                            {area.titulo}
                          </Link>
                        </DropdownMenuItem>
                      ))}
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <form action={sairDoPainel} data-sair-da-conta>
                    <DropdownMenuItem variant="destructive" asChild>
                      {/* eslint-disable-next-line no-restricted-syntax -- item do menu da conta (DropdownMenuItem asChild) que envia o formulário de saída: o visual vem do item */}
                      <button type="submit" className="w-full">
                        <LogOut />
                        Sair
                      </button>
                    </DropdownMenuItem>
                  </form>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
