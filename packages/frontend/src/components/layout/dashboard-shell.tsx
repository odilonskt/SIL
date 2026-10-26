"use client";

import { useCallback, useEffect, useState } from "react";

import { Bell, Search } from "lucide-react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { AvatarDropdown } from "@/components/auth/avatar-dropdown";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import api from "@/lib/api";

import { AppSidebar } from "./app-sidebar";

interface DashboardShellProps {
  readonly title: string;
  readonly children: React.ReactNode;
  /** Sidebar a usar neste shell — default é a navegação principal do app. */
  readonly sidebar?: React.ReactNode;
}

export function DashboardShell({ title, children, sidebar }: DashboardShellProps) {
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

  return (
    <SidebarProvider>
      {sidebar ?? <AppSidebar />}
      <SidebarInset>
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <SidebarTrigger />
            <h1 className="text-lg font-semibold tracking-tight text-foreground">{title}</h1>
          </div>

          <div className="flex items-center gap-3">
            <form onSubmit={handleSearch} className="relative hidden items-center sm:flex">
              <Search className="absolute left-3 h-4 w-4 text-muted-foreground" />
              <Input
                name="search"
                aria-label="Buscar produtos, feedbacks..."
                placeholder="Buscar..."
                className="w-56 pl-10 lg:w-72"
              />
            </form>

            <ThemeToggleButton />

            <Button
              variant="ghost"
              size="icon"
              className="relative"
              aria-label="Notificações"
              onClick={() => router.push("/notifications")}
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <Badge
                  variant="destructive"
                  className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center p-0 text-xs"
                >
                  {unreadCount > 9 ? "9+" : unreadCount}
                </Badge>
              )}
            </Button>

            {user && <AvatarDropdown />}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
