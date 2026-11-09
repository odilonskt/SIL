import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default async function NotFound() {
  const t = await getTranslations("States");

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main
        id="conteudo-principal"
        tabIndex={-1}
        className="mx-auto flex max-w-md flex-col items-center px-gutter py-section text-center focus:outline-none"
      >
        <p
          aria-hidden="true"
          className="text-4xl font-semibold tracking-tight text-muted-foreground"
        >
          404
        </p>
        <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight">
          {t("notFoundTitle")}
        </h1>
        <p className="mt-3 text-muted-foreground">{t("notFoundDescription")}</p>
        <Link href="/" className={cn(buttonVariants(), "mt-8")}>
          {t("backHome")}
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}
