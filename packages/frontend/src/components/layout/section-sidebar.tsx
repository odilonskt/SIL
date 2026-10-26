"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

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
import { getInitials } from "@/lib/utils";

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
export function SectionSidebar({ brandLabel, homeHref, items }: SectionSidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          href={homeHref}
          className="flex items-center gap-2 px-2 py-1 text-[15px] font-semibold tracking-tight text-sidebar-foreground"
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary">
            <JellyfishIcon className="h-3.5 w-3.5 text-primary-foreground" />
          </div>
          <span className="truncate group-data-[collapsible=icon]:hidden">
            FeedBack Pro — {brandLabel}
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {items.map((item) => {
              const isActive = pathname === item.href;
              return (
                <SidebarMenuItem key={item.name}>
                  <SidebarMenuButton asChild isActive={isActive} tooltip={item.name}>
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
              <span className="truncate text-xs text-sidebar-foreground/60">{user.email}</span>
            </div>
          </div>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
