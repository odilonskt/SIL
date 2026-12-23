"use client";

import {
  BookOpen,
  GraduationCap,
  LifeBuoy,
  MessageCircleQuestion,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { openWelcomeTour } from "@/components/onboarding/welcome-tour";
import { HelpForm } from "@/components/support/help-form";
import { Button } from "@/components/ui/button";

type ShortcutKey = "tutorial" | "docs" | "faq" | "helpCenter";

const SHORTCUTS: readonly { key: ShortcutKey; href: string; icon: LucideIcon }[] = [
  { key: "tutorial", href: "/docs/tutorial", icon: GraduationCap },
  { key: "docs", href: "/docs", icon: BookOpen },
  { key: "faq", href: "/docs/perguntas-frequentes", icon: MessageCircleQuestion },
  { key: "helpCenter", href: "/help", icon: LifeBuoy },
];

/** Suporte dentro do painel: atalhos para aprender sozinho e, embaixo, abrir e acompanhar chamados. */
export default function SupportPage() {
  const tTitle = useTranslations("PageTitles");
  const t = useTranslations("SupportPage");
  const tTour = useTranslations("WelcomeTour");

  return (
    <DashboardShell title={tTitle("support")}>
      <div className="mx-auto max-w-4xl">
        <header>
          <h2 className="text-3xl font-semibold tracking-tight text-foreground">{t("heading")}</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">{t("intro")}</p>
          <Button type="button" variant="outline" className="mt-4" onClick={openWelcomeTour}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {tTour("replay")}
          </Button>
        </header>

        <nav aria-label={t("linksLabel")} className="mt-8">
          <ul className="stagger-in grid grid-cols-1 gap-4 sm:grid-cols-2">
            {SHORTCUTS.map(({ key, href, icon: Icon }) => (
              <li key={key}>
                <Link
                  href={href}
                  className="flex h-full items-start gap-4 rounded-2xl border border-border p-5 transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="flex flex-col gap-1">
                    <span className="font-semibold text-foreground">{t(`${key}.title`)}</span>
                    <span className="text-sm text-muted-foreground">{t(`${key}.description`)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section className="mt-12 border-t border-border pt-12">
          <HelpForm wide />
        </section>
      </div>
    </DashboardShell>
  );
}
