import { Bot, CreditCard, Link2, PenSquare, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

const ACTIONS: readonly { key: string; href: string; icon: LucideIcon }[] = [
  { key: "quickConnectBot", href: "/bots", icon: Bot },
  { key: "quickNewLink", href: "/affiliate-links", icon: Link2 },
  { key: "quickCompose", href: "/compose", icon: PenSquare },
  { key: "quickPlans", href: "/settings/billing", icon: CreditCard },
];

/** Atalhos para as 4 tarefas mais comuns, logo abaixo da saudação: ir direto, sem abrir o menu. */
export function QuickActions() {
  const t = useTranslations("DashboardHome");
  return (
    <nav aria-label={t("quickLabel")} className="mb-4">
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {ACTIONS.map(({ key, href, icon: Icon }) => (
          <li key={key}>
            <Link
              href={href}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">{t(key)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
