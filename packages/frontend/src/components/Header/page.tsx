"use client";

import { useCallback, useEffect, useState } from "react";

import {
  BarChart3,
  Bell,
  Bot,
  Home,
  LifeBuoy,
  Link2,
  Menu,
  Package,
  Search,
  ShieldCheck,
  Star,
  Users,
  Workflow,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { AvatarDropdown } from "@/components/auth/avatar-dropdown";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { JellyfishIcon } from "@/components/icons/jellyfish-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import api from "@/lib/api";
import { useMotionPreferences } from "@/lib/motion";

const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: Home },
  { name: "Produtos", href: "/products", icon: Package },
  { name: "Links de Afiliado", href: "/affiliate-links", icon: Link2 },
  { name: "Automações", href: "/automations", icon: Workflow },
  { name: "Feedback", href: "/feedback", icon: Star },
  { name: "Usuários", href: "/users", icon: Users },
  { name: "Bots", href: "/bots", icon: Bot },
  { name: "Relatórios", href: "/reports", icon: BarChart3 },
];

const STAFF_AREA_LINKS: Record<string, { name: string; href: string; icon: typeof ShieldCheck }> = {
  ADMIN: { name: "Admin", href: "/admin", icon: ShieldCheck },
  SUPPORT: { name: "Staff", href: "/staff/support", icon: LifeBuoy },
  ANALYST: { name: "Staff", href: "/staff/analytics", icon: LifeBuoy },
};

export function Header() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { prefersReducedMotion } = useMotionPreferences();
  const staffLink = user ? STAFF_AREA_LINKS[user.role] : undefined;
  const navItems = staffLink ? [...navigation, staffLink] : navigation;

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 10);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const loadUnreadCount = useCallback(async () => {
    try {
      const response = await api.get<{ count: number }>("/notifications/unread-count");
      setUnreadCount(response.data.count);
    } catch {
      // Sem contagem em caso de falha — não é crítico pro resto do header.
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadUnreadCount();
    }
  }, [user, loadUnreadCount]);

  const handleNotificationClick = () => {
    router.push("/notifications");
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const formData = new FormData(e.target as HTMLFormElement);
    const search = (formData.get("search") as string).trim();
    if (search) {
      router.push(`/products?search=${encodeURIComponent(search)}`);
    }
  };

  const renderAuthSection = () => {
    if (isLoading) {
      return (
        <div className="flex items-center gap-2">
          <div className="h-10 w-10 rounded-full bg-muted animate-pulse" />
          <div className="hidden lg:flex flex-col">
            <div className="h-4 w-24 bg-muted animate-pulse rounded" />
            <div className="h-3 w-16 bg-muted animate-pulse rounded mt-1" />
          </div>
        </div>
      );
    }

    if (user) {
      return <AvatarDropdown />;
    }

    return (
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          onClick={() => router.push("/login")}
          className="hidden sm:inline-flex"
        >
          Entrar
        </Button>
        <Button onClick={() => router.push("/register")}>Cadastrar</Button>
      </div>
    );
  };

  return (
    <header
      className="sticky top-0 z-50 w-full border-b border-border/60 bg-background/70 backdrop-blur-xl backdrop-saturate-150 transition-shadow duration-300 data-[scrolled=true]:shadow-sm"
      data-scrolled={scrolled}
    >
      <div className="container mx-auto px-4">
        <div className="flex h-14 items-center justify-between">
          {/* Logo e Navegação Desktop */}
          <div className="flex items-center gap-8">
            <Link
              href="/dashboard"
              className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary">
                <JellyfishIcon className="h-3.5 w-3.5 text-primary-foreground" />
              </div>
              <span>FeedBack Pro</span>
            </Link>

            {/* Navegação Desktop */}
            <nav aria-label="Principal" className="hidden md:flex items-center">
              <ul className="flex items-center gap-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href;
                  return (
                    <li key={item.name}>
                      <Link
                        href={item.href}
                        className={`relative flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-colors duration-200 ${
                          isActive
                            ? "font-semibold text-foreground"
                            : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="header-nav-active-pill"
                            className="absolute inset-0 rounded-full bg-accent"
                            transition={
                              prefersReducedMotion
                                ? { duration: 0 }
                                : { type: "spring", stiffness: 420, damping: 34 }
                            }
                          />
                        )}
                        <Icon className="relative z-10 h-4 w-4" />
                        <span className="relative z-10">{item.name}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>

          {/* Search Bar e Ações */}
          <div className="flex items-center gap-4">
            {/* Search Bar */}
            <form onSubmit={handleSearch} className="hidden md:flex items-center relative">
              <Search className="absolute left-3 h-4 w-4 text-muted-foreground" />
              <Input
                name="search"
                aria-label="Buscar produtos, feedbacks..."
                placeholder="Buscar produtos, feedbacks..."
                className="pl-10 w-64 lg:w-80"
              />
            </form>

            <ThemeToggleButton />

            {/* Notificações */}
            <Button
              variant="ghost"
              size="icon"
              className="relative"
              aria-label="Notificações"
              onClick={handleNotificationClick}
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <Badge
                  variant="destructive"
                  className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs"
                >
                  {unreadCount > 9 ? "9+" : unreadCount}
                </Badge>
              )}
            </Button>

            {/* Avatar e Auth */}
            {renderAuthSection()}

            {/* Mobile Menu Button */}
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label={isMobileMenuOpen ? "Fechar menu" : "Abrir menu"}
              aria-expanded={isMobileMenuOpen}
              onClick={() => setIsMobileMenuOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
        <SheetContent side="right" className="w-4/5 sm:max-w-xs">
          <SheetHeader>
            <SheetTitle>Menu</SheetTitle>
          </SheetHeader>

          <div className="mt-4 flex flex-col gap-2">
            {/* Mobile Search */}
            <form onSubmit={handleSearch} className="relative mb-2">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                name="search"
                aria-label="Buscar"
                placeholder="Buscar..."
                className="pl-10 w-full"
              />
            </form>

            {/* Mobile Navigation */}
            <nav aria-label="Principal">
              <ul className="flex flex-col gap-2">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href;
                  return (
                    <li key={item.name}>
                      <Link
                        href={item.href}
                        className={`flex items-center gap-3 rounded-xl px-4 py-3 transition-colors duration-200 ${
                          isActive
                            ? "bg-accent font-semibold text-foreground"
                            : "text-muted-foreground hover:bg-accent/60"
                        }`}
                        onClick={() => setIsMobileMenuOpen(false)}
                      >
                        <Icon className="h-5 w-5" />
                        {item.name}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="mt-2 flex items-center justify-between rounded-xl px-4 py-3">
              <span className="text-sm text-muted-foreground">Tema</span>
              <ThemeToggleButton />
            </div>

            {/* Mobile Auth */}
            {!user && (
              <div className="mt-2 flex flex-col gap-2 border-t border-border/60 pt-4">
                <Button
                  variant="outline"
                  onClick={() => {
                    router.push("/login");
                    setIsMobileMenuOpen(false);
                  }}
                  className="w-full"
                >
                  Entrar
                </Button>
                <Button
                  onClick={() => {
                    router.push("/register");
                    setIsMobileMenuOpen(false);
                  }}
                  className="w-full"
                >
                  Cadastrar
                </Button>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
