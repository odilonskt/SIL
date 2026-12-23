"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useAuth } from "@/components/auth/auth-provider";
import { BrandLogo } from "@/components/brand/brand-logo";
import { activeHref, ariaCurrent } from "@/components/layout/active-href";
import { SidebarUserCard } from "@/components/layout/sidebar-user-card";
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

export interface SectionSidebarItem {
  name: string;
  href: string;
  icon: LucideIcon;
}

interface SectionSidebarProps {
  /** Nome da seção, mostrado ao lado do logo (ex.: "Admin", "Staff"). */
  brandLabel: string;
  homeHref: string;
  items: SectionSidebarItem[];
}

/** Base reaproveitada por AdminSidebar/StaffSidebar — mesmos primitivos do AppSidebar principal. */
export function SectionSidebar({ brandLabel, homeHref, items }: Readonly<SectionSidebarProps>) {
  const pathname = usePathname();
  const { user } = useAuth();
  const current = activeHref(
    pathname,
    items.map((item) => item.href)
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          href={homeHref}
          className="flex items-center gap-2 px-2 py-1 font-semibold tracking-tight text-sidebar-foreground"
        >
          <BrandLogo variant="icon" />
          <span className="truncate group-data-[collapsible=icon]:hidden">SIL — {brandLabel}</span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {items.map((item) => {
              const isActive = current === item.href;
              return (
                <SidebarMenuItem key={item.name}>
                  <SidebarMenuButton asChild isActive={isActive} tooltip={item.name}>
                    <Link href={item.href} aria-current={ariaCurrent(pathname, item.href, current)}>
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
          <SidebarUserCard />
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
