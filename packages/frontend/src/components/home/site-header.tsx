import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { BrandLogo } from "@/components/brand/brand-logo";
import { LanguageSwitcher } from "@/components/home/language-switcher";
import { MobileNav } from "@/components/home/mobile-nav";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { SkipLink } from "@/components/layout/skip-link";
import { buttonVariants } from "@/components/ui/button";
import { getLocaleDirection, type Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";

const navLinkClass =
  "inline-flex min-h-6 items-center rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 pointer-coarse:min-h-11";

export async function SiteHeader() {
  const t = await getTranslations("Nav");
  const locale = (await getLocale()) as Locale;

  const navLinks = [
    { href: localePath("/#recursos", locale), label: t("features") },
    { href: localePath("/#integracoes", locale), label: t("integrations") },
    { href: localePath("/precos", locale), label: t("pricing") },
    { href: localePath("/#faq", locale), label: t("faq") },
    { href: "/docs", label: t("docs") },
    { href: "/blog", label: t("blog") },
  ];
  const login = { href: "/login", label: t("login") };
  const register = { href: "/register", label: t("ctaPrimary") };

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background">
      <SkipLink>{t("skipToContent")}</SkipLink>
      {/* Abaixo de lg só cabem logo, tema e menu: o cabeçalho completo estourava a janela (48 px a 768 px). */}
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-gutter">
        <Link
          href={localePath("/", locale)}
          className="flex items-center gap-2 rounded-md font-semibold tracking-tight pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <BrandLogo label={t("brand")} />
        </Link>

        <nav aria-label={t("mainNav")} className="hidden items-center gap-8 lg:flex">
          {navLinks.map((link) =>
            link.href.startsWith("#") ? (
              <a key={link.href} href={link.href} className={navLinkClass}>
                {link.label}
              </a>
            ) : (
              <Link key={link.href} href={link.href} className={navLinkClass}>
                {link.label}
              </Link>
            )
          )}
        </nav>

        <div className="flex items-center gap-2">
          <div className="hidden lg:block">
            <LanguageSwitcher />
          </div>
          <ThemeToggleButton />
          <div className="hidden items-center gap-2 lg:flex">
            <Link href={login.href} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              {login.label}
            </Link>
            <Link href={register.href} className={buttonVariants({ size: "sm" })}>
              {register.label}
            </Link>
          </div>
          <MobileNav
            menuLabel={t("menu")}
            title={t("menuTitle")}
            links={navLinks}
            login={login}
            register={register}
            side={getLocaleDirection(locale) === "rtl" ? "left" : "right"}
          >
            <LanguageSwitcher showLabel />
          </MobileNav>
        </div>
      </div>
    </header>
  );
}
