"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { UserAvatar } from "@/components/auth/avatar-dropdown";
import { useSidebar } from "@/components/ui/sidebar";

/**
 * Rodapé da barra lateral: foto, nome e e-mail levam ao perfil. Com a barra recolhida sobra só a foto, ainda clicável
 * e com nome acessível.
 */
export function SidebarUserCard(): React.JSX.Element | null {
  const { user } = useAuth();
  const t = useTranslations("AccountMenu");
  const { isMobile, setOpenMobile } = useSidebar();

  if (!user) {
    return null;
  }

  return (
    <Link
      href="/profile"
      aria-label={t("openProfile")}
      title={t("openProfile")}
      onClick={() => {
        // No celular a barra é uma gaveta: fecha ao navegar.
        if (isMobile) {
          setOpenMobile(false);
        }
      }}
      className="group/user flex items-center gap-2.5 rounded-xl border border-sidebar-border p-3 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:p-0"
    >
      <UserAvatar className="h-8 w-8 shrink-0" />
      <span className="flex min-w-0 flex-1 flex-col group-data-[collapsible=icon]:hidden">
        <span className="truncate text-sm font-semibold text-sidebar-foreground">{user.name}</span>
        <span className="truncate text-xs text-sidebar-foreground/60">{user.email}</span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-4 shrink-0 text-sidebar-foreground/50 transition-transform group-hover/user:translate-x-0.5 group-data-[collapsible=icon]:hidden rtl:rotate-180"
      />
    </Link>
  );
}
