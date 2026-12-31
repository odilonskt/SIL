import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  GraduationCap,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  Package,
  Palette,
  PenSquare,
  Plug,
  Radar,
  Settings,
  Star,
  Store,
  Ticket,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";

// Só rotas que existem em src/app; itens de funções não entregues ficam de fora (sem "em breve").
export interface NavItem {
  readonly key: string;
  readonly href: string;
  readonly icon: LucideIcon;
  /** Papéis que veem o item; sem a lista, todos veem. Só evita beco sem saída: quem decide é o servidor. */
  readonly roles?: readonly string[];
}

export type GroupKey = "find" | "promote" | "automate" | "measure" | "more";

interface NavGroup {
  /** Sem chave, o item fica solto no topo, fora do accordion. */
  readonly key?: GroupKey;
  readonly items: readonly NavItem[];
}

/** Menu pela jornada: achar a oferta, divulgar, automatizar e medir; conta e ajuda ficam em "Mais". */
export const navGroups: readonly NavGroup[] = [
  { items: [{ key: "dashboard", href: "/dashboard", icon: LayoutDashboard }] },
  {
    key: "find",
    items: [
      { key: "products", href: "/products", icon: Package },
      { key: "monitor", href: "/monitor", icon: Radar },
      { key: "coupons", href: "/dashboard/coupons", icon: Ticket },
      { key: "affiliateLinks", href: "/affiliate-links", icon: Link2 },
      { key: "affiliations", href: "/affiliations", icon: Store },
    ],
  },
  {
    key: "promote",
    items: [
      { key: "compose", href: "/compose", icon: PenSquare },
      { key: "canvas", href: "/canvas", icon: Palette },
    ],
  },
  {
    key: "automate",
    items: [
      { key: "automations", href: "/automations", icon: Workflow },
      { key: "bots", href: "/bots", icon: Bot },
    ],
  },
  {
    key: "measure",
    items: [
      { key: "reports", href: "/reports", icon: BarChart3 },
      { key: "channelAnalytics", href: "/analytics", icon: Activity },
      { key: "feedback", href: "/feedback", icon: Star },
    ],
  },
  {
    key: "more",
    items: [
      { key: "settings", href: "/settings", icon: Settings },
      { key: "mcp", href: "/settings/mcp", icon: Plug },
      { key: "users", href: "/users", icon: Users, roles: ["ADMIN"] },
      { key: "tutorial", href: "/docs/tutorial", icon: GraduationCap },
      { key: "docs", href: "/docs", icon: BookOpen },
      { key: "support", href: "/support", icon: LifeBuoy },
    ],
  },
];

export const navigation: readonly NavItem[] = navGroups.flatMap((g) => g.items);
