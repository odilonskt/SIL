import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { JellyfishIcon } from "@/components/icons/jellyfish-icon";
import { buttonVariants } from "@/components/ui/button";
import { ThemeToggleButton } from "@/components/home/theme-toggle-button";
import { LanguageSwitcher } from "@/components/home/language-switcher";
import { cn } from "@/lib/utils";

export async function SiteHeader() {
  const t = await getTranslations("Nav");

  const navLinks = [
    { href: "#como-funciona", label: t("howItWorks") },
    { href: "#integracoes", label: t("integrations") },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2 rounded-md font-bold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <JellyfishIcon className="h-4 w-4" />
          </span>
          <span>{t("brand")}</span>
        </Link>

        <nav aria-label="Principal" className="hidden items-center gap-6 md:flex">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggleButton />
          <Link
            href="/login"
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
          >
            {t("login")}
          </Link>
          <Link
            href="/register"
            className={cn(buttonVariants({ size: "sm" }))}
          >
            {t("register")}
          </Link>
        </div>
      </div>
    </header>
  );
}
