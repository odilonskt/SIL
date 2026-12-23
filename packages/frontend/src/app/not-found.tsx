import { SearchX } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { STATUS_ACTION_CLASS, StatusScreen } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default async function NotFound() {
  const t = await getTranslations("States");

  return (
    <div className="min-h-dvh bg-background">
      <SiteHeader />
      <main
        id="conteudo-principal"
        tabIndex={-1}
        className="px-gutter py-section focus:outline-none"
      >
        <StatusScreen
          icon={SearchX}
          label={t("status.label", { code: "404" })}
          title={t("notFoundTitle")}
          text={t("notFoundDescription")}
          action={
            <Link href="/" className={cn(buttonVariants(), STATUS_ACTION_CLASS)}>
              {t("status.home")}
            </Link>
          }
          links={[
            { href: "/products", label: t("status.products") },
            { href: "/support", label: t("status.help") },
          ]}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
