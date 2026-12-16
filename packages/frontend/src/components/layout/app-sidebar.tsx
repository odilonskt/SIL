"use client";

import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  GraduationCap,
  Home,
  LifeBuoy,
  Link2,
  Palette,
  PenSquare,
  Package,
  Settings,
  Star,
  Ticket,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { BrandLogo } from "@/components/brand/brand-logo";
import { LanguageSwitcher } from "@/components/home/language-switcher";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { getInitials } from "@/lib/utils";

// Só rotas que existem em src/app; itens de funções não entregues ficam de fora (sem "em breve").
interface NavItem {
  readonly key: string;
  readonly href: string;
  readonly icon: LucideIcon;
  /** Papéis que veem o item; sem a lista, todos veem. Só evita beco sem saída: quem decide é o servidor. */
  readonly roles?: readonly string[];
}

/**
 * Menu na ordem em que a pessoa usa o produto: começar (painel), achar a oferta, divulgar, automatizar,
 * ver o resultado, conta e ajuda. Os itens de Ajuda levam ao tutorial, à documentação e ao suporte.
 */
export const navGroups: readonly { readonly key: string; readonly items: readonly NavItem[] }[] = [
  { key: "start", items: [{ key: "dashboard", href: "/dashboard", icon: Home }] },
  { key: "offers", items: [{ key: "products", href: "/products", icon: Package }] },
  {
    key: "promote",
    items: [
      { key: "affiliateLinks", href: "/affiliate-links", icon: Link2 },
      { key: "compose", href: "/compose", icon: PenSquare },
      { key: "coupons", href: "/dashboard/coupons", icon: Ticket },
      { key: "canvas", href: "/canvas", icon: Palette },
    ],
  },
  {
    key: "automate",
    items: [
      { key: "automations", href: "/automations", icon: Workflow },
      { key: "bots", href: "/bots", icon: Bot },
    ],
  },
  {
    key: "results",
    items: [
      { key: "reports", href: "/reports", icon: BarChart3 },
      { key: "channelAnalytics", href: "/analytics", icon: Activity },
      { key: "feedback", href: "/feedback", icon: Star },
    ],
  },
  {
    key: "account",
    items: [
      { key: "settings", href: "/settings", icon: Settings },
      { key: "users", href: "/users", icon: Users, roles: ["ADMIN"] },
    ],
  },
  {
    key: "help",
    items: [
      { key: "tutorial", href: "/docs/tutorial", icon: GraduationCap },
      { key: "docs", href: "/docs", icon: BookOpen },
      { key: "support", href: "/support", icon: LifeBuoy },
    ],
  },
];

/** Ícone reage ao item inteiro (hover/foco do menu); sem movimento quando o usuário pede menos animação. */
const ICON_MOTION =
  "transition-transform duration-150 ease-out group-hover/menu-item:scale-110 group-hover/menu-item:-rotate-6 group-focus-within/menu-item:scale-110 motion-reduce:transform-none motion-reduce:transition-none";

export const navigation: readonly NavItem[] = navGroups.flatMap((g) => g.items);

export function AppSidebar() {
  const pathname = usePathname();
  const t = useTranslations("Nav");
  const { user } = useAuth();
  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.roles || (user && item.roles.includes(user.role))),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          href="/dashboard"
          className="flex items-center gap-2 px-2 py-1 font-semibold tracking-tight text-sidebar-foreground"
        >
          <BrandLogo variant="icon" />
          <span className="truncate group-data-[collapsible=icon]:hidden">SIL</span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <nav aria-label={t("mainNav")}>
          {visibleGroups.map((group) => (
            <SidebarGroup key={group.key}>
              <SidebarGroupLabel id={`nav-group-${group.key}`}>
                {t(`navGroups.${group.key}`)}
              </SidebarGroupLabel>
              <SidebarMenu aria-labelledby={`nav-group-${group.key}`}>
                {group.items.map((item) => {
                  const label = t(`navItems.${item.key}`);
                  return (
                    <SidebarMenuItem key={item.key}>
                      <SidebarMenuButton asChild isActive={pathname === item.href} tooltip={label}>
                        <Link
                          href={item.href}
                          aria-current={pathname === item.href ? "page" : undefined}
                        >
                          <item.icon className={ICON_MOTION} />
                          <span>{label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>

      {user && (
        <SidebarFooter>
          {/* Só no celular: no cabeçalho, abaixo de sm, idioma e tema saem para o título caber. */}
          <div className="flex items-center justify-between gap-2 sm:hidden">
            <LanguageSwitcher showLabel />
            <ThemeToggleButton />
          </div>
          <div className="flex items-center gap-2.5 rounded-xl border border-sidebar-border p-3 group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:p-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sidebar-border text-xs font-semibold text-sidebar-foreground">
              {getInitials(user.name)}
            </div>
            <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
              <span className="truncate text-sm font-semibold text-sidebar-foreground">
                {user.name}
              </span>
              <span className="truncate text-xs text-sidebar-foreground/60">{user.email}</span>
            </div>
          </div>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
