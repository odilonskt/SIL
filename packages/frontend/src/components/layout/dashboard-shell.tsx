"use client";

import { useCallback, useEffect, useState } from "react";

import { Bell, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { AvatarDropdown } from "@/components/auth/avatar-dropdown";
import { ChatLauncher } from "@/components/chat/chat-launcher";
import { LanguageSwitcher } from "@/components/home/language-switcher";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { WelcomeTour } from "@/components/onboarding/welcome-tour";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import api from "@/lib/api";
import { cn } from "@/lib/utils";

import { AppSidebar } from "./app-sidebar";
import { MobileDock } from "./mobile-dock";
import { SkipLink } from "./skip-link";

interface DashboardShellProps {
  readonly title: string;
  readonly children: React.ReactNode;
  /** Sidebar a usar neste shell — default é a navegação principal do app. */
  readonly sidebar?: React.ReactNode;
}

export function DashboardShell({ title, children, sidebar }: DashboardShellProps) {
  const t = useTranslations("Nav");
  const [unreadCount, setUnreadCount] = useState(0);
  const { user } = useAuth();
  const router = useRouter();

  const loadUnreadCount = useCallback(async () => {
    try {
      const response = await api.get<{ count: number }>("/notifications/unread-count");
      setUnreadCount(response.data.count);
    } catch {
      // Não é crítico pro resto da tela.
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadUnreadCount();
    }
  }, [user, loadUnreadCount]);

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const search = (formData.get("search") as string).trim();
    if (search) {
      router.push(`/products?search=${encodeURIComponent(search)}`);
    }
  };

  // O badge é só visual: a contagem real vai no nome acessível.
  const unreadLabel =
    unreadCount > 0 ? t("notificationsUnread", { count: unreadCount }) : t("notifications");

  const searchForm = (className: string, inputClassName: string) => (
    <form onSubmit={handleSearch} className={className}>
      {/* A lupa fica presa à caixa (não ao formulário): o padding do formulário no celular a jogava para fora da borda. */}
      <div className="relative w-full">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          name="search"
          aria-label={t("searchLabel")}
          placeholder={t("searchPlaceholder")}
          className={inputClassName}
        />
      </div>
    </form>
  );

  return (
    <SidebarProvider>
      <SkipLink>{t("skipToContent")}</SkipLink>
      {sidebar ?? <AppSidebar />}
      <SidebarInset>
        <header className="shrink-0 border-b border-border">
          <div className="flex h-16 items-center justify-between gap-2 px-gutter sm:gap-4">
            {/* min-w-0 + truncate: o título cede espaço em vez de empurrar o cabeçalho para fora da janela. */}
            <div className="flex min-w-0 items-center gap-2">
              <SidebarTrigger />
              <h1
                title={title}
                className="truncate text-lg font-semibold tracking-tight text-foreground"
              >
                {title}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              {searchForm("relative hidden items-center lg:flex", "w-72 ps-10")}

              {/* Abaixo de sm, idioma e tema vão para o rodapé do menu: o título da tela fica legível no celular. */}
              <div className="hidden items-center gap-1 sm:flex sm:gap-2">
                <LanguageSwitcher />
                <ThemeToggleButton />
              </div>

              <Link
                href="/notifications"
                aria-label={unreadLabel}
                className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative")}
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <Badge
                    aria-hidden="true"
                    variant="destructive"
                    className="absolute -end-1 -top-1 flex h-5 w-5 items-center justify-center p-0 text-xs"
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </Badge>
                )}
              </Link>

              {user && <AvatarDropdown />}
            </div>
          </div>

          {/* Abaixo de lg a busca vira uma segunda linha, em vez de sumir (com a barra lateral aberta, a 768 px não cabe inline). */}
          {searchForm("relative flex items-center px-gutter pb-3 lg:hidden", "ps-10")}
        </header>

        <main
          id="conteudo-principal"
          tabIndex={-1}
          className="flex-1 overflow-y-auto p-gutter pb-24 focus:outline-none md:pb-gutter"
        >
          <div className="motion-safe:animate-page-in">{children}</div>
        </main>
      </SidebarInset>
      {!sidebar && <MobileDock />}
      {!sidebar && <ChatLauncher />}
      {!sidebar && <WelcomeTour />}
    </SidebarProvider>
  );
}
