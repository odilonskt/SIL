"use client";

import { useState } from "react";

import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { BrandLogo } from "@/components/brand/brand-logo";
import { LanguageSwitcher } from "@/components/home/language-switcher";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { activeHref, ariaCurrent } from "@/components/layout/active-href";
import { navGroups, navigation, type GroupKey, type NavItem } from "@/components/layout/nav-groups";
import { OPEN_COMMAND_MENU } from "@/components/layout/open-command-menu";
import { SidebarUserCard } from "@/components/layout/sidebar-user-card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

const GROUP_STYLE: Record<GroupKey, { badge: string; tone: string }> = {
  find: { badge: "1", tone: "bg-step-1 text-step-foreground" },
  promote: { badge: "2", tone: "bg-step-2 text-step-foreground" },
  automate: { badge: "3", tone: "bg-step-3 text-step-foreground" },
  measure: { badge: "4", tone: "bg-step-4 text-step-foreground" },
  more: { badge: "+", tone: "bg-muted-foreground text-background" },
};

/** Ícone reage ao item inteiro (hover/foco do menu); sem movimento quando o usuário pede menos animação. */
const ICON_MOTION =
  "transition-transform duration-150 ease-out group-hover/menu-item:scale-110 group-hover/menu-item:-rotate-6 group-focus-within/menu-item:scale-110 motion-reduce:transform-none motion-reduce:transition-none";

export { navigation };

export function AppSidebar() {
  const pathname = usePathname();
  const t = useTranslations("Nav");
  const { user } = useAuth();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const current = activeHref(
    pathname,
    navigation.map((item) => item.href)
  );
  const currentGroup =
    navGroups.find((group) => group.items.some((item) => item.href === current))?.key ?? "find";
  const [openGroup, setOpenGroup] = useState<string>(currentGroup);
  const [routeGroup, setRouteGroup] = useState(currentGroup);
  // Ao mudar de passo pela rota, abre o passo novo (ajuste durante o render, sem efeito).
  if (routeGroup !== currentGroup) {
    setRouteGroup(currentGroup);
    setOpenGroup(currentGroup);
  }
  // Só com ícones não há título de passo para clicar: todos os itens ficam à vista.
  const iconOnly = !isMobile && state === "collapsed";
  const visibleGroups = navGroups.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || (user && item.roles.includes(user.role))),
  }));

  const openSearch = () => {
    setOpenMobile(false);
    window.dispatchEvent(new Event(OPEN_COMMAND_MENU));
  };

  const renderItem = (item: NavItem, tone: string) => {
    const label = t(`navItems.${item.key}`);
    return (
      <SidebarMenuItem key={item.key}>
        <SidebarMenuButton
          asChild
          isActive={current === item.href}
          tooltip={label}
          className="h-10 border border-transparent data-[active=true]:border-sidebar-border data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground pointer-coarse:h-11 group-data-[collapsible=icon]:!p-0.5"
        >
          <Link href={item.href} aria-current={ariaCurrent(pathname, item.href, current)}>
            <span
              aria-hidden="true"
              className={cn("flex size-6 shrink-0 items-center justify-center rounded-md", tone)}
            >
              <item.icon className={cn("size-4", ICON_MOTION)} />
            </span>
            <span>{label}</span>
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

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
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              variant="outline"
              tooltip={t("goTo")}
              aria-keyshortcuts="Control+K Meta+K"
              onClick={openSearch}
              className="h-10 border border-input text-muted-foreground pointer-coarse:h-11"
            >
              <Search aria-hidden="true" />
              <span className="flex-1 group-data-[collapsible=icon]:hidden">{t("goTo")}</span>
              <kbd
                aria-hidden="true"
                className="rounded border border-sidebar-border px-1.5 text-xs group-data-[collapsible=icon]:hidden"
              >
                Ctrl K
              </kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <nav aria-label={t("mainNav")}>
          <Accordion
            type="single"
            collapsible
            value={openGroup}
            onValueChange={setOpenGroup}
            className="flex flex-col gap-1 p-2"
          >
            {visibleGroups.map(({ key, items }) => {
              if (!key) {
                return (
                  <SidebarMenu key="top">
                    {items.map((item) => renderItem(item, "bg-foreground text-background"))}
                  </SidebarMenu>
                );
              }
              const { badge, tone } = GROUP_STYLE[key];
              const title = t(`navGroups.${key}`);
              const list = items.map((item) => renderItem(item, tone));
              if (iconOnly) {
                return (
                  <SidebarMenu key={key} aria-label={title}>
                    {list}
                  </SidebarMenu>
                );
              }
              return (
                <AccordionItem key={key} value={key} className="border-b-0">
                  <AccordionTrigger className="gap-2 rounded-md p-2 outline-none ring-sidebar-ring hover:bg-sidebar-accent hover:no-underline focus-visible:ring-2 data-[state=open]:bg-sidebar-accent">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-full font-semibold",
                        tone
                      )}
                    >
                      {badge}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block">{title}</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {t(`navGroupHints.${key}`)}
                      </span>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="p-0.5 ps-4">
                    <SidebarMenu aria-label={title}>{list}</SidebarMenu>
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
        </nav>
      </SidebarContent>

      {user && (
        <SidebarFooter>
          {/* Só no celular: no cabeçalho, abaixo de sm, idioma e tema saem para o título caber. */}
          <div className="flex items-center justify-between gap-2 sm:hidden">
            <LanguageSwitcher showLabel />
            <ThemeToggleButton />
          </div>
          <SidebarUserCard />
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
