import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";
import { PricingMatrix } from "@/components/pricing/pricing-matrix";
import type { Locale } from "@/i18n/config";
import { localizedAlternates } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Pricing");
  const locale = (await getLocale()) as Locale;
  return {
    title: `${t("title")} | SIL`,
    description: t("description"),
    alternates: localizedAlternates("/precos", locale),
  };
}

export default async function PricingPage() {
  const t = await getTranslations("Pricing");

  return (
    <>
      <SiteHeader />
      <main id="conteudo-principal" tabIndex={-1} className="focus:outline-none">
        <section className="py-section">
          <div className="mx-auto max-w-6xl px-gutter">
            <div className="mx-auto mb-8 max-w-2xl text-center">
              <h1 className="text-balance text-3xl font-semibold tracking-tight">{t("title")}</h1>
              <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
                {t("description")}
              </p>
            </div>
            <PricingMatrix />
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
