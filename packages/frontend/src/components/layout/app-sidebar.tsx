"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { JellyfishIcon } from "@/components/icons/jellyfish-icon";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import {
  BarChart3,
  Bot,
  Home,
  Link2,
  Package,
  Settings,
  Star,
  Users,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: Home },
  { name: "Produtos", href: "/products", icon: Package },
  { name: "Links de Afiliado", href: "/affiliate-links", icon: Link2 },
  { name: "Automações", href: "/automations", icon: Workflow },
  { name: "Feedback", href: "/feedback", icon: Star },
  { name: "Usuários", href: "/users", icon: Users },
  { name: "Bots", href: "/bots", icon: Bot },
  { name: "Relatórios", href: "/reports", icon: BarChart3 },
  { name: "Configurações", href: "/settings", icon: Settings },
];

function getInitials(name: string) {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function AppSidebar() {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          href="/dashboard"
          className="flex items-center gap-2 px-2 py-1 text-[15px] font-semibold tracking-tight text-sidebar-foreground"
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary">
            <JellyfishIcon className="h-3.5 w-3.5 text-primary-foreground" />
          </div>
          <span className="truncate group-data-[collapsible=icon]:hidden">
            FeedBack Pro
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {navigation.map((item) => {
              const isActive = pathname === item.href;
              return (
                <SidebarMenuItem key={item.name}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    tooltip={item.name}
                  >
                    <Link href={item.href}>
                      <item.icon />
                      <span>{item.name}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      {user && (
        <SidebarFooter>
          <div className="flex items-center gap-2.5 rounded-xl border border-sidebar-border p-3 group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:p-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sidebar-border text-xs font-bold text-sidebar-foreground">
              {getInitials(user.name)}
            </div>
            <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
              <span className="truncate text-sm font-semibold text-sidebar-foreground">
                {user.name}
              </span>
              <span className="truncate text-xs text-sidebar-foreground/60">
                {user.email}
              </span>
            </div>
          </div>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
