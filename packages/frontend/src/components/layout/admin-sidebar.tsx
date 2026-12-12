"use client";

import {
  Activity,
  BarChart3,
  Bot,
  LayoutDashboard,
  LifeBuoy,
  Package,
  Ticket,
  Users,
} from "lucide-react";

import { SectionSidebar } from "./section-sidebar";

const ADMIN_NAVIGATION = [
  { name: "Visão geral", href: "/admin", icon: LayoutDashboard },
  { name: "Usuários", href: "/admin/users", icon: Users },
  { name: "Clientes", href: "/admin/clientes", icon: BarChart3 },
  { name: "Produtos", href: "/admin/products", icon: Package },
  { name: "Cupons", href: "/admin/coupons", icon: Ticket },
  { name: "Bots", href: "/admin/bots", icon: Bot },
  { name: "Bots prontos", href: "/admin/bot-templates", icon: Bot },
  { name: "Suporte", href: "/admin/support", icon: LifeBuoy },
  // Página pública de status já tem a seção de incidentes (ADMIN-only,
  // auto-gated lá dentro) — não duplicada aqui.
  { name: "Saúde", href: "/status", icon: Activity },
];

export function AdminSidebar() {
  return <SectionSidebar brandLabel="Admin" homeHref="/admin" items={ADMIN_NAVIGATION} />;
}
