"use client";

import { BarChart3, LifeBuoy } from "lucide-react";

import { useAuth } from "@/components/auth/auth-provider";

import { SectionSidebar } from "./section-sidebar";

const STAFF_NAVIGATION = [
  { name: "Suporte", href: "/staff/support", icon: LifeBuoy, roles: ["ADMIN", "SUPPORT"] },
  { name: "Analytics", href: "/staff/analytics", icon: BarChart3, roles: ["ADMIN", "ANALYST"] },
];

/** Mostra só as seções de staff que o papel do usuário atual pode acessar. */
export function StaffSidebar() {
  const { user } = useAuth();
  const items = STAFF_NAVIGATION.filter((item) => user && item.roles.includes(user.role));

  return <SectionSidebar brandLabel="Staff" homeHref="/staff/support" items={items} />;
}
