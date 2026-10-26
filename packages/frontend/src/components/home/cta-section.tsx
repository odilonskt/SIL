import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export async function CtaSection() {
  const t = await getTranslations("CTA");

  return (
    <section className="relative py-16 sm:py-20">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <BlurFade inView>
          <div className="rounded-2xl border border-border/50 bg-card/50 p-8 sm:p-12 backdrop-blur-sm">
            <div className="flex flex-col gap-6 sm:gap-8">
              <div className="flex flex-col gap-2">
                <h2 className="text-2xl font-semibold sm:text-3xl">{t("heading")}</h2>
                <p className="text-base text-muted-foreground sm:text-lg">{t("subheading")}</p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/register"
                  className={cn(buttonVariants({ size: "lg" }), "group w-full sm:w-auto")}
                >
                  {t("primary")}
                  <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Link>
                <Link
                  href="/login"
                  className={cn(
                    buttonVariants({ variant: "outline", size: "lg" }),
                    "w-full sm:w-auto"
                  )}
                >
                  {t("secondary")}
                </Link>
              </div>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
