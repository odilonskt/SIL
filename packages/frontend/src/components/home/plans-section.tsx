import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";

import { StartingPrice } from "./starting-price";

// O "a partir de" vem de GET /payments/plans no cliente (StartingPrice); aqui nunca há valor digitado.
export async function PlansSection() {
  const t = await getTranslations("Plans");
  const nav = await getTranslations("Nav");
  const locale = (await getLocale()) as Locale;

  return (
    <section id="planos" aria-labelledby="plans-heading" className="scroll-mt-20 py-section">
      <div className="mx-auto max-w-3xl px-gutter">
        <BlurFade inView>
          <div className="text-center">
            <h2 id="plans-heading" className="text-balance text-3xl font-semibold tracking-tight">
              {t("heading")}
            </h2>
            <p className="mx-auto mt-4 max-w-prose text-lg text-muted-foreground">
              {t("description")}
            </p>
            <StartingPrice />
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link href="/register" className={buttonVariants({ size: "lg" })}>
                {nav("ctaPrimary")}
                <ArrowRight className="ms-2 h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
              </Link>
              <Link
                href={localePath("/precos", locale)}
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                {t("seeAll")}
              </Link>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
