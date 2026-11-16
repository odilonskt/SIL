import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { BrandLogo } from "@/components/brand/brand-logo";
import type { Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";

import { LanguageSwitcher } from "./language-switcher";

const linkClass =
  "inline-flex min-h-11 items-center text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

export async function SiteFooter() {
  const t = await getTranslations("Footer");
  const nav = await getTranslations("Nav");
  const locale = (await getLocale()) as Locale;

  // Só rotas que existem em src/app (verificado por site-footer.test.tsx).
  const columns = [
    {
      title: t("productTitle"),
      links: [
        { href: localePath("/precos", locale), label: nav("pricing") },
        { href: "/docs", label: nav("docs") },
        { href: "/blog", label: nav("blog") },
        { href: "/status", label: t("status") },
      ],
    },
    {
      title: t("supportTitle"),
      links: [
        { href: "/help", label: t("help") },
        { href: "/privacy", label: t("privacy") },
        { href: "/terms", label: t("terms") },
      ],
    },
    {
      title: t("accountTitle"),
      links: [
        { href: "/login", label: nav("login") },
        { href: "/register", label: nav("register") },
      ],
    },
  ];

  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto max-w-6xl px-gutter">
        <div className="grid gap-8 py-section sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex flex-col gap-4 lg:col-span-2">
            <Link
              href={localePath("/", locale)}
              className="inline-flex min-h-11 items-center gap-2 font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <BrandLogo label={nav("brand")} iconClassName="h-6 w-6" />
            </Link>
            <p className="text-sm text-muted-foreground">{t("tagline")}</p>
            <div className="flex flex-col items-start gap-1">
              <span className="text-sm text-muted-foreground">{t("languageTitle")}</span>
              <LanguageSwitcher showLabel />
            </div>
          </div>

          {columns.map((col) => (
            <nav key={col.title} aria-label={col.title} className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">{col.title}</h2>
              {col.links.map((link) => (
                <Link key={link.href} href={link.href} className={linkClass}>
                  {link.label}
                </Link>
              ))}
            </nav>
          ))}
        </div>

        <div className="border-t border-border py-6 text-sm text-muted-foreground">
          <p>{t("rights", { year: new Date().getFullYear(), brand: nav("brand") })}</p>
        </div>
      </div>
    </footer>
  );
}
