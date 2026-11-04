import { Activity, Bot, LifeBuoy, Package, Ticket, Users } from "lucide-react";
import Link from "next/link";

import { StatsCards } from "@/components/dashboard/stats-cards";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const QUICK_LINKS = [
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
  { name: "Suporte", href: "/admin/support", icon: LifeBuoy, description: "Tickets abertos" },
  {
    name: "Saúde",
    href: "/status",
    icon: Activity,
    description: "Incidentes e status dos serviços",
  },
];

export default function AdminOverviewPage() {
  return (
    <div className="space-y-6">
      <StatsCards />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {QUICK_LINKS.map((link) => (
          <Link key={link.name} href={link.href}>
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
