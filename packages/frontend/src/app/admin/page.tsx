import { Suspense } from "react";

import { Activity, BarChart3, Bot, Gauge, LifeBuoy, Package, Ticket, Users } from "lucide-react";
import Link from "next/link";

import { CustomerMetricsSection } from "@/components/admin-customers/customer-metrics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const QUICK_LINKS = [
  {
    name: "Clientes",
    href: "/admin/clientes",
    icon: BarChart3,
    description: "Cadastros, planos e análise de cada cliente",
  },
  { name: "Usuários", href: "/admin/users", icon: Users, description: "Contas, papéis e acesso" },
  {
    name: "Produtos",
    href: "/admin/products",
    icon: Package,
    description: "Moderação e aprovação",
  },
  {
    name: "Cupons",
    href: "/admin/coupons",
    icon: Ticket,
    description: "Cupons dos marketplaces",
  },
  { name: "Bots", href: "/admin/bots", icon: Bot, description: "Canais e conexões sociais" },
  {
    name: "Bots prontos",
    href: "/admin/bot-templates",
    icon: Bot,
    description: "Modelos de bot oferecidos aos clientes",
  },
  { name: "Suporte", href: "/admin/support", icon: LifeBuoy, description: "Tickets abertos" },
  {
    name: "Monitoramento",
    href: "/admin/monitoramento",
    icon: Gauge,
    description: "Gasto de IA e saúde do deploy",
  },
  {
    name: "Saúde",
    href: "/status",
    icon: Activity,
    description: "Incidentes e status dos serviços",
  },
];

/** Visão geral do admin: números reais dos clientes (cadastros, ativos, planos) e atalhos para cada área. */
export default function AdminOverviewPage() {
  return (
    <div className="space-y-8">
      {/* useSearchParams (período) exige Suspense. */}
      <Suspense>
        <CustomerMetricsSection />
      </Suspense>

      <div className="stagger-in grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {QUICK_LINKS.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Card className="h-full transition-colors hover:border-primary/40 hover:bg-accent/40">
              <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                <link.icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                <CardTitle className="text-base">{link.name}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{link.description}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
