"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Bell, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { AvatarDropdown } from "@/components/auth/avatar-dropdown";
import { SessionRequired } from "@/components/auth/session-required";
import { ChatLauncher } from "@/components/chat/chat-launcher";
import { WelcomeTour } from "@/components/onboarding/welcome-tour";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { SkeletonList, SkeletonPageHeader, SkeletonRegion } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { cn } from "@/lib/utils";

import { AppSidebar } from "./app-sidebar";
import { CommandMenu } from "./command-menu";
import { HeaderMenuButton } from "./header-menu-button";
import { JourneyNav } from "./journey-nav";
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

  const [searchOpen, setSearchOpen] = useState(false);
  const searchRowId = useId();
  const searchToggleRef = useRef<HTMLButtonElement>(null);

  const handleSearch = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const search = (formData.get("search") as string).trim();
    if (search) {
      setSearchOpen(false);
      router.push(`/products?search=${encodeURIComponent(search)}`);
    }
  };

  const closeSearch = () => {
    setSearchOpen(false);
    searchToggleRef.current?.focus();
  };

  // O badge é só visual: a contagem real vai no nome acessível.
  const unreadLabel =
    unreadCount > 0 ? t("notificationsUnread", { count: unreadCount }) : t("notifications");

  const iconButton =
    "relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:h-11 pointer-coarse:w-11";

  const searchField = (autoFocus: boolean) => (
    <form role="search" onSubmit={handleSearch} className="relative w-full">
      {/* A lupa fica presa à caixa (não ao formulário): o padding do formulário no celular a jogava para fora da borda. */}
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        name="search"
        aria-label={t("searchLabel")}
        placeholder={t("searchPlaceholder")}
        autoFocus={autoFocus}
        onKeyDown={(e) => {
          if (e.key === "Escape" && searchOpen) {
            closeSearch();
          }
        }}
        className="h-10 rounded-lg bg-muted/40 ps-10 pointer-coarse:h-11"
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
    content = (
      <div className="motion-safe:animate-page-in">
        {!sidebar && <JourneyNav />}
        {children}
      </div>
    );
  }

  return (
    <SidebarProvider>
      <SkipLink>{t("skipToContent")}</SkipLink>
      {sidebar ?? <AppSidebar />}
      <SidebarInset>
        {/* Fixo no topo, com fundo sólido (sem blur, regra do design system): busca, avisos e conta à mão em qualquer ponto. */}
        <header className="sticky top-0 z-30 shrink-0 border-b border-border bg-background">
          <div className="flex h-16 items-center gap-2 px-gutter sm:gap-3">
            {/* min-w-0 + truncate: o título cede espaço em vez de empurrar o cabeçalho para fora da janela. */}
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <HeaderMenuButton />
              <span aria-hidden="true" className="hidden h-6 w-px bg-border sm:block" />
              <h1
                title={title}
                className="truncate text-base font-semibold tracking-tight text-foreground sm:text-lg"
              >
                {title}
              </h1>
            </div>

            <div className="hidden w-full max-w-sm lg:block">{searchField(false)}</div>

            <div className="flex shrink-0 items-center gap-1">
              {user && <CommandMenu />}
              {/* Abaixo de lg a busca abre numa linha própria, só quando pedida: o título fica legível. */}
              <button
                ref={searchToggleRef}
                type="button"
                aria-label={searchOpen ? t("closeSearch") : t("openSearch")}
                aria-expanded={searchOpen}
                aria-controls={searchRowId}
                onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
                className={cn(iconButton, "lg:hidden", searchOpen && "bg-muted text-foreground")}
              >
                {searchOpen ? (
                  <X className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Search className="h-5 w-5" aria-hidden="true" />
                )}
              </button>

              <Link href="/notifications" aria-label={unreadLabel} className={iconButton}>
                <Bell className="h-5 w-5" aria-hidden="true" />
                {unreadCount > 0 && (
                  <Badge
                    aria-hidden="true"
                    variant="destructive"
                    className="absolute end-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center px-1 text-xs leading-none"
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </Badge>
                )}
              </Link>

              {user && (
                <>
                  <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-border sm:block" />
                  <AvatarDropdown />
                </>
              )}
            </div>
          </div>

          <div id={searchRowId} hidden={!searchOpen} className="px-gutter pb-3 lg:hidden">
            {searchOpen && searchField(true)}
          </div>
        </header>

        <main
          id="conteudo-principal"
          tabIndex={-1}
          className="flex-1 overflow-y-auto p-gutter pb-24 focus:outline-none md:pb-gutter"
        >
          {content}
        </main>
      </SidebarInset>
      {!sidebar && <MobileDock />}
      {!sidebar && <ChatLauncher />}
      {!sidebar && <WelcomeTour />}
    </SidebarProvider>
  );
}
