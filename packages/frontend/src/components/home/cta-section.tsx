import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { BlurFade } from "@/components/magicui/blur-fade";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export async function CtaSection() {
  const t = await getTranslations("CTA");

  return (
    <section className="py-section">
      <div className="mx-auto max-w-3xl px-gutter">
        <BlurFade inView>
          <Card className="flex flex-col gap-6 p-card">
            <div className="flex flex-col gap-2">
              <h2 className="text-balance text-3xl font-semibold tracking-tight">{t("heading")}</h2>
              <p className="max-w-prose text-base text-muted-foreground">{t("subheading")}</p>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row">
              <Link
                href="/register"
                className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto")}
              >
                {t("primary")}
                <ArrowRight className="ms-2 h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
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
          </Card>
        </BlurFade>
      </div>
    </section>
  );
}
