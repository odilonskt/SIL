"use client";

import { useCallback, useEffect, useState } from "react";

import { Bell, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { AvatarDropdown } from "@/components/auth/avatar-dropdown";
import { SessionRequired } from "@/components/auth/session-required";
import { LanguageSwitcher } from "@/components/home/language-switcher";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { SkeletonList, SkeletonPageHeader, SkeletonRegion } from "@/components/ui/skeleton";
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
  const { user, isLoading } = useAuth();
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
  let unreadLabel = "Notificações";
  if (unreadCount > 0) {
    unreadLabel += `, ${unreadCount} ${unreadCount === 1 ? "não lida" : "não lidas"}`;
  }

  const searchForm = (className: string, inputClassName: string) => (
    <form onSubmit={handleSearch} className={className}>
      <Search className="absolute start-3 h-4 w-4 text-muted-foreground" />
      <Input
        name="search"
        aria-label="Buscar produtos, feedbacks..."
        placeholder="Buscar..."
        className={inputClassName}
      />
    </form>
  );

  // Sem sessão (ou checagem em andamento) a tela não monta: evita chamadas 401 e conteúdo vazio.
  let content: React.ReactNode = (
    <SessionRequired message="Você precisa estar logado para ver esta página." />
  );
  if (isLoading) {
    content = (
      <SkeletonRegion>
        <SkeletonPageHeader />
        <SkeletonList className="mt-6" count={3} />
      </SkeletonRegion>
    );
  } else if (user) {
    content = <div className="motion-safe:animate-page-in">{children}</div>;
  }

  return (
    <SidebarProvider>
      <SkipLink>{t("skipToContent")}</SkipLink>
      {sidebar ?? <AppSidebar />}
      <SidebarInset>
        <header className="shrink-0 border-b border-border/60">
          <div className="flex h-14 items-center justify-between gap-3 px-gutter sm:h-16 sm:gap-6">
            {/* min-w-0 + truncate: o título cede espaço em vez de empurrar o cabeçalho para fora da janela. */}
            <div className="flex min-w-0 items-center gap-3">
              <SidebarTrigger />
              <h1
                title={title}
                className="truncate text-base font-semibold tracking-tight sm:text-lg text-foreground"
              >
                {title}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              {searchForm(
                "relative me-2 hidden items-center lg:flex",
                "w-64 border-transparent bg-muted/50 ps-10 shadow-none xl:w-72"
              )}

              <div className="hidden sm:block">
                <LanguageSwitcher />
              </div>
              <ThemeToggleButton />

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
          {searchForm(
            "relative flex items-center px-gutter pb-3 lg:hidden",
            "border-transparent bg-muted/50 ps-10 shadow-none"
          )}
        </header>

        <main
          id="conteudo-principal"
          tabIndex={-1}
          className="flex-1 overflow-y-auto p-gutter pb-24 focus:outline-none lg:pb-0"
        >
          {content}
        </main>
      </SidebarInset>
      {!sidebar && <MobileDock />}
    </SidebarProvider>
  );
}
